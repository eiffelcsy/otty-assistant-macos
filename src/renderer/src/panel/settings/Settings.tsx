import { useEffect, useState } from 'react'
import type { ConnectionsState, KeepChats, MonthlyCap, PublicSettings, SettableKey, SettingsCounts, UsageReport } from '../../../../shared/types'
import type { PetMode } from '../../../../shared/ottyPet'
import { lookupsGoTo, serviceAt, serviceById } from '../../../../shared/services'
import { findRanges, parseQuery } from '../../../../shared/match'
import { MORNING_TIMES } from '../../../../shared/morning'
import { HOTKEYS, type HotkeySetting } from '../../../../shared/hotkeys'
import { TEXT_SIZES } from '../../../../shared/textSize'
import { t, uiLanguage, uiLocale } from '../../../../shared/i18n'
import { ZH } from '../../../../shared/zh'
import { PICTURE_PRESETS } from '../../../../shared/pictures'
import { connectionReady, ConnectionFields } from '../../components/ConnectionFields'
import { Icon } from '../../components/Icon'
import { prettyKey } from '../../lib/keys'
import { howTo } from './help'
import { careOn } from '../../../../shared/care'
import { Care } from './Care'
import { Connections } from './Connections'
import { Folders } from './Folders'
import { MyTiles } from './Tiles'
import { FeaturesSettings, type FeatureLinks } from '../../features/FeaturesSettings'
import { YourData } from './YourData'
import { readProgress } from '../../tour/progress'
import { parts } from '../../tour/steps'
import { TourPage } from '../../tour/TourPage'
import { ChoiceRow, CustomRow, Group, HoldButton, HoldRow, KeysRow, LinkRow, SwitchRow, ValueRow } from './rows'

/** D-93: Off, or the times main accepts, as the Mac writes them ("7:30 AM"). */
const nudgeOptions = () => [
  { value: 'off', label: t('Off') },
  { value: '1', label: t('The day before') },
  { value: '2', label: t('2 days before') },
  { value: '3', label: t('3 days before') }
]

const morningOptions = () => [
  { value: 'off', label: t('Off') },
  ...MORNING_TIMES.map((time) => {
    const [h, m] = time.split(':').map(Number)
    return { value: time, label: new Date(2026, 0, 1, h, m).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' }) }
  })
]

// Settings in six sections that apply as you go (D-61, docs/design/specs/02-settings.md). There's no Save button and
// no draft: each control saves itself through `setSetting`, and what main sends back is what's shown. Forgetting is
// always behind a hold, with the real count from main.

export type SectionId = 'you' | 'care' | 'tiles' | 'keys' | 'privacy' | 'links' | 'usage' | 'conn' | 'help' | 'features' | 'tour'

const SECTIONS: { id: SectionId; title: string; icon: string }[] = [
  { id: 'you', title: 'You & Otty', icon: 'paw' },
  { id: 'care', title: 'Look after me', icon: 'hand-holding-heart' },
  { id: 'tiles', title: 'My tiles', icon: 'apps' },
  { id: 'keys', title: 'Shortcuts', icon: 'keyboard' },
  { id: 'privacy', title: 'Privacy', icon: 'shield-check' },
  { id: 'links', title: 'Connections', icon: 'plug-connection' },
  { id: 'usage', title: 'Usage & limit', icon: 'stats' },
  { id: 'conn', title: 'Connection', icon: 'brain' },
  { id: 'tour', title: 'Show me around', icon: 'route' },
  { id: 'help', title: 'Help', icon: 'life-ring' },
  { id: 'features', title: 'Your features', icon: 'apps' }
]

/** Every row Find a setting can reach, with a few words people might use instead. */
const FINDABLE: { id: string; section: SectionId; title: string; words?: string }[] = [
  { id: 'tour', section: 'tour', title: 'Show me around', words: 'tour tutorial guide walkthrough learn features how' },
  { id: 'features', section: 'features', title: 'Your features', words: 'tool timer tracker build made for you' },
  { id: 'showBubble', section: 'you', title: 'Show the floating otter', words: 'bubble button' },
  { id: 'uiLanguage', section: 'you', title: 'Otty’s language', words: 'chinese english traditional 中文 繁體 語言 interface menus' },
  { id: 'textSize', section: 'you', title: 'Text size', words: 'bigger larger zoom font small read' },
  { id: 'petMode', section: 'you', title: 'Desktop pet', words: 'roam swim pool screen perch' },
  { id: 'petCaretPeek', section: 'you', title: 'Peek while I type', words: 'cursor caret typing peek' },
  { id: 'den', section: 'you', title: 'Otty’s den', words: 'keepsakes snacks shells story promises' },
  { id: 'morningNote', section: 'you', title: 'Morning note', words: 'morning brief day ahead calendar summary' },
  { id: 'deadlineNudge', section: 'you', title: 'Deadline nudge', words: 'canvas due homework assignment reminder' },
  { id: 'speaks', section: 'you', title: 'Let Otty say short things', words: 'speech bubble talk copied' },
  { id: 'notifyDone', section: 'you', title: 'Tell me when something is ready', words: 'notification alert' },
  { id: 'openAtLogin', section: 'you', title: 'Open Otty when I log in', words: 'startup launch restart' },
  { id: 'keepAwake', section: 'you', title: 'Keep my Mac awake while Otty works', words: 'sleep plugged power awake' },
  { id: 'homeLanguage', section: 'you', title: 'Help in my own language', words: 'chinese 中文 language' },
  { id: 'languageSwitch', section: 'you', title: 'Show the language switch', words: 'chinese 中文 language toggle button en' },
  { id: 'lookAfterMe', section: 'care', title: 'Look after me', words: 'wellbeing break water bed clash deadline nudge 照顧 提醒' },
  { id: 'tiles', section: 'tiles', title: 'Add a tile', words: 'button action prompt my own' },
  { id: 'askHotkey', section: 'keys', title: 'Ask Otty', words: 'hotkey shortcut key highlighted text' },
  { id: 'snapHotkey', section: 'keys', title: 'Snip part of the screen', words: 'hotkey shortcut screenshot' },
  { id: 'screenHotkey', section: 'keys', title: 'The whole screen', words: 'hotkey shortcut screenshot' },
  { id: 'talkHotkey', section: 'keys', title: 'Talk to Otty', words: 'voice speak microphone dictation hotkey shortcut' },
  { id: 'talkLanguage', section: 'keys', title: 'I talk in', words: 'voice speak cantonese english 廣東話' },
  { id: 'rememberChats', section: 'privacy', title: 'Remember my chats', words: 'history save' },
  { id: 'keepChats', section: 'privacy', title: 'Keep chats for', words: 'retention delete days' },
  { id: 'learn', section: 'privacy', title: 'Let Otty note things about me', words: 'memory learn' },
  { id: 'notebook', section: 'privacy', title: 'Open the Notebook', words: 'memory notes what otty knows' },
  { id: 'pointPicture', section: 'privacy', title: 'Let Otty look at a window to find a button', words: 'picture screenshot show me point' },
  { id: 'shareAppContext', section: 'privacy', title: 'Tell Otty which app I’m using', words: 'window title page address' },
  { id: 'sent', section: 'privacy', title: 'See what left my Mac', words: 'sent privacy log' },
  { id: 'changed', section: 'privacy', title: 'See what Otty changed', words: 'ledger undo' },
  { id: 'forgetChats', section: 'privacy', title: 'Forget all chats', words: 'delete clear' },
  { id: 'forgetNotes', section: 'privacy', title: 'Forget everything in the Notebook', words: 'memory delete clear' },
  { id: 'forgetPouch', section: 'privacy', title: 'Forget my Pouch', words: 'pebbles kept delete clear' },
  { id: 'backup', section: 'privacy', title: 'Back up', words: 'backup save copy passphrase 備份' },
  { id: 'restore', section: 'privacy', title: 'Restore a backup', words: 'backup move new mac 還原' },
  { id: 'export', section: 'privacy', title: 'Export as files', words: 'download markdown move take data 匯出' },
  { id: 'monthlyCap', section: 'usage', title: 'Set a monthly limit', words: 'cap budget cost' },
  { id: 'usage', section: 'usage', title: 'This month', words: 'questions cost usage' },
  { id: 'service', section: 'conn', title: 'Your service', words: 'api key model deepseek claude openai' },
  { id: 'bestModel', section: 'conn', title: 'Best model', words: 'harder work reports smarter' },
  { id: 'pictures', section: 'conn', title: 'Pictures', words: 'images painting who makes openai gemini draw' },
  { id: 'thinking', section: 'conn', title: 'Always think deeper', words: 'reasoning' },
  { id: 'folders', section: 'links', title: 'Folders', words: 'files downloads documents tidy trash' },
  { id: 'connections', section: 'links', title: 'Connections', words: 'calendar canvas notion google mcp connector app' },
  { id: 'addOwn', section: 'links', title: 'Add your own connection', words: 'mcp server custom connector address' },
  { id: 'apple', section: 'links', title: 'Apple Calendar and Reminders', words: 'eventkit' },
  { id: 'google', section: 'links', title: 'Google Calendar', words: 'gmail account' },
  { id: 'gmail', section: 'links', title: 'Gmail', words: 'google mail email draft' },
  { id: 'applemail', section: 'links', title: 'Apple Mail', words: 'email draft inbox' },
  { id: 'microsoft', section: 'links', title: 'Microsoft 365', words: 'outlook office mail calendar teams' },
  { id: 'slack', section: 'links', title: 'Slack', words: 'messages chat workspace' },
  { id: 'canvas', section: 'links', title: 'Canvas', words: 'school course assignment nus' },
  { id: 'notion', section: 'links', title: 'Notion', words: 'notes pages' },
  { id: 'diagnostics', section: 'help', title: 'Copy diagnostics', words: 'help support problem log' }
]

const KEEP: { value: KeepChats; label: string }[] = [
  { value: '30d', label: '30 days' },
  { value: '1y', label: '1 year' },
  { value: 'forever', label: 'Forever' }
]

const PET_MODES: { value: PetMode; label: string }[] = [
  { value: 'roam', label: 'Roam screen' },
  { value: 'pool', label: 'Stay in pool' },
  { value: 'quiet', label: 'Quiet' }
]

const nextMonth = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long' })
}

