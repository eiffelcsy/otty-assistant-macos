import { describe, expect, it } from 'vitest'
import { MessageChannel, type MessagePort } from 'node:worker_threads'
import { BrainGone, connect, remote, type Port } from '../brain/rpc'
import { FileError } from '../files/errors'

const over = (p: MessagePort): Port => ({ post: (m) => p.postMessage(m), onMessage: (cb) => void p.on('message', cb) })

function pair(handlers: object) {
  const { port1, port2 } = new MessageChannel()
  port1.unref()
  port2.unref()
  return { near: connect(over(port1), {}), far: connect(over(port2), handlers) }
}

describe('rpc', () => {
  it('calls nested names, keeps order, and rebuilds the errors that are checked', async () => {
    const said: string[] = []
    const api = {
      a: { b: (x: number) => x + 1 },
      say: (s: string) => void said.push(s),
      bad: () => {
        throw new FileError('nope')
      }
    }
    const { near } = pair(api)
    const far = remote<typeof api>(() => near, new Set(['say']))
    far.say('first')
    expect(await near.call('a.b', [1])).toBe(2)
    expect(said).toEqual(['first'])
    await expect(near.call('bad', [])).rejects.toBeInstanceOf(FileError)
    await expect(near.call('constructor', [])).rejects.toThrow('Nothing answers')
    await expect(near.call('a.toString', [])).rejects.toThrow('Nothing answers')
  })

  it('turns an abort into a cancel', async () => {
    const { near } = pair({ wait: (signal: AbortSignal) => new Promise((r) => signal.addEventListener('abort', () => r('stopped'))) })
    const stop = new AbortController()
    const reply = near.call('wait', [stop.signal])
    stop.abort()
    expect(await reply).toBe('stopped')
  })

  it('fails what is waiting when the port closes', async () => {
    const { near } = pair({ never: () => new Promise(() => {}) })
    const reply = near.call('never', [])
    near.closed()
    await expect(reply).rejects.toBeInstanceOf(BrainGone)
    await expect(near.call('never', [])).rejects.toBeInstanceOf(BrainGone)
  })
})
