export interface Feedback {
  ok: boolean
  message: string
}

const IPC_PREFIX = /^Error invoking remote method '[^']+': (?:Error: )?/

export function messageOf(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(IPC_PREFIX, '')
}

export const FIELD_CLASS = 'glass-sunken w-full rounded-xl px-3 py-1.5 text-sm outline-none'

export const SECONDARY_BUTTON_CLASS =
  'glass-field interactive rounded-xl px-3 py-1.5 text-sm text-ink-secondary hover:text-ink disabled:opacity-50'

export const PRIMARY_BUTTON_CLASS =
  'btn-accent interactive rounded-xl px-4 py-1.5 text-sm font-medium hover:brightness-105 disabled:opacity-40'