interface Props {
  /** D-55: how Your features opens one, or puts words in the message box. */
  features?: FeatureLinks
  settings: PublicSettings
  onSaved: (s: PublicSettings) => void
  /** The section on show, or null for the list. Kept by the panel so the health line can open one. */
  section: SectionId | null
  onSection: (s: SectionId | null) => void
  onOpenLogbook: (tab: 'sent' | 'changed') => void
  onOpenNotebook: () => void
  /** D-129: starts Show me around, at a stop or from the beginning. */
  onTour: (stopId?: string) => void
}

/** D-129: the tour's parts for these settings. */
export const tourParts = (s: PublicSettings) => parts({ den: s.den, chats: s.rememberChats, askKey: s.askHotkey, talkKey: s.talkHotkey })

/** The one-line summaries in the list, from the saved settings. */
function summary(id: SectionId, s: PublicSettings, usage: UsageReport | null, links: ConnectionsState | null): { text: string; warn?: boolean } {
  switch (id) {
    case 'you':
      return { text: [s.showBubble ? t('Otter on') : t('Otter off'), s.notifyDone ? t('notifications on') : t('notifications off'), ...(s.openAtLogin ? [t('opens at login')] : [])].join(' · ') }
    case 'care':
      return { text: careOn(s.lookAfterMe) ? t('On') : t('Off') }
    case 'tiles':
      return { text: s.myTiles.length ? s.myTiles.map((tile) => tile.name).join(' · ') : t('Your own one-tap questions') }
    case 'keys': {
      const taken = HOTKEYS.filter((k) => s.takenHotkeys.includes(s[k])).length
      return taken
        ? { text: taken === 1 ? t('1 shortcut needs a change') : t('{n} shortcuts need a change', { n: taken }), warn: true }
        : { text: t('{key} to ask about highlighted text', { key: prettyKey(s.askHotkey) }) }
    }
    case 'privacy': {
      const keep = KEEP.find((k) => k.value === s.keepChats)?.label ?? ''
      return { text: `${s.rememberChats ? t('Chats kept {time}', { time: t(keep).toLowerCase() }) : t('Chats not kept')} · ${s.learn ? t('notes on') : t('notes off')}` }
    }
    case 'links': {
      if (!links) return { text: '' }
      const need = links.connected.find((c) => c.status === 'needs-sign-in' || c.status === 'changed')
      if (need) return { text: t('{name} needs you', { name: need.label }), warn: true }
      const names = links.connected.map((c) => c.label)
      if (!names.length) return { text: t('None yet') }
      if (names.length === 1) return { text: t('{name} on', { name: names[0] }) }
      return { text: names.length === 2 ? t('{a} and {b} on', { a: names[0], b: names[1] }) : t('{name} and {n} more on', { name: names[0], n: names.length - 1 }) }
    }
    case 'usage': {
      if (!usage) return { text: '' }
      const n = usage.month.questions
      if (s.monthlyCap?.unit === 'questions') return { text: t('{n} of {limit} this month', { n: n.toLocaleString(uiLocale()), limit: s.monthlyCap.limit.toLocaleString(uiLocale()) }) }
      return { text: n === 1 ? t('1 question this month') : t('{n} questions this month', { n: n.toLocaleString(uiLocale()) }) }
    }
    case 'conn': {
      const service = t(serviceById(serviceAt(s.baseUrl)).label)
      return s.needsKey && !s.hasApiKey ? { text: t('{service} · needs a key', { service }), warn: true } : { text: `${service} · ${s.model}` }
    }
    case 'tour': {
      const all = tourParts(s)
      const n = readProgress(all).seen.length
      return { text: n === all.length ? t('All seen') : n ? t('{n} of {total} parts seen', { n, total: all.length }) : t('A tour of everything Otty does') }
    }
    case 'help':
      return { text: t('Diagnostics, shown before they’re copied') }
    case 'features':
      return { text: t('Small tools Otty built for you') }
  }
}

