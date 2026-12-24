import { t } from '../../shared/i18n'
import { text, type Tool } from './types'

// D-55: a small feature of the user's own. The builder itself is `features/build.ts`.

export const buildFeatureTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'build_feature',
      description:
        'Make a small tool that lives in Otty, such as a timer, a habit tracker or flashcards, or change one made before. Only when I ask for it in my own words. It shows me a preview, and I decide whether to add it.',
      parameters: {
        type: 'object',
        properties: {
          request: { type: 'string', description: 'What it should do, standing on its own' },
          id: { type: 'string', description: 'The name of the one to change, when changing one' }
        },
        required: ['request']
      }
    }
  }),
  label: (args) => ({ icon: 'apps', label: text(args, 'id') ? t('Changing “{name}”', { name: text(args, 'id').slice(0, 24) }) : t('Building it') }),
  run: (args, ctx) => (ctx.buildFeature ? ctx.buildFeature(args) : { result: 'Features can’t be built here.', status: 'error' })
}
