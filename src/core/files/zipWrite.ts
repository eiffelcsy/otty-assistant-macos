import { crc32, deflateRawSync } from 'node:zlib'

/** 1 January 1980, the zip format's first day: the same input always gives the same bytes. */
const DATE = 0x0021
const UTF8 = 0x0800

export function zip(entries: { name: string; data: Uint8Array | string }[]): Uint8Array {
  const files: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    const data = typeof e.data === 'string' ? Buffer.from(e.data, 'utf8') : e.data
    const packed = deflateRawSync(data)
    // The part the local header and the central record share: version, flags, method, time, date, CRC and sizes.
    const shared = Buffer.alloc(22)
    shared.writeUInt16LE(20, 0)
    shared.writeUInt16LE(UTF8, 2)
    shared.writeUInt16LE(8, 4)
    shared.writeUInt16LE(DATE, 8)
    shared.writeUInt32LE(crc32(data), 10)
    shared.writeUInt32LE(packed.length, 14)
    shared.writeUInt32LE(data.length, 18)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    shared.copy(local, 4)
    local.writeUInt16LE(name.length, 26)
    const record = Buffer.alloc(46)
    record.writeUInt32LE(0x02014b50, 0)
    record.writeUInt16LE(20, 4)
    shared.copy(record, 6)
    record.writeUInt16LE(name.length, 28)
    record.writeUInt32LE(offset, 42)
    files.push(local, name, packed)
    central.push(record, name)
    offset += local.length + name.length + packed.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...files, directory, end])
}
