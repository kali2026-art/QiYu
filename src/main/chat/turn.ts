import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import type {
  ChatMessage,
  ChatProfileSecret,
  ChatRequestMessage,
  Conversation,
  ErrorCode,
  ImageAttachment,
  Sticker
} from '../../shared/types'
import type { DiaryService } from '../diary/service'
import { AppError, mapFetchError } from '../errors'
import {
  pickActiveRecallItem,
  renderActiveRecallBlock,
  shouldAttemptActiveRecall
} from '../memory/active-recall'
import { completedTurns } from '../memory/extractor'
import { buildMemoryBlock, pickInjectedMemoryIds } from '../memory/inject'
import type { MemoryStore } from '../memory/store'
import type { ConfigStore } from '../storage/config'
import type { ConversationRepo } from '../storage/conversations'
import type { StickerService } from '../stickers/service'
import { buildContextMessages } from './context'
import { buildStickerInstruction } from './prompt'
import type { ChatService } from './service'
import { DEFAULT_CONVERSATION_TITLE, deriveTitle } from './title'

export interface TurnInput {
  conversationId: string
  userMessageId?: string
  assistantMessageId?: string
  content: string
  stickerId?: string
  /** 用户随消息附带的图片（图片对话） */
  images?: ImageAttachment[]
}

export interface TurnResult {
  conversationId: string
  messageId: string
  content: string
  status: 'done' | 'aborted' | 'error'
  error?: { code: ErrorCode; message: string }
}

export interface TurnServiceDeps {
  configStore: ConfigStore
  repo: ConversationRepo
  chatService: ChatService
  stickerService: StickerService
  memoryStore: MemoryStore
  diaryService: DiaryService
  imagesRoot: string
  emit: (channel: string, payload: unknown) => void
  onTurnComplete?: (conversationId: string, personaId: string | null) => void
  isBlocked?: (conversationId: string) => boolean
  maxConcurrency?: number
}

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

/** 只把最近几条带图消息送进上下文，避免历史图片把请求体撑爆 */
const MAX_IMAGE_MESSAGES = 4
const MAX_IMAGES = 8

const DEFAULT_MAX_CONCURRENCY = 4

export class TurnService {
  private readonly active = new Map<string, AbortController>()

  constructor(private readonly deps: TurnServiceDeps) {}

  isBusy(): boolean {
    return this.active.size > 0
  }

  isConversationBusy(conversationId: string): boolean {
    return this.active.has(conversationId)
  }

  abort(conversationId: string): void {
    this.active.get(conversationId)?.abort()
  }

  abortAll(): void {
    for (const controller of this.active.values()) {
      controller.abort()
    }
  }

  /**
   * 校验并落库本轮消息，随后在后台开始流式生成。
   * 按会话粒度加锁，不同会话（例如桌面端与 QQ 通道）可并发运行。
   */
  async start(input: TurnInput): Promise<{ result: Promise<TurnResult> }> {
    const { configStore, repo, stickerService, isBlocked } = this.deps
    if (
      this.active.has(input.conversationId) ||
      isBlocked?.(input.conversationId)
    ) {
      throw new AppError('server', '请先停止当前生成')
    }
    const limit = this.deps.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY
    if (this.active.size >= limit) {
      throw new AppError('server', '并发生成已达上限，请稍后再试')
    }

    const controller = new AbortController()
    this.active.set(input.conversationId, controller)
    try {
      const conversation = await repo.get(input.conversationId)
      const sticker = input.stickerId
        ? stickerService.resolve(input.stickerId)
        : null
      if (input.stickerId && !sticker) {
        throw new AppError('not_found', '表情包不存在')
      }

      const profile = configStore.getProfileSecret(conversation.profileId)
      if (!profile) {
        throw new AppError('not_found', '所用模型已删除，请到设置中重新选择')
      }
      if (input.images && input.images.length > 0 && !profile.vision) {
        throw new AppError(
          'server',
          '当前模型未开启图片输入，请在设置中为该配置勾选「支持图片输入」'
        )
      }

      const userMessageId = input.userMessageId ?? randomUUID()
      const assistantMessageId = input.assistantMessageId ?? randomUUID()
      controller.signal.throwIfAborted()
      const updated = await repo.mutate(input.conversationId, (draft) => {
        applyUserMessage(draft, { ...input, userMessageId }, sticker)
        draft.messages.push({
          id: assistantMessageId,
          role: 'assistant',
          kind: 'text',
          content: '',
          personaId: draft.personaId,
          status: 'streaming',
          createdAt: Date.now()
        })
        if (draft.title === DEFAULT_CONVERSATION_TITLE) {
          draft.title = deriveTitle({
            kind: sticker ? 'sticker' : 'text',
            content: input.content || (input.images?.length ? '图片对话' : ''),
            stickerName: sticker?.name
          })
        }
      })

      const result = this.runStream({
        conversationId: input.conversationId,
        messageId: assistantMessageId,
        personaId: updated.personaId,
        profile,
        conversation: updated,
        inputContent: input.content,
        sticker,
        controller
      })

      return { result }
    } catch (error) {
      if (this.active.get(input.conversationId) === controller) {
        this.active.delete(input.conversationId)
      }
      throw error
    }
  }

