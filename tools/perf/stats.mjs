// The arithmetic of otty-cpu.mjs: Otty's processes out of `ps`, and the NFR-3 limits.

/** `M:SS.ss` or `H:MM:SS` in seconds. */
export const seconds = (cputime) => cputime.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)

/** `ps -axo pid=,ppid=,cputime=` → the root and everything it started, by pid. */
export function parsePs(text, root) {
  const rows = text
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .map(([pid, ppid, time]) => ({ pid: Number(pid), ppid: Number(ppid), time: seconds(time) }))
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

/** `top -l 1 -stats pid,mem` → MB by pid: the footprint Activity Monitor shows. `ps`'s resident size counts Electron's
 *  shared code once per process, so an empty Electron app already reads 600 MB. */
export const parseTop = (text) =>
  new Map([...text.matchAll(/^\s*(\d+)\*?\s+([\d.]+)([BKMG])/gm)].map(([, pid, n, unit]) => [Number(pid), Number(n) * { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 }[unit]]))

/** CPU between two samples as a share of one core, and the memory footprint at the end. */
export function total(before, after, ms, footprints) {
  let cpu = 0
  let mb = 0
  for (const [pid, r] of after) {
    cpu += r.time - (before.get(pid)?.time ?? 0)
    mb += footprints.get(pid) ?? 0
  }
  return { cpu: Math.round((cpu / (ms / 1000)) * 1000) / 10, memoryMb: Math.round(mb) }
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
