import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The ballot must not give the assistants away, and the score must follow the key.

describe('head to head', () => {
  it('blinds the answers, and scores Otty by the key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'h2h-'))
    for (const [who, text] of [['otty', '# Plan\n* one\n<!-- {"tools":["calculate"]} -->'], ['claude', 'As an AI, I cannot see it. I’m Claude. </script>']]) {
      mkdirSync(join(dir, who))
      writeFileSync(join(dir, who, 'write-1.md'), text)
    }
    execFileSync('node', ['tools/head-to-head/blind.mjs', dir, '7'])
    const html = readFileSync(join(dir, 'ballot.html'), 'utf8')
    expect(html).not.toMatch(/Claude|otty|calculate|As an AI/)
    expect(html).toContain('**Plan**\\n- one')
    expect(html.match(/<\/script>/g)).toHaveLength(1)

    const key = JSON.parse(readFileSync(join(dir, 'key.json'), 'utf8'))['write-1'] as Record<string, string>
    const ranks = Object.fromEntries(Object.entries(key).map(([letter, who]) => [letter, who === 'otty' ? 1 : 2]))
    writeFileSync(join(dir, 'ballot.json'), JSON.stringify({ 'write-1': { ranks } }))
    const said = execFileSync('node', ['tools/head-to-head/score.mjs', dir, join(dir, 'ballot.json')]).toString()
    expect(said).toContain('Write | 1 | 0 | 0 | Tie or win | -')
  })
})
