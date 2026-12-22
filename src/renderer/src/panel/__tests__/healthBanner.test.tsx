// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { PublicSettings } from '../../../../shared/types'
import { HealthBanner } from '../HealthBanner'

it('says nothing will be kept when the database can’t open, and offers to reopen Otty, not a permission', async () => {
  const relaunch = vi.fn(async () => {})
  const otty = { getUsage: async () => ({}), getPermissions: async () => null, onChatEvent: () => () => {}, onActivity: () => () => {}, relaunch }
  Object.assign(window, { otty })
  render(<HealthBanner settings={{ databaseFailed: true, takenHotkeys: [] } as unknown as PublicSettings} onOpenSettings={() => {}} />)
  expect(await screen.findByText(/will be lost when Otty quits/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Reopen Otty' }))
  expect(relaunch).toHaveBeenCalledOnce()
})