export function Settings({ settings, onSaved, section, onSection, onOpenLogbook, onOpenNotebook, features, onTour }: Props) {
  const [usage, setUsage] = useState<UsageReport | null>(null)
  const [query, setQuery] = useState('')
  /** "More shortcuts" is unfolded. */
  const [allKeys, setAllKeys] = useState(false)
  const [found, setFound] = useState<string | null>(null)
  const [saved, setSaved] = useState(0)
  const [failed, setFailed] = useState<SettableKey | null>(null)
  /** A shortcut just recorded that another app owns: the old one was put back. */
  const [clash, setClash] = useState<SettableKey | null>(null)
  /** D-80: a free shortcut for each taken one, asked of main; null when none works. */
  const [free, setFree] = useState<Partial<Record<HotkeySetting, string | null>>>({})
  useEffect(() => {
    for (const key of HOTKEYS) {
      if (settings.takenHotkeys.includes(settings[key])) void window.otty.suggestHotkey(key).then((accel) => setFree((f) => ({ ...f, [key]: accel })), () => {})
    }
  }, [settings])
  /** What a control shows while main saves it, so a switch moves at once and goes back if the save fails. */
  const [pending, setPending] = useState<Partial<PublicSettings>>({})
  /** D-54: the connections, for the list's summary and the Connections section. Never throws into the list. */
  const [links, setLinks] = useState<ConnectionsState | null>(null)
  useEffect(() => void window.otty.getUsage().then(setUsage), [])
  useEffect(() => void Promise.resolve().then(() => window.otty.connections()).then(setLinks, () => {}), [])
  const shown = { ...settings, ...pending }

  const save = async <K extends SettableKey>(key: K, value: PublicSettings[K]) => {
    setFailed(null)
    setPending((p) => ({ ...p, [key]: value }))
    const next = await window.otty.setSetting(key, value).catch(() => null)
    setPending(({ [key]: _gone, ...rest }) => rest)
    if (!next) return setFailed(key)
    onSaved(next)
    setSaved((n) => n + 1)
  }

  /** A new shortcut. If another app owns it, the old one goes back and the row says why. */
  const record = async (key: HotkeySetting, accel: string) => {
    const old = settings[key]
    setFailed(null)
    setClash(null)
    const next = await window.otty.setSetting(key, accel).catch(() => null)
    if (!next) return setFailed(key)
    if (!next.takenHotkeys.includes(accel)) {
      onSaved(next)
      return setSaved((n) => n + 1)
    }
    setClash(key)
    void window.otty.suggestHotkey(key).then((accel) => setFree((f) => ({ ...f, [key]: accel })), () => {})
    onSaved((await window.otty.setSetting(key, old).catch(() => null)) ?? next)
  }

  const open = (id: SectionId, row?: string) => {
    setFound(row ?? null)
    setQuery('')
    onSection(id)
  }

  if (!section) {
    const terms = parseQuery(query)
    const hits = terms.length ? FINDABLE.filter((f) => terms.every((term) => findRanges(`${f.title} ${ZH[f.title] ?? ''} ${f.words ?? ''}`, [term]).length)) : null
    return (
      <div className="settings">
        <label className="set-find">
          <Icon name="search" />
          <input
            placeholder={t('Find a setting')}
            aria-label={t('Find a setting')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && hits?.[0] && open(hits[0].section, hits[0].id)}
          />
        </label>
        <div className="set-group__box">
          {hits
            ? hits.map((h) => (
                <button key={h.id} className="set-row set-row--tap" onClick={() => open(h.section, h.id)}>
                  <span className="set-row__text">
                    <Marked text={t(h.title)} terms={terms} />
                    <span className="set-row__desc">{t(SECTIONS.find((s) => s.id === h.section)!.title)}</span>
                  </span>
                </button>
              ))
            : SECTIONS.map((s) => {
                const sum = summary(s.id, settings, usage, links)
                return (
                  <button key={s.id} className="set-row set-row--tap set-row--section" onClick={() => open(s.id)}>
                    <Icon name={s.icon} className="set-row__glyph" />
                    <span className="set-row__text">
                      <span className="set-row__title">{t(s.title)}</span>
                      <span className={`set-row__sum${sum.warn ? ' set-row__sum--warn' : ''}`}>{sum.text}</span>
                    </span>
                    <Icon name="angle-small-right" className="set-row__chevron" />
                  </button>
                )
              })}
          {hits?.length === 0 && <p className="set-none">{t('No setting matches “{query}”.', { query })}</p>}
        </div>
      </div>
    )
  }

  const row = (id: string) => ({ found: found === id, failed: failed === id, mark: id })
  // A shortcut that needs a change, or one that was searched for, is never folded away.
  const moreKeys = allKeys || (['snapHotkey', 'screenHotkey'] as const).some((k) => found === k || clash === k || settings.takenHotkeys.includes(settings[k]))
  // Once unfolded they stay, so a shortcut that was just put right doesn't vanish.
  if (moreKeys && !allKeys) setAllKeys(true)
  const title = t(SECTIONS.find((s) => s.id === section)!.title)
  return (
    <div className="settings">
      <div className="set-bar">
        <button className="icon-btn icon-btn--sm" title={t('All settings')} aria-label={t('All settings')} onClick={() => onSection(null)}>
          <Icon name="angle-small-left" />
        </button>
        <h2 className="set-bar__title">{title}</h2>
        <Saved key={saved} on={saved > 0} />
      </div>
      {section === 'care' && <Care shown={shown} save={save} />}
      {section === 'you' && (
        <>
          <Group label={t('Otty on your screen')}>
            <SwitchRow {...row('showBubble')} title={t('Show the floating otter')} description={t('Click it to open Otty. Right-click for Pause and more.')} on={shown.showBubble} onChange={(v) => void save('showBubble', v)} />
            <ChoiceRow
              {...row('petMode')}
              title={t('Desktop pet')}
              description={t('Let Otty swim around your screen and perch on windows, stay in the pool, or stay quiet.')}
              value={shown.petMode ?? 'roam'}
              options={PET_MODES.map((o) => ({ ...o, label: t(o.label) }))}
              onChange={(v) => void save('petMode', v)}
            />
            <SwitchRow
              {...row('petCaretPeek')}
              title={t('Peek while I type')}
              description={t('Otty can perch near your text cursor when you pause. Never reads what you type or password fields.')}
              disabled={!shown.showBubble || (shown.petMode ?? 'roam') !== 'roam'}
              on={Boolean(shown.petCaretPeek)}
              onChange={(v) => void save('petCaretPeek', v)}
            />
            <SwitchRow
              {...row('den')}
              title={t('Otty’s den')}
              description={t('A quiet place to play, with keepsakes and little promises. Kept on this Mac.')}
              on={shown.den}
              onChange={(v) => void save('den', v)}
            />
            {shown.den && <HoldRow title={t('Start the den again')} description={t('Clears keepsakes, snacks and promises.')} onDone={() => void window.otty.resetDen()} />}
            <SwitchRow
              {...row('speaks')}
              title={t('Let Otty say short things')}
              description={t('Like “Copied!” or “Reminder set”, over the floating otter, when the chat isn’t open.')}
              disabled={!shown.showBubble}
              on={shown.speaks}
              onChange={(v) => void save('speaks', v)}
            />
            <SwitchRow
              {...row('notifyDone')}
              title={t('Tell me when something is ready')}
              description={t('A Mac notification when something Otty looked into is done, or needs your OK.')}
              on={shown.notifyDone}
              onChange={(v) => void save('notifyDone', v)}
            />
            <ChoiceRow
              {...row('morningNote')}
              title={t('Morning note')}
              description={t('Each morning Otty plans your day with you: what matters most, why, and a first step. Your calendars, look-ups and what Otty knows about you go to your service to plan it; times and events are copied straight from your calendar.')}
              value={shown.morningNote ?? 'off'}
              options={morningOptions()}
              onChange={(v) => void save('morningNote', v === 'off' ? null : v)}
            />
            <ChoiceRow
              {...row('deadlineNudge')}
              title={t('Deadline nudge')}
              description={t('When something’s due on Canvas and not handed in, Otty brings it up once and offers to put free time aside for it. At most one a day, less often each time you say Not now, and never while Otty is paused or on Quiet. Connect Canvas in Connections first.')}
              value={String(shown.deadlineNudge ?? 'off')}
              options={nudgeOptions()}
              onChange={(v) => void save('deadlineNudge', v === 'off' ? null : Number(v))}
            />
            {Boolean(shown.quieted.deadline) && (
              <CustomRow title={t('You asked for less of these')}>
                <button className="btn btn--quiet btn--small" onClick={() => void save('quieted', {})}>
                  {t('Reset')}
                </button>
              </CustomRow>
            )}
            <SwitchRow
              {...row('openAtLogin')}
              title={t('Open Otty when I log in')}
              description={settings.canOpenAtLogin ? t('So things you asked Otty to check later still happen after a restart.') : t('Only in the installed app.')}
              disabled={!settings.canOpenAtLogin}
              on={shown.openAtLogin}
              onChange={(v) => void save('openAtLogin', v)}
            />
            <SwitchRow
              {...row('keepAwake')}
              title={t('Keep my Mac awake while Otty works')}
              description={t('Only when it’s plugged in, and only until the work is done. The screen can still turn off.')}
              on={shown.keepAwake}
              onChange={(v) => void save('keepAwake', v)}
            />
          </Group>
          <Group label={t('Reading')}>
            <ChoiceRow
              {...row('textSize')}
              title={t('Text size')}
              description={t('In Otty’s own windows. ⌘+ and ⌘− change it too.')}
              value={String(shown.textSize)}
              options={TEXT_SIZES.map((s, i) => ({ value: String(s), label: [t('Usual'), t('Large'), t('Largest')][i] }))}
              onChange={(v) => void save('textSize', Number(v))}
            />
          </Group>
          <Group label={t('Language')}>
            <ChoiceRow
              {...row('uiLanguage')}
              title={t('Otty’s language')}
              description={t('Menus, buttons and messages. Otty still answers in the language you write in.')}
              value={shown.uiLanguage}
              options={[
                { value: 'auto', label: t('Follow my Mac') },
                { value: 'en', label: 'English' },
                { value: 'zh-Hant', label: '繁體中文' }
              ]}
              onChange={(v) => void save('uiLanguage', v)}
            />
            <ChoiceRow
              {...row('homeLanguage')}
              title={t('Help in my own language')}
              description={t('For when a word or a step is easier in your own language. The app stays in English.')}
              value={shown.homeLanguage ?? 'none'}
              options={[
                { value: 'none', label: t('English only') },
                { value: 'zh-HK', label: '繁體中文（香港）' }
              ]}
              onChange={(v) => void save('homeLanguage', v === 'none' ? null : v)}
            />
            <SwitchRow
              {...row('languageSwitch')}
              title={t('Show the language switch')}
              description={shown.homeLanguage ? t('EN and 中 in the message box, to pick the language of the next answer.') : t('Choose a language above first.')}
              disabled={!shown.homeLanguage}
              on={!!shown.homeLanguage && (shown.languageSwitch ?? shown.homeUsed)}
              onChange={(v) => void save('languageSwitch', v)}
            />
          </Group>
        </>
      )}
      {section === 'features' && features && <FeaturesSettings links={features} />}
      {section === 'tiles' && <MyTiles tiles={shown.myTiles} save={(t) => void save('myTiles', t)} />}
      {section === 'keys' && (
        <Group label={t('Shortcuts')}>
          {(
            [
              ['askHotkey', t('Ask Otty'), t('Selected words, a part of the screen, or press it twice for all of it')],
              ['talkHotkey', t('Talk to Otty'), t('Hold it while you talk. Your Mac turns it into words, and you send them.')],
              ...(moreKeys
                ? ([
                    ['snapHotkey', t('Snip part of the screen'), undefined],
                    ['screenHotkey', t('The whole screen'), t('Includes everything on it, such as notifications and other windows. Nothing is sent until you ask.')]
                  ] as const)
                : [])
            ] as const
          ).map(([key, title, d]) => (
            <KeysRow
              key={key}
              {...row(key)}
              title={title}
              description={d}
              value={settings[key]}
              clash={clash === key || settings.takenHotkeys.includes(settings[key])}
              free={free[key]}
              onUse={(accel) => void record(key, accel)}
              onChange={(v) => void record(key, v)}
            />
          ))}
          {!moreKeys && (
            <button className="btn btn--quiet btn--small" onClick={() => setAllKeys(true)}>
              {t('More shortcuts')}
            </button>
          )}
          <ChoiceRow
            {...row('talkLanguage')}
            title={t('I talk in')}
            description={t('Made into words on this Mac, never sent away. For Cantonese, your Mac may need to download it first.')}
            value={shown.talkLanguage}
            options={[
              { value: 'en', label: 'English' },
              { value: 'yue', label: '廣東話' }
            ]}
            onChange={(v) => void save('talkLanguage', v)}
          />
        </Group>
      )}
      {section === 'privacy' && <Privacy shown={shown} settings={settings} row={row} save={save} onOpenLogbook={onOpenLogbook} onOpenNotebook={onOpenNotebook} />}
      {section === 'links' && <Folders />}
      {section === 'links' && links && <Connections state={links} onChange={setLinks} />}
      {section === 'usage' && <Usage usage={usage} cap={shown.monthlyCap} row={row} save={save} />}
      {section === 'conn' && <Conn settings={settings} shown={shown} row={row} save={save} onSaved={onSaved} />}
      {section === 'tour' && <TourPage parts={tourParts(settings)} onTour={onTour} />}
      {section === 'help' && <Help settings={settings} />}
    </div>
  )
}

