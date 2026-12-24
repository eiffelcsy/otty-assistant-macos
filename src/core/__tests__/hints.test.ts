import { describe, expect, it } from 'vitest'
import { turnHints } from '../hints'

describe('turnHints', () => {
  it('asks for calculate when there are numbers to work out', () => {
    expect(turnHints({ typed: 'A 1,200 loan at 5% simple interest for 3 years: how much interest do I pay?' })).toEqual([
      '[This needs numbers worked out: use calculate for them, even easy ones.]'
    ])
    expect(turnHints({ typed: 'My fever is 38 degrees Celsius. What is that in Fahrenheit?' })).toHaveLength(1)
    expect(turnHints({ typed: 'Solve 3x + 7 = 25' })).toHaveLength(1)
  })

  it('asks for a step card for a how-to in a known app', () => {
    expect(turnHints({ typed: 'How do I freeze the top row?', app: 'Excel' })).toEqual([
      '[If the answer is steps I’ll do in Excel, use show_steps, not a numbered list.]'.replace('’', "'")
    ])
    expect(turnHints({ typed: '點樣凍結第一行？', app: 'Excel' })).toHaveLength(1)
  })

  it('asks for a step card on the Mac when there’s no app', () => {
    expect(turnHints({ typed: 'How do I take a screenshot of part of my screen?' })).toEqual([
      "[If the answer is steps I'll do on my Mac, use show_steps, not a numbered list.]"
    ])
  })

  it('nudges towards remember only when learning is on and I said something lasting', () => {
    const hint = '[I said something about myself: if it will still matter in a month, remember it.]'
    expect(turnHints({ typed: 'I’ve been learning Spanish for three months. Which flashcard app is good?', learn: true })).toEqual([hint])
    expect(turnHints({ typed: 'My daughter starts school next week, any tips?', learn: true })).toEqual([hint])
    expect(turnHints({ typed: 'I’ve been learning Spanish for three months.', learn: false })).toEqual([])
    expect(turnHints({ typed: 'I’m stuck on this step', learn: true })).toEqual([])
    expect(turnHints({ typed: 'I’m a bit confused by this error', learn: true })).toEqual([])
  })

  it('asks for a drawing block when I ask for a picture', () => {
    const hint = '[I asked for a picture: answer with a ```mermaid, ```svg or ```slides block, after one sentence on what it shows.]'
    for (const typed of ['Make a pie chart of my spending', 'Draw how a bill becomes a law', 'Turn this PDF into 6 slides', 'Can you create a mind map of these ideas?', '幫我畫一個流程圖'])
      expect(turnHints({ typed }), typed).toContain(hint)
    for (const typed of ['What does this chart show?', 'How do I draw a straight line in Pages?', 'What is a pie chart?']) expect(turnHints({ typed }), typed).not.toContain(hint)
  })

  it('asks for a tiny first step when I can’t get started (D-92)', () => {
    const has = (typed: string) => turnHints({ typed }).some((h) => h.includes('first_step_minutes'))
    for (const typed of ['I can’t start the essay', "I don't know where to begin with my thesis", 'I keep putting off my tax return', 'Where do I even start?', '我唔知點開始寫']) expect(has(typed), typed).toBe(true)
    for (const typed of ['How do I start Safari in private mode?', 'When does the semester start?', 'The car won’t start']) expect(has(typed), typed).toBe(false)
  })

  it('says nothing otherwise', () => {
    expect(turnHints({ typed: 'What is the capital of Australia?', app: 'Safari' })).toEqual([])
    expect(turnHints({ typed: 'How many moons does Mars have?' })).toEqual([])
    expect(turnHints({ typed: 'Is 2024 a good year for otters?' })).toEqual([])
  })

  it('a how-to in an app whose version is known asks for that version’s own help, only with the web on', () => {
    const at = { typed: 'How do I trim a clip?', app: 'DaVinci Resolve', version: '20.1' }
    expect(turnHints({ ...at, web: true }).join()).toContain('I have DaVinci Resolve 20.1.')
    expect(turnHints({ ...at, web: false })).toHaveLength(1)
    expect(turnHints({ ...at, version: undefined, web: true })).toHaveLength(1)
  })
})
