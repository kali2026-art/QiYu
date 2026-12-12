import type { Highlighter } from 'shiki/bundle/web'

export interface HighlightToken {
  content: string
  color?: string
}

const ALIASES: Record<string, string> = {
  ts: 'typescript',
  js: 'javascript',
  sh: 'bash',
  shell: 'bash',
  py: 'python',
  yml: 'yaml',
  md: 'markdown',
  plaintext: '',
  text: ''
}

let highlighterPromise: Promise<Highlighter> | null = null
const loadedLanguages = new Set<string>()
const loadingLanguages = new Map<string, Promise<void>>()

async function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = import('shiki/bundle/web').then(({ createHighlighter }) =>
      createHighlighter({ themes: ['github-light'], langs: [] })
    )
  }
  return highlighterPromise
}

async function ensureLanguage(highlighter: Highlighter, lang: string): Promise<void> {
  if (loadedLanguages.has(lang)) return
  const existing = loadingLanguages.get(lang)
  if (existing) {
    await existing
    return
  }
  const task = highlighter
    .loadLanguage(lang as unknown as Parameters<Highlighter['loadLanguage']>[0])
    .then(() => {
      loadedLanguages.add(lang)
    })
    .finally(() => {
      loadingLanguages.delete(lang)
    })
  loadingLanguages.set(lang, task)
  await task
}

export async function highlightCode(
  code: string,
  language: string
): Promise<HighlightToken[][] | null> {
  // 测试环境跳过 Shiki，避免加载 wasm 与语言包
  if (import.meta.env.MODE === 'test') return null

  const lang = ALIASES[language] ?? language
  if (!lang) return null

  try {
    const highlighter = await getHighlighter()
    await ensureLanguage(highlighter, lang)

    type TokenizeOptions = NonNullable<Parameters<Highlighter['codeToTokensBase']>[1]>

    const lines = highlighter.codeToTokensBase(code, {
      lang: lang as TokenizeOptions['lang'],
      theme: 'github-light'
    })

    return lines.map((line) => line.map((token) => ({ content: token.content, color: token.color })))
  } catch {
    return null
  }
}
