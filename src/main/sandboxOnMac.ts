import { utilityProcess, type UtilityProcess } from 'electron'
import { join } from 'path'
import type { Shell } from '../core/brain/shell'
import type { FromWorker } from '../core/sandbox/protocol'

// D-119: the sandbox runs in a utility process (sandboxWorker.js), so runaway code is killed without touching Otty.
export function macSandbox(message: (id: number, m: FromWorker) => void, exit: (id: number) => void): Shell['sandbox'] & { killAll(): void } {
  const running = new Map<number, UtilityProcess>()
  return {
    open(id) {
      const w = utilityProcess.fork(join(__dirname, 'sandboxWorker.js'), [], { serviceName: 'Otty sandbox', env: {} })
      running.set(id, w)
      w.on('message', (m: FromWorker) => message(id, m))
      w.once('exit', () => {
        running.delete(id)
        exit(id)
      })
    },
    post: (id, m) => running.get(id)?.postMessage(m),
    kill: (id) => void running.get(id)?.kill(),
    killAll: () => running.forEach((w) => void w.kill())
  }
}
