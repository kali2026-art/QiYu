import { dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { readdir } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import type {
  AuthChangePasswordInput,
  AuthLoginInput,
  AuthRegisterInput
} from '../shared/auth'
import type {
  DiaryUpdateInput,
  ImageAttachment,
  ImageGenerateInput,
  ImageProfileInput,
  MemoryAddInput,
  MemoryDeleteInput,
  MemoryQuery,
  MemoryUpdateInput,
  ModelProfileInput,
  PersonaInput,
  PersonaVoice,
  QqConfigInput,
  StickerCaptionConfigInput,
  StickerCaptionInput,
  VoiceConfigInput,
  WallpaperSelection,
  WallpaperSettings
} from '../shared/types'
import { isLocalBaseUrl } from '../shared/types'
import type { SessionManager } from './auth/runtime'
import { AppError, mapFetchError } from './errors'
import {
  listComfyCheckpoints,
  resolveImageInput,
  testImageConnection
} from './image/connect'
import { importChatImages } from './image/upload'
import { loadMemoryGraph } from './memory/graph'
import { BUILTIN_PERSONAS } from './personas/builtin'
import { normalizeWallpaperSelection } from './storage/config'

export interface IpcDeps {
  sessionManager: SessionManager
  tintTitleBar: (selection: WallpaperSelection | null) => void
  getWindow: () => BrowserWindow | null
}

interface ChatSendInput {
  conversationId: string
  userMessageId: string
  assistantMessageId: string
  content: string
  stickerId?: string
  images?: ImageAttachment[]
}

export function registerIpc(deps: IpcDeps): void {
  const { sessionManager, tintTitleBar, getWindow } = deps
  const rt = () => sessionManager.requireRuntime()

  ipcMain.handle('auth:getState', () => sessionManager.getState())
  ipcMain.handle('auth:register', (_event, input: AuthRegisterInput) =>
    sessionManager.register(input)
  )
  ipcMain.handle('auth:login', (_event, input: AuthLoginInput) =>
    sessionManager.login(input)
  )
  ipcMain.handle('auth:logout', async () => {
    await sessionManager.logout()
    return { ok: true }
  })
  ipcMain.handle(
    'auth:changePassword',
    async (_event, input: AuthChangePasswordInput) => {
      await sessionManager.changePassword(input)
      return { ok: true }
    }
  )
  ipcMain.handle(
    'auth:deleteAccount',
    async (_event, { password }: { password: string }) => {
      await sessionManager.deleteAccount(password)
      return { ok: true }
    }
  )

  ipcMain.handle('config:get', () => {
    const runtime = rt()
    return {
      config: runtime.configStore.getView(),
      activeProfile: runtime.configStore.getActiveProfileView(),
      activeImageProfile: runtime.configStore.getActiveImageProfileView(),
      builtinPersonas: BUILTIN_PERSONAS
    }
  })

  ipcMain.handle(
    'config:saveProfile',
    (_event, profile: ModelProfileInput) => rt().configStore.saveProfile(profile)
  )

  ipcMain.handle('config:deleteProfile', async (_event, { id }: { id: string }) => {
    const runtime = rt()
    await runtime.configStore.deleteProfile(id)
    const fallback = runtime.configStore.getActiveProfileView()?.id
    if (fallback) {
      await runtime.repo.migrateProfile(id, fallback)
    }
    return { ok: true }
  })

  ipcMain.handle(
    'config:setActiveProfile',
    async (_event, { id }: { id: string }) => {
      await rt().configStore.setActiveProfile(id)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'config:setSidebarCollapsed',
    async (_event, { collapsed }: { collapsed: boolean }) => {
      await rt().configStore.setSidebarCollapsed(collapsed)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'config:testConnection',
    async (_event, input: ModelProfileInput) => {
      const runtime = rt()
      const stored = input.id ? runtime.configStore.getProfileSecret(input.id) : null
      const apiKey = input.apiKey?.trim() || stored?.apiKey || ''
      if (!apiKey && !isLocalBaseUrl(input.baseUrl)) {
        return { ok: false, message: '请填写 API Key' }
      }

      try {
        const response = await fetch(
          `${input.baseUrl.replace(/\/+$/, '')}/models`,
          {
            headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
            signal: AbortSignal.timeout(15_000)
          }
        )
        if (!response.ok) {
          return { ok: false, message: `连接失败（HTTP ${response.status}）` }
        }
        return { ok: true, message: '连接成功' }
      } catch (error) {
        return { ok: false, message: mapFetchError(error).message }
      }
    }
  )

  ipcMain.handle(
    'persona:save',
    (_event, input: PersonaInput) => rt().configStore.savePersona(input)
  )

  ipcMain.handle('persona:delete', async (_event, { id }: { id: string }) => {
    await rt().configStore.deletePersona(id)
    return { ok: true }
  })

  ipcMain.handle(
    'persona:duplicate',
    (_event, { id }: { id: string }) => rt().configStore.duplicatePersona(id)
  )

  ipcMain.handle('voice:saveConfig', (_event, input: VoiceConfigInput) =>
    rt().configStore.saveVoiceConfig(input)
  )

  ipcMain.handle(
    'voice:savePersonaVoice',
    (_event, { personaId, voice, styleHint }: { personaId: string } & PersonaVoice) =>
      rt().configStore.savePersonaVoice(personaId, { voice, styleHint })
  )

  ipcMain.handle('voice:test', (_event, input?: VoiceConfigInput) =>
    rt().voiceService.test(input)
  )

  ipcMain.handle('voice:preview', (_event, input: PersonaVoice) =>
    rt().voiceService.preview(input)
  )

  ipcMain.handle(
    'voice:synthesize',
    async (
      _event,
      { conversationId, messageId }: { conversationId: string; messageId: string }
    ) => {
      const runtime = rt()
      const conversation = await runtime.repo.get(conversationId)
      const message = conversation.messages.find((item) => item.id === messageId)
      if (!message) throw new AppError('not_found', '消息不存在')
      if (message.role !== 'assistant' || message.status !== 'done') {
        throw new AppError('server', '只能朗读已完成的回复')
      }

      const attachment = await runtime.voiceService.synthesize({
        text: message.content,
        personaId: message.personaId ?? conversation.personaId
      })

      await runtime.repo.mutate(conversationId, (draft) => {
        const target = draft.messages.find((item) => item.id === messageId)
        if (target) target.voice = attachment
      })
      return attachment
    }
  )

  ipcMain.handle('sticker:list', () => rt().stickerService.list())

  ipcMain.handle('sticker:import', async () => {
    const runtime = rt()
    const result = await dialog.showOpenDialog({
      title: '导入表情包',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { imported: [], errors: [] }
    }
    const imported = await runtime.stickerService.import(result.filePaths)
    if (imported.imported.length > 0) {
      void runtime.captioner
        .captionMany({ ids: imported.imported.map((sticker) => sticker.id) })
        .catch(() => undefined)
    }
    return imported
  })

  ipcMain.handle('sticker:import-folder', async () => {
    const runtime = rt()
    const picked = await dialog.showOpenDialog({
      title: '导入表情包文件夹',
      properties: ['openDirectory']
    })
    if (picked.canceled || picked.filePaths.length === 0) {
      return { imported: [], errors: [] }
    }
    const dir = picked.filePaths[0]
    const entries = await readdir(dir, { withFileTypes: true })
    const files = entries
      .filter(
        (entry) =>
          entry.isFile() && /\.(png|jpe?g|gif|webp)$/i.test(entry.name)
      )
      .map((entry) => join(dir, entry.name))
      .sort()
    if (files.length === 0) return { imported: [], errors: [] }

    const imported = await runtime.stickerService.import(files)
    if (imported.imported.length > 0) {
      void runtime.captioner
        .captionMany({ ids: imported.imported.map((sticker) => sticker.id) })
        .catch(() => undefined)
    }
    return imported
  })

  ipcMain.handle(
    'sticker:rename',
    (_event, { id, name }: { id: string; name: string }) =>
      rt().stickerService.rename(id, name)
  )

  ipcMain.handle('sticker:delete', async (_event, { id }: { id: string }) => {
    await rt().stickerService.delete(id)
    return { ok: true }
  })

  ipcMain.handle('sticker:caption', (_event, { id }: { id: string }) =>
    rt().captioner.captionOne(id)
  )

  ipcMain.handle(
    'sticker:captionAll',
    (_event, { force, ids }: { force?: boolean; ids?: string[] } = {}) =>
      rt().captioner.captionMany({ force, ids })
  )

  ipcMain.handle(
    'sticker:captionUpdate',
    (_event, { id, input }: { id: string; input: StickerCaptionInput }) =>
      rt().stickerService.saveCaption(id, input)
  )

  ipcMain.handle(
    'sticker:captionConfig:save',
    (_event, input: StickerCaptionConfigInput) =>
      rt().configStore.saveStickerCaptionConfig(input)
  )

  ipcMain.handle(
    'sticker:captionConfig:test',
    async (_event, input?: StickerCaptionConfigInput) => {
      const runtime = rt()
      const stored = runtime.configStore.getStickerCaptionSecret()
      const baseUrl = (input?.baseUrl?.trim() || stored?.baseUrl || '').replace(
        /\/+$/,
        ''
      )
      const apiKey = input?.apiKey?.trim() || stored?.apiKey || ''
      if (!baseUrl) return { ok: false, message: '请填写 Base URL' }
      if (!apiKey) return { ok: false, message: '请填写 API Key' }

      try {
        const response = await fetch(`${baseUrl}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(15_000)
        })
        if (!response.ok) {
          return { ok: false, message: `连接失败（HTTP ${response.status}）` }
        }
        return { ok: true, message: '连接成功' }
      } catch (error) {
        return { ok: false, message: mapFetchError(error).message }
      }
    }
  )

  const requireWallpaperSelection = (
    selection: WallpaperSelection | null
  ): WallpaperSelection | null => {
    if (!selection) return null
    const normalized = normalizeWallpaperSelection(
      selection,
      rt().configStore.getWallpaperAssets()
    )
    if (!normalized) throw new AppError('not_found', '壁纸不存在')
    return normalized
  }

  ipcMain.handle('wallpaper:import', async () => {
    const runtime = rt()
    const result = await dialog.showOpenDialog({
      title: '导入壁纸',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { imported: [], errors: [] }
    }
    return runtime.wallpaperService.import(result.filePaths)
  })

  ipcMain.handle(
    'wallpaper:rename',
    (_event, { id, name }: { id: string; name: string }) =>
      rt().wallpaperService.rename(id, name)
  )

  ipcMain.handle('wallpaper:usage', () => rt().wallpaperService.usage())

  ipcMain.handle('wallpaper:delete', async (_event, { id }: { id: string }) => {
    await rt().wallpaperService.delete(id)
    return { ok: true }
  })

  ipcMain.handle(
    'wallpaper:setDefault',
    async (_event, { selection }: { selection: WallpaperSelection | null }) => {
      await rt().configStore.setDefaultWallpaper(
        requireWallpaperSelection(selection)
      )
      return { ok: true }
    }
  )

  ipcMain.handle(
    'wallpaper:setConversation',
    async (
      _event,
      { id, selection }: { id: string; selection: WallpaperSelection | null }
    ) => {
      await rt().repo.setWallpaper(id, requireWallpaperSelection(selection))
      return { ok: true }
    }
  )

  ipcMain.handle(
    'wallpaper:saveSettings',
    async (_event, settings: WallpaperSettings) => {
      await rt().configStore.saveWallpaperSettings(settings)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'wallpaper:tintTitleBar',
    (_event, { selection }: { selection: WallpaperSelection | null }) => {
      if (!sessionManager.getCurrentUser()) return { ok: true }
      tintTitleBar(requireWallpaperSelection(selection))
      return { ok: true }
    }
  )

  ipcMain.handle('window:minimize', () => {
    getWindow()?.minimize()
    return { ok: true }
  })

  ipcMain.handle('window:toggleMaximize', () => {
    const win = getWindow()
    if (win) {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    }
    return { maximized: Boolean(win?.isMaximized()) }
  })

  ipcMain.handle('window:close', () => {
    getWindow()?.close()
    return { ok: true }
  })

  ipcMain.handle('window:isMaximized', () => ({
    maximized: Boolean(getWindow()?.isMaximized())
  }))

  ipcMain.handle(
    'config:saveImageProfile',
    (_event, input: ImageProfileInput) => rt().configStore.saveImageProfile(input)
  )

  ipcMain.handle(
    'config:deleteImageProfile',
    async (_event, { id }: { id: string }) => {
      await rt().configStore.deleteImageProfile(id)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'config:setActiveImageProfile',
    async (_event, { id }: { id: string }) => {
      await rt().configStore.setActiveImageProfile(id)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'config:testImageConnection',
    async (_event, input: ImageProfileInput) => {
      const stored = input.id
        ? rt().configStore.getImageProfileSecret(input.id)
        : null
      return testImageConnection(resolveImageInput(input, stored))
    }
  )

  ipcMain.handle(
    'config:listComfyCheckpoints',
    async (_event, input: ImageProfileInput) => {
      const stored = input.id
        ? rt().configStore.getImageProfileSecret(input.id)
        : null
      return listComfyCheckpoints(resolveImageInput(input, stored))
    }
  )

  ipcMain.handle('conversation:list', () => rt().repo.list())

  ipcMain.handle(
    'conversation:get',
    (_event, { id }: { id: string }) => rt().repo.get(id)
  )

  ipcMain.handle(
    'conversation:create',
    (_event, { profileId, personaId }: { profileId: string; personaId?: string | null }) =>
      rt().repo.create(profileId, personaId ?? null)
  )

  ipcMain.handle(
    'conversation:rename',
    (_event, { id, title }: { id: string; title: string }) =>
      rt().repo.rename(id, title)
  )

  ipcMain.handle('conversation:delete', async (_event, { id }: { id: string }) => {
    const runtime = rt()
    runtime.turnService.abort(id)
    if (runtime.imageService.busyConversationId() === id) {
      await runtime.imageService.abort(id)
    }
    await runtime.repo.delete(id)
    return { ok: true }
  })

  ipcMain.handle(
    'conversation:setProfile',
    async (_event, { id, profileId }: { id: string; profileId: string }) => {
      await rt().repo.setProfile(id, profileId)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'conversation:setPersona',
    async (
      _event,
      { id, personaId }: { id: string; personaId: string | null }
    ) => {
      const runtime = rt()
      if (personaId && !runtime.configStore.getPersona(personaId)) {
        throw new AppError('not_found', '人格不存在')
      }
      await runtime.repo.setPersona(id, personaId)
      return { ok: true }
    }
  )

  ipcMain.handle('chat:abort', async (_event, { conversationId }: { conversationId: string }) => {
    rt().turnService.abort(conversationId)
    return { ok: true }
  })

  ipcMain.handle('memory:list', (_event, input: MemoryQuery) =>
    rt().memoryHandlers.list(input)
  )
  ipcMain.handle('memory:add', (_event, input: MemoryAddInput) =>
    rt().memoryHandlers.add(input)
  )
  ipcMain.handle('memory:update', (_event, input: MemoryUpdateInput) =>
    rt().memoryHandlers.update(input)
  )
  ipcMain.handle('memory:delete', (_event, input: MemoryDeleteInput) =>
    rt().memoryHandlers.remove(input)
  )
  ipcMain.handle('memory:clear', (_event, input: MemoryQuery) =>
    rt().memoryHandlers.clear(input)
  )
  ipcMain.handle('memory:graph', () => {
    const runtime = rt()
    return loadMemoryGraph({
      memoryStore: runtime.memoryStore,
      repo: runtime.repo,
      configStore: runtime.configStore
    })
  })
  ipcMain.handle('memory:exportArchive', () => rt().exportArchive())
  ipcMain.handle('memory:rebuildIndex', () => rt().rebuildIndex())

  ipcMain.handle(
    'diary:list',
    (_event, { personaId }: { personaId: string | null }) =>
      rt().diaryService.list(personaId)
  )
  ipcMain.handle(
    'diary:generate',
    (_event, { personaId, date }: { personaId: string | null; date: string }) =>
      rt().diaryService.generate(personaId, date)
  )
  ipcMain.handle('diary:update', (_event, input: DiaryUpdateInput) =>
    rt().diaryService.update(input)
  )
  ipcMain.handle(
    'diary:delete',
    async (_event, { personaId, date }: { personaId: string | null; date: string }) => {
      await rt().diaryService.delete(personaId, date)
      return { ok: true }
    }
  )

  ipcMain.handle('chat:send', async (_event, input: ChatSendInput) => {
    const runtime = rt()
    if (runtime.imageService.busyConversationId() === input.conversationId) {
      throw new AppError('server', '请先停止当前生成')
    }
    await runtime.turnService.start(input)
    return { ok: true }
  })

  ipcMain.handle(
    'chat:image:pick',
    async (_event, { conversationId }: { conversationId: string }) => {
      const runtime = rt()
      await runtime.repo.get(conversationId)
      const picked = await dialog.showOpenDialog({
        title: '选择图片',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }
        ]
      })
      if (picked.canceled || picked.filePaths.length === 0) {
        return { imported: [], errors: [] }
      }
      return importChatImages(
        picked.filePaths,
        runtime.mediaRoots.images,
        conversationId
      )
    }
  )

  ipcMain.handle(
    'chat:image:discard',
    async (
      _event,
      { conversationId, file }: { conversationId: string; file: string }
    ) => {
      await rt().repo.discardImageIfUnreferenced(conversationId, file)
      return { ok: true }
    }
  )

  ipcMain.handle(
    'image:generate',
    (_event, input: ImageGenerateInput) => rt().imageService.generate(input)
  )

  ipcMain.handle(
    'image:abort',
    (_event, { conversationId }: { conversationId: string }) =>
      rt().imageService.abort(conversationId)
  )

  ipcMain.handle(
    'image:reveal',
    async (_event, { conversationId, file }: { conversationId: string; file: string }) => {
      const root = resolve(rt().mediaRoots.images)
      const target = resolve(root, conversationId, file)

      if (!target.startsWith(`${root}${sep}`)) {
        throw new AppError('not_found', '图片不存在')
      }

      shell.showItemInFolder(target)
      return { ok: true }
    }
  )

  ipcMain.handle('qq:status', () => rt().qqService.getStatus())

  ipcMain.handle('qq:saveConfig', async (_event, input: QqConfigInput) => {
    const runtime = rt()
    await runtime.configStore.saveQqConfig(input)
    await runtime.qqService.restart()
    return runtime.qqService.getStatus()
  })
}
