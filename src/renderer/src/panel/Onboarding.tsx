import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Permissions, PublicSettings } from '../../../shared/types'
import type { PetMode } from '../../../shared/ottyPet'
import { serviceAt, serviceById } from '../../../shared/services'
import { PRACTICE } from '../../../shared/practice'
import { t } from '../../../shared/i18n'
import idle from '../assets/otty/idle.webp'
import { connectionReady, ConnectionFields, type Connection } from '../components/ConnectionFields'
import { Icon } from '../components/Icon'
import { Cove, CoveOtty } from '../components/Cove'
import { prettyKey } from '../lib/keys'

const STEPS = ['hello', 'words', 'key', 'permission', 'practice'] as const
type Step = (typeof STEPS)[number]
/** Where the window keeps the step, so a relaunch (or macOS asking for one) carries on there. */
const SAVED = 'otty.firstRun'

const savedStep = (): Step => STEPS.find((s) => s === localStorage.getItem(SAVED)) ?? 'hello'

/** Each step's words on the sky: the title, then one sentence. */
function heroWords(step: Step, done: boolean, hotkey: string): [title: string, sentence: string] {
  if (step === 'hello') return [t('Hi, I’m Otty.'), t('Highlight something confusing in any app, press {key}, and I’ll explain it.', { key: prettyKey(hotkey) })]
  if (step === 'words') return [t('Snip it, keep the words'), t('No key needed. Otty reads pictures right on your Mac.')]
  if (step === 'key') return [t('Connect a model'), t('Otty needs a model to think with. It’s your own account, so nothing goes through us.')]
  if (step === 'permission') return [t('One quick permission'), t('Otty only looks when you ask.')]
  if (done) return [t('That’s it.'), t('It works in any app.')]
  return [t('Try it once'), t('This is how Otty works in any app.')]
}