  private async buildMessages(
    conversation: Conversation,
    content: string,
    sticker: Sticker | null,
    vision: boolean
  ): Promise<ChatRequestMessage[]> {
    const { configStore, memoryStore, stickerService, diaryService } = this.deps
    const persona = configStore.getPersona(conversation.personaId)
    const memory = await memoryStore.read(conversation.id, conversation.personaId)
    const now = Date.now()
    const completed = completedTurns(conversation.messages, conversation.personaId)
    // 最近日记只用于保持叙事连续，读取失败不影响本轮回复
    const diaryBlock = await diaryService.recentBlock(conversation.personaId)

    // 主动回忆：隔满 8 轮后以 15% 概率唤起一条旧事，交给模型自然提起
    let activeRecallBlock: string | null = null
    let activeRecallId: string | null = null
    if (
      shouldAttemptActiveRecall(
        completed,
        memory.memory.lastActiveRecallTurn,
        Math.random
      )
    ) {
      const recalled = pickActiveRecallItem(memory.memory.items, now)
      if (recalled) {
        activeRecallBlock = renderActiveRecallBlock(recalled)
        activeRecallId = recalled.id
        await memoryStore.noteActiveRecall({
          conversationId: conversation.id,
          personaId: conversation.personaId,
          turn: completed,
          itemId: recalled.id
        })
      }
    }

    const injectOptions = {
      query: content,
      now,
      episodes: memory.memory.episodes,
      triples: memory.memory.triples
    }
    const memoryBlock = buildMemoryBlock(memory.memory.items, injectOptions)
    // 真正进入上下文的条目才算「被想起」，主动回忆过的那条不重复计数
    const injectedIds = pickInjectedMemoryIds(
      memory.memory.items,
      injectOptions
    ).filter((id) => id !== activeRecallId)
    if (injectedIds.length > 0) {
      await memoryStore.noteRecall({
        conversationId: conversation.id,
        personaId: conversation.personaId,
        itemIds: injectedIds
      })
    }

    const stickers = stickerService.list()
    const imageData = vision
      ? await this.encodeConversationImages(conversation)
      : undefined
    return buildContextMessages({
      messages: conversation.messages,
      personaPrompt: persona?.systemPrompt,
      stickerInstruction: buildStickerInstruction(stickers),
      stickers,
      memoryBlock,
      activeRecallBlock,
      diaryBlock,
      imageData
    })
  }

