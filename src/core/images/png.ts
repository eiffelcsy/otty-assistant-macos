import { crc32 } from 'zlib'

// A made picture says where it came from, in the file itself (D-120): PNG `tEXt` chunks, which travel with it.

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')

export const isPng = (b: Buffer): boolean => b.subarray(0, 8).equals(SIGNATURE)

function chunk(keyword: string, value: string): Buffer {
  // tEXt is Latin-1; anything else becomes "?" rather than a broken file.
  const body = Buffer.concat([Buffer.from('tEXt'), Buffer.from(`${keyword}\0${value.replace(/[^\x20-\x7e\xa0-\xff]/g, '?')}`, 'latin1')])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(body.length - 4, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

/** `png` with these words added after its header, unless it already carries them. Anything else comes back as it was. */
export function withPngText(png: Buffer, words: Record<string, string>): Buffer {
  if (!isPng(png) || png.length < 33) return png
  const extra = Object.entries(words)
    .map(([k, v]) => chunk(k, v))
    .filter((c) => !png.includes(c))
  // IHDR is always first: 8 bytes of signature and 25 of the chunk.
  return Buffer.concat([png.subarray(0, 33), ...extra, png.subarray(33)])
}
