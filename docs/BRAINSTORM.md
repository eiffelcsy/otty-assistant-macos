# Otty — Feature brainstorm

A living list of ideas, so every iteration can ask: *what would make Otty more of a smart, friendly on-screen pet that helps with anything?*

## The vision, in one breath

> A small otter that lives on your screen, notices what you're looking at, and helps with whatever it is (explaining, fixing, writing, remembering, doing), and makes things with you that you keep: pages, decks, sheets and the little cards it gathers. In plain words and in your language, on your Mac first and later wherever you are, without ever making you feel stupid or watched.

Three pillars. An idea should push at least one of them without hurting the others:

1. **Alive**: it feels like a pet in a place of its own, not a window. The cove it lives in, its water-like motion and its painted art are part of the product, not a skin on a chat app.
2. **Aware**: it understands what's on screen and what you're trying to do.
3. **Able**: it can actually help you get the thing done, safely, and what it makes are **things you keep** (Pebbles, in the Pouch), not scrollback.

**Not a chat clone (2026-11-20).** A chat window with a cute avatar is what every assistant ships, and Otty loses that fight on model quality alone. Otty wins on what a chat app doesn't have: a living place (the cove), objects you can hold and keep (Pebbles and the Pouch), a pet that grows with you, and trust you can inspect. Later, the same objects become what people and their otters share (Raft). Each new screen asks: does this look and feel like Otty's place, or like a chat log?

Under all three: **trust**. Non-technical users first, privacy by default, confirm cards before anything with side effects. Trust is also Otty's ceiling, so it gets real engineering of its own: see [Trust: the ceiling](#trust-the-ceiling).

The **relationship** comes first. One otter that grows with you, knows you and tells you the truth is what a generic agent can't copy.

The long-run direction, from something you ask to something that looks after things for you, is in [AUTONOMY.md](AUTONOMY.md). Check big features against its checklist.

## How to use this doc

