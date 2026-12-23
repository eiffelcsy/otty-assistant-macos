import { t } from '../../shared/i18n'
import { text, type Tool } from './types'

export const readFileTool: Tool = {
  offer: ({ files }) =>
    files
      ? {
          type: 'function',
          function: {
            name: 'read_file',
            description: 'Read more of a long file the user attached to this chat. Give `find` to get the best matching passages with their page numbers, or `pages` to read those pages.',
            parameters: {
              type: 'object',
              properties: {
                file: { type: 'string', description: 'The file’s name' },
                pages: { type: 'string', description: 'Pages to read, such as "12-15"' },
                find: { type: 'string', description: 'Words to look for' }
              },
              required: ['file']
            }
          }
        }
      : null,
  label: (args) => ({ icon: 'document', label: t('Looking in {file}', { file: text(args, 'file').slice(0, 60) }) }),
  run: (args, ctx) => ctx.readFile?.(args) ?? { result: 'Files can only be read in a chat.', status: 'error' }
}
