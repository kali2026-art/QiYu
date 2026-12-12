import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ImageAttachment, Sticker } from '@shared/types'
import type { ComposerMode } from '@renderer/stores/chatStore'
import { imageUrl } from '../lib/imageUrl'
import EmojiPicker from './EmojiPicker'
import {
  CloseIcon,
  ImagePlusIcon,
  SendArrowIcon,
  SmileStickerIcon,
  StopSquareIcon
} from './Icons'

export interface ComposerProps {
  value: string
  disabled: boolean
  streaming: boolean
  stickers: Sticker[]
  busy?: boolean
  mode?: ComposerMode
  imageProfileName?: string | null
  /** 待发送的图片附件 */
  images?: ImageAttachment[]
  conversationId?: string
  /** 当前模型是否支持图片输入 */
  imagesEnabled?: boolean
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  onSendSticker: (sticker: Sticker) => void
  onPickImages?: () => void
  onRemoveImage?: (id: string) => void
  onModeChange?: (mode: ComposerMode) => void
  onOpenSettings?: () => void
}

const LINE_HEIGHT = 28
const MAX_ROWS = 6
const MAX_HEIGHT = LINE_HEIGHT * MAX_ROWS

export default function Composer({
  value,
  disabled,
  streaming,
  stickers,
  busy = false,
  mode = 'chat',
  imageProfileName = null,
  images = [],
  conversationId = '',
  imagesEnabled = false,
  onChange,
  onSend,
  onStop,
  onSendSticker,
  onPickImages,
  onRemoveImage,
  onModeChange,
  onOpenSettings
}: ComposerProps): JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const emojiButtonRef = useRef<HTMLButtonElement>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    const element = textareaRef.current
    if (!element) return

    element.style.height = 'auto'
    const height = Math.min(element.scrollHeight || LINE_HEIGHT, MAX_HEIGHT)
    element.style.height = `${height}px`
    element.style.overflowY = element.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden'
  }, [value])

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey) return
    // 输入法组词期间的 Enter 只用于确认候选词
    if (event.nativeEvent.isComposing || event.keyCode === 229) return

    event.preventDefault()
    if (disabled || busy || streaming) return
    if (!value.trim() && images.length === 0) return
    onSend()
  }

  function insertEmoji(char: string): void {
    const element = textareaRef.current
    const start = element?.selectionStart ?? value.length
    const end = element?.selectionEnd ?? value.length

    onChange(`${value.slice(0, start)}${char}${value.slice(end)}`)

    window.requestAnimationFrame(() => {
      element?.focus()
      const caret = start + char.length
      element?.setSelectionRange(caret, caret)
    })
  }

  function closePicker(): void {
    setPickerOpen(false)
    window.requestAnimationFrame(() => emojiButtonRef.current?.focus())
  }

  function sendSticker(sticker: Sticker): void {
    setPickerOpen(false)
    onSendSticker(sticker)
  }

  const placeholder =
    mode === 'image'
      ? disabled
        ? '先添加生图配置'
        : '描述画面，Enter 生成，Shift+Enter 换行'
      : disabled
        ? '先添加模型配置'
        : '输入消息，Enter 发送，Shift+Enter 换行'

  return (
    <div className="px-5 pb-4 pt-1.5">
      <div className="relative mx-auto max-w-[780px]">
        {onModeChange && (
          <div role="group" aria-label="输入模式" className="mb-2 flex items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-line bg-[var(--surface)] p-[3px] backdrop-blur-md">
              <button
                type="button"
                aria-pressed={mode === 'chat'}
                onClick={() => onModeChange('chat')}
                className={`interactive rounded-[9px] px-3.5 py-1 text-xs font-medium ${
                  mode === 'chat'
                    ? 'bg-[var(--surface-raised)] text-accent-deep shadow-[0_1px_4px_rgba(0,0,0,0.12)]'
                    : 'text-ink-tertiary hover:text-ink-secondary'
                }`}
              >
                对话
              </button>
              <button
                type="button"
                aria-pressed={mode === 'image'}
                onClick={() => onModeChange('image')}
                className={`interactive rounded-[9px] px-3.5 py-1 text-xs font-medium ${
                  mode === 'image'
                    ? 'bg-[var(--surface-raised)] text-accent-deep shadow-[0_1px_4px_rgba(0,0,0,0.12)]'
                    : 'text-ink-tertiary hover:text-ink-secondary'
                }`}
              >
                生图
              </button>
            </div>
            {mode === 'image' && (
              <button
                type="button"
                aria-label="生图配置"
                onClick={() => onOpenSettings?.()}
                className="glass-field interactive ml-auto rounded-full px-3 py-0.5 text-xs text-ink-secondary hover:text-ink"
              >
                生图服务：{imageProfileName ?? '未配置'}
              </button>
            )}
          </div>
        )}

        {pickerOpen && (
          <div className="absolute bottom-full left-0 z-20 mb-2">
            <EmojiPicker
              stickers={stickers}
              hideStickers={mode === 'image'}
              onPickEmoji={insertEmoji}
              onSendSticker={sendSticker}
              onClose={closePicker}
            />
          </div>
        )}

        {images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {images.map((image) => (
              <div key={image.id} className="group/thumb relative">
                <img
                  src={imageUrl(conversationId, image)}
                  alt="待发送图片"
                  className="h-16 w-16 rounded-xl border border-line object-cover shadow-sm"
                />
                <button
                  type="button"
                  aria-label={`移除图片 ${image.file}`}
                  onClick={() => onRemoveImage?.(image.id)}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-line bg-[var(--surface-raised)] text-ink-secondary shadow-sm hover:text-danger"
                >
                  <CloseIcon width={11} height={11} strokeWidth={2.2} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div
          className={`glass-sunken-lg relative flex items-end gap-2 rounded-[22px] px-3 py-2.5 ${
            streaming ? 'composer-live' : ''
          }`}
        >
          {onPickImages && mode !== 'image' && (
            <button
              type="button"
              aria-label="添加图片"
              title={
                imagesEnabled
                  ? '添加图片（图片对话）'
                  : '当前模型未开启图片输入，请到设置的模型配置中勾选'
              }
              disabled={disabled || !imagesEnabled || streaming}
              onClick={onPickImages}
              className="glass-field interactive grid h-[34px] w-[34px] shrink-0 self-end place-items-center rounded-xl text-ink-secondary hover:text-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ImagePlusIcon width={16} height={16} />
            </button>
          )}

          <button
            ref={emojiButtonRef}
            type="button"
            aria-label="表情与表情包"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((open) => !open)}
            className="glass-field interactive grid h-[34px] w-[34px] shrink-0 self-end place-items-center rounded-xl text-ink-secondary hover:text-accent-deep"
          >
            <SmileStickerIcon width={16} height={16} />
          </button>

          <textarea
            ref={textareaRef}
            aria-label="消息输入"
            rows={1}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="max-h-[168px] flex-1 resize-none bg-transparent px-1 py-[3px] text-[14px] leading-7 outline-none placeholder:text-ink-tertiary disabled:cursor-not-allowed"
          />

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="停止生成"
              className="glass-field interactive inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-ink-secondary hover:border-danger/30 hover:text-danger"
            >
              <StopSquareIcon width={12} height={12} />
              <span>停止</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={disabled || busy || (!value.trim() && images.length === 0)}
              title={busy ? '请先停止当前生成' : undefined}
              aria-label="发送"
              className="btn-accent interactive inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none"
            >
              <SendArrowIcon width={14} height={14} strokeWidth={2.1} />
              <span>发送</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
