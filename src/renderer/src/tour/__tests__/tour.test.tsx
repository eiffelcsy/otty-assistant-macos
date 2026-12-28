// @vitest-environment jsdom
// D-129, Spec 15: the parts for each setting, where the box goes, what's remembered, and how a stop behaves.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boxAt, firstVisible } from '../place'
import { readProgress, showed } from '../progress'
import { parts } from '../steps'
import { Tour } from '../Tour'

const all = parts({ den: true, chats: true, askKey: 'Alt+Space', talkKey: 'Alt+Shift+T' })
const ids = (p: typeof all) => p.flatMap((x) => x.stops.map((s) => s.id))

afterEach(cleanup)
beforeEach(() => localStorage.clear())

describe('the parts', () => {
  it('leaves out the den when it’s off, and finding old chats when they aren’t kept', () => {
    expect(all).toHaveLength(10)
    const less = parts({ den: false, chats: false, askKey: 'Alt+Space', talkKey: 'Alt+Shift+T' })
    expect(less.map((p) => p.id)).not.toContain('den')
    expect(ids(less)).not.toContain('chat-past')
    expect(ids(all)).toContain('chat-past')
    expect(all[0].stops[0].words).toContain('⌥')
  })
})

describe('where the box goes', () => {
  const layer = { width: 420, height: 580 }
  const box = { width: 300, height: 160 }
  it('under the paw, else above the control, else at the bottom with no tail', () => {
    expect(boxAt({ x: 40, y: 100, width: 100, height: 30 }, layer, box).side).toBe('below')
    expect(boxAt({ x: 40, y: 500, width: 100, height: 30 }, layer, box)).toMatchObject({ side: 'above', top: 328 })
    expect(boxAt({ x: 0, y: 0, width: 420, height: 580 }, layer, box)).toMatchObject({ side: 'dock', tail: null, top: 412 })
    expect(boxAt(null, layer, box).side).toBe('dock')
  })
  it('stays inside the window at its right edge, the tail still on it', () => {
    const p = boxAt({ x: 390, y: 20, width: 24, height: 24 }, layer, box)
    expect(p.left).toBe(420 - 8 - 300)
    expect(p.tail).toBeLessThanOrEqual(300 - 18)
  })
  it('takes the first selector with something on screen', () => {
    document.body.innerHTML = '<div hidden><i class="a"></i></div><i class="b"></i>'
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 10, height: 10 } as DOMRect)
    expect(firstVisible(['.a', '.b'], document)?.className).toBe('b')
    rects.mockRestore()
    document.body.innerHTML = ''
  })
})

describe('what’s remembered', () => {
  it('a part is seen once its last stop is shown, and the end clears the place', () => {
    showed(all, 'ask-key')
    expect(readProgress(all)).toEqual({ seen: [], at: 'ask-key' })
    showed(all, 'ask-roam')
    expect(readProgress(all)).toEqual({ seen: ['ask'], at: 'ask-roam' })
    showed(all, 'end')
    expect(readProgress(all)).toEqual({ seen: ['ask'] })
  })
  it('damaged or unknown reads as nothing', () => {
    for (const bad of ['nonsense', 'null', '{"seen":"ask","at":"gone"}', '{"seen":["x"]}']) {
      localStorage.setItem('otty.tour', bad)
      expect(readProgress(all)).toEqual({ seen: [] })
    }
  })
})

describe('a stop', () => {
  beforeEach(() => {
    // jsdom draws nothing: run frames at once and give every element a box.
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0))
    vi.stubGlobal('cancelAnimationFrame', clearTimeout)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  const run = () => act(() => void vi.advanceTimersByTime(100))
  const tour = (stopId: string, over: Partial<Parameters<typeof Tour>[0]> = {}) => {
    const props = { stopId, parts: all, place: 'settings' as const, section: 'tour' as const, chatsBeside: false, onStop: vi.fn(), onGo: vi.fn(), ...over }
    const view = render(<Tour {...props} />)
    run()
    return { ...props, again: (next: Partial<typeof props>) => (view.rerender(<Tour {...props} {...next} />), run()) }
  }

  it('waits for a press, goes on when the screen opens, and Back goes back', () => {
    const t = tour('home-go')
    expect(t.onGo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    expect(t.onGo).toHaveBeenCalledWith({ place: 'home' })
    t.again({ place: 'home' })
    expect(t.onStop).toHaveBeenCalledWith('home-words')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(t.onStop).toHaveBeenLastCalledWith('ask-roam')
  })

  it('a press stop already on its screen just says Next', () => {
    const t = tour('home-go', { place: 'home' })
    expect(t.onStop).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy()
  })

  it('opens its screen, and offers to come back after wandering off', () => {
    const t = tour('home-words')
    expect(t.onGo).toHaveBeenCalledWith({ place: 'home' })
    t.again({ place: 'home' })
    t.again({ place: 'logbook' })
    expect(screen.getByText('We were looking at Home.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Take me back' }))
    expect(t.onGo).toHaveBeenLastCalledWith({ place: 'home' })
  })

  it('Esc ends it and never reaches the window', () => {
    const later = vi.fn()
    const t = tour('home-go')
    window.addEventListener('keydown', later)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    window.removeEventListener('keydown', later)
    expect(t.onStop).toHaveBeenCalledWith(null)
    expect(later).not.toHaveBeenCalled()
  })
})
