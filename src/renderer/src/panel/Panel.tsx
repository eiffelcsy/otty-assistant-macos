import { suggestionsFor } from '../../../shared/suggestions'
import { HealthBanner } from './HealthBanner'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { T, ebb, glide } from '../lib/motion'
import type { AnswerLanguage, AppInfo, Capture, EditDraft, LogView, Memory, PanelOpenPayload, PendingFile, PermissionKind, PublicSettings, WindowGlide, WindowState } from '../../../shared/types'
import { addCapture, MAX_CAPTURES } from '../../../shared/captures'
import { FileList, FileTray } from '../components/FileChips'
import { CoveOtty } from '../components/Cove'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'
import { LanguagePill } from '../components/LanguagePill'
import { MessageBox } from '../components/MessageBox'
import { ownWriting, ToneMenu } from '../components/ToneMenu'
import { useDraft } from '../lib/useDraft'
import { actionsForTray, QuickActions, withMyTiles, type ActionItem } from '../components/QuickActions'
import { againOffer } from '../lib/again'
import { prettyKey } from '../lib/keys'
import { useAttachments } from '../lib/useAttachments'
import { useChat, type UiMessage } from '../lib/useChat'
import { serviceAt, serviceById } from '../../../shared/services'
import { t } from '../../../shared/i18n'
import { AskContext, HomeContext } from './Markdown'
import { Logbook } from './logbook/Logbook'
import { WorkStrip } from './WorkCard'
import { liveWork, useWork, WorkContext } from '../lib/useWork'
import { History } from './History'
import { AppTag, AssistantMessage, CaptureList, Added, HiddenLine, sourceFor, UserText } from './Messages'
import { FindBar } from './FindBar'
import { Onboarding } from './Onboarding'
import { Settings, tourParts, type SectionId } from './settings/Settings'
import { Tour } from '../tour/Tour'
import type { Stop } from '../tour/steps'
import { Notebook } from './Notebook'
import { Den } from '../den/Den'
import { Home } from '../home/Home'
import { Plans } from '../plans/Plans'
import { Frame, needYou, useWidth, type Place } from '../frame/Frame'
import { bandFor, columns } from '../frame/bands'
import { Calendar } from '../calendar/Calendar'
import { Pouch } from '../pouch/Pouch'
import { DocPage } from '../docs/DocPage'
import { DocsContext } from '../docs/context'
import { FeatureAsk } from '../features/context'
import { FeaturePage } from '../features/FeaturePage'
import { useFeatures } from '../features/useFeatures'
import { loadSides, saveSides, toggleSides, type Sides } from '../frame/sides'

type View = 'home' | 'chat' | 'settings' | 'onboarding' | 'history' | 'logbook' | 'notebook' | 'calendar' | 'plans' | 'pouch' | 'den' | 'doc' | `feature:${string}`
const VIEWS: readonly View[] = ['home', 'chat', 'settings', 'onboarding', 'history', 'logbook', 'notebook', 'calendar', 'plans', 'pouch', 'den']
/** The screen this window showed before Refresh Otty reloaded it (sessionStorage lasts a reload, not a quit). */
const SHOWN_KEY = 'otty.shown'
function shownBefore(): View {
  try {
    const v = sessionStorage.getItem(SHOWN_KEY)
    return VIEWS.includes(v as View) || v?.startsWith('feature:') ? (v as View) : 'chat'
  } catch {
    return 'chat'
  }
}

const notices = (): Record<string, { title: string; body: string; kind?: PermissionKind }> => ({
  'needs-accessibility': {
    title: t('Otty needs a little permission'),
    body: t('To read the text you highlight, macOS needs you to let Otty use “Accessibility”. It only copies what you highlight, when you ask.'),
    kind: 'accessibility'
  },
  'ask-screen': {
    title: t('Let Otty see your snips'),
    body: t('macOS asks first. Turn Otty on under “Screen & System Audio Recording”, then reopen Otty. Otty only looks at what you snip, when you snip it.'),
    kind: 'screen'
  },
  'needs-screen': {
    title: t('Otty can only see your wallpaper'),
    // Ad-hoc builds lose the grant on every update while Settings still shows Otty on (macOS ties it to the exact build).
    body: t('Turn Otty on under “Screen & System Audio Recording” (the top list, not “System Audio Recording Only”), then reopen Otty. If Otty is already on there, select it, remove it with −, and add it again.'),
    kind: 'screen'
  },
  'snip-mac-only': {
    title: t('Snipping works on macOS'),
    body: t('Screen snips use the Mac’s built-in snipping tool.')
  },
  reattach: {
    title: t('Attach your files again'),
    body: t('Files aren’t kept with a question, so add them again with the paperclip if this one needs them.')
  },
  'tray-full': {
    title: t('Otty can look at {n} things at once', { n: MAX_CAPTURES }),
    body: t('Remove one with its ✕ to add another, or ask about these first.')
  },
  // D-98. The words are made on the Mac, and only the user sends them.
  talking: {
    title: t('Listening…'),
    body: t('Keep holding the keys while you talk. When you let go, your words go in the box for you to check and send. Your voice stays on this Mac.')
  },
  'talk-nothing': {
    title: t('I didn’t catch that'),
    body: t('Hold the keys down, talk, then let go.')
  },
  'talk-no-mic': {
    title: t('Otty can’t hear you yet'),
    body: t('Turn Otty on under “Microphone”. Otty only listens while you hold the keys.'),
    kind: 'microphone'
  },
  'talk-no-speech': {
    title: t('Otty can’t turn talking into words yet'),
    body: t('Turn Otty on under “Speech Recognition”. The words are made on this Mac.'),
    kind: 'speech'
  },
  'talk-no-language': {
    title: t('Your Mac doesn’t know that language yet'),
    body: t('Turn on Dictation under Keyboard, add the language there, and give your Mac a few minutes to download it. Otty won’t send your voice away to do it.'),
    kind: 'dictation'
  },
  'talk-failed': {
    title: t('Listening didn’t work'),
    body: t('Try again in a moment, or type instead.')
  }
})

