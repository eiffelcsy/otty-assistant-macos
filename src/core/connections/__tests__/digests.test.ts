// D-108: the digests are fixed requests: no words from anyone go out in them, and Mail is never opened for one.
import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ gmail: vi.fn(), apple: vi.fn(), calendars: vi.fn(), usable: vi.fn() }))
vi.mock('../gmail', () => ({ gmailSearch: mocks.gmail }))
vi.mock('../appleMail', () => ({ appleMailSearch: mocks.apple }))
vi.mock('../microsoft', () => ({ microsoftSearch: vi.fn() }))
vi.mock('../tools', () => ({ authFor: () => 't', online: () => true, usable: mocks.usable, readCalendars: mocks.calendars }))
vi.mock('../../sent', () => ({ record: vi.fn() }))

const { calendarDigest, mailDigest } = await import('../digests')

it('asks each connected mail for unread only, leaves out one that fails, and never opens Mail', async () => {
  mocks.usable.mockImplementation((id: string) => (id === 'microsoft' ? undefined : { id }))
  mocks.gmail.mockRejectedValue(new Error('offline'))
  mocks.apple.mockResolvedValue([{ id: 'apple:1', date: 1 }])
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await mailDigest(2)).toEqual([{ id: 'apple:1', date: 1 }])
  expect(mocks.gmail).toHaveBeenCalledWith('t', { query: '', unread: true, days: 2 })
  expect(mocks.apple).toHaveBeenCalledWith({ query: '', unread: true, days: 2 }, false)
})

it('reads the calendars between two times', async () => {
  mocks.calendars.mockResolvedValue({ events: [], failures: [], sources: 0 })
  await calendarDigest({ from: 1, to: 2 })
  expect(mocks.calendars).toHaveBeenCalledWith(1, 2, expect.any(Function))
})
