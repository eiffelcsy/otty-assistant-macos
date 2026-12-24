import { randomUUID } from 'crypto'
import { PICTURE_PRESETS, PICTURE_SHAPES, type MadePicture, type PictureShape } from '../../shared/pictures'
import { t } from '../../shared/i18n'
import { makeImage, PictureError, type PictureConfig } from '../images/service'
import { withPngText } from '../images/png'
import type { PictureShelf } from '../images/shelf'
import { record } from '../sent'
import { count } from '../usage'
import { text, type Args, type ToolOutcome } from '../tools/types'
import type { Answer } from './turn'

// The work behind `make_picture` (D-120), for one answer.

/** What the chat needs to make pictures. Left out of `SessionDeps`, none can be. */
export interface Pictures {
  setup(): PictureConfig | null
  shelf: PictureShelf
}

export interface PictureJob {
  pictures: Pictures
  /** True with a model on this Mac: nothing goes online. */
  offline: boolean
  chatId: string
  answer: Answer
  signal: AbortSignal
  /** Shows the picture as it is now, replacing the one with its id. */
  show(picture: MadePicture): void
}

/** Who a picture would go to, or null when nothing would be sent. */
export function pictureService(pictures: Pictures, offline: boolean): string | null {
  const setup = offline ? null : pictures.setup()
  return setup ? PICTURE_PRESETS[setup.service].label : null
}

export async function makePicture(job: PictureJob, args: Args): Promise<ToolOutcome> {
  const description = text(args, 'description').trim().slice(0, 4000)
  if (!description) return { result: 'Say what the picture should show.', status: 'error' }
  const shape = PICTURE_SHAPES.includes(args.shape as PictureShape) ? (args.shape as PictureShape) : 'square'
  const picture: MadePicture = { id: randomUUID(), shape, caption: description.slice(0, 200), state: 'making' }
  const show = (p: MadePicture) => {
    job.answer.pictures = [...(job.answer.pictures ?? []).filter((x) => x.id !== p.id), p].slice(-4)
    job.show(p)
  }

  if (job.offline) {
    show({ ...picture, state: 'failed', note: t('Otty is using a model on this Mac, so nothing goes online.') })
    return { result: 'No picture was made: the user’s model runs on this Mac, so nothing goes online. Say so in one line. You could offer a simple svg drawing instead.', status: 'error' }
  }
  const setup = job.pictures.setup()
  if (!setup) {
    show({ ...picture, state: 'setup' })
    return { result: 'No picture was made yet: nobody is set up to make pictures. A card under your answer lets the user choose who. Say that in one line; you may offer a simple svg drawing instead.', status: 'done' }
  }
  const change = text(args, 'change').trim()
  const old = change ? job.pictures.shelf.get(job.chatId, change) : null
  if (change && !old) return { result: 'There is no picture with that id in this chat. Only pictures you made can be changed.', status: 'error' }

  show(picture)
  try {
    record({ kind: 'picture', service: PICTURE_PRESETS[setup.service].label, host: new URL(setup.baseUrl).host, local: false, what: t('A description for a picture'), chatId: job.chatId })
    const made = await makeImage(setup, { prompt: description, shape, ...(old ? { edit: `data:${old.mime};base64,${old.data}` } : {}) }, job.signal)
    const data = made.mime === 'image/png' ? withPngText(Buffer.from(made.data, 'base64'), { Software: 'Otty', Source: made.by }).toString('base64') : made.data
    job.pictures.shelf.put(job.chatId, picture.id, { data, mime: made.mime, by: made.by, width: made.width, height: made.height })
    count('pictures')
    show({ ...picture, state: 'ready', by: made.by })
    return { result: `The picture is shown to the user. Its id is ${picture.id}; to change it, call make_picture with change set to that. Don’t describe it at length.`, status: 'done' }
  } catch (err) {
    if (job.signal.aborted) throw err
    if (!(err instanceof PictureError)) console.error('Could not make a picture', err)
    const note = err instanceof PictureError ? err.message : t('Otty couldn’t make that picture. Try again.')
    show({ ...picture, state: 'failed', note })
    return { result: `No picture was made. The user sees why: ${note}`, status: 'error' }
  }
}
