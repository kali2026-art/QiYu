import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  AuthBootstrapState,
  AuthChangePasswordInput,
  AuthLoginInput,
  AuthProviderKind,
  AuthRegisterInput,
  AuthUserView
} from '../../shared/auth'
import { AppError } from '../errors'
import type { SafeStorageLike } from '../storage/config'
import {
  atomicWriteJson,
  ensureDir,
  KeyedQueue,
  readJson,
  removeIfExists
} from '../storage/fs'
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword
} from './crypto'
import type { AppDataPaths } from './paths'

const USERNAME_MIN = 2
const USERNAME_MAX = 32
const PASSWORD_MIN = 6
const PASSWORD_MAX = 128
const MAX_FAILED_ATTEMPTS = 5
const LOCK_DURATION_MS = 60_000
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

interface StoredAccount {
  id: string
  username: string
  usernameLower: string
  passwordHash: string
  provider: AuthProviderKind
  createdAt: number
  updatedAt: number
  failedAttempts: number
  lockedUntil: number
}

interface AccountsFile {
  version: 1
  accounts: StoredAccount[]
}

interface PersistedSessionFile {
  version: 1
  userId: string
  tokenHash: string
  tokenEnc?: string
  tokenPlain?: string
  expiresAt: number
  createdAt: number
}

export interface AuthProvider {
  readonly kind: AuthProviderKind
  register(input: AuthRegisterInput): Promise<AuthUserView>
  login(input: AuthLoginInput): Promise<AuthUserView>
  changePassword(userId: string, input: AuthChangePasswordInput): Promise<void>
}

function toUserView(account: StoredAccount): AuthUserView {
  return {
    id: account.id,
    username: account.username,
    provider: account.provider,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt
  }
}

function normalizeUsername(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) {
    throw new AppError(
      'auth',
      `用户名长度需在 ${USERNAME_MIN} 到 ${USERNAME_MAX} 个字符之间`
    )
  }
  if (/[\r\n\t/\\:*?"<>|]/.test(trimmed)) {
    throw new AppError('auth', '用户名不能包含特殊控制或路径字符')
  }
  return trimmed
}

function validatePassword(raw: string, field = '密码'): string {
  if (typeof raw !== 'string' || raw.length < PASSWORD_MIN) {
    throw new AppError('auth', `${field}至少需要 ${PASSWORD_MIN} 个字符`)
  }
  if (raw.length > PASSWORD_MAX) {
    throw new AppError('auth', `${field}长度不能超过 ${PASSWORD_MAX} 个字符`)
  }
  return raw
}

export class LocalAuthStore implements AuthProvider {
  readonly kind: AuthProviderKind = 'local'
  private readonly queue = new KeyedQueue()
  private accounts: StoredAccount[] = []
  private loaded = false

  constructor(
    private readonly paths: AppDataPaths,
    private readonly safeStorage: SafeStorageLike
  ) {}

