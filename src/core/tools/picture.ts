import { t } from '../../shared/i18n'
import { PICTURE_SHAPES } from '../../shared/pictures'
import { pictureCard } from '../cards'
import { permit } from '../policy'
import { declined, text, type Tool } from './types'

// D-120: a picture from a service the user picked. Offered even with none picked, so asking leads to the choice
// rather than a dead end. The chat turn does the work (`chat/picture.ts`).

export const makePictureTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'make_picture',
      description:
        'Make a picture (a painting, photo-like image or illustration) and show it to the user. Use it when they ask for a picture or image; for diagrams, charts and simple shapes use mermaid or svg instead. It cannot change photos the user attached, and must not show a real, named person.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'What the picture shows, in full: subject, setting, style. Nothing private about the user.' },
          shape: { type: 'string', enum: PICTURE_SHAPES },
          change: { type: 'string', description: 'The id of a picture you made earlier in this chat, to change it. The description then says what to change.' }
        },
        required: ['description']
      }
    }
  }),
  // The card under the answer shows it.
  label: () => ({ icon: 'picture', label: t('Painting'), show: 'never' }),
  run: async (args, ctx) => {
    if (!ctx.makePicture) return { result: 'Pictures can’t be made here.', status: 'error' }
    const service = ctx.pictureService?.()
    if (service && !(await permit('make_picture', ctx, () => pictureCard(service, text(args, 'description'))))) return declined
    return ctx.makePicture(args)
  }
}
