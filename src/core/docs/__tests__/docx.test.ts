import mammoth from 'mammoth'
import { describe, expect, it } from 'vitest'
import { toDocx } from '../docx'

const MD = '# Brief\n\n## Aim\n\nA **short** intro with a [link](https://example.com) and [no](javascript:x).\n\n- one\n  - two\n\n1. first\n\n- [x] done\n- [ ] to do\n\n> quoted\n\n| a | b |\n|---|---|\n| 1 | 中文 |\n\n```js\nlet a\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n---'

describe('a document as a Word file', () => {
  it('has the words, the headings and the lists as Word styles', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    const { value } = await mammoth.convertToHtml({ buffer: await toDocx(MD, [{ png, width: 10, height: 10 }]) }, { styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Quote'] => blockquote:fresh"] })
    for (const part of ['<h1 class="title">Brief</h1>', 'Aim</h2>', '<strong>short</strong>', 'href="https://example.com"', '<li>two', '<ol>', '☑ done', '☐ to do', '<blockquote>quoted', '中文', 'let a', '<img']) expect(value).toContain(part)
    expect(value).not.toContain('javascript:')
    expect(value).not.toContain('graph TD')
    expect(value).not.toContain('Otty')
  })
})