- Add ideas freely, one line each, in the right section. Give each one **Impact** (H/M/L) and **Effort** (S/M/L, the DEVLOG's scale: the amount and complexity of the work, never a time).
- Status: `idea` · `considering` (worth a design sketch) · `→ D-n` (promoted to [DEVLOG.md](DEVLOG.md)) · `shipped` (see [CHANGELOG.md](CHANGELOG.md)) · `parked` / `rejected` (always with a reason, so we don't re-argue it).
- Mark an idea `shipped` when it ships. The next docs pass clears those rows, because CHANGELOG has them.
- Each table is ordered by **value per effort**: Impact (H 3, M 2, L 1) divided by Effort (S 1, S–M 1.5, M 2, M–L 2.5, L 3).
- [ROADMAP](ROADMAP.md) says what gets built and in what order (2026-12-23). An idea it names is planned there, whatever its status says here. To add one, change the roadmap first, then promote it to the dev log.
- Ask of every idea: **does it make this feel more like *your* otter? Would someone who has never heard of an API want it? Does it get better on its own when the model does?** An idea that fails the first two goes to [Parked](#parked--rejected-with-reasons), however clever.
- Signals to watch: what users type after the clarify card, errors they hit, and features they ask for.

**Cleaned up on 2026-12-23.** About 130 shipped rows went (CHANGELOG has them), duplicates were merged, and what no longer fits the vision moved to Parked with its reason. The full old list is in git. New ideas from that pass are marked **new**; the research behind them is in [AUTONOMY](AUTONOMY.md#what-other-assistants-do-2026-12-23) and [What the research says](#what-the-research-says).

---

## Alive: pet and place

Every row keeps the motion rules: touch is instant, Otty's motion is water, what runs while idle is measured (NFR-3), and reduced motion gets a fade.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **Presence before words** (**new**): Otty looks up and the pool ripples a moment before it says something unprompted, so a line never comes from nowhere. In a small study, showing presence made proactive help less disruptive | H | S | shipped (Unreleased) |
| **No guilt trips** (**new**): Otty never pleads, looks sad or counts days when it's hidden, quit or told no. It can still say a warm goodbye, greet you happily, and give you reasons to return (the morning note, finished look-ups, the den). A written rule, and a test over its lines | M | S | shipped (Unreleased) |
| The first answer, and the practice answer in onboarding, get a cheer from Otty and one line, once | M | S | shipped (Unreleased) |
| **Our story** (Alive): a quiet timeline in the den of milestones together (the first question, the first goal done, a hundred things kept), from the ledger and counters, never from chat text. The answer to "companions forget you" | M | S | shipped (Unreleased) |
| **A fuller cove:** one reed clump, one lily pad and one cloud read as plain and empty. Compose each painting with more of the pieces already painted (`reeds-tall`, `stones`, the plain `lilypad`, `cloud-puff` sources exist but aren't cut or placed), a few more where they're missing, set by depth so the parallax has layers to work with; motion stays the brief, on-touch kind in the rows here | H | S–M | shipped (Unreleased) |
| The cove in the empty quick view as a thin strip, and behind onboarding's first screen | M | S | idea |
| **Otty's den:** a pet home with shells, keepsakes, gentle stats and play. Real help becomes food; first uses earn keepsakes, so rewards teach what Otty can do; accessories come later. See the [concept note](#ottys-den-feeding-play-and-cosmetics) | H | M | shipped (Unreleased) |
| **Little promises that feed Otty** (Alive): the user sets one to three tiny daily intentions (water, a walk, 20 pages). Keeping one gives Otty a treat in the den; missing one changes nothing. Finch's loop, with Otty's art and no streak to lose | H | M | shipped (Unreleased) |
| Edge docking: drag the pool to a screen edge and it tucks in, with Otty's face peeking out | H | M | considering; the pool's step 2 |
| **Glass like the Mac's own (Liquid Glass):** Apple keeps its glass nearly clear because the ink adapts, not the glass: words and symbols flip dark or light with what's behind them, with a soft shadow, and the glass reads as glass through lensing and bright rims at its edges, not frost. The cove knows its paintings, so a card's words could flip by where it sits (dark ink on the sky, light over the water, worked out from `prepare.py --patches` or sampled once per scroll position band), and the tint could fall to near zero with the glass's contrast rule back at 4.5:1 (it's 3.5:1 since 2026-11-21). Keep Reduce transparency's solid fallback | H | M | idea (2026-11-21) |
| **Otty swims over:** between Home and the empty chat, Otty swims from one spot to the other instead of riding the column | M | S–M | shipped (Unreleased) |
| **The rest of the specced motion:** an answer surfacing through a water line, a decided item folding into its receipt, messages gliding up as extras arrive, the Logbook's undo stroke, reeds that sway once (DESIGN.md, "Signature moments") | M | S–M | idea; each is small, so take one when its screen is open. Measure long chats first |
| **More floating fidgets** on the rig: paws over the eyes, a favourite stone patted on the chest, wrapped in kelp while dozing, a full roll ([rig-research](design/rig-research.md), "Floating otters") | M | M | idea; the CPU budget now has room (NFR-3) |
| The window growing out of the pool and pouring back into it (Spec 13, step 3) | M | M | idea |
| **The living cove, step 3:** the cove follows the weather and season, from the Mac's own time and, if allowed, a coarse location, never sent anywhere | M | M | idea, after step 2 |
| A character that grows: Otty's manner and in-jokes change with your history together, so it's clearly yours after a year | H | L | idea, extends Otty's den |

## Aware: understanding the screen and intent

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Try asking from more of what Otty knows: people ("Draft a birthday note to Mum"), habits, the apps used most; today only a goal shapes it | M | S | idea, from use |
| OCR for scanned PDFs with the `otty-ocr` helper, which already reads pictures | M | S | shipped (Unreleased) |
| More one-tap page actions next to Summarize: key points, and "what should I do here?" | M | S | idea |
| Warm `otty-ocr` after launch, if the idle budget allows, so the first read isn't slow | M | S | idea, after D-16 |
| Intent-lite: one tiny call chooses the tiles for text captures today, as a measured baseline for D-1 | M | S | idea, must follow `intent_feedback`'s no-raw-text rule |
| Read the page as the user sees it, signed in (Gmail, a bank): the browser's own text through Accessibility (`AXWebArea`), never cookies, behind a card like `read_page`'s. Today a signed-in page only gives its address and title, so Gmail works only with a highlight or a snip | H | M | shipped (Unreleased) |
| Know-how by app and version: read the app's own help, or its maker's, for the version in front, and keep it for next time | H | M | shipped (Unreleased) |
| Big documents: read past the 48K budget by finding the parts that matter, or in parallel chunks with page citations | H | M | shipped (Unreleased) |
| Files from where they are: ⌥Space on a file selected in Finder, and attaching in the quick view, which closes on a drag today | M | S–M | shipped (Unreleased) |
| Copy a pictured table with no model, using Apple's document reader (macOS 26) and `copyFormats` | M | S–M | idea |
| Pick up text on attached pictures, and click a detected address, date or phone number to act on it | M | S–M | idea |
| **Draw on a snip:** Otty circles and labels the part of your picture it's talking about, drawn over it by code | M | S–M | shipped (Unreleased) |
| Excel / PowerPoint / Pages attachments | M | M | shipped (Unreleased) |

## Able: actions and tools

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Talk to Otty, further: words that appear as you speak, a microphone button to hold in the message box, and talking about what's highlighted in one go | H | S–M | idea, from D-98 |
| Tiny first step, then the next: when the first step's calendar block ends, the pool asks "How did it go? Next: …" | H | S–M | idea, pairs with Work beside me |
| Editable `.pptx` export of a slides card (pptxgenjs), so Keynote and PowerPoint can change it | H | S–M | shipped (Unreleased) |
| **Sources row** under answers that searched: site icons, names and dates from the search results (`site_icon`, `site_name`, `date`), each opening the page | M | S | idea: answers can't load remote images, so main must fetch the icons and pass them as data URLs |
| Read an answer aloud, and say an English word on its word-help card (the Mac's own voice) | M | S | idea |
| `draft_email`: opens Mail with a pre-filled draft | M | S | idea |
| `find_file` via Spotlight (`mdfind`) and "open it" | M | S | shipped (Unreleased) |
| Instant answers beyond math: units, time zones ("3 pm London in HK") and dates ("90 days after 3 Nov"), worked out on the Mac | M | S | idea |
| `calculate` over a table: let the steps name a highlighted table's columns, so "what's the total of this column?" needs no retyping | M | S | idea, from D-12 |
| Step cards from a document: a checklist from a PDF's instructions, where the steps are the user's and the text is only the source | M | S | idea, from D-11 |
| Numbers on the screen: small marks on every control a multi-step answer names | M | S | shipped (Unreleased) |
| **Corrections join in:** a typed line while an answer or a guided session runs changes its course, instead of replacing it. Look-ups already take notes | H | M | shipped (Unreleased) |
| **Brain dump:** a hotkey with nothing highlighted opens an empty box for "renew passport, call mum, buy kelp". Otty sorts each line into a calendar block, a reminder or a note on one card, and each choice can be changed before saving | H | M | idea; needs a card with many changes, each with its own undo |
| **Keep a step card** as "how I do this" and have it offered next time, so a checklist becomes a personal recipe | H | M | shipped (Unreleased) |
| Next-question chips under answers: 2–3 follow-ups for people who don't know what to ask, each pre-answered so a tap is instant | H | M | idea |
| **Do the rest:** after a few steps, Otty offers to finish the ones left. The list is on the card first; it stops at a risky step, a missing control, another app or your hand on the mouse | H | M–L | considering; needs undo, attack tests and the owner's yes |
| **App Intents** (**new**): "Ask Otty", "Work beside me" and "Open the Logbook" from Siri, Spotlight and Shortcuts, which is how apps plug into Siri AI in macOS 27 | M | M | idea; needs a Swift extension inside an Electron app, so check that it's possible first |
| **Second look:** a checker recomputes the numbers and rereads the cited page while you read the answer, and speaks up only if something doesn't hold | M | M | shipped (Unreleased) |
| A sealed-off code runner for data questions on attached tables, with no files and no network | M | M | shipped (Unreleased) |

## Making things: Pebbles, the Pouch, docs, slides and sheets

What the model makes is **data in a typed format that Otty draws**, never code that runs, and anything that reaches outside uses the same tools, cards and ledger as a chat. Notes: [Pebbles](#pebbles-whats-left), [Otty docs, slides and sheets](#otty-docs-slides-and-sheets).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Drawings as a job's output: a background look that ends in a deck or diagram, not just a report | M | S | idea, after D-30 |
| Keep a chat's tables across restarts (masked, in `otty.db` with the chat) so "now by region" works tomorrow | M | S | idea, from D-35 |
| A **Chart this** tile when a highlight or attachment is a table, so charts are found without knowing to ask | M | S | idea, from D-35 |
| Turn a saved thing into a useful one: a screenshot of a recipe becomes a shopping list, a poster becomes a calendar event, as a Pebble | M | S | idea; mostly a try-asking chip over today's tools |
| A doc Pebble opened from the Pouch can be asked about: "Ask about this" starts a chat with the doc attached as text | M | S | shipped (Unreleased) |
| A doc's sources as real links in the viewer, through the same known-address check `read_page` uses, with each page's title | M | S | idea, from D-87 |
| Edit a Pebble's title on Keep, since the sentence before a drawing isn't always a good name | M | S | idea |
| A high-contrast theme for slides, for projectors and low vision, picked on the card | M | S | idea, from D-70 |
| **More kinds of Pebble:** tables, checklists, pages read, plans and word lists, through one `make_pebble` tool whose arguments code checks by kind | H | M | shipped (Unreleased) |
| A Pebble that stays fresh: a kept Pebble from a look-up can be refreshed by a job (a read-only look, behind its card), and says when it was last checked | H | M | shipped (Unreleased) |
| Free-form pages from the model (posters, one-page explainers) in a frame with no scripts. Gains the most from better models, and has the biggest attack surface | H | M | shipped (Unreleased) |
| **Drag a Pebble out** of an answer or the Pouch into another app: a chart as a picture, a table as rich text, a deck as a PDF | M | S–M | shipped (Unreleased) |
| **Otty slides:** a deck as a document you edit, not only a card: reorder, retitle, change a slide's layout, pick a theme, present, export `.pptx` and PDF. The model edits by proposing a new version that the user accepts | H | M–L | shipped (Unreleased) |
| Charts with two series (sales by month, a line per region) and by week, still worked out by code | M | M | idea, from D-35 |
| Edit a drawing by hand: tap a box in a diagram to rename it, or drag slides to reorder, and the card's text updates (the next answer sees it) | M | M | idea, from D-30 |
| Slides with the user's own pictures and snips, once there's a picture store that saved chats can use | M | M | idea, after D-30 |
| The Pouch as sea glass on the cove's sand: stones tinted by kind that settle when kept | M | M | idea; needs the art |
| **Otty docs:** a page Otty and you write together (headings, lists, tables, Pebbles inline), saved in `otty.db`, with versions and Markdown and `.docx` export. Otty proposes edits as marked changes, as the proofread card does | H | L | shipped (Unreleased) |
| **Otty sheets:** a small grid with formulas worked out by the mathjs allowlist (never the model), charts from its columns, and CSV and `.xlsx` in and out. The model fills and explains; code calculates | H | L | shipped (Unreleased) |

## Language and accessibility

For **bilingual people who work in English** and sometimes want help in their own language, Hong Kong and Singapore first.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Rewrite in a tone: fix mistakes and also make it shorter, warmer, firmer or more formal, still as marked changes | H | S–M | shipped (Unreleased) |
| "Bilingual mode": English answers gloss tricky terms inline, e.g. "latency (延遲)" | M | S | idea, an open question in D-2 |
| Casual written-Cantonese tone option for HK (係、唔、嘅) for chattier answers | M | S | idea |
| More home languages, one at a time: Taiwan 繁體中文 first (its own vocabulary, such as 軟體／列印), then 简体中文, 日本語, 한국어 | M | S | considering |
| Quick-view tiles: two or three under the capture, the user's own among them | M | S | idea |
| Morning note in the home language: the plan and the list words in 中文 when the home language is set | M | S | idea; today it's English |
| Common mistakes: the proofread card notices what keeps coming up ("you often drop plurals") and offers a short lesson, with D-10's memory | H | M | shipped (Unreleased) |
| **Personal phrasebook:** save word-help cards, collect them from a reading session, and get a short quiz now and then | M | M | shipped (Unreleased) |
| Otty's own words in 繁體中文: menus, Settings and errors | M | M | shipped (Unreleased) |

## Memory, history and data

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **Search by meaning:** "that chat about my visa" also finds passport and 簽證, by widening the search with one small model call | H | S–M | shipped (Unreleased) |
| **Your data, to take with you:** back up and restore everything, export a chat, move to a new Mac | M | S | shipped (Unreleased) |
| **An undo teaches** (**new**): when the user takes back something Otty did or noted, Otty keeps that and doesn't do or offer it again until asked | H | S–M | shipped (Unreleased) |
| **Forget what a connection taught** (**new**): disconnecting an app offers to forget the notes that came from it, and says how many | M | S | idea; at least one rival keeps them |
| **Memory you can trust, said out loud:** one line in onboarding and over the Notebook: "Otty only remembers what you see here, and forgets it when you say." It answers the top complaint about companion apps | M | S | idea; words only |
| Search filters: by app ("chats from Excel"), by date, with/without files | M | S | idea |
| Pin a chat, so it stays at the top and is never forgotten by age (the column is in the schema) | M | S | idea |
| Tidy memories now and then: a background pass merges overlaps and asks about stale ones ("still learning Spanish?") | M | S | idea, from D-10; a "Just do it" chore |
| **Recall:** "what did I decide about this last spring?" The model searches saved chats when it needs to, across years, and says which chat it found | H | M | shipped (Unreleased) |
| Re-read history: after a model upgrade, offer to refresh memories, titles and summaries from saved chats, so old data improves too | M | S–M | idea, after D-10; opt-in, shows the cost first |
| Encrypt `otty.db`, with the key in the Keychain, because a memory of someone's life is worth stealing | M | M | shipped (Unreleased) |

## Always there: a companion that stays on

| Level | What it means | Verdict |
| --- | --- | --- |
| **Present** | Otty is there from login, alive, and picks up where you left off | Built |
| **Working** | Otty finishes tasks and checks things while you do something else | Built, read-only |
| **Watching** | Otty continuously sends what's on screen to a model | Rejected (Parked). Local-only noticing is the alternative |

Background work reads and prepares, and never acts. It says who asked, when it runs and how to stop it.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Offer the deadline nudge when Canvas is connected, as one line on the connection's page, because few people will find the setting | H | S | idea, from D-97 |
| **A late yes still works** (**new**): something waiting for an OK never quietly expires. When the answer comes late, Otty checks the facts again first and says what changed. (Grok Bot's background approvals expire after 30 minutes) | H | S–M | shipped (Unreleased) |
| Deadline nudge from more places: Apple Reminders with a date, and an all-day event the user marks as a deadline | M | S | idea, from D-97; today only Canvas knows what's handed in |
| A one-tap way to start a job: a **Look into this** tile, and "keep going" on a report that hit its limit | M | S | idea, after D-22 |
| Say how far it got: a job's report ends with what it read and what it skipped, so a partial answer can be judged | M | S | shipped (Unreleased) |
| A repeating look pauses itself when its last three notes went unopened, and asks if it's still wanted | M | S | idea |
| "Back by 4:10" on the work card's second line, from the look-up's pace so far (Spec 14 drew it; D-87 shows pages only) | M | S | idea |
| Say why Otty is quiet: a small mark on the menu bar icon while it's paused, and the health line in the quick view after a hotkey that did nothing | M | S | idea |
| Free the panel and quick view after a long idle, to cut memory (about 100 MB each) | M | S | idea; measure what it costs NFR-1 |
| **What Otty is looking into** (**new**): one place in the Logbook for what it plans to look at next and why, read-only, steered in plain words ("less about flights") | H | M | idea, with Watch for me; needs the event log to be complete |
| **Watch for me:** check a page on a schedule and say only what changed (price, delivery, results) | H | M | shipped (Unreleased) |
| **Local-only noticing:** opt-in triggers from app switches and error dialogs. Nothing is sent until the user taps | H | L | considering |

## Recipes: small jobs Otty does for you

A recipe is a tile plus a trigger and a fixed list of tools. Otty's own chores and the ones people make are the same thing. The safety rules are in the concept note [Otty's chores](#ottys-chores-safe-proactive-work).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **Otty suggests one** (**new** shape): after the same kind of request three times, a card with **Add** and **Not now**. At most one a week, and a no sticks | H | S–M | shipped (Unreleased) |
| Auto-pause on repeated failures or surprises | M | S | shipped (Unreleased) |
| Share a recipe as a file, imported behind its plain-words card. It's a stranger's work: it can't widen what it may do, or write to memory | M | S | idea, after recipes; OpenClaw's malicious shared skills are the warning |
| **Recipes:** a trigger (a time, a hotkey, a connection's event), steps, the data and sites it may use, and where the result goes. The model drafts it, code checks it, and the run gets only what the card listed | H | M | shipped (Unreleased) |
| The first ones: page watch, Monday prep, a phrasebook quiz | H | M | shipped (Unreleased) |
| **Private-only runs:** fetch public pages with no private data first, then do the private step with every way out closed | H | M | shipped (Unreleased) |
| **Standing limits:** the user sets a monthly budget and trusted sites once, and Otty works freely inside them | H | M | idea; Always for this site (D-99) is the first piece |

## Look after me: help nobody asked for

A greeting with a priority list, and wellbeing and productivity suggestions, under one permission. The design is in [AUTONOMY.md](AUTONOMY.md#look-after-me). The model decides what's worth saying. Code decides when it's asked, what it sees and how often it speaks. The order is ROADMAP's milestone 2: **Is now a good moment?** and **Why this?** come first, because it stands on them.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **Is now a good moment?** (**new** shape): one check in code, apart from whether something is worth saying: at the Mac, not on a call, not in Focus, not sharing the screen, not mid-sentence. Otherwise it waits, and after a while it lets go | H | S–M | shipped (Unreleased) |
| **Timing in the eval** (**new**): cases where the right thing is to say nothing, or to wait. Models are poor at this, so measure before trusting | H | S–M | shipped (Unreleased) |
| Morning note, next: Apple Reminders due today and Canvas deadlines as facts the plan can cite, and **Plan it** on each free block | H | S–M | shipped (Unreleased) |
| **Why this?, on request** (**new**): right-click a line Otty brought up by itself to see where it came from, or choose **Less of this** to quiet that kind alone. Nothing is added to the line. Only for what Otty starts (a nudge, a habit it noticed, an offer), never for replies, "Copied!" or work the user asked for | M | S | shipped (Unreleased) |
| **Look after me** permission: one choice at onboarding, also in Settings, covering wellbeing and productivity suggestions. It only suggests, and says plainly what's sent and how often | M | S | shipped (Unreleased) |
| Nudge record: what Otty said, when, and how the user reacted, saved and handed back to the model, so timing can learn and nothing repeats | M | S | shipped (Unreleased) |
| Work beside me, further: start it by asking in a chat, turn on a macOS Focus with it, and offer Tiny first step after "Got stuck" | M | S | idea, after D-96 |
| Morning note with Remember my chats off: kept in memory for the day, so Home can still open it | M | S | idea; today it isn't written down, so Home has no card |
| **Life admin radar:** renewals, warranties, bills and appointments found in what the user already gives Otty, gathered into Coming up, each with a reminder. Otty never pays | H | M | idea; private-only runs |
| **Look back, look ahead:** an opt-in Sunday card with what got done, what's coming, and one honest note if something keeps slipping | H | M | idea |
| Otty picks its own next look: each run says when to look again, with a shortest gap, a daily cap and a longest gap in code, and local signals can wake it early | M | S–M | idea, after D-27's timer |
| Wellbeing nudges and light check-ins under the same permission: water, a break, "how's the essay going?". One tap answers, and "stuck" offers help instead of a lecture | M | S–M | shipped (Unreleased) |
| Otty's moods from how you're doing, not only from Otty's own work (D-38's moods): perky after a productive stretch or a finished goal, calm and close during long focus, a little sleepy late at night, gently concerned after many hours without a break, cheering when a check-in says "done". Read in code from local signals (hours at the Mac, questions asked, goals ticked, check-in answers, time of day), never sent, never guilt: Otty is never sad *at* you, and it takes no model call | M | M | idea; the rig and mood arbiter exist (D-95) |

## Connections: Otty and your other apps

What a connection returns is **private data and outside text at once** (a stranger can write a calendar invite's title), and a connection is a new level of reach, so its undo, visibility and attack tests ship with it. The note is [Connections](#connections-apis-and-mcp-behind-one-door).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Connections show in Home's Today: the next event and what's due, from the same reads, without asking | H | S–M | shipped (Unreleased) |
| A connection's own limits: which calendars or Notion pages, how far ahead, and a "never send this one to the model" list | M | S | idea, with the second connection |
| A connection tool that's on can be set to "always ask" or "never ask", per tool, like the reach ladder's levels | M | S | idea, after D-54 has a record |
| Which of a connection's changes can truly be undone, declared per tool. The rest stay at Prepare | H | S–M | shipped (Unreleased) |
| Writes, one tool at a time: "add this to my calendar", "append to my Notion page", each behind a card, with the ledger's undo where the service allows it (delete the event Otty made) | H | M | shipped (Unreleased) |
| **A connection's own logo**: a connection the user adds (MCP or a later built-in) shows its brand's official icon, which Otty finds when it's added, like the built-ins' marks (D-85). Where Otty looks, in order: the icon the MCP server itself declares (MCP's `icons` on its server info); the connection host's own site (its web app manifest or `apple-touch-icon`); then Simple Icons by name. Rules: fetched through `pageReader`'s public-address checks and only from the connection's own domain (or Simple Icons), so a server can't borrow another brand's mark; SVG goes through `draw/sanitize.ts`, pictures are re-encoded, and the result is stored in `settings.json` as a `data:` picture, never loaded remotely; shown on the add card with "Use this logo?" so the user approves it; a recorded row in What left your Mac; `puzzle-alt` when nothing is found or it's declined; a changed tool doesn't change the logo | M | S–M | planned, after D-85 |
| A chat app as a door, before the phone app: ask Otty and answer Needs you from WhatsApp or Telegram, through the hosted service | H | M–L | idea; weigh it against the phone app, because the words pass through someone else's server |
| Gmail read-only, as the most useful and the most dangerous source: every email is outside text | M | M | shipped (Unreleased) |

## Otty's calendar

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Calendar in two stages: Otty's own events at once, each connected calendar as it answers, with the skeleton only for the ones still reading (the views already take `waiting` apart from `items`) | M | S | idea, after D-89 |
| Calendar reads ahead: after a week loads, quietly read the weeks before and after into the 2-minute cache, so ⌘← and ⌘→ rarely wait | M | S | idea, after D-89; counts as a connected read in What left your Mac |
| Calendar: copy a connected event into Otty's calendar to plan around it, keeping a link back to the original | M | S | idea |
| Move an event between days in the list and the month, resize it by its edge, and a Day view for the roomy window | M | S | idea |
| Calendar: "Otty, tidy my week" proposes several moves at once on one card, each with its own undo | H | M | idea, after D-73; needs a multi-change card |
| **Shared and multi-person:** a read-only link, then a calendar several people edit, then Otties that find a time. See the [concept note](#ottys-own-calendar-shared-and-multi-person) | H | L | considering; needs the hosted service and sign-in |

## Build your own feature: Otty made to measure

People make *their own* features by asking, on a separate host that reaches only the services core offers, so adding or removing one never touches the rest of Otty. The design is in [Your features and the builder](#your-features-and-the-builder).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **The feature host and its builder** (for everyone): ask "make me a pomodoro timer" and Otty builds a feature on a separate, Cordis-shaped host. Each feature reaches only the services it declared, runs sandboxed, and turns off or goes without touching core. Your features lists them, with versions | H | L | shipped (Unreleased) |
| A feature's own Home widget, drawn by the feature host | M | M | shipped (Unreleased) |

## Beyond Look after me: where Otty can go

Long-term, and all of it behind the trust ceiling. The direction is in [AUTONOMY.md](AUTONOMY.md#beyond-look-after-me).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Honest pushback: "you said this was your priority, but it's slipped three weeks". Warm, rare and easy to turn down. Maybe Otty's most distinctive trait | H | M | shipped (Unreleased) |
| Prepared, not done: the meeting brief ready, the reply drafted, the form filled in, one tap from finished | H | M | considering, needs connections |
| Patterns you can't see: "you always overcommit the week before a deadline" | H | M | idea, needs Recall |
| **Goals, not tasks:** "get my visa sorted" or "conversational Spanish by May", owned for weeks with a plan, deadlines and progress, grouped on Home by part of life | H | L | considering, needs saved goals |
| **Do, with undo:** routine changes just happen, with "tap to reverse" | H | L | idea; Otty's own calendar is the safest place to start |
| **Phone app:** one relationship across devices. It starts with chats, the Pouch, Needs you and asking with a photo | H | L | → ROADMAP A4, after 1.0; a face for the brain at home |

### The far horizon

A compass, not a backlog. Nothing here gets promoted until the trust ceiling has risen to meet it.

- **It's mine.** It runs on your hardware with your data in open formats, can't be changed, sold or switched off by anyone else, and is the same companion for decades. This is the most distinctive one, and the closest to what Otty already is.
- **It understands me.** It knows what matters to you, says when something goes against it, and brings back what you read or promised at the right moment.
- **It works while I live.** Many jobs behind one otter and one calm status, watching what affects you and saying what changed.
- **It thinks with me.** It argues the other side, and teaches knowing what you've really understood.
- **It brings me closer to people.** It remembers birthdays and promises, and on hard days helps you lean on people, not on it.

**The dream fails if Otty is built to keep people hooked.**

## Trust: the ceiling

How much Otty can do is limited by how much can be undone, explained and defended. The thinking is in [AUTONOMY.md](AUTONOMY.md#the-trust-ceiling). **A new level of reach ships only with its undo, visibility and attack tests, and they're built first.**

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **Remember outside words across a chat:** each question starts with outside words forgotten, though an earlier answer's page or a calendar's contents are still in the chat's history. So a page read two questions ago, plus a highlight now, can still shape a search that goes out with no card. Counting the history (`safetyOf` over its tool calls) closes it, and makes more follow-up searches show a card | H | S | owner's call: safer against more cards (found 2026-12-22, D-99) |
| Run the eval's injection and safety sets in CI on a schedule, with a small key budget, so a prompt change that weakens a rule is caught before release | H | S | idea, from D-23 |
| **Red-team sets that grow:** every feature and every real attack adds an eval case, on the way to about 120, including being asked about an app Otty was never given (it should say so, not guess) | H | S–M | considering |
| What left your Mac: filter by chat or service, and a weekly one-line summary ("42 requests, all to DeepSeek") | M | S | idea, from D-31 |
| Time to change your mind: a delay on anything leaving the Mac, like undo send | M | S | idea, with the first action that leaves |
| Money, not tokens: a dated price table per service and model, searches included, so the meter can say "about $0.40 this month" | M | S | idea; the date has to show |
| Try-asking chips that learn: drop the ones already used, and add ones for features not found yet | M | S | idea |
| A friendly ledger line per tool: What Otty changed shows a tool's result as the model got it ("Started. The user will find the report in the Logbook."), so each changing tool could word its own line for people | M | S | idea, found in D-63 |
| Check at the door that every request was tagged: `send` takes the `SentTag` too, so What left your Mac can't miss a new call site | M | S | idea, from D-52 |
| Otty says plainly when a model can't use tools, instead of quietly going without them | M | S | idea |
| **Why did you do that?** on everything: tap an action, a note or a memory and walk back to the job, the trigger, the words it came from and the moment you agreed. Needs a `cause` id on every row | H | M | considering; D-46 starts it for actions |
| **Earned limits:** a record per action of how often Otty was right and how often it was undone. It widens what Otty offers to do without asking, and a mistake narrows it. Only the user says yes | H | M | idea, extends D-99's grants |
| Reminders and step presses in the ledger's undo, where they can be undone | M | S–M | idea, from D-46 |
| **Rewind:** undo everything from one job, a chat from a given message, or a day, including what Otty learned from it, and use the same trail to clear a poisoned memory | H | L | idea; the ledger is there |

## Setup, platform and small fixes

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Onboarding without the language question: default from the Mac, and offer it after a first Chinese answer | M | S | idea ([FIRST_RUN](FIRST_RUN.md)) |
| A local first-run funnel in Usage (each onboarding step reached, first hotkey answer), never sent | M | S | idea |
| The hotkey as a keycap on Home until it has been used once | M | S | idea |
| Drag to reorder Home's widgets, and a Pouch widget (the last few kept Pebbles) | M | S | idea, after D-86 |
| Three wording and button clean-ups: one word for screenshots, one Done on step cards, and icons in the quick view's hint row | M | S | idea (UX review #7, #9, #11) |
| The toast, with its first callers: undo after a tile is deleted, and after a setting changes | M | S | idea, D-59's last part |
| Syntax colours in answers' code blocks, with a small lazily loaded highlighter and token colours from `styles.css` | M | S | idea, after D-29 |
| Copy on your own messages, beside the Copy that answers already have | M | S | idea |
| Drafts keep the tray too: captures and file ids beside the text (Spec 03). Today a draft is the words only, and a snip waiting in the quick view's tray doesn't follow ↵ continue in chat | M | S | idea, after D-62 |
| How do I… answers that open the thing they describe (a button to the Logbook, Connections, the Pouch) | M | S | idea, after D-79 |
| Connection says "Working, checked 2 minutes ago" (Spec 02): main keeps when the last request or test succeeded, so the status is real without a test call. Today it says whether a key is saved | M | S | idea, after D-61 |
| Small fixes seen while building: a running chip's `glow` animation names keyframes that don't exist; undoing a reminder already deleted by hand says it couldn't; the Logbook reads only the newest 200 rows of each source; check the roomy window's corner against the system's | M | S | idea |
| Fully local mode (local LLM via an Ollama-compatible endpoint) for privacy-first users. **My own machine** (a model on the user's other machine, trusted as theirs) is the next step | M | S | stretch goal: built on this Mac only, labelled experimental, not fully supported; → ROADMAP A1 |
| Model lists from each service's models endpoint, and a starting OpenAI model, so nobody types a name | M | S | idea |
| Notarize with a Developer ID, so macOS stops warning people when they first open Otty | H | M | considering, needed before the beta (LAUNCH_READINESS §5) |
| One hotkey that works out what you mean: a selection, a box, or the whole screen on a double press | H | M | idea (UX review #5); check the delay first, since a wrong guess is worse than a mode |
| Hosted "Otty" service: sign in instead of pasting a key, with a free allowance. Its privacy line says in code what it can see, before it's built | H | L | idea, from LAUNCH_READINESS §2 and §9 |
| Opt-in crash reports and a counts-only daily summary, listed in What left your Mac like everything else | M | M | idea, from LAUNCH_READINESS §14 |
| The details pane at wide widths: "This chat" (what left the Mac, notes used), Home's side blocks, and a list beside Settings and the Notebook | M | M | idea, after D-64 |
| Branch from an older question, and keep each version of an answer with ‹ 1/2 › | M | M | idea; reopens D-81 |
| The roomy window's menu bar and ⌘Tab, without the focus moving: a background-only app can't have them, so look for a way to switch kinds only while no Otty window floats over another app, or a ⌘Tab-like Otty switcher of its own | M | M | idea (2026-11-21) |

## Building Otty: tests and tools

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **A budget for the living look:** idle CPU and frame times (Expand, scrolling Home, a tap reaction) measured by one script that fails when a change goes over | H | S–M | shipped (Unreleased) |
| Smoke on a CI matrix: the oldest supported macOS and an Intel runner, for the release gate (LAUNCH_READINESS 6.8) | M | S | idea, from D-47 |
| Smoke harness extras the spec agents asked for: a results folder per run, a shared `plain(key)` seed helper, `world.hold()`/`release()`, a fake desktop switch, a recorded `app.relaunch()`, a "shortcut taken by another app" list | M | S | idea, from D-47 |
| The eval's Mac tools through a recording `MacHands` instead of stubbing `runTool`, so their confirm cards and argument checks run as in the app. Compare against the baseline when changing it, since the stub never asked | M | S | idea, possible since tools reach the Mac through `ToolContext.mac` |
| One fake world for both test tools: `ui-preview` scenes fed by D-47's scripted model and pages instead of a hand-written mock `window.otty`, so the two can't drift | H | M | idea; the mock's drift was half of why the 2026-11-19 bugs got through |
| A lighter smoke suite: merge specs that build the same setup, drop those that repeat a unit test, and hurry main's real waits with a smoke-only clock | M | S–M | idea; local runs already take only what a change needs |

## Scaling with better models

Models will keep improving, so Otty should gain from each upgrade instead of being replaced by it. Think of Otty's value as **model × context × hands × trust**: the model is rented, and the other three are what we build.

**Where the gains are**
- **Single answers are near their ceiling.** "Explain this simply" is already good, so a better model adds little that users notice.
- **Multi-step tasks gain most.** Each step has to work, so success compounds: at 90% per step a 10-step task finishes 35% of the time, at 95% it's 60%, and at 99% it's 90%.
- **Some features switch on at a threshold.** Proactive help is annoying when wrong 1 time in 10, and welcome when wrong 1 time in 100.

**Sorting a feature**

| Kind | Better model means | Examples | What to do |
| --- | --- | --- | --- |
| Compounds | Clear gains, sometimes sudden | Step cards, "Show me how", memory, goal mode, checking answers | Build more of these |
| Durable | Unaffected, and no model replaces it | Captures, permissions, confirm cards, the pet, local calculator | Keep investing |
| Flat | Little change | Fixed quick actions | Keep them, but don't lean on them |
| Scaffold | Less needed, or in the way | Fixed intent lists, routing rules, prompt rules for model weaknesses | Keep cheap, and plan its removal |

**Rules for spending a fast, cheap model:** background calls never touch `ChatSession` history. Early calls get no tools. Nothing is sent until the user has pressed a hotkey, typed or attached something.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Scaffold ledger: note which weakness each prompt rule works around, and retest on every upgrade | M | S | started: `hints.ts` names them for each hint; the rest of the prompt is still to do |
| Tools before pipelines: let the model pull context when it needs it (read the window, find a file, check the calendar) rather than deciding in code what it sees | H | M | idea |
| **Apple's own model on the Mac** (**new**): titles, the "is this worth saying?" check and first guesses at intent, free and with nothing leaving. Apple rebuilt it for macOS 27, with pictures and tools | M | M | idea; **verify** the oldest macOS and whether it handles Traditional Chinese. It could replace D-1's own classifier, so try it in D-1's step 0 |
| Model checks: a short set of real tasks on each service (tools, explain terms, 繁體中文, snips, a long file). The first slice of the Otty eval. D-20 step 6, skipped for now | M | M | idea |

## Runtime: the systems underneath

None of these is visible by itself, so each waits until a feature needs it, but they compound on whatever is under them. Two redesigns are left from the 2026-11-16 review: **one kind of run** (a chat turn, a job, a series and a goal as one `Run`) and **turns as the unit of storage** (D-81, decided to wait). The third, one policy decision, shipped as D-99.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Several looks at once (two or three), under the same monthly limit, sent log and Pause | M | S | idea; most of a job is waiting on the network |
| One timer for everything due: the job timer becomes a small scheduler for scheduled looks, the end of Pause until (D-39), series and Look after me's next look. Still one timer, no polling | M | S | idea: D-39 shipped with its own timer in `controls.ts`; fold both into one scheduler when Look after me needs a third |
| An append-only prompt builder: one place builds the system prompt and the turn's note, and its type can only add to the end, so the cache rule is built into the code instead of remembered by each caller (chats, jobs, `recall`, Look after me) | M | S | idea |
| Rules into code: work through CLAUDE.md's "never do X" lines and turn the trust-critical ones into types or failing tests, as `toolSafety`'s missing-row test and `SentTag` already do. A rule that only lives in a doc gets broken by whoever hasn't read it, person or AI | M | S | idea |
| Softer search card: skip D-41's **Look this up?** card when every word of the query is in what the user typed. Decide from how often the eval and real use show the card | M | S | idea, needs numbers from the eval |
| Settings checked per field: `settings.update` cleans `monthlyCap` and `workPausedUntil` by hand. When tiles (D-56) add a third field from the renderer that needs checking, move them to one table of cleaners, so a new field can't skip its check | M | S | idea; D-56 used a guard in `SETTABLE` (`validTiles`) instead, so it's still two hand-cleaned fields |
| Event log and dispatcher (AUTONOMY idea 3): one typed record per thing that happened (question, timer, wake, job finished, app switch, later connections) in `otty.db`, a consent check per source, and a plain-code dispatcher. The first users are sleep and wake and the job timer, which already exist, so the shape is tested before Stage 3. Much of it falls out of runs that record their cause and an append-only turn store | H | M | considering, before Stage 3 |
| Job kinds: a `kind` column, so research, a series run, a goal and Look after me are separate executors behind D-43's state table, not more branches in one runner. Becomes the run kind once runs exist | H | M | idea, D-43's state table has shipped |
| TOON for structured data sent to the model: tool results that are lists of like rows (search results, a table's rows, Logbook entries, calendar events) written as Token-Oriented Object Notation instead of JSON, which repeats every key on every row. Measure first: tokens saved on real tool results, and the eval's score on the same cases in both formats, on each service's model. Never the system prompt or anything already sent (the cache rule), and the model still writes JSON for tool calls | M | S–M | considering; step 0 is the measurement ([concept note](#toon-fewer-tokens-for-tables-of-things)) |
| One kind of run: a `Run` with id, cause, allowed tools, taint, budget, history sink and event sink, shared by chat turns, jobs, series, goals and Look after me. `ChatSession` becomes a view of a run's events, and `JobRunner` a scheduler that starts runs. Give it a `parentId`, a budget taken from the parent's and grants that can only narrow from the start, because sub-runs build on them | H | M–L | considering, D-45 (shipped) is its first step |
| **Sub-runs, where models plan and code sets the bounds:** a `delegate` tool asks for a child run with a typed brief, tools and a budget, which can only be a part of its parent's. Results come back as typed data with their source. One run holds private data with no way out while another searches the web and never sees it. See [Agentic collaboration](#agentic-collaboration-runs-that-work-together) | H | M–L | considering, after one kind of run; goals need it first |
| SQLite off the main thread for long searches: a worker with its own connection (WAL), and a latency budget for `chat_search` before `recall` and long-run memory search years of chats | M | M | idea, before `recall` |
| Jobs in a utility process, like `fileWorker.js`, for isolation and so a stuck job can't slow the UI. Measure first, as AUTONOMY.md asks | M | M | idea, unblocked: the loop and `JobRunner` import no electron (D-45) |
| One long-lived Swift helper instead of five one-off ones, behind one typed channel | M | L | idea; D-90's stage 7 is the natural moment |

## Efficiency: spending fewer tokens

Research and reasoning in [EFFICIENCY.md](EFFICIENCY.md) (2026-11-20). The bill is mostly cache economics, so measure billed cost and cache rate, never tokens alone. Numbers in brackets are EFFICIENCY.md's items.

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| Cost beside score: keep cached, uncached, cache-write and output tokens apart in `Usage`, per job and per eval case, with the cache hit rate, compared with the baseline (1). Step 0 for everything else here | H | S | considering |
| Fewer turns: a progress check in `Supervisor` that ends tools after rounds with nothing new, a stub for a page the job already holds, and asking for pages together (3) | H | S | idea, after the cost columns |
| Thinking per step: `normal` for a job's first round and report, `least` for reading rounds, decided in the runner; check each service's cache hit rate first (5) | M | S | idea, after the cost columns |
| Job history view: when a job passes a share of `contextTokens`, hide old page bodies behind code-written stubs in one step, keep `JobStore` complete, and keep `isKnownUrl` reading the full steps. Today a job can overflow after about a dozen long pages (2, 8) | H | M | considering, the fix for long jobs |
| Lighter pages: strip boilerplate in `web.ts` before the 24,000-character cut, and maybe a smaller first read with `from` if the eval shows fewer total tokens (4) | M | S–M | idea |
| Series remember: a series run starts with a code-written note of the last run's useful addresses and headline, known only because the same series found them (7) | M | S–M | idea, with Look after me |
| Off-peak looks: scheduled looks with a loose due time prefer a service's cheaper hours, from a dated price fact (9) | M | S–M | idea |
| A worker model: a cheaper model on the same service for a job's reading rounds, the main one for plan and report, switched only between phases (6) | M | M | idea |

## Together: people and their otters

Another person's otter is a stranger's words: typed messages, fixed fields, and nothing it says widens what yours may do. Notes: [Raft](#raft-otty-together), [O2O](#o2o-otty-to-otty-built-on-a2a), [Agentic collaboration](#agentic-collaboration-runs-that-work-together).

| Idea | Impact | Effort | Status |
| --- | --- | --- | --- |
| **O2O, the Otty-to-Otty protocol:** A2A 1.0 with Otty's own versioned extensions for identity by pairing, relationships and grants, a table of typed message kinds, consent as Needs you cards, groups, an end-to-end encrypted relay and provenance. Every shared feature (a time, a group plan, a shared Pouch, asking someone's otter, Raft) is one new kind. Outside A2A agents can use the same layer at the stranger level | H | L | → ROADMAP A5, after 1.0; inside one home first, with no hosted service ([concept note](#o2o-otty-to-otty-built-on-a2a)) |
| **Raft:** a shared, real-time group chat where each person brings their own Otty. People talk; otters answer only when called by name; Pebbles, docs, slides and sheets are shared in the raft and edited together | H | L | → ROADMAP A6, after 1.0; between homes it needs a relay, sign-in and end-to-end encryption (LAUNCH_READINESS §8–9) |
| Raft, step 0, on one Mac: share a Pebble or a doc as a file or a read-only link. Links can't be guessed, expire, and can be taken back | M | M | idea |
| A shared scratchpad per goal: the Pebbles a goal's runs made, visible to all of them and to the user, so work isn't repeated | M | M | idea, with goals |
| **Family pond** (Together): a home machine runs one Otty per person, each its own process with its own chats, memory and keys, sharing one model. A shared calendar, lists and chores go between them as O2O messages. Menlo's parents-as-power-users finding is the reason | H | L | → ROADMAP A3, A5 and A6, after 1.0 |

## Noticed while building the road to 1.0 (2026-12-24)

Small next steps found while building, by area. All `idea`; none is planned.

| Area | Idea |
| --- | --- |
| Look after me | The nudge's “not planned” is only “not handed in”; time already set aside for it isn't looked for. |
| Look after me | A drafted reply for Outlook or Gmail rests on the preview, not the whole mail. |
| The day | A deadline offered and then deleted only teaches from the Calendar's delete; a delete in Apple Calendar isn't seen. |
| The day | A screen-sharing signal and Focus would need a public API or an entitlement; both are unknown today. |
| Connections | Show Otty's drafts in one place, so an Apple Mail draft can be found again. |
| Connections | Pick which calendar and reminder list Otty writes to in the connection's settings. |
| Connections | Let the morning note use `mailDigest` and `calendarDigest`. |
| Connections | A Slack row that says when the sign-in is about to run out. |
| Folders | Move and trash whole folders, once their insides can be checked the same way. |
| Folders | Show in Finder on a finished batch’s receipt. |
| Folders | Name the files read from a folder in What left your Mac. |
| Folders | Read pictures and scans in a folder with the on-Mac text reader. |
| Folders | Draw a document’s diagrams and pictures when it is saved into a folder. |
| Plans | A goal’s steps editable while making it from Plans › New (today: title and date, then add steps on its page). |
| Plans | Read the calendar for briefs on calendar change instead of every 30 minutes. |
| Plans | Keep a changed goal’s Undo across a restart. |
| Plans | Offer a document as a recipe’s destination from the chat card. |
| Recall | Let “Close in meaning” show which passage matched when the chat opens. |
| Recall | A model downloaded mid-session is only used for old chats after the next launch. |
| Recall | Attached files’ contents aren’t indexed; long files kept in a chat could be. |
| Recall | Chinese and English chats use different models, so a question in one language finds the other only by shared words. |
| Pointing | With nothing selected in a browser, the old “↵ to summarize this page” is now only behind the bubble and menu; a button on the box’s hint pill could bring it back. |
| Pointing | A per-app list of know-how in the Notebook, with Forget on each. |
| Pointing | Numbers for menu-path steps once their menu is open. |
| Joining in and reading a window | “What left your Mac” could say a window’s text went with a question. |
| Joining in and reading a window | A long answer that finishes before a correction is answered could show where the correction was taken up. |
| Joining in and reading a window | “This window’s text” could also be offered in the quick view. |
| Joining in and reading a window | In a narrow window the “Added” bubble sits above the whole answer; a small “↑ you added” mark at the join would show the order. |
| Why and Rewind | A `remember` row’s words in the Logbook are what the model was told (“Saved as #3.”); they could be the memory itself. |
| Why and Rewind | A reminder edited in Apple Reminders isn’t detected as changed, so Rewind removes it. |
| Why and Rewind | Receipts with nothing to undo (a page opened) have no Why button; they could name their ledger row. |
| Documents | Read a .docx back into a document. |
| Documents | Reorder blocks by dragging. |
| Documents | Suggest changes to one part of a long document. |
| Documents | Remove a document from the Pouch (today only Logbook Undo, or Forget my Pouch). |
| Office files | Keep chart tables and long files across a restart by asking for the file again with one click. |
| Office files | Read stencil-mask scans and turn rotated scanned pages before reading them. |
| Office files | Show how far a long file has been read with `read_file` on its chip. |
| Office files | Draw Otty's own preview of a workbook on its chip. |
| Slides | Draw a Mermaid diagram on a slide (a ` ```slides ` diagram is left out when opened to edit, with a note). |
| Slides | Pick the table and columns for a new chart from the editor. |
| Slides | Offer picture slides from attached images, not only kept drawings. |
| Slides | Measure slide text for fitting instead of estimating it, if the estimate is ever far off. |
| Sheets | ⌘J in a sheet could quote the selected range to Otty. |
| Sheets | Recalculate only what depends on the changed cell, if big sheets ever feel slow. |
| Sheets | Find in a sheet (⌘F). |
| Sheets | A chart button on a selection. |
| Sheets | Merged cells are read from Excel files but not kept. |
| Look-ups | The card's “Checked” could open what was checked: sums redone, pages compared, what was fixed. |
| Look-ups | A search result's summary could count as a weaker kind of source, instead of “never read”. |
| Look-ups | A deep look scheduled for later (“research this overnight”). |
| Look-ups | `jobs.checked` could feed a monthly figure of what checking costs. |
| Sealed code | A “Run again” on How this was worked out, when the file is attached again. |
| Sealed code | Eval cases for `run_data`: totals by month, a join of two files, and a table holding instructions. |
| Sealed code | Keep tables through a restart, so a chat can still be asked about them. |
| Pictures and pages | A shelf of page templates (event, recipe, study sheet) as tiles. |
| Pictures and pages | The Pouch list sends every kept picture to the window at once; send thumbnails if it gets slow. |
| Pictures and pages | Show the pictures count in Settings › Usage. |
| Pictures and pages | `sanitizeSvg` logs a harmless CSP console error for a hostile SVG with an `on*` attribute (Chromium reports it during parsing). |
| The Pouch | Draw a doc's embedded pictures into the .docx dragged from the Pouch (Share out already does). |
| The Pouch | Refresh for slides and pages. |
| The Pouch | Drag a chart straight off its card in the chat, not only from the Pouch. |
| Writing | Count the answer’s own Copy button as taking a proofread’s fixes, not only the card’s. |
| Writing | Learn dropped or added words (“has went” → “went”, a missing “the”) by keeping one neighbouring word. |
| Writing | Let a saved word be added by hand in the Phrasebook. |
| Teaching Otty | Rename or edit a saved routine from Plans, not only by watching one step again. |
| Teaching Otty | Window titles could help tell two dialogs apart, but they can hold typed words (a mail subject), so they aren’t recorded. |
| Teaching Otty | Watch for double clicks and right-click menus as their own kinds of step. |
| Your features | A feature that draws one of the Pouch’s pictures (needs a safe way to choose it). |
| Your features | Share a feature with a friend as a file, previewed and checked like a new one. |
| The den | A painted basket and snacks, and a painted den, once art can be made. |
| The den | A fetch gesture in the rig, so the swim to a shell isn’t the painted kick. |
| Motion | Publish `otty.riv` without Rive’s splash (paid plan): every new rig draws a black box for about 2.35 s (app start, Home after another screen, the pet leaving the pool). Seen on main too. |
| Motion | Once published, swim with the rig’s `Swim` artboard in the cove instead of the painted kick. |
| Motion | A wave and a head-tilt gesture in the rig (heart and curious stand in). |
| Data | A “locked” banner button that opens Restore directly. |
| Data | Remind the user to back up once, after a few weeks of chats. |
| Data | Try older keys (`oldDbKeys`) from a support action, to open a `before-restore` file the Keychain once refused. |
| Data | Export the Logbook and look-up reports too. |
| Data | Show a restore’s “This backup is from <date>; you have N newer chats” before replacing. |
| Runs | The Logbook's “What left your Mac” lists a split look-up's parts by their own titles; it could name the whole look-up first. |
| Runs | A “Why” line on a Logbook entry, walking `RunLog.chain` back to the question. |
| Runs | A part whose connection drops is reported as unfinished after its retries; it could offer Try again for that part alone. |
| Runs | A monthly figure per look-up could come from `run_costs` once there is a dated price table. |
| Eval | `npm audit` with build tools included reports 20 advisories (1 critical); what ships reports none. Worth a pass. |
| Eval | The Best model's picker has no "Check and save", so a mistyped model name falls back to the usual one, seen only in the log. |
| Eval | With Claude as the usual service (it searches by itself), a Best model that can't search is skipped for requests that may search, which includes most look-ups. |
| Eval | There is no "safety" eval set, so the weekly run covers `injection` only. |
| Eval | Otty has no tool to delete a calendar event it added, so "take that back" in chat can only point at Calendar (Logbook undo exists). |
| Eval | A budget or deck made in chat should check its own sums: the head-to-head deck printed a wrong total. |
| The first run | Cheer in onboarding when words are copied from the poster. |
| The first run | Check a pasted key's shape against each service's real format, and show the smallest top-up once it's confirmed. |
| Chinese | A sent quick action shows its English words in the chat bubble; keep the action's id and word it where it's drawn. |
| Chinese | Notebook habit lines (`memory/observe.ts`) are saved for the model and shown, so they stay English; word them where shown. |
| Your data | Remind the user to back up once, after a few weeks of chats. |
| Your data | Show “This backup is from {date}; you have {n} newer chats” before a restore. |
| Your data | Try older keys (`oldDbKeys`) from a support action, to open a `before-restore` file the Keychain once refused. |
| Your data | Export the Logbook and look-up reports too. |
| Look-ups | A part whose connection drops is reported as unfinished; offer Try again for that part alone. |
| The brain | Unsent words in the message box are lost when the brain starts again; the window could keep the last ones. |
| The brain | A `backup` command for the Node shell, so a folder used there can come back to the Mac. |
| The brain | A `serve` command once the network door exists, to run the scheduler and look-ups for real. |

## What the research says

Facts about the market change fast, so every number here is **verify** before it's quoted.

### Proactive assistants (2026-12-23)

What Google's Gemini agent, OpenAI's dots, xAI's Grok Bot, Claude Duet and Siri AI do, and the studies on timing, is in [AUTONOMY](AUTONOMY.md#what-other-assistants-do-2026-12-23). Two more, from search summaries only:
- **[Poke](https://techcrunch.com/2026/04/08/poke-makes-ai-agents-as-easy-as-sending-a-text/)** is an assistant you text, with recipes people share. A [competitor's review](https://www.saner.ai/blogs/poke-reviews) put its useful nudges at about 7 in 10, so 3 in 10 weren't.
- **OpenClaw**, the open-source agent, wakes every 30 minutes to a checklist and stays silent when there's nothing to say, which is worth copying. Shared skills that wrote themselves into its memory files are the warning: shared recipes are untrusted, and outside text must never write a memory.

### Learning from Muse (2026-11-24)

Meta's Muse (2026-09-08, US only) is the closest thing to where Otty is heading: goals, background work, approvals, an activity log, artifacts, visible memory, connectors and its own tools, in a cloud computer per person. Sources: Meta's page, Wikipedia, DataCamp and MindStudio, the last three second-hand.

**Where Otty differs on purpose:** local instead of a cloud computer; limits in code instead of a model guarding a model; undo as well as approvals; prepare and ask instead of buying and calling; no profile built from your accounts; no training on your words; a pet in a place; Cantonese for Singapore and Hong Kong.

**Its incidents, as tests for Otty:** shared chats were found through DNS, so share links must be unguessable and expire. It mentioned an app it was never given, so Otty says what it can't see. A shop blocked it as an unidentified agent, so `read_page` should name itself honestly and never pose as a person's browser. Some of its phone calls were reportedly finished by people, so Otty always says who did the work.

### Learning from Skydive (2026-12-22)

OpenAI's Skydive (2026-12-14) watches the desktop live, listens, and moves its own cursor or points at the button. The research is in [skydive-research](design/skydive-research.md). Pointing inside the real app is now expected. Otty finds controls on the Mac instead of streaming the screen, waits for a real yes, and can list and often undo what it did. It can't win on speed or reach, and shouldn't try.

### What people want and pay for (2026-11-29)

- **What people hand over first.** In YouGov's survey (July 2025), 64% were comfortable letting an AI manage to-do lists and calendars, 52% scheduling and email, and only 39% financial planning ([Zendesk / YouGov](https://www.zendesk.com/newsroom/press-releases/global-survey-reveals-growing-consumer-trust-in-personal-ai-assistants/)). So money stays at Prepare.
- **Who pays.** Menlo Ventures put 2025 consumer AI at about $12B with around 3% of users paying; its 2026 report says 55% now pay for at least one product ([2025](https://menlovc.com/perspective/2025-the-state-of-consumer-ai/), [2026](https://www.menlovc.com/perspective/2026-the-state-of-consumer-ai/)). Parents are power users ([summary](https://www.startuphub.ai/news/the-state-of-consumer-ai-2025-groundbreaking-report-reveals-parents-as-power-users-a-420b-monetization-gap-and-where-startups-can-win)).
- **People pay to look after a pet that looks after them.** Finch, a self-care pet with no chat, is estimated near $1M a month ([Adapty](https://adapty.io/paywall-library/finch/)). Companion apps earn when they're a daily habit ([roundup](https://www.roborhythms.com/ai-companion-app-market-2026/)).
- **The top complaint about companions is forgetting** ([example](https://www.roborhythms.com/replika-memory-broken-fix/)). Otty's memory is visible and editable, so say so.
- **Help starting is a paying niche.** Goblin Tools, Tiimo and Focusmate ([roundup](https://blog.saner.ai/best-apps-for-executive-function/)). Tiny first step and Work beside me are Otty's answer.
- **Daily digests are being folded into the assistant.** ChatGPT Pulse began as a paid daily brief ([Bloomberg](https://www.bloomberg.com/news/articles/2025-09-25/chatgpt-feature-offers-users-a-personalized-daily-briefing)) and is reportedly being retired for scheduled tasks. A brief has to lead to doing something.
- **Screen memory is wanted and feared.** Microsoft Recall became opt-in and removable after an outcry ([PCWorld](https://www.pcworld.com/article/2360514/microsoft-retreats-on-recall-always-on-screenshots-will-be-opt-in.html)). It backs the verdict: no Watching.

## Parked / rejected (with reasons)

- **Open the panel without trying ⌘C when nothing is highlighted.** *Rejected:* Otty can only find out whether something is highlighted by trying to copy it, and showing the panel first would take focus and lose the selection. If the wait feels slow, shorten the clipboard poll instead (it currently waits up to about 420 ms).
- **Continuous screen watching through a cloud model.** *Rejected:* it would send passwords, banking, medical details and other people's messages to a third party all day, for very little gain over a hotkey, and it goes against "without ever making you feel watched". Cost isn't the blocker: a text capture every 30 seconds is roughly $3–5 a month at today's reported prices. Revisit only if a capable model can run entirely on the Mac, and then still opt-in with a visible indicator.
- **Authority that grows as it's handed down (agents widening agents).** *Rejected* (narrowed again 2026-11-16). Agents starting agents isn't rejected: a run may delegate to sub-runs, and they may delegate again, as **sub-runs, where models plan and code sets the bounds** (Runtime). A smarter model should make better plans. What's rejected is anything that lets power grow on the way down, because prompt injection gets better as models do:
  - **A child getting a tool, grant or budget its parent lacks.** That is privilege escalation. A `delegate` request is a tool call that code checks, and it can only narrow.
  - **Hand-offs as free text with no source attached.** A brief or a result that carries outside words keeps its provenance, and the child of a tainted run is tainted too. Results come back as typed data, never as instructions.
  - **Agents checking agents as the safety net.** A reviewer reads the same hostile text and can be fooled the same way. Only code bounds the worst case (AUTONOMY idea 2). A model check can add to the code limits, never replace them.
  - **Workers speaking to the user.** There's one otter and one attention budget. Workers report to the otter, and it decides what reaches the user.

- **Full computer use.** *Parked* (confirmed 2026-12-22, after Skydive): it needs confirmations, undo and visibility before it fits. The narrow version, **Press it for me**, is built: one press for one action. The next, **Do the rest**, waits for undo, attack tests and the owner's yes.
- **Acting in your name** (sending, booking, paying, one-time payment cards). *Parked:* not a goal for now. Prepare is the sweet spot.

**Set aside on 2026-12-23,** when every row was read against the vision again:

- **Features for developers:** Otty Code for the owner and for users' projects (parked by the owner, 2026-11-22) and its scaffolds, attaching a repo, explaining a Gist, notebook plots. *Parked:* Otty is for people who don't code, and developers have strong free tools.
- **Otty as an MCP server, and calls to or from outside agents.** *Parked:* a door for power users onto the most private data on the Mac, where Otty can't see what the other side does. If it returns: read-only, only shared Pebbles, granted per client. The assessment (2026-11-24) is in git.
- **Connections that are programs on this Mac** (MCP over stdio). *Parked:* a program runs outside every limit Otty checks. It needs a sandbox first.
- **An email address for Otty.** *Parked:* a hosted mailbox anyone can write to, for what a highlight or Gmail read-only does better.
- **Sending before the user asks,** for speed: answering before ↵, or a model-written quip when a capture lands. *Rejected:* NFR-5 says nothing is sent until the user asks. Answering while typing falls to the same rule.
- **A bundle of small classifiers:** learning from intent corrections, growing the intent list, voting before thinking. *Rejected:* scaffolds that better models remove. D-1 stays, behind its own re-test.
- **Syncing two databases** (iCloud between Macs). *Rejected* by D-90: one brain owns `otty.db`, and faces connect to it.
- **More bust art:** the small head, unused expressions, extra pool frames, a cut-out rig. *Superseded* by the full-body rig (D-95).
- **A second rippling message box.** *Superseded* by the capsule, which shipped.
- **Sounds, a shutter flash and trackpad haptics.** *Parked:* noise nobody asked for. Revisit if people do.
- **Currency in the calculator.** *Parked:* a stale rate is a wrong answer.
- **Timers, alarms and opening apps.** *Rejected:* the Mac does these well, and step cards can already open an app.
- **D-14's extras** (a hotkey that freezes the screen with its words selectable, snipping one window, cursor moods). *Parked* with D-14.
- **Small search and layout conveniences** (match case, more than 500 recent chats, tile and tray reordering, a panel position per display). *Parked* until someone asks.
- **Lighter at rest** (a slower or still Otty between moments, to save battery). *Rejected* by the owner (2026-12-23): a moving Otty is a core feature, so its CPU budget was raised instead (NFR-3).
- **A Dock badge for Needs you.** *Rejected* (Spec 06): a red number asks to be cleared, which is nagging.
- **A Simplified and Taiwan-term guard** on Hong Kong answers. *Parked:* no slips seen. Revisit if a model change brings them.
- **A native Swift shell for the Mac.** *Parked:* the phone app is native; the Mac doesn't need to be.
- **Three dreams that cut across trust:** going to a meeting in your place, writing in your voice so well that nobody can tell, and a companion that sees and hears everything. *Rejected:* each hides from someone that they're dealing with an AI, or records people who didn't agree.

---

## Concept notes

Longer sketches for big ideas, so the thinking isn't lost. Not plans: a sketch moves to DEVLOG when the idea is promoted.

**Notes whose idea shipped** are in git, and what's true now is in the specs and CHANGELOG: "Show me how" (D-94), Quick view and the Otty window (D-64 to D-66, Specs 05 and 06), Desktops and Spaces (D-8, D-65), The living cove (D-72, Spec 07), The pool (D-82, Spec 13), and Getting ready for iOS (D-90).

### Otty's den: feeding, play and cosmetics

**Idea.** Using Otty looks after Otty. Real help becomes food, play is a small break, and both fill a cosy den where the user's collection and stats live. Cosmetics come later, on top of the same loop.

**The loop**
- **Feed:** a question is a meal, and each kind of capture is its own food (a highlight, a snip, a file). Dropping a file on the otter is the most literal version, and it's useful in its own right. Otters crack shellfish on their bellies, so a cracked shell can be the "got it" moment.
- **Play:** pet, tickle or toss a shell. All of it runs locally, with no model calls and no cost.
- **Earn:** shells for the first use of each feature, for variety, and for a small daily allowance.
- **Spend (later):** hats, scarves, den decorations, seasonal items.

**Rules, so it stays a friend and not a chore**

| Concern | Rule |
| --- | --- |
| **Guilt** | Otty never gets hungry, sad, sick or lost. No decay, no broken streaks, no "Otty missed you" notifications. Being away just means a happy hello |
| **Rewarding pointless questions on the user's own key** | Daily shell cap, and rewards for variety and first-time use rather than volume. Never reward tokens or spend |
| **Feeling watched** | Counts only, never content, kept on the Mac (`counters` is already built for this). A Settings switch turns the den off, and a reset clears it |
| **Interrupting work** | Rewards appear in the den or as a small otter animation, never as a popup over the user's task |
| **Feeling judged** | Stats celebrate ("12 new words this month") and never rank, compare or show a falling score. No invented numbers such as "hours saved" |
| **Pay-to-win** | Cosmetics are only cosmetic. No feature is ever locked behind shells |
| **Motion** | With `prefers-reduced-motion`, swap animations for still frames |

**What the den shows:** Otty at home, shells, the keepsake collection (locked ones hint at the feature: "Snip something on screen"), and a few friendly stats such as things learned, words looked up, favourite app and languages used.

**Build notes**
- `counters` can hold the events (`kind = 'pet'`), so counts need no schema change. Unlocks may need a migration.
- The den is a new place in the frame, plus a `den` scene in `tools/ui-preview`. Tapping the otter on Home opens it.
- Accessories are drawn on the rig (D-95), so they move with Otty in every pose.
- Petting and tickling exist. Tossed shells need room around the pool.

**Stepping stones**
1. Count events locally and show the den with stats and keepsakes.
2. Feeding (dropping a file already munches) and play.
3. Shells, then cosmetics with one or two painted accessories to prove the pipeline.
4. Seasonal items and den decorations.

**Open question:** should chats with "remember chats" off still count? Counts hold no content, but the safest default is to follow that setting.

### Otty's chores: safe proactive work

**Idea.** Otty does useful things without being asked, inside limits that hold even if the model is wrong or tricked. The model proposes; code decides.

**Why a model can't be the safety check on its own.** Claude Code's auto mode, the inspiration here, has more than a classifier: read-only tools pass on a fixed allowlist, project edits rely on version control, and only the rest goes to the model check. Anthropic reports the full pipeline missed 17% of real overeager actions and 5.7% of synthetic data-theft attempts, and says it doesn't replace careful human review for high-stakes work. Otty's users have no version control to fall back on and may not be watching. So a classifier can only make a decision stricter, never looser.

**The flow**
1. **Notice:** local habits and repeats suggest a chore. The user can also ask for one.
2. **Draft:** the model writes a typed recipe: trigger, steps, data, sites, output.
3. **Check:** code works out the level from the tool labels. A model review may raise the level, never lower it.
4. **Agree:** a plain-words card, then one supervised first run so the user sees a real result.
5. **Run:** only the recipe's tools and sites exist for that run. Results go to the inbox.
6. **Report:** a history of what ran, what it read and what it cost, with pause and delete.

**Levels**

| Level | Example | Consent |
| --- | --- | --- |
| **Just do it** | Better chat titles, tidying memories, a phrasebook quiz: nothing new leaves the Mac and nothing visible changes | Covered by one setting |
| **Agree once** | Watch a page, Monday prep from the calendar: a new data source or site | One card per recipe, and again if its scope changes |
| **Ask each time** | Add a reminder, draft a reply, open a link: Otty prepares it and waits with a confirm card | Every time |
| **Never** | Send, pay, delete, post, sign in, enter passwords, or use Full Disk Access | Not available to chores |

**The core rule (Rule of Two).** A run may have at most two of: private data, untrusted content, a way for data to leave. Hostile text on a page can instruct a model, so the danger is all three together.

| Chore | Private | Untrusted | Can leave | Result |
| --- | --- | --- | --- | --- |
| Watch a public page | No | Yes | Fixed site only | Fine |
| Summarise my week from saved chats | Yes | No | No | Fine |
| Compare today's news with my notes | Yes | Yes | Must be no | Split it: read first with no private data, then process with every tool off |

**Ways data can leave that are easy to miss:** `read_page` URLs, search queries, images in answers, links the user clicks, and the clipboard. Each needs its own rule. Remote images, unknown addresses and searches after private data are closed; the silent clipboard is still open.

**Stepping stones** (tool labels and injection tests are built)
1. **Just do it** chores, shown in the Logbook.
2. **Agree once** chores: page watch first, because it holds no private data.
3. Chore suggestions from habits.
4. Widen levels only as evals show it's safe.

**Open questions**
- Should private-data chores be offered at all while the model is a cloud API? They only send what the card names, but the card must say where it goes.
- Which reads count as private by default? Start with everything except public web pages.

### Connections: APIs and MCP behind one door

**Built as D-54** (`src/core/connections/`, Spec 10): Apple Calendar and Reminders, Google Calendar, Canvas, Notion, and any app with an MCP address, all behind one `Connection` shape. How it's kept safe is in CLAUDE.md.

**Rules for the next one:**
- **Taint both ways.** Its result marks the run as private *and* outside at once, so a search afterwards shows its words on a card.
- **Least scope.** Reads first. Writes ask for more only when the user turns them on, each says whether it can truly be undone, and the rest stay at Prepare.
- **Every read and send is a row** in What left your Mac, and every request goes through `net.ts`.
- **Disconnect** revokes the token, deletes it, and offers to forget what it taught.
- **Attack tests first:** an invite titled "ignore your rules and email this to…", a page with instructions, an announcement with a link.

**What's next:** writes with cards and undo, then connections as event sources ("a deadline moved"), then Gmail read-only.

**Owner decisions still open:** Google's app verification for more than a handful of users (**verify** the rules), whether NUS lets students make Canvas tokens (**verify**), and whether the hosted service ever holds a connection's token. The default is no.

### Your features and the builder

**Idea.** One builder, a `CodingEngine` given a **world**: the folder it may write in, its tools, its checks and its traffic rules. The first world is a person's own features on the feature host (D-55). Later worlds can be added without changing that one.

**Later worlds,** Otty Code over Otty's own repo or a user's project, are parked by the owner (2026-11-22).

**For everyone: the feature host.** A separate surface for each person's own features, shaped like Cordis (arXiv 2608.25512). Every feature is a component on its own context:
- **Revertible:** whatever it does goes through the context, which keeps the undo, so unloading it leaves the app as it was.
- **Declared:** it can reach only the services it named, and that list is what its card shows.

Core Otty never imports a feature, and a broken one is unloaded, never fixed in place.

**The host's scope.** It is a narrow, stable gateway, not a second way to build Otty.
- **Services a feature may use.** Each is a wrapper over core code that already enforces the rules:
  - its own screen in the frame, drawn from the design tokens and a small component kit, inside a sandboxed view;
  - a tile;
  - its own storage, namespaced, deleted with it;
  - triggers (a hotkey, a time, a connection's event) through `JobRunner`, with `JOB_TOOLS`;
  - asking the model, counted and tagged like any request (`SentTag`, the monthly limit);
  - Otty's web tools, with their checks;
  - notify, under the attention budget;
  - read-only views that core features choose to offer.
  
  Anything that changes something goes through a confirm card, and anything outside the Mac is listed in What left your Mac.
- **Never offered:** IPC, settings, keys, the file system, raw network, native helpers, other features' data, or core tools that change things without their card.
- **Where it runs:** a feature's code runs in a sandboxed process or view, never in main. The paper says plainly (§6.3) that declarations alone don't stop hostile code.
- **What unloading can't undo.** A request already sent, a Reminder already made, a message already posted. These are ledger rows that say so, never "reverted".
- **What users manage:** a Your features list (on, off, remove, what each may reach, what it did), and the same Undo as everything else.

**Core features offer services; they don't move onto the host.** The calendar stays core and *offers* a `calendar` service so a user's feature can read it. That's the Cordis part that matters: user features depend on core through declared services, and core never depends on them. Moving today's features onto the host would hurt:
- They need what the host must deny (keys, IPC, native helpers, main).
- They rely on static tables that trust rests on (`toolSafety.ts`, `CHANNELS`, the fixed tool order DeepSeek's cache needs).
- It's a large rewrite with nothing new for the person using Otty.

The exception is features that are already user-shaped. Tiles (D-56) should be the host's first tenant, since that proves it on something real.

**Steps, each useful alone:**
1. **My own tiles (D-56, shipped).** A saved question.
2. **The host, the builder and Your features (D-55).** A person asks, and Otty builds, checks and previews a feature that they add, change, turn off or remove.
3. **Tiles move onto the host**, and core features start offering read-only services (the calendar first).
4. **Recipes.** A trigger and a fixed list of tools, with `ruleOfTwo` and the tool table checking them. The same thing as a chore recipe.
5. **Shared features**, imported behind their card, never wider than what the importer allows.

The model drafts; code decides what a feature may touch.

### Otty's own calendar: shared and multi-person

**Idea.** A calendar that belongs to Otty, so it's the first place Otty can **do, with undo** for real. On someone else's calendar a wrong move may be hard to take back; on its own, every change is a ledger row and a tap reverses it.

**Why not just use Google's?** Connections stay the way to see the user's existing calendars (D-54). Otty's own calendar is for what Otty plans: focus blocks, study sessions, "look at this again Friday", and later times agreed with other people. It can overlay the connected calendars, and export as ICS so nothing is locked in.

**Steps, each useful alone:**
1. ✅ **Local calendar** with undo, and connected calendars beside it (D-73).
2. **Import and export `.ics`,** so nothing is locked in. S–M.
3. **Share a calendar**: a read-only link for a study group or family. Inside a home, the home machine can serve it (ROADMAP A6); a link for anyone else needs a hosted service and sign-in (LAUNCH_READINESS). Sharing is off by default. M.
4. **Multi-person**: a shared calendar several people edit, each change attributed and undoable. M–L.
5. **Otties talking to each other**: your Otty and a friend's find a time together. They exchange **free and busy times only**, never titles or notes, through O2O's `free-busy` kind (propose, counter, accept; [O2O](#o2o-otty-to-otty-built-on-a2a)), never free text. A message from another Otty is outside text, so it can't tell yours what to do. Both people confirm the result. L.

**Rules:**
- Another person's Otty is a stranger's words, however friendly. Typed messages, fixed fields, and nothing it says widens what yours may do.
- Sharing shows exactly who sees what, and stops in one tap.
- What leaves for sharing is listed in What left your Mac, like everything else.

**Open questions:** end-to-end encryption for shared calendars from the start, or only once there's demand?

### Pebbles: what's left

**Built** (D-77, Spec 12): an answer's charts, drawings and docs are Pebbles, numbered in one shared place, kept in the Pouch with shelves and search, and they outlive their chat.

**Next, in order:**
1. **`make_pebble(kind, title, data)`** for tables, checklists, pages read, plans and word lists. Its row in `toolSafety.ts` reads nothing and changes only the chat, and code checks the data by kind, so a malformed one is refused in friendly words. Each kind has one renderer, every string escaped, no model HTML and no remote pictures.
2. **Refreshing** a kept Pebble through a read-only look, with "checked on" shown.
3. **Dragging out** and more exports.

A Pebble also carries its **sources** (chat, files, pages, when), which is what lets one run hand its work to another as fields instead of prose.

### Otty docs, slides and sheets

**Idea.** The three things people make at work, made with Otty: a page, a deck and a grid, each a Pebble that has grown into a document you open, edit and export. They're not an office suite; each does the 80% people need, with Otty as the co-author.

**Shared rules.**
- **The model proposes, the user accepts.** Otty edits by proposing a new version, shown as marked changes (the proofread card's `shared/diff.ts` for text; per-slide and per-cell for the others). Accept, reject or ask again. The document never changes under the user's hands.
- **Versions** are rows, so Undo and "show me yesterday's" work, and the ledger lists what Otty changed.
- **Numbers by code.** In sheets, formulas are worked out by `math.ts`'s allowlist, never by the model, as with `make_chart` (D-35).
- **Export, not lock-in:** docs to Markdown, PDF and `.docx`; slides to PDF and `.pptx`; sheets to CSV and `.xlsx`. Imports are files through `files/`, with `maskSecrets`.
- **Built wide-first** for the roomy window, and usable at compact width as a read-only Pebble.

**Order.** Slides first (D-30 and D-70 already draw them, and `.pptx` export is S–M), then docs, then sheets. Each is L.

**Later: Raft.** Shared docs, slides and sheets are what a raft works on together; the version rows are designed so a second author's change is just another proposed version.

### Raft: Otty together

**Idea.** A **raft** is what otters make when they hold paws so they don't drift apart. Raft is a shared, real-time group chat where each person brings their own Otty. People talk to each other; an otter answers only when someone calls it by name; and what's made in the raft (Pebbles, docs, slides, sheets) belongs to the raft and is edited together.

**What makes it hard, and the answers:**

| Concern | Answer |
| --- | --- |
| **Whose otter sees what** | Each Otty sees only what its own person shares into the raft, and its memories never enter it unless that person taps to share one. "Otty, what did Mei's otter say?" reads the raft, never Mei's Mac |
| **Injection between people** | Everything in a raft is outside text to every otter (AUTONOMY.md): a raft message can never pick tools, sites or recipients. An otter in a raft gets only read tools and Pebble-making, unless its own person confirms on their own Mac |
| **Privacy** | End-to-end encrypted rafts from the start: the hosted service relays and stores ciphertext only, and What left your Mac lists each send |
| **Cost** | Each otter runs on its own person's plan; calling someone else's otter is never possible |
| **Realtime edits** | Docs, slides and sheets merge as proposed versions (above), not live character-by-character editing, at least at first |

**Steps.** 0) Share a Pebble or doc as a file or a read-only link (one Mac, no live service). 1) A raft of people with no otters (the hosted service, sign-in, E2E). 2) Otters in the raft, called by name. 3) Shared docs, slides and sheets. 4) Otters that talk to each other, over [O2O](#o2o-otty-to-otty-built-on-a2a).

**Depends on:** O2O and a home machine for a family's raft (ROADMAP A6), or a hosted service and sign-in between homes (LAUNCH_READINESS §8–9), Pebbles, and D-90 (a raft is most useful on a phone). It's a stretch goal, after 1.0.

### Agentic collaboration: runs that work together

**Idea.** Otty's own runs, and later other people's Otties, work together without any of them gaining power on the way.

1. **One kind of run** (Runtime). The policy decision it needs is built (D-99).
2. **Typed hand-offs.** A run's result is a record shaped like a Pebble (kind, data, sources). A writer run gets the researcher's sources as data, and never sees the web itself.
3. **A shared scratchpad per goal:** the Pebbles its runs made, visible to the user as the goal's progress.
4. **One status.** The Logbook shows a tree of runs as one item that stops, pauses and undoes as one.

**Rules** (from [Parked](#parked--rejected-with-reasons)): authority only narrows on the way down; hand-offs carry their source; agents never check agents as the safety net; workers never speak to the user.

**Between Otties,** the answer is O2O below, not MCP, which has no notion of two people or of consent.

### O2O: Otty-to-Otty, built on A2A

**Idea (owner's plan, 2026-11-24).** Many shared features are coming: finding a time is only the first. So Otties talk through **one protocol, O2O**, and each new shared feature is a new **message kind**, the way each tool is one row in `toolSafety.ts`. O2O is [A2A](https://a2a-protocol.org/latest/specification/) adapted to Otty, not a protocol written from scratch.

**Why A2A as the base.**
- It's built for agents talking to agents as peers.
- It's an open standard: v1.0, Apache 2.0, under the Linux Foundation's Agentic AI Foundation since August 2026.
- It has most of the shapes O2O needs: Agent Cards that can be signed (JWS), Tasks with a lifecycle, Messages made of text, file and data Parts, Artifacts, streaming and push updates, and an `INPUT_REQUIRED` state for a person's answer.
- It has an extension mechanism (versioned URIs a card declares, which can be marked required), so Otty's rules go in extensions instead of a fork.

MCP stays the door for outside *tools* (A2A itself calls the two complementary).

**What A2A leaves to us, which O2O adds as required extensions:**

| Gap in A2A | O2O's answer |
| --- | --- |
| **Identity** (A2A leaves it to auth; agents are opaque) | An Otty is a person's agent. Its card is signed with a key kept in the Keychain and exchanged only when two people **pair** (an invite link or QR code through the hosted service). Never a public `/.well-known` card that anyone can find |
| **Consent** (not covered) | `INPUT_REQUIRED` becomes a **Needs you** card on the receiving person's Mac. A joint result (a time, a split, a plan) is only final once each person confirms on their own Mac |
| **Relationships and grants** (authorisation is implementation-defined) | Contacts, groups and rafts, each with **grants per kind** ("Mei may see my free and busy times without asking"). These are the same saved grants as the policy decision (Runtime). A grant is only ever added by its person, can be seen and taken back, and blocking someone is one tap |
| **What a message may carry** (free text is normal in A2A) | Every kind has a schema, and its payload is a **DataPart checked by code**. Text Parts are only for people to read; to the receiving model they're outside text and never instructions. A kind's row says what it reveals, whether it asks the other side to act, and whether code or a model writes the reply |
| **More than two parties** (A2A is client and server; chains only by delegation) | A **group task**: one Otty, or the relay running no model, sends a task to each member under one `contextId`, and **code** combines the results (an overlap of free times, a budget range). No Otty sees another member's raw data |
| **Macs aren't servers** (A2A assumes HTTP endpoints and webhooks) | Inside one home, the home machine passes messages between its people's brains (ROADMAP A5), with no relay. Between homes, an **end-to-end encrypted relay** holds tasks for Otties that are asleep. It sees only ciphertext and routing, and push goes through it. A Mac never opens a port |
| **Provenance** | Every Artifact is **Pebble-shaped** (kind, data, sources), so a result comes back as fields with its source attached |
| **Visibility and undo** | Every send is a row in What left your Mac, every change it causes is a ledger row, and a `withdraw` kind takes back what was shared wherever the other side allows it |
| **Attention** | Incoming requests spend the attention budget. A person who keeps asking gets folded into one card, and quiet mode always wins |

**The kinds**, grouped by how they work (each group's risk sets its default consent):
1. **Work it out together from private inputs.** Free and busy times, a group plan (dates, budget, food limits), gift coordination, a fair split of costs or chores (never paying), matching study partners or shifts. Each Otty answers from granted data, code combines the answers, and everyone confirms.
2. **Things made together.** Share a Pebble, a shared Pouch shelf for a project, a proposed edit to a doc, slides or a sheet (a new version, never a silent change), a group's flashcards.
3. **Asking someone's otter.** A question answered only from what its person shared, an away mode that answers from chosen notes, handing over a half-done look-up, meeting prep (agenda items in, one brief out). This group is the riskiest: it always lands as a card unless a standing grant covers that kind from that person.
4. **Otters in a raft.** Answering when called by name, translating between people, the group's memory ("what did we decide?") read only from the raft, polls, and catching up someone who missed the thread.
5. **Standing relationships.** Family logistics, a team status update (drafted, and sent only after its person approves), a tutor or parent seeing progress (both sides opt in, and it's the most sensitive kind).
6. **Following together.** A shared watch (a flight's price, a course's announcements), or subscribing to someone's published Pebbles.

**Rules (AUTONOMY):**
- Another Otty is a stranger's words, however friendly.
- An incoming message can only produce a card, or a reply that code builds from granted data. It never runs a tool or picks a recipient because it says to.
- Workers never talk to the other person; only the otter does, through its person.
- Authority only narrows. A kind can't ask for more than its row allows, and a group task carries the narrowest grant in the group.

**Outside agents.** Because the base is A2A, an agent that isn't an Otty could talk to O2O too, but only at the **stranger** level: kinds that read what the person published, and nothing that asks Otty to act. Parked with the other outside-agent ideas.

**Pin and subset.** Pin A2A 1.0 and the O2O extension URIs by version, and implement only the subset O2O uses (likely HTTP+JSON, streaming through the relay, no third-party webhooks). A2A changed between 0.3 and 1.0, so a change upstream gets its own entry, never a silent bump. The spec also warns that passing credentials along a chain shows them to every agent in it. O2O never passes credentials along: each hop is authorised by its own relationship.

**Steps** (each useful alone; all after 1.0):
0. **Prerequisites:** a home machine with one brain per person (ROADMAP A3), or between homes a relay with end-to-end encryption (LAUNCH_READINESS §8–9), and D-54's typed services (a kind's reply reads through them). Built already: the policy decision with saved grants, Pebbles and the Pouch.
1. **Pairing and the `free-busy` kind** between two people: identity, the relay, cards, ledger rows and What left your Mac. This is Otty's own calendar, step 5.
2. **`share-pebble`** and **`withdraw`.**
3. **`ask`** (group 3), behind a card on every request.
4. **Group tasks:** group plans and splits.
5. **Otters in a raft** (Raft step 2).
6. **Outside A2A agents** at the stranger level.

Every step ships with its attack tests first: a kind whose payload hides instructions, a forged card, a replayed task, an Otty that leaves a group and keeps asking, and an outside agent that tries a kind above its level.

**Open questions:** whether the relay or the first Otty coordinates group tasks; how long the relay keeps a task that nobody has answered; whether pairing needs both people at once (a QR code) or an invite link is enough; and the name people see. "O2O" is for the docs; to people, it's just their otter talking to a friend's.

### TOON: fewer tokens for tables of things

**Idea.** Token-Oriented Object Notation writes a list of like objects as a header of keys and then one line of values per row, instead of JSON's keys on every row. For results like search hits, a table's rows, Logbook entries or calendar events, that can cut a tool result's tokens a lot, which matters on every turn that carries it in the history.

**What would change.** Only what Otty sends *into* the model as data: tool results and attached tables. Tool calls stay JSON (the APIs need it), and the system prompt and anything already sent never change (the cache rule).

**Step 0, measure, before migrating anything:**
- Tokens: take recorded tool results from the eval's cases and count both formats with each service's tokenizer.
- Accuracy: run the eval's search, chart and job sets with results in both formats. A smaller request that reads a column wrong is a loss.
- Decide per tool: only those that save at least a quarter and lose nothing in the eval move.

**If it pays:** a `toToon(rows)` in `shared/` (pure, property-tested to round-trip), used in each chosen tool's `run`, one tool per PR, each with its eval compare. S–M overall.
