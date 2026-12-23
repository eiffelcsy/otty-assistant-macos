import Database from 'libsql'

// The one place SQLite comes from (D-101): libsql, so `otty.db` can be encrypted. It has better-sqlite3's synchronous
// calls, but it isn't `node:sqlite`, and this smooths the differences the stores would feel: a boolean aborts the whole
// process, one `null` or blob argument is taken for named parameters, `get` adds `_metadata`, and blobs come back in
// two shapes.

/** libsql's types don't list the two encryption options. */
type Options = NonNullable<ConstructorParameters<typeof Database>[1]> & { encryptionCipher?: string; encryptionKey?: string }

export interface Stmt {
  run(...args: unknown[]): { changes: number; lastInsertRowid: number }
  get(...args: unknown[]): unknown
  all(...args: unknown[]): unknown[]
}

export interface Db {
  exec(sql: string): void
  prepare(sql: string): Stmt
  close(): void
}

/** Always passed as one array, so libsql never reads a lone value as named parameters. */
function bind(args: unknown[]): unknown[] {
  if (args.some((a) => typeof a === 'boolean')) throw new TypeError('SQLite can’t bind a boolean')
  return args
}

function row(r: unknown): unknown {
  if (!r || typeof r !== 'object') return undefined
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(r)) {
    if (k === '_metadata') continue
    out[k] = v instanceof ArrayBuffer ? new Uint8Array(v) : Buffer.isBuffer(v) ? new Uint8Array(v) : v
  }
  return out
}

/** Opens `file`, encrypted with `key` (64 hex characters), or plain with `null`. A wrong key shows at the first read. */
export function openFile(file: string, key: string | null): Db {
  const options: Options = key ? { encryptionCipher: 'aes256cbc', encryptionKey: key } : {}
  const db = new Database(file, options)
  return {
    exec: (sql) => void db.exec(sql),
    prepare(sql) {
      const s = db.prepare(sql)
      return {
        run: (...args) => s.run(bind(args)) as { changes: number; lastInsertRowid: number },
        get: (...args) => row(s.get(bind(args))),
        all: (...args) => (s.all(bind(args)) as unknown[]).map(row)
      }
    },
    close: () => void db.close()
  }
}