/** "Saved", for a moment, each time something in the section is saved. Restarted by a new key. */
function Saved({ on }: { on: boolean }) {
  return (
    <span className={`set-saved${on ? ' set-saved--on' : ''}`} role="status">
      {on && (
        <>
          <Icon name="check" /> {t('Saved')}
        </>
      )}
    </span>
  )
}

function Marked({ text, terms }: { text: string; terms: string[] }) {
  const ranges = findRanges(text, terms)
  const parts: React.ReactNode[] = []
  let at = 0
  for (const [a, b] of ranges) {
    parts.push(text.slice(at, a), <b key={a}>{text.slice(a, b)}</b>)
    at = b
  }
  parts.push(text.slice(at))
  return <span className="set-row__title set-row__title--find">{parts}</span>
}

type Row = (id: string) => { found: boolean; failed: boolean; mark: string }
type Save = <K extends SettableKey>(key: K, value: PublicSettings[K]) => Promise<void>

/** What forgetting would cost, asked inline: the switch or choice only changes after the hold. */
function ForgetPrompt({ text, onForget, onKeep }: { text: string; onForget: () => void; onKeep: () => void }) {
  return (
    <div className="confirm-card ask ask--unusual set-prompt" role="group" aria-label={text}>
      <Icon name="triangle-warning" className="ask__glyph" />
      <div className="ask__body">
        <div className="ask__host">{text}</div>
        <div className="ask__sub">{t('This can’t be undone.')}</div>
        <div className="confirm-card__row">
          <HoldButton label={t('Hold to forget')} onDone={onForget} />
          <button className="btn btn--soft btn--small" onClick={onKeep}>
            {t('Keep them')}
          </button>
        </div>
      </div>
    </div>
  )
}

