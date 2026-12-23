import { FileError } from './errors'
import { unzip, type ZipEntry } from './zip'
import { all, tree, type XmlNode } from './xml'
import { t } from '../../shared/i18n'

// What Word, Excel and PowerPoint files share: a zip of XML parts that point at each other by relationship.

/** The old binary Office format, which is also what a password-protected new one is wrapped in. */
export const isOle = (bytes: Uint8Array): boolean => bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0

export const olderFormat = (ext: string): FileError => new FileError(t('That’s an older Office format. Save it as {ext} and try again.', { ext }))

export interface Package {
  /** A part's XML as a string, or null when the file has no such part. */
  text(path: string): string | null
  xml(path: string): XmlNode | null
  /** What a part points at, by relationship id: the target's full path and its type's last word. */
  rels(path: string): Map<string, { target: string; type: string }>
}

function resolve(from: string, target: string): string {
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const p of target.split('/')) {
    if (p === '..') parts.pop()
    else if (p && p !== '.') parts.push(p)
  }
  return parts.join('/')
}

export function openPackage(bytes: Uint8Array): Package {
  const files: Map<string, ZipEntry> = unzip(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
  const text = (path: string) => files.get(path)?.read().toString('utf8') ?? null
  const xml = (path: string) => {
    const s = text(path)
    return s === null ? null : tree(s)
  }
  return {
    text,
    xml,
    rels(path) {
      const slash = path.lastIndexOf('/')
      const root = xml(`${path.slice(0, slash + 1)}_rels/${path.slice(slash + 1)}.rels`)
      return new Map(
        all(root ?? undefined, 'Relationship').map((r) => [r.attrs.Id, { target: resolve(path, r.attrs.Target ?? ''), type: (r.attrs.Type ?? '').split('/').pop()! }])
      )
    }
  }
}
