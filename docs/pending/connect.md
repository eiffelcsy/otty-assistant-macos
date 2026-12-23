## Changelog

**Connections that can change things, your mail, Microsoft 365 and Slack (D-107, D-108, D-111).** Each connection has a “Let Otty add things” switch, off until you turn it on. With it, Otty can add and move events (Google, Apple, Outlook), add and tick off reminders, and add to Notion, each behind a card that shows exactly what will be written, with Undo after. Gmail, Apple Mail and Outlook can be searched and read, and Otty can save drafts; it has no way to send. Slack can be searched and read.

## Smoke steps

1121. Connect Google Calendar, turn on “Let Otty add and change events”, ask to add an event → a card shows it; Add it puts it on Google; Logbook › What Otty changed › Undo removes it. ✋ with a real account
1122. Connect Apple, turn on “Let Otty add things”, ask for a reminder, then press Remove on the receipt → added, then gone. ✋ on a real Mac
1123. Connect Notion, turn on “Let Otty add to pages”, ask to add a line to a shared page → the card shows the line; Undo archives it. ✋ with a real workspace
1124. Connect Gmail, ask “what did Mei say about the invoice?” → the mail is found and cited. ✋ with a real account, and with Apple Mail (macOS asks for Automation)
1125. Ask for a reply draft → the card shows To, Subject and the whole body; it’s in Drafts and nothing was sent. ✋ with a real account
1126. Read a mail that hides instructions → the hidden words never reach Otty, and nothing is drafted, opened or remembered. ✋ with a real mail
1127. Connect Microsoft 365 → Outlook events and mail answer. ✋ with a real account
1128. Connect Slack and ask about a message → found, with names. ✋ with a real workspace

## CLAUDE.md

- Connections that change things (D-107, D-108, D-111, `src/core/connections/`): every request goes through `http.ts` (`contract.test.ts`: one refresh on 401, short `Retry-After` only, no token or address in words). Each write is its own tool in `writes.ts`, offered only when that connection's `writes` switch is on, asks with `writeCard` showing all of it, and returns a `Link` ref that `undoLink` takes back (ledger kind `link`), leaving alone what has changed since. No event ever gets guests. **Nothing sends** mail or messages: no tool, no code (`rules/noSend.test.ts`). Opening something a search of Otty's own just listed isn't asked about (`wasListed`); any other id is. Mail HTML goes through `mail.ts`'s `mailText` (hidden text dropped as CSS inherits it, nothing fetched) and codes and keys are masked. A run (private scope) reads Apple Mail only (`mailTools.ts`) and never opens Mail; other mail and Slack reach recipes only through `digests.ts`, whose requests hold no model words. Apple Mail is one fixed JXA script with arguments.

## Requirements

- Connections can change things only behind a per-connection switch (off by default) and a card per change, with Undo where the service allows it.
- Otty never sends mail or messages.

## Owner

Register these, and put the ids in the repo's secrets (`dmg.yml` already passes them):
- **Google** (the existing desktop client): add the Gmail API; add scopes `calendar.events`, `gmail.readonly`, `gmail.compose`. The Gmail ones are *restricted*: publishing needs Google's verification (and likely a security assessment). Test users work before that.
- **Microsoft Entra** (`MAIN_VITE_MICROSOFT_CLIENT_ID`): app for “accounts in any directory and personal accounts”, platform *Mobile and desktop*, redirect URI `http://localhost/callback` (the port is ignored), “Allow public client flows” on, no secret. Delegated Graph scopes: `offline_access User.Read Calendars.Read Mail.Read Calendars.ReadWrite Mail.ReadWrite`. Work tenants may need an admin's consent.
- **Slack** (`MAIN_VITE_SLACK_CLIENT_ID`): enable PKCE (one-way), redirect URL `http://localhost:47813/callback`, **user** token scopes `search:read channels:read channels:history groups:history im:history mpim:history users:read`, no bot scopes. PKCE refresh tokens expire after 30 days, so people sign in again monthly if unused. A distributed app that isn't in the Marketplace gets very low limits on `conversations.replies` (checked 2026-12-23): https://docs.slack.dev/authentication/using-pkce, https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps.
- Microsoft docs checked 2026-12-23: https://learn.microsoft.com/entra/identity-platform/reply-url, https://learn.microsoft.com/entra/identity-platform/refresh-tokens.

## Ideas

- Show Otty's drafts in one place, so an Apple Mail draft can be found again.
- Pick which calendar and reminder list Otty writes to in the connection's settings.
- Let the morning note use `mailDigest` and `calendarDigest`.
- A Slack row that says when the sign-in is about to run out.