  async load(): Promise<void> {
    await ensureDir(this.paths.baseDir)
    await ensureDir(this.paths.usersDir)
    const file = await readJson<AccountsFile>(this.paths.accountsFile)
    this.accounts = Array.isArray(file?.accounts) ? file.accounts : []
    this.loaded = true
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) await this.load()
  }

  private async saveAccounts(): Promise<void> {
    await atomicWriteJson(this.paths.accountsFile, {
      version: 1,
      accounts: this.accounts
    } satisfies AccountsFile)
  }

  userDirOf(userId: string): string {
    return join(this.paths.usersDir, userId)
  }

  async getBootstrapState(
    activeUser: AuthUserView | null
  ): Promise<AuthBootstrapState> {
    await this.ensureLoaded()
    return {
      initialized: true,
      hasUsers: this.accounts.length > 0,
      user: activeUser,
      environment: this.paths.environment
    }
  }

  async register(input: AuthRegisterInput): Promise<AuthUserView> {
    return this.queue.run('accounts', async () => {
      await this.ensureLoaded()
      const username = normalizeUsername(input.username)
      const password = validatePassword(input.password)
      const usernameLower = username.toLowerCase()

      if (this.accounts.some((a) => a.usernameLower === usernameLower)) {
        throw new AppError('auth', '该用户名已被注册')
      }

      const now = Date.now()
      const passwordHash = await hashPassword(password)
      const account: StoredAccount = {
        id: randomUUID(),
        username,
        usernameLower,
        passwordHash,
        provider: 'local',
        createdAt: now,
        updatedAt: now,
        failedAttempts: 0,
        lockedUntil: 0
      }

      await ensureDir(this.userDirOf(account.id))
      this.accounts.push(account)
      await this.saveAccounts()

      if (input.remember) {
        await this.persistSession(account.id)
      } else {
        await this.clearPersistedSession()
      }

      return toUserView(account)
    })
  }

  async login(input: AuthLoginInput): Promise<AuthUserView> {
    return this.queue.run('accounts', async () => {
      await this.ensureLoaded()
      const username = normalizeUsername(input.username)
      const password = validatePassword(input.password)
      const usernameLower = username.toLowerCase()

      const account = this.accounts.find(
        (a) => a.usernameLower === usernameLower
      )
      if (!account) {
        throw new AppError('auth', '用户名或密码错误')
      }

      const now = Date.now()
      if (account.lockedUntil > now) {
        const seconds = Math.ceil((account.lockedUntil - now) / 1000)
        throw new AppError(
          'rate_limit',
          `连续输错密码次数过多，请 ${seconds} 秒后再试`
        )
      }

      const ok = await verifyPassword(password, account.passwordHash)
      if (!ok) {
        account.failedAttempts += 1
        if (account.failedAttempts >= MAX_FAILED_ATTEMPTS) {
          account.lockedUntil = Date.now() + LOCK_DURATION_MS
          account.failedAttempts = 0
        }
        await this.saveAccounts()
        if (account.lockedUntil > Date.now()) {
          throw new AppError(
            'rate_limit',
            `连续输错密码 ${MAX_FAILED_ATTEMPTS} 次，已锁定 60 秒`
          )
        }
        throw new AppError('auth', '用户名或密码错误')
      }

      if (account.failedAttempts > 0 || account.lockedUntil > 0) {
        account.failedAttempts = 0
        account.lockedUntil = 0
        await this.saveAccounts()
      }

      if (input.remember) {
        await this.persistSession(account.id)
      } else {
        await this.clearPersistedSession()
      }

      return toUserView(account)
    })
  }

  async changePassword(
    userId: string,
    input: AuthChangePasswordInput
  ): Promise<void> {
    return this.queue.run('accounts', async () => {
      await this.ensureLoaded()
      const account = this.accounts.find((a) => a.id === userId)
      if (!account) throw new AppError('not_found', '当前账号不存在')

      const currentPassword = validatePassword(input.currentPassword, '原密码')
      const newPassword = validatePassword(input.newPassword, '新密码')
      if (currentPassword === newPassword) {
        throw new AppError('auth', '新密码不能与原密码相同')
      }

      const ok = await verifyPassword(currentPassword, account.passwordHash)
      if (!ok) {
        throw new AppError('auth', '原密码不正确')
      }

      account.passwordHash = await hashPassword(newPassword)
      account.updatedAt = Date.now()
      account.failedAttempts = 0
      account.lockedUntil = 0
      await this.saveAccounts()

      // 修改密码后轮换持久化会话令牌，避免旧令牌继续有效
      const existingSession = await readJson<PersistedSessionFile>(
        this.paths.sessionFile
      )
      if (existingSession?.userId === userId) {
        await this.persistSession(userId)
      }
    })
  }

  async verifyUserPassword(userId: string, password: string): Promise<void> {
    await this.ensureLoaded()
    const account = this.accounts.find((a) => a.id === userId)
    if (!account) throw new AppError('not_found', '当前账号不存在')
    const rawPassword = validatePassword(password, '密码')
    const ok = await verifyPassword(rawPassword, account.passwordHash)
    if (!ok) {
      throw new AppError('auth', '密码不正确，无法注销账号')
    }
  }

  async deleteAccount(userId: string, password: string): Promise<void> {
    return this.queue.run('accounts', async () => {
      await this.ensureLoaded()
      const index = this.accounts.findIndex((a) => a.id === userId)
      if (index === -1) throw new AppError('not_found', '当前账号不存在')

      const account = this.accounts[index]
      const rawPassword = validatePassword(password, '密码')
      const ok = await verifyPassword(rawPassword, account.passwordHash)
      if (!ok) {
        throw new AppError('auth', '密码不正确，无法注销账号')
      }

      this.accounts.splice(index, 1)
      await this.saveAccounts()

      const existingSession = await readJson<PersistedSessionFile>(
        this.paths.sessionFile
      )
      if (existingSession?.userId === userId) {
        await this.clearPersistedSession()
      }

      await rm(this.userDirOf(userId), { recursive: true, force: true })
    })
  }

  async restoreRememberedSession(): Promise<AuthUserView | null> {
    await this.ensureLoaded()
    const saved = await readJson<PersistedSessionFile>(this.paths.sessionFile)
    if (!saved || typeof saved.userId !== 'string') return null
    if (typeof saved.expiresAt !== 'number' || saved.expiresAt <= Date.now()) {
      await this.clearPersistedSession()
      return null
    }

    const token = this.decryptSessionToken(saved)
    if (!token || hashSessionToken(token) !== saved.tokenHash) {
      await this.clearPersistedSession()
      return null
    }

    const account = this.accounts.find((a) => a.id === saved.userId)
    if (!account) {
      await this.clearPersistedSession()
      return null
    }
    return toUserView(account)
  }

  async persistSession(userId: string): Promise<void> {
    const token = generateSessionToken()
    const tokenHash = hashSessionToken(token)
    const now = Date.now()
    const payload: PersistedSessionFile = {
      version: 1,
      userId,
      tokenHash,
      expiresAt: now + SESSION_TTL_MS,
      createdAt: now
    }
    if (this.safeStorage.isEncryptionAvailable()) {
      payload.tokenEnc = this.safeStorage.encryptString(token).toString('base64')
    } else {
      payload.tokenPlain = token
    }
    await atomicWriteJson(this.paths.sessionFile, payload)
  }

  async clearPersistedSession(): Promise<void> {
    await removeIfExists(this.paths.sessionFile)
  }

  private decryptSessionToken(saved: PersistedSessionFile): string | null {
    try {
      if (saved.tokenEnc && this.safeStorage.isEncryptionAvailable()) {
        return this.safeStorage.decryptString(
          Buffer.from(saved.tokenEnc, 'base64')
        )
      }
      if (saved.tokenPlain) return saved.tokenPlain
      return null
    } catch {
      return null
    }
  }
}
