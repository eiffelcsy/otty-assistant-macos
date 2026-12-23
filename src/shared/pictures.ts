// Who makes pictures (D-120). Apple's on-device maker went away with macOS 27, so it's a service the user picks.
// Model names checked 2026-12-23, standard quality:
//   OpenAI: developers.openai.com/api/docs/guides/image-generation (GPT-Image-2.6; "flare" is the everyday one)
//   Google: aistudio.google.com/docs/image-generation (Nano Banana 3, the one it names for new work; Interactions API)

export type PictureService = 'off' | 'openai' | 'gemini' | 'custom'
export const PICTURE_SERVICES: PictureService[] = ['off', 'openai', 'gemini', 'custom']

export type PictureShape = 'square' | 'wide' | 'tall'
export const PICTURE_SHAPES: PictureShape[] = ['square', 'wide', 'tall']

export const PICTURE_PRESETS: Record<Exclude<PictureService, 'off'>, { label: string; baseUrl: string; model: string }> = {
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-2.6-flare' },
  gemini: { label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-nano-banana-3' },
  custom: { label: 'My own address', baseUrl: '', model: '' }
}

/** A picture under an answer. The picture itself stays in main; the card asks for it by these ids. */
export interface MadePicture {
  id: string
  shape: PictureShape
  /** What was asked for. */
  caption: string
  state: 'making' | 'ready' | 'setup' | 'failed'
  /** "OpenAI · gpt-image-2.6-flare", once made. */
  by?: string
  /** Why it failed, in words for the user. */
  note?: string
}

/** What a card draws, and what's kept in the Pouch. */
export interface PictureData {
  src: string
  by: string
  width: number
  height: number
}
