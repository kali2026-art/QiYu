import { useEffect, useState, type FormEvent } from 'react'
import type {
  AuthBootstrapState,
  AuthLoginInput,
  AuthRegisterInput
} from '@shared/auth'

export interface AuthViewProps {
  auth: AuthBootstrapState
  busy: boolean
  onLogin: (input: AuthLoginInput) => Promise<void>
  onRegister: (input: AuthRegisterInput) => Promise<unknown>
}

const IPC_PREFIX = /^Error invoking remote method '[^']+': (?:(?:App)?Error: )?/

function formatAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(IPC_PREFIX, '')
}

export default function AuthView({
  auth,
  busy,
  onLogin,
  onRegister
}: AuthViewProps): JSX.Element {
  const [mode, setMode] = useState<'login' | 'register'>(
    auth.hasUsers ? 'login' : 'register'
  )
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!auth.hasUsers) {
      setMode('register')
    }
  }, [auth.hasUsers])

  function switchMode(next: 'login' | 'register'): void {
    setMode(next)
    setError(null)
    setUsername('')
    setPassword('')
    setConfirmPassword('')
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    setError(null)

    const trimmedName = username.trim()
    if (trimmedName.length < 2 || trimmedName.length > 32) {
      setError('用户名长度需在 2 到 32 个字符之间')
      return
    }
    if (password.length < 6) {
      setError('密码至少需要 6 个字符')
      return
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }

    try {
      if (mode === 'register') {
        await onRegister({
          username: trimmedName,
          password,
          remember
        })
      } else {
        await onLogin({
          username: trimmedName,
          password,
          remember
        })
      }
    } catch (caught) {
      setError(formatAuthError(caught))
    }
  }

  return (
    <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="glass glass-sheen animate-pop-in w-full max-w-[440px] rounded-[28px] p-7">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-accent-soft text-accent-deep shadow-[var(--nm-out-xs)]">
            <span aria-hidden="true" className="serif text-lg font-semibold">
              栖
            </span>
          </div>
          <h1 className="serif text-[22px] font-semibold tracking-wide text-ink">
            {auth.hasUsers ? '欢迎回到栖语' : '创建你的本地账号'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-tertiary">
            {auth.hasUsers
              ? '每位用户的对话、记忆、角色与密钥均完全独立隔离存储'
              : '首次使用请先创建本地账号，所有数据仅保存在当前设备'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="账号操作"
          className="glass-sunken mt-5 grid grid-cols-2 gap-1 rounded-2xl p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => switchMode('login')}
            className={`rounded-xl py-1.5 text-xs font-medium transition-all ${
              mode === 'login'
                ? 'bg-[var(--surface-raised)] text-ink shadow-sm'
                : 'text-ink-tertiary hover:text-ink'
            }`}
          >
            登录已有账号
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => switchMode('register')}
            className={`rounded-xl py-1.5 text-xs font-medium transition-all ${
              mode === 'register'
                ? 'bg-[var(--surface-raised)] text-ink shadow-sm'
                : 'text-ink-tertiary hover:text-ink'
            }`}
          >
            注册新账号
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} autoComplete="off" className="mt-5 space-y-3.5">
          <div>
            <label
              htmlFor="auth-username"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              用户名
            </label>
            <input
              id="auth-username"
              aria-label="用户名"
              type="text"
              autoComplete="off"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="2–32 个字符"
              className="glass-sunken w-full rounded-xl px-3.5 py-2 text-sm text-ink outline-none placeholder:text-ink-tertiary"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="auth-password"
                className="text-xs font-medium text-ink-secondary"
              >
                密码
              </label>
              <button
                type="button"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                onClick={() => setShowPassword((value) => !value)}
                className="text-[11px] font-medium text-accent-deep hover:underline"
              >
                {showPassword ? '隐藏密码' : '显示密码'}
              </button>
            </div>
            <input
              id="auth-password"
              aria-label="密码"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="至少 6 个字符"
              className="glass-sunken w-full rounded-xl px-3.5 py-2 text-sm text-ink outline-none placeholder:text-ink-tertiary"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                确认密码
              </label>
              <input
                id="auth-confirm-password"
                aria-label="确认密码"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="再次输入密码"
                className="glass-sunken w-full rounded-xl px-3.5 py-2 text-sm text-ink outline-none placeholder:text-ink-tertiary"
              />
            </div>
          )}

          <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              aria-label="记住登录状态"
              className="glass-check"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>记住登录状态（下次自动登录此账号）</span>
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger/30 bg-[rgba(180,60,44,0.08)] px-3 py-2 text-xs text-danger"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="btn-accent interactive w-full rounded-xl py-2.5 text-sm font-medium disabled:opacity-50"
          >
            {busy
              ? '正在验证…'
              : mode === 'register'
                ? '创建账号并进入栖语'
                : '登录进入栖语'}
          </button>
        </form>
      </div>
    </div>
  )
}
