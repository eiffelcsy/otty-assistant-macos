import { describe, expect, it, vi } from 'vitest'
import { createServer } from 'http'
import type { AddressInfo, LookupFunction } from 'net'
import { connectingVia } from '../net'
import { htmlToText, isPrivateAddress, publicLookup, readPageFromMac } from '../pageReader'

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } })
const publicDns = async () => ['93.184.216.34']

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '192.168.0.1', '172.16.0.1', '172.31.255.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:192.168.0.1', '64:ff9b::7f00:1', 'not-an-ip'
  ])('blocks %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true)
  })

  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false)
  })
})

describe('htmlToText', () => {
  it('keeps the body when </head> is left out, and drops scripts, menus and comments', () => {
    expect(htmlToText('<html><head><title>T &amp; x</title><body><p>Hi</p><script>evil</script><nav>menu</nav><!-- c -->ok')).toEqual({ title: 'T & x', text: 'Hi\nok' })
  })

  it.each(['<nav>', '<!--', '<title', '<a ', '<br', '<head><nav></nav>'])('reads a hostile page of %j quickly', (unit) => {
    const started = performance.now()
    htmlToText(unit.repeat(Math.ceil(3_000_000 / unit.length)))
    expect(performance.now() - started).toBeLessThan(2000) // a lazy regex took minutes here
  })
})

describe('readPageFromMac', () => {
  it('reads a public page, with its title and address', async () => {
    const fetcher = vi.fn(async () => html('<title>Otters</title><p>They float.</p>')) as unknown as typeof fetch
    const out = await readPageFromMac('https://example.com/otters', fetcher, publicDns)
    expect(out).toBe('# Otters\nSource: https://example.com/otters\n\nThey float.')
  })

  it.each([
    'http://127.0.0.1/admin',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://2130706433/',
    'http://0x7f.0.0.1/',
    'http://localhost/',
    'http://router/',
    'https://example.com:8080/',
    'file:///etc/passwd',
    'https://user:pass@example.com/'
  ])('never opens %s', async (url) => {
    const fetcher = vi.fn() as unknown as typeof fetch
    await expect(readPageFromMac(url, fetcher, publicDns)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('refuses a name that points at a private address, or at both kinds', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch
    await expect(readPageFromMac('https://evil.example/', fetcher, async () => ['10.0.0.5'])).rejects.toThrow('public web pages')
    await expect(readPageFromMac('https://evil.example/', fetcher, async () => ['8.8.8.8', '127.0.0.1'])).rejects.toThrow('public web pages')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('checks every redirect, so a public page can’t bounce Otty inside', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/admin' } })) as unknown as typeof fetch
    await expect(readPageFromMac('https://example.com/', fetcher, publicDns)).rejects.toThrow('public web pages')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('follows a public redirect, relative ones included, and reports the final address', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: '/new' } }))
      .mockResolvedValueOnce(html('<p>Moved here.</p>'))
    const out = await readPageFromMac('https://example.com/old', fetcher as unknown as typeof fetch, publicDns)
    expect(out).toContain('Source: https://example.com/new')
  })

  it('says a page needs a sign-in when it bounces Otty to one, and never reads the login form', async () => {
    const fetcher = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'https://accounts.google.com/ServiceLogin?service=mail' } })
    ) as unknown as typeof fetch
    await expect(readPageFromMac('https://mail.google.com/mail/u/0/', fetcher, publicDns)).rejects.toThrow(/signed in/)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('gives up on endless redirects', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: '/again' } })) as unknown as typeof fetch
    await expect(readPageFromMac('https://example.com/', fetcher, publicDns)).rejects.toThrow('too many times')
    expect(fetcher).toHaveBeenCalledTimes(5)
  })

  it('never follows redirects by itself and sends no credentials', async () => {
    const fetcher = vi.fn(async () => html('<p>Hi</p>'))
    await readPageFromMac('https://example.com/', fetcher as unknown as typeof fetch, publicDns)
    const init = (fetcher.mock.calls as unknown as [string, RequestInit][])[0][1]
    expect(init.redirect).toBe('manual')
    expect((init as { dispatcher?: unknown }).dispatcher).toBeDefined()
    expect(Object.keys(init.headers as object).map((h) => h.toLowerCase())).not.toContain('cookie')
  })

  it('refuses things that aren’t pages', async () => {
    const pdf = async () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })
    await expect(readPageFromMac('https://example.com/a.pdf', pdf as unknown as typeof fetch, publicDns)).rejects.toThrow('isn’t a page')
  })

  it('explains a page that can’t be opened, in words that repeat no address', async () => {
    const denied = async () => html('', 403)
    const err = await readPageFromMac('https://example.com/secret-token', denied as unknown as typeof fetch, publicDns).catch((e: Error) => e)
    expect((err as Error).message).toContain('may need a sign-in')
    expect((err as Error).message).not.toContain('example.com')
  })

  it('stops reading a huge page', async () => {
    const big = async () => html(`<p>${'word '.repeat(2_000_000)}</p>`)
    const out = await readPageFromMac('https://example.com/', big as unknown as typeof fetch, publicDns)
    expect(out.length).toBeLessThan(26_000)
    expect(out).toContain('Only the first')
  })
})

