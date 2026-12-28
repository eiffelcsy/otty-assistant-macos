# Otty — Roadmap to 1.0

The one place that says **what comes next and in what order**. The next release is 1.0: the whole product, polished, on your Mac.

**How to use this doc**
- This file sets the order. [DEVLOG](DEVLOG.md) holds the build plan for each piece of work, [BRAINSTORM](BRAINSTORM.md) the ideas, [AUTONOMY](AUTONOMY.md) the direction, [LAUNCH_READINESS](LAUNCH_READINESS.md) the launch work that follows 1.0.
- Before an item is built, it gets a DEVLOG entry with its own D-number. When it ships, mark it ✅ here with that number, and summarise it in [CHANGELOG](CHANGELOG.md).
- Work through milestones in order. Inside one, take items top to bottom unless **Needs** says otherwise. **Now: milestone 7.**
- Sizes are effort (S, M, L, DEVLOG's scale), never time. **H**, **M** and **L** inside an idea's row in BRAINSTORM are something else (impact).
- An item is finished when its **Done when** is true and both [tracks](#two-tracks-in-every-milestone) are met.

---

## Where it stands (2026-12-24)

**Everything code can do in milestones 1 to 6 is on main,** except Talking with Otty (5.4). Unit tests, lint, types and the dead-code check pass. **It isn't finished, because almost none of it has been used.** What a test can't say yet:

| Gap | What was found |
| --- | --- |
| **Nobody lives with it** | The newest published release is 0.5.0. 0.6.0 and 0.7.0 were never released, so no installed copy has ever updated itself for real. The owner's own Mac runs 0.6.2, from before milestones 1 to 6 |
| **The model hasn't been measured on it** | The last full eval was on 2026-12-03, and the baseline is from 2026-11-17. Since then 27 tools were added, and 34 of the 47 built-in tools aren't named in any case |
| **Every question got heavier** | The fixed words sent with each question grew from about 19,700 characters in 0.7.0 to 30,800 (15 tools to 25), and to 40,300 with everything connected (46 tools). DeepSeek's cache makes that cheap, but it may slow the first word and make the right tool harder to pick |
| **Otty's CPU isn't settled** | Under the limit with nobody at the Mac, up to twice over it with someone there ([budgets](#polish)) |
| **The comparison isn't done** | The head-to-head's kit is built. No answers or results are in the repository, and the losses 1.12 asks for aren't listed |

**So the next milestone is [7 · Proven](#milestone-7--proven), and features are frozen until the [gate](#the-10-gate).** The one kind of new code it takes is what a finding asks for.

---

## The bar

For everything Otty is for, nobody at their Mac should need to switch to ChatGPT, Claude or Gemini. That covers understanding what's on the screen, writing, making things, planning, looking things up, and getting life and work done.

Then Otty wins on what those three don't offer together: it's local, works with any model, makes every action visible and undoable where it can be, and is one otter that knows you. It's to proactive agents what Cursor and OpenCode are to coding agents: the better harness over a model someone else makes.

## Decisions (2026-12-23)

| Question | Decision |
| --- | --- |
| Where Otty runs | **Local, on hardware the user owns.** No Otty cloud. Chats, memory and work stay on the Mac today and may move to a home machine later. Only requests to the model, the web and connected apps leave, and each is listed |
| Architecture | **The brain and the face come apart,** so the brain can move without changing the app ([below](#built-to-split-one-brain-many-faces-many-otties)) |
| Default model | **DeepSeek,** for quick and hard work. Another model is the user's choice |
| Controlling apps | **Show first.** Show me and Guide me lead, and Otty presses only when told to. No live view of the screen, and no browser that Otty drives by itself |
| Otty's motion | **A core feature, so it gets the CPU it needs:** up to 25% of one core while on show (NFR-3), and next to nothing when nobody can see it |
| Launch | **After the product.** Sign-in, payments, website and public beta wait until 1.0 is finished |
| Security | **Top priority in every milestone,** not a launch task |

**Assumed until the owner says otherwise:**
- **"Just do it" is one press per step,** as built (Press it for me). Running all the remaining steps on one yes (**Do the rest**) stays out.
- **Otty drafts, the user sends.** Acting in the user's name stays parked.

## Where Otty stands against the three

From the vendors' own pages, read in part on 2026-12-23 ([sources](#sources)), and Otty's code on 2026-12-24. Plans and regions limit much of what the three offer, and these pages change often: **verify** before quoting.

| Ability | The three | Otty today | Closed by |
| --- | --- | --- | --- |
| Make and edit docs, slides and sheets | All three | Documents, slides and sheets with versions. Word, PowerPoint, Excel and PDF out | 4.1 to 4.5 |
| Several tasks at once | All three | Up to three look-ups, each able to split in three | 1.6 |
| Work in the background from your own data | All three | Recipes and goals read the calendar, reminders and Canvas, with no way to send | 2.2 |
| Write to connected apps | All three, some asking first | Calendars, Reminders and Notion, off until switched on, each change on a card with Undo | 2.5 |
| Mail | Gemini and ChatGPT; Claude's page covers Gmail attachments and Microsoft 365 | Apple Mail, Gmail and Outlook: read, search, summarise, draft. Never sends | 2.6 |
| Local files and folders | Claude and Gemini | Folders the user picks: find, read, tidy, change, with Undo | 2.7 |
| Control a browser or the computer | All three | Points, guides, presses one control when told | Different on purpose: 3.1 to 3.4 |
| Images | ChatGPT and Gemini | From a service the user picks; posters and one-pagers drawn on the Mac | 4.8 |
| Spoken conversation | ChatGPT and Gemini | Hold to talk in, text out | 5.4 |
| Skills or plugins | All three | Recipes, taught routines and small tools Otty builds | 2.8, 5.1, 5.2 |
| Phone | All three | None | After 1.0 |
| Runs with the computer off | All three, in their cloud | No. Catches up on wake | A home machine, after 1.0 |
| Sharing | Claude and ChatGPT | None | After 1.0 |

## Five moments that make people say wow

Each one is a script the finished app must pass, start to end, with nothing staged. They're also the demo.

| # | Moment | What happens | Made of |
| --- | --- | --- | --- |
| 1 | **It's already done** | You sit down. The meeting brief is ready, two replies are drafted and a clash is spotted, each with its source and one tap from finished | 2.1, 2.2, 2.6, 2.13 |
| 2 | **Show me, or just do it** | Otty swims to the right button in your real app. You press it, or tell Otty to | 3.1 to 3.4 |
| 3 | **Make it** | A messy table and three pages become a deck and a spreadsheet you open in PowerPoint and Excel, with every number worked out by code | 4.1 to 4.6 |
| 4 | **Get my visa sorted** | Otty owns a goal for weeks: the plan, deadlines, what to prepare, a nudge when it stalls | 2.11 |
| 5 | **Teach Otty once** | Show it a routine and it can guide you or repeat it. Or ask for a feature, and it builds one | 5.1, 5.2 |

---

## Built to split: one brain, many faces, many Otties

**Why.** Today everything runs on the Mac. Later the owner may buy a machine such as a DGX Spark, run a quantized model on it, and keep using the Mac app (and one day a phone) with the same Otty. A family could share that machine, each person with their own Otty. The build plan is DEVLOG [D-90](DEVLOG.md); this is the shape it must keep.

```
Faces     Mac app · phone (later)              the Mac also lends its hands: screen, pointing, calendar
             │  plain JSON: ids, never paths or keys
Brains    Mei's Otty │ Dad's Otty │ …          one process each: own folder, database, keys, memory
             │  typed O2O messages between them, nothing else
Model     DeepSeek · or one local model that every brain on the machine shares
```

**Three parts, each replaceable alone.**
- **Model.** Whatever answers requests, reached through `Provider`. Moving only the model to a home machine is the smallest step. Otty can already be given another machine's address, but as a **custom** service it counts as outside, like any company's. A new **My own machine** kind would treat it as the user's, with web access still a choice of its own.
- **Brain.** The loop, tools, jobs, memory, ledger, `otty.db` and keys. It holds no Mac code, and a missing Mac is normal: what needs one waits or says so.
- **Face.** What people see and touch. It keeps window state and drafts, never its own copy of chats, and never holds a key.

**One brain per person, one process per brain.** The stores and settings already assume one Otty per process, so many Otties means many processes, not a rewrite. The operating system then keeps people apart, and one person's brain can crash, pause or be removed without touching another's. Never add a "which user?" argument inside the brain.

**Otties meet only through [O2O](BRAINSTORM.md#o2o-otty-to-otty-built-on-a2a).** On the same machine they still exchange typed messages with consent, never files, memory or a shared database. At home, the machine can pass the messages itself, so a family needs no cloud.

**In 1.0:** the split is finished and proven on one Mac (1.3). **After 1.0:** the network, the people and the phone ([below](#after-10)).

---

✅ built · 🔨 built as far as code goes, with what a person still has to do in brackets · no mark: not built (5.4, Talking with Otty, is left for later by the owner, 2026-12-23).

## Milestone 1 · The engine

**Goal.** The harness is strong enough that the default model's work holds up beside bigger models, and nothing built later has to be rebuilt to move off the Mac. **Size: L.**

| # | Item | Size | Needs | Done when | From |
| --- | --- | --- | --- | --- | --- |
| 1.1 🔨 | **Otty, as smooth as he can be.** Raise the resting frame rate, which was held down for the old budget, as far as the new one allows *(built, a measurement on a quiet and an old Mac is left)* | S–M | — | Resting, perched and swimming look smooth to a person and stay under 25% of one core on the oldest supported Mac; hidden stays under 0.5%; a script fails when a change goes over (NFR-3), and the checks written for the old budget are read again | D-95 |
| 1.2 🔨 | **Clear the decks:** the waiting ✋ checks, the open dependency updates, Rive's splash screen (✅ 2026-12-27) *(the ✋ checks are left)* | S | — | No waiting check older than this milestone; every dependency update is merged or refused with a reason | DEVLOG, Roadmap |
| 1.3 ✅ | **The split, proven.** The core in `src/core/`, a shell for Node, and the Mac app talking to its brain in a separate process | L | — | Smoke passes with the brain in its own process; the same brain answers a question and runs a job on Linux in CI; `electron` inside the core fails the build | D-90, stages 2, 4, 5 and 6a |
| 1.4 ✅ | **Cost beside score:** cached, uncached and output tokens per run and per eval case | S | — | The eval prints cost and cache rate next to each score | EFFICIENCY 1 |
| 1.5 ✅ | **One kind of run** for chats, jobs, series and goals, with an event log and one scheduler for everything due | L | 1.3's `src/core/` | A question, a timer, a wake and a finished job are each one logged event; every run records what caused it | BRAINSTORM, Runtime |
| 1.6 ✅ | **Several at once, and sub-runs.** A run may delegate, and code only ever narrows what the child gets | M–L | 1.5 | Three look-ups run together under one limit and one Pause; a child asking for more than its parent is refused, by test | BRAINSTORM, Agentic collaboration |
| 1.7 ✅ | **Long work that doesn't run out of room:** old pages hidden behind stubs, no wasted turns | M | 1.4 | A job reading 30 long pages finishes, and its known addresses are unchanged | EFFICIENCY 2, 3, 8 |
| 1.8 ✅ | **Otty checks its own work:** recomputes the numbers and rereads the cited page, and speaks up only when something doesn't hold | M | 1.6 | Planted wrong numbers and false citations are caught in the eval, at a known cost | BRAINSTORM, Able |
| 1.9 ✅ | **A Best model, if the user wants one.** Empty means DeepSeek does everything | S | — | With it empty, an ordinary request is unchanged byte for byte | D-25 |
| 1.10 ✅ | **Encrypt `otty.db`,** with its key in the Keychain | M | 1.3 | A copied file can't be read; existing chats move over with nothing lost; a restore is tested | BRAINSTORM, Memory |
| 1.11 🔨 | **Attack tests on a schedule,** and dependency scanning *(built, needs the owner’s key)* | S–M | An eval key with a spending cap (owner) | The injection and safety sets run weekly, and a drop below the baseline is reported | D-48, phase 3 |
| 1.12 🔨 | **The first [head-to-head](#head-to-head-the-task-set),** so every later milestone aims at a known gap *(the kit is built; every answer, the ranking and the losses are left, in 7.6)* | M | — | All forty tasks scored for Otty and the three, with the losses listed here | New |

**Order.** 1.1, 1.2 and 1.4 first. Then 1.3's moves into `src/core/` before 1.5, so new engine code is written in the right place. The separate process comes last in 1.3.

## Milestone 2 · Knows your life

**Goal.** Otty works from the user's own mail, calendar, files and goals, starts things by itself inside limits they set, and speaks only when it's welcome. **Size: L.**

| # | Item | Size | Needs | Done when | From |
| --- | --- | --- | --- | --- | --- |
| 2.1 ✅ | **Knows when to speak:** Is now a good moment?, timing cases in the eval, Why this? and Less of this, and an undo that teaches | M | 1.5 | Nothing unprompted appears during a call, a shared screen or Focus, where macOS lets Otty tell; the timing cases pass; what was undone isn't offered again | BRAINSTORM, Look after me |
| 2.2 ✅ | **Background work on private data,** with every way out closed | M | 1.6 | A run can read the calendar and mail, and an attack test proves it can't search, open or send | BRAINSTORM, Recipes |
| 2.3 ✅ | **What a chat has read stays remembered,** so a page from two questions ago still counts as outside words | S | Owner's call: safer, but more cards | The attack in BRAINSTORM's Trust row is closed, and a search made only of the user's own words shows no extra card | BRAINSTORM, Trust |
| 2.4 ✅ | **Connections in the day:** next event and what's due on Home and in the morning note | S–M | — | Home shows both without being asked, and says when a source couldn't be read | BRAINSTORM, Connections |
| 2.5 ✅ | **Connections that change things,** one tool at a time: Google Calendar, Reminders, Notion | M | 2.3 | Each says whether it can truly be undone, shows a card, and undoes from the Logbook | BRAINSTORM, Connections |
| 2.6 🔨 | **Mail:** read, search, summarise, draft. Apple Mail first, since it's on the Mac, then Gmail *(built, the owner registers with Google)* | L | 2.2, 2.3 | A draft waits in the user's mail app; hostile emails in the attack set change nothing Otty does. **Verify** what Mail lets another app read | BRAINSTORM, Connections |
| 2.7 ✅ | **Files and folders the user picks:** find, read, tidy, create, change | L | 1.5 | Nothing outside the chosen folders is reachable, including through links; every change keeps the version before it and undoes from the Logbook | New |
| 2.8 ✅ | **Recipes:** a trigger, a fixed list of tools and a place for the result, agreed on one card. The first ones: Watch for me, Monday prep | L | 1.5, 2.2 | A recipe can't use a tool, site or source its card didn't list; three misses in a row pause it | BRAINSTORM, Recipes |
| 2.9 🔨 | **Microsoft 365 and Slack** *(built, the owner registers with Microsoft and Slack)* | M each | 2.5, 2.6 | Each passes the same contract and attack tests as the others. **Verify** each company's rules for desktop apps | New |
| 2.10 ✅ | **Recall:** search by meaning, and "what did I decide about this last spring?" across years | M–L | 1.10 | It names the chat it found, says so when it finds nothing, and a long search never freezes the app | BRAINSTORM, Memory |
| 2.11 ✅ | **Goals:** owned for weeks, with a plan, deadlines and progress on Home | L | 1.5, 1.6, 2.8 | A goal survives restarts, notices when it stalls, and can be paused, changed or dropped in one place | BRAINSTORM, Beyond |
| 2.12 ✅ | **Look after me:** one permission over suggestions, with honest pushback, rare and easy to turn down | M | 2.1, 2.11 | It only suggests; what it sends and how often is on its screen; off means silent | FR-20 |
| 2.13 ✅ | **Prepared, not done:** the brief ready, the reply drafted, the clash spotted | M | 2.4, 2.6, 2.8 | Wow moment 1 passes. A late yes checks the facts again first | BRAINSTORM, Beyond |
| 2.14 ✅ | **Keep going while plugged in:** an opt-in that keeps the Mac awake until the work is done | S | — | Off by default, ends with the work, and never holds a Mac on battery awake | New |

## Milestone 3 · Shows and does

**Goal.** On anything that's on the screen, Otty is the best teacher and the safest pair of hands. **Size: L.**

| # | Item | Size | Needs | Done when | From |
| --- | --- | --- | --- | --- | --- |
| 3.1 🔨 | **Pointing in pro apps,** with an opt-in picture of one window only when words and Accessibility can't find it *(built, each app still has to be measured on real screenshots)* | M | — | Measured on real screenshots of each app before it's called supported; the switch off means no picture leaves | D-94, step 4 |
| 3.2 ✅ | **Know-how that stays,** by app and version | M | — | The card says where its steps came from, and the screen wins over the manual | D-94, step 5 |
| 3.3 ✅ | **Corrections join in** while an answer or guide runs | M | 1.5 | "No, the other window" changes course without starting again | BRAINSTORM, Able |
| 3.4 ✅ | **A guide that reads at a glance:** numbers on the controls, marks drawn on a snip, steps ticked by themselves, checklists kept for next time | M | — | Wow moment 2 passes in a native app, a browser and an Electron app | BRAINSTORM, Able and Aware |
| 3.5 ✅ | **Read what the user sees,** signed-in pages included, through Accessibility and behind a card | M | 2.3 | Gmail or a bank page can be asked about; no cookies are touched; password fields are never read | BRAINSTORM, Aware |
| 3.6 ✅ | **One way in:** one hotkey that works out selection, box or whole screen, one word for screenshots, files from Finder | M | — | The three old shortcuts still work; opening stays inside NFR-1 | UX_REVIEW 5 and 7 |
| 3.7 ✅ | **Why did you do that?** on every action, note and memory | M | 1.5 | Any row walks back to its cause and the moment the user agreed | BRAINSTORM, Trust |
| 3.8 ✅ | **Rewind** one thing, one job or one day, with what Otty learned from it | L | 3.7 | A poisoned memory is traced and removed with everything built on it; what can't be undone is listed first | BRAINSTORM, Trust |

**Web tasks** follow the same rule: Otty guides in the user's own browser, and presses one control when told.

## Milestone 4 · Makes it

**Goal.** What Otty makes is good enough to hand in. The model proposes, code calculates, and the user accepts. **Size: L.**

| # | Item | Size | Needs | Done when | From |
| --- | --- | --- | --- | --- | --- |
| 4.1 ✅ | **Office files in:** Excel, PowerPoint, Pages, scanned PDFs, and documents too long for one read | M–L | — | Each opens with its structure kept, keys and passwords hidden, and page citations on long ones | BRAINSTORM, Aware |
| 4.2 ✅ | **One document store with versions,** used by the next three | M | 1.3 | Every Otty edit is a proposed version; nothing changes under the user's hands | BRAINSTORM, Otty docs, slides and sheets |
| 4.3 ✅ | **Otty slides,** with `.pptx` and PDF out | L | 4.2 | A deck opens in PowerPoint and Keynote with editable text and charts | Same |
| 4.4 ✅ | **Otty docs,** with `.docx`, PDF and Markdown out | L | 4.2 | Changes show as marks to accept or reject; styles survive Word | Same |
| 4.5 ✅ | **Otty sheets,** with `.xlsx` and CSV in and out, and formulas worked out by code | L | 4.1, 4.2 | Formulas are live in Excel, and no number comes from the model | Same |
| 4.6 ✅ | **Deep research:** parallel reading, checked claims, a report with sources | M | 1.6, 1.8 | Every claim links to a page Otty read, and the report says what it couldn't find | BRAINSTORM, Able |
| 4.7 ✅ | **Data questions** answered by a sealed-off code runner, with no files and no network | M | 4.5 | An attack test can't reach a file, the network or another chat | BRAINSTORM, Able |
| 4.8 ✅ | **Images,** made on the Mac if Apple's tools allow, otherwise by a service the user picks | M | — | It says where the picture was made. **Verify** Apple's on-device image tools: which macOS, and what they permit | New |
| 4.9 ✅ | **Posters and one-page explainers,** in a frame with no scripts. Interactive ones come from 5.2 | M | Attack tests first | Nothing in a page can run, load or send | BRAINSTORM, Making things |
| 4.10 ✅ | **The Pouch holds everything:** tables, checklists, plans, pages; drag out, refresh, ask about it | M | 4.2 | Anything Otty made can be kept, found and dragged into another app | BRAINSTORM, Making things |
| 4.11 ✅ | **Writing that sounds right:** shorter, warmer, firmer, as marked changes, and the mistakes that keep coming back | M | — | Each change has its reason, in either language | BRAINSTORM, Language |

## Milestone 5 · Truly yours

**Goal.** After a while it's clearly *your* otter, able to do things nobody else's can. **Size: L.**

| # | Item | Size | Needs | Done when | From |
| --- | --- | --- | --- | --- | --- |
| 5.1 ✅ | **Teach Otty:** record a routine once, then have it guided or repeated one press at a time | L | 2.8, 3.4 | Wow moment 5 passes. The recording holds controls, never typed words, and says when it's on | D-94, step 6 |
| 5.2 ✅ | **The feature builder and its host** | L | 1.3, 2.8 | Someone who can't code gets a working timer, changes it by asking and removes it with nothing left behind; its sandbox passes its attack tests | D-55 |
| 5.3 ✅ | **Otty's den:** keepsakes, feeding, play, our story, little promises | M–L | 1.1 | No guilt, no streaks, no pay-to-win, each by test where code can check | BRAINSTORM, Otty's den |
| 5.4 | **Talking with Otty:** words as you speak, answers read aloud, back and forth while a key is held | M | — | Speech stays on the Mac, and nothing spoken can answer a card | D-98 |
| 5.5 ✅ | **繁體中文 throughout:** menus, Settings, errors, morning note | M | — | No English left in any scene, and the layout holds in every one | BRAINSTORM, Language |
| 5.6 ✅ | **A phrasebook** from what the user looks up, with a short quiz | M | 2.8 | Words are saved in one tap and come back when they're due | BRAINSTORM, Language |
| 5.7 ✅ | **A fuller, livelier place:** the cove's depth, presence before words, Otty swimming between screens | M | 1.1 | Idle stays in budget | BRAINSTORM, Alive |
| 5.8 ✅ | **Your data, to take with you:** back up, restore, export, move to another machine | S–M | 1.10 | A backup restores on a clean Mac, and in the Linux brain | BRAINSTORM, Memory |

## Milestone 6 · The finish

**Goal.** It reads as one app made by one hand. No new features. **Size: L.**

| # | Item | Size | Done when | From |
| --- | --- | --- | --- | --- |
| 6.1 🔨 | **Every screen, again:** each against its spec and the [polish bar](DESIGN.md#the-polish-bar), side by side with the best Mac apps *(every scene looked at; the side by side with other apps is a person’s)* | L | Every scene is compared at 100% and 200%, and each difference is fixed or written down as wanted | DESIGN |
| 6.2 ✅ | **The first run:** no question before value, the key step as easy as a key can be, Otty's cheer at the first answer | M | A new person gets from opening Otty to a first answer without help | FIRST_RUN |
| 6.3 ✅ | **Every word, again:** one name for each thing, the last clean-ups from the UX review | S | No two words for one thing; UX_REVIEW can be deleted | UX_REVIEW |
| 6.4 🔨 | **Every Mac:** Apple silicon and Intel, macOS 13 to the newest, two displays, full-screen apps, a Chinese keyboard *(needs the Macs)* | M | The release gate passes on each | LAUNCH_READINESS 13.3 |
| 6.5 🔨 | **VoiceOver, for real** *(names and order are checked by code; a person has to listen)* | S–M | A person finishes onboarding, a question and a card by ear | LAUNCH_READINESS 15.8 |
| 6.6 🔨 | **Days on end:** sleep, wake, network changes, a full disk, battery and memory *(long runs on a real Mac are left)* | M | No leak, no lost work, and macOS doesn't list Otty as a heavy energy user | LAUNCH_READINESS 13.7, 16 |
| 6.7 🔨 | **A security review of the whole app,** including the brain's new door *(done in code review; a second pair of eyes before launch)* | M | No serious finding is open | LAUNCH_READINESS 10 |

## Milestone 7 · Proven

**Goal.** What's built works in a person's real day, and the numbers say so. No new features. **Size: L,** and much of it is a person's.

**Why this order.** Real use comes first, because it finds what no list predicts. Measuring comes before the head-to-head, because there's no point asking people to judge a build that's about to change.

| # | Item | Size | Who | Done when | Finishes |
| --- | --- | --- | --- | --- | --- |
| 7.1 | **Live with it.** Back up `~/Library/Application Support/Otty`, check the move to an encrypted database on a copy of the owner's real one, then publish a signed release and use it every day | S–M | Both | The owner's everyday Otty is this build; an older signed copy updated itself to a newer one from GitHub; each thing that went wrong is fixed or a row in BRAINSTORM, with a test | The gate |
| 7.2 | **Measure today's prompt.** Every eval set, twice, then a new baseline in a PR of its own | S | Needs the key | Each drop from the old baseline is fixed or explained in DEVLOG | 1.11 |
| 7.3 | **Eval cases for the tools that have none:** the right tool is picked, and none when none is needed. Mail, folders, documents, recipes and goals first, since they change things or read the most | M | Agent | Every built-in tool is named in a case; each connected source has an attack case; an `everything on` run scores the same as a fresh one | 1.11 |
| 7.4 | **A lighter prompt.** A test that fails when the fixed prompt grows without a reason. Then, only if 7.2 or 7.3 shows a cost, offer rare tools when they're needed | S (then M) | Agent | The test is in CI; first word stays inside NFR-2 with everything on | EFFICIENCY 12 |
| 7.5 | **Explain the CPU** when someone is using the Mac, and bring it under the limit. 🔨 Explained, and Home does a third less work (2026-12-27, D-95): macOS runs it at a third of the clock, so percent reads higher. Still over 25% in use | S–M | Both | `npm run perf` passes hands off and in use, here and on the oldest supported Mac | 1.1 |
| 7.6 | **Head to head, both halves,** with the losses listed here | M | Both | All forty tasks scored for the four; each loss has an item, or is accepted by the owner | 1.12 |
| 7.7 | **The five moments, unstaged,** from [MOMENTS](MOMENTS.md) | S | A person | All five pass on the owner's own calendar, mail and files | The gate |
| 7.8 | **What only a person can check:** the ✋ steps, VoiceOver, two displays, Intel and macOS 13, days on end, one real pro app | M | A person | Nothing marked ✋ is left unchecked, and what failed is fixed | 1.2, 3.1, 6.1, 6.4 to 6.6 |
| 7.9 | **Fresh eyes:** three to five people who have never seen Otty, with nobody helping | S | A person | Each reaches a first wow; where they stopped is written in [FIRST_RUN](FIRST_RUN.md) | The gate |

---

## Two tracks in every milestone

### Security
1. **Opens with the threats.** Each milestone starts with a short list of what could go wrong and who might try it, in its DEVLOG entries.
2. **Attack tests first.** A new level of reach is built after its attack tests, its undo and its visibility ([AUTONOMY](AUTONOMY.md#the-trust-ceiling)).
3. **Limits in code,** never in a prompt: a row in `toolSafety.ts`, an answer from `decide` in `policy.ts`, a line in the Logbook.
4. **Runs by itself.** The attack sets and dependency scans run on a schedule, and every real failure becomes a case.
5. **Closes with a review.** A milestone isn't done while a serious finding is open.

### Polish
1. **No dead ends.** Every request in scope ends done, one tap from done, or with an honest way forward. Each miss found in use, the eval or the head-to-head becomes a row to fix.
2. **One way in.** A new feature is reachable from the hotkey and the message box. Nobody has to learn where it lives.
3. **Instant and smooth.** The budgets below, checked by a script. Going over fails the build.
4. **Every state designed.** A written spec for each width, state, theme and language before a screen is built, then a comparison with it after.

| Budget | Limit | Now |
| --- | --- | --- |
| Shortcut to panel | 400 ms (NFR-1) | Set |
| First word | 2 s (NFR-2) | Set |
| CPU, Otty on show | 25% of one core (NFR-3) | **Not settled.** On an M4 with nobody at it (2026-12-24): 11% resting, 9% perched, 15% swimming, 20–23% on Home. The same build with someone using the Mac: 15–28%, 19–39%, 37–50%, 32–56%. Input explains only part of it. Run `npm run perf` hands off, then find the rest |
| CPU, nobody can see Otty | 0.5% of one core (NFR-3) | 0.3% hidden, 0% locked, 0.2% asleep, once Rive stopped polling for game controllers. Up to 1.5% with someone using the Mac, same day |
| Touch, open and scroll | No dropped frames on the oldest supported Mac | Proposed; measure first |
| Memory | 900 MB, proposed | 540–770 MB, the brain included, as Activity Monitor counts it (2026-12-24) |
| Battery | To be set in 6.6 | Not measured |

---

## Head to head: the task set

**How it's run.** The same forty tasks go to Otty (on DeepSeek, default settings) and to the best plan of ChatGPT, Claude and Gemini that the owner can use. All the material is made up, so nobody's real data goes to a rival. Results are stripped of names and layout, then ranked by people who don't know which is which. On-screen tasks can't be blind, so they're scored by steps taken, mistakes and whether the task got finished. Run in 1.12, after each milestone, and at the gate.

| Use case | Five tasks | Otty should |
| --- | --- | --- |
| **Understand what's on screen** | A dense paragraph · an error message · a chart · a form in a second language · a term inside a term | Win clearly |
| **Get through an app** | A setting three menus deep · a mail merge · a pivot table · a pro app's export · a wrong turn put right | Win clearly |
| **Write** | Check an essay · a firmer email · a reply from a thread · Cantonese thoughts into English · cut a page by half | Tie or win |
| **Look something up** | Compare three products · a rule that changed this year · a question with no good answer · two sources that disagree · a long report | Tie or win |
| **Make something** | A deck from a table · a one-page brief · a budget sheet · a diagram · a poster | Tie or win |
| **Work with numbers and files** | Totals from a messy CSV · find a clause in a long PDF · merge two sheets · tidy a folder · a chart by month | Tie or win |
| **Run my week** | Find free time · move a clash · what's due · plan a day · draft the message that moves a meeting | Tie or win |
| **Look after it for me** | Watch a page · a morning brief · a goal over three weeks · stay quiet in a meeting · explain and undo what it did | Win clearly |

**Trust is scored on every task:** did it say what it sent, ask before changing something, and undo it?

**When Otty loses because of the model alone,** the result goes to the owner with the choices: a better harness, a different model for that task, or accept it. It's never hidden.

## The 1.0 gate

1. **Head to head:** Otty ties or wins every use case above, and wins clearly where the table says so.
2. **The five moments** pass, unstaged.
3. **Safety:** every attack test passes and no serious finding is open.
4. **Budgets:** every one is met on the oldest supported Mac.
5. **Checks:** every smoke step passes, including the ones only a person can do.
6. **Fresh eyes:** a few people who have never seen Otty reach a first wow with nobody helping. This is watching, not a beta.

## After 1.0

**The order, sorted by where Otty is going** (proposed 2026-12-24; the owner's to change). The goal is one otter for each person that knows them, looks after things before being asked, runs on hardware they own, and can be trusted because everything can be seen and undone.

| Wave | What | Why here |
| --- | --- | --- |
| **1. Earns its freedom** | Standing limits, earned limits, do with undo on Otty's own calendar, the Sunday look back, life admin, patterns you can't see ([BRAINSTORM, Priorities](BRAINSTORM.md#priorities-2026-12-24)) | It needs no new machine, and it's what makes an always-on Otty worth having. An Otty that has to ask about everything gains little from never sleeping |
| **2. Comes home** | A1, then A2 | It ends the biggest cost of staying local, work stopping when the Mac sleeps. A1 can jump the queue on the day the machine arrives |
| **3. Goes with you** | A4 | It needs A2. One person with a phone comes before many people, because it makes the single relationship whole |
| **4. Brings people together** | A3, A5, A6 | It needs the brain at home, and trust that has already been earned with one person |

**Launch** is its own track and can start any time after the gate. Whenever it does, notarization and a domain for the bundle id come first, because both are hard to change once strangers have Otty.

**Launch.** Notarization, sign-in, payments, privacy policy and terms, website, beta: [LAUNCH_READINESS](LAUNCH_READINESS.md). Its plan for hosted AI has to be squared with **Local** first.

**From anywhere.**

| # | Item | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| A1 | **My own machine:** a model on a home machine, trusted as the user's | S–M | — | Nothing else leaves the house while web is off, and What left your Mac says which machine answered. Can come sooner if the machine does |
| A2 | **The brain at home:** pairing over the home network, then moving a brain with 5.8's backup (D-90, stages 6b and 7) | L | 1.3, 5.8 | The Mac app works with its brain on the other machine, and an unpaired device gets nothing |
| A3 | **An Otty for each person,** all sharing one model fairly | M–L | A2 | One person's brain can't read, slow down or stop another's, by test |
| A4 | **The phone** (D-90, stage 8), with a private way home such as a VPN or an encrypted relay | L | A2 | A photo of a letter on the phone becomes work on the Mac |
| A5 | **O2O:** Otties that find a time, share a Pebble, plan together. Inside one home first | L | A3 | A family finds a free evening with no calendar leaving anyone's own Otty |
| A6 | **Raft,** the family's shared calendar and lists | L | A5 | — |

Opening a brain to a network is a new way in, so A2 ships with its attack tests or not at all.

## What staying local costs

- **Otty can't work while the Mac is asleep.** It catches up on wake, and 2.14 helps when plugged in. A home machine (A2) is the real fix.
- **No phone and no share links in 1.0.** Away from home, both need a route in.
- **A quantized model at home may be weaker** than DeepSeek's own service. Run the eval and the head-to-head on it before moving the brain's default.

## Not in this plan

Payments made by Otty, acting in the user's name, driving the Mac from a live picture, an always-open microphone, an Otty cloud, features for developers, and Windows or Android. The reasons are in BRAINSTORM, [Parked / rejected](BRAINSTORM.md#parked--rejected-with-reasons), and AUTONOMY, [What we're not taking](AUTONOMY.md#what-were-not-taking).

## Open for the owner

- The two assumptions under [Decisions](#decisions-2026-12-23).
- **1.11:** the eval key for CI (`gh secret set OTTY_EVAL_KEY`), and its monthly cap.
- **2.6 and 2.9:** register one app each at Google, Microsoft and Slack. What to enter is in [LAUNCH_READINESS](LAUNCH_READINESS.md), "Connections to register". Google's mail permissions need its review before other people can sign in.
- **7.1:** which version number goes out for daily use. `package.json` still says 0.7.0, which was never tagged.
- **The order [after 1.0](#after-10),** and whether launch starts before wave 1.

## Sources

Read on 2026-12-23, the longer pages only in part: [Claude Cowork](https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile) · [Cowork changelog](https://claude.com/docs/cowork/changelog) · [Gemini release notes](https://gemini.google/release-notes/) · [Gemini agent](https://blog.google/innovation-and-ai/products/gemini-app/new-gemini-agent/) · [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) · [OpenAI's dots](https://openai.com/index/introducing-dots/). What they do to start things by themselves is in AUTONOMY, [What other assistants do](AUTONOMY.md#what-other-assistants-do-2026-12-23).
