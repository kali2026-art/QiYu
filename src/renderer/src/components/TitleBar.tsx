import { useEffect, useState } from 'react'
import {
  QiyuLogoIcon,
  WindowCloseIcon,
  WindowMaximizeIcon,
  WindowMinimizeIcon,
  WindowRestoreIcon
} from './Icons'

const isMac =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.userAgent)

/**
 * 自定义标题条：替代系统原生标题栏与菜单栏。
 * Windows / Linux 下采用透明无底色悬浮圆角胶囊按键替代原生纯色 titleBarOverlay，
 * 让渐变与风景壁纸无缝铺展至右上角圆角边缘。
 */
export default function TitleBar(): JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (isMac) return
    let active = true
    void window.api?.isWindowMaximized?.().then((res) => {
      if (active && res) setMaximized(res.maximized)
    })
    const unsubscribe = window.api?.onWindowMaximized?.(({ maximized: next }) => {
      setMaximized(next)
    })
    return () => {
      active = false
      unsubscribe?.()
    }
  }, [])

  async function handleToggleMaximize(): Promise<void> {
    const res = await window.api?.toggleMaximizeWindow?.()
    if (res) setMaximized(res.maximized)
  }

  return (
    <div
      className={`titlebar relative z-20 flex h-10 shrink-0 items-center gap-2.5 ${
        isMac ? 'pl-[78px] pr-4' : 'pl-4 pr-3'
      }`}
    >
      <div aria-hidden="true" className="flex items-center gap-2.5">
        <span className="btn-accent flex h-5 w-5 items-center justify-center rounded-[7px]">
          <QiyuLogoIcon width={12} height={12} strokeWidth={2} />
        </span>
        <span className="serif text-[13px] font-semibold tracking-wider text-ink">
          栖语
        </span>
        <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink-tertiary">
          QIYU
        </span>
      </div>

      <span aria-hidden="true" className="titlebar-rule" />

      {!isMac && (
        <div className="titlebar-controls flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            aria-label="最小化窗口"
            title="最小化"
            onClick={() => void window.api?.minimizeWindow?.()}
            className="titlebar-btn"
          >
            <WindowMinimizeIcon width={14} height={14} />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={maximized ? '向下还原窗口' : '最大化窗口'}
            title={maximized ? '向下还原' : '最大化'}
            onClick={() => void handleToggleMaximize()}
            className="titlebar-btn"
          >
            {maximized ? (
              <WindowRestoreIcon width={14} height={14} />
            ) : (
              <WindowMaximizeIcon width={14} height={14} />
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="关闭窗口"
            title="关闭"
            onClick={() => void window.api?.closeWindow?.()}
            className="titlebar-btn titlebar-btn-close"
          >
            <WindowCloseIcon width={14} height={14} />
          </button>
        </div>
      )}
    </div>
  )
}
