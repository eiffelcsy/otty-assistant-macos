import { crc32, deflateSync } from 'node:zlib'

// Just enough of PNG to hand a scanned page to the text reader.

export interface Raster {
  width: number
  height: number
  /** pdfjs's image kinds: 1 is 1-bit grey (packed rows), 2 is RGB, 3 is RGBA. */
  kind: number
  data: Uint8Array
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

export function encodePng({ width, height, kind, data }: Raster): Buffer {
  const rowBytes = kind === 1 ? Math.ceil(width / 8) : width * (kind === 2 ? 3 : 4)
  if (data.length < rowBytes * height) throw new Error('picture cut short')
  const rows = Buffer.alloc((rowBytes + 1) * height) // each row starts with filter 0: none
  for (let y = 0; y < height; y++) rows.set(data.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1)
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = kind === 1 ? 1 : 8
  header[9] = kind === 1 ? 0 : kind === 2 ? 2 : 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