const titles = (): Partial<Record<string, string>> => ({
  home: t('Home'),
  history: t('Chats'),
  logbook: t('Logbook'),
  settings: t('Settings'),
  notebook: t('Notebook'),
  calendar: t('Calendar'),
  plans: t('Plans'),
  pouch: t('Pouch'),
  den: t('Den')
})

/** Once the window is at the glide's size and a frame has been drawn there, tell main (and then go on). */
/**
 * Once the window is at the glide's size, `sized` lays the panel out for it; once that's been drawn (two frames, and
 * one more to be sure it's on screen), tell main, then `then`. Nothing is laid out for a size the window isn't yet.
 */
function whenDrawn(g: WindowGlide, sized: () => void, then: () => void): void {
  const start = performance.now()
  const frame = (f: () => void) => requestAnimationFrame(() => f())
  const check = () => {
    const ok = window.innerWidth === g.width && window.innerHeight === g.height
    if (!ok && performance.now() - start < 500) return frame(check)
    sized()
    frame(() => frame(() => frame(() => (window.otty.windowGlideReady(), then()))))
  }
  check()
}

export function Panel() {
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [view, setView] = useState<View>(shownBefore)
  const [firstTip, setFirstTip] = useState(false)
  useEffect(() => {
    try {
      sessionStorage.setItem(SHOWN_KEY, view)
    } catch {
      // A layout convenience: without storage, a refresh opens on the chat.
    }
  }, [view])
  /** Where Back goes: the pages pushed on top of a root screen (Spec 05). Layout, so it lives here, not in main. */
  const [stack, setStack] = useState<View[]>([])
  /** The side columns' sizes and folds (Spec 09): this window's layout, kept in its localStorage. */
  const [sides, setSidesState] = useState<Sides>(loadSides)
  const setSides = (next: Sides) => {
    setSidesState(next)
    saveSides(next)
  }
  /** What the sidebar button needs, for the keys and the app menu, which are set up once. */
  const sideRef = useRef({ width: 0, hasList: false })
  const flipSides = () =>
    setSidesState((s) => {
      const next = toggleSides(sideRef.current.width, sideRef.current.hasList, s)
      saveSides(next)
      return next
    })
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null)
  /** Floating or roomy (D-65), from main; the content dims while the window moves between them. */
  const [roomy, setRoomy] = useState(false)
  /** Moving between states (Spec 06): nothing frosts or eases while the panel grows. */
  const [moving, setMoving] = useState(false)
  const width = useWidth(frameEl)
  // The sidebar button's facts for the keys and the app menu, kept after each render (refs aren't touched in render).
  useEffect(() => {
    sideRef.current = { width, hasList: Boolean(settings?.rememberChats) && columns(width, true).list && (view === 'chat' || view === 'history') }
  })
  /** D-118: the document whose page is pushed, and where its header's title and actions are drawn. */
  const [docId, setDocId] = useState('')
  const [docTitle, setDocTitle] = useState<HTMLElement | null>(null)
  const [docActions, setDocActions] = useState<HTMLElement | null>(null)
  /** The Settings section on show; null is the list of sections. */
  const [settingsAt, setSettingsAt] = useState<SectionId | null>(null)
  /** D-129: the stop Show me around is on; null while it isn't running. */
  const [tourStop, setTourStop] = useState<string | null>(null)
  /** Which Logbook view to open on; the header button opens Everything. */
  const [logView, setLogView] = useState<LogView>('all')
  /** Home's phrasebook widget opens the Notebook straight into practice. */
  const [practise, setPractise] = useState(false)
  /** An entry to open the Logbook on, from Home (D-66). */
  const [logEntry, setLogEntry] = useState<string | undefined>()
  /** Home's own box: sending starts a new chat (Spec 06). */
  const [homeInput, setHomeInput] = useState('')
  /** How many things need the user, from the Logbook's own Needs you view, so the dot and the view can't disagree. */
  const [needsYou, setNeedsYou] = useState(0)
  /** The capture tray: highlights and snips waiting to be asked about, each with its own app. */
  const [captures, setCaptures] = useState<Capture[]>([])
  /** The app the user was in, for a question without captures. */
  const [app, setApp] = useState<AppInfo | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [searchFocus, setSearchFocus] = useState(0)
  /** Find in this chat: null when the bar is closed, otherwise bumped to refocus it. */
  const [finding, setFinding] = useState<number | null>(null)
  const findingRef = useRef(finding)
  findingRef.current = finding
  /** Bumped to scroll Settings to what Otty knows. */
  const { messages, busy, setBusy, waitingFirstToken, focusId, learn, draft } = useChat(() => {
    setCaptures([])
    setApp(null)
    setNotice(null)
  })
  // D-87: look-ups this chat started, drawn as work cards in its answers and as the strip over the message box.
  const workItems = useWork()
  const strip = liveWork(
    workItems,
    messages.flatMap((m) => (m.role === 'assistant' ? (m.jobs ?? []).map((j) => j.id) : []))
  )
  const stripKey = strip.map((i) => i.id).join(' ')
  const [cardOnScreen, setCardOnScreen] = useState(false)
  useEffect(() => {
    const chat = scrollRef.current
    const first = stripKey.split(' ')[0]
    const card = first && chat?.querySelector(`[data-work-id="${CSS.escape(first)}"]`)
    if (!card || typeof IntersectionObserver === 'undefined') return setCardOnScreen(false)
    const seen = new IntersectionObserver(([e]) => setCardOnScreen(e.isIntersecting), { root: chat })
    seen.observe(card)
    return () => seen.disconnect()
  }, [stripKey, messages])
  const att = useAttachments()
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const [input, setInput] = useState('')
  /** The pill's choice for the next message only. */
  const [pick, setPick] = useState<AnswerLanguage | undefined>()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const lastAnswerId = [...messages].reverse().find((m) => m.role === 'assistant')?.id

  /** Edit question (D-36): the question and its captures back in the box, ready to change and send. */
  const editQuestion = (draft: EditDraft) => {
    setInput(draft.text)
    setCaptures(draft.captures)
    setNotice(draft.files.length ? 'reattach' : null)
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0)
  }
  const scrollRef = useRef<HTMLDivElement>(null)
  /** The goal open in Plans (D-110). */
  const [goalId, setGoalId] = useState<string | null>(null)
  const [teaching, setTeaching] = useState(false)
  const taught = useCallback(() => setTeaching(false), [])

  /** A root screen, from the screen menu, the nav or ⌘1–⌘4: nothing to go back to. */
  const go = (to: Place) => {
    const v: View = to === 'chats' ? 'history' : to
    if (v === 'settings') setSettingsAt(null)
    if (v === 'logbook') setLogView('all')
    if (v === 'plans') setGoalId(null)
    // Chats is a page over the chat, so Back returns to the chat.
    setStack(v === 'history' ? ['chat'] : [])
    setView(v)
  }
  /** A page on top of where the user is; Back (⌘[) returns there. */
  const push = (v: View) => {
    if (v === view) return
    setStack((s) => [...s, view])
    setView(v)
  }
  const back = () => {
    if (view === 'settings' && settingsAt) return setSettingsAt(null)
    if (view === 'plans' && goalId) return setGoalId(null)
    setView(stack.at(-1) ?? 'chat')
    setStack(stack.slice(0, -1))
  }
  const openDoc = useCallback(
    (id: string) => {
      setDocId(id)
      push('doc')
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- push only depends on the view
    [view]
  )
  const [features] = useFeatures()
  const made = useMemo(() => features?.filter((f) => f.state !== 'draft' && f.state !== 'off') ?? [], [features])
  /** D-55: words put in the message box for the user to finish and send; nothing is sent. */
  const askFeature = (words: string) => {
    go('chat')
    setInput(words)
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50)
  }
  /** D-129: the tour opens screens and Settings sections, and nothing else. */
  const tourGo = ({ place, section }: Stop['at']) => {
    go(place)
    if (section) setSettingsAt(section)
  }
  const openSettings = (section: SectionId | null) => {
    push('settings')
    setSettingsAt(section)
  }
  const navRef = useRef({ go, back, newChat: () => {}, attach: () => {}, help: () => {}, feed: (_files: PendingFile[]) => {} })
  const roomyRef = useRef(roomy)
  useEffect(() => {
    roomyRef.current = roomy
  }, [roomy])
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const capturesRef = useRef(captures)
  capturesRef.current = captures

  useEffect(() => {
    window.otty.getSettings().then((s) => {
      setSettings(s)
      if (!s.onboarded) setView('onboarding')
    })
    return window.otty.onSettings(setSettings)
  }, [])

  useEffect(() => {
    // Main says the state on every load too: only a change is a move, and only a move fades the content out.
    let was: WindowState | null = null
    return window.otty.onWindowState((state) => {
      setRoomy(state === 'roomy')
      if (was && was !== state) setMoving(true)
      was = state
    })
  }, [])
  // Draws the move (Spec 06): main says where the window was and where it's going inside one window covering both, and
  // the panel grows from one place to the other there, its content reflowing as it goes, like a Mac window. It's placed
  // straight on the element (not through a render) before the window grows, and every step is answered once it's drawn
  // at the window's new size, so main can show the window again. Without `from`, the move has landed.
  useEffect(() => {
    let grow: Animation | null = null
    return window.otty.onWindowGlide((g) => {
      const el = frameEl
      if (!el) return window.otty.windowGlideReady()
      // The running animation holds the panel's place: it's let go only together with that place (a bare absolute
      // panel shrinks to fit at the window's top left).
      if (g.blank) {
        // Before a jump that moves the window's corner: nothing on screen, so its last picture is empty.
        return whenDrawn(g, () => (el.style.visibility = 'hidden'), () => {})
      }
      const was = grow
      grow = null
      if (g.from && g.to) {
        was?.cancel()
        const css = getComputedStyle(document.documentElement)
        const round = (floating: boolean) => css.getPropertyValue(floating ? '--radius' : '--r-sm').trim() || '0px'
        const box = (r: NonNullable<WindowGlide['from']>, floating: boolean) => ({
          left: `${r.x}px`,
          top: `${r.y}px`,
          width: `${r.width}px`,
          height: `${r.height}px`,
          borderRadius: round(floating)
        })
        const growing = g.to.width > g.from.width
        el.style.position = 'absolute'
        grow = el.animate([box(g.from, growing), box(g.to, !growing)], { duration: T.travel * 1000, easing: `cubic-bezier(${glide.join(',')})`, fill: 'both' })
        grow.pause()
        whenDrawn(g, () => (el.style.visibility = ''), () => grow?.play())
      } else {
        // Landed: back to filling the window, only once the window is its new size.
        whenDrawn(
          g,
          () => {
            was?.cancel()
            el.style.position = ''
            el.style.visibility = ''
            setMoving(false)
          },
          () => {}
        )
      }
    })
  }, [frameEl])
  // The app menu asks the window to go somewhere (D-65): the same navigation as the keys.
  useEffect(
    () =>
      window.otty.onFrameCommand((c) => {
        const nav = navRef.current
        if (c === 'new') return nav.newChat()
        if (c === 'sidebar') return flipSides()
        if (c === 'find') return dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true }))
        if (c === 'attach') return nav.attach()
        if (c === 'help') return nav.help()
        nav.go(c)
      }),
    []
  )

  // D-120: a picture card asks for words in the box, or for who makes pictures to be set up.
  useEffect(() => {
    const fill = (e: Event) => {
      setInput((e as CustomEvent<string>).detail)
      inputRef.current?.focus()
    }
    const setup = () => {
      navRef.current.go('settings')
      setSettingsAt('conn')
    }
    addEventListener('otty:fill', fill)
    addEventListener('otty:pictures-setup', setup)
    return () => {
      removeEventListener('otty:fill', fill)
      removeEventListener('otty:pictures-setup', setup)
    }
  }, [])

  /** What Otty knows, for Try asking: read again each time a screen opens, so a new note shows up next time. */
  const [known, setKnown] = useState<Memory[]>([])
  const learning = settings?.learn ?? false
  useEffect(() => {
    // With learning off, suggestionsFor uses none of it, so there's nothing to clear.
    if (learning) void window.otty.listMemories().then(setKnown)
  }, [learning, view])

  useEffect(() => {
    const count = () => void window.otty.logbook('wait', '').then((p) => setNeedsYou(p.views.find((v) => v.view === 'wait')?.count ?? 0))
    count()
    return window.otty.onLogbook(count)
  }, [])

  /** Adds a capture to the tray, or starts a new tray with it. A full tray says so instead. */
  const take = useCallback((p: PanelOpenPayload, add: boolean) => {
    if (!p.context) {
      // Nothing was highlighted: just note the app, unless the tray's captures already say where they're from.
      if (p.app !== undefined && !(add && capturesRef.current.length)) setApp(p.app)
      setNotice(p.notice ?? null)
      return
    }
    const r = addCapture(add ? capturesRef.current : [], p.context, p.app ?? null, crypto.randomUUID())
    if (r.ok) {
      capturesRef.current = r.captures // two quick hotkeys in a row must both land
      setCaptures(r.captures)
      setApp(null)
    }
    setNotice(p.notice ?? (!r.ok && r.reason === 'full' ? 'tray-full' : null))
  }, [])

  useEffect(
    () =>
      window.otty.onPanelOpen((p: PanelOpenPayload) => {
        if (p.notice === 'open-settings') return navRef.current.go('settings')
        if (p.notice === 'open-activity') return navRef.current.go('logbook')
        if (p.notice === 'open-teach') {
          setTeaching(true)
          setGoalId(null)
          return navRef.current.go('plans')
        }
        if (p.notice?.startsWith('open-plans:')) {
          navRef.current.go('plans')
          return setGoalId(p.notice.slice('open-plans:'.length) || null)
        }
        if (p.notice?.startsWith('open-work:')) return void window.otty.openWork(p.notice.slice('open-work:'.length)).then(() => navRef.current.go('chat'))
        if (p.notice === 'open-memory') return navRef.current.go('notebook')
        if (p.notice?.startsWith('open-feature:')) return navRef.current.go(`feature:${p.notice.slice('open-feature:'.length)}`)
        if (p.notice === 'open-calendar') return navRef.current.go('calendar')
        // The words go in the chat's box.
        if (p.notice === 'talking') navRef.current.go('chat')
        if (p.files?.length) return navRef.current.feed(p.files)
        take(p, !!p.add)
        setView((v) => {
          if (v !== 'history' && v !== 'logbook' && v !== 'doc' && v !== 'den') return v
          setStack([])
          return 'chat'
        })
        setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50)
      }),
    []
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // ⌘. stops the answer, wherever the focus is (Spec 03, Keyboard); with none running, main has nothing to stop.
      if (e.key === '.' && e.metaKey) {
        e.preventDefault()
        void window.otty.stop()
        return
      }
      // The frame's keys (Spec 05): ⌘1–⌘4 screens, ⌘, Settings, ⌘N new chat, ⌘[ back, ⌃⌘S the sidebar, F6 the columns.
      const nav = navRef.current
      if (e.metaKey && !e.shiftKey && !e.altKey && settingsRef.current?.onboarded) {
        const to = ({ '1': 'home', '2': 'chat', '3': 'logbook', '4': 'notebook', '5': 'calendar', '6': 'pouch', '7': 'plans', '8': 'den', ',': 'settings' } as const)[e.key as '1' | '8']
        if (to && !e.ctrlKey && (to !== 'den' || settingsRef.current.den)) {
          e.preventDefault()
          return nav.go(to)
        }
        if (e.key === 'n' && !e.ctrlKey) {
          e.preventDefault()
          return nav.newChat()
        }
        if (e.key === '[' && !e.ctrlKey) {
          e.preventDefault()
          return nav.back()
        }
        if (e.key === 's' && e.ctrlKey) {
          e.preventDefault()
          return flipSides()
        }
      }
      // ⇧⌘E: Expand or Shrink (Spec 06).
      if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        void window.otty.setWindowState(roomyRef.current ? 'shrink' : 'expand')
        return
      }
      if (e.key === 'F6') {
        e.preventDefault()
        const cols = [...document.querySelectorAll<HTMLElement>('[data-column]')]
        const at = cols.findIndex((c) => c.contains(document.activeElement))
        const next = cols[(at + (e.shiftKey ? cols.length - 1 : 1) + cols.length) % cols.length]
        next?.focus({ preventScroll: true })
        return
      }
      if (e.key === 'Escape' && !document.querySelector('.explain-card')) {
        // The first Esc only closes the find bar.
        if (findingRef.current !== null) setFinding(null)
        else window.otty.closePanel()
      }
      if (e.key.toLowerCase() !== 'f' || !e.metaKey || !settingsRef.current?.onboarded) return
      // ⌘F in a chat: find in it. ⇧⌘F, or ⌘F with nothing to find: Recent chats, with the search box focused.
      const inChat = document.querySelector('.frame__screen--chat:not([hidden]) .chat') && messagesRef.current.length > 0
      if (inChat && !e.shiftKey) {
        e.preventDefault()
        setFinding((n) => (n ?? 0) + 1)
      } else if (settingsRef.current.rememberChats) {
        e.preventDefault()
        nav.go('chats')
        setSearchFocus((n) => n + 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A new chat, or leaving the chat view, closes the find bar.
  useEffect(() => {
    if (view !== 'chat' || messages.length === 0) setFinding(null)
  }, [view, messages.length])

  // Follow the conversation, unless a search result asked to show one message or the find bar is open. Scrolling up
  // while an answer streams stops following until "New text" or a scroll back to the end (D-62); a new question
  // always follows.
  const following = useRef(true)
  const [away, setAway] = useState(false)
  // The end button: shown while the person scrolls down by hand far from the end, gone once they stop or scroll up.
  const [down, setDown] = useState(false)
  const downRest = useRef<ReturnType<typeof setTimeout>>(undefined)
  const restDown = () => {
    clearTimeout(downRest.current)
    downRest.current = setTimeout(() => setDown(false), 1500)
  }
  const askedCount = useRef(0)
  useEffect(() => {
    if (findingRef.current !== null) return
    const found = focusId && scrollRef.current?.querySelector(`[data-msg-id="${CSS.escape(focusId)}"]`)
    // A new question since last time, even if its answer arrived in the same render.
    const questions = messages.filter((m) => m.role === 'user').length
    const asked = questions > askedCount.current
    askedCount.current = questions
    if (!found && !asked && !following.current) return
    following.current = !found
    if (found) found.scrollIntoView({ block: 'center' })
    else
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth'
      })
  }, [messages, focusId, view])
  const catchUp = () => {
    following.current = true
    setAway(false)
    clearTimeout(downRest.current)
    setDown(false)
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth'
    })
  }

  // Something that grows after its answer arrived (a drawing renders lazily) mustn't push the end of the chat off
  // screen: keep following until the person scrolls away by hand (Otty's own glides never count), and again once they
  // scroll back to the end.
  useEffect(() => {
    const chat = scrollRef.current
    if (!chat || typeof ResizeObserver === 'undefined') return
    let height = chat.scrollHeight
    let view = chat.clientHeight
    // The chat grew, or got shorter because the box below it grew (a capture in the tray): either way, a chat that's
    // following stays at its end, so the latest words never hide behind the box.
    const grew = new ResizeObserver(() => {
      const moved = chat.scrollHeight > height || chat.clientHeight !== view
      if (moved && following.current && findingRef.current === null) chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' })
      height = chat.scrollHeight
      view = chat.clientHeight
    })
    for (const el of chat.children) grew.observe(el)
    grew.observe(chat)
    let byHand = false
    const hand = () => (byHand = true)
    const settled = () => {
      if (byHand) following.current = chat.scrollTop + chat.clientHeight >= chat.scrollHeight - 8
      if (byHand) setAway(!following.current)
      byHand = false
    }
    let top = chat.scrollTop
    const scrolled = () => {
      const by = chat.scrollTop - top
      top = chat.scrollTop
      if (!byHand || by === 0) return
      setDown(by > 0 && chat.scrollHeight - chat.scrollTop - chat.clientHeight > chat.clientHeight / 4)
      restDown()
    }
    const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    for (const e of events) chat.addEventListener(e, hand, { passive: true })
    chat.addEventListener('scroll', scrolled, { passive: true })
    chat.addEventListener('scrollend', settled)
    return () => {
      grew.disconnect()
      for (const e of events) chat.removeEventListener(e, hand)
      chat.removeEventListener('scroll', scrolled)
      chat.removeEventListener('scrollend', settled)
    }
  }, [messages, view])

  // The box's words live in main per chat (D-62): typing saves them, and a chat opening or the quick view typing brings them here.
  const keep = useDraft()
  const type = (text: string) => {
    setInput(text)
    keep.save(text)
  }
  const [draftSeen, setDraftSeen] = useState(draft.n)
  if (draft.n !== draftSeen) {
    setDraftSeen(draft.n)
    setInput(draft.text)
  }

  const actions =
    settings && !att.reading
      ? withMyTiles(actionsForTray(captures, att.ready, settings.homeLanguage, { app, readsPages: settings.readsPages }), settings.myTiles, captures, att.ready, app)
      : []

  /** In a browser with nothing selected, the page in front can be read from its window (D-115). */
  const pageText = Boolean(app?.url) && !captures.length && !att.chips.length
  /** An empty box with captures or attached files runs the first quick action. `tray` false sends the text alone. */
  const send = useCallback(
    (raw: string, tray = true, picked?: ActionItem, own?: Capture[]) => {
      const item = picked ?? (!raw.trim() && tray ? actions[0] : undefined)
      const text = item ? (item.prompt ?? item.label) : raw.trim()
      // While an answer runs, typed words join it (D-115); a quick action waits.
      if (!text || (busy && item) || att.reading) return
      const files = tray ? att.take().map((f) => f.id) : []
      const sent = own ?? (tray ? captures : [])
      if (tray) setCaptures([])
      setApp(null)
      setNotice(null)
      setInput('')
      keep.drop()
      setPick(undefined)
      setBusy(true)
      window.otty.sendMessage(text, sent, {
        app,
        action: item?.action,
        language: pick,
        files
      })
    },
    [busy, captures, app, pick, att, actions]
  )

  // Drag files from Finder onto the chat to attach them.
  const hasFiles = (e: React.DragEvent) => view === 'chat' && e.dataTransfer.types.includes('Files')
  const drop = {
    onDragEnter: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      dragDepth.current++
      setDragging(true)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (!dragDepth.current) setDragging(false)
    },
    onDragOver: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    onDrop: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      att.drop([...e.dataTransfer.files])
      inputRef.current?.focus({ preventScroll: true })
    }
  }

  // The panel's own scissors always add to the tray.
  const snip = async () => take(await window.otty.captureScreenshot(), true)

  // The words in the box were saved to the old chat as it lost focus; the new one starts empty.
  const newChat = () => {
    keep.drop()
    setInput('')
    void window.otty.resetChat()
    // From any screen, New chat shows the new chat, ready to type in.
    go('chat')
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0)
  }
  /** A question from Home starts a new chat and shows it, as from an empty chat. */
  /** Home's box, or a tile's question (D-86): a new chat, sent as typed. */
  const askFromHome = async (tile?: string) => {
    const text = (tile ?? homeInput).trim()
    if (!text || busy) return
    if (!tile) setHomeInput('')
    keep.drop()
    await window.otty.resetChat()
    go('chat')
    setBusy(true)
    void window.otty.sendMessage(text, [], { app: null })
  }

  // The keyboard and main's open requests reach the newest navigation through this ref.
  useEffect(() => {
    navRef.current = {
      go,
      back,
      newChat,
      feed: (files: PendingFile[]) => {
        newChat()
        void att.adopt(files)
      },
      attach: () => {
        go('chat')
        void att.pick()
      },
      help: () => {
        go('settings')
        setSettingsAt('help')
      }
    }
  })
  const again = againOffer(messages, settings?.homeLanguage ?? null, busy)

  if (!settings) return <div className="panel" />

  if (view === 'onboarding') {
    return (
      <div className="panel">
        <Onboarding
          settings={settings}
          onDone={(s, practised) => {
            setSettings(s)
            setFirstTip(practised)
            setView('home')
          }}
        />
      </div>
    )
  }

  const chatsAsColumn = settings.rememberChats && columns(width, true).list
  const tour = tourParts(settings)
  const startTour = (stopId?: string) => setTourStop(stopId ?? tour[0].stops[0].id)
  // Chats is a column beside the chat when there's room, and a page over it when there isn't.
  const shown = view === 'history' && chatsAsColumn ? 'chat' : view === 'den' && !settings.den ? 'home' : view
  const place: Place = shown === 'history' ? 'chats' : shown === 'doc' ? 'pouch' : shown
  const pushed = (stack.length > 0 && shown !== 'chat') || (shown === 'plans' && goalId !== null)
  const featureId = shown.startsWith('feature:') ? shown.slice(8) : null
  const title = shown === 'chat' ? (messages.length ? t('Chat') : t('New chat')) : shown === 'doc' ? t('Document') : shown === 'plans' ? t('Plans') : featureId ? (features?.find((f) => f.id === featureId)?.name ?? t('Your feature')) : titles()[shown]!
  const onChat = shown === 'chat' && messages.length > 0
  const learnOff = onChat && settings.learn && !learn
  const toggleLearn = () => void window.otty.setChatLearn(!learn)
  const findInChat = () => setFinding((n) => (n === null ? 1 : null))
  /** The chat's own actions: in the compact screen menu, or as header buttons once there's room. */
  const menuExtras = onChat
    ? [
        { label: t('Find in this chat'), icon: 'search', keys: '⌘F', onClick: findInChat },
        ...(settings.learn
          ? [{ label: learn ? t('Don’t learn from this chat') : t('Let Otty learn from this chat'), icon: learn ? 'eye-crossed' : 'brain', onClick: toggleLearn }]
          : [])
      ]
    : []
  const compact = columns(width, false).nav === 'none'
  const learnButton = (
    <button
      className={`icon-btn${learn ? '' : ' icon-btn--on'}`}
      title={learn ? t('Don’t learn from this chat') : t('Otty isn’t learning from this chat. Press to let it')}
      aria-pressed={!learn}
      onClick={toggleLearn}
    >
      <Icon name={learn ? 'brain' : 'eye-crossed'} />
    </button>
  )
  // Compact keeps four icons; a chat Otty isn't learning from still says so there, since that's a state to see.
  const chatActions = compact ? (
    learnOff && learnButton
  ) : onChat ? (
    <>
      <button className="icon-btn" title={t('Find in this chat (⌘F)')} onClick={findInChat}>
        <Icon name="search" />
      </button>
      {settings.learn && learnButton}
    </>
  ) : null

  return (
    <AskContext.Provider value={(t, action) => send(t, false, action ? ({ label: t, action } as ActionItem) : undefined)}>
      <FeatureAsk.Provider value={(name) => askFeature(t('Change “{name}”: ', { name }))}>
      <WorkContext.Provider
        value={{
          items: workItems,
          showLog: (id) => {
            setLogView('all')
            setLogEntry(`job:${id}`)
            push('logbook')
          }
        }}
      >
      <HomeContext.Provider value={settings.homeLanguage}>
      <DocsContext.Provider value={openDoc}>
        <div className={`panel${roomy ? ' panel--roomy' : ''}${moving ? ' panel--moving' : ''}`} ref={setFrameEl} {...drop}>
          {dragging && (
            <div className="drop-veil">
              <Icon name="clip" />
              <span>{t('Drop files to ask Otty about them')}</span>
            </div>
          )}
          <Frame
            width={width}
            place={place}
            title={title}
            pushed={pushed}
            onBack={back}
            onGo={go}
            needsYou={needsYou}
            status={settings.workPaused ? t('Paused') : busy ? t('Working') : needsYou ? needYou(needsYou) : t('All quiet')}
            busy={busy}
            paused={settings.workPaused}
            onNewChat={newChat}
            sides={sides}
            onSides={setSides}
            roomy={roomy}
            onResize={() => void window.otty.setWindowState(roomy ? 'shrink' : 'expand')}
            noChats={!settings.rememberChats}
            noDen={!settings.den}
            made={made}
            menuExtras={menuExtras}
            actions={shown === 'doc' ? <div className="doc-head" ref={setDocActions} /> : chatActions}
            titleNode={shown === 'doc' ? <div className="doc-head__title" ref={setDocTitle} /> : undefined}
            cove={shown === 'home' || shown === 'den' || (shown === 'chat' && messages.length === 0) ? 'full' : 'wash'}
            list={chatsAsColumn ? <History onOpen={() => go('chat')} focusSearch={searchFocus} keep={settings.keepChats} shown={shown === 'chat'} /> : undefined}
            listHere={shown === 'chat'}
          >
            <div className="frame__screen frame__screen--chat" hidden={shown !== 'chat'}>
            {finding !== null && <FindBar chat={scrollRef} messages={messages} focus={finding} onClose={() => setFinding(null)} />}
            <HealthBanner
              settings={settings}
              onOpenSettings={(section) => openSettings(section)}
            />
            <div className={`chat${messages.length === 0 ? ' cove-scroll' : ''}`} ref={scrollRef}>
              {messages.length === 0 && (
                <EmptyState
                  settings={settings}
                  known={known}
                  app={app?.name ?? captures[0]?.app?.name ?? null}
                  onSuggest={(text) => {
                    setInput(text)
                    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0)
                  }}
                />
              )}
              {messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className={`msg msg--user${m.id === focusId ? ' msg--found' : ''}`} data-msg-id={m.id}>
                    {m.app && <AppTag app={m.app} />}
                    {m.captures.length > 0 && <CaptureList captures={m.captures} />}
                    {m.files && <FileList files={m.files} />}
                    <UserText text={m.text} />
                    <Added joined={m.joined} />
                    <HiddenLine id={m.id} hidden={m.hidden} />
                  </div>
                ) : (
                  <AssistantMessage
                    key={m.id}
                    m={m}
                    again={again?.id === m.id ? again.offer : undefined}
                    found={m.id === focusId}
                    source={sourceFor(messages, m.id)}
                    latest={m.id === lastAnswerId}
                    onEdit={editQuestion}
                    onSettings={() => openSettings('conn')}
                  />
                )
              )}
              {waitingFirstToken && <Thinking messages={messages} service={serviceById(serviceAt(settings.baseUrl)).label} />}
            </div>
            {away && busy ? (
              <button className="new-text" onClick={catchUp}>
                <Icon name="arrow-small-down" /> {t('New text')}
              </button>
            ) : (
              <button
                className="chat-end"
                data-shown={down || undefined}
                inert={!down || undefined}
                title={t('Go to the end')}
                aria-label={t('Go to the end')}
                onClick={catchUp}
                onPointerEnter={() => clearTimeout(downRest.current)}
                onPointerLeave={restDown}
              >
                <Icon name="arrow-small-down" />
              </button>
            )}

            <footer className="composer" data-shared="box">
              {notice && notices()[notice] && <NoticeCard notice={notice} onClose={() => setNotice(null)} />}
              <WorkStrip items={strip} hidden={cardOnScreen} />
              {app && <AppTag app={app} onRemove={() => setApp(null)} />}
              <MessageBox
                tray={
                  (captures.length > 0 || att.chips.length > 0 || actions.length > 0 || pageText) && (
                    <div className="context-card">
                      {captures.length > 0 && (
                        <CaptureList
                          captures={captures}
                          onRemove={(id) => {
                            setCaptures((cs) => cs.filter((c) => c.id !== id))
                            setNotice((n) => (n === 'tray-full' ? null : n))
                          }}
                          onForgetApp={(id) => setCaptures((cs) => cs.map((c) => (c.id === id ? { ...c, app: null } : c)))}
                        />
                      )}
                      {att.chips.length > 0 && <FileTray chips={att.chips} onRemove={att.remove} />}
                      {captures.length > 0 && (
                        <div className="tray-hint">
                          {captures.length < MAX_CAPTURES && (
                            <>
                              <Icon name="plus" /> {t('To add more, highlight or snip, then press')} <kbd>{prettyKey(settings.askHotkey)}</kbd>
                            </>
                          )}
                          {captures.length > 1 && (
                            <span className="tray-count">
                              {t('{n} of {max}', { n: captures.length, max: MAX_CAPTURES })}
                            </span>
                          )}
                        </div>
                      )}
                      {(actions.length > 0 || pageText) && (
                        <div className="tray-acts">
                          {actions.length > 0 && <QuickActions items={actions} disabled={busy} onPick={(a) => send('', true, a)} />}
                          {pageText && (
                            <button className="icon-btn" title={t('This window’s text')} aria-label={t('This window’s text')} disabled={busy} onClick={() => send(t('Tell me about this page, from this window’s text.'))}>
                              <Icon name="browser" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                }
                inputRef={inputRef}
                value={input}
                onChange={type}
                onBlur={() => keep.flush(input)}
                onSend={() => send(input)}
                canSend={Boolean(input.trim() || actions.length) && !att.reading}
                busy={busy}
                onStop={() => void window.otty.stop()}
                paused={settings.workPaused}
                // ↑ in an empty box edits the last question, through the same card as Edit question (M13).
                onArrowUp={() => dispatchEvent(new Event('otty:edit-question'))}
                tools={{
                  onSnip: () => void snip(),
                  onAttach: () => void att.pick()
                }}
                placeholder={
                  captures.length > 1
                      ? t('Ask about these…')
                      : captures.length
                        ? t('Ask about this…')
                        : att.chips.length
                          ? t('Ask about your files…')
                          : messages.length
                            ? t('Ask a follow-up…')
                            : t('Ask Otty anything…')
                }
                onPaste={(e) => {
                  // A file copied in Finder pastes as a file, not text.
                  if (!e.clipboardData.files.length) return
                  e.preventDefault()
                  att.drop([...e.clipboardData.files])
                }}
                extra={
                  <>
                    {!busy && !captures.length && !att.chips.length && ownWriting(input) && (
                      <ToneMenu className="tone-menu--box" onPick={(action, label) => send('', true, { action, label, icon: 'text-check' }, ownWriting(input)!)} />
                    )}
                    {settings.homeLanguage && (settings.languageSwitch ?? settings.homeUsed) && <LanguagePill home={settings.homeLanguage} value={pick} onChange={setPick} disabled={busy} />}
                  </>
                }
              />
            </footer>
            </div>
            {shown === 'settings' && (
              <Settings
                settings={settings}
                onSaved={setSettings}
                section={settingsAt}
                features={{ open: (id) => push(`feature:${id}`), ask: askFeature }}
                onSection={setSettingsAt}
                onTour={startTour}
                onOpenNotebook={() => push('notebook')}
                onOpenLogbook={(tab) => {
                  setLogView(tab)
                  push('logbook')
                }}
              />
            )}
            {shown === 'notebook' && (
              <Notebook
                practise={practise}
                onPractised={() => setPractise(false)}
                onOpenChat={() => go('chat')}
                onBack={
                  stack.at(-1) === 'settings'
                    ? () => {
                        setSettingsAt('privacy')
                        back()
                      }
                    : undefined
                }
              />
            )}
            {featureId && <FeaturePage key={featureId} id={featureId} onAsk={askFeature} />}
            {shown === 'calendar' && <Calendar band={bandFor(width)} />}
            {shown === 'pouch' && <Pouch band={bandFor(width)} onAsk={(file) => navRef.current.feed([file])} onOpenDoc={openDoc} onOpenChat={(chatId, answerId) => void window.otty.openChat(chatId, answerId).then(() => go('chat'))} />}
            {shown === 'den' && <Den />}
            {shown === 'doc' && (
              <DocPage key={docId} id={docId} width={width} beside={width >= 980} titleSlot={docTitle} actionsSlot={docActions} messages={messages} busy={busy} paused={settings.workPaused} />
            )}
            {shown === 'logbook' && (
              <Logbook key={`${logView}:${logEntry ?? ''}`} startView={logView} startEntry={logEntry} onOpenChat={(id) => void (id ? window.otty.openChat(id) : Promise.resolve()).then(() => go('chat'))} />
            )}
            {shown === 'plans' && (
              <Plans goalId={goalId} onGoal={setGoalId} teaching={teaching} onTeaching={taught} onOpenChat={(id) => void window.otty.openChat(id).then(() => go('chat'))} />
            )}
            {shown === 'history' && <History onOpen={() => go('chat')} focusSearch={searchFocus} keep={settings.keepChats} />}
            {shown === 'home' && (
              <div className="frame__screen">
                {/* Nothing here works or lasts, so it's said here too, and not only in a chat. */}
                {(settings.brainStopped || settings.databaseFailed) && <HealthBanner settings={settings} onOpenSettings={(section) => openSettings(section)} />}
                <Home
                  needsModel={settings.needsKey && !settings.hasApiKey}
                  firstTip={firstTip}
                  onTour={() => startTour()}
                  onOpenChat={(id) => void (id ? window.otty.openChat(id) : Promise.resolve()).then(() => go('chat'))}
                  onOpenEntry={(id) => {
                    setLogView('all')
                    setLogEntry(id)
                    push('logbook')
                  }}
                  onOpenLogbook={(v) => {
                    setLogView(v)
                    setLogEntry(undefined)
                    push('logbook')
                  }}
                  onSuggest={(text) => setHomeInput(text)}
                  suggestions={suggestionsFor(null, settings.learn, settings.readsPages, known).map((s) => s.text)}
                  widgets={settings.homeWidgets}
                  tiles={settings.myTiles}
                  onWidgets={(w) => void window.otty.setSetting('homeWidgets', w).then((s) => s && setSettings(s))}
                  onAsk={(text) => void askFromHome(text)}
                  onOpenCalendar={() => go('calendar')}
                  onOpenPlans={(id) => {
                    go('plans')
                    setGoalId(id ?? null)
                  }}
                  onOpenDen={settings.den ? () => go('den') : undefined}
                  onPractise={() => {
                    setPractise(true)
                    push('notebook')
                  }}
                  onMakeTile={() => {
                    go('settings')
                    setSettingsAt('tiles')
                  }}
                />
                <footer className="composer" data-shared="box">
                  <MessageBox
                    value={homeInput}
                    onChange={setHomeInput}
                    onSend={() => void askFromHome()}
                    canSend={Boolean(homeInput.trim())}
                    paused={settings.workPaused}
                    placeholder={t('Ask Otty anything, or give it something to look after')}
                    label={t('Ask Otty')}
                  />
                </footer>
              </div>
            )}
          </Frame>
          {tourStop && (
            <Tour stopId={tourStop} parts={tour} place={place} section={settingsAt} chatsBeside={chatsAsColumn} onStop={setTourStop} onGo={tourGo} />
          )}
        </div>
      </DocsContext.Provider>
      </HomeContext.Provider>
      </WorkContext.Provider>
      </FeatureAsk.Provider>
    </AskContext.Provider>
  )
}

/** Before the first word: the otter thinking, the running tool's own words, and after 6 s a line that Otty is still there. */
function Thinking({ messages, service }: { messages: UiMessage[]; service: string }) {
  const last = messages.at(-1)
  const tool = last?.role === 'assistant' ? last.tools.findLast((t) => t.status === 'running') : undefined
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6_000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="thinking" role="status">
      <Otter state="thinking" size={40} />
      <span className="thinking__words">
        {/* S2: one line ebbs before the next surfaces, so two never overlap. */}
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={tool?.label ?? ''}
            className={tool ? 'thinking__tool' : 'dots'}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: T.quick, ease: glide } }}
            exit={{ opacity: 0, y: -3, transition: { duration: 0.14, ease: ebb } }}
          >
            {tool ? `${tool.label}…` : t('Otty is thinking')}
          </m.span>
        </AnimatePresence>
        {slow && <span className="thinking__slow">{t('Still with you. {service} is slow right now.', { service })}</span>}
      </span>
    </div>
  )
}

