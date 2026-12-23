// D-108: there is no way for Otty to send mail or a message, for any service. This holds by reading the code.
import { describe, expect, it } from 'vitest'
import { read, sourceFiles, withoutComments } from './source'

const SENDS: [string, RegExp][] = [
  ['Gmail’s send', /(messages|drafts)\/send/],
  ['Graph’s send', /sendMail|['"`}]\/send\b|\/(reply|replyAll|forward)['"`?]/],
  ['an AppleScript or JXA send', /\.send\(\s*\)|\bsend\s+(theMessage|theDraft|draft|msg|newMessage|outgoing)/i],
  ['Slack posting', /chat\.(postMessage|scheduleMessage)|chat:write/]
]

describe('nothing sends (D-108)', () => {
  it('has no send call in the connections, the tools or the Mac’s helpers', () => {
    const files = [...sourceFiles('src/core', /\.ts$/), ...sourceFiles('src/main', /\.ts$/)].filter((f) => !f.includes('__tests__'))
    const found = files.flatMap((f) => SENDS.filter(([, re]) => re.test(withoutComments(read(f)))).map(([what]) => `${f}: ${what}`))
    expect(found).toEqual([])
  })

  it('catches each kind of send', () => {
    for (const line of ['`${API}/messages/send`', '`${API}/drafts/send`', "'/me/sendMail'", '`${url}/send`', 'draft.send()', 'chat.postMessage'])
      expect(SENDS.some(([, re]) => re.test(line)), line).toBe(true)
  })

  it('offers no tool that sends', async () => {
    const { SAFETY } = await import('../../core/toolSafety')
    expect(Object.keys(SAFETY).filter((n) => /send|reply|post/.test(n))).toEqual([])
  })
})
