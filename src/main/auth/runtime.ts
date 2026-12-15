import { join } from 'node:path'
import { nativeImage } from 'electron'
import { STICKER_CAPTION_MAX_EDGE } from '../../shared/types'
import type {
  AuthBootstrapState,
  AuthChangePasswordInput,
  AuthLoginInput,
  AuthRegisterInput,
  AuthSessionResult,
  AuthUserView
} from '../../shared/auth'
import type {
  MemoryArchiveResult,
  MemoryRebuildResult
} from '../../shared/types'
import { ChatService } from '../chat/service'
import { TurnService } from '../chat/turn'
import { DiaryService } from '../diary/service'
import { DiaryStore } from '../diary/store'
import { AppError } from '../errors'
import { ImageService } from '../image/service'
import { exportMemoryArchive } from '../memory/archive'
import { MemoryExtractor } from '../memory/extractor'
import { createMemoryHandlers } from '../memory/handlers'
import { rebuildMemoryIndex } from '../memory/rebuild'
import { MemoryStore } from '../memory/store'
import { QqService } from '../qq/service'
import { StickerCaptioner } from '../stickers/captioner'
import { StickerService } from '../stickers/service'
import { ConfigStore, type SafeStorageLike } from '../storage/config'
import { ConversationRepo } from '../storage/conversations'
import { cleanupStaleTmp, ensureDir } from '../storage/fs'
import { VoiceService } from '../voice/service'
import { WallpaperService, type WallpaperImageCodec } from '../wallpaper/service'
import type { AppDataPaths } from './paths'
import type { LocalAuthStore } from './store'

export interface MediaRoots {
  images: string
  stickers: string
  wallpapers: string
  voice: string
}

export interface UserWorkspaceRuntime {
  readonly user: AuthUserView
  readonly dataDir: string
  readonly mediaRoots: MediaRoots
  readonly configStore: ConfigStore
  readonly repo: ConversationRepo
  readonly memoryStore: MemoryStore
  readonly diaryStore: DiaryStore
  readonly chatService: ChatService
  readonly turnService: TurnService
  readonly imageService: ImageService
  readonly stickerService: StickerService
  readonly captioner: StickerCaptioner
  readonly voiceService: VoiceService
  readonly wallpaperService: WallpaperService
  readonly memoryExtractor: MemoryExtractor
  readonly memoryHandlers: ReturnType<typeof createMemoryHandlers>
  readonly diaryService: DiaryService
  readonly qqService: QqService
  exportArchive: () => Promise<MemoryArchiveResult>
  rebuildIndex: () => Promise<MemoryRebuildResult>
  dispose: () => Promise<void>
}

export interface SessionManagerDeps {
  paths: AppDataPaths
  authStore: LocalAuthStore
  safeStorage: SafeStorageLike
  wallpaperCodec: WallpaperImageCodec
  emit: (channel: string, payload: unknown) => void
}

export class SessionManager {
  private active: UserWorkspaceRuntime | null = null

  constructor(private readonly deps: SessionManagerDeps) {}

  getCurrentUser(): AuthUserView | null {
    return this.active?.user ?? null
  }

  requireRuntime(): UserWorkspaceRuntime {
    if (!this.active) {
      throw new AppError('auth', '未登录，请先登录本地账号')
    }
    return this.active
  }

  getMediaRoots(): MediaRoots | null {
    return this.active?.mediaRoots ?? null
  }

  async bootstrap(): Promise<AuthBootstrapState> {
    await this.deps.authStore.load()
    if (!this.active) {
      const remembered = await this.deps.authStore.restoreRememberedSession()
      if (remembered) {
        await this.activateUser(remembered)
      }
    }
    return this.deps.authStore.getBootstrapState(this.getCurrentUser())
  }

  async getState(): Promise<AuthBootstrapState> {
    return this.deps.authStore.getBootstrapState(this.getCurrentUser())
  }

  async register(input: AuthRegisterInput): Promise<AuthSessionResult> {
    const user = await this.deps.authStore.register(input)
    await this.activateUser(user)
    return { user }
  }

  async login(input: AuthLoginInput): Promise<AuthSessionResult> {
    const user = await this.deps.authStore.login(input)
    await this.activateUser(user)
    return { user }
  }

  async logout(): Promise<void> {
    await this.deactivateCurrent()
    await this.deps.authStore.clearPersistedSession()
  }

  async changePassword(input: AuthChangePasswordInput): Promise<void> {
    const current = this.requireRuntime()
    await this.deps.authStore.changePassword(current.user.id, input)
  }

  async deleteAccount(password: string): Promise<void> {
    const current = this.requireRuntime()
    const userId = current.user.id
    await this.deps.authStore.verifyUserPassword(userId, password)
    await this.deactivateCurrent()
    await this.deps.authStore.deleteAccount(userId, password)
  }

  async dispose(): Promise<void> {
    await this.deactivateCurrent()
  }

  private async deactivateCurrent(): Promise<void> {
    if (!this.active) return
    const previous = this.active
    this.active = null
    await previous.dispose()
  }

  private async activateUser(user: AuthUserView): Promise<void> {
    await this.deactivateCurrent()
    const userDir = this.deps.authStore.userDirOf(user.id)
    const runtime = await this.createRuntime(user, userDir)
    this.active = runtime
  }

