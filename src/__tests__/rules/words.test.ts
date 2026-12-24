// One name for each thing (D-127, ROADMAP 6.3): the words a person reads, checked against the glossary. It reads what's
// drawn (JSX text and labels), every t(…) key and its Chinese, main's Logbook words and failures. Prompts are the
// model's, not the user's, and aren't read.
import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'
import { ZH } from '../../shared/zh'
import { read, sourceFiles } from './source'

/** Shown word → what's never shown in its place. */
const GLOSSARY: [say: string, never: RegExp][] = [
  ['the Otty window', /\b(panel|main window|app window)\b/i],
  ['the quick answer', /\b(quick view|pop-?up)\b/i],
  ['snip', /\b(snap(s|ped|ping|shots?)?|captur(e|es|ed|ing)|screenshots?|grab(s|bed)?)\b/i],
  ['a look-up, looking into', /\b(jobs?|tasks?|research(ed|ing)?|background work|queued?)\b/i],
  ['a note, the Notebook', /\bmemor(y|ies)\b/i],
  ['the Logbook', /\b(activity|history log)\b/i],
  ['kept things, the Pouch', /\b(pebbles?|saved items)\b/i],
  ['things Otty does for you', /\b(recipes?|automations?|workflows?)\b/i],
  ['a routine', /\b(macros?|(?<!(Screen|Audio) )recordings?)\b/i],
  ['a connection', /\b(integrations?|plug-?ins?)\b/i],
  ['a chat', /\b(conversations?|threads?|sessions?)\b/i],
  ['Settings', /\bpreferences\b/i],
  ['the otter in the pool, or Otty', /\b(the bubble|desktop bubble)\b/i],
  ['a key', /\bAPI keys?\b/i],
  ['the service, the model', /\b(AI service|AI model|LLM|provider|tokens?|prompts?)\b/],
  ['no “please”', /\bplease\b/i],
  ['curly quotes', /[A-Za-z]'(s|t|re|ve|ll|d|m)\b/]
]

/** The same in the Chinese lines. */
const GLOSSARY_ZH: [say: string, never: RegExp][] = [
  ['主頁 (Home)', /首頁/],
  ['對話 (chat)', /聊天/],
  ['設定 (Settings)', /設置/],
  ['日誌 (Logbook)', /記事簿|活動紀錄/],
  ['筆記簿 (Notebook)', /筆記本/],
  ['筆記 (note)', /記憶/],
  ['日曆 (Calendar)', /行事曆/],
  ['小袋 (Pouch)', /小袋子|Pouch/],
  ['查找 (look-up)', /查探|背景工作|佇列/],
  ['截圖', /螢幕快照|擷圖|擷取畫面/],
  ['金鑰 (key)', /密鑰|密匙/],
  ['還原 (undo)', /復原/],
  ['暫時不要 (Not now)', /暫時不用/],
  ['遲些 (Later)', /稍後/],
  ['全部暫停', /暫停全部/],
  ['反白 (highlight)', /圈選/],
  ['小食 (snack)', /點心/],
  ['拷貝 (copy)', /複製(?!一)/],
  ['你, not 您', /您/],
  ['裏, the Hong Kong form', /裡/],
  ['它 for Otty', /牠/],
  ['側欄 (sidebar)', /側邊欄/],
  ['資料夾 (folder)', /檔案夾/],
  ['書面語', /嘅|咗|喺|唔/],
  ['螢幕, 網絡, 滑鼠, 連結, 預設, 搜尋, 儲存, 訊息', /屏幕|網路|鼠標|鏈接|默認|搜索|保存|信息/]
]

/** Exact strings that may keep a banned word, and why. Ten at most. */
const EXCEPTIONS: Record<string, string> = {
  'Press “Create new API key” and copy it': 'the name of DeepSeek’s own button',
  'In Canvas: Account › Settings › New access token.': 'the name of Canvas’s own button',
  'At notion.so/my-integrations, make a connection, copy its secret, then share pages with it.': 'Notion’s own address',
  '{n} tokens a month': 'a saved limit counted in the service’s own unit, from an old version'
}

const LABELS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'description', 'body', 'name', 'heading', 'hint', 'message', 'blurb', 'privacy', 'webPrivacy', 'sentence', 'why', 'sub'])
// oxlint-disable-next-line typescript/no-explicit-any -- an ESTree node, walked by its `type`
type Node = any

