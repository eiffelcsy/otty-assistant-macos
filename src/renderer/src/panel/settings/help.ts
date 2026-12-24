import { t } from '../../../../shared/i18n'
import { keyWords } from '../../lib/keys'
import type { HotkeySetting } from '../../../../shared/hotkeys'

// D-79: the answers under Settings › Help, "How do I…". Shortcuts are shown from the person's own settings.

export interface HowTo {
  question: string
  answer: string
}

export function howTo(s: Record<HotkeySetting, string>): HowTo[] {
  return [
    { question: t('Ask about something you highlighted'), answer: t('Highlight text in any app and press {key}. Otty opens next to it.', { key: keyWords(s.askHotkey) }) },
    { question: t('Ask about part of the screen'), answer: t('Press {key}, then drag over what you want Otty to look at.', { key: keyWords(s.snapHotkey) }) },
    { question: t('Ask about the whole screen'), answer: t('Press {key}. Otty sees everything on it, so close anything private first.', { key: keyWords(s.screenHotkey) }) },
    { question: t('Talk instead of typing'), answer: t('Hold {key} and talk, then let go. Your words go in the box for you to check and send. Your voice stays on your Mac.', { key: keyWords(s.talkHotkey) }) },
    {
      question: t('Stop Otty for a while'),
      answer: t('Right-click the floating otter and choose Pause everything, or use Pause in the sidebar. Nothing runs until you resume.')
    },
    { question: t('See what left your Mac'), answer: t('Open the Logbook and choose What left my Mac. Every question, search and page read is listed.') },
    { question: t('Connect your calendar or apps'), answer: t('Settings › Connections. Otty only reads, and shows every read in What left my Mac.') },
    { question: t('Keep something Otty made'), answer: t('Press Keep on a chart, diagram or slides. It goes to your Pouch (⌘6).') }
  ]
}
