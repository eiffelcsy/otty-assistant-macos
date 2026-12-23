import type { CoveTime } from "./cove";

/** What crosses the cove (D-84, D-103): each is one finite CSS animation. `light` is a band of light on the water. */
export type Visit = "dragonfly" | "birds" | "fireflies" | "fish" | "wind" | "leaf" | "light";

/** What each painting allows: birds at dawn and golden hour, a dragonfly by day, a leaf later on, fireflies late. */
export const ALLOWED: Record<CoveTime, Visit[]> = {
  dawn: ["birds", "fish", "wind"],
  day: ["dragonfly", "leaf", "wind"],
  golden: ["birds", "fireflies", "leaf", "wind"],
  night: ["fireflies", "fish", "wind"],
};

/**
 * The next thing and how long to wait for it. The light takes every other turn, so there's never two things at once,
 * and it comes back every 40 to 70 s. A visitor is never the same as the one before.
 */
export function nextVisit(
  time: CoveTime,
  last: Visit | null,
  light: boolean,
  rand: () => number,
): { visit: Visit; delay: number } {
  const delay = () => 20_000 + rand() * 15_000;
  if (light) return { visit: "light", delay: delay() };
  const pool = ALLOWED[time].filter((v) => v !== last);
  return { visit: pool[Math.floor(rand() * pool.length)], delay: delay() };
}

/** The reeds' gusts move the leaf 3 px right each time, to 12 px after four, then back to its start. */
export const leafShift = (gusts: number): number => (gusts % 5) * 3;
