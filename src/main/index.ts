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
import type { WallpaperSelection } from '../shared/types'
import { resolveAppDataPaths } from './auth/paths'
import { SessionManager } from './auth/runtime'
import { LocalAuthStore } from './auth/store'
import { registerIpc } from './ipc'
import { resolveMediaPath } from './media'
import type { SafeStorageLike } from './storage/config'
import type { WallpaperImageCodec } from './wallpaper/service'

// 确保本机回环地址（Vite dev server、本地 Ollama / SD WebUI / ComfyUI / QQ NapCat）
// 永远直连，绝不误走系统代理（如 127.0.0.1:10808 未开启时导致 ERR_CONNECTION_REFUSED 白屏）
app.commandLine.appendSwitch('proxy-bypass-list', '<local>;localhost;127.0.0.1;[::1]')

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

// 测试隔离环境（AI_CHAT_DATA_DIR）允许并行启动独立实例，不与用户正在使用的桌面端互斥
const gotLock = process.env.AI_CHAT_DATA_DIR
  ? true
  : app.requestSingleInstanceLock()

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

  const paths = resolveAppDataPaths({
    isPackaged: app.isPackaged,
    envDataDir: process.env.AI_CHAT_DATA_DIR,
    localAppDataDir: process.env.LOCALAPPDATA,
    roamingAppDataDir: app.getPath('appData')
  })

  const safeStorageAdapter: SafeStorageLike = {
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encryptString: (text) => safeStorage.encryptString(text),
    decryptString: (buffer) => safeStorage.decryptString(buffer)
  }

  const authStore = new LocalAuthStore(paths, safeStorageAdapter)
  const sessionManager = new SessionManager({
    paths,
    authStore,
    safeStorage: safeStorageAdapter,
    wallpaperCodec: nativeWallpaperCodec,
    emit: (channel, payload) => {
      mainWindow?.webContents.send(channel, payload)
    }
  })

  await sessionManager.bootstrap()

  protocol.handle('media', async (request) => {
    const roots = sessionManager.getMediaRoots()
    if (!roots) return new Response('Unauthorized', { status: 401 })
    const filePath = resolveMediaPath(request.url, roots)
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

  const tintTitleBar = (_selection: WallpaperSelection | null): void => {
    // Windows/Linux 已改用无边框透明自绘窗口控制按钮，无需再覆盖原生纯色色块
  }

  registerIpc({
    sessionManager,
    tintTitleBar,
    getWindow: () => mainWindow
  })

  createWindow()

  app.on('will-quit', () => {
    void sessionManager.dispose()
  })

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
    loadDevRendererWithRetry(mainWindow, devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function loadDevRendererWithRetry(
  win: BrowserWindow,
  rawUrl: string,
  attempt = 0
): void {
  if (win.isDestroyed()) return
  // Windows 下优先将 localhost 归一为 127.0.0.1，避免 ::1 / IPv4 双栈不一致引发拒绝连接
  const targetUrl =
    attempt % 2 === 1
      ? rawUrl.replace('://localhost:', '://127.0.0.1:')
      : rawUrl

  win.loadURL(targetUrl).catch((error) => {
    if (win.isDestroyed()) return
    if (attempt < 8) {
      setTimeout(
        () => loadDevRendererWithRetry(win, rawUrl, attempt + 1),
        250
      )
    } else {
      console.error(`Failed to load dev renderer (${targetUrl}):`, error)
    }
  })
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
