import { createSealed, runSealed } from './engine'
import { plainJson } from './json'
import type { FromWorker, ToWorker } from './protocol'
import type { HostFns, Sealed } from './types'

// The sandbox's own process. It holds no keys and no user files: code and data arrive in a message, and a result
// leaves in one. The parent kills it if it runs past its time.

const electron = process.parentPort
const post = (m: FromWorker): void => {
  if (electron) electron.postMessage(m)
  else process.send!(m)
}

const replies = new Map<number, { resolve: (v: string) => void; reject: (e: Error) => void }>()
let nextCall = 1
let instance: Sealed | undefined

/** Stand-ins for the parent's host functions. */
const proxies = (names: string[]): HostFns =>
  Object.fromEntries(
    names.map((name) => [
      name,
      async (args) => {
        const call = nextCall++
        const json = await new Promise<string>((resolve, reject) => {
          replies.set(call, { resolve, reject })
          post({ t: 'host', call, name, args: JSON.stringify(args) })
        })
        return plainJson(json)
      }
    ])
  )

async function handle(m: ToWorker): Promise<void> {
  if (m.t === 'reply') {
    const waiting = replies.get(m.call)
    replies.delete(m.call)
    if (m.ok) waiting?.resolve(m.json)
    else waiting?.reject(new Error(m.message))
    return
  }
  post({ t: 'started', id: m.id })
  try {
    if (m.t === 'run') {
      post({ t: 'done', id: m.id, result: await runSealed({ ...m, host: m.names && proxies(m.names) }) })
    } else if (m.t === 'create') {
      instance = await createSealed({ ...m, host: proxies(m.names) })
      post({ t: 'done', id: m.id, result: { ok: true, value: null, printed: '' } })
    } else {
      post({ t: 'done', id: m.id, result: await instance!.call(m.name, plainJson(m.args)) })
    }
  } catch (err) {
    console.error('The sandbox failed', (err as Error).name)
    post({ t: 'done', id: m.id, result: { ok: false, why: 'error', message: 'The code couldn’t be run.' } })
  }
}

if (electron) electron.on('message', ({ data }: { data: ToWorker }) => void handle(data))
else process.on('message', (m: ToWorker) => void handle(m))
