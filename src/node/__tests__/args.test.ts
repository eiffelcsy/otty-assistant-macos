import { describe, expect, it } from 'vitest'
import { readCommand, USAGE } from '../args'

const env = { OTTY_DB_KEY: 'A'.repeat(64) }

describe('the Node shell’s command line', () => {
  it('reads a command, its words and the folder, with the secrets from the environment', () => {
    expect(readCommand(['ask', 'Why?', '--folder', '/x'], { ...env, OTTY_KEY: ' k ', OTTY_MODEL: 'm' })).toEqual({
      command: 'ask', text: 'Why?', folder: '/x', dbKey: 'a'.repeat(64), apiKey: 'k', model: 'm', passphrase: ''
    })
  })

  it.each([[[]], [['ask', 'q']], [['ask', '--folder', '/x']], [['send', 'q', '--folder', '/x']], [['ask', 'a', 'b', '--folder', '/x']], [['ask', 'q', '--key', 'k']]])('refuses %j', (argv) => {
    expect(readCommand(argv, env)).toBe(USAGE)
  })

  it('says what’s missing or wrong in the environment', () => {
    const ask = ['ask', 'q', '--folder', '/x']
    expect(readCommand(ask, {})).toMatch(/OTTY_DB_KEY/)
    expect(readCommand(ask, { OTTY_DB_KEY: 'short' })).toMatch(/OTTY_DB_KEY/)
    expect(readCommand(ask, { ...env, OTTY_BASE_URL: 'nonsense' })).toMatch(/OTTY_BASE_URL/)
    expect(readCommand(['restore', 'f', '--folder', '/x'], env)).toMatch(/OTTY_PASSPHRASE/)
  })
})
