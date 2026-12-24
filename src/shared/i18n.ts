import { ZH } from './zh'

// The words of the app itself, in English or Traditional Chinese (ROADMAP 5.5). English is the key, so code reads as it
// always did, and a missing Chinese line shows the English instead of nothing. Answers aren't here: Otty answers in
// the user's language already. Nothing sent to the model goes through `t`: its prompts must not change with a setting.

export type UiLanguage = 'en' | 'zh-Hant'
export const UI_LANGUAGES = ['auto', 'en', 'zh-Hant'] as const
export type UiLanguageSetting = (typeof UI_LANGUAGES)[number]

let language: UiLanguage = 'en'

/** `auto` follows the Mac: Traditional Chinese for zh-Hant, zh-HK, zh-TW and zh-MO, English for everything else. */
export function uiLanguageFor(setting: UiLanguageSetting, system: readonly string[]): UiLanguage {
  if (setting !== 'auto') return setting
  return /^zh[-_](hant|hk|tw|mo)/i.test(system[0] ?? '') ? 'zh-Hant' : 'en'
}

export function setUiLanguage(to: UiLanguage): void {
  language = to
}
export const uiLanguage = (): UiLanguage => language

/** For dates and numbers: the app's language, not the Mac's. Undefined in English, so the Mac's own format stays. */
export const uiLocale = (): string | undefined => (language === 'zh-Hant' ? 'zh-Hant-HK' : undefined)

/**
 * The words in the app's language. Call it while drawing or answering, never at the top of a file, where it would keep
 * the language Otty started in. `{name}` is filled from `vars`.
 */
export function t(en: string, vars?: Record<string, string | number>): string {
  return fill((language === 'zh-Hant' && ZH[en]) || en, vars)
}

/** The English itself with its names filled in, for what the model reads in the same shape. */
export function fill(said: string, vars?: Record<string, string | number>): string {
  return vars ? said.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole)) : said
}
