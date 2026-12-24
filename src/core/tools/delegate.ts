import { t } from '../../shared/i18n'
import type { Tool } from './types'

// D-100: a job splits its work. The runner does the splitting and the waiting (`jobs/runner.ts`).

export const delegateTool: Tool = {
  offer: ({ delegate }) =>
    delegate
      ? {
          type: 'function',
          function: {
            name: 'delegate',
            description: 'Look into up to 3 independent parts at once. Each part sees only its own brief and reads the public web. You get each part’s report back.',
            parameters: {
              type: 'object',
              properties: {
                parts: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 3,
                  items: {
                    type: 'object',
                    properties: { title: { type: 'string', description: 'A few words' }, brief: { type: 'string', description: 'What to find out, standing on its own' } },
                    required: ['title', 'brief']
                  }
                }
              },
              required: ['parts']
            }
          }
        }
      : null,
  label: () => ({ icon: 'lookup', label: t('Reading a few things at once') }),
  run: (args, ctx, callId) => (ctx.delegate ? ctx.delegate(args, callId ?? '') : { result: 'Splitting isn’t available here.', status: 'error' })
}