describe('htmlToText', () => {
  it('keeps the words and drops the machinery', () => {
    const { title, text } = htmlToText(`<html><head><title>A &amp; B</title><style>p{}</style></head>
      <body><nav>Menu</nav><script>alert(1)</script><h1>Otters</h1><p>Sea &#x26; river<br>otters &mdash; 🦦</p><!-- hidden --><footer>© 2026</footer></body></html>`)
    expect(title).toBe('A & B')
    expect(text).toBe('Otters\nSea & river\notters — 🦦')
  })
})

describe('the connection’s own lookup (DNS rebinding)', () => {
  const ask = (lookup: LookupFunction, all: boolean) =>
    new Promise<unknown>((resolve, reject) => lookup('evil.example', { all }, (err, address) => (err ? reject(err) : resolve(address))))

  it('refuses a private answer and passes a public one on', async () => {
    await expect(ask(publicLookup(async () => ['127.0.0.1']), false)).rejects.toThrow('public web pages')
    await expect(ask(publicLookup(async () => ['8.8.8.8', '10.0.0.1']), true)).rejects.toThrow('public web pages')
    await expect(ask(publicLookup(async () => ['8.8.8.8']), false)).resolves.toBe('8.8.8.8')
    await expect(ask(publicLookup(async () => ['8.8.8.8']), true)).resolves.toEqual([{ address: '8.8.8.8', family: 4 }])
  })

  it('is the lookup fetch connects with, so a name that turns private on the second ask never reaches the server', async () => {
    let hits = 0
    const server = createServer((_req, res) => {
      hits++
      res.end('inside')
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const { port } = server.address() as AddressInfo
    const url = `http://rebind.example:${port}/`
    try {
      const anyAnswer: LookupFunction = (_h, o, cb) => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4))
      const open = connectingVia(anyAnswer)
      expect(await (await fetch(url, { dispatcher: open } as RequestInit)).text()).toBe('inside') // the Agent's lookup is used
      await open.close()
      const checked = connectingVia(publicLookup(async () => ['127.0.0.1']))
      await expect(fetch(url, { dispatcher: checked } as RequestInit)).rejects.toThrow()
      await checked.close()
      expect(hits).toBe(1)
    } finally {
      server.close()
    }
  })

  it.each([
    ['its header', 'text/html; charset=gbk', ''],
    ['its <meta> tag', 'text/html', '<meta charset="gbk">']
  ])('reads a page in the charset named by %s', async (_where, type, meta) => {
    const body = Buffer.concat([Buffer.from(`${meta}<p>`), Buffer.from([0xc4, 0xe3, 0xba, 0xc3]), Buffer.from('</p>')]) // 你好
    const fetcher = (async () => new Response(body, { headers: { 'content-type': type } })) as unknown as typeof fetch
    expect(await readPageFromMac('https://example.com/', fetcher, publicDns)).toContain('你好')
  })

  it('falls back to UTF-8 for a charset nobody knows', async () => {
    const fetcher = (async () => new Response('<p>你好</p>', { headers: { 'content-type': 'text/html; charset=nope' } })) as unknown as typeof fetch
    expect(await readPageFromMac('https://example.com/', fetcher, publicDns)).toContain('你好')
  })
})

