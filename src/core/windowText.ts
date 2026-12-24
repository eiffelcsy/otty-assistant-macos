import { maskSecrets } from '../shared/secrets'

// What's read off a window (D-115) before the model sees it: keys and passwords, card numbers and one-time codes are
// taken out, on the Mac.

const CARD = /\b\d(?:[ -]?\d){12,18}\b/g
/** The check digit every payment card has, so an order number usually isn't taken for one. */
function luhn(number: string): boolean {
  const digits = number.replace(/\D/g, '').split('').reverse().map(Number)
  return digits.reduce((sum, d, i) => sum + (i % 2 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : d), 0) % 10 === 0
}

const ABOUT_CODE = /\b(?:code|otp|passcode|verification|verify|one.time|2fa|pin)\b|驗證碼|验证码|一次性密碼/i
const CODE = /(?<![\d.,$])\b(?:\d{3}[ -]\d{3}|\d{4,8})\b(?![.,]\d)/g

export function maskWindow(text: string): string {
  const lines = maskSecrets(text)
    .text.replace(CARD, (n) => (luhn(n) ? '[card number]' : n))
    .split('\n')
  // A code often sits on the line under the words that name it.
  return lines.map((line, i) => ([lines[i - 1], line, lines[i + 1]].some((l) => l !== undefined && ABOUT_CODE.test(l)) ? line.replace(CODE, '[one-time code]') : line)).join('\n')
}
