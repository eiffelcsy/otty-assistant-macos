import { BrowserWindow, clipboard, Menu, shell } from 'electron'
import type { PageSize } from '../../shared/page'
import type { PanelOpenPayload, QuickState } from '../../shared/types'
import { captureScreenshot, captureSelection, frontmostApp, MAX_TEXT } from '../capture'
import { askAboutSelection, practiceAsk, setPracticing } from '../captureRoute'
import { signalOtty } from '../mood'
import { answerPool, dismissSay, poolOpens, sayFits, sayMenu } from '../notify'
import { menuTemplate, recallPet } from '../controls'
import { closeViewer, drawPage, exportDrawing, showDrawing, viewerContent } from '../draw'
import { pendingFiles } from '../files'
import { copyText } from '../macHands'
import {
  endBubbleDrag,
  expandPanel,
  expandQuickToPanel,
  getBubble,
  getPanel,
  getPickup,
  getQuick,
  load,
  openPanel,
  pickupPicture,
  readPickup,
  resizeQuick,
  resizeSay,
  setQuickState,
  showPanelAtCursor,
  shrinkPanel,
  showPickup,
  startBubbleDrag,
  webPreferences
} from '../windows'
import { glideReady } from '../roomy'
import { chat, jobs } from '../core'
import { getStored, savePictureKey } from '../../core/settings'
import { copiedKeyFor } from '../../shared/services'
import { tellSettings } from '../notify'
import { handle, on } from './check'

export function registerWindows(): void {
  // D-65: Expand and Shrink (the header's button, ⇧⌘E). The window asks; main decides how the move goes.
  handle('window:state', (_e, to: 'expand' | 'shrink') => (to === 'expand' ? expandPanel() : shrinkPanel()))
  on('window:glide-ready', () => glideReady())
  // Invoked from the panel's buttons: hide first so the previous app regains focus.
  handle('capture:selection', async () => {
    getPanel()?.hide()
    await new Promise((r) => setTimeout(r, 250))
    const [payload, app] = await Promise.all([captureSelection(), frontmostApp()])
    payload.app = app
    showPanelAtCursor()
    return payload
  })
  handle('capture:screenshot', async () => {
    getPanel()?.hide()
    const app = frontmostApp()
    const payload = await captureScreenshot()
    payload.app = await app
    showPanelAtCursor()
    return payload
  })

  handle('panel:close', () => getPanel()?.hide())
  // Read only for onboarding's key step (which asks on focus), and only while the window is on show. Never logged or kept, and only a key's shape gets back.
  handle('onboarding:copied-key', async (_e, service: 'deepseek' | 'claude' | 'openai') =>
    getStored().onboarded || !getPanel()?.isVisible() ? null : copiedKeyFor(service, await clipboard.readText())
  )
  handle('practice:set', (_e, on: boolean) => setPracticing(on))
  handle('practice:ask', () => practiceAsk())
  handle('quick:close', () => getQuick()?.hide())
  handle('quick:expand', () => {
    getPanel()?.webContents.send('panel:open', { context: null } satisfies PanelOpenPayload)
    expandQuickToPanel()
  })
  on('quick:resize', (_e, height: number) => resizeQuick(height))
  on('quick:state', (_e, state: QuickState) => setQuickState(state))

  handle('shell:open', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) return shell.openExternal(url)
  })
  handle('clipboard:write', async (_e, text: string) => {
    await copyText(text)
  })

  handle('pickup:open', (_e, dataUrl: string) => showPickup(dataUrl))
  handle('pickup:picture', () => pickupPicture())
  handle('pickup:read', () => readPickup())
  handle('pickup:close', () => getPickup()?.close())

  handle('drawing:export', (e, d: unknown, how: 'copy' | 'png' | 'pdf') => exportDrawing(d, how, BrowserWindow.fromWebContents(e.sender)))
  // D-120: a page may name a picture from another answer, so an unknown answer id finds it anywhere in the chat.
  handle('pictures:get', (_e, answerId: string, pictureId: string) => chat.pictureAt(answerId, pictureId) ?? chat.pictureAnywhere(pictureId))
  handle('pictures:key', (_e, key: string) => {
    const next = savePictureKey(key)
    tellSettings(next)
    return next
  })
  handle('drawing:page', (_e, html: string, size: PageSize) => drawPage(html, size))
  handle('drawing:show', (_e, v: unknown) => showDrawing(v, (win) => load(win, 'viewer'), webPreferences))
  handle('viewer:content', () => viewerContent())
  handle('viewer:close', () => closeViewer())

  on('bubble:drag', (_e, phase: 'start' | 'end') => {
    if (phase === 'start') return startBubbleDrag()
    if (endBubbleDrag()) return
    // A click, not a drag: while a look-up waits in a chat, the pool opens that chat at its card (D-87).
    const work = poolOpens()
    if (work) openPanel(work, 'bubble')
    else void askAboutSelection('bubble')
  })
  // D-37: files dropped on the otter start a new chat with them in the tray, in the window beside it.
  handle('bubble:feed', (_e, ids: string[]) => {
    const files = pendingFiles(ids)
    if (files.length) openPanel({ context: null, files }, 'bubble')
  })
  // D-37 step 2: dragged text is a highlight. A drag doesn't bring the bubble forward, so the app it came from is still in front.
  handle('bubble:feed-text', async (_e, dropped: string) => {
    const text = dropped.trim().slice(0, MAX_TEXT)
    if (text) openPanel({ context: { kind: 'text', text }, app: await frontmostApp() }, 'bubble')
  })
  // D-87: the pool's speech box. It sends a look-up's id; main acts only on the question the box was shown.
  handle('say:decide', async (_e, id: string, allow: boolean) => {
    if (sayFits(id)) await jobs.answer(id, allow)
  })
  handle('say:dismiss', (_e, id: string) => dismissSay(id))
  handle('say:open', (_e, id: string) => {
    if (sayFits(id)) openPanel({ context: null, notice: `open-work:${id}` }, 'bubble')
  })
  // D-96: the answer picked, by its place. Main knows what it asked and what that answer does.
  handle('say:menu', () => sayMenu())
  handle('say:answer', (_e, index: number | null) => answerPool(index))
  on('say:height', (_e, height: number) => resizeSay(height))
  on('bubble:menu', () => {
    const b = getBubble()
    if (b) Menu.buildFromTemplate(menuTemplate()).popup({ window: b })
  })
  on('pet:interact', (_e, action) => signalOtty({ kind: 'interact', action }))
  handle('pet:recall', () => recallPet())
}
