import { AppError } from '../errors'
import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import type {
  Conversation,
  ConversationSummary,
  WallpaperSelection
} from '../../shared/types'
import {
  KeyedQueue,
  atomicWriteJson,
  ensureDir,
  readJson,
  removeIfExists
} from './fs'

const SAFE_ID = /^[A-Za-z0-9_-]+$/

interface ConversationIndexEntry {
  summary: ConversationSummary
  wallpaperFileRef: string | null
}

function collectReferencedImages(conversation: Conversation): Set<string> {
  const files = new Set<string>()
  for (const message of conversation.messages) {
    for (const image of message.images ?? []) {
      if (image.file) files.add(image.file)
    }
  }
  return files
}

export class ConversationRepo {
  private readonly dir: string
  private readonly imagesDir: string
  private readonly memoriesDir: string
  private readonly queue = new KeyedQueue()
  private index: Map<string, ConversationIndexEntry> | null = null

  constructor(private readonly dataDir: string) {
    this.dir = join(dataDir, 'conversations')
    this.imagesDir = join(dataDir, 'images')
    this.memoriesDir = join(dataDir, 'memories')
  }

  async init(): Promise<{ corrupted: number }> {
    await ensureDir(this.dir)
    let corrupted = 0
    const nextIndex = new Map<string, ConversationIndexEntry>()
    const files = (await readdir(this.dir)).filter((name) =>
      name.endsWith('.json')
    )

    for (const file of files) {
      const path = join(this.dir, file)
      try {
        const conversation = await readJson<Conversation>(path)
        if (!conversation) continue
        const normalized = this.normalize(conversation)
        for (const message of normalized.conversation.messages) {
          if (message.status === 'streaming') {
            message.status = 'aborted'
            normalized.changed = true
          }
        }
        if (normalized.changed) {
          await atomicWriteJson(path, normalized.conversation)
        }
        nextIndex.set(
          normalized.conversation.id,
          this.toIndexEntry(normalized.conversation)
        )
        await this.sweepUnreferencedImages(normalized.conversation)
      } catch {
        corrupted += 1
      }
    }

    this.index = nextIndex
    return { corrupted }
  }

  async list(): Promise<ConversationSummary[]> {
    const index = await this.ensureIndex()
    return Array.from(index.values(), (entry) => ({ ...entry.summary })).sort(
      (a, b) => b.updatedAt - a.updatedAt
    )
  }

  async get(id: string): Promise<Conversation> {
    const file = this.fileOf(id)
    const conversation = await this.queue.run(id, () =>
      readJson<Conversation>(file)
    )
    if (!conversation) throw new AppError('not_found', '会话不存在')
    return this.normalize(conversation).conversation
  }

  async create(
    profileId: string,
    personaId: string | null
  ): Promise<Conversation> {
    const now = Date.now()
    const conversation: Conversation = {
      id: randomUUID(),
      title: '新对话',
      createdAt: now,
      updatedAt: now,
      profileId,
      personaId,
      messages: []
    }
    await this.save(conversation)
    return conversation
  }

  async rename(id: string, title: string): Promise<ConversationSummary> {
    const file = this.fileOf(id)
    return this.queue.run(id, async () => {
      const conversation = await readJson<Conversation>(file)
      if (!conversation) throw new AppError('not_found', '会话不存在')
      conversation.title = title
      await atomicWriteJson(file, conversation)
      this.index?.set(id, this.toIndexEntry(conversation))
      return this.toSummary(conversation)
    })
  }

  async delete(id: string): Promise<void> {
    const file = this.fileOf(id)
    await this.queue.run(id, async () => {
      await removeIfExists(file)
      await removeIfExists(join(this.imagesDir, id))
      await removeIfExists(join(this.memoriesDir, id))
      this.index?.delete(id)
    })
  }

  async setProfile(id: string, profileId: string): Promise<void> {
    await this.mutate(id, (conversation) => {
      conversation.profileId = profileId
    })
  }

  async setPersona(id: string, personaId: string | null): Promise<void> {
    await this.mutate(id, (conversation) => {
      conversation.personaId = personaId
    })
  }

  async setWallpaper(
    id: string,
    selection: WallpaperSelection | null
  ): Promise<void> {
    await this.mutate(id, (conversation) => {
      if (selection) conversation.wallpaper = { ...selection }
      else delete conversation.wallpaper
    })
  }

  async countWallpaperUsage(assetId: string): Promise<number> {
    const index = await this.ensureIndex()
    let count = 0
    for (const entry of index.values()) {
      if (entry.wallpaperFileRef === assetId) count += 1
    }
    return count
  }

