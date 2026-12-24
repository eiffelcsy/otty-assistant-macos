import type { Json } from './types'

// What crosses into and out of the sandbox is JSON text, rebuilt here: no prototype keys, and not too deep.

const MAX_DEPTH = 32
const DROPPED = new Set(['__proto__', 'constructor', 'prototype'])

function clean(value: unknown, depth: number): Json {
  if (value === null || typeof value !== 'object') return value as Json
  if (depth >= MAX_DEPTH) throw new Error('The value is nested too deeply.')
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1))
  return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (DROPPED.has(k) ? [] : [[k, clean(v, depth + 1)]])))
}

export const plainJson = (text: string): Json => clean(JSON.parse(text), 0)

/** A host's own value, on its way in. Throws on a cycle or anything JSON can't hold. */
export const toJson = (value: unknown): string => JSON.stringify(value ?? null)
