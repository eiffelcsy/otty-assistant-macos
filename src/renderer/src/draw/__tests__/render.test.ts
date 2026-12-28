// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { chartSize, mermaidConfig, theme, tidyChart, type DrawTheme } from '../render'

const t: DrawTheme = {
  bg: 'bg', surface: 'surface', text: 'text', heading: 'heading', muted: 'muted', brand: 'brand', accent: 'accent', hairline: 'hairline', font: 'font',
  series: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'],
  ink: 'ink'
}

describe('Mermaid with Otty’s palette (D-70)', () => {
  const config = mermaidConfig(t)
  it('colours pies and bars from the chart tokens, in order', () => {
    expect([1, 2, 3, 4, 5, 6].map((i) => config.themeVariables[`pie${i}` as 'pie1'])).toEqual(t.series)
    expect(config.themeVariables.xyChart.plotColorPalette).toBe('c1,c2,c3,c4,c5,c6')
  })
  it('keeps labels in text colours and slices apart on the surface', () => {
    expect(config.themeVariables.pieLegendTextColor).toBe('muted')
    expect(config.themeVariables.pieStrokeColor).toBe('surface')
    expect(config.themeVariables.xyChart.xAxisLabelColor).toBe('muted')
  })
  it('stays strict, with no HTML labels', () => {
    expect(config.securityLevel).toBe('strict')
    expect(config.htmlLabels).toBe(false)
  })
})

describe('Otty’s charts', () => {
  it('reads the series meadow first', () => {
    for (let i = 1; i <= 6; i++) document.documentElement.style.setProperty(`--chart-${i}`, `c${i}`)
    expect(theme().series).toEqual(['c6', 'c1', 'c2', 'c3', 'c4', 'c5'])
  })

  it('sizes a chart by its labels, within bounds', () => {
    expect(chartSize('xychart-beta\n  x-axis ["A", "B"]')).toEqual({ width: 380, height: 240 })
    // 90 + 6 × (8 × 6.5 + 12); a comma inside quotes is part of the label.
    expect(chartSize(`xychart-beta\n  x-axis [${Array(6).fill('"Ab, cdef"').join(', ')}]`)).toEqual({ width: 474, height: 294 })
    expect(chartSize(`xychart-beta\n  x-axis [${Array(30).fill('September').join(', ')}]`)).toEqual({ width: 760, height: 471 })
  })

  it('tidies Mermaid’s chart: separators, room at the edges and gridlines behind the bars', () => {
    const text = (y: number, s: string) => `<text x="0" y="0" transform="translate(40, ${y}) rotate(0)">${s}</text>`
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250" width="100%" style="max-width: 400px;"><g class="main"><rect width="400" height="250" class="background" fill="s"/><g class="plot"><g class="bar-plot-0"><rect x="50" y="60" width="20" height="140"/></g></g><g class="bottom-axis"><g class="axis-line"><path d="M 45,200 L 400,200"/></g><g class="label">${text(215, '2024')}</g></g><g class="left-axis"><g class="label">${text(200, '0')}${text(100, '16000')}${text(40, '1000 MB')}</g></g></g></svg>`
    const out = new DOMParser().parseFromString(tidyChart(svg, 'hair'), 'image/svg+xml').documentElement
    expect(out.getAttribute('viewBox')).toBe('-12 -12 424 274')
    expect(out.getAttribute('width')).toBe('100%')
    expect(out.getAttribute('style')).toBe('max-width: 424px;')
    expect(out.querySelector('.background')!.getAttribute('x')).toBe('-12')
    expect(out.querySelector('.background')!.getAttribute('width')).toBe('424')
    expect([...out.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['2024', '0', '16,000', '1000 MB'])
    expect(out.querySelector('.bar-plot-0 rect')!.getAttribute('rx')).toBe('4')
    const lines = [...out.querySelectorAll('line')]
    expect(lines.map((l) => [l.getAttribute('x1'), l.getAttribute('x2'), l.getAttribute('y1'), l.getAttribute('stroke')])).toEqual([
      ['45', '400', '200', 'hair'],
      ['45', '400', '100', 'hair'],
      ['45', '400', '40', 'hair']
    ])
    expect(out.querySelector('.background')!.nextElementSibling).toBe(lines[0])
  })
})
