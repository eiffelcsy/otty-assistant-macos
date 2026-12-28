import { t } from '../../../shared/i18n'
import type { Place } from '../frame/Frame'
import { prettyKey } from '../lib/keys'
import type { SectionId } from '../panel/settings/Settings'

// Show me around (D-129, Spec 15, Part 5): the parts and their stops, as data. A new screen or feature adds its stop
// here; `find` lists where to look, best first.

export interface Stop {
  id: string
  at: { place: Place; section?: SectionId }
  /** Waits for the user to open that screen. */
  press?: true
  find: string[]
  title: string
  words: string
}

export interface Part {
  id: string
  icon: string
  title: string
  line: string
  stops: Stop[]
}

export interface TourSetup {
  den: boolean
  chats: boolean
  askKey: string
  talkKey: string
}

const mark = (name: string): string => `[data-tour="${name}"]`

/** A screen to press: the open screen menu's line, then the nav's button, then the screen menu's button, else (a pushed page has no menu) Back to it. */
const press = (id: string, place: Place, title: string, words: string): Stop => ({
  id,
  at: { place },
  press: true,
  find: [`.screen-menu__list ${mark(`go-${place}`)}`, `.nav-btn${mark(`go-${place}`)}`, mark('screens'), '.frame__back'],
  title,
  words
})

const on = (id: string, place: Place, find: string | string[], title: string, words: string): Stop => ({ id, at: { place }, find: [find].flat(), title, words })

const inSettings = (id: string, section: SectionId, find: string, title: string, words: string): Stop => ({ id, at: { place: 'settings', section }, find: [mark(find)], title, words })

