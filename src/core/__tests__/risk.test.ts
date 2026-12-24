import { describe, expect, it } from 'vitest'
import { isPrivateApp, isRisky, riskyLabel } from '../act/risk'

describe('what gets a second question', () => {
  it('knows a password app by either name, and nothing when there is no app', () => {
    expect(isPrivateApp({ bundleId: 'com.1password.1password' })).toBe(true)
    expect(isPrivateApp({ name: 'Passwords' })).toBe(true)
    expect(isPrivateApp({ name: 'Notes' })).toBe(false)
    expect(isPrivateApp({})).toBe(false)
    expect(isPrivateApp(null)).toBe(false)
  })

  it('reads Chinese button names, and never calls a plain step risky', () => {
    expect(riskyLabel('永久刪除')).toBe(true)
    expect(riskyLabel('Save')).toBe(false)
    expect(isRisky({ kind: 'keys', combo: 'delete' })).toBe(true)
    expect(isRisky({ kind: 'open', what: 'Delete Me' } as never)).toBe(false)
  })
})
