import { t } from '../../shared/i18n'
import { unavailable } from './chat'
import { text, type Tool } from './types'

// D-123: the routines the user showed Otty. One shows its step card, and nothing is pressed by the model.

export const useRoutineTool: Tool = {
  offer: (setup) =>
    setup.routines
      ? {
          type: 'function',
          function: {
            name: 'use_routine',
            description: 'Show the steps of a routine the user taught Otty (“do my invoice export”). It only shows the step card: the user presses each step.',
            parameters: { type: 'object', properties: { name: { type: 'string', description: 'What the user calls the routine' } }, required: ['name'] }
          }
        }
      : null,
  label: () => ({ icon: 'list-check', label: t('Steps'), show: 'never' }),
  run: (args, ctx) => (ctx.routines ? ctx.routines.use(text(args, 'name')) : unavailable('Routines aren’t available here.'))
}

export const watchMeTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'watch_me',
      description: 'Only when the user asks to show or teach Otty how they do something (“watch me do this”). After they press Start on a card, Otty watches what they click, not what they type, and saves it as a routine if they press Save.',
      parameters: { type: 'object', properties: {} }
    }
  }),
  label: () => ({ icon: 'eye', label: t('Watching'), show: 'never' }),
  run: (_args, ctx) => (ctx.routines ? ctx.routines.watch() : unavailable('Otty can’t watch here.'))
}