function Privacy({ shown, settings, row, save, onOpenLogbook, onOpenNotebook }: { shown: PublicSettings; settings: PublicSettings; row: Row; save: Save } & Pick<Props, 'onOpenLogbook' | 'onOpenNotebook'>) {
  const [counts, setCounts] = useState<SettingsCounts | null>(null)
  /** A change that would forget chats: the control moves at once, and the prompt shows once main's count is in. */
  const [asking, setAsking] = useState<({ kind: 'off' } | { kind: 'keep'; keep: KeepChats }) & { counted?: boolean } | null>(null)
  /** Asks first if `forgets` says the change would forget anything now; otherwise just saves it. */
  const askOr = (ask: { kind: 'off' } | { kind: 'keep'; keep: KeepChats }, forgets: (c: SettingsCounts) => number, go: () => Promise<void>) => {
    setAsking(ask)
    void fresh().then((c) => {
      if (forgets(c)) return setAsking({ ...ask, counted: true })
      setAsking(null)
      return go()
    })
  }
  /** Rows held to the end stay, saying Forgotten, after their count drops to nothing. */
  const [forgot, setForgot] = useState<{ chats?: boolean; notes?: boolean }>({})
  const chatsRow = Boolean(counts?.chats) || forgot.chats
  const notesRow = Boolean(counts?.notes || counts?.phrases) || forgot.notes
  /** D-77: the Pouch's hold is always here, disabled while nothing is kept. */
  const pouchCount = counts?.pebbles ?? 0
  /** The counts as they are now: the prompt must never be skipped because they hadn't arrived yet. */
  const fresh = () =>
    window.otty.settingsCounts().then((c) => {
      setCounts(c)
      return c
    })
  const refresh = () => void fresh()
  useEffect(refresh, [settings.rememberChats, settings.keepChats])
  const keepLabel = (k: KeepChats) => t(KEEP.find((x) => x.value === k)!.label).toLowerCase()
  return (
    <>
      <Group label={t('What Otty keeps')}>
        <SwitchRow
          {...row('rememberChats')}
          title={t('Remember my chats')}
          description={t('On this Mac only. Keeps the text Otty read from files, never the files or pictures.')}
          on={shown.rememberChats && asking?.kind !== 'off'}
          onChange={(on) => (on ? void save('rememberChats', true) : askOr({ kind: 'off' }, (c) => c.chats, () => save('rememberChats', false)))}
        />
        {asking?.kind === 'off' && asking.counted && (
          <ForgetPrompt text={counts?.chats === 1 ? t('Turn off and forget 1 chat?') : t('Turn off and forget {n} chats?', { n: (counts?.chats ?? 0).toLocaleString(uiLocale()) })} onKeep={() => setAsking(null)} onForget={() => (setAsking(null), void save('rememberChats', false))} />
        )}
        {shown.rememberChats && (
          <ChoiceRow
            {...row('keepChats')}
            title={t('Keep chats for')}
            description={t('Counted from a chat’s last message.')}
            value={asking?.kind === 'keep' ? asking.keep : shown.keepChats}
            options={KEEP.map((o) => ({ ...o, label: t(o.label) }))}
            onChange={(keep) => askOr({ kind: 'keep', keep }, (c) => c.olderThan[keep], () => save('keepChats', keep))}
          />
        )}
        {asking?.kind === 'keep' && asking.counted && (
          <ForgetPrompt
            text={counts?.olderThan[asking.keep] === 1
              ? t('Forget 1 chat older than {time}?', { time: keepLabel(asking.keep) })
              : t('Forget {n} chats older than {time}?', { n: (counts?.olderThan[asking.keep] ?? 0).toLocaleString(uiLocale()), time: keepLabel(asking.keep) })}
            onKeep={() => setAsking(null)}
            onForget={() => (setAsking(null), void save('keepChats', asking.keep))}
          />
        )}
        <SwitchRow {...row('learn')} title={t('Let Otty note things about me')} description={t('Every note shows under the answer with an Undo.')} on={shown.learn} onChange={(v) => void save('learn', v)} />
        <LinkRow {...row('notebook')} title={t('Open the Notebook')} onClick={onOpenNotebook} />
      </Group>
      <Group label={t('What goes with a question')}>
        <SwitchRow
          {...row('shareAppContext')}
          title={t('Tell Otty which app I’m using')}
          description={t('The app’s name, window title and page address (without anything after “?”).')}
          on={shown.shareAppContext}
          onChange={(v) => void save('shareAppContext', v)}
        />
        <SwitchRow
          {...row('pointPicture')}
          title={t('Let Otty look at a window to find a button')}
          description={t('Only when it can’t find it by name. Sends one picture of that window to your model.')}
          on={shown.pointPicture}
          onChange={(v) => void save('pointPicture', v)}
        />
      </Group>
      {settings.grants.length > 0 && (
        <Group label={t('Always allowed')}>
          {settings.grants.map((g) => (
            <ValueRow
              key={`${g.tool} ${g.host}`}
              title={g.host}
              description={g.tool === 'read_page' ? t('Otty reads pages here without asking, in chats and look-ups.') : t('Otty opens pages here in your browser without asking.')}
              value={
                <button className="btn btn--soft btn--small" aria-label={t('Ask again for {host}', { host: g.host })} onClick={() => void window.otty.removeGrant(g.tool, g.host)}>
                  {t('Ask again')}
                </button>
              }
            />
          ))}
        </Group>
      )}
      <Group label={t('What leaves your Mac')}>
        <ValueRow
          title={t('Web look-ups')}
          description={
            settings.readsPages
              ? [t(serviceById(serviceAt(settings.baseUrl)).webPrivacy), t('Look-ups can go to: {places}.', { places: lookupsGoTo(serviceAt(settings.baseUrl)) })].join(uiLanguage() === 'en' ? ' ' : '')
              : t('Nothing leaves this Mac.')
          }
        />
        {settings.picturesReady && settings.picturesService !== 'off' && settings.readsPages && (
          <ValueRow title={t('Pictures')} description={t('Your description of a picture goes to {service}.', { service: PICTURE_PRESETS[settings.picturesService].label })} />
        )}
        {settings.bestModel && settings.readsPages && (
          <ValueRow title={t('Harder work')} description={t('It also goes to {service}.', { service: t(serviceById(serviceAt(settings.bestModel.baseUrl)).label) })} />
        )}
        <LinkRow {...row('sent')} title={t('See what left my Mac')} onClick={() => onOpenLogbook('sent')} />
        <LinkRow {...row('changed')} title={t('See what Otty changed')} onClick={() => onOpenLogbook('changed')} />
      </Group>
      <YourData settings={settings} row={row} />
      <Group label={t('Can’t be undone')}>
          {chatsRow && (
            <HoldRow
              {...row('forgetChats')}
              title={t('Forget all chats')}
              description={counts?.chats === 1 ? t('1 chat. Your Pouch and calendar are kept.') : t('{n} chats. Your Pouch and calendar are kept.', { n: (counts?.chats ?? 0).toLocaleString(uiLocale()) })}
              onDone={() => (setForgot((f) => ({ ...f, chats: true })), void window.otty.clearChats().then(refresh))}
            />
          )}
          {notesRow && (
            <HoldRow
              {...row('forgetNotes')}
              title={t('Forget everything in the Notebook')}
              description={`${counts?.notes === 1 ? t('1 note.') : t('{n} notes.', { n: (counts?.notes ?? 0).toLocaleString(uiLocale()) })}${counts?.phrases ? ` ${t('Saved words: {n}.', { n: counts.phrases })}` : ''}`}
              onDone={() => (setForgot((f) => ({ ...f, notes: true })), void window.otty.clearMemories().then(refresh))}
            />
          )}
          <HoldRow
            {...row('forgetPouch')}
            title={t('Forget my Pouch')}
            description={pouchCount === 0 ? t('Nothing kept yet.') : pouchCount === 1 ? t('1 kept thing. Chats aren’t touched.') : t('{n} kept things. Chats aren’t touched.', { n: pouchCount.toLocaleString(uiLocale()) })}
            disabled={!pouchCount}
            onDone={() => void window.otty.forgetPouch().then(refresh)}
          />
        </Group>
    </>
  )
}

