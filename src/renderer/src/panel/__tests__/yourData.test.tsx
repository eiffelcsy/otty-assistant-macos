// @vitest-environment jsdom
// D-101: back up, restore and export: the passphrase rules, what's inside before replacing, and plain failures.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataSaved, PublicSettings, RestoreLook } from '../../../../shared/types'
import { YourData } from '../settings/YourData'

const otty = {
  backUpData: vi.fn(async (_p: string): Promise<DataSaved> => ({ id: 'b1', folder: 'Downloads' })),
  revealData: vi.fn(async (_id: string) => {}),
  pickBackup: vi.fn(async (): Promise<{ id: string; name: string } | null> => ({ id: 'f1', name: 'Otty backup' })),
  lookAtBackup: vi.fn(async (_id: string, _p: string): Promise<RestoreLook> => ({ made: new Date(2026, 0, 5).getTime(), chats: 3, notes: 2 })),
  restoreBackup: vi.fn(async (_id: string, _p: string): Promise<{ error: string } | null> => null),
  exportData: vi.fn(async (): Promise<DataSaved> => ({ id: 'e1', folder: 'Documents' }))
}
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const show = (more: Partial<PublicSettings> = {}) => render(<YourData settings={{ dataLocked: true, keychain: true, ...more } as PublicSettings} row={() => ({ found: false, failed: false })} />)
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('how the data is kept', () => {
  it.each([
    [{}, 'Otty’s data is locked with a key in your Mac’s Keychain.'],
    [{ dataLocked: false, keychain: false }, 'Your Mac’s Keychain isn’t available, so Otty’s data isn’t locked.'],
    [{ dataLocked: false }, 'Otty couldn’t lock its data yet. It will try again next time.']
  ])('says so: %o', (more, words) => {
    show(more)
    expect(screen.getByText(words)).toBeTruthy()
  })

  it('offers no backup or export when the database didn’t open', () => {
    show({ dataLocked: false, databaseFailed: true })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Back up…' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export…' }).disabled).toBe(true)
    expect(screen.queryByText(/couldn’t lock/)).toBeNull()
  })
})

describe('backing up', () => {
  it('needs two matching passphrases of 8, then shows where it went and forgets them', async () => {
    show()
    await press('Back up…')
    const go = screen.getByRole<HTMLButtonElement>('button', { name: 'Back up' })
    type('Passphrase', 'otter otter')
    type('Passphrase again', 'otter otte!')
    expect(screen.getByRole('alert').textContent).toBe('The two passphrases don’t match.')
    await act(async () => void fireEvent.keyDown(screen.getByLabelText('Passphrase'), { key: 'Enter' }))
    expect(go.disabled).toBe(true)
    expect(otty.backUpData).not.toHaveBeenCalled()
    type('Passphrase again', 'otter otter')
    await act(async () => void fireEvent.keyDown(screen.getByLabelText('Passphrase again'), { key: 'Enter' }))
    expect(otty.backUpData).toHaveBeenCalledWith('otter otter')
    expect(screen.getByRole('status').textContent).toContain('Saved to Downloads')
    expect(screen.getByLabelText<HTMLInputElement>('Passphrase').value).toBe('')
    await press('Show in Finder')
    expect(otty.revealData).toHaveBeenCalledWith('b1')
  })

  it('says it couldn’t, keeps what was typed, and Esc closes the card', async () => {
    otty.backUpData.mockRejectedValueOnce(new Error('disk'))
    show()
    await press('Back up…')
    type('Passphrase', 'otter otter')
    type('Passphrase again', 'otter otter')
    await press('Back up')
    expect(screen.getByRole('alert').textContent).toContain('couldn’t save the backup')
    expect(screen.getByLabelText<HTMLInputElement>('Passphrase').value).toBe('otter otter')
    fireEvent.keyDown(screen.getByLabelText('Passphrase'), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Back up' })).toBeNull()
  })
})

describe('restoring', () => {
  const open = async () => {
    show()
    await press('Restore…')
    type('Passphrase', 'otter otter')
    await press('Look inside')
  }

  it('shows what’s inside and replaces only when held', async () => {
    await open()
    expect(screen.getByText(/^Made (5 Jan|Jan 5) · 3 chats · 2 notes$/)).toBeTruthy()
    expect(otty.restoreBackup).not.toHaveBeenCalled()
    vi.useFakeTimers()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Replace what’s here' }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(otty.restoreBackup).toHaveBeenCalledWith('f1', 'otter otter')
  })

  it('shows why a restore failed', async () => {
    otty.restoreBackup.mockRejectedValueOnce(new Error('x'))
    await open()
    vi.useFakeTimers()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Replace what’s here' }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(screen.getByRole('alert').textContent).toBe('Otty couldn’t restore that. Nothing was changed.')
  })

  it.each([
    [1, 1, 'Made 5 Jan · 1 chat · 1 note'],
    [1, 2, 'Made 5 Jan · 1 chat · 2 notes'],
    [2, 1, 'Made 5 Jan · 2 chats · 1 note']
  ])('counts %i chats and %i notes properly', async (chats, notes, words) => {
    otty.lookAtBackup.mockResolvedValueOnce({ made: new Date(2026, 0, 5).getTime(), chats, notes })
    await open()
    expect(screen.getByText(/^Made /).textContent!.replace('Jan 5', '5 Jan')).toBe(words)
  })

  it('a wrong passphrase says so, and typing again clears it', async () => {
    otty.lookAtBackup.mockResolvedValueOnce({ error: 'That passphrase doesn’t open it.' })
    await open()
    expect(screen.getByRole('alert').textContent).toBe('That passphrase doesn’t open it.')
    type('Passphrase', 'otter otters')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('choosing no file opens nothing', async () => {
    otty.pickBackup.mockResolvedValueOnce(null)
    show()
    await press('Restore…')
    expect(screen.queryByRole('group', { name: 'Restore a backup' })).toBeNull()
  })
})

describe('exporting', () => {
  it('says where the files went, or that it couldn’t', async () => {
    show()
    await press('Export…')
    expect(screen.getByRole('status').textContent).toContain('Saved to Documents')
    otty.exportData.mockRejectedValueOnce(new Error('disk'))
    await press('Export…')
    expect(screen.getByRole('alert').textContent).toContain('couldn’t export your data')
  })
})
