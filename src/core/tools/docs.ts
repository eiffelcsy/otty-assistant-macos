import { text, type Tool } from './types'

// D-118: Otty's documents. A new one is shown straight away with an Undo; a change to one only ever waits for the user.

export const editDocumentTool: Tool = {
  offer: () => ({
    type: 'function',
    function: {
      name: 'edit_document',
      description:
        'Make a document or slides in Otty (leave out id), or suggest changes to one that is open beside this chat (give its id). The user sees changes marked in the document and keeps or leaves each one, so nothing changes until they do.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The document to change. Leave out to make a new one.' },
          title: { type: 'string', description: 'A few words naming a new document' },
          kind: { type: 'string', enum: ['doc', 'slides'] },
          content: { type: 'string', description:
              'The whole thing, never only the changed part. A doc is Markdown. Slides are either Markdown with --- between slides, or JSON {"theme":"paper|water|night|plain","slides":[{"id","layout":"title|bullets|two|chart|table|quote|section","title","sub","body":[],"left":[],"right":[],"chart":{"table","x","y","type":"bar|line|pie"},"table":{"columns":[],"rows":[[]]},"notes"}]}. A chart names one of the chat’s tables and its columns; Otty fills in the numbers.'
          },
          note: { type: 'string', description: 'A few words on what you did, e.g. "made the intro shorter"' }
        },
        required: ['kind', 'content', 'note']
      }
    }
  }),
  label: (args) => ({
    icon: text(args, 'kind') === 'slides' ? 'presentation' : 'document',
    label: text(args, 'id') ? 'Suggested changes to a document' : `Made “${text(args, 'title', 'a document').slice(0, 80)}”`,
    show: 'never'
  }),
  undo: 'doc',
  run: (args, ctx) => (ctx.editDocument ? ctx.editDocument(args) : { result: 'Documents can’t be made here.', status: 'error' })
}
