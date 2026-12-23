// The arithmetic of otty-cpu.mjs: Otty's processes out of `ps`, and the NFR-3 limits.

/** `M:SS.ss` or `H:MM:SS` in seconds. */
export const seconds = (cputime) => cputime.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)

/** `ps -axo pid=,ppid=,rss=,cputime=` → the root and everything it started, by pid. */
export function parsePs(text, root) {
  const rows = text
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .map(([pid, ppid, rss, time]) => ({ pid: Number(pid), ppid: Number(ppid), rss: Number(rss), time: seconds(time) }))
  const ours = new Set([root])
  for (let grew = true; grew; ) {
    grew = false
    for (const r of rows)
      if (ours.has(r.ppid) && !ours.has(r.pid)) {
        ours.add(r.pid)
        grew = true
      }
  }
  return new Map(rows.filter((r) => ours.has(r.pid)).map((r) => [r.pid, r]))
}

/** CPU between two samples as a share of one core, and resident memory at the end. */
export function total(before, after, ms) {
  let cpu = 0
  let rss = 0
  for (const [pid, r] of after) {
    cpu += r.time - (before.get(pid)?.time ?? 0)
    rss += r.rss
  }
  return { cpu: Math.round((cpu / (ms / 1000)) * 1000) / 10, memoryMb: Math.round(rss / 1024) }
}

export const LIMITS = { shown: 25, unseen: 0.5, memoryMb: 900 }

export function judge(results, limits = LIMITS) {
  return results.flatMap((r) => {
    const cpu = r.shown ? limits.shown : limits.unseen
    return [
      ...(r.cpu > cpu ? [`${r.state}: ${r.cpu}% of a core, over ${cpu}%`] : []),
      ...(r.memoryMb > limits.memoryMb ? [`${r.state}: ${r.memoryMb} MB, over ${limits.memoryMb} MB`] : [])
    ]
  })
}
