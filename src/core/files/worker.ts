import type { FileKind } from '../../shared/types'
import { extract, FileError } from './extract'
import { setUiLanguage, type UiLanguage } from '../../shared/i18n'

// The file-reader utility process: reads one document per request and posts back its text.
// It makes no network requests and touches only the file it's asked to read.

export interface ReadRequest {
  reqId: number
  path: string
  /** The file's own name, for its code language. */
  name: string
  kind: Exclude<FileKind, 'image'>
  /** The app's language, for the friendly lines. */
  ui: UiLanguage
}

export type ReadReply =
  | { reqId: number; ok: true; result: Awaited<ReturnType<typeof extract>> }
  | { reqId: number; ok: false; message?: string }

process.parentPort.on('message', async ({ data }: { data: ReadRequest }) => {
  let reply: ReadReply
  setUiLanguage(data.ui)
  try {
    reply = { reqId: data.reqId, ok: true, result: await extract(data.path, data.kind, data.name) }
  } catch (err) {
    if (!(err instanceof FileError)) console.error('File reader failed', err)
    reply = { reqId: data.reqId, ok: false, message: err instanceof FileError ? err.message : undefined }
  }
  process.parentPort.postMessage(reply)
})
