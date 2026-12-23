import { text, type Tool } from './types'

// D-118: Otty's documents. A new one is shown straight away with an Undo; a change to one only ever waits for the user.

export const editDocumentTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'edit_document',
      description:
        'Make a document or a spreadsheet in Otty (leave out id), or suggest changes to one that is open beside this chat (give its id). The user sees changes marked in it and keeps or leaves each one, so nothing changes until they do.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The document to change. Leave out to make a new one.' },
          title: { type: 'string', description: 'A few words naming a new document' },
          kind: { type: 'string', enum: ['doc', 'sheet'] },
          content: {
            type: 'string',
            description:
              'The whole document, never only the changed part. A doc is Markdown. A sheet is CSV (formulas start with =), or JSON {"sheets":[{"name":"Budget","cells":{"A1":{"v":"Item","b":true},"B2":{"v":1200,"fmt":"money"},"B4":{"f":"=SUM(B2:B3)","fmt":"money"}},"widths":{"A":180},"frozen":1}]}, fmt being general, int, num2, percent, money, date or text. In a sheet, put only numbers from the user’s own words, files and tables, and use a formula for anything worked out from them: Otty works the formulas out.'
          },
          note: { type: 'string', description: 'A few words on what you did, e.g. "made the intro shorter"' }
        },
        required: ['kind', 'content', 'note']
      }
    }
  }),
  label: (args) => ({
    icon: 'document',
    label: text(args, 'id') ? 'Suggested changes to a document' : `Made “${text(args, 'title', 'a document').slice(0, 80)}”`,
    show: 'never'
  }),
  undo: 'doc',
  run: (args, ctx) => (ctx.editDocument ? ctx.editDocument(args) : { result: 'Documents can’t be made here.', status: 'error' })
}
