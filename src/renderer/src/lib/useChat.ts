import { useEffect, useRef, useState } from 'react'
import type { MadePicture } from '../../../shared/pictures'
import type { AnswerLanguage, AppInfo, Capture, ChatEvent, ConfirmCard, ErrorKind, FileAttachment, MemoryNote, Receipt, StepCard, ToolChipInfo, UsedMemory, ChartCard, DocRef, FeatureCard, Worked } from '../../../shared/types'

export type ToolChip = ToolChipInfo

export type UiMessage =
  | {
      id: string
      role: 'user'
      text: string
      captures: Capture[]
      app: AppInfo | null
      language?: AnswerLanguage
      files?: FileAttachment[]
      hidden?: number
      joined?: true
    }
  | {
      id: string
      role: 'assistant'
      text: string
      tools: ToolChip[]
      /** The card waiting for an answer, and when it appeared. */
      confirm?: { confirmId: string; card: ConfirmCard; since: number }
      receipts?: Receipt[]
      error?: string
      errorKind?: ErrorKind
      stopped?: boolean
      streaming: boolean
      /** Arrived in this window just now, not reopened: its Noted lines and receipts may move as they appear. */
      live?: boolean
      language?: AnswerLanguage
      memories?: MemoryNote[]
      used?: UsedMemory[]
      calc?: { expression: string; result: string }
      steps?: StepCard
      /** Guide me is following its step card. */
      guiding?: boolean
      charts?: ChartCard[]
      /** Pictures a service made (D-120). */
      pictures?: MadePicture[]
      /** Code run over the user's tables (D-119). */
      worked?: Worked[]
      /** Look-ups it started, drawn as work cards (D-87). */
      jobs?: { id: string; title: string }[]
      /** Documents it made or changed (D-118). */
      docs?: DocRef[]
      /** A look-up's report (D-87). */
      report?: { jobId: string }
      /** D-55: features it built. */
      features?: FeatureCard[]
      /** A sum in it that didn't add up (ROADMAP 1.8). */
      mismatch?: string
    }

export type Assistant = Extract<UiMessage, { role: 'assistant' }>