export function Onboarding({ settings, onDone }: { settings: PublicSettings; onDone: (s: PublicSettings, practised: boolean) => void }) {
  const [step, setStep] = useState<Step>(savedStep)
  const [done, setDone] = useState(false)
  const [roams, setRoams] = useState(true)
  const root = useRef<HTMLDivElement>(null)

  const go = (to: Step) => {
    localStorage.setItem(SAVED, to)
    setStep(to)
  }
  const back = () => go(STEPS[Math.max(0, STEPS.indexOf(step) - 1)])

  const finish = async (practised = false) => {
    localStorage.removeItem(SAVED)
    const petMode: PetMode = roams ? 'roam' : 'pool'
    onDone(await window.otty.saveSettings({ onboarded: true, petMode }), practised)
  }

  // Return and ⌘Return press the step's primary button, wherever the focus is, except on a control of its own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented) return
      if (!e.metaKey && (e.target as Element).closest?.('button, a, select, textarea, [type="checkbox"]')) return
      e.preventDefault()
      root.current?.querySelector<HTMLButtonElement>('.btn--primary:not(:disabled)')?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const [title, sentence] = heroWords(step, done, settings.askHotkey)
  const roaming = (
    <label className="onboarding__roam">
      <input type="checkbox" className="check" checked={roams} onChange={(e) => setRoams(e.target.checked)} />
      <span>{t('Let Otty swim around your screen')}</span>
    </label>
  )

  return (
    <div className="frame frame--compact frame--onboarding">
      <main className="frame__main frame__main--cove frame__main--full">
        <Cove mode="full" />
        <div className="frame__body">
          <div className={`onboarding onboarding--${step}`} ref={root}>
            <div className="cove-hero">
              <div className="cove-hero__words">
                <h2 className="cove-hero__hello">{title}</h2>
                <p className="cove-hero__sentence">{sentence}</p>
              </div>
              <CoveOtty emote={step === 'hello' ? 'heart' : done ? 'celebrate' : undefined} />
            </div>
            {step === 'hello' ? (
              <div className="onboarding__start">
                <button className="btn btn--primary btn--large" onClick={() => go('words')}>
                  {t('Show me')}
                </button>
              </div>
            ) : (
              <div className="onboarding__block">
                <Progress step={step} onBack={back} />
                {step === 'words' && <Words onNext={() => go('key')} />}
                {step === 'key' && <Key settings={settings} onNext={() => go('permission')} />}
                {step === 'permission' && <Permission roaming={roaming} onPractice={() => go('practice')} onFinish={() => void finish()} />}
                {step === 'practice' && <Practice hotkey={settings.askHotkey} roaming={roaming} onDone={(ok) => void finish(ok)} done={done} onAnswered={() => setDone(true)} />}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function Progress({ step, onBack }: { step: Step; onBack: () => void }) {
  const at = STEPS.indexOf(step)
  return (
    <div className="onboarding__top">
      <button className="icon-btn icon-btn--sm" title={t('Back')} aria-label={t('Back')} onClick={onBack}>
        <Icon name="angle-left" />
      </button>
      <span className="steps" role="img" aria-label={t('Step {n} of {all}', { n: at, all: STEPS.length - 1 })}>
        {STEPS.slice(1).map((s, i) => (
          <span key={s} className={`steps__dot${i < at ? ' steps__dot--on' : ''}`} />
        ))}
      </span>
    </div>
  )
}

/** The poster: our own picture, painted here, so reading it needs no permission and no key. */
function poster(): string {
  const width = 440
  const height = 190
  const ratio = window.devicePixelRatio || 1
  const canvas = document.createElement('canvas')
  canvas.width = width * ratio
  canvas.height = height * ratio
  const g = canvas.getContext('2d')
  if (!g) return ''
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  g.scale(ratio, ratio)
  g.fillStyle = token('--brand-fill')
  g.fillRect(0, 0, width, height)
  g.fillStyle = token('--brand-ink')
  g.textAlign = 'center'
  const line = (words: string, y: number, size: number, weight = 600) => {
    g.font = `${weight} ${size}px -apple-system, "PingFang HK", sans-serif`
    g.fillText(words, width / 2, y)
  }
  line('Otter Week', 50, 34, 800)
  line('海獺週 · 講座及潮池導賞', 88, 20)
  line('Talks and tide pool walks', 128, 18)
  line('Saturday 10 am at Pier 3', 158, 18)
  return canvas.toDataURL('image/png')
}

function Words({ onNext }: { onNext: () => void }) {
  const [picture] = useState(poster)
  const [opened, setOpened] = useState(false)
  return (
    <div className="onboarding__page">
      <img className="onboarding__poster" src={picture} alt={t('A poster for Otter Week, in English and Chinese')} />
      {opened && <p role="status">{t('Drag across the words in the new window, then press ⌘C.')}</p>}
      <button
        className={`btn ${opened ? 'btn--soft' : 'btn--primary'} btn--large btn--wide`}
        onClick={() => {
          setOpened(true)
          void window.otty.pickUpText(picture)
        }}
      >
        {t('Pick up its words')}
      </button>
      {opened ? (
        <button className="btn btn--primary btn--large btn--wide" onClick={onNext}>
          {t('Next')}
        </button>
      ) : (
        <button className="link-btn" onClick={onNext}>
          {t('Skip')}
        </button>
      )}
    </div>
  )
}

function Key({ settings, onNext }: { settings: PublicSettings; onNext: () => void }) {
  const [key, setKey] = useState('')
  const [connection, setConnection] = useState<Connection>({ baseUrl: settings.baseUrl, model: settings.model, apiFormat: settings.apiFormat })
  const [saved, setSaved] = useState(settings.savedKeys)
  const [other, setOther] = useState(serviceAt(settings.baseUrl) !== 'deepseek')
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [found, setCopied] = useState<{ id: string; key: string } | null>(null)
  const id = serviceAt(connection.baseUrl)
  const service = serviceById(id)

  // A key copied on the service's page is offered on the way back to the window: read only then, and only on this step.
  useEffect(() => {
    if (id !== 'deepseek' && id !== 'claude' && id !== 'openai') return
    let gone = false
    const look = () =>
      void window.otty.copiedKey(id).then(
        (key) => !gone && setCopied(key ? { id, key } : null),
        () => {}
      )
    window.addEventListener('focus', look)
    return () => {
      gone = true
      window.removeEventListener('focus', look)
    }
  }, [id])

  const copied = found?.id === id ? found.key : null
  const change = (c: Connection) => {
    setTest(null)
    setConnection(c)
  }
  const saveAndTest = async (typed = key) => {
    setTesting(true)
    setTest(null)
    const s = await window.otty.saveSettings({ ...connection, ...(typed.trim() ? { apiKey: typed.trim() } : {}) })
    setSaved(s.savedKeys)
    setKey('')
    setTest(await window.otty.testConnection())
    setTesting(false)
  }
  const canTest = connectionReady(connection) && (!service.needsKey || Boolean(key.trim()) || saved.includes(service.id))
  /** The key they just copied: pasting it is then the step's one button. */
  const paste = !key && !test?.ok && !testing ? copied : null
  const link = (words: string, onClick: () => void) => (
    <button type="button" className="link-btn" onClick={onClick}>
      {words}
    </button>
  )

  return (
    <div className="onboarding__page">
      {other ? (
        <ConnectionFields value={connection} onChange={change} apiKey={key} onKey={setKey} savedKeys={saved} keychain={settings.keychain} />
      ) : (
        <ol className="key-steps">
          <li>
            <span>{t('Open DeepSeek’s key page')}</span>
            <button className="icon-btn icon-btn--sm" title={t('Open DeepSeek’s key page')} aria-label={t('Open DeepSeek’s key page')} onClick={() => void window.otty.openExternal(service.keyUrl!)}>
              <Icon name="arrow-up-right-from-square" />
            </button>
          </li>
          <li>
            <span>{t('Press “Create new API key” and copy it')}</span>
          </li>
          <li>
            <input
              className="field"
              type="password"
              aria-label={t('Your key')}
              placeholder={saved.includes(id) ? t('Saved (paste to replace)') : t('Paste your key here')}
              value={key}
              onChange={(e) => {
                setTest(null)
                setKey(e.target.value)
              }}
            />
          </li>
        </ol>
      )}
      {!other && !settings.keychain && <p className="hint hint--warn">{t('Otty can’t reach your Mac’s Keychain, so it won’t save a key. Restart your Mac, then try again.')}</p>}
      {!other && !test && !paste && <p className="hint">{t('DeepSeek asks for a small top-up first.')}</p>}
      {test && (
        <div className={test.ok ? 'ok-card onboarding__tick' : 'error-card'} role="status">
          {test.ok && <Icon name="check-circle" solid />}
          {test.ok ? t('Connected.') : test.message}
        </div>
      )}
      {test?.ok ? (
        <button className="btn btn--primary btn--large btn--wide" onClick={onNext}>
          {t('Next')}
        </button>
      ) : paste ? (
        <button className="btn btn--primary btn--large btn--wide" onClick={() => {
          setCopied(null)
          void saveAndTest(paste)
        }}>
          <Icon name="paste" />
          {t('Paste the key you copied')}
        </button>
      ) : (
        <button className="btn btn--primary btn--large btn--wide" disabled={testing || !canTest} onClick={() => void saveAndTest()}>
          {testing ? t('Checking…') : t('Save & test')}
        </button>
      )}
      <div className="onboarding__links">
        {!other && link(t('Use another service'), () => setOther(true))}
        {id !== 'local' &&
          link(t('I have a model on this Mac'), () => {
            const local = serviceById('local')
            setOther(true)
            setKey('')
            change({ baseUrl: local.baseUrl, model: local.model, apiFormat: 'auto' })
          })}
        {!test?.ok && (
          <button type="button" className="link-btn onboarding__later" onClick={onNext}>
            {t('Later')}
          </button>
        )}
      </div>
    </div>
  )
}

/** Accessibility only: Screen Recording waits for the first snip. */
function Permission({ roaming, onPractice, onFinish }: { roaming: ReactNode; onPractice: () => void; onFinish: () => void }) {
  const [perms, setPerms] = useState<Permissions | null>(null)
  /** Null until known: practice needs a model, so without one this is the last step. */
  const [model, setModel] = useState<boolean | null>(null)
  const was = useRef<boolean | undefined>(undefined)
  const ok = perms?.accessibility

  // Live-refresh the tick while the user is in System Settings.
  useEffect(() => {
    void window.otty.getSettings().then((s) => setModel(s.hasApiKey || !s.needsKey))
    const tick = () => void window.otty.getPermissions().then(setPerms)
    tick()
    const timer = setInterval(tick, 1500)
    return () => clearInterval(timer)
  }, [])
  // Switched on while they watched: come back to the front by ourselves.
  useEffect(() => {
    if (was.current === false && ok) window.focus()
    was.current = ok
  }, [ok])

  const next = model ? onPractice : onFinish
  return (
    <div className="onboarding__page">
      <div className="mac-switch" aria-hidden="true">
        <span className="mac-switch__title">{t('Privacy & Security › Accessibility')}</span>
        <span className="mac-switch__row">
          <img src={idle} alt="" draggable={false} />
          <span>Otty</span>
          <span className={`mac-switch__toggle${ok ? ' mac-switch__toggle--on' : ''}`} />
        </span>
      </div>
      <p role="status" className={ok ? 'onboarding__tick' : undefined}>
        {ok && <Icon name="check-circle" solid />}
        {ok ? t('Accessibility is on.') : t('Switch Otty on there, so it can read what you highlight.')}
      </p>
      {!model && model !== null && roaming}
      {ok ? (
        <button className="btn btn--primary btn--large btn--wide" onClick={next}>
          {t('Next')}
        </button>
      ) : (
        <>
          <button className="btn btn--primary btn--large btn--wide" onClick={() => void window.otty.openPermissionSettings('accessibility')}>
            {t('Open Accessibility settings')}
          </button>
          <button className="link-btn" onClick={next}>
            {t('Later')}
          </button>
        </>
      )}
    </div>
  )
}

/**
 * The practice card (FIRST_RUN): the gesture learnt by doing it. The user highlights Otty's own sentence and presses
 * the hotkey; main answers it in the quick view at the cursor, as it would anywhere else.
 */
function Practice({ hotkey, roaming, done, onAnswered, onDone }: { hotkey: string; roaming: ReactNode; done: boolean; onAnswered: () => void; onDone: (practised: boolean) => void }) {
  const [phase, setPhase] = useState<'ready' | 'nudge' | 'asked'>('ready')
  const asked = useRef(false)

  useEffect(() => {
    void window.otty.setPracticing(true)
    const offKey = window.otty.onPracticeKey(() => {
      const picked = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? ''
      if (picked.length < 3 || !PRACTICE.includes(picked)) return setPhase('nudge')
      asked.current = true
      setPhase('asked')
      void window.otty.practiceAsk()
    })
    const offChat = window.otty.onChatEvent((e) => {
      if (e.type === 'done' && asked.current) onAnswered()
    })
    return () => {
      offKey()
      offChat()
      void window.otty.setPracticing(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="onboarding__page">
      {!done && (
        <>
          <blockquote className="practice">{PRACTICE}</blockquote>
          {phase !== 'asked' && (
            <p>
              {t('Highlight the sentence, then press')} <kbd>{prettyKey(hotkey)}</kbd>
            </p>
          )}
          {phase !== 'ready' && (
            <p className="hint" role="status">
              {phase === 'nudge' ? t('Highlight the sentence first, then press the keys again.') : t('Now press ↵ in the little window by your pointer, and Otty explains it simply.')}
            </p>
          )}
        </>
      )}
      {roaming}
      {done ? (
        <button className="btn btn--primary btn--large btn--wide" onClick={() => onDone(true)}>
          {t('Let’s go!')}
        </button>
      ) : (
        <button className="link-btn" onClick={() => onDone(false)}>
          {t('Later')}
        </button>
      )}
    </div>
  )
}