const DEFAULT_CAP: MonthlyCap = { unit: 'questions', limit: 300 }

/** Questions only: tokens mean nothing to most people. A saved token limit still works and reads as one. */
function Usage({ usage, cap, row, save }: { usage: UsageReport | null; cap: MonthlyCap | null; row: Row; save: Save }) {
  const [limit, setLimit] = useState(String(cap?.limit ?? DEFAULT_CAP.limit))
  if (!usage) return null
  const used = usage.month.questions
  const share = cap?.unit === 'questions' ? Math.min(1, used / cap.limit) : 0
  const commit = () => {
    const n = Math.max(1, Math.floor(Number(limit) || 1))
    setLimit(String(n))
    if (n !== cap?.limit) void save('monthlyCap', { unit: 'questions', limit: n })
  }
  return (
    <>
      <Group label={t('This month')}>
        <div className={`meter${row('usage').found ? ' set-row--found' : ''}`}>
          <div className="meter__top">
            <span className="meter__count">{used.toLocaleString(uiLocale())}</span>
            <span className="meter__unit">{used === 1 ? t('question') : t('questions')}</span>
            {cap?.unit === 'questions' && <span className="meter__limit">{t('of {limit}', { limit: cap.limit.toLocaleString(uiLocale()) })}</span>}
          </div>
          {cap?.unit === 'questions' && (
            <div className="meter__bar" role="meter" aria-label={t('Used this month')} aria-valuemin={0} aria-valuemax={cap.limit} aria-valuenow={used}>
              <span className={share >= 0.8 ? 'meter__fill meter__fill--near' : 'meter__fill'} style={{ width: `${share * 100}%` }} />
            </div>
          )}
          <p className="meter__note">
            {usage.jobs || usage.searches || usage.pages
              ? `${t('In the last {days} days, also {looks} on its own, {searches} and {pages}.', {
                  days: usage.days,
                  looks: usage.jobs === 1 ? t('1 look-up') : t('{n} look-ups', { n: usage.jobs.toLocaleString(uiLocale()) }),
                  searches: usage.searches === 1 ? t('1 search') : t('{n} searches', { n: usage.searches.toLocaleString(uiLocale()) }),
                  pages: usage.pages === 1 ? t('1 page') : t('{n} pages', { n: usage.pages.toLocaleString(uiLocale()) })
                })} `
              : ''}
            {t('Resets on {date}.', { date: nextMonth() })}
          </p>
        </div>
        {usage.usageUrl && <LinkRow title={t('See what it cost on {service}', { service: usage.service })} out onClick={() => void window.otty.openExternal(usage.usageUrl!)} />}
      </Group>
      <Group label={t('Monthly limit')}>
        <SwitchRow
          {...row('monthlyCap')}
          title={t('Set a monthly limit')}
          description={t('Past it, Otty asks before starting anything on its own. Your own questions always go through.')}
          on={Boolean(cap)}
          onChange={(on) => void save('monthlyCap', on ? { ...DEFAULT_CAP, limit: Math.max(1, Number(limit) || DEFAULT_CAP.limit) } : null)}
        />
        {cap?.unit === 'questions' && (
          <CustomRow title={t('Limit')}>
            <span className="limit">
              <input className="field limit__field" inputMode="numeric" aria-label={t('Limit')} value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
              <span>{t('questions a month')}</span>
            </span>
          </CustomRow>
        )}
        {cap?.unit === 'tokens' && (
          <CustomRow title={t('{n} tokens a month', { n: cap.limit.toLocaleString(uiLocale()) })}>
            <button className="btn btn--soft btn--small" onClick={() => void save('monthlyCap', DEFAULT_CAP)}>
              {t('Count questions instead')}
            </button>
          </CustomRow>
        )}
      </Group>
    </>
  )
}

