import { utilityProcess } from 'electron'
import { join } from 'path'
import { processHost, setSandboxHost } from '../core/sandbox/host'
import type { FromWorker } from '../core/sandbox/protocol'

// D-119: the sandbox runs in a utility process (sandboxWorker.js), so runaway code is killed without touching Otty.
export function plugSandbox(): void {
  setSandboxHost(
    processHost(() => {
      const w = utilityProcess.fork(join(__dirname, 'sandboxWorker.js'), [], { serviceName: 'Otty sandbox', env: {} })
      return {
        post: (m) => w.postMessage(m),
        onMessage: (cb) => void w.on('message', (m: FromWorker) => cb(m)),
        onExit: (cb) => void w.once('exit', () => cb()),
        kill: () => void w.kill()
      }
    })
  )
}
