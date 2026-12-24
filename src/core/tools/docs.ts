import { t } from '../../shared/i18n'
import { text, type Tool } from './types'

// D-118: Otty's documents. A new one is shown straight away with an Undo; a change to one only ever waits for the user.

export const editDocumentTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'edit_document',
      description:
        'Make a document, slides or a spreadsheet in Otty (leave out id), or suggest changes to one that is open beside this chat (give its id). The user sees changes marked in it and keeps or leaves each one, so nothing changes until they do.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The document to change. Leave out to make a new one.' },
          title: { type: 'string', description: 'A few words naming a new document' },
          kind: { type: 'string', enum: ['doc', 'slides', 'sheet'] },
          content: {
            type: 'string',
            description:
              'The whole thing, never only the changed part. A doc is Markdown. Slides are either Markdown with --- between slides, or JSON {"theme":"paper|water|night|plain","slides":[{"id","layout":"title|bullets|two|chart|table|quote|section","title","sub","body":[],"left":[],"right":[],"chart":{"table","x","y","type":"bar|line|pie"},"table":{"columns":[],"rows":[[]]},"notes"}]}; a chart names one of the chat’s tables and its columns, and Otty fills in the numbers. A sheet is CSV (formulas start with =), or JSON {"sheets":[{"name":"Budget","cells":{"A1":{"v":"Item","b":true},"B2":{"v":1200,"fmt":"money"},"B4":{"f":"=SUM(B2:B3)","fmt":"money"}},"widths":{"A":180},"frozen":1}]}, fmt being general, int, num2, percent, money, date or text. In a sheet, put only numbers from the user’s own words, files and tables, and use a formula for anything worked out from them: Otty works the formulas out.'
          },
          note: { type: 'string', description: 'A few words on what you did, e.g. "made the intro shorter"' }
        },
        required: ['kind', 'content', 'note']
      }
    }
  }),
  label: (args) => ({
    icon: text(args, 'kind') === 'slides' ? 'presentation' : text(args, 'kind') === 'sheet' ? 'table' : 'document',
    label: text(args, 'id') ? t('Suggested changes to a document') : t('Made “{title}”', { title: text(args, 'title', t('a document')).slice(0, 80) }),
    show: 'never'
  }),
  undo: 'doc',
  run: (args, ctx) => (ctx.editDocument ? ctx.editDocument(args) : { result: 'Documents can’t be made here.', status: 'error' })
}