  /**
   * 把最近几条带图消息的文件读成 data URL。
   * 图片本身不计入文本预算；这里限制消息数与张数，避免长时间会话把请求体无限放大。
   */
  private async encodeConversationImages(
    conversation: Conversation
  ): Promise<Map<string, string[]>> {
    const images = new Map<string, string[]>()
    const candidates = conversation.messages
      .filter((message) => message.role === 'user' && message.images?.length)
      .slice(-MAX_IMAGE_MESSAGES)
    let total = 0

    for (const message of candidates) {
      if (total >= MAX_IMAGES) break
      const root = resolve(this.deps.imagesRoot, conversation.id)
      const urls: string[] = []
      for (const attachment of message.images ?? []) {
        if (total >= MAX_IMAGES) break
        const target = resolve(root, attachment.file)
        if (!target.startsWith(`${root}${sep}`)) continue
        try {
          const data = await readFile(target)
          const mime =
            IMAGE_MIME[extname(attachment.file).toLowerCase()] ?? 'image/png'
          urls.push(`data:${mime};base64,${data.toString('base64')}`)
          total += 1
        } catch {
          // 文件被清理或移动时跳过这张图，不影响本轮文字回复
        }
      }
      if (urls.length > 0) images.set(message.id, urls)
    }

    return images
  }

  private async runStream(params: {
    conversationId: string
    messageId: string
    personaId: string | null
    profile: ChatProfileSecret
    conversation: Conversation
    inputContent: string
    sticker: Sticker | null
    controller: AbortController
  }): Promise<TurnResult> {
    const { chatService, emit, onTurnComplete } = this.deps
    const { conversationId, messageId, personaId, profile, controller } =
      params
    let content = ''

    try {
      controller.signal.throwIfAborted()
      const messages = await this.buildMessages(
        params.conversation,
        params.inputContent,
        params.sticker,
        Boolean(profile.vision)
      )
      controller.signal.throwIfAborted()
      content = await chatService.stream({
        profile,
        messages,
        signal: controller.signal,
        onDelta: (delta) => {
          content += delta
          emit('chat:delta', { conversationId, messageId, delta })
        }
      })

      await this.persistMessage(conversationId, messageId, {
        content,
        status: 'done',
        error: undefined
      })
      emit('chat:done', { conversationId, messageId, content })
      onTurnComplete?.(conversationId, personaId)
      return { conversationId, messageId, content, status: 'done' }
    } catch (error) {
      let appError = mapFetchError(error)
      let status: 'aborted' | 'error' = appError.code === 'aborted' ? 'aborted' : 'error'
      try {
        await this.persistMessage(conversationId, messageId, {
          content,
          status,
          error:
            status === 'error'
              ? { code: appError.code, message: appError.message }
              : undefined
        })
      } catch (saveError) {
        appError = mapFetchError(saveError)
        status = 'error'
      }
      emit('chat:error', {
        conversationId,
        messageId,
        code: appError.code,
        message: appError.message,
        content
      })
      if (status === 'aborted') {
        onTurnComplete?.(conversationId, personaId)
      }
      return {
        conversationId,
        messageId,
        content,
        status,
        error:
          status === 'error'
            ? { code: appError.code, message: appError.message }
            : undefined
      }
    } finally {
      if (this.active.get(conversationId) === controller) {
        this.active.delete(conversationId)
      }
    }
  }

  private async persistMessage(
    conversationId: string,
    messageId: string,
    patch: Partial<ChatMessage>
  ): Promise<void> {
    try {
      await this.deps.repo.mutate(conversationId, (draft) => {
        const message = draft.messages.find((item) => item.id === messageId)
        if (message) Object.assign(message, patch)
      })
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return
      console.error('消息保存失败', error)
      throw new AppError('server', '回复未能保存到本地，请检查磁盘空间和文件权限，并复制保留当前回复')
    }
  }
}

function applyUserMessage(
  conversation: Conversation,
  input: TurnInput & { userMessageId: string },
  sticker: Sticker | null
): void {
  const index = conversation.messages.findIndex(
    (message) => message.id === input.userMessageId
  )

  if (index !== -1) {
    conversation.messages = conversation.messages.slice(0, index + 1)
    conversation.messages[index].content = input.content
    if (input.images?.length) conversation.messages[index].images = input.images
    return
  }

  conversation.messages.push({
    id: input.userMessageId,
    role: 'user',
    kind: sticker ? 'sticker' : 'text',
    content: input.content,
    ...(sticker ? { sticker } : {}),
    ...(input.images?.length ? { images: input.images } : {}),
    personaId: conversation.personaId,
    status: 'done',
    createdAt: Date.now()
  })
}
