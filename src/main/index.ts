import {
  app,
  BrowserWindow,
  Menu,
  nativeImage,
  protocol,
  net,
  session,
  shell,
  safeStorage
} from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ChatService } from './chat/service'
import { TurnService } from './chat/turn'
import { DiaryService } from './diary/service'
import { DiaryStore } from './diary/store'
import { registerIpc } from './ipc'
import { resolveMediaPath } from './media'
import { exportMemoryArchive } from './memory/archive'
import { MemoryExtractor } from './memory/extractor'
import { rebuildMemoryIndex } from './memory/rebuild'
import { MemoryStore } from './memory/store'
import { QqService } from './qq/service'
import type {
  MemoryArchiveResult,
  MemoryRebuildResult,
  WallpaperSelection
} from '../shared/types'
import { cleanupStaleTmp, ensureDir } from './storage/fs'
import { ConfigStore } from './storage/config'
import { ConversationRepo } from './storage/conversations'
import { StickerService } from './stickers/service'
import { VoiceService } from './voice/service'
import { WallpaperService, type WallpaperImageCodec } from './wallpaper/service'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

let mainWindow: BrowserWindow | null = null

const gotLock = app.requestSingleInstanceLock()

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(bootstrap).catch((error) => {
    console.error(error)
    app.quit()
  })
}

async function bootstrap(): Promise<void> {
  app.setName('AI Chat')

  // 去掉 Windows/Linux 的原生菜单栏，改用渲染层自定义标题条
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)

  const dataDir = process.env.AI_CHAT_DATA_DIR ?? app.getPath('userData')
  const imagesDir = join(dataDir, 'images')
  const stickersDir = join(dataDir, 'stickers')
  const wallpapersDir = join(dataDir, 'wallpapers')
  const voiceDir = join(dataDir, 'voice')

  await ensureDir(dataDir)
  await ensureDir(stickersDir)
  await ensureDir(wallpapersDir)
  await ensureDir(voiceDir)
  await cleanupStaleTmp(dataDir, 24 * 60 * 60 * 1000)

  const configStore = new ConfigStore(dataDir, {
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encryptString: (text) => safeStorage.encryptString(text),
    decryptString: (buffer) => safeStorage.decryptString(buffer)
  })
  await configStore.load()

  const repo = new ConversationRepo(dataDir)
  await repo.init()

  const memoryStore = new MemoryStore(dataDir)
  const chatService = new ChatService()
  const diaryStore = new DiaryStore(dataDir)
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
      mainWindow?.webContents.send('memory:updated', {
        conversationId,
        personaId
      })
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
      mainWindow?.webContents.send('diary:updated', { personaId })
    },
    onError: (error) => {
      console.error('日记生成失败', error)
    }
  })

  void exportArchive().catch((error) => {
    console.error('记忆档案导出失败', error)
  })

  protocol.handle('media', async (request) => {
    const filePath = resolveMediaPath(request.url, {
      images: imagesDir,
      stickers: stickersDir,
      wallpapers: wallpapersDir,
      voice: voiceDir
    })
    if (!filePath) return new Response('Not found', { status: 404 })
    try {
      return await net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  if (!process.env.ELECTRON_RENDERER_URL) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; connect-src 'none'; img-src 'self' data: https: media:; media-src 'self' media:; style-src 'self' 'unsafe-inline'; script-src 'self'"
          ]
        }
      })
    })
  }

  const wallpaperService = new WallpaperService(
    wallpapersDir,
    configStore,
    repo,
    nativeWallpaperCodec
  )

  const tintTitleBar = (_selection: WallpaperSelection | null): void => {
    // Windows/Linux 已改用无边框透明自绘窗口控制按钮，无需再覆盖原生纯色色块
  }

  const stickerService = new StickerService(stickersDir, configStore)
  const voiceService = new VoiceService({ config: configStore, voiceDir })

  const emit = (channel: string, payload: unknown): void => {
    mainWindow?.webContents.send(channel, payload)
  }

  const turnService = new TurnService({
    configStore,
    repo,
    chatService,
    stickerService,
    memoryStore,
    diaryService,
    imagesRoot: imagesDir,
    emit,
    onTurnComplete: (conversationId, personaId) => {
      memoryExtractor.schedule(conversationId, personaId)
    }
  })

  const qqService = new QqService({
    dataDir,
    configStore,
    repo,
    turnService,
    stickerService,
    voiceService,
    voiceDir,
    emit,
    onStatus: (status) => emit('qq:status', status),
    log: (message, error) => {
      console.error(message, error)
    }
  })

  registerIpc({
    configStore,
    repo,
    turnService,
    qqService,
    stickerService,
    voiceService,
    wallpaperService,
    tintTitleBar,
    memoryStore,
    diaryService,
    imagesRoot: imagesDir,
    getWindow: () => mainWindow,
    exportArchive,
    rebuildIndex
  })

  createWindow()

  // 配置启用时启动 QQ 通道；失败只记录状态，不影响主窗口使用
  void qqService.restart()

  // 清理超出上限的历史语音缓存，失败只记录日志
  void voiceService.prune().catch((error) => {
    console.error('语音缓存清理失败', error)
  })

  app.on('will-quit', () => {
    void qqService.stop(false)
  })

  // 启动后补写缺失的日记，失败只记录日志，不阻塞使用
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

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

function createWindow(): void {
  const isMac = process.platform === 'darwin'

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#f5f2ec',
    ...(isMac
      ? {
          titleBarStyle: 'hidden',
          trafficLightPosition: { x: 14, y: 13 }
        }
      : {
          frame: false
        }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // 从集成终端（VS Code / Trae）等带隐藏启动信息的进程启动时，
  // 系统会忽略首次 ShowWindow，且 ready-to-show 在 dev 模式下可能不触发，
  // 这里多加几个兜底时机，确保窗口一定会显示出来
  const revealWindow = (): void => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isVisible()) return
    mainWindow.show()
    mainWindow.focus()
  }

  mainWindow.on('ready-to-show', () => {
    revealWindow()
    setTimeout(revealWindow, 150)
  })
  mainWindow.webContents.on('did-finish-load', revealWindow)
  setTimeout(revealWindow, 3000)
  const notifyMaximized = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('window:maximized', {
      maximized: mainWindow.isMaximized()
    })
  }
  mainWindow.on('maximize', notifyMaximized)
  mainWindow.on('unmaximize', notifyMaximized)
  mainWindow.on('enter-full-screen', notifyMaximized)
  mainWindow.on('leave-full-screen', notifyMaximized)
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

const nativeWallpaperCodec: WallpaperImageCodec = {
  async normalize(file, maxEdge) {
    const image = nativeImage.createFromPath(file)
    if (image.isEmpty()) return null

    let target = image
    const { width, height } = image.getSize()
    const longest = Math.max(width, height)
    if (longest > maxEdge) {
      const ratio = maxEdge / longest
      target = image.resize({
        width: Math.max(1, Math.round(width * ratio)),
        height: Math.max(1, Math.round(height * ratio)),
        quality: 'good'
      })
    }

    return hasAlphaChannel(target)
      ? { data: target.toPNG(), extension: '.png' }
      : { data: target.toJPEG(90), extension: '.jpg' }
  }
}

function hasAlphaChannel(image: Electron.NativeImage): boolean {
  const bitmap = image.toBitmap()
  for (let index = 3; index < bitmap.length; index += 4 * 37) {
    if (bitmap[index] < 255) return true
  }
  return false
}
