// D-87, Spec 14 Part 5: a look-up's report as a doc. Markdown in a ```doc fence, its first `#` heading the title.
// Pure, so main (Pebbles) and the window (the card, the viewer) read it the same way.

export interface DocFacts {
  title: string
  /** "4 min read". */
  minutes: number
  /** The hosts its links point at, in order, once each. Shown as plain words, never as links. */
  sources: string[]
}

/** Words a minute, for "4 min read". */
const PACE = 220

export function docFacts(code: string): DocFacts {
  const heading = code.match(/^#\s+(.+)$/m)?.[1]
  const title = (heading ?? '').replace(/[*_`[\]]/g, '').trim().slice(0, 80) || 'Report'
  const words = code.replace(/\]\([^)]*\)/g, ']').split(/\s+/).filter(Boolean).length
  const sources: string[] = []
  for (const m of code.matchAll(/\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g)) {
    try {
      const host = new URL(m[1] ?? m[2]).hostname.replace(/^www\./, '')
      if (host && !sources.includes(host)) sources.push(host)
    } catch {
      // Not an address: not a source.
    }
  }
  return { title, minutes: Math.max(1, Math.round(words / PACE)), sources }
}

/** The doc without its first heading, for a preview that already shows the title above it. */
export const docBody = (code: string): string => code.replace(/^#\s+.*\n?/m, '').trimStart()

/** "Doc · 6 sources · 4 min read". */
export function docMeta(facts: DocFacts): string {
  const sources = facts.sources.length ? ` · ${facts.sources.length} ${facts.sources.length === 1 ? 'source' : 'sources'}` : ''
  return `Doc${sources} · ${facts.minutes} min read`
}
