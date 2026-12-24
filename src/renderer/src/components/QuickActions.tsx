import type { AppInfo, Capture, FileAttachment, HomeLanguage, QuickAction, ScreenContext } from '../../../shared/types'
import { LANGUAGE_SHORT } from '../../../shared/languages'
import { looksLikeCode } from '../../../shared/code'
import { isMostlyHan, isShortPhrase } from '../../../shared/script'
import { tilesFor, type MyTile } from '../../../shared/tiles'
import { t } from '../../../shared/i18n'
import { Icon } from './Icon'
import { ToneMenu } from './ToneMenu'

export interface ActionItem {
  /** A built-in action. The user's own tiles (D-56) have none: they send `prompt` as if typed. */
  action?: QuickAction
  /** Shown on the tile and, once sent, as the user's message (unless there's a `prompt`). */
  label: string
  /** The label in the app's language, for the tile: `label` itself is sent, so it stays English. */
  shown?: string
  icon: string
  prompt?: string
  /** Opens the tones instead of asking. */
  tones?: true
}

/** The user's tiles that fit this tray, after the built-in ones. */
export const withMyTiles = (items: ActionItem[], tiles: MyTile[], captures: Capture[], files: FileAttachment[], app?: AppInfo | null): ActionItem[] => [
  ...items,
  ...tilesFor(tiles, captures, files, app).map((t) => ({ label: t.name, icon: t.icon, prompt: t.prompt }))
]

const explainHome = (home: HomeLanguage): ActionItem => ({
  action: 'explain-home',
  label: `Explain in ${LANGUAGE_SHORT[home]}`,
  shown: t('Explain in {language}', { language: LANGUAGE_SHORT[home] }),
  icon: 'comment-alt'
})

/** For code, highlighted or attached: Explain this code is the ↵ default. */
function codeActions(home: HomeLanguage | null): ActionItem[] {
  return [
    { action: 'explain-code', label: 'Explain this code', shown: t('Explain this code'), icon: 'code-simple' },
    { action: 'find-problems', label: 'Find problems', shown: t('Find problems'), icon: 'bug' },
    { action: 'add-comments', label: 'Add comments', shown: t('Add comments'), icon: 'comment-pen' },
    ...(home ? [explainHome(home)] : [])
  ]
}

/** The actions offered for this capture. The first one is what ↵ with an empty box does. */
export function actionsFor(ctx: ScreenContext, home: HomeLanguage | null, app?: AppInfo | null): ActionItem[] {
  if (ctx.kind === 'image') {
    return [
      { action: 'what-is', label: 'What is this?', shown: t('What is this?'), icon: 'eye' },
      { action: 'explain', label: 'Explain simply', shown: t('Explain simply'), icon: 'sparkles' },
      { action: 'read-text', label: 'Read the text', shown: t('Read the text'), icon: 'text' },
      { action: 'next-step', label: 'What should I do?', shown: t('What should I do?'), icon: 'interrogation' }
    ]
  }
  if (looksLikeCode(ctx.text, app?.name)) return codeActions(home)
  const short = isShortPhrase(ctx.text)
  const translateTo = home && !isMostlyHan(ctx.text) ? LANGUAGE_SHORT[home] : 'English'
  return [
    ...(short ? [{ action: 'define' as const, label: 'What does it mean?', shown: t('What does it mean?'), icon: 'book-open-cover' }] : []),
    { action: 'explain', label: 'Explain simply', shown: t('Explain simply'), icon: 'sparkles' },
    ...(home ? [explainHome(home)] : []),
    ...(short ? [] : [{ action: 'summarize' as const, label: 'Summarize', shown: t('Summarize'), icon: 'list' }]),
    { action: 'translate', label: `Translate to ${translateTo}`, shown: t('Translate to {language}', { language: translateTo }), icon: 'language' },
    ...(short ? [] : [{ action: 'proofread' as const, label: 'Check my writing', shown: t('Check my writing'), icon: 'pencil' }]),
    ...(short ? [] : [{ label: t('Change how it sounds'), icon: 'text-check', tones: true as const }]),
    ...(short ? [] : [{ action: 'next-step' as const, label: 'What should I do?', shown: t('What should I do?'), icon: 'interrogation' }])
  ]
}

/** The actions offered for attached files, when there's no capture. */
export function actionsForFiles(files: FileAttachment[], home: HomeLanguage | null = null): ActionItem[] {
  if (files.every((f) => f.kind === 'code' || f.kind === 'notebook')) return codeActions(home)
  if (files.every((f) => f.kind === 'image')) {
    return [
      { action: 'what-is', label: 'What is this?', shown: t('What is this?'), icon: 'eye' },
      { action: 'explain', label: 'Explain simply', shown: t('Explain simply'), icon: 'sparkles' },
      { action: 'read-text', label: 'Read the text', shown: t('Read the text'), icon: 'text' }
    ]
  }
  return [
    { action: 'summarize', label: 'Summarize', shown: t('Summarize'), icon: 'list' },
    { action: 'key-points', label: 'Key points', shown: t('Key points'), icon: 'list-check' },
    { action: 'explain', label: 'Explain simply', shown: t('Explain simply'), icon: 'sparkles' }
  ]
}

/** What the page offer needs: the app the user is in, and whether this service can read pages. */
export interface PageOffer {
  app: AppInfo | null
  readsPages: boolean
}

/** The actions for everything in the tray. Several things together get Compare (the ↵ default) and friends. */
export function actionsForTray(captures: Capture[], files: FileAttachment[], home: HomeLanguage | null, page?: PageOffer): ActionItem[] {
  if (captures.length + files.length > 1 && captures.length > 0) {
    return [
      { action: 'compare', label: 'Compare these', shown: t('Compare these'), icon: 'balance-scale-left' },
      { action: 'summarize-all', label: 'Summarize all', shown: t('Summarize all'), icon: 'list' },
      { action: 'explain-each', label: 'Explain each', shown: t('Explain each'), icon: 'sparkles' }
    ]
  }
  if (captures.length === 1) return actionsFor(captures[0].context, home, captures[0].app)
  if (files.length) return actionsForFiles(files, home)
  return page?.readsPages && page.app?.url && !page.app.trimmed ? [{ action: 'read-page', label: 'Summarize this page', shown: t('Summarize this page'), icon: 'book-open-reader' }] : []
}

/** A tidy grid of action tiles under a capture. The first tile is the ↵ default and says so. */
export function QuickActions({
  items,
  disabled,
  onPick
}: {
  items: ActionItem[]
  disabled?: boolean
  onPick: (item: ActionItem) => void
}) {
  return (
    <div className="quick-actions">
      {items.map((a, i) =>
        a.tones ? (
          <ToneMenu
            key="tones"
            onPick={(action, label) => onPick({ action, label, icon: a.icon })}
            trigger={{
              className: 'action',
              content: (
                <>
                  <Icon name={a.icon} />
                  <span className="action__label">{a.shown ?? a.label}</span>
                </>
              )
            }}
          />
        ) : (
        <button key={a.action ?? `my-${a.label}`} className={`action${i === 0 ? ' action--default' : ''}`} disabled={disabled} onClick={() => onPick(a)}>
          <Icon name={a.icon} />
          <span className="action__label">{a.shown ?? a.label}</span>
          {i === 0 && <kbd className="action__key">↵</kbd>}
        </button>
        )
      )}
    </div>
  )
}
