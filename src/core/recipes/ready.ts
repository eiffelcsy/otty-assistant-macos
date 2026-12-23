import type { NewRecipe, RecipeDraft } from '../../shared/plans'
import { t } from '../../shared/i18n'
import { cleanDraft, httpsUrl, plainHost } from './clean'

// The recipes Otty knows how to make without being asked in words (Plans › New). Templates in code, checked like any.

export function ready(x: unknown): RecipeDraft | null {
  const n = x as NewRecipe | null
  if (n?.kind === 'watch') {
    const address = typeof n.url === 'string' && !/^[a-z]+:/i.test(n.url.trim()) ? `https://${n.url.trim()}` : n.url
    const url = httpsUrl(address)
    if (!url) return null
    const about = typeof n.about === 'string' && n.about.trim() ? n.about.trim() : 'anything important that changes'
    return cleanDraft({ title: t('Watch {site}', { site: new URL(url).hostname.replace(/^www\./, '') }), brief: about, trigger: { kind: 'page', url, repeat: { every: 'day' }, time: n.time }, needs: ['web'], sites: null, place: { kind: 'chat' } })
  }
  if (n?.kind === 'week') {
    const typed = typeof n.web === 'string' ? n.web.trim() : ''
    const site = typed ? plainHost(typed.replace(/^https:\/\//i, '').split('/')[0]) : null
    if (typed && !site) return null
    return cleanDraft({
      title: t('Monday prep'),
      brief: `Get the user ready for the week: what’s on the calendar, what reminders and coursework are due, and anything to prepare first. Keep it short.${site ? ` Also take what matters this week from https://${site}/.` : ''}`,
      trigger: { kind: 'time', repeat: { every: 'week', day: 1 }, time: n.time },
      needs: ['calendar', 'reminders', 'canvas'],
      sites: site ? [site] : null,
      place: { kind: 'chat' }
    })
  }
  if (n?.kind === 'replies')
    return cleanDraft({
      title: t('Draft replies for me'),
      brief: 'Draft replies to unread mail that asks something, from people the user has written to before.',
      trigger: { kind: 'replies', repeat: { every: 'day' }, time: n.time },
      needs: ['mail'],
      sites: null,
      place: { kind: 'home' }
    })
  if (n?.kind === 'meetings')
    return cleanDraft({
      title: t('Meeting brief'),
      brief: 'In three short lines, get the user ready for their next meeting, from their calendar and reminders: what it is, what’s around it, and anything to bring or finish first.',
      trigger: { kind: 'before-event', minutes: n.minutes },
      needs: ['calendar', 'mail', 'reminders'],
      sites: null,
      place: { kind: 'home' }
    })
  return null
}
