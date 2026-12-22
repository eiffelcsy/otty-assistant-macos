/** The text sizes offered. Every screen is laid out to hold the largest in the smallest window. */
export const TEXT_SIZES = [1, 1.15, 1.3] as const

/** The next size up or down, staying at the ends. */
export const nextTextSize = (now: number, step: 1 | -1): number => {
  const i = TEXT_SIZES.findIndex((s) => s === now)
  return TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, i + step))]
}
