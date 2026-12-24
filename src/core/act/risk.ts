import type { StepAction } from '../../shared/types'

// Steps that can't be undone with ⌘Z get a second click. This only ever adds a question, so a false alarm costs a click.

const RISKY = /\b(delete|erase|empty trash|empty bin|format|send|submit|post|publish|pay|purchase|buy|checkout|transfer|subscribe|confirm|discard|sign out|log ?out|reset|remove|uninstall|shut ?down|restart|factory)\b|刪除|删除|清空|格式化|發送|发送|提交|發佈|发布|付款|轉賬|转账|訂閱|订阅|確認|确认|購買|购买|登出|重設|重置/i

/** ⌘Q and ⌘W lose work, and ⌘⌫ deletes. */
const RISKY_KEYS = /(⌘|command|cmd)[\s+⇧⌥⌃]*(shift\+|option\+)*(⌫|delete|backspace|q|w)$/i

export function isRisky(action: StepAction): boolean {
  if (action.kind === 'menu') return RISKY.test(action.path.join(' '))
  if (action.kind === 'keys') return RISKY_KEYS.test(action.combo) || RISKY.test(action.combo)
  return false
}

/** Apps whose windows are never pictured to find a button: passwords live in them. */
export const PRIVATE_APPS = /1password|onepassword|bitwarden|dashlane|keychain|com\.apple\.passwords|^passwords$/i

export const isPrivateApp = (app: { name?: string; bundleId?: string } | null): boolean => !!app && (PRIVATE_APPS.test(app.bundleId ?? '') || PRIVATE_APPS.test(app.name ?? ''))

/** D-94: a control whose name sounds like it can't be taken back gets the warning ring. */
export const riskyLabel = (words: string): boolean => RISKY.test(words)
