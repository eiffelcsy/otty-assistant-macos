import { constants, type Stats } from 'node:fs'
import { lstat, open, realpath, stat, type FileHandle } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, sep } from 'node:path'
import { t } from '../../shared/i18n'

// The only way to a path inside a folder the user picked (D-109). Nothing else in Otty builds one. Links are never
// followed, hidden and secret-looking files don't exist here, and a file is opened only if it's still the one looked at.

/** Why a path can't be used, in words. */
export class Refused extends Error {}

/** Folders that are one thing to the user: their insides are never listed, read or changed. */
const PACKAGES = new Set('.app .photoslibrary .musiclibrary .tvlibrary .bundle .framework .plugin .kext .xpc .sparsebundle .rtfd .pages .numbers .key .xcodeproj'.split(' '))
export const isPackage = (name: string): boolean => PACKAGES.has(extname(name).toLowerCase())

const SECRET = [/^id_(rsa|dsa|ecdsa|ed25519)/, /\.(pem|key|p8|p12|pfx|keychain|keychain-db|kdbx|wallet|ovpn|asc|gpg)$/, /^wallet\.dat$/, /^(credentials|secrets?)(\.[a-z]+)?$/]

/** Never listed, never read: dot files, and anything that looks like it holds a key. */
export function hidden(name: string): boolean {
  const n = name.normalize('NFC').toLowerCase().replace(/[ .]+$/, '')
  return name.startsWith('.') || SECRET.some((re) => re.test(n))
}

/** On the Mac's disk `Notes` and `notes` are one folder, and é has two spellings. */
export const fold = (path: string): string => path.normalize('NFC').toLowerCase()

/** True when `child` is `parent` or inside it. */
const within = (child: string, parent: string): boolean => {
  const c = fold(child)
  const p = fold(parent).replace(/[/\\]+$/, '')
  return c === p || c.startsWith(`${p}${sep}`)
}

/**
 * The real path of a folder that may be handed to Otty, or why it may not: nothing that holds the system, the whole
 * home, the Library, hidden settings or Otty's own things, and nothing that contains one of those.
 */
export async function grantable(path: string, home: string, own: string[]): Promise<string> {
  const no = () => new Refused(t('That folder holds too much to hand over. Pick a folder inside it instead.'))
  const real = await realpath(path).catch(() => null)
  if (!real || !(await stat(real)).isDirectory()) throw new Refused(t('Otty couldn’t open that folder.'))
  const realHome = await realpath(home).catch(() => home)
  const kept = await Promise.all(own.map((p) => realpath(p).catch(() => p)))
  const library = join(realHome, 'Library')
  // A folder that contains any of these is refused; being inside one is too, except inside the home itself.
  const off = [library, '/System', '/Applications', '/Library', '/private/etc', '/etc', '/usr', '/bin', '/sbin', ...kept]
  if (dirname(real) === real || within(realHome, real) || off.some((p) => within(real, p) || within(p, real))) throw no()
  if (real.split(sep).some((part) => part.startsWith('.') || isPackage(part))) throw no()
  return real
}

export interface Spot {
  path: string
  /** The path inside the folder, tidied. */
  rel: string
  /** Missing when nothing is there yet. */
  stat?: Stats
}

/** The parts of a path the model gave, or a refusal. */
function parts(rel: string): string[] {
  if (rel.includes('\0') || isAbsolute(rel)) throw new Refused('Give a path inside the folder, like “notes/week 1.txt”.')
  const out = rel.split('/').filter((p) => p && p !== '.')
  if (out.includes('..')) throw new Refused('A path can’t step out of the folder.')
  if (out.some(hidden)) throw new Refused('Otty doesn’t open hidden or secret files.')
  return out
}

/** `rel` inside `root`, checked part by part. A missing end is fine (a new file); a link anywhere is not. */
export async function resolveIn(root: string, rel: string): Promise<Spot> {
  const wanted = parts(rel)
  const top = await lstat(root).catch(() => null)
  // A folder swapped for a link after it was picked, or one of its parents, would lead somewhere else.
  if (!top?.isDirectory() || fold(await realpath(root)) !== fold(root)) throw new Refused('That folder has moved or changed. The user can pick it again.')
  let path = root
  let at: Stats | undefined = top
  for (const [i, part] of wanted.entries()) {
    path = join(path, part)
    if (!at) continue
    at = await lstat(path).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw new Refused('Otty couldn’t look at that file.')
      return undefined
    })
    const last = i === wanted.length - 1
    if (!at) {
      if (await lstat(join(dirname(path), `.${basename(path)}.icloud`)).catch(() => null)) throw new Refused('This one isn’t downloaded.')
      continue
    }
    if (at.isSymbolicLink()) throw new Refused('That is a link, and Otty doesn’t follow links.')
    if (!last && !at.isDirectory()) throw new Refused('That path goes through a file.')
    if (isPackage(part) && (!last || at.isDirectory())) throw new Refused('Otty doesn’t open apps or libraries.')
    if (!within(await realpath(path), root)) throw new Refused('That leads outside the folder.')
  }
  return { path, rel: wanted.join('/'), ...(at ? { stat: at } : {}) }
}

/** An iCloud file whose bytes aren't here. Reading it would download it, so Otty doesn't. */
export const dataless = (s: Stats): boolean => s.isFile() && s.size > 0 && s.blocks === 0

/** Opens the very file that was looked at. Anything swapped in since, a link included, is refused. */
export async function openSame(path: string, seen: Stats, flags: number = constants.O_RDONLY): Promise<FileHandle> {
  const handle = await open(path, flags | constants.O_NOFOLLOW).catch(() => {
    throw new Refused('That file changed while Otty was opening it.')
  })
  const now = await handle.stat()
  if (now.dev !== seen.dev || now.ino !== seen.ino || now.birthtimeMs !== seen.birthtimeMs || !now.isFile()) {
    await handle.close()
    throw new Refused('That file changed while Otty was opening it.')
  }
  return handle
}
