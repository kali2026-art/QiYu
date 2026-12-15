import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../../src/main/auth/crypto'
import { resolveAppDataPaths } from '../../src/main/auth/paths'
import { SessionManager } from '../../src/main/auth/runtime'
import { LocalAuthStore } from '../../src/main/auth/store'
import type { SafeStorageLike } from '../../src/main/storage/config'

const tempDirs: string[] = []

async function makeTempDir(prefix = 'qiyu-auth-test-'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

const mockSafeStorage: SafeStorageLike = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(plain, 'utf8'),
  decryptString: (buf) => buf.toString('utf8')
}

const noopWallpaperCodec = {
  normalize: async () => null
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

describe('Password crypto (scrypt)', () => {
  it('使用随机盐值生成 scrypt 哈希且不明文保存密码', async () => {
    const h1 = await hashPassword('SecretPass123')
    const h2 = await hashPassword('SecretPass123')
    expect(h1).toMatch(/^scrypt\$16384\$8\$1\$/)
    expect(h1).not.toContain('SecretPass123')
    expect(h1).not.toBe(h2)
    expect(await verifyPassword('SecretPass123', h1)).toBe(true)
    expect(await verifyPassword('WrongPass', h1)).toBe(false)
  })
})

describe('Dev / Release 数据目录隔离', () => {
  it('正确区分 Dev、Release 与测试环境变量目录', () => {
    const devPaths = resolveAppDataPaths({
      isPackaged: false,
      localAppDataDir: 'C:\\Users\\Demo\\AppData\\Local',
      roamingAppDataDir: 'C:\\Users\\Demo\\AppData\\Roaming'
    })
    const releasePaths = resolveAppDataPaths({
      isPackaged: true,
      localAppDataDir: 'C:\\Users\\Demo\\AppData\\Local',
      roamingAppDataDir: 'C:\\Users\\Demo\\AppData\\Roaming'
    })
    const testPaths = resolveAppDataPaths({
      isPackaged: false,
      envDataDir: 'D:\\tmp\\test-data',
      localAppDataDir: 'C:\\Users\\Demo\\AppData\\Local',
      roamingAppDataDir: 'C:\\Users\\Demo\\AppData\\Roaming'
    })

    expect(devPaths.environment).toBe('dev')
    expect(devPaths.baseDir).toBe(join('C:\\Users\\Demo\\AppData\\Local', 'Qiyu'))

    expect(releasePaths.environment).toBe('release')
    expect(releasePaths.baseDir).toBe(join('C:\\Users\\Demo\\AppData\\Local', 'Qiyu'))

    expect(testPaths.environment).toBe('test')
    expect(testPaths.baseDir).toBe('D:\\tmp\\test-data')
  })
})

describe('LocalAuthStore 账号认证与安全策略', () => {
  it('支持注册、独立 UUID、重复用户名拦截、密码错误锁定、修改密码与记住登录状态', async () => {
    const baseDir = await makeTempDir()
    const paths = resolveAppDataPaths({ isPackaged: false, envDataDir: baseDir })
    const store = new LocalAuthStore(paths, mockSafeStorage)

    const user = await store.register({
      username: 'Alice',
      password: 'Password123',
      remember: true
    })
    expect(user.id).not.toBe('Alice')
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/i)

    // 大小写不敏感查重
    await expect(
      store.register({ username: 'alice', password: 'Password456' })
    ).rejects.toThrow('该用户名已被注册')

    // 异常输入拦截
    await expect(
      store.register({ username: 'a', password: 'Password123' })
    ).rejects.toThrow()
    await expect(
      store.register({ username: 'Bob', password: '123' })
    ).rejects.toThrow()

    // 磁盘 accounts.json 不含明文密码
    const rawAccounts = await readFile(paths.accountsFile, 'utf8')
    expect(rawAccounts).not.toContain('Password123')

    // 记住登录状态可恢复
    const restored = await store.restoreRememberedSession()
    expect(restored?.id).toBe(user.id)

    // 连续 5 次输错密码触发锁定
    for (let i = 0; i < 4; i += 1) {
      await expect(
        store.login({ username: 'Alice', password: 'WrongPassword' })
      ).rejects.toThrow('用户名或密码错误')
    }
    await expect(
      store.login({ username: 'Alice', password: 'WrongPassword' })
    ).rejects.toThrow('已锁定')

    // 修改密码并清理旧会话
    await store.changePassword(user.id, {
      currentPassword: 'Password123',
      newPassword: 'NewPassword456'
    })
    await expect(
      store.login({ username: 'Alice', password: 'Password123' })
    ).rejects.toThrow('用户名或密码错误')

    const loggedIn = await store.login({
      username: 'Alice',
      password: 'NewPassword456',
      remember: false
    })
    expect(loggedIn.id).toBe(user.id)
    expect(await store.restoreRememberedSession()).toBeNull()

    // 注销账号需校验密码并彻底清理凭据与数据目录
    await expect(store.deleteAccount(user.id, 'WrongPass')).rejects.toThrow('密码不正确')
    await store.deleteAccount(user.id, 'NewPassword456')
    await expect(
      store.login({ username: 'Alice', password: 'NewPassword456' })
    ).rejects.toThrow('用户名或密码错误')
  })
})

describe('SessionManager 多账号后端隔离', () => {
  it('未登录拒绝数据访问，不同账号之间会话、配置、记忆完全隔离', async () => {
    const baseDir = await makeTempDir()
    const paths = resolveAppDataPaths({ isPackaged: false, envDataDir: baseDir })
    const authStore = new LocalAuthStore(paths, mockSafeStorage)
    const manager = new SessionManager({
      paths,
      authStore,
      safeStorage: mockSafeStorage,
      wallpaperCodec: noopWallpaperCodec,
      emit: () => {}
    })

    await manager.bootstrap()
    expect(() => manager.requireRuntime()).toThrow('未登录')

    // 账号 A 写入私人数据
    await manager.register({ username: 'UserA', password: 'PasswordA1!' })
    const rtA = manager.requireRuntime()
    await rtA.configStore.saveProfile({
      name: 'A-Model',
      baseUrl: 'https://example.com/v1',
      model: 'gpt-4o',
      apiKey: 'sk-user-a-secret-key',
      temperature: 0.7
    })
    const convA = await rtA.repo.create(
      rtA.configStore.getActiveProfileView()!.id,
      null
    )
    await rtA.repo.rename(convA.id, 'UserA Private Chat')

    // 退出登录后拒绝访问
    await manager.logout()
    expect(() => manager.requireRuntime()).toThrow('未登录')

    // 注册账号 B，验证看不到账号 A 的任何数据
    await manager.register({ username: 'UserB', password: 'PasswordB1!' })
    const rtB = manager.requireRuntime()
    expect(rtB.configStore.getView().profiles).toHaveLength(0)
    expect(await rtB.repo.list()).toHaveLength(0)

    // 切回账号 A，数据完整保留
    await manager.login({ username: 'UserA', password: 'PasswordA1!' })
    const rtA2 = manager.requireRuntime()
    const convsA = await rtA2.repo.list()
    expect(convsA).toHaveLength(1)
    expect(convsA[0].title).toBe('UserA Private Chat')
    expect(rtA2.configStore.getView().profiles).toHaveLength(1)

    await manager.dispose()
  })
})
