import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingsBackend } from '../../settings'
import type { SettingsMessage } from '../settingsLink'

// Two sides, each with a settings module of its own, and a port that only delivers when told to.

async function side() {
  vi.resetModules()
  return { settings: await import('../../settings'), link: await import('../settingsLink') }
}

async function joined(initial: object = {}, keychainOk = () => true) {
  let file = JSON.stringify(initial)
  const real: SettingsBackend = {
    read: () => file,
    write: (text) => void (file = text),
    setAside: () => {},
    keychain: {
      available: () => true,
      lock: (p) => {
        if (!keychainOk()) throw new Error(`refused ${p}`)
        return `locked:${Buffer.from(p).toString('hex')}`
      },
      unlock: (l) => Buffer.from(l.slice(7), 'hex').toString()
    },
    systemLanguages: () => ['en-GB'],
    packaged: () => true,
    loginItem: null
  }
  const toBrain: SettingsMessage[] = []
  const toShell: SettingsMessage[] = []
  const shell = await side()
  const mac = shell.link.shellLink(real)
  shell.settings.setSettingsBackend(mac.backend)
  const start = mac.start((m) => void toBrain.push(structuredClone(m)))
  const brain = await side()
  const far = brain.link.brainLink(start, { languages: ['en-GB'], packaged: true }, (m) => void toShell.push(structuredClone(m)))
  brain.settings.setSettingsBackend(far.backend)
  const deliver = () => {
    while (toShell.length || toBrain.length) {
      while (toShell.length) mac.receive(toShell.shift()!)
      while (toBrain.length) far.receive(toBrain.shift()!)
    }
  }
  return { shell: shell.settings, brain: brain.settings, deliver, file: () => file, start, toShell, toBrain, far, mac }
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))

describe('one settings file, two copies', () => {
  it('keeps both of two changes made at the same moment', async () => {
    const s = await joined()
    s.shell.update({ showBubble: false })
    s.brain.saveGrant('read_page', 'example.com', true)
    s.deliver()
    for (const copy of [s.shell, s.brain]) {
      expect(copy.getStored().showBubble).toBe(false)
      expect(copy.hasGrant('read_page', 'example.com')).toBe(true)
    }
    expect(JSON.parse(s.file())).toMatchObject({ showBubble: false, grants: [{ host: 'example.com' }] })
  })

  it('gives the same key to whoever reaches the Mac last, on both sides', async () => {
    const s = await joined()
    s.brain.update({ textSize: 1.25 })
    s.shell.update({ textSize: 1.5 })
    s.deliver()
    expect([s.shell.getStored().textSize, s.brain.getStored().textSize]).toEqual([1.25, 1.25])
    s.brain.update({ textSize: 2 })
    s.deliver()
    s.shell.update({ textSize: 1 })
    s.deliver()
    expect([s.shell.getStored().textSize, s.brain.getStored().textSize]).toEqual([1, 1])
  })

  it('doesn’t flicker back while a later change is on its way', async () => {
    const s = await joined()
    s.brain.update({ textSize: 1.25 })
    s.mac.receive(s.toShell.shift()!)
    s.brain.update({ textSize: 1.5 })
    s.far.receive(s.toBrain.shift()!)
    expect(s.brain.getStored().textSize).toBe(1.5)
    s.deliver()
    expect(s.shell.getStored().textSize).toBe(1.5)
  })

  it('locks the brain’s new secret on the Mac, and no marker reaches the file', async () => {
    const s = await joined()
    const locked = s.brain.keychain().lock('token-1')
    expect(locked).toMatch(/^pending:/)
    s.brain.saveConnections([{ id: 'canvas', kind: 'canvas', secret: locked } as never])
    // Changed again before the Mac has answered.
    s.brain.saveConnections([{ id: 'canvas', kind: 'canvas', secret: locked, writes: true } as never])
    s.deliver()
    expect(s.file()).not.toContain('pending:')
    expect(s.file()).not.toContain('token-1')
    for (const copy of [s.shell, s.brain]) {
      const [c] = copy.getConnections()
      expect(c.secret).toMatch(/^locked:/)
      expect(copy.keychain().unlock(c.secret!)).toBe('token-1')
    }
    await s.far.backend.stored!()
  })

  it('keeps nothing of a secret the Keychain refuses, and says so without it', async () => {
    let ok = true
    const s = await joined({}, () => ok)
    ok = false
    s.brain.saveConnections([{ id: 'canvas', kind: 'canvas', secret: s.brain.keychain().lock('token-2') } as never])
    const stored = s.far.backend.stored!()
    s.deliver()
    await expect(stored).rejects.toThrow()
    expect(s.file()).not.toContain('pending:')
    expect(s.brain.getConnections()).toEqual([])
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('token-2')
  })

  it('hands the brain the saved keys unlocked, and a key saved later too', async () => {
    const s = await joined()
    s.shell.update({ apiKey: 'sk-one' })
    s.deliver()
    expect(s.brain.getApiKey()).toBe('sk-one')
    const next = await joined(JSON.parse(s.file()))
    expect(Object.values(next.start.secrets)).toContain('sk-one')
    expect(next.brain.getApiKey()).toBe('sk-one')
  })
})
