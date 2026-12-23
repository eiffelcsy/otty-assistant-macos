import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { setUiLanguage, t, uiLanguageFor } from '../../shared/i18n'
import { ZH } from '../../shared/zh'
import { sourceFiles, read, withoutComments } from './source'

afterEach(() => setUiLanguage('en'))

describe('the app in Traditional Chinese (ROADMAP 5.5)', () => {
  it('follows the Mac, or what the user picked', () => {
    expect(uiLanguageFor('auto', ['zh-Hant-HK', 'en'])).toBe('zh-Hant')
    expect(uiLanguageFor('auto', ['zh-Hans-CN'])).toBe('en')
    expect(uiLanguageFor('zh-Hant', ['en-GB'])).toBe('zh-Hant')
  })

  it('fills names in, and falls back to English', () => {
    setUiLanguage('zh-Hant')
    expect(t('Follow my Mac')).toBe('跟隨 Mac')
    expect(t('Nobody translated {what}', { what: 'this' })).toBe('Nobody translated this')
  })

  it('never has two areas giving one English line different words', async () => {
    const files = readdirSync('src/shared/zh').filter((f) => f !== 'index.ts')
    const areas = (await Promise.all(files.map((f) => import(`../../shared/zh/${f.replace('.ts', '')}.ts`) as Promise<Record<string, Record<string, string>>>))).flatMap((m) => Object.values(m))
    const clashes = areas.flatMap((lines) => Object.entries(lines).filter(([en, zh]) => ZH[en] !== zh).map(([en]) => en))
    expect(clashes, 'word the English so each meaning has its own line').toEqual([])
  })

  it('has a line for every t(…) in the code, with the same names in it', () => {
    const missing: string[] = []
    for (const f of sourceFiles('src', /\.(ts|tsx)$/)) {
      if (f.includes('/zh/') || f.includes('__tests__')) continue
      // eslint-disable-next-line no-control-regex -- the literal's own quote ends it
      for (const m of withoutComments(read(f)).matchAll(/(?<![\w.])t\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const en = m[2].replace(/\\(['"`])/g, '$1').replace(/\\n/g, '\n')
        if (!Object.hasOwn(ZH, en)) missing.push(`${f}: ${en}`)
      }
    }
    expect(missing, 'add the line to src/shared/zh/<area>.ts').toEqual([])
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    expect(Object.entries(ZH).filter(([en, zh]) => names(en) !== names(zh)).map(([en]) => en)).toEqual([])
  })
})
