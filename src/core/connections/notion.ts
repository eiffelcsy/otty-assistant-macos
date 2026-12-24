// D-54: Notion, read with the token the user pasted. Titles and pages come back masked and cut.
import { json, jsonBody, call, type Request } from './http'
import { maskSecrets } from '../../shared/secrets'
import { ConnectionError, LIMITS, type NotionHit } from './types'

const BASE = 'https://api.notion.com/v1'
const AUTH = 'Notion didn’t accept that token. Check you copied the whole secret.'

const headers = { 'Notion-Version': '2022-06-28' }

const getJson = (path: string, auth: string, request: Request = {}): Promise<any> =>
  json('Notion', `${BASE}${path}`, { authWords: AUTH, auth, ...request, headers: { ...headers, ...request.headers } })

const plain = (parts: unknown): string =>
  Array.isArray(parts) ? parts.map((p) => (typeof p?.plain_text === 'string' ? p.plain_text : '')).join('') : ''

/** A page's title is its `title` property; a database's is its top-level `title`. */
function titleOf(obj: any): string {
  const prop = obj?.object === 'database' ? undefined : Object.values<any>(obj?.properties ?? {}).find((p) => p?.type === 'title')
  const text = prop ? plain(prop.title) : plain(obj?.title)
  return maskSecrets(text).text.slice(0, 200).trim() || 'Untitled'
}

/** The name on the token, for "signed in as". */
export async function checkNotion(token: string): Promise<string> {
  const me = await getJson('/users/me', token)
  const name = me?.name ?? me?.bot?.owner?.user?.name
  return typeof name === 'string' && name ? maskSecrets(name).text.slice(0, 100) : 'your workspace'
}

/** Pages and databases the token can see, matching `query`. */
export async function notionSearch(token: string, query: string): Promise<NotionHit[]> {
  const data = await getJson('/search', token, jsonBody('POST', { query: query.slice(0, 200), page_size: LIMITS.notionHits }))
  return (Array.isArray(data?.results) ? data.results : []).map((r: any) => ({
    id: String(r.id),
    title: titleOf(r),
    edited: Date.parse(r.last_edited_time),
    url: typeof r.url === 'string' ? r.url : undefined
  }))
}

const pageId = (id: string): string => {
  if (!/^[0-9a-fA-F-]{32,36}$/.test(id)) throw new ConnectionError('That isn’t a Notion page Otty can open.', 'bad')
  return id
}

export async function notionTitle(token: string, id: string): Promise<string> {
  return titleOf(await getJson(`/pages/${pageId(id)}`, token))
}

/** One paragraph or to-do per line, in Notion's own limit of 2,000 characters each. */
function blocks(paragraphs: string[], todos: string[]): object[] {
  const block = (type: 'paragraph' | 'to_do', text: string) => ({ object: 'block', type, [type]: { rich_text: [{ type: 'text', text: { content: text.slice(0, 2000) } }] } })
  return [...paragraphs.map((p) => block('paragraph', p)), ...todos.map((t) => block('to_do', t))].slice(0, 100)
}

async function write(token: string, path: string, method: string, body: unknown): Promise<any> {
  const res = await call('Notion', `${BASE}${path}`, { auth: token, ...jsonBody(method, body, headers), authOn: [401], allow: [403] })
  if (res.status === 403) throw new ConnectionError('Notion didn’t let Otty add that. Give your Notion connection “Insert content” permission, and share the page with it.', 'bad')
  return res.json().catch(() => {
    throw new ConnectionError('Notion didn’t answer as expected (error 200). Try again later.', 'bad')
  })
}

/** Appends to a page, or with `newPage` adds a page under it. Returns the ids of what it made, for Undo. */
export async function notionAdd(token: string, id: string, paragraphs: string[], todos: string[], newPage?: string): Promise<{ pages: string[]; blocks: string[] }> {
  if (newPage) {
    const page = await write(token, '/pages', 'POST', { parent: { page_id: pageId(id) }, properties: { title: [{ type: 'text', text: { content: newPage.slice(0, 200) } }] }, children: blocks(paragraphs, todos) })
    return { pages: [String(page.id)], blocks: [] }
  }
  const data = await write(token, `/blocks/${pageId(id)}/children`, 'PATCH', { children: blocks(paragraphs, todos) })
  return { pages: [], blocks: (Array.isArray(data?.results) ? data.results : []).map((b: any) => String(b.id)) }
}

export async function notionArchive(token: string, made: { pages: string[]; blocks: string[] }): Promise<void> {
  for (const id of made.pages) await write(token, `/pages/${pageId(id)}`, 'PATCH', { archived: true })
  for (const id of made.blocks) await write(token, `/blocks/${pageId(id)}`, 'PATCH', { archived: true })
}

/** A page's title and its text (headings, lists and to-dos as plain lines), cut to `LIMITS.notionWords` words. */
export async function notionPage(token: string, id: string): Promise<{ title: string; text: string }> {
  const title = await notionTitle(token, id)

  const lines: string[] = []
  let cursor: string | undefined
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ page_size: '100' })
    if (cursor) q.set('start_cursor', cursor)
    const data = await getJson(`/blocks/${id}/children?${q}`, token)
    for (const block of Array.isArray(data?.results) ? data.results : []) {
      const line = blockLine(block)
      if (line) lines.push(line)
    }
    if (!data?.has_more || !data?.next_cursor) break
    cursor = data.next_cursor
  }

  let text = lines.join('\n')
  const words = [...text.matchAll(/\S+/g)]
  if (words.length > LIMITS.notionWords) {
    text = text.slice(0, words[LIMITS.notionWords].index).trimEnd() + '\n…'
  }
  return { title, text: maskSecrets(text).text }
}

/** One block as a line of text, or '' when it has no words. */
function blockLine(block: any): string {
  const body = block?.[block?.type] ?? {}
  const text = plain(body.rich_text)
  if (!text.trim()) return ''
  switch (block.type) {
    case 'heading_1':
      return `# ${text}`
    case 'heading_2':
      return `## ${text}`
    case 'heading_3':
      return `### ${text}`
    case 'bulleted_list_item':
      return `- ${text}`
    case 'numbered_list_item':
      return `1. ${text}`
    case 'to_do':
      return `${body.checked ? '[x] ' : '[ ] '}${text}`
    default:
      return text
  }
}