/** The one place with an explicit button: a key is saved only once it's been checked. */
function Conn({ settings, shown, row, save, onSaved }: { settings: PublicSettings; shown: PublicSettings; row: Row; save: Save; onSaved: (s: PublicSettings) => void }) {
  const broken = settings.needsKey && !settings.hasApiKey
  const [open, setOpen] = useState(broken)
  const [form, setForm] = useState({ baseUrl: settings.baseUrl, model: settings.model, apiFormat: settings.apiFormat })
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const service = serviceById(serviceAt(settings.baseUrl))
  const check = async () => {
    setChecking(true)
    const s = await window.otty.saveSettings({ ...form, ...(key.trim() ? { apiKey: key.trim() } : {}) })
    setKey('')
    onSaved(s)
    setStatus(await window.otty.testConnection())
    setChecking(false)
  }
  return (
    <>
      <Group label={t('Your service')}>
        <ValueRow
          {...row('service')}
          title={t(service.label)}
          description={!settings.needsKey ? t('Runs on this Mac, with no key.') : settings.hasApiKey ? t('Key in your Mac’s Keychain.') : t('No key saved yet.')}
          value={status ? (status.ok ? t('Connected') : t('Not working')) : undefined}
        />
        <button className="set-row set-row--tap" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="set-row__text">
            <span className="set-row__title">{t('Change service or key')}</span>
          </span>
          <Icon name={open ? 'angle-small-up' : 'angle-small-down'} className="set-row__chevron" />
        </button>
        {open && (
          <div className="set-conn">
            <ConnectionFields value={form} onChange={(c) => setForm((f) => ({ ...f, ...c }))} apiKey={key} onKey={setKey} savedKeys={settings.savedKeys} keychain={settings.keychain} />
            <button className="btn btn--primary" disabled={checking || !connectionReady(form)} onClick={() => void check()}>
              {checking ? t('Checking…') : t('Check and save')}
            </button>
            {status && <div className={status.ok ? 'ok-card' : 'error-card'}>{status.message}</div>}
          </div>
        )}
        <SwitchRow {...row('thinking')} title={t('Always think deeper')} description={t('Slower, and uses more of your plan, but better on hard questions.')} on={shown.thinking} onChange={(v) => void save('thinking', v)} />
      </Group>
      <BestModelGroup settings={settings} {...row('bestModel')} onSaved={onSaved} />
      <PicturesGroup settings={settings} shown={shown} row={row} save={save} onSaved={onSaved} />
    </>
  )
}

/** D-25: an optional second model for harder work. Saved by its own button, with its key if one is typed. */
function BestModelGroup({ settings, onSaved, found, failed }: { settings: PublicSettings; onSaved: (s: PublicSettings) => void; found: boolean; failed: boolean }) {
  const best = settings.bestModel
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(best ?? { baseUrl: settings.baseUrl, model: settings.model, apiFormat: settings.apiFormat })
  const [key, setKey] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  // With a model on this Mac nothing may leave it, so one online would never be asked.
  const local = !settings.readsPages
  const service = best && serviceById(serviceAt(best.baseUrl))
  const keyless = service?.needsKey && !settings.savedKeys.includes(service.id)
  const save = async (bestModel: PublicSettings['bestModel']) => {
    setSaveFailed(false)
    const next = await window.otty.saveSettings({ bestModel, ...(bestModel && key.trim() ? { bestApiKey: key.trim() } : {}) }).catch(() => null)
    if (!next) return setSaveFailed(true)
    onSaved(next)
    setKey('')
    setOpen(false)
  }
  return (
    <Group label={t('For harder work')}>
      <button
        className={`set-row set-row--tap best-row${found ? ' set-row--found' : ''}`}
        aria-expanded={open && !local}
        disabled={local}
        onClick={() => setOpen(!open)}
      >
        <span className="set-row__text">
          <span className="set-row__title">{t('Best model')}</span>
          <span className="set-row__desc">
            {local
              ? t('Your model runs on this Mac, so nothing may leave it.')
              : keyless
                ? t('No key saved for it yet, so the usual one answers.')
                : t('For reports, documents and checking. Leave it as the same to keep costs down.')}
          </span>
          <span className="set-row__sum">{service && !local ? `${t(service.label)} · ${best.model}` : t('Same as above')}</span>
        </span>
        {!local && <Icon name={open ? 'angle-small-up' : 'angle-small-down'} className="set-row__chevron" />}
      </button>
      {(failed || saveFailed) && <p className="hint hint--warn set-conn">{t('That didn’t save. Try again.')}</p>}
      {open && !local && (
        <div className="set-conn">
          <ConnectionFields group="best-service" value={form} onChange={(c) => setForm((f) => ({ ...f, ...c }))} apiKey={key} onKey={setKey} savedKeys={settings.savedKeys} keychain={settings.keychain} />
          <button className="btn btn--primary" disabled={!connectionReady(form)} onClick={() => void save(form)}>
            {t('Save')}
          </button>
          {best && (
            <button className="btn btn--quiet" onClick={() => void save(null)}>
              {t('Same as above')}
            </button>
          )}
        </div>
      )}
    </Group>
  )
}

