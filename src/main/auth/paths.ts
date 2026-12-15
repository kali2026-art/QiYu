import { join } from 'node:path'

export interface AppDataPaths {
  environment: 'dev' | 'release' | 'test'
  baseDir: string
  usersDir: string
  accountsFile: string
  sessionFile: string
}

export function resolveAppDataPaths(options: {
  isPackaged: boolean
  envDataDir?: string
  localAppDataDir?: string
  roamingAppDataDir?: string
}): AppDataPaths {
  const envDir = options.envDataDir?.trim()
  let environment: 'dev' | 'release' | 'test'
  let baseDir: string

  if (envDir) {
    environment = 'test'
    baseDir = envDir
  } else {
    const localRoot =
      options.localAppDataDir?.trim() ||
      options.roamingAppDataDir?.trim() ||
      process.cwd()
    environment = options.isPackaged ? 'release' : 'dev'
    // 统一本机账号与用户数据根目录，避免开发版与打包版同名账号分裂或数据割裂；
    // 私人数据始终保存在系统 %LOCALAPPDATA%\Qiyu 下，绝不进入代码仓库或发行包。
    baseDir = join(localRoot, 'Qiyu')
  }

  return {
    environment,
    baseDir,
    usersDir: join(baseDir, 'users'),
    accountsFile: join(baseDir, 'accounts.json'),
    sessionFile: join(baseDir, 'session.json')
  }
}