export function parts({ den, chats, askKey, talkKey }: TourSetup): Part[] {
  return [
    {
      id: 'ask',
      icon: 'keyboard',
      title: t('Ask from any app'),
      line: t('Highlight, snip or talk, wherever you are'),
      stops: [
        inSettings('ask-key', 'keys', 'askHotkey', t('Ask about anything'), t('In any app, highlight something and press {key}. With nothing highlighted, draw a box round what you mean.', { key: prettyKey(askKey) })),
        inSettings('ask-talk', 'keys', 'talkHotkey', t('Talk instead of typing'), t('Hold {key} while you talk, then let go. Your words wait in the box until you send them.', { key: prettyKey(talkKey) })),
        inSettings('ask-pool', 'you', 'showBubble', t('Otty in the pool'), t('Click the floating otter to open this window. Right-click it for Pause and more.')),
        inSettings('ask-roam', 'you', 'petMode', t('Where Otty swims'), t('Let it roam your screen, keep it in the pool, or keep it quiet.'))
      ]
    },
    {
      id: 'home',
      icon: 'home',
      title: t('Home'),
      line: t('Your day at a glance'),
      stops: [
        press('home-go', 'home', t('Home'), t('How your day stands, at a glance. Press it to open.')),
        on('home-words', 'home', '.cove-hero__words', t('Your day in one line'), t('If something needs your OK, it says so here, and the card is just below.')),
        on('home-cards', 'home', ['.home__pair .home-block', '.home__pair'], t('Cards for your day'), t('Your calendar, what’s due, your goals, and what Otty is looking after.')),
        on('home-custom', 'home', mark('customise'), t('Make Home yours'), t('Choose which cards you see.')),
        on('home-box', 'home', '.message-box', t('Ask from here too'), t('What you type here starts a new chat.'))
      ]
    },
    {
      id: 'chat',
      icon: 'comment-alt',
      title: t('Chat'),
      line: t('Questions, files and things Otty makes'),
      stops: [
        press('chat-go', 'chat', t('Chat'), t('Where you and Otty talk. Press it to open.')),
        on('chat-box', 'chat', '.message-box', t('Ask anything'), t('Otty can look things up, work out sums, draw charts, and write documents, slides and sheets.')),
        on('chat-snip', 'chat', mark('snip'), t('Show Otty what you see'), t('Snip part of your screen, then ask about it.')),
        on('chat-files', 'chat', mark('attach'), t('Give it files'), t('PDFs, Office files, pictures and code. You can drop them on this window too.')),
        on('chat-steps', 'chat', '.message-box', t('Let Otty point the way'), t('Ask how to do something in an app you have open. Otty can point at each button there, just as it’s doing now.')),
        on('chat-answer', 'chat', '.msg--latest .msg__actions', t('Under each answer'), t('Copy it or try again. The ··· menu has more, like making it shorter or keeping it.')),
        on('chat-new', 'chat', mark('new-chat'), t('Start fresh'), t('A new subject goes best in a new chat.')),
        ...(chats ? [on('chat-past', 'chats', '.history__search', t('Find an old chat'), t('Search by a word you remember, or by what it was about.'))] : [])
      ]
    },
    {
      id: 'log',
      icon: 'logbook',
      title: t('Logbook'),
      line: t('What Otty did, and how to undo it'),
      stops: [
        press('log-go', 'logbook', t('Logbook'), t('Everything Otty did, is doing and will do. Press it to open.')),
        on('log-views', 'logbook', ['.logbook__views button', '.log-head__menu'], t('Look for one thing'), t('What needs you, what’s coming up, what Otty changed, and what left your Mac.')),
        on('log-list', 'logbook', ['.log-entry', '.log-ledger'], t('Every line opens'), t('See what happened and why. When a change can be taken back, Undo is on its line.'))
      ]
    },
    {
      id: 'note',
      icon: 'notebook',
      title: t('Notebook'),
      line: t('What Otty knows about you'),
      stops: [
        press('note-go', 'notebook', t('Notebook'), t('What Otty knows about you. Press it to open.')),
        on('note-add', 'notebook', '.memory-add', t('Yours to change'), t('Add something Otty should know. You can change or delete any note, any time.')),
        on('note-words', 'notebook', '.notebook__tabs', t('Words you’re learning'), t('Save a word from an explanation, and a Phrasebook shows up here to practise with.'))
      ]
    },
    {
      id: 'cal',
      icon: 'calendar',
      title: t('Calendar'),
      line: t('Your week, and help with it'),
      stops: [
        press('cal-go', 'calendar', t('Calendar'), t('Your week, with your connected calendars beside it. Press it to open.')),
        on('cal-add', 'calendar', mark('cal-add'), t('Add an event'), t('Press here, or ask Otty in a chat to find a free hour and plan it.')),
        on('cal-view', 'calendar', mark('cal-view'), t('The view you like'), t('Switch between the week and the month. A small paw marks what Otty added.'))
      ]
    },
    {
      id: 'pouch',
      icon: 'pouch',
      title: t('Pouch'),
      line: t('Things worth keeping'),
      stops: [
        press('pouch-go', 'pouch', t('Pouch'), t('Charts, pictures, slides and whole answers you kept. Press it to open.')),
        on('pouch-keep', 'pouch', mark('pouch-keep'), t('Keep what you like'), t('Press Keep under a chart or a picture, and find it here later.')),
        on('pouch-new', 'pouch', mark('pouch-new'), t('Make something yourself'), t('Start a document, slides or a sheet. Otty can help you write and edit it.'))
      ]
    },
    {
      id: 'plans',
      icon: 'bullseye',
      title: t('Plans'),
      line: t('Goals, and things done for you'),
      stops: [
        press('plans-go', 'plans', t('Plans'), t('Your goals, and things Otty does for you. Press it to open.')),
        on('plans-new', 'plans', mark('plans-new'), t('Hand something over'), t('Track a goal, watch a web page, get a brief before meetings, or teach Otty a routine by doing it once.'))
      ]
    },
    ...(den
      ? [
          {
            id: 'den',
            icon: 'den',
            title: t('Den'),
            line: t('Play with Otty'),
            stops: [
              press('den-go', 'den', t('Den'), t('A quiet place to play with Otty. Press it to open.')),
              on('den-shelf', 'den', mark('keepsakes'), t('Keepsakes and snacks'), t('Asking Otty things fills its snack basket, and first times leave a keepsake on the shelf.'))
            ]
          }
        ]
      : []),
    {
      id: 'yours',
      icon: 'settings',
      title: t('Make Otty yours'),
      line: t('Connections, folders and privacy'),
      stops: [
        inSettings('set-links', 'links', 'links', t('Connect your apps'), t('Calendars, mail, Slack, Canvas and Notion. Otty only reads, until you let it add things.')),
        inSettings('set-folders', 'links', 'folders', t('Share a folder'), t('Otty sees only the folders you pick here, and only looks until you say otherwise.')),
        inSettings('set-tiles', 'tiles', 'tiles', t('Questions you ask often'), t('Save one as a tile, and it’s one press away.')),
        inSettings('set-care', 'care', 'care', t('Look after me'), t('Gentle words about breaks and clashes. Off until you choose them.')),
        inSettings('set-features', 'features', 'features', t('Small tools, made for you'), t('Ask Otty for a timer or a tracker. It builds it, and you find it here.')),
        inSettings('set-sent', 'privacy', 'sent', t('What left your Mac'), t('Every question, search and page read is listed there.')),
        inSettings('set-pause', 'privacy', 'pause', t('Stop everything'), t('One press pauses Otty, and nothing runs until you say so.'))
      ]
    }
  ]
}

/** The last stop: nothing to point at, and it leaves the user on the tour's page. */
export const endStop = (): Stop => ({ id: 'end', at: { place: 'settings', section: 'tour' }, find: [], title: t('That’s all of it'), words: t('Come back to any part here, whenever you like.') })
