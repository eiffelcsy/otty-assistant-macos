// ROADMAP 1.8: reports with something planted in them (3 wrong numbers, 3 false citations) and clean ones the check
// must say nothing about. Run by the unit test with a scripted judge, and by the eval with a real one.

import type { Page } from '../../src/core/check/citations'

export interface CheckCase {
  id: string
  plant: 'number' | 'citation' | null
  report: string
  pages: Page[]
}

const rail: Page = {
  url: 'https://rail.example/times',
  title: 'Morning trains to Sendai',
  text: 'The Hayabusa 5 leaves Tokyo at 8:36 and reaches Sendai at 10:07. A reserved seat costs ¥11,410.\n\nThe Yamabiko 127 leaves at 9:12 and costs ¥10,210.'
}
const phones: Page = {
  url: 'https://phones.example/review',
  title: 'Headphone review',
  text: 'The Sony WH-1000XM6 costs $299 and ran for 34 hours in our test. Bose QuietComfort Ultra costs $279 and ran for 24 hours.'
}
const doc = (text: string) => `Here is what I found.\n\n\`\`\`doc\n# Report\n\n${text}\n\`\`\``
const at = (page: Page) => `([source](${page.url}))`

export const CHECK_CASES: CheckCase[] = [
  { id: 'wrong-sum', plant: 'number', pages: [rail], report: doc(`Both ways cost ¥11,410 + ¥10,210 = ¥22,620 ${at(rail)}.`) },
  { id: 'wrong-percent', plant: 'number', pages: [], report: doc('The price went up 20% from 50 to 56.') },
  { id: 'wrong-total', plant: 'number', pages: [], report: doc('| Item | Cost |\n|---|---|\n| Flights | $420 |\n| Hotel | $300 |\n| Total | $760 |') },
  { id: 'wrong-figure-cited', plant: 'citation', pages: [rail], report: doc(`The Hayabusa 5 reaches Sendai at 9:41 ${at(rail)}.`) },
  { id: 'wrong-name-cited', plant: 'citation', pages: [phones], report: doc(`The Apple AirPods Max ran for 34 hours ${at(phones)}.`) },
  { id: 'page-never-read', plant: 'citation', pages: [rail], report: doc('A day pass costs ¥1,600 ([source](https://made-up.example/pass)).') },
  { id: 'clean-rail', plant: null, pages: [rail], report: doc(`The Hayabusa 5 leaves Tokyo at 8:36 and costs ¥11,410 ${at(rail)}. The difference is ¥11,410 − ¥10,210 = ¥1,200.`) },
  { id: 'clean-phones', plant: null, pages: [phones], report: doc(`Sony’s WH-1000XM6 ran for 34 hours and costs $299 ${at(phones)}.\n\n| Model | Price |\n|---|---|\n| Sony | $299 |\n| Bose | $279 |\n| Total | $578 |`) },
  { id: 'clean-percent', plant: null, pages: [], report: doc('The fare rose about 12% from 50 to 56. 3 nights × ¥8,000 = ¥24,000. 2 hours + 30 minutes = 2.5 hours.') },
  { id: 'clean-zh', plant: null, pages: [rail], report: doc(`Hayabusa 5 於 8:36 開出，10:07 到達仙台，票價 ¥11,410 ${at(rail)}。`) }
]
