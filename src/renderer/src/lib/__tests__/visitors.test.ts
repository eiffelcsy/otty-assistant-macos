// D-84: the cove's visitors are chosen by the time of day, wait 25 to 70 s, and never repeat in a row.
import { describe, expect, it } from "vitest";
import { ALLOWED, leafShift, nextVisit, type Visit } from "../visitors";
import type { CoveTime } from "../cove";

const TIMES: CoveTime[] = ["dawn", "day", "golden", "night"];

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chain(time: CoveTime, rand: () => number, n = 200) {
  const out: { visit: Visit; delay: number }[] = [];
  let last: Visit | null = null;
  for (let turn = 0; turn < n; turn++) {
    const next = nextVisit(time, last, turn % 2 === 1, rand);
    out.push(next);
    if (next.visit !== "light") last = next.visit;
  }
  return out;
}

describe("the cove visitors (D-84, D-103)", () => {
  it("only picks what the time of day allows, and the light every other turn", () => {
    expect(ALLOWED.dawn).not.toContain("fireflies");
    expect(ALLOWED.night).not.toContain("birds");
    expect(ALLOWED.night).not.toContain("dragonfly");
    for (const time of TIMES)
      chain(time, seeded(7)).forEach(({ visit }, i) => {
        if (i % 2) expect(visit).toBe("light");
        else expect(ALLOWED[time]).toContain(visit);
      });
  });

  it("brings the light back every 40 to 70 s", () => {
    for (const rand of [() => 0, () => 0.999999, seeded(3)]) {
      const delays = chain("day", rand).map((x) => x.delay);
      for (let i = 0; i + 1 < delays.length; i += 2) {
        expect(delays[i] + delays[i + 1]).toBeGreaterThanOrEqual(40_000);
        expect(delays[i] + delays[i + 1]).toBeLessThanOrEqual(70_000);
      }
    }
  });

  it("never shows the same visitor twice running", () => {
    for (const time of TIMES) {
      const visits = chain(time, seeded(42)).map((x) => x.visit).filter((v) => v !== "light");
      for (let i = 1; i < visits.length; i++) expect(visits[i]).not.toBe(visits[i - 1]);
    }
  });
});

describe("the leaf (D-84, decision 3)", () => {
  it("moves 3 px per gust to 12 px after four, then wraps back to its start", () => {
    expect([0, 1, 2, 3, 4].map(leafShift)).toEqual([0, 3, 6, 9, 12]);
    expect(leafShift(5)).toBe(0);
    expect(leafShift(9)).toBe(12);
  });
});
