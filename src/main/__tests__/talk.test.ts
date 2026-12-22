import { describe, expect, it } from 'vitest'
import { heldKeys } from '../../shared/hotkeys'
import { SETTABLE } from '../../shared/api'
import { localesFor, readHeard } from '../talk'

describe('Talk to Otty (D-98)', () => {
  it('takes words, or a reason it knows, from the helper and nothing else', () => {
    expect(readHeard('{"text":"  When is low tide?  "}')).toEqual({ text: 'When is low tide?' })
    expect(readHeard('{"text":" "}')).toEqual({ why: 'failed' })
    expect(readHeard('{"why":"no-language"}')).toEqual({ why: 'no-language' })
    expect(readHeard('{"why":"rm -rf"}')).toEqual({ why: 'failed' })
    expect(readHeard('')).toEqual({ why: 'failed' })
    expect(readHeard(JSON.stringify({ text: 'a'.repeat(9000) }))).toEqual({ text: 'a'.repeat(4000) })
  })
  it('hears the user’s own English first, and Cantonese by both its names', () => {
    expect(localesFor('en', ['zh-Hant-HK', 'en-SG'])).toEqual(['en-SG', 'en-US'])
    expect(localesFor('en', [])).toEqual(['en-US'])
    expect(localesFor('yue', ['en-SG'])).toEqual(['zh-HK', 'yue-CN'])
  })
  it('only takes a shortcut with a key to hold', () => {
    expect(heldKeys('Control+Alt+T')).toEqual(['Control', 'Alt'])
    expect(SETTABLE.talkHotkey('Control+Alt+T')).toBe(true)
    expect(SETTABLE.talkHotkey('F5')).toBe(false)
    expect(SETTABLE.talkHotkey('Control+Alt+T; rm')).toBe(false)
  })
})
