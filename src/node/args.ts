import { parseArgs } from 'util'

export const USAGE = 'Usage: otty.js ask "<question>" | job "<brief>" | restore <file>, each with --folder <dir>'

export interface Command {
  command: 'ask' | 'job' | 'restore'
  /** The question, the brief or the backup's path. */
  text: string
  folder: string
  dbKey: string
  apiKey: string | null
  baseUrl?: string
  model?: string
  passphrase: string
}

/** The command line and the environment, checked. A string is the one line that says what's wrong. */
export function readCommand(argv: string[], env: Record<string, string | undefined>): Command | string {
  let parsed
  try {
    parsed = parseArgs({ args: argv, options: { folder: { type: 'string' } }, allowPositionals: true })
  } catch {
    return USAGE
  }
  const [command, text, ...more] = parsed.positionals
  const { folder } = parsed.values
  if ((command !== 'ask' && command !== 'job' && command !== 'restore') || !text?.trim() || more.length || !folder) return USAGE
  const dbKey = env.OTTY_DB_KEY ?? ''
  if (!/^[0-9a-f]{64}$/i.test(dbKey)) return 'Set OTTY_DB_KEY to 64 hex characters: it locks the database, so keep it.'
  if (env.OTTY_BASE_URL && !URL.canParse(env.OTTY_BASE_URL)) return 'OTTY_BASE_URL isn’t an address.'
  if (command === 'restore' && !env.OTTY_PASSPHRASE) return 'Set OTTY_PASSPHRASE to the backup’s passphrase.'
  return {
    command,
    text,
    folder,
    dbKey: dbKey.toLowerCase(),
    apiKey: env.OTTY_KEY?.trim() || null,
    ...(env.OTTY_BASE_URL ? { baseUrl: env.OTTY_BASE_URL } : {}),
    ...(env.OTTY_MODEL ? { model: env.OTTY_MODEL } : {}),
    passphrase: env.OTTY_PASSPHRASE ?? ''
  }
}
