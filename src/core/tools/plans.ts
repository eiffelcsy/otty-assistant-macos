import { t } from '../../shared/i18n'
import { text, type Args, type Tool, type ToolContext, type ToolOutcome } from './types'

// D-110: recipes and goals. The chat turn checks what the model drafted and shows the card (`chat/plans.ts`).

const nowhere: ToolOutcome = { result: 'Planning isn’t available here.', status: 'error' }
const run = (which: 'recipe' | 'goal' | 'change') => (args: Args, ctx: ToolContext) => (ctx.plans ? ctx.plans[which](args) : nowhere)
const str = (description: string) => ({ type: 'string', description })
const date = str('“YYYY-MM-DD”')
const who = { type: 'string', enum: ['user', 'otty'], description: '“otty” only for finding something out on public web pages' }

export const makeRecipeTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'make_recipe',
      description:
        'Set up something for Otty to do regularly by itself: at a time (“every Monday morning…”), before each meeting, or watching one web page for a change. It only reads and reports, after the user presses Start on a card.',
      parameters: {
        type: 'object',
        properties: {
          title: str('A few words, like “Monday prep”'),
          brief: str('What to do or what the user cares about, standing on its own, with nothing private that isn’t needed'),
          repeat: { type: 'string', enum: ['daily', 'weekdays', 'weekly'] },
          weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'For weekly: 0 is Sunday' },
          time: str('“HH:MM”, 24 hour'),
          before_meeting_minutes: { type: 'integer', description: '5 to 120: run before each meeting instead of at a time' },
          watch_url: str('The full https address of one page to watch for changes'),
          needs: { type: 'array', items: { type: 'string', enum: ['calendar', 'mail', 'reminders', 'canvas', 'web'] } },
          sites: { type: 'array', items: { type: 'string' }, description: 'Only these sites, like “bbc.co.uk”' },
          place: { type: 'string', enum: ['chat', 'home'], description: 'Where results go. “chat” unless they ask for Home' }
        },
        required: ['title', 'brief', 'needs']
      }
    }
  }),
  label: (args) => ({ icon: 'arrows-repeat', label: t('Setting up “{title}”', { title: text(args, 'title') }) }),
  undo: 'recipe',
  run: run('recipe')
}

export const planGoalTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'plan_goal',
      description: 'Plan something the user wants to get done over days or weeks (“get my visa sorted”) as a goal with up to 12 steps, after they agree on a card.',
      parameters: {
        type: 'object',
        properties: {
          title: str('The goal in a few words'),
          why: str('Optional, one line on why it matters to them'),
          due: date,
          steps: { type: 'array', maxItems: 12, items: { type: 'object', properties: { title: str('A short action'), who, due: date }, required: ['title', 'who'] } }
        },
        required: ['title', 'steps']
      }
    }
  }),
  label: (args) => ({ icon: 'bullseye', label: t('Planning “{title}”', { title: text(args, 'title') }) }),
  undo: 'goal',
  run: run('goal')
}

export const changeGoalTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'change_goal',
      description:
        'Change one of the user’s goals, or tick a step they say they have done. Call it with no changes to see their goals and steps. Anything but ticking is shown to them on a card first.',
      parameters: {
        type: 'object',
        properties: {
          goal: str('The goal’s title'),
          title: str('A new title'),
          due: date,
          add: { type: 'array', items: { type: 'object', properties: { title: str('A short action'), who, due: date }, required: ['title'] } },
          steps: {
            type: 'array',
            items: { type: 'object', properties: { step: str('The step’s title'), done: { type: 'boolean' }, title: str('A new title'), due: date, remove: { type: 'boolean' } }, required: ['step'] }
          }
        }
      }
    }
  }),
  label: () => ({ icon: 'bullseye', label: t('Looking at your goals'), show: 'never' }),
  undo: 'goal',
  looks: (args) => !args.steps && !args.add && !args.title && !args.due,
  run: run('change')
}
