import { useState, type FormEvent } from 'react'
import type { AuthBootstrapState, AuthUserView } from '@shared/auth'

export interface AccountTabProps {
  user: AuthUserView
  auth: AuthBootstrapState | null
  onChangePassword: (input: {
    currentPassword: string
    newPassword: string
  }) => Promise<void>
  onLogout: () => Promise<void>
  onDeleteAccount: (password: string) => Promise<void>
}

const IPC_PREFIX = /^Error invoking remote method '[^']+': (?:(?:App)?Error: )?/

function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(IPC_PREFIX, '')
}

export default function AccountTab({
  user,
  auth,
  onChangePassword,
  onLogout,
  onDeleteAccount
}: AccountTabProps): JSX.Element {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function handleChangePassword(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    setError(null)
    setMessage(null)

    if (newPassword.length < 6) {
      setError('新密码至少需要 6 个字符')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致')
      return
    }

    setBusy(true)
    try {
      await onChangePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setMessage('密码已更新')
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="glass-soft rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-tertiary">
              当前本地账号
            </p>
            <h3 className="mt-0.5 text-base font-semibold text-ink">
              {user.username}
            </h3>
            <p className="mt-0.5 font-mono text-[11px] text-ink-tertiary">
              ID: {user.id} · 环境:{' '}
              {auth?.environment === 'release'
                ? '正式版'
                : auth?.environment === 'dev'
                  ? '开发版'
                  : '测试环境'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="glass-field interactive rounded-xl px-3.5 py-1.5 text-xs font-medium text-danger hover:bg-[rgba(180,60,44,0.08)]"
          >
            退出登录 / 切换账号
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-tertiary">
          所有对话、记忆、角色、日记、壁纸及加密 API Key 均存储于当前账号独立目录。本地密码用于应用内身份校验与账号隔离，系统级文件仍受当前操作系统账户权限保护。
        </p>
      </section>

      <form
        onSubmit={(e) => void handleChangePassword(e)}
        className="glass-soft space-y-3 rounded-2xl p-4"
      >
        <h4 className="text-xs font-semibold text-ink">修改登录密码</h4>
        <div>
          <label className="mb-1 block text-xs text-ink-secondary">原密码</label>
          <input
            type="password"
            aria-label="原密码"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="glass-sunken w-full rounded-xl px-3 py-1.5 text-xs outline-none"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">新密码</label>
            <input
              type="password"
              aria-label="新密码"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="至少 6 位"
              className="glass-sunken w-full rounded-xl px-3 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">
              确认新密码
            </label>
            <input
              type="password"
              aria-label="确认新密码"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入新密码"
              className="glass-sunken w-full rounded-xl px-3 py-1.5 text-xs outline-none"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
        {message && <p className="text-xs text-accent-deep">{message}</p>}

        <button
          type="submit"
          disabled={busy}
          className="btn-accent interactive rounded-xl px-4 py-1.5 text-xs font-medium disabled:opacity-50"
        >
          保存新密码
        </button>
      </form>

      <section className="rounded-2xl border border-danger/25 bg-[rgba(180,60,44,0.04)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-semibold text-danger">注销当前本地账号</h4>
            <p className="mt-1 text-xs text-ink-tertiary">
              永久删除本机中该账号的凭据及其独立数据目录（会话、记忆、日记与设置），不影响其他账号。
            </p>
          </div>
          {!confirmDeleteOpen && (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(true)
                setDeleteError(null)
              }}
              className="rounded-xl border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-[rgba(180,60,44,0.10)]"
            >
              注销账号
            </button>
          )}
        </div>

        {confirmDeleteOpen && (
          <div className="mt-3 space-y-2.5 border-t border-danger/15 pt-3">
            <input
              type="password"
              aria-label="输入密码确认注销"
              placeholder="输入当前账号密码以确认注销"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className="glass-sunken w-full rounded-xl px-3 py-1.5 text-xs outline-none"
            />
            {deleteError && (
              <p role="alert" className="text-xs text-danger">
                {deleteError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (busy) return
                  setDeleteError(null)
                  setBusy(true)
                  void onDeleteAccount(deletePassword)
                    .catch((caught) => setDeleteError(errorText(caught)))
                    .finally(() => setBusy(false))
                }}
                className="rounded-xl bg-danger px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                确认永久注销
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirmDeleteOpen(false)
                  setDeletePassword('')
                  setDeleteError(null)
                }}
                className="glass-field rounded-xl px-3 py-1.5 text-xs text-ink-secondary"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
