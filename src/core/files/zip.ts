import { inflateRawSync } from 'zlib'

// Just enough of the zip format to add up how big an archive says it will be once unpacked,
// so a "zip bomb" .docx is refused before anything inflates it.

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50

/** The total uncompressed size the archive's central directory declares. Throws if it isn't a zip. */
export function unzippedSize(buf: Buffer): number {
  // The end-of-central-directory record sits in the last 22 bytes, plus up to 64 KB of comment.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('not a zip')
  const entries = buf.readUInt16LE(eocd + 10)
  let at = buf.readUInt32LE(eocd + 16)
  let total = 0
  for (let n = 0; n < entries; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== CENTRAL) throw new Error('bad central directory')
    const size = buf.readUInt32LE(at + 24)
    // 0xFFFFFFFF means a ZIP64 size we don't parse; treat it as too big.
    total += size === 0xffffffff ? Number.MAX_SAFE_INTEGER / 2 : size
    at += 46 + buf.readUInt16LE(at + 28) + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
  }
  return total
}

export interface ZipEntry {
  /** Unpacks it, never past the size the archive declared for it. */
  read(): Buffer
}

const LOCAL = 0x04034b50

/** The archive's files by name. Nothing is unpacked until asked for. Throws if it isn't a zip it can read. */
export function unzip(buf: Buffer, maxTotal = 200 * 1024 * 1024): Map<string, ZipEntry> {
  if (unzippedSize(buf) > maxTotal) throw new Error('too big unpacked')
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const out = new Map<string, ZipEntry>()
  let at = buf.readUInt32LE(eocd + 16)
  for (let n = buf.readUInt16LE(eocd + 10); n > 0; n--) {
    const flags = buf.readUInt16LE(at + 8)
    const method = buf.readUInt16LE(at + 10)
    const packed = buf.readUInt32LE(at + 20)
    const size = buf.readUInt32LE(at + 24)
    const local = buf.readUInt32LE(at + 42)
    const name = buf.toString('utf8', at + 46, at + 46 + buf.readUInt16LE(at + 28))
    out.set(name, {
      read() {
        if (flags & 1 || (method !== 0 && method !== 8) || buf.readUInt32LE(local) !== LOCAL) throw new Error('can’t unpack')
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
        const data = buf.subarray(start, start + packed)
        if (data.length !== packed) throw new Error('truncated')
        // maxOutputLength stops a file that unpacks to more than it said.
        return method === 0 ? data : inflateRawSync(data, { maxOutputLength: size || 1 })
      }
    })
    at += 46 + buf.readUInt16LE(at + 28) + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
  }
  return out
}
