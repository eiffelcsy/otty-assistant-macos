// ROADMAP 1.4: what a run used, and what it would cost. Prices are USD per million tokens, from a dated table
// (`prices.json`), and only the eval shows money.
import type { Usage } from '../../src/core/providers/types'
import table from './prices.json'

export interface Tokens {
  requests: number
  /** Input the service charged in full. */
  uncached: number
  /** Input served from its cache. */
  cached: number
  /** Input written to its cache. */
  written: number
  output: number
}

export interface Price {
  uncached: number
  cached: number
  written: number
  output: number
}

export const priceOf = (model: string): Price | null => (table.models as Record<string, Price>)[model] ?? null

export const noTokens = (): Tokens => ({ requests: 0, uncached: 0, cached: 0, written: 0, output: 0 })

export function addUsage(to: Tokens, u: Usage): void {
  const cached = u.cached ?? 0
  const written = u.written ?? 0
  to.uncached += u.input - cached - written
  to.cached += cached
  to.written += written
  to.output += u.output
}

export function sum(all: Tokens[]): Tokens {
  const total = noTokens()
  for (const t of all) for (const k of Object.keys(total) as (keyof Tokens)[]) total[k] += t[k]
  return total
}

/** The share of all input the cache served, or null with no input. */
export function cacheRate(t: Tokens): number | null {
  const input = t.uncached + t.cached + t.written
  return input ? t.cached / input : null
}

export function usd(t: Tokens, price: Price | null): number | null {
  if (!price) return null
  return (t.uncached * price.uncached + t.cached * price.cached + t.written * price.written + t.output * price.output) / 1e6
}
