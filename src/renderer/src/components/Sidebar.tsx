import { useEffect, useRef, useState } from 'react'
import type { ConversationSummary } from '@shared/types'
import {
  BookDiaryIcon,
  EditPenIcon,
  GraphNodesIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SlidersSettingsIcon
} from './Icons'

export interface SidebarProps {
  collapsed: boolean
  username?: string | null
  conversations: ConversationSummary[]
  currentId: string | null
  onCreate: () => void
  onSelect: (id: string) => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
  diaryOpen: boolean
  onOpenDiary: () => void
  graphOpen: boolean
  onOpenGraph: () => void
  onOpenSettings: () => void
  onSwitchAccount?: () => void
}

export default function Sidebar({
  collapsed,
  username = null,
  conversations,
  currentId,
  onCreate,
  onSelect,
  onRename,
  onDelete,
  diaryOpen,
  onOpenDiary,
  graphOpen,
  onOpenGraph,
  onOpenSettings,
  onSwitchAccount
}: SidebarProps): JSX.Element {
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const asideRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (editingId) inputRef.current?.focus()
  }, [editingId])

  useEffect(() => {
    if (!menuId) return
    const handlePointerDown = (event: PointerEvent): void => {
      if (!asideRef.current?.contains(event.target as Node)) {
        setMenuId(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [menuId])

  function startRename(conversation: ConversationSummary): void {
    setMenuId(null)
    setEditingId(conversation.id)
    setDraft(conversation.title)
  }

  function commitRename(id: string): void {
    const title = draft.trim()
    setEditingId(null)
    if (title) onRename(id, title)
  }

  function handleDelete(conversation: ConversationSummary): void {
    setMenuId(null)
    if (window.confirm(`删除会话「${conversation.title}」？此操作不可恢复。`)) {
      onDelete(conversation.id)
    }
  }

  return (
    <aside
      ref={asideRef}
      aria-label="会话列表"
      className="glass glass-veil glass-sheen relative z-10 flex shrink-0 flex-col overflow-hidden rounded-[24px] transition-[width] duration-200 ease-out"
      style={{ width: collapsed ? 68 : 262 }}
    >
      <div className="flex h-14 items-center px-3 pt-1">
        <button
          type="button"
          aria-label="新建对话"
          title="新建对话"
          onClick={onCreate}
          className={`btn-accent interactive flex h-9 w-full items-center justify-center gap-2 rounded-xl text-[13px] font-medium hover:brightness-105 ${
            collapsed ? 'px-0' : 'px-3.5'
          }`}
        >
          <PlusIcon width={15} height={15} strokeWidth={2.1} />
          {!collapsed && <span>新建对话</span>}
        </button>
      </div>

      {!collapsed && conversations.length > 0 && (
        <div
          aria-hidden="true"
          className="px-4 pb-1 pt-1 text-[11px] font-medium tracking-wider text-ink-tertiary"
        >
          对话记录
        </div>
      )}

      <nav className="min-h-0 flex-1 overflow-y-auto px-2.5 py-1.5">
        <ul className="space-y-1">
          {conversations.map((conversation) => {
            const selected = conversation.id === currentId

            return (
              <li key={conversation.id} className="group/item relative">
                {editingId === conversation.id ? (
                  <input
                    ref={inputRef}
                    aria-label="重命名会话"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename(conversation.id)
                      if (event.key === 'Escape') setEditingId(null)
                    }}
                    className="glass-sunken w-full rounded-xl px-2.5 py-1.5 text-[13px] outline-none"
                  />
                ) : (
                  <div
                    className={`flex items-center rounded-xl transition-all duration-150 ${
                      selected
                        ? 'bg-[var(--surface-raised)] shadow-[0_2px_10px_-2px_rgba(0,0,0,0.10),0_0_0_1px_var(--border-strong)]'
                        : 'hover:bg-[var(--surface-card)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(conversation.id)}
                      aria-current={selected ? 'page' : undefined}
                      title={conversation.title}
                      className={`relative flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors ${
                        selected
                          ? 'font-medium text-ink before:absolute before:left-0.5 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-accent'
                          : 'text-ink-secondary hover:text-ink'
                      } ${collapsed ? 'justify-center px-1.5' : ''}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-[11.5px] font-semibold transition-colors ${
                          selected
                            ? 'bg-accent-soft text-accent-deep'
                            : 'bg-[var(--surface-deep)] text-ink-secondary'
                        }`}
                      >
                        {Array.from(conversation.title)[0] ?? '新'}
                      </span>
                      {!collapsed && <span className="truncate">{conversation.title}</span>}
                    </button>

                    {!collapsed && (
                      <button
                        type="button"
                        aria-label={`会话操作：${conversation.title}`}
                        onClick={() =>
                          setMenuId(menuId === conversation.id ? null : conversation.id)
                        }
                        className={`mr-1.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg text-ink-tertiary transition-opacity hover:bg-accent-soft hover:text-ink ${
                          selected || menuId === conversation.id
                            ? 'opacity-100'
                            : 'opacity-0 group-hover/item:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <MoreHorizontalIcon width={14} height={14} />
                      </button>
                    )}
                  </div>
                )}

                {!collapsed && menuId === conversation.id && (
                  <div className="glass-strong animate-pop-in absolute right-1 top-full z-20 mt-1 w-32 rounded-xl p-1">
                    <button
                      type="button"
                      onClick={() => startRename(conversation)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-secondary transition-colors hover:bg-accent-soft hover:text-ink"
                    >
                      <EditPenIcon width={13} height={13} />
                      <span>重命名</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(conversation)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-danger transition-colors hover:bg-[rgba(180,60,44,0.08)]"
                    >
                      <span aria-hidden="true" className="inline-block w-[13px] text-center text-[13px] leading-none">
                        ×
                      </span>
                      <span>删除</span>
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="mt-auto space-y-0.5 border-t border-line p-2.5">
        <button
          type="button"
          aria-label="打开记忆图谱"
          title="记忆图谱"
          aria-current={graphOpen ? 'page' : undefined}
          onClick={onOpenGraph}
          className={`interactive flex h-9 w-full items-center gap-2.5 rounded-xl text-[13px] hover:bg-[var(--surface-card)] hover:text-ink ${
            collapsed ? 'justify-center px-0' : 'justify-start px-3'
          } ${
            graphOpen
              ? 'bg-[var(--surface-raised)] font-medium text-accent-deep shadow-[var(--nm-out-xs)]'
              : 'text-ink-secondary'
          }`}
        >
          <GraphNodesIcon width={15} height={15} />
          {!collapsed && <span>记忆图谱</span>}
        </button>
        <button
          type="button"
          aria-label="打开日记"
          title="日记"
          aria-current={diaryOpen ? 'page' : undefined}
          onClick={onOpenDiary}
          className={`interactive flex h-9 w-full items-center gap-2.5 rounded-xl text-[13px] hover:bg-[var(--surface-card)] hover:text-ink ${
            collapsed ? 'justify-center px-0' : 'justify-start px-3'
          } ${
            diaryOpen
              ? 'bg-[var(--surface-raised)] font-medium text-accent-deep shadow-[var(--nm-out-xs)]'
              : 'text-ink-secondary'
          }`}
        >
          <BookDiaryIcon width={15} height={15} />
          {!collapsed && <span>日记</span>}
        </button>
        <button
          type="button"
          aria-label="打开设置"
          title="设置"
          onClick={onOpenSettings}
          className={`interactive flex h-9 w-full items-center gap-2.5 rounded-xl text-[13px] text-ink-secondary hover:bg-[var(--surface-card)] hover:text-ink ${
            collapsed ? 'justify-center px-0' : 'justify-start px-3'
          }`}
        >
          <SlidersSettingsIcon width={15} height={15} />
          {!collapsed && <span>设置</span>}
        </button>

        {username && onSwitchAccount && (
          <div className="mt-1 flex items-center justify-between gap-1.5 rounded-xl border border-line bg-[var(--surface-card)] px-2.5 py-1.5">
            {!collapsed && (
              <span
                title={username}
                className="min-w-0 flex-1 truncate text-xs font-medium text-ink"
              >
                {username}
              </span>
            )}
            <button
              type="button"
              aria-label="切换或退出账号"
              title="切换或退出账号"
              onClick={onSwitchAccount}
              className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-medium text-accent-deep transition-colors hover:bg-accent-soft"
            >
              {collapsed ? '退' : '切换'}
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