  async migrateProfile(deletedProfileId: string, fallbackProfileId: string): Promise<void> {
    const summaries = await this.list()
    for (const item of summaries) {
      if (item.profileId === deletedProfileId) {
        await this.setProfile(item.id, fallbackProfileId).catch(() => undefined)
      }
    }
  }

  async discardImageIfUnreferenced(id: string, fileName: string): Promise<void> {
    const file = this.fileOf(id)
    await this.queue.run(id, async () => {
      const root = resolve(this.imagesDir, id)
      const target = resolve(root, fileName)
      if (!target.startsWith(`${root}${sep}`)) return
      const conversation = await readJson<Conversation>(file)
      if (conversation && collectReferencedImages(conversation).has(fileName)) {
        return
      }
      await removeIfExists(target).catch(() => undefined)
    })
  }

  async save(conversation: Conversation): Promise<void> {
    const file = this.fileOf(conversation.id)
    await this.queue.run(conversation.id, async () => {
      await atomicWriteJson(file, conversation)
      this.index?.set(conversation.id, this.toIndexEntry(conversation))
    })
  }

  async mutate(
    id: string,
    fn: (conversation: Conversation) => void
  ): Promise<Conversation> {
    const file = this.fileOf(id)
    return this.queue.run(id, async () => {
      const conversation = await readJson<Conversation>(file)
      if (!conversation) throw new AppError('not_found', '会话不存在')
      const beforeImages = collectReferencedImages(conversation)
      fn(conversation)
      conversation.updatedAt = Date.now()
      await atomicWriteJson(file, conversation)
      this.index?.set(id, this.toIndexEntry(conversation))

      const afterImages = collectReferencedImages(conversation)
      for (const oldFile of beforeImages) {
        if (!afterImages.has(oldFile)) {
          const root = resolve(this.imagesDir, id)
          const target = resolve(root, oldFile)
          if (target.startsWith(`${root}${sep}`)) {
            await removeIfExists(target).catch(() => undefined)
          }
        }
      }
      return conversation
    })
  }

  private async ensureIndex(): Promise<Map<string, ConversationIndexEntry>> {
    if (this.index) return this.index
    await ensureDir(this.dir)
    const built = new Map<string, ConversationIndexEntry>()
    const files = (await readdir(this.dir)).filter((name) =>
      name.endsWith('.json')
    )
    for (const file of files) {
      try {
        const conversation = await readJson<Conversation>(join(this.dir, file))
        if (!conversation) continue
        const normalized = this.normalize(conversation).conversation
        built.set(normalized.id, this.toIndexEntry(normalized))
      } catch {
        // 损坏文件在列表阶段跳过，由 init 统一统计
      }
    }
    this.index = built
    return built
  }

  private async sweepUnreferencedImages(conversation: Conversation): Promise<void> {
    const folder = join(this.imagesDir, conversation.id)
    let entries: string[]
    try {
      entries = await readdir(folder)
    } catch {
      return
    }
    if (entries.length === 0) return
    const referenced = collectReferencedImages(conversation)
    for (const name of entries) {
      if (name.endsWith('.tmp') || referenced.has(name)) continue
      await removeIfExists(join(folder, name)).catch(() => undefined)
    }
  }

  private toIndexEntry(conversation: Conversation): ConversationIndexEntry {
    return {
      summary: this.toSummary(conversation),
      wallpaperFileRef:
        conversation.wallpaper?.source === 'file'
          ? conversation.wallpaper.ref
          : null
    }
  }

  private fileOf(id: string): string {
    if (!SAFE_ID.test(id)) throw new Error('非法会话 ID')
    return join(this.dir, `${id}.json`)
  }

  private toSummary(conversation: Conversation): ConversationSummary {
    return {
      id: conversation.id,
      title: conversation.title,
      updatedAt: conversation.updatedAt,
      profileId: conversation.profileId,
      personaId: conversation.personaId
    }
  }

  private normalize(conversation: Conversation): {
    conversation: Conversation
    changed: boolean
  } {
    let changed = false
    if (!Array.isArray(conversation.messages)) {
      conversation.messages = []
      changed = true
    }
    if (conversation.personaId === undefined) {
      conversation.personaId = null
      changed = true
    }
    if (conversation.wallpaper !== undefined) {
      const { source, ref } = conversation.wallpaper as Partial<WallpaperSelection>
      const valid =
        (source === 'file' || source === 'preset') &&
        typeof ref === 'string' &&
        ref.length > 0
      if (!valid) {
        delete conversation.wallpaper
        changed = true
      }
    }
    return { conversation, changed }
  }
}
