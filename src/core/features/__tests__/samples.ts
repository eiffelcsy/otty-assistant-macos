import type { Manifest } from '../../../shared/features/kit'

// Two features written by hand, for tests and the preview. Not part of the app.

export const POMODORO: { manifest: Manifest; code: string } = {
  manifest: { name: 'Pomodoro', icon: 'stopwatch', about: 'Focus for 25 minutes, then rest.', uses: ['timer', 'notify', 'home'] },
  code: `
const MINUTES = 25
exports.start = () => ({ until: 0, done: 0 })
const ring = (s) => s.until > otty.now()
  ? { type: 'ring', value: 1, label: 'Focus', until: s.until, seconds: MINUTES * 60 }
  : { type: 'ring', value: 1, label: MINUTES + ':00' }
const button = (s) => s.until > otty.now()
  ? { type: 'button', label: 'Stop', event: 'stop', tone: 'soft' }
  : { type: 'button', label: 'Start', event: 'start', tone: 'primary' }
exports.view = (s) => ({ type: 'stack', align: 'center', children: [ring(s), button(s), { type: 'text', role: 'small', text: s.done + ' done today' }] })
exports.on = async (s, event) => {
  if (event === 'start') { await otty.timer.start('focus', MINUTES * 60); return { ...s, until: otty.now() + MINUTES * 60000 } }
  if (event === 'stop') { await otty.timer.stop('focus'); return { ...s, until: 0 } }
  return s
}
exports.tick = async (s, id) => {
  if (id !== 'focus') return s
  await otty.notify('Time for a break.')
  return { until: 0, done: s.done + 1 }
}
exports.home = (s) => ({ type: 'stack', children: [s.until > otty.now() ? { type: 'countdown', until: s.until, label: 'left to focus' } : { type: 'text', role: 'body', text: s.done + ' done today' }] })
`
}

export const HABIT: { manifest: Manifest; code: string } = {
  manifest: { name: 'Habits', icon: 'leaf', about: 'Tick off what you want to do each day.', uses: ['storage'] },
  code: `
exports.start = () => ({ habits: [] })
exports.view = (s) => ({ type: 'stack', children: [
  s.habits.length
    ? { type: 'list', items: s.habits.map((h, i) => ({ title: h.name, sub: h.days + (h.days === 1 ? ' day' : ' days'), checked: h.done, event: 'tick', value: i })) }
    : { type: 'empty', text: 'Add your first habit below.' },
  { type: 'field', label: 'New habit', value: '', event: 'add', kind: 'text' }
] })
exports.on = (s, event, value) => {
  if (event === 'add' && typeof value === 'string' && value.trim()) return { habits: [...s.habits, { name: value.trim().slice(0, 60), days: 0, done: false }].slice(-50) }
  if (event === 'tick') return { habits: s.habits.map((h, i) => (i === value ? { ...h, done: !h.done, days: h.days + (h.done ? -1 : 1) } : h)) }
  return s
}
`
}