/** Glanceable, one thing: who Otty is, the one shortcut, and up to three things to try (Spec 03, "The empty chat"). */
function EmptyState({ settings, known, app, onSuggest }: { settings: PublicSettings; known: Memory[]; app: string | null; onSuggest: (text: string) => void }) {
  const suggestions = suggestionsFor(app, settings.learn, settings.readsPages, known).slice(0, 3)
  return (
    <div className="empty">
      {/* The same cove as Home, full bleed (D-74, Spec 07): the words on the sky, Otty in the water. */}
      <div className="cove-hero">
        <div className="cove-hero__words" data-shared="words">
          <h2 className="cove-hero__hello" data-fresh>{t('Hi, I’m Otty')}</h2>
          <p className="cove-hero__sentence" data-fresh>
            {t('Highlight anything and press')} <kbd>{prettyKey(settings.askHotkey)}</kbd>{t(', or just ask below.')}
          </p>
        </div>
        <CoveOtty />
      </div>
      {suggestions.length > 0 && (
        <div className="try" data-shared="try">
          <span className="try__label">{t('Try asking')}</span>
          {suggestions.map((s) => (
            <button key={s.text} className="try__row" data-fresh onClick={() => onSuggest(s.text)}>
              <Icon name={s.icon} />
              <span>{s.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function NoticeCard({ notice, onClose }: { notice: string; onClose: () => void }) {
  const n = notices()[notice]
  return (
    <div className="notice-card">
      <div className="notice-card__title">{n.title}</div>
      <div className="notice-card__body">{n.body}</div>
      <div className="confirm-card__row">
        {n.kind && (
          <button className="btn btn--primary btn--small" onClick={() => window.otty.openPermissionSettings(n.kind!)}>
            {t('Open Settings')}
          </button>
        )}
        {n.kind === 'screen' && (
          <button className="btn btn--soft btn--small" onClick={() => void window.otty.relaunch()}>
            {t('Reopen Otty')}
          </button>
        )}
        <button className="btn btn--soft btn--small" onClick={onClose}>
          {t('Got it')}
        </button>
      </div>
    </div>
  )
}
