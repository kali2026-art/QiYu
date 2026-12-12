import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { WallpaperAsset, WallpaperSelection } from '@shared/types'
import { WALLPAPER_PRESETS } from '@shared/wallpapers'
import { resolveWallpaper } from '../lib/wallpaper'
import { PaletteWallpaperIcon } from './Icons'

export interface WallpaperMenuProps {
  assets: WallpaperAsset[]
  selection: WallpaperSelection | null
  hasConversation: boolean
  onApply: (selection: WallpaperSelection | null) => Promise<void>
  onOpenAppearance: () => void
}

interface MenuRect {
  top: number
  left: number
  width: number
}

function sameSelection(
  left: WallpaperSelection | null,
  right: WallpaperSelection | null
): boolean {
  if (!left || !right) return left === right
  return left.source === right.source && left.ref === right.ref
}

export default function WallpaperMenu({
  assets,
  selection,
  hasConversation,
  onApply,
  onOpenAppearance
}: WallpaperMenuProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<MenuRect | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setRect(null)
      return
    }
    const update = (): void => {
      const node = triggerRef.current
      if (!node) return
      const box = node.getBoundingClientRect()
      const width = 276
      setRect({
        top: box.bottom + 6,
        left: Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8)),
        width
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  function closeMenu(restoreFocus = false): void {
    setOpen(false)
    setError(null)
    if (restoreFocus) triggerRef.current?.focus()
  }

  async function apply(next: WallpaperSelection | null): Promise<void> {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onApply(next)
      closeMenu(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '切换失败')
    } finally {
      setBusy(false)
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      closeMenu(true)
      return
    }
    if ((event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') && !open) {
      event.preventDefault()
      setOpen(true)
    }
  }

  const following = selection === null

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label="更换壁纸"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? closeMenu() : setOpen(true))}
        onKeyDown={handleKeyDown}
        className="glass-field interactive inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink"
      >
        <PaletteWallpaperIcon width={13} height={13} className="text-ink-tertiary" />
        <span>壁纸</span>
      </button>

      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="壁纸"
            className="glass-strong animate-pop-in fixed z-[60] rounded-[16px] p-1 text-xs"
            style={{ top: rect.top, left: rect.left, width: rect.width }}
          >
            {!hasConversation && (
              <p className="px-2 py-1 text-[10px] leading-relaxed text-ink-tertiary">
                当前没有对话，选择后会应用到全局默认壁纸
              </p>
            )}

            <button
              type="button"
              role="menuitemradio"
              aria-checked={following}
              disabled={busy}
              onClick={() => void apply(null)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors disabled:opacity-50 ${
                following
                  ? 'bg-accent-soft text-ink'
                  : 'text-ink-secondary hover:bg-[rgba(192,112,76,0.08)] hover:text-ink'
              }`}
            >
              <span className="min-w-0 flex-1 truncate">
                {hasConversation ? '跟随全局默认' : '关闭壁纸'}
              </span>
              {following && (
                <span aria-hidden="true" className="text-[10px] text-accent">
                  ✓
                </span>
              )}
            </button>

            <div className="my-1 border-t border-line" role="presentation" />

            <p
              aria-hidden="true"
              className="px-2 pb-1 pt-0.5 text-[10px] font-medium tracking-wider text-ink-tertiary"
            >
              艺术画境
            </p>
            <div role="presentation" className="grid grid-cols-4 gap-1.5 px-1.5 pb-1">
              {WALLPAPER_PRESETS.map((preset) => {
                const active = sameSelection(selection, {
                  source: 'preset',
                  ref: preset.id
                })
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-label={preset.name}
                    aria-checked={active}
                    disabled={busy}
                    onClick={() =>
                      void apply({ source: 'preset', ref: preset.id })
                    }
                    className={`group relative h-11 overflow-hidden rounded-lg border transition-all disabled:opacity-50 ${
                      active
                        ? 'border-accent ring-2 ring-accent/25'
                        : 'border-line hover:scale-[1.03] hover:border-accent/45'
                    }`}
                    style={{
                      backgroundImage: preset.css,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center'
                    }}
                  >
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 to-transparent px-1 py-0.5 text-center text-[10px] font-medium text-white drop-shadow-sm">
                      {preset.name}
                    </span>
                  </button>
                )
              })}
            </div>

            {assets.length > 0 && (
              <>
                <div className="my-1 border-t border-line" role="presentation" />
                <p
                  aria-hidden="true"
                  className="px-2 pb-1 pt-0.5 text-[10px] font-medium tracking-wider text-ink-tertiary"
                >
                  我的壁纸
                </p>
                <ul role="presentation" className="max-h-[188px] overflow-y-auto">
                  {assets.map((asset) => {
                    const active = sameSelection(selection, {
                      source: 'file',
                      ref: asset.id
                    })
                    const preview = resolveWallpaper(
                      { source: 'file', ref: asset.id },
                      assets
                    )
                    return (
                      <li key={asset.id} role="presentation">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          disabled={busy}
                          onClick={() =>
                            void apply({ source: 'file', ref: asset.id })
                          }
                          className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors disabled:opacity-50 ${
                            active
                              ? 'bg-accent-soft text-ink'
                              : 'text-ink-secondary hover:bg-[rgba(192,112,76,0.08)] hover:text-ink'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="h-8 w-12 shrink-0 rounded-md border border-line bg-cover bg-center shadow-sm"
                            style={{ backgroundImage: preview?.background }}
                          />
                          <span className="min-w-0 flex-1 truncate">{asset.name}</span>
                          {active && (
                            <span aria-hidden="true" className="text-[10px] text-accent">
                              ✓
                            </span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}

            {error && (
              <p role="status" className="px-2 py-1 text-[10px] text-danger">
                {error}
              </p>
            )}

            <div className="my-1 border-t border-line" role="presentation" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu()
                onOpenAppearance()
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-ink-secondary transition-colors hover:bg-[rgba(192,112,76,0.08)] hover:text-ink"
            >
              打开外观设置
              <span aria-hidden="true" className="text-[10px] text-ink-tertiary">
                ›
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  )
}
