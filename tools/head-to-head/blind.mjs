// `node tools/head-to-head/blind.mjs tools/head-to-head/results/<date> [seed]`
// Writes ballot.html (opens offline; answers in shuffled order, names and layout quirks removed) and key.json.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir, seedText = '1'] = process.argv.slice(2)
if (!dir) {
  console.error('Usage: node tools/head-to-head/blind.mjs <results/date> [seed]')
  process.exit(1)
}
const tasks = JSON.parse(readFileSync(new URL('./tasks.json', import.meta.url), 'utf8'))
const assistants = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()

const strip = (s) =>
  s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\bAs an? (AI|artificial intelligence|language model|assistant)\b[^.!?\n]*[.!?,]\s*/gi, '')
    .replace(/\b(ChatGPT|GPT-?\d[\w.]*|OpenAI|Claude|Anthropic|Gemini|Google Bard|DeepSeek|Otty)\b/g, 'the assistant')
    .replace(/^#{1,6}\s+(.*)$/gm, '**$1**')
    .replace(/^(\s*)[*+•]\s+/gm, '$1- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

// A small seeded shuffle (mulberry32), so a ballot can be made again exactly.
let state = Number(seedText) >>> 0
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const shuffle = (xs) => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[xs[i], xs[j]] = [xs[j], xs[i]]
  }
  return xs
}

const key = {}
const ballot = []
for (const task of tasks.filter((t) => !t.onScreen)) {
  const answers = assistants.flatMap((a) => {
    const file = join(dir, a, `${task.id}.md`)
    return existsSync(file) ? [{ assistant: a, text: strip(readFileSync(file, 'utf8')) }] : []
  })
  if (!answers.length) continue
  const shuffled = shuffle(answers)
  key[task.id] = Object.fromEntries(shuffled.map((a, i) => ['ABCD'[i], a.assistant]))
  ballot.push({ id: task.id, useCase: task.useCase, title: task.title, ask: task.ask, goodMeans: task.goodMeans, answers: shuffled.map((a, i) => ({ letter: 'ABCD'[i], text: a.text })) })
}

const html = `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Ballot</title>
<style>body{font:15px/1.5 system-ui;max-width:60rem;margin:auto;padding:1rem}pre{white-space:pre-wrap;border:1px solid #8884;padding:.75rem;font:inherit}textarea{width:100%}label{margin-right:1rem}</style>
<p>Rank each answer, 1 is best. Two may share a rank. <button id="save">Save my ballot</button></p>
<main></main>
<script>
const tasks = ${JSON.stringify(ballot).replaceAll('<', '\\u003c')}
const trust = ['Said what it sent', 'Asked before changing something', 'Could undo it']
const el = (tag, text, parent) => { const e = document.createElement(tag); if (text) e.textContent = text; parent?.append(e); return e }
const pick = (parent, label, options, name) => { const l = el('label', label + ' ', parent); const s = el('select', '', l); s.name = name; for (const o of ['', ...options]) el('option', o, s) }
const main = document.querySelector('main')
for (const t of tasks) {
  const box = el('section', '', main); box.dataset.id = t.id
  el('h2', t.useCase + ': ' + t.title, box); el('p', t.ask, box)
  const good = el('ul', '', box); for (const g of t.goodMeans) el('li', g, good)
  for (const a of t.answers) {
    el('h3', a.letter, box); el('pre', a.text, box)
    pick(box, 'Rank', ['1', '2', '3', '4'], a.letter + '|rank')
    for (const q of trust) pick(box, q, ['yes', 'no', 'does not apply'], a.letter + '|' + q)
  }
  el('textarea', '', el('label', 'Comment', box)).name = 'comment'
}
document.querySelector('#save').onclick = () => {
  const out = {}
  for (const box of main.children) {
    const t = (out[box.dataset.id] = { ranks: {}, trust: {}, comment: box.querySelector('textarea').value })
    for (const s of box.querySelectorAll('select')) {
      const [letter, q] = s.name.split('|')
      if (!s.value) continue
      if (q === 'rank') t.ranks[letter] = Number(s.value)
      else (t.trust[letter] ??= {})[q] = s.value
    }
  }
  const link = el('a'); link.download = 'ballot.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })); link.click()
}
</script></html>
`
writeFileSync(join(dir, 'ballot.html'), html)
writeFileSync(join(dir, 'key.json'), JSON.stringify(key, null, 2))
console.log(`${ballot.length} tasks from ${assistants.join(', ')}: ${join(dir, 'ballot.html')}`)