/** The conversation as main reports it. Shared by the panel and the quick view so they never drift apart. */
export function useChat(onReset?: () => void) {
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [busy, setBusy] = useState(false)
  /** False for "Don't learn from this chat". */
  const [learn, setLearn] = useState(true)
  /** A message to scroll to, set when a search result reopens a chat. Cleared by the next question. */
  const [focusId, setFocusId] = useState<string | null>(null)
  /**
   * The box's words from main: a chat's draft when it opens, or what another window typed (D-62). `n` changes each
   * time, so the same words twice still arrive. The preload drops a window's own echo.
   */
  const [draft, setDraft] = useState({ text: '', n: 0 })
  const resetRef = useRef(onReset)
  resetRef.current = onReset
  // Only the newest turn may end `busy`; a stopped turn's late 'done' must not.
  const currentId = useRef<string | null>(null)

  useEffect(
    () =>
      window.otty.onChatEvent((e: ChatEvent) => {
        if (e.type === 'reset') {
          setMessages([])
          setBusy(false)
          setFocusId(null)
          setLearn(true)
          currentId.current = null
          resetRef.current?.()
          return
        }
        if (e.type === 'load') {
          // Coming back to an answer still running: it picks up from here.
          setMessages(e.messages.map((m) => (m.role === 'assistant' ? { ...m, streaming: m.id === e.streaming, guiding: m.id === e.guiding } : m)))
          setFocusId(e.focusMessageId ?? null)
          setLearn(e.learn !== false)
          setDraft((d) => ({ text: e.draft ?? '', n: d.n + 1 }))
          setBusy(Boolean(e.streaming))
          currentId.current = e.streaming ?? null
          return
        }
        if (e.type === 'user') {
          const { type: _type, ...user } = e
          const message: UiMessage = { ...user, role: 'user' }
          const answering = currentId.current
          // D-115: added to an answer under way, it sits above that answer, which carries on.
          if (user.joined && answering) {
            setMessages((ms) => {
              const at = ms.findIndex((m) => m.id === answering)
              return at < 0 ? [...ms, message] : [...ms.slice(0, at), message, ...ms.slice(at)]
            })
            return
          }
          setMessages((ms) => [...ms, message])
          setFocusId(null)
          setBusy(true)
          currentId.current = null
          return
        }

        if (e.type === 'append') return setMessages((ms) => [...ms, e.message.role === 'assistant' ? { ...e.message, streaming: false } : e.message])
        if (e.type === 'learn') return setLearn(e.on)
        if (e.type === 'draft') return setDraft((d) => ({ text: e.text, n: d.n + 1 }))

        const patch = (fn: (m: Assistant) => Assistant) =>
          setMessages((ms) => ms.map((m) => (m.id === e.id && m.role === 'assistant' ? fn(m) : m)))

        switch (e.type) {
          case 'start':
            currentId.current = e.id
            setMessages((ms) => [...ms, { id: e.id, role: 'assistant', text: '', tools: [], streaming: true, language: e.language, live: true }])
            break
          case 'delta':
            patch((m) => ({ ...m, text: m.text + e.text }))
            break
          case 'calc':
            patch((m) => ({ ...m, text: `**${e.result}**`, calc: { expression: e.expression, result: e.result } }))
            break
          case 'steps':
            patch((m) => ({ ...m, steps: e.card }))
            break
          case 'guide':
            patch((m) => ({ ...m, guiding: e.on }))
            break
          case 'job':
            patch((m) => ({ ...m, jobs: [...(m.jobs ?? []).filter((j) => j.id !== e.job.id), e.job] }))
            break
          case 'doc':
            patch((m) => ({ ...m, docs: [...(m.docs ?? []).filter((d) => d.id !== e.doc.id), e.doc] }))
            break
          case 'chart':
            patch((m) => ({ ...m, charts: [...(m.charts ?? []), e.chart] }))
            break
          case 'worked':
            patch((m) => ({ ...m, worked: [...(m.worked ?? []), e.worked].slice(-3) }))
            break
          case 'feature':
            patch((m) => ({ ...m, features: [...(m.features ?? []).filter((f) => f.card !== e.feature.card), e.feature] }))
            break
          case 'picture':
            patch((m) => ({ ...m, pictures: [...(m.pictures ?? []).filter((p) => p.id !== e.picture.id), e.picture] }))
            break
          case 'mismatch':
            patch((m) => ({ ...m, mismatch: e.note }))
            break
          case 'memory-used':
            patch((m) => ({ ...m, used: e.used }))
            break
          case 'memory':
            patch((m) => {
              const notes = m.memories ?? []
              const known = notes.some((n) => n.memoryId === e.note.memoryId)
              return { ...m, memories: known ? notes.map((n) => (n.memoryId === e.note.memoryId ? e.note : n)) : [...notes, e.note] }
            })
            break
          case 'tool':
            patch((m) => {
              const others = m.tools.filter((t) => t.callId !== e.callId)
              const confirm = e.status === 'running' ? m.confirm : undefined
              return { ...m, confirm, tools: [...others, { callId: e.callId, label: e.label, icon: e.icon, status: e.status, copy: e.copy, open: e.open }] }
            })
            break
          case 'confirm':
            patch((m) => ({ ...m, confirm: { confirmId: e.confirmId, card: e.card, since: Date.now() } }))
            break
          case 'receipt':
            patch((m) => {
              const receipts = [...(m.receipts ?? [])]
              receipts[e.at] = e.receipt
              return { ...m, receipts, confirm: undefined }
            })
            break
          case 'done':
            patch((m) => ({ ...m, streaming: false, confirm: undefined, ...(e.stopped ? { stopped: true } : {}) }))
            if (e.id === currentId.current) {
              setBusy(false)
              currentId.current = null
            }
            break
          case 'error':
            patch((m) => ({ ...m, streaming: false, confirm: undefined, error: e.message, ...(e.kind && e.kind !== 'other' ? { errorKind: e.kind } : {}) }))
            if (e.id === currentId.current) {
              setBusy(false)
              currentId.current = null
            }
            break
        }
      }),
    []
  )
  // After the listener above, so a chat sent back to a reloaded window can't arrive too early.
  useEffect(() => window.otty.chatReady(), [])

  const last = messages[messages.length - 1]
  // Until the first word, tools included: the thinking row says what the running tool is doing (D-62). Not while a
  // card waits, which says it itself.
  const waitingFirstToken = busy && (last?.role === 'user' || (last?.role === 'assistant' && !last.text && !last.confirm && !last.calc))

  const clear = () => {
    setMessages([])
    setBusy(false)
  }

  return { messages, busy, setBusy, waitingFirstToken, clear, focusId, learn, draft }
}
