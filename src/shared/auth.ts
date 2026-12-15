export type AuthProviderKind = 'local' | 'cloud'

export interface AuthUserView {
  id: string
  username: string
  provider: AuthProviderKind
  createdAt: number
  updatedAt: number
}

export interface AuthBootstrapState {
  initialized: boolean
  hasUsers: boolean
  user: AuthUserView | null
  environment: 'dev' | 'release' | 'test'
}

export interface AuthRegisterInput {
  username: string
  password: string
  remember?: boolean
}

export interface AuthLoginInput {
  username: string
  password: string
  remember?: boolean
}

export interface AuthChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export interface AuthSessionResult {
  user: AuthUserView
}

/**
 * 为未来云端账号与跨设备同步预留的扩展接口（当前仅本地实现，不发起网络请求）
 */
export interface CloudSyncAdapter {
  readonly kind: AuthProviderKind
  syncConversations?(userId: string): Promise<void>
  syncMemories?(userId: string): Promise<void>
  syncConfig?(userId: string): Promise<void>
}
