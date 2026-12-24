import { describe, expect, it } from 'vitest'
import { healthProblem } from '../health'

const keys = { askHotkey: 'Alt+Space', snapHotkey: 'Alt+Shift+Space', screenHotkey: 'Command+Alt+Shift+Space', talkHotkey: 'Control+Alt+T', takenHotkeys: [] as string[] }
const mac = (accessibility: boolean, screen: boolean) => ({ platform: 'darwin', accessibility, screen })

describe('healthProblem', () => {
  it('is quiet when everything works, or before it knows', () => {
    expect(healthProblem(mac(true, true), keys)).toBeNull()
    expect(healthProblem(null, keys)).toBeNull()
  })

  it('puts Accessibility first, because the main shortcut needs it', () => {
    expect(healthProblem(mac(false, false), { ...keys, takenHotkeys: ['Alt+Space'] })).toEqual({ kind: 'accessibility' })
  })

  it('names a shortcut another app owns, before Screen Recording', () => {
    expect(healthProblem(mac(true, false), { ...keys, takenHotkeys: ['Alt+Shift+Space'] })).toEqual({ kind: 'hotkey', hotkey: 'Alt+Shift+Space', what: 'snipping part of the screen' })
    expect(healthProblem(mac(true, false), { ...keys, screenAsked: true })).toEqual({ kind: 'screen' })
    // Not asked yet: the first snip asks (FIRST_RUN), so there's nothing to warn about.
    expect(healthProblem(mac(true, false), keys)).toBeNull()
  })

  it('never asks for macOS permissions elsewhere', () => {
    expect(healthProblem({ platform: 'win32', accessibility: false, screen: false }, keys)).toBeNull()
  })

  it('says before anything else that Otty had to stop', () => {
    expect(healthProblem(mac(false, false), { ...keys, databaseFailed: true, brainStopped: true })).toEqual({ kind: 'stopped' })
  })

  it('says first of all that nothing will be kept', () => {
    expect(healthProblem(mac(false, false), { ...keys, databaseFailed: true })).toEqual({ kind: 'database' })
    expect(healthProblem(mac(false, false), { ...keys, notSaving: true })).toEqual({ kind: 'saving' })
  })
})