describe('pages that are hard to read', () => {
  const read = (res: () => Response) => readPageFromMac('https://example.com/', (async () => res()) as unknown as typeof fetch, publicDns)
  const typed = (body: ConstructorParameters<typeof Response>[0], type: string) => () => new Response(body, { headers: { 'content-type': type } })

  it.each([
    ['a charset in the header', Buffer.from([0xa4, 0xa4, 0xa4, 0xe5]), 'text/plain; charset=big5', '中文'],
    ['a charset nobody knows', Buffer.from('héllo'), 'text/plain; charset=klingon', 'héllo'],
    ['a charset in the page', Buffer.concat([Buffer.from('<meta charset="gbk"><p>'), Buffer.from([0xd6, 0xd0])]), 'text/html', '中']
  ])('reads %s', async (_name, body, type, words) => {
    expect(await read(typed(body, type))).toContain(words)
  })

  it('stops reading a page that never ends', async () => {
    const endless = new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1_000_000).fill(97)) })
    expect((await read(typed(endless, 'text/plain'))).length).toBeLessThan(3_100_000)
  })

  it.each([
    ['nothing at all', () => new Response(null, { headers: { 'content-type': 'text/plain' } }), 'no text'],
    ['no type', () => new Response(Buffer.from('x')), 'isn’t a page'],
    ['a redirect to nowhere readable', () => new Response(null, { status: 302, headers: { location: 'ftp://x' } }), 'somewhere it can’t read'],
    ['a redirect with no address', () => new Response(null, { status: 302 }), 'couldn’t be opened'],
    ['a sign-in screen', () => new Response(null, { status: 302, headers: { location: 'https://accounts.example.com/x' } }), 'signed in']
  ])('says why it can’t read %s', async (_name, res, why) => {
    await expect(read(res)).rejects.toThrow(why)
  })

  it('gives up on a circle of redirects, an unknown site, a site off the list and a dead one', async () => {
    await expect(read(() => new Response(null, { status: 302, headers: { location: '/again' } }))).rejects.toThrow('too many times')
    const fetcher = (async () => { throw new Error('ECONNRESET') }) as unknown as typeof fetch
    await expect(readPageFromMac('https://example.com/', fetcher, publicDns)).rejects.toThrow('timed out')
    await expect(readPageFromMac('https://nowhere.example/', fetcher, async () => Promise.reject(new Error('ENOTFOUND')))).rejects.toThrow('couldn’t find')
    await expect(readPageFromMac('https://empty.example/', fetcher, async () => [])).rejects.toThrow('public web pages')
    await expect(readPageFromMac('https://example.com/', fetcher, publicDns, () => false)).rejects.toThrow('on this one’s list')
  })

  it('hands the connection every checked address, or the failure', async () => {
    const look = (resolve: () => Promise<string[]>, all: boolean) =>
      new Promise((done) => publicLookup(resolve)('x.example', { all }, (err, address, family) => done(err ? err.message : [address, family])))
    expect(await look(async () => ['8.8.8.8'], false)).toEqual(['8.8.8.8', 4])
    expect(await look(async () => ['8.8.8.8'], true)).toEqual([[{ address: '8.8.8.8', family: 4 }], undefined])
    expect(await look(async () => [], false)).toContain('public web pages')
    expect(await look(async () => Promise.reject(new Error('ENOTFOUND')), false)).toBe('ENOTFOUND')
  })

  it.each(['1:2:3', '1::2:3:4:5:6:7:8', '192.0.0.1', '198.18.0.1'])('treats %s as private', (ip) => expect(isPrivateAddress(ip)).toBe(true))

  it('leaves unknown entities as they are', () => {
    expect(htmlToText('<p>&bogus; &#0; &#x41;&#66; &#99999999;</p>').text).toBe('&bogus; &#0; AB &#99999999;')
  })
})
