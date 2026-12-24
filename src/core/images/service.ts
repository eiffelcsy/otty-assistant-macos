import { randomUUID } from 'crypto'
import { PICTURE_PRESETS, type PictureService, type PictureShape } from '../../shared/pictures'
import { t } from '../../shared/i18n'
import { send, LocalOnlyError } from '../net'

// One picture from the service the user picked (D-120). Two request shapes: OpenAI's Images API (which "my own
// address" must copy) and Google's Interactions API. Everything leaves through `send`.

export interface PictureConfig {
  service: Exclude<PictureService, 'off'>
  baseUrl: string
  model: string
  key: string | null
}

export interface MakeRequest {
  prompt: string
  shape: PictureShape
  /** A picture Otty made, to change, as a data address. */
  edit?: string
}

export interface Made {
  data: string
  mime: string
  width: number
  height: number
  /** "OpenAI · gpt-image-2.6-flare" */
  by: string
  host: string
}

/** A failure in words for the user. */
export class PictureError extends Error {}

const refused = () => new PictureError(t('That service wouldn’t make this picture.'))

const SIZES: Record<PictureShape, { w: number; h: number; ratio: string }> = {
  square: { w: 1024, h: 1024, ratio: '1:1' },
  wide: { w: 1536, h: 1024, ratio: '3:2' },
  tall: { w: 1024, h: 1536, ratio: '2:3' }
}

const TIMEOUT_MS = 60_000

/** Who a picture was made by, for the card and the file. */
export const madeBy = (c: PictureConfig): string => [PICTURE_PRESETS[c.service].label === PICTURE_PRESETS.custom.label ? new URL(c.baseUrl).host : PICTURE_PRESETS[c.service].label, c.model].filter(Boolean).join(' · ')

function request(c: PictureConfig, r: MakeRequest): { url: string; headers: Record<string, string>; body: object } {
  const base = c.baseUrl.replace(/\/+$/, '')
  const size = SIZES[r.shape]
  if (c.service === 'gemini') {
    const picture = r.edit ? [{ type: 'image', mime_type: r.edit.slice(5, r.edit.indexOf(';')), data: r.edit.slice(r.edit.indexOf(',') + 1) }] : []
    return {
      url: `${base}/interactions`,
      headers: { 'x-goog-api-key': c.key ?? '', 'Api-Revision': '2026-05-20' },
      body: { model: c.model, input: [{ type: 'text', text: r.prompt }, ...picture], response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: size.ratio } }
    }
  }
  return {
    url: `${base}/images/${r.edit ? 'edits' : 'generations'}`,
    headers: c.key ? { Authorization: `Bearer ${c.key}` } : {},
    body: {
      ...(c.model ? { model: c.model } : {}),
      prompt: r.prompt,
      size: `${size.w}x${size.h}`,
      // Other servers may not know these, so only OpenAI is sent them.
      ...(c.service === 'openai' ? { quality: 'medium', output_format: 'png' } : { response_format: 'b64_json' }),
      ...(r.edit ? { images: [{ image_url: r.edit }] } : {})
    }
  }
}

/** The picture's base64 in either reply shape. */
function pictureIn(service: PictureConfig['service'], reply: unknown): string | null {
  const x = reply as { data?: { b64_json?: unknown }[]; steps?: { type?: string; content?: { type?: string; data?: unknown }[] }[]; output_image?: { data?: unknown } }
  const found =
    service === 'gemini'
      ? (x.output_image?.data ?? x.steps?.flatMap((s) => (s.type === 'model_output' ? (s.content ?? []) : [])).find((c) => c.type === 'image')?.data)
      : x.data?.[0]?.b64_json
  return typeof found === 'string' && /^[A-Za-z0-9+/=]+$/.test(found) ? found : null
}

function mimeOf(data: string): string | null {
  return data.startsWith('iVBOR') ? 'image/png' : data.startsWith('/9j/') ? 'image/jpeg' : data.startsWith('UklGR') ? 'image/webp' : null
}

function problem(status: number, body: string): PictureError {
  if (/moderation|content[_ ]policy|safety|prohibited|blocked/i.test(body)) return refused()
  if (status === 401 || status === 403) return new PictureError(t('That service didn’t accept the key. Check it in Settings › Connection.'))
  if (status === 429) return new PictureError(t('That service is busy or out of credit. Try again in a bit.'))
  return new PictureError(t('Otty couldn’t make that picture. Try again.'))
}

export async function makeImage(c: PictureConfig, r: MakeRequest, signal: AbortSignal, fetcher: typeof fetch = send): Promise<Made> {
  const { url, headers, body } = request(c, r)
  let res: Response
  try {
    res = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Request-Id': randomUUID(), ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
    })
  } catch (err) {
    if (signal.aborted) throw err
    if (err instanceof LocalOnlyError) throw new PictureError(t('Otty is using a model on this Mac, so nothing goes online.'))
    throw new PictureError((err as Error).name === 'TimeoutError' ? t('That took too long. Try again.') : t('Otty couldn’t reach that service. Try again.'))
  }
  const text = await res.text().catch(() => '')
  signal.throwIfAborted()
  if (!res.ok) throw problem(res.status, text.slice(0, 2000))
  let data: string | null = null
  try {
    data = pictureIn(c.service, JSON.parse(text))
  } catch {
    /* not JSON: falls through */
  }
  const mime = data && mimeOf(data)
  // An answer with words and no picture is a service saying no.
  if (!data || !mime) throw refused()
  const { w, h } = SIZES[r.shape]
  return { data, mime, width: w, height: h, by: madeBy(c), host: new URL(url).host }
}
