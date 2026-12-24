import { readdirSync } from 'node:fs'
import { parseSync } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import { setUiLanguage, t, uiLanguageFor } from '../../shared/i18n'
import { ZH } from '../../shared/zh'
import { sourceFiles, read, withoutComments, lineAt } from './source'

afterEach(() => setUiLanguage('en'))

/** Names that are the same in both languages: brands, keys, formats, and examples of what to type. */
const NAMES = /\b(?:Otty|Mac|macOS|Google|Canvas|Notion|Apple|Gmail|Microsoft|Slack|DeepSeek|Claude|OpenAI|Anthropic|Esc|esc|EN|PDF|PNG|CSV|Word|Linear|ntn_|fx)\b|https?:\/\/\S+|canvas\.nus\.edu\.sg/g

type Node = { type: string; start: number; [k: string]: unknown }

/** The literals a JSX child or a spoken attribute can show, looking through `?:`, `&&`, `||` and templates, not calls. */
function shown(n: Node | null | undefined): { text: string; start: number }[] {
  if (!n) return []
  const of = (...kids: unknown[]) => (kids as Node[]).flatMap(shown)
  if (n.type === 'JSXText' || (n.type === 'Literal' && typeof n.value === 'string')) return [{ text: n.value as string, start: n.start }]
  if (n.type === 'TemplateLiteral') return [...(n.quasis as { value: { cooked: string }; start: number }[]).map((q) => ({ text: q.value.cooked, start: q.start })), ...of(...(n.expressions as Node[]))]
  if (n.type === 'JSXExpressionContainer' || n.type === 'ParenthesizedExpression') return of(n.expression)
  if (n.type === 'ConditionalExpression') return of(n.consequent, n.alternate)
  if (n.type === 'LogicalExpression') return of(n.left, n.right)
  if (n.type === 'BinaryExpression' && n.operator === '+') return of(n.left, n.right)
  return []
}

function bareWords(file: string): string[] {
  const code = read(file)
  const found: string[] = []
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!n || typeof n !== 'object') return
    const node = n as Node
    const attr = node.type === 'JSXAttribute' && /^(title|aria-label|placeholder|data-title)$/.test((node.name as { name: string }).name)
    const children = node.type === 'JSXElement' || node.type === 'JSXFragment' ? (node.children as Node[]).filter((c) => c.type === 'JSXText' || c.type === 'JSXExpressionContainer') : []
    for (const { text, start } of [...(attr ? shown(node.value as Node) : []), ...children.flatMap(shown)])
      if (/[A-Za-z]{2}/.test(text.replace(NAMES, ''))) found.push(`${file}:${lineAt(code, start)}  ${text.trim().slice(0, 80)}`)
    Object.values(node).forEach(walk)
  }
  walk(parseSync(file, code).program)
  return found
}

describe('the app in Traditional Chinese (ROADMAP 5.5)', () => {
  it('follows the Mac, or what the user picked', () => {
    expect(uiLanguageFor('auto', ['zh-Hant-HK', 'en'])).toBe('zh-Hant')
    expect(uiLanguageFor('auto', ['zh-Hans-CN'])).toBe('en')
    expect(uiLanguageFor('zh-Hant', ['en-GB'])).toBe('zh-Hant')
  })

  it('fills names in, and falls back to English', () => {
    setUiLanguage('zh-Hant')
    expect(t('Follow my Mac')).toBe('跟隨 Mac')
    expect(t('Nobody translated {what}', { what: 'this' })).toBe('Nobody translated this')
  })

  it('never has two areas giving one English line different words', async () => {
    const files = readdirSync('src/shared/zh').filter((f) => f !== 'index.ts')
    const areas = (await Promise.all(files.map((f) => import(`../../shared/zh/${f.replace('.ts', '')}.ts`) as Promise<Record<string, Record<string, string>>>))).flatMap((m) => Object.values(m))
    const clashes = areas.flatMap((lines) => Object.entries(lines).filter(([en, zh]) => ZH[en] !== zh).map(([en]) => en))
    expect(clashes, 'word the English so each meaning has its own line').toEqual([])
  })

  it('has a line for every t(…) in the code, with the same names in it', () => {
    const missing: string[] = []
    for (const f of sourceFiles('src', /\.(ts|tsx)$/)) {
      if (f.includes('/zh/') || f.includes('__tests__')) continue
      // eslint-disable-next-line no-control-regex -- the literal's own quote ends it
      for (const m of withoutComments(read(f)).matchAll(/(?<![\w.])t\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const en = m[2].replace(/\\(['"`])/g, '$1').replace(/\\n/g, '\n')
        if (!Object.hasOwn(ZH, en)) missing.push(`${f}: ${en}`)
      }
    }
    expect(missing, 'add the line to src/shared/zh/<area>.ts').toEqual([])
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    expect(Object.entries(ZH).filter(([en, zh]) => names(en) !== names(zh)).map(([en]) => en)).toEqual([])
  })

  it('has no English written straight into a window', () => {
    expect(sourceFiles('src/renderer', /\.tsx$/).flatMap(bareWords), 'wrap it in t(…)').toEqual([])
  })
})
