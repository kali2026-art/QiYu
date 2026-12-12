import { QiyuLogoIcon } from './Icons'

export interface EmptyStateProps {
  hasProfile: boolean
  onPick: (prompt: string) => void
  onOpenSettings: () => void
}

const EXAMPLES = [
  '帮我写一份本周工作周报',
  '解释这段代码的作用',
  '把下面这段文字翻译成英文'
]

export default function EmptyState({
  hasProfile,
  onPick,
  onOpenSettings
}: EmptyStateProps): JSX.Element {
  return (
    <div className="animate-fade-in flex h-full flex-col items-center justify-center px-6 text-center">
      <div
        aria-hidden="true"
        className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-[22px] border border-line-strong bg-[var(--surface-raised)] text-accent backdrop-blur-xl shadow-[0_14px_30px_-10px_var(--accent-shadow)]"
      >
        <QiyuLogoIcon width={28} height={28} strokeWidth={1.65} />
      </div>
      <p className="serif text-[26px] font-semibold tracking-tight text-ink">
        今天想聊点什么？
      </p>
      <p className="mt-1.5 text-[13.5px] text-ink-secondary">
        所有对话都保存在本机。
      </p>

      <div className="mt-8 grid w-full max-w-[540px] gap-2.5">
        {EXAMPLES.map((example, index) => (
          <button
            key={example}
            type="button"
            onClick={() => onPick(example)}
            style={{ animationDelay: `${index * 55}ms` }}
            className="glass-field interactive animate-rise group flex items-center justify-between rounded-2xl px-4 py-3 text-left text-[13.5px] text-ink-secondary hover:border-accent/30 hover:text-ink"
          >
            <span>{example}</span>
            <span
              aria-hidden="true"
              className="text-xs text-ink-tertiary opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100"
            >
              →
            </span>
          </button>
        ))}
      </div>

      {!hasProfile && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="glass-field interactive mt-6 rounded-full border-accent/25 px-4 py-1.5 text-xs font-medium text-accent-deep hover:border-accent/45"
        >
          先添加模型配置
        </button>
      )}
    </div>
  )
}
