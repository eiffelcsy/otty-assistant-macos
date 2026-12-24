// @vitest-environment jsdom
// D-55: a feature's page is drawn from a checked tree; the only way back is an event's name and a small value.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Node } from '../../../../shared/features/kit'
import { chartCode, clockLeft, Kit } from '../Kit'

const draw = vi.hoisted(() => vi.fn(async (_k: string, _c: string) => ({ kind: 'picture', dataUrl: 'data:image/png;base64,AA' })))
vi.mock('../../draw/render', () => ({ draw }))

const onEvent = vi.fn()
const show = (node: Node) => render(<Kit node={node} onEvent={onEvent} />)
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('what a feature can draw', () => {
  it('lays out words, numbers, tables and groups as text in Otty’s own parts', () => {
    const { container } = show({
      type: 'stack',
      children: [
        { type: 'row', children: [{ type: 'number', value: '3', label: 'glasses' }] },
        { type: 'group', label: 'Today', children: [{ type: 'card', children: [{ type: 'text', role: 'body', text: '<b>not bold</b>' }] }] },
        { type: 'table', columns: ['Day', 'Cups'], rows: [['Mon', '2']] },
        { type: 'progress', value: 0.5, label: '' },
        { type: 'empty', text: 'Nothing yet' },
        { type: 'divider' }
      ]
    })
    expect(screen.getByRole('group', { name: 'Today' })).toBeTruthy()
    expect(screen.getByText('<b>not bold</b>')).toBeTruthy()
    expect(container.querySelector('b')).toBeNull()
    expect(screen.getByRole('cell', { name: 'Mon' })).toBeTruthy()
    expect(screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Progress' }).value).toBe(0.5)
    expect(container.querySelector('hr')).toBeTruthy()
  })

  it('buttons, switches and choices send their event and value', () => {
    show({
      type: 'stack',
      children: [
        { type: 'button', label: 'Add', event: 'add', value: 2, tone: 'primary' },
        { type: 'icon-button', icon: 'plus', label: 'More', event: 'more' },
        { type: 'toggle', label: 'Loud', value: false, event: 'loud' },
        { type: 'choice', label: 'Size', value: 's', event: 'size', options: [{ label: 'Small', value: 's' }, { label: 'Big', value: 'b' }] },
        { type: 'choice', label: 'Day', value: '1', event: 'day', options: [1, 2, 3, 4, 5].map((n) => ({ label: `Day ${n}`, value: String(n) })) }
      ]
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Loud' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Big' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: '4' } })
    expect(onEvent.mock.calls).toEqual([['add', 2], ['more', null], ['loud', true], ['size', 'b'], ['day', '4']])
    expect(screen.getByRole('radio', { name: 'Small' }).getAttribute('aria-checked')).toBe('true')
  })

  it('a field sends on Return or leaving, never while typing or composing Chinese', () => {
    const field: Node = { type: 'field', label: 'Name', value: '', event: 'name', kind: 'text' }
    const view = show(field)
    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })
    fireEvent.change(box, { target: { value: 'ot' } })
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(box, { key: 'a' })
    expect(onEvent).not.toHaveBeenCalled()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onEvent).toHaveBeenLastCalledWith('name', 'ot')
    fireEvent.change(box, { target: { value: 'otter' } })
    fireEvent.blur(box)
    expect(onEvent).toHaveBeenLastCalledWith('name', 'otter')
    // The feature's new value takes the box over.
    view.rerender(<Kit node={{ ...field, value: 'Momo' }} onEvent={onEvent} />)
    expect(box.value).toBe('Momo')
    onEvent.mockClear()
    fireEvent.blur(box)
    expect(onEvent).not.toHaveBeenCalled()
  })

  it('a slider sends where it was let go', () => {
    const slider: Node = { type: 'slider', label: 'Cups', value: 2, min: 0, max: 8, step: 1, event: 'cups' }
    const view = show(slider)
    const range = screen.getByRole<HTMLInputElement>('slider')
    fireEvent.change(range, { target: { value: '5' } })
    expect(onEvent).not.toHaveBeenCalled()
    fireEvent.pointerUp(range)
    expect(onEvent).toHaveBeenCalledWith('cups', 5)
    view.rerender(<Kit node={{ ...slider, value: 7 }} onEvent={onEvent} />)
    expect(range.value).toBe('7')
  })

  it('a list row is a button, a tick or just words', () => {
    show({
      type: 'list',
      items: [
        { title: 'Open me', sub: 'now', trailing: '3', event: 'open', value: 'x' },
        { title: 'Water', checked: true, event: 'tick' },
        { title: 'Locked', checked: false },
        { title: 'Only words' }
      ]
    })
    fireEvent.click(screen.getByRole('button', { name: /Open me/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Water' }))
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Locked' }).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /Only words/ })).toBeNull()
    expect(onEvent.mock.calls).toEqual([['open', 'x'], ['tick', null]])
  })

  it('counts down by the second and stops at nothing left', async () => {
    vi.useFakeTimers()
    show({ type: 'stack', children: [{ type: 'countdown', until: Date.now() + 2000, label: 'Tea' }, { type: 'ring', value: 0, until: Date.now() + 2000, seconds: 4, label: 'Steep' }, { type: 'ring', value: 0.25, label: 'Done' }] })
    expect(screen.getByText('00:02', { selector: '.kit-number > span' })).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(screen.getByRole('img', { name: '00:00 Steep' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Done' })).toBeTruthy()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('writes the clock with hours only when there are some', () => {
    expect([clockLeft(-5), clockLeft(61_000), clockLeft(3_725_000)]).toEqual(['00:00', '01:01', '1:02:05'])
  })

  it('draws a chart from labels and numbers only, with anything that could be read as code taken out', async () => {
    const pie = { type: 'chart', chart: 'pie', title: 'A"; click x', labels: ['{a}', ''], series: [-1, 2] } as const
    expect(chartCode({ ...pie, labels: [...pie.labels], series: [...pie.series] })).toBe('pie showData\n  title "A   click x"\n  "a" : 0\n  " " : 2')
    show({ type: 'chart', chart: 'bar', title: 'Cups', labels: ['Mon', 'Tue'], series: [-2, 5] })
    expect((await screen.findByRole<HTMLImageElement>('img', { name: 'Cups: Mon -2, Tue 5' })).src).toContain('data:image/png')
    expect(draw.mock.calls[0][1]).toContain('y-axis -2 --> 5')
  })

  it('a chart with no points draws nothing', () => {
    const { container } = show({ type: 'chart', chart: 'line', title: 'Empty', labels: [], series: [] })
    expect(container.innerHTML).toBe('')
  })
})