  private async createRuntime(
    user: AuthUserView,
    dataDir: string
  ): Promise<UserWorkspaceRuntime> {
    const imagesDir = join(dataDir, 'images')
    const stickersDir = join(dataDir, 'stickers')
    const wallpapersDir = join(dataDir, 'wallpapers')
    const voiceDir = join(dataDir, 'voice')

    await ensureDir(dataDir)
    await ensureDir(imagesDir)
    await ensureDir(stickersDir)
    await ensureDir(wallpapersDir)
    await ensureDir(voiceDir)
    await cleanupStaleTmp(dataDir, 24 * 60 * 60 * 1000)

    const configStore = new ConfigStore(dataDir, this.deps.safeStorage)
    await configStore.load()

    const repo = new ConversationRepo(dataDir)
    await repo.init()

    const memoryStore = new MemoryStore(dataDir)
    const chatService = new ChatService()
    const diaryStore = new DiaryStore(dataDir)

    let disposed = false
    const emitIfActive = (channel: string, payload: unknown): void => {
      if (disposed || this.active?.user.id !== user.id) return
      this.deps.emit(channel, payload)
    }

    const exportArchive = (): Promise<MemoryArchiveResult> =>
      exportMemoryArchive({ dataDir, memoryStore, repo, configStore })
    const rebuildIndex = (): Promise<MemoryRebuildResult> =>
      rebuildMemoryIndex({ dataDir, memoryStore, repo, configStore })

    const memoryExtractor = new MemoryExtractor({
      store: memoryStore,
      repo,
      configStore,
      chatService,
      onUpdated: (conversationId, personaId) => {
        emitIfActive('memory:updated', { conversationId, personaId })
      },
      onArchive: exportArchive,
      onError: (error) => {
        console.error('记忆抽取失败', error)
      }
    })

    const diaryService = new DiaryService({
      store: diaryStore,
      repo,
      configStore,
      chatService,
      onUpdated: (personaId) => {
        emitIfActive('diary:updated', { personaId })
      },
      onError: (error) => {
        console.error('日记生成失败', error)
      }
    })

    const wallpaperService = new WallpaperService(
      wallpapersDir,
      configStore,
      repo,
      this.deps.wallpaperCodec
    )
    const stickerService = new StickerService(stickersDir, configStore)
    const voiceService = new VoiceService({ config: configStore, voiceDir })

    const turnService = new TurnService({
      configStore,
      repo,
      chatService,
      stickerService,
      memoryStore,
      diaryService,
      imagesRoot: imagesDir,
      emit: emitIfActive,
      onTurnComplete: (conversationId, personaId) => {
        if (!disposed && this.active?.user.id === user.id) {
          memoryExtractor.schedule(conversationId, personaId)
        }
      }
    })

    const imageService = new ImageService({
      config: configStore,
      repo,
      imagesRoot: imagesDir,
      emit: emitIfActive,
      isChatBusy: (conversationId) =>
        turnService.isConversationBusy(conversationId)
    })

    const captioner = new StickerCaptioner({
      stickers: stickerService,
      getProfile: () => {
        const config = configStore.getStickerCaptionConfig()
        if (!config.enabled) return null
        return configStore.getStickerCaptionSecret()
      },
      encode: async (file: string) => {
        const image = nativeImage.createFromPath(file)
        if (image.isEmpty()) {
          throw new AppError('server', '无法读取表情包图片')
        }
        const { width, height } = image.getSize()
        const maxEdge = Math.max(width, height)
        const scaled =
          maxEdge > STICKER_CAPTION_MAX_EDGE
            ? image.resize({
                width: width >= height ? STICKER_CAPTION_MAX_EDGE : undefined,
                height: height > width ? STICKER_CAPTION_MAX_EDGE : undefined,
                quality: 'good'
              })
            : image
        return `data:image/png;base64,${scaled.toPNG().toString('base64')}`
      },
      onProgress: (progress) => emitIfActive('sticker:captionProgress', progress)
    })

    const memoryHandlers = createMemoryHandlers(memoryStore, (scope) =>
      emitIfActive('memory:updated', scope)
    )

    const qqService = new QqService({
      dataDir,
      configStore,
      repo,
      turnService,
      stickerService,
      voiceService,
      voiceDir,
      emit: emitIfActive,
      onStatus: (status) => emitIfActive('qq:status', status),
      log: (message, error) => {
        console.error(message, error)
      }
    })

    void exportArchive().catch((error) => {
      console.error('记忆档案导出失败', error)
    })
    void qqService.restart()
    void voiceService.prune().catch((error) => {
      console.error('语音缓存清理失败', error)
    })
    void diaryService.backfill().then(
      ({ generated, failed }) => {
        if (generated > 0 || failed > 0) {
          console.log(`日记补写完成：生成 ${generated} 篇，失败 ${failed} 篇`)
        }
      },
      (error) => {
        console.error('日记补写失败', error)
      }
    )

    return {
      user,
      dataDir,
      mediaRoots: {
        images: imagesDir,
        stickers: stickersDir,
        wallpapers: wallpapersDir,
        voice: voiceDir
      },
      configStore,
      repo,
      memoryStore,
      diaryStore,
      chatService,
      turnService,
      imageService,
      stickerService,
      captioner,
      voiceService,
      wallpaperService,
      memoryExtractor,
      memoryHandlers,
      diaryService,
      qqService,
      exportArchive,
      rebuildIndex,
      dispose: async () => {
        disposed = true
        turnService.abortAll()
        const busyImg = imageService.busyConversationId()
        if (busyImg) {
          await imageService.abort(busyImg).catch(() => undefined)
        }
        await qqService.stop(false).catch(() => undefined)
      }
    }
  }
}
