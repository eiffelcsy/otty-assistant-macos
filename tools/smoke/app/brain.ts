/**
 * The smoke entry for Otty's brain (D-90): the same guards and fakes as main's, inside the brain's own process, then
 * the release build's `out/main/brain.js` unchanged. It runs nothing: the brain asks the Mac, which is faked in main.
 * What main tells it, and what it tells main, rides on the app's own port as `{ __smoke }`, which the app never sees.
 */
import { join } from 'path'
import { blocked, guardProcesses, guardSockets, onRefused } from './hermetic'
import { installNet, netState } from './net'
import { clock, installDate } from './clock'
import { tryEscapes } from './probe'
import type { ToBrain, ToMain } from './brainChild'

const world = process.env['OTTY_SMOKE_WORLD']
if (!world) {
  console.error('The smoke brain needs OTTY_SMOKE_WORLD.')
  process.exit(1)
}

const port = process.parentPort
const tell = (__smoke: ToMain) => port.postMessage({ __smoke })
onRefused((what) => tell({ blocked: what }))
guardSockets(Number(new URL(world).port))
guardProcesses(
  () => null,
  () => false
)
installNet(world)
installDate(Number(process.env['OTTY_SMOKE_CLOCK'] ?? 0))
netState.offline = process.env['OTTY_SMOKE_OFFLINE'] === '1'
process.on('uncaughtExceptionMonitor', (err) => tell({ error: `uncaught in the brain: ${err.stack ?? String(err)}` }))
process.on('unhandledRejection', (err) => tell({ error: `unhandled rejection in the brain: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}` }))

async function told(m: ToBrain): Promise<void> {
  if (m.clock !== undefined) clock.offset = m.clock
  if (m.offline !== undefined) netState.offline = m.offline
  if (m.probe) {
    await tryEscapes()
    blocked.length = 0 // main has them all
    tell({ probed: true })
  }
}

const on = port.on.bind(port) as (event: string, listener: (e: { data?: { __smoke?: ToBrain } }) => void) => unknown
port.on = ((event: string, listener: (e: unknown) => void) =>
  on(event, (e) => {
    if (!e.data?.__smoke) listener(e)
  })) as typeof port.on
on('message', (e) => {
  if (e.data?.__smoke) void told(e.data.__smoke)
})

require(join(__dirname, '../out/main/brain.js'))
