import { randomBytes } from 'crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeImage, type PictureConfig } from '../service'
import { PictureShelf, type StoredPicture } from '../shelf'
import { makePicture, type PictureJob } from '../../chat/picture'
import { setLocalOnly } from '../../net'
import type { Answer } from '../../chat/turn'
import type { MadePicture } from '../../../shared/pictures'

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const openai: PictureConfig = { service: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-2.6-flare', key: 'k' }
const go = new AbortController().signal
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }))

const dirs: string[] = []
const folder = () => {
  const d = mkdtempSync(join(tmpdir(), 'otty-pictures-'))
  dirs.push(d)
  return join(d, 'pictures')
}
afterEach(() => {
  setLocalOnly(() => false)
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }))
})

describe('asking a service for a picture', () => {
  it('speaks OpenAI’s shape, and edits a picture it’s given', async () => {
    const fetcher = answers({ data: [{ b64_json: PNG }] })
    const made = await makeImage(openai, { prompt: 'an otter', shape: 'wide' }, go, fetcher)
    expect(made).toMatchObject({ mime: 'image/png', by: 'OpenAI · gpt-image-2.6-flare', host: 'api.openai.com' })
    expect(fetcher.mock.calls[0][0]).toBe('https://api.openai.com/v1/images/generations')
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toMatchObject({ size: '1536x1024', quality: 'medium' })
    await makeImage(openai, { prompt: 'bluer', shape: 'wide', edit: `data:image/png;base64,${PNG}` }, go, fetcher)
    expect(fetcher.mock.calls[1][0]).toBe('https://api.openai.com/v1/images/edits')
  })

  it('speaks Google’s shape', async () => {
    const fetcher = answers({ steps: [{ type: 'model_output', content: [{ type: 'image', data: PNG }] }] })
    const made = await makeImage({ service: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'm', key: 'k' }, { prompt: 'x', shape: 'tall' }, go, fetcher)
    expect(made.by).toBe('Google Gemini · m')
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string).response_format.aspect_ratio).toBe('2:3')
  })

  it('says a refusal in plain words', async () => {
    const said = 'That service wouldn’t make this picture.'
    await expect(makeImage(openai, { prompt: 'x', shape: 'square' }, go, answers({ error: { code: 'moderation_blocked' } }, 400))).rejects.toThrow(said)
    await expect(makeImage(openai, { prompt: 'x', shape: 'square' }, go, answers({ data: [{ b64_json: 'PHN2Zz4=' }] }))).rejects.toThrow(said)
  })

  it('never leaves the Mac with a local model', async () => {
    setLocalOnly(() => true)
    await expect(makeImage(openai, { prompt: 'x', shape: 'square' }, go)).rejects.toThrow(/nothing goes online/)
  })
})

describe('the picture shelf', () => {
  const picture: StoredPicture = { data: PNG, mime: 'image/png', by: 'OpenAI', width: 1, height: 1 }
  const shelf = (dir: string, key: Buffer | null, remember = true) => new PictureShelf({ folder: dir, key: () => key, remember: () => remember })

  it('keeps a picture locked on disk, and reads it after a restart', () => {
    const dir = folder()
    const key = randomBytes(32)
    shelf(dir, key).put('chat-1', 'pic-1', picture)
    const file = join(dir, 'chat-1', 'pic-1')
    expect(readFileSync(file).toString('latin1')).not.toContain('iVBOR')
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(shelf(dir, key).get('chat-1', 'pic-1')).toEqual(picture)
    expect(shelf(dir, randomBytes(32)).get('chat-1', 'pic-1')).toBeNull()
    // Moved into another chat, or changed, it doesn't open.
    const moved = shelf(dir, key)
    moved.put('chat-2', 'pic-2', picture)
    writeFileSync(join(dir, 'chat-2', 'pic-2'), readFileSync(file))
    expect(shelf(dir, key).get('chat-2', 'pic-2')).toBeNull()
  })

  it('goes with its chat, writes nothing without a key or with chats off, and takes no paths', () => {
    const dir = folder()
    const key = randomBytes(32)
    const s = shelf(dir, key)
    s.put('a', 'p', picture)
    s.put('..', 'p', picture)
    expect(s.chats()).toEqual(['a'])
    s.forgetChat('a')
    expect(s.get('a', 'p')).toBeNull()
    for (const quiet of [shelf(dir, null), shelf(dir, key, false)]) {
      quiet.put('b', 'p', picture)
      expect(quiet.get('b', 'p')).toEqual(picture)
      expect(quiet.chats()).toEqual([])
    }
    expect(s.get('a', '../../p')).toBeNull()
  })
})

describe('make_picture', () => {
  const job = (over: Partial<PictureJob> = {}) => {
    const shown: MadePicture[] = []
    const answer = { id: 'a', role: 'assistant', text: '', tools: [] } as unknown as Answer
    const shelf = new PictureShelf({ folder: folder(), key: () => null, remember: () => false })
    const base: PictureJob = { pictures: { setup: () => null, shelf }, offline: false, chatId: 'c', answer, signal: go, show: (p) => shown.push(p), ...over }
    return { job: base, shown, answer }
  }

  it('shows the choice when nobody is set up, and says so offline', async () => {
    const none = job()
    await makePicture(none.job, { description: 'an otter' })
    expect(none.answer.pictures).toMatchObject([{ state: 'setup' }])
    const offline = job({ offline: true })
    expect((await makePicture(offline.job, { description: 'an otter' })).status).toBe('error')
    expect(offline.answer.pictures).toMatchObject([{ state: 'failed', note: expect.stringContaining('nothing goes online') }])
  })

  it('changes only a picture it made in this chat', async () => {
    const { job: j, shown } = job({ pictures: { setup: () => openai, shelf: new PictureShelf({ folder: folder(), key: () => null, remember: () => false }) } })
    const out = await makePicture(j, { description: 'bluer', change: 'someone-elses' })
    expect(out.status).toBe('error')
    expect(shown).toEqual([])
  })
})