/** D-120: who makes pictures. Each control saves as it changes; the key has its own button. */
function PicturesGroup({ settings, shown, row, save, onSaved }: { settings: PublicSettings; shown: PublicSettings; row: Row; save: Save; onSaved: (s: PublicSettings) => void }) {
  const service = shown.picturesService
  const preset = service === 'off' ? null : PICTURE_PRESETS[service]
  const shared = service === 'openai' && settings.savedKeys.includes('openai')
  const [key, setKey] = useState('')
  const saveKey = async () => {
    const next = await window.otty.savePictureKey(key.trim()).catch(() => null)
    if (!next) return
    setKey('')
    onSaved(next)
  }
  return (
    <Group label={t('Pictures')}>
      <ChoiceRow
        {...row('pictures')}
        title={t('Who makes pictures')}
        description={settings.readsPages ? t('When you ask for a picture, your description goes to them, and they may charge for each one.') : t('Your model runs on this Mac, so no picture can be made.')}
        value={service}
        options={[
          { value: 'off', label: t('Off') },
          { value: 'openai', label: PICTURE_PRESETS.openai.label },
          { value: 'gemini', label: PICTURE_PRESETS.gemini.label },
          { value: 'custom', label: t('My own address') }
        ]}
        onChange={(v) => void save('picturesService', v)}
      />
      {preset && (
        <div className="set-conn">
          {service === 'custom' && <TextSetting label={t('Address')} placeholder="https://example.com/v1" value={shown.picturesAddress} onSave={(v) => void save('picturesAddress', v)} />}
          <TextSetting key={service} label={t('Model')} placeholder={preset.model} value={shown.picturesModel || preset.model} onSave={(v) => void save('picturesModel', v === preset.model ? '' : v)} />
          {shared ? (
            <p className="hint">{t('Uses your OpenAI key.')}</p>
          ) : (
            <>
              <label className="label">
                {t('Key')}
                <input className="field" type="password" autoComplete="off" value={key} placeholder={settings.picturesReady && service !== 'custom' ? t('Key saved') : ''} onChange={(e) => setKey(e.target.value)} />
              </label>
              <button className="btn btn--primary btn--small" disabled={!key.trim() || !settings.keychain} onClick={() => void saveKey()}>
                {t('Save key')}
              </button>
              {!settings.keychain && <p className="hint hint--warn">{t('Your Keychain isn’t available, so a key can’t be saved.')}</p>}
            </>
          )}
        </div>
      )}
    </Group>
  )
}

/** A text field saved when left, or on Enter. */
function TextSetting({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value)
  const commit = () => text.trim() !== value && onSave(text.trim())
  return (
    <label className="label">
      {label}
      <input className="field" value={text} placeholder={placeholder} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  )
}

/** D-79: Settings › Help. Answers, feedback to the owner, and the logs; D-50's Copy diagnostics stays as it was. */
function Help({ settings }: { settings: PublicSettings }) {
  const [report, setReport] = useState<string | null>(null)
  const [copied, setCopied] = useState<boolean | 'failed'>(false)
  const [sheet, setSheet] = useState(false)
  return (
    <>
      <Group label={t('How do I…')}>
        {howTo(settings).map((h) => (
          <HowTo key={h.question} {...h} />
        ))}
      </Group>
      <Group label={t('Tell us')}>
        <button className="set-row set-row--tap" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
          <span className="set-row__text">
            <span className="set-row__title">{t('Send feedback')}</span>
            <span className="set-row__desc">{t('Your words, and the last day’s log if you choose. Shown before anything is copied.')}</span>
          </span>
          <Icon name={sheet ? 'angle-small-up' : 'angle-small-right'} className="set-row__chevron" />
        </button>
        {sheet && <Feedback />}
        <LinkRow title={t('Copy diagnostics')} description={t('Shown in full before anything is copied. Never your chats or keys.')} onClick={() => void window.otty.getDiagnostics().then(setReport)} />
        {report !== null && (
          <div className="set-conn">
            <pre className="diagnostics" aria-label={t('Diagnostics')}>
              {report}
            </pre>
            <button className="btn btn--soft btn--small" onClick={() => void window.otty.copyText(report).then(() => setCopied(true), () => setCopied('failed'))}>
              <Icon name="copy" /> {copied === 'failed' ? t('Couldn’t copy, try again') : copied ? t('Copied') : t('Copy this')}
            </button>
          </div>
        )}
        <LinkRow title={t('Open the log folder')} description={t('Otty’s log, with nothing of your chats in it.')} onClick={() => void window.otty.openLogFolder()} />
      </Group>
    </>
  )
}

/** One of the "How do I…" rows: a click unfolds its short answer in place. */
function HowTo({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="set-row set-row--tap" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="set-row__text">
          <span className="set-row__title">{question}</span>
        </span>
        <Icon name={open ? 'angle-small-up' : 'angle-small-down'} className="set-row__chevron" />
      </button>
      {open && (
        <div className="set-conn">
          <p>{answer}</p>
        </div>
      )}
    </>
  )
}

/**
 * D-79: the feedback sheet. The preview with the log appears only once the box is ticked, and it's the same text Send
 * copies. Send opens a pre-filled email when the build has an address; otherwise the button copies.
 */
function Feedback() {
  const [note, setNote] = useState('')
  const [withLog, setWithLog] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [done, setDone] = useState<'mailed' | 'copied' | 'failed' | null>(null)
  useEffect(() => {
    let live = true
    void window.otty.feedbackPreview(note, withLog).then(
      (p) => {
        if (!live) return
        setEmail(p.email)
        setPreview(withLog ? p.text : null)
      },
      () => {}
    )
    return () => {
      live = false
    }
  }, [note, withLog])
  const send = () => {
    setDone(null)
    void window.otty.sendFeedback(note, withLog).then(
      ({ mailed }) => setDone(mailed ? 'mailed' : 'copied'),
      () => setDone('failed')
    )
  }
  return (
    <div className="set-conn">
      <label>
        <span className="set-row__title">{t('What happened, or what you’d like')}</span>
        <textarea className="field" value={note} maxLength={4000} rows={5} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={withLog} onChange={(e) => setWithLog(e.target.checked)} /> {t('Attach the last day’s log')}
      </label>
      {preview !== null && (
        <pre className="diagnostics" aria-label={t('What will be sent')}>
          {preview}
        </pre>
      )}
      <button className="btn btn--primary" disabled={!note.trim()} onClick={send}>
        {email ? t('Send') : t('Copy it')}
      </button>
      {done === 'mailed' && <p>{t('Your note is on the clipboard too. Paste it into the email if the log didn’t fit.')}</p>}
      {done === 'copied' && <p>{t('Copied. Send it to the person who gave you Otty.')}</p>}
      {done === 'failed' && <p>{t('Couldn’t copy, try again')}</p>}
    </div>
  )
}