const children = (node: Node): Node[] => Object.values(node).flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v: Node) => v && typeof v.type === 'string')
const text = (node: Node): string | null =>
  node.type === 'Literal' && typeof node.value === 'string' ? node.value : node.type === 'TemplateLiteral' ? node.quasis.map((q: Node) => q.value.cooked).join('…') : null

/** Every literal inside `node`: an attribute's ternary, a child's `a ?? 'b'`. Stops at JSX and calls, which are read by themselves. */
function literals(node: Node): string[] {
  const own = text(node)
  if (own !== null) return [own]
  if (/^JSX(Element|Fragment)$|^CallExpression$/.test(node.type)) return []
  // A comparison's strings are values (`kind === 'memory'`), not words.
  if (node.type === 'BinaryExpression' && /^[!=]==?$/.test(node.operator)) return []
  return children(node).flatMap(literals)
}

/** Words a person reads in one file. A single lower-case word is a value (`'memory'`), not words. */
function shown(file: string): string[] {
  const all = file.endsWith('core/logbook/words.ts')
  const found: string[] = []
  const visit = (node: Node, parent?: Node): void => {
    if (node.type === 'ImportDeclaration') return
    if (node.type === 'JSXText') found.push(node.value.replace(/\s+/g, ' ').trim())
    else if (node.type === 'JSXExpressionContainer' && parent?.type !== 'JSXAttribute') found.push(...literals(node.expression))
    else if (node.type === 'JSXAttribute' && LABELS.has(node.name.name) && node.value) found.push(...literals(node.value))
    else if (node.type === 'Property' && LABELS.has(node.key.name ?? node.key.value)) found.push(...literals(node.value))
    else if (node.type === 'CallExpression' && node.callee.name === 't' && node.arguments[0]) found.push(...literals(node.arguments[0]))
    else if (node.type === 'NewExpression' && /^(Friendly|Connection|Billing|NoModel|NoVision|NoTools)/.test(node.callee.name ?? '')) found.push(...node.arguments.flatMap(literals))
    else if (all && text(node) !== null) found.push(text(node)!)
    for (const child of children(node)) visit(child, node)
  }
  visit(parseSync(file, read(file)).program)
  return found.filter((s) => /[A-Za-z]/.test(s) && !/^[a-z0-9_.:/-]+$/.test(s))
}

// Tool definitions and prompts are what the model reads; their `description`s must not change with the app's words.
const MODELS_OWN = /src\/core\/(tools\/|prompts|hints|[^/]*[Pp]rompt)|\/zh\//
const FILES = ['src/renderer/src', 'src/shared', 'src/core', 'src/main'].flatMap((d) => sourceFiles(d)).filter((f) => !MODELS_OWN.test(f))

const breaks = (words: string, table: typeof GLOSSARY) => (words in EXCEPTIONS ? [] : table.filter(([, never]) => never.test(words)).map(([say]) => say))

describe('one name for each thing', () => {
  it('says it the glossary’s way in every English string', () => {
    const found = FILES.flatMap((f) => [...new Set(shown(f))].flatMap((s) => breaks(s, GLOSSARY).map((say) => `${f}: “${s}” → ${say}`)))
    expect(found).toEqual([])
  })

  it('and in Chinese', () => {
    expect(Object.values(ZH).flatMap((s) => breaks(s, GLOSSARY_ZH).map((say) => `“${s}” → ${say}`))).toEqual([])
  })

  it('keeps the exceptions few', () => {
    expect(Object.keys(EXCEPTIONS).length).toBeLessThanOrEqual(10)
  })

  it('has counts agree with their verbs', () => {
    const wrong = FILES.filter((f) => /\$\{(needsYou|count|p\.needsYou)\} needs you/.test(read(f)))
    expect(wrong).toEqual([])
  })
})
