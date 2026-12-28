# Otty — Autonomy direction

Where Otty's design is heading in the long run: from something you ask, to something that looks after things for you. This is a compass, not a plan. The order of work is in [ROADMAP.md](ROADMAP.md), ideas live in [BRAINSTORM.md](BRAINSTORM.md), and each piece gets planned in [DEVLOG.md](DEVLOG.md). When designing a feature, check it against [the checklist](#checklist-for-every-feature).

> Otty keeps working when you look away, notices what's worth noticing, prepares things before you ask, and only taps you on the shoulder when it's worth your attention.

**Where this came from.** A summary of DeepSeek Harness's "Exploring Super-agent Design" (Nov 2026), which is about coding agents. It was read through someone else's summary, not the paper itself. Its experiments use simulated work, so they measure scheduling, not quality, and its code is a research prototype. Treat it as a source of ideas, not as proof.

## The main lesson

**Autonomy is a systems problem, not a smarter-model problem.** A model can reason, but something has to manage time, state, interruptions, failure and limits, the way an operating system manages a CPU. In Otty's terms ([BRAINSTORM](BRAINSTORM.md#scaling-with-better-models)), the model is rented and this runtime is part of what we build. It also multiplies: better models take on longer jobs, which makes coordination matter more, not less.

**The scarce resource is the user's attention.** Developers can follow 3–5 agents at once. Otty's users will follow none, and they shouldn't have to. They have one otter, and whatever is happening has to reach them through it.

## Where Otty stands

Otty already has most of the *safety* design for this: the levels and Rule of Two in Otty's chores, confirm cards, "the model proposes, code decides", `webOff` enforced inside `runTool`. Most of the *runtime* underneath is built too.

**As of 2026-12-24, something is built at every stage, and none of it has been proven by use.** Everything that happens is a logged event with its cause (D-100), several look-ups run at once and can split, recipes and goals run on one scheduler (D-110), and anything unprompted goes through one door that waits for a good moment and takes **Less of this** for an answer (D-105). **Look after me** and **Ready for you** (D-105b) are the first of Stage 6. **Why** and **Rewind** (D-116) raised the ceiling they stand under. What's left:

| Today | Why it matters |
| --- | --- |
| It landed together, and no one has lived with it | Being wrong out loud costs more than being quiet, and only real days show how often Otty is wrong. ROADMAP's milestone 7 comes before any new stage |
| The only outside events are a watched page, the calendar, Canvas, mail and reminders, each read on a clock | Nothing tells Otty at the moment something changes. The Mac's own signals (an error dialog, an app switch) aren't used, so Stage 3 is the thinnest |
| Focus and a shared screen can't be told apart from an ordinary moment | The check has a place for both, but macOS offers no public way found so far. A call, full screen and typing do hold Otty back |
| Limits widen one site at a time (**Always for this site**, D-99) | Steps 3 and 4 of [how limits widen](#stages) aren't built: limits set once, and limits earned from a record |
| All of it stops when the Mac sleeps | A brain at home is the fix (ROADMAP A2) |

## The ideas, in general form

Each one is written so it applies to any assistant, then says what it means here.

### 1. Separate the one who talks from the ones who work

*Paper: a long-lived Router that never executes, plus isolated Workers.*

The thing the user talks to must never be busy. Work happens elsewhere, in isolation, and reports back.

**For Otty:** this fits better than it does for coding. The otter *is* the Router: one character, one relationship, however many jobs run behind it. But the front doesn't need to be a model. A dispatcher in plain code is enough for now, and an extra model call in front of every question would break NFR-2. A question still goes straight to a chat turn. The structural rule: **chat turns only get quick tools, and anything long has to be a job.**

**Workers can be many, and power only narrows on the way down.** Big work, like a goal or a question with several parts, splits into sub-runs. The model decides how: any run can ask, through a `delegate` tool, for a sub-run with a typed brief, the tools it needs and a budget, and a sub-run can delegate again, so better models bring better plans with no change to Otty. Code decides whether each request goes ahead, the same way it decides any tool call. A sub-run never gets more than its parent: the same or fewer tools and grants, a share of its budget, its taint, and limits on how deep and wide the tree grows. Every limit is relative to the parent, so the design holds as models improve, and what lets Otty do more is the user widening the grants at the top. This also helps with the Rule of Two. One run reads private data and has no way out, another searches the web and never sees that data, and only typed results cross between them. Workers never talk to the user. They report to the otter, which stays the only voice. One kind of run, the policy decision and look-ups that split are built (D-99, D-100); a goal that plans its own sub-runs isn't.

### 2. Make the important property impossible to break, not merely encouraged

*Paper: a delegation-first prompt fixed the median (13.8 min) but not the slow tail (29.0 min). Only the architecture fixed the tail (15.7 min).*

Prompts improve the typical case. Structure bounds the worst case.

**For Otty:** trust is set by the worst case, so this is the idea to hold on to. It extends what's already here: a job's tools are limited inside `runTool`, not just in the list it's offered, because a model can call a tool it wasn't offered (see `runTool` in `tools/index.ts`). This doesn't conflict with "Tools before pipelines". **Code owns the boundaries, and the model has free judgement inside them.** Boundaries are Durable. Rules that work around a model's weaknesses are Scaffold, and should shrink.

### 3. Everything that happens is an event

*Paper: triggers (messages, PRs, CI, email) are the main input, not prompts.*

Make one typed stream of things that happened. A user's question is just one kind. A timer, a finished job and a machine waking are others.

**For Otty:** the sources are on the Mac: time, wake, app switches, calendar, reminders, a page changing. Built (D-100): each is a row in one log in `otty.db`, with what caused it.

**New risk that the paper leaves open:** until now, only the user could start Otty. With events, a stranger's email or a web page can start work. So: **event content is data, never a decision.** An event can only start a recipe the user already approved. Its text never picks tools, sites or recipients.

### 4. Filter cheaply first, and think only about what's left

*Paper: a fast deterministic path, then a slow semantic path.*

Run the cheapest possible check first, and pay for judgement only on what survives.

**For Otty:** filtering protects privacy as well as money, so it has more stages. In order:

1. **Consent:** is this source switched on?
2. **Rules:** is it relevant at all?
3. **Local judgement:** the D-1 encoder or OCR, which costs nothing and sends nothing.
4. **Model:** only with data the user has agreed to send.

### 5. Whoever owns a topic gets its follow-ups

*Paper: subscription and pass-through. Later events go straight to the Worker.*

Don't re-triage what's already assigned.

**For Otty:** this is small, because it's a saving rather than a speed-up: in the paper it cut tokens by about a quarter and left completion times flat. A recipe's trigger is already its subscription, and replying to an inbox note continues that job. No many-to-many machinery needed.

### 6. Treat context as a cache, with links to the rest

*Paper: Inline & Spill, and Chain of Recall over linked ids.*

Keep a short summary and ids in context, and fetch the rest when needed. Give everything an id, and link it to what caused it.

**For Otty:** this suits the cache rule well: recalled content arrives as a tool result, which appends, so nothing already sent changes. D-10's `forPrompt`, recall over earlier chats (D-112) and the stubs that replace a long job's old pages (D-104) are all this idea. [EFFICIENCY.md](EFFICIENCY.md) covers how to keep a long job's context small without breaking the cache or what Otty counts as known. Links also pay off for trust, because they answer **"why did you do that?"**: note → job → trigger → recipe → the chat where you agreed.

Scope memory by job, too:

| Scope | Holds | Who sees it |
| --- | --- | --- |
| **Global** | Memories about the user (D-10) | Chat turns; a job only if its recipe says so |
| **Job** | The job's own history | That job |
| **Shared** | Saved chats, pages, documents | Only through `recall`, and it counts as private data under the Rule of Two |

### 7. Prepare ahead, but make wasted work free

*Paper: speculative execution. Start before you know it's needed.*

Speculation is only safe when discarding it costs nothing: no side effects, little expense, nobody interrupted.

**For Otty:** already shipped in small form: explain cards warmed after an answer (D-18). The general rule is **prepare freely, deliver on demand, act never.** Speculative work gets no tools with side effects. Local preparation is free. Anything that sends data needs a source the user opted into, which is why "Answer before ↵" is still an open decision.

### 8. Never block the conversation

*Paper: full-duplex. `start()` returns at once, and results come back as events.*

Long work returns a handle, and the result arrives later as an event. Waiting is a state, not a stuck thread.

**For Otty:** "waiting for you" has to be a saved state, so a confirm card can sit in the inbox until tomorrow. Each surface is a channel with its own length, and a job returns a headline plus a body so each surface can use the right one:

| Surface | Budget |
| --- | --- |
| Otter's mood | No words: working, waiting, something ready |
| Speech bubble | A few words |
| Quick view | A short answer |
| Inbox note | A headline and a few lines |
| Panel | As long as it needs |
| Otty window, roomy | Everything at once, and the controls |

### 9. State outlives the process

*Paper: separate compute, state and environment, so agents run in the cloud and reach the Mac through a daemon.*

The truth about a job lives in storage, not in a process, a promise or a context window. Any process can die and the work carries on.

**For Otty:** take the state half now, and leave the cloud half. Jobs live in `otty.db`, step by step. The Mac sleeps, so design for that honestly: pause on sleep, catch up once on wake, and say so. A missed Monday job runs once, not three times. Keep jobs behind an interface, as `ChatStore` and `Provider` are, so compute could move one day if there's a real reason. Otty already separates brain from hands anyway: the brain is an API, the hands are on the Mac.

### 10. Check for progress, not just life

*Paper: an independent Watchdog that checks health and whether tasks are going anywhere.*

Running isn't working, and working isn't doing what was asked. Something outside the work should check all three.

**For Otty:** start with plain code: step limits, time limits, spend limits, the same call repeated, and auto-pause after failures. `MAX_TOOL_ROUNDS` is the seed of this. A model check for drift can come later.

**The supervisor can never widen a limit.** It reads what jobs read, so hostile text can fool it just as it can fool a job. If it could loosen a limit, fooling it would remove a safeguard. If it can only tighten, the worst outcome is a job stopped for no reason. That's the same reason a classifier can only make a decision stricter. The paper's Watchdog can rewrite rules because engineers watch it and have git. Otty's users have neither.

This limits who widens the limits, not how much Otty can do:

| Kind of change | Example | Who can make it |
| --- | --- | --- |
| **How the work gets done** | Restart a stuck job with a new plan, try another search, reword its own instructions | The supervisor |
| **Inside limits the user set** | Share a monthly budget across jobs | The supervisor |
| **Tightening a limit** | Pause, stop, lower a level | The supervisor |
| **Widening a limit** | Raise a budget, allow a site, add a tool or a data source | Only the user, with a card or a setting. The supervisor can suggest it |

**Limits are what let Otty run unattended.** With the worst failure bounded, nobody has to watch each job. And the rule matters more at each stage, as Otty reads more without anyone there.

## What a coding agent gets for free, and Otty doesn't

The paper's setting hides some problems. These are Otty's to solve, and they're what make this harder than a coding agent:

| A coding agent has | Otty has | So |
| --- | --- | --- |
| Git, so mistakes can be undone | No version control over a person's life | Prepare rather than act, and every action needs a confirm or an undo |
| A pull request as a review step | A non-technical user who may not check | Results must be plain, short and honest about uncertainty |
| Interruptions that are part of the job | A pet that can become a nuisance | One attention budget shared by everything unprompted |
| Work data | Private life | Noticing stays local, and "Watching" stays rejected |
| A company paying for tokens | The user's own key | A visible daily budget. The paper's design used 3.8× the cache-read tokens |
| A team, so scaling the Router is a question | One person on one Mac | Skip multi-Router design completely |

**Attention is a budget, not a setting.** Being wrong out loud costs more than being quiet. Everything unprompted shares one small daily allowance, a dismissal should shrink it, and quiet mode always wins. Proactive help stays off until evals show it's rarely wrong.

## The shape to build towards

```
Sources      question · hotkey · timer · wake · job finished · page changed · app switch
   │
Event log    one typed record each, in otty.db
   │
Gate         consent → rules → local judgement → model, only if needed
   │
Dispatcher   plain code: answer now, start a job, pass to its owner, or drop it
   ├───────────────┐
Chat turn        Jobs         own history, locked tools, budget, saved step by step
   │               │
   │           Supervisor     plain code: limits and repeats; never widens a limit
   ├───────────────┘
Attention    quiet mode, daily allowance, confidence
   │
Surfaces     otter's mood · speech bubble · quick view · inbox · Otty window (compact, roomy)
```

A question from the user skips straight to a chat turn, so NFR-1 and NFR-2 are unaffected.

A job's states are kept by code, never by the model: **scheduled → working → waiting for you → done**, with **paused** and **failed** to the side. People see those words in the activity list and inbox.

## Stages

Each stage is useful alone, and Otty takes more initiative at each one. Move up only when the last stage has earned it.

| Stage | Who starts it | Example | Needs |
| --- | --- | --- | --- |
| **0. Reactive** (built) | You, now | Answer this | — |
| **1. Non-blocking** (built) | You, now, and you walk away | Keep going after closing; ask something else meanwhile | Shared tool loop, jobs, Activity, sleep and wake |
| **2. Standing** (built, D-27 to D-110) | You, ahead of time | Ask me later, Watch for me, a plan every Monday | Timer, launch at login, recipes, budgets, once-only checks for tools with side effects. Left: limits set once |
| **3. Noticing** | The Mac, with nothing sent until you tap | Paw-raise on an error dialog | Built: the attention budget (D-97), the good-moment door (D-105), the Accessibility helper (`otty-hands`). Left: the local events themselves |
| **4. Anticipating** (first pieces built, D-105b) | An opted-in source | Prep note before a meeting, a reply drafted | Built: calendar and mail access, private-only runs, Ready for you. Left: evals proving precision |
| **5. Initiating** (first piece built, D-110) | Otty suggests, you agree | Offers a recipe after the third time you ask | D-10 habits, plus everything above |
| **6. Looking after you** (first version built, D-105b) | Otty, inside one permission you gave | A greeting with a focus list; "time for some water" | [Look after me](#look-after-me), plus everything above |

Actions stay separate from initiative. A Stage 5 chore still can't send, pay or delete. The levels in [Otty's chores](BRAINSTORM.md#ottys-chores-safe-proactive-work) decide that.

**How limits widen.** Who decides stays fixed, and how far the limits reach keeps growing, so the user makes a few big decisions and Otty handles the many small ones:

1. A card for every job.
2. Agree to a recipe once, and it runs unattended from then on.
3. Set wider limits, such as a monthly budget or a list of trusted sites, and Otty works freely inside them.
4. Otty suggests widening from its record ("you've approved this 10 times, want me to stop asking?"), and evals show which actions have earned it.

Cards can turn into a habit people click through, which weakens them, so their number should fall quickly through steps 2 and 3.

### Look after me

The first level where Otty speaks up unasked. It greets you with a short priority list for the next few hours, and offers wellbeing and productivity suggestions nobody asked for. It only suggests, so it's a step on the way, not the top. See [Beyond Look after me](#beyond-look-after-me).

**Built 2026-12-24 (D-105b)** in a small form: off until the user says yes, offered once after a week or the first goal or recipe, and one thing a day at most. Code finds every candidate (two things colliding, a meeting with no gap, a stretch, bed, a goal that keeps moving), and the model only picks and words the day's one. **What it still lacks is real use,** which was meant to come first. So it grows no further until milestone 7 shows how often it's welcome.

**One permission, not a recipe per nudge.** Recipes suit jobs you can name in advance, and "remind me about something I didn't think of" can't be one. So wellbeing and productivity suggestions sit under a single **Look after me** permission, offered once and changeable in Settings. (Not in onboarding, as first planned: the first run asks for nothing before it has shown something, D-127.) This is step 3 of "How limits widen": one big decision, with Otty free inside it.

| Inside the permission | Still needs its own yes |
| --- | --- |
| Deciding when a suggestion is worth making, and how to word it | Each connection, and what it may read |
| Using memories, habits and what connections already share | Anything that acts: sending, changing, deleting, paying |
| Choosing when to look again | Spending past the daily limit |

It only ever **suggests**. A suggestion can offer a button, but pressing it is still the user's click. The offer has to say this plainly, including what gets sent to the model and how often, because the user is agreeing before Otty has earned it.

**Who decides what.** The model decides whether something is worth saying and how to say it, so wellbeing needs a prompt rather than rules. Code decides when the model is asked, what it can see, and how often it may speak, because a prompt improves the typical day and only structure bounds the worst one.

**Otty picks its own next look** (not built; [BRAINSTORM, Priorities](BRAINSTORM.md#priorities-2026-12-24)). Each time it thinks, it also says when to look again, which replaces a fixed check and sends far less. Around that:
- Code enforces a shortest gap, a daily cap and a longest gap, so a bad guess or a hostile page can't make it wake every minute, and a failed call can't leave it silent for good.
- Cheap local signals can wake it early, such as the user coming back, or a call ending.
- When the time comes, local checks run first: are they at the Mac, on a call, or in Focus mode? If so, it skips the call and tries later, which costs nothing and sends nothing.
- After sleep, it looks once, and doesn't catch up on what it missed.

**It needs a record of itself.** Each model call starts fresh, so what Otty said, when, and how the user reacted are saved and handed back. Without it, every nudge looks reasonable alone and the day adds up to nagging. Dismissals feed the attention budget.

**Connections are the source of context.** Tasks, calendars and messages live in other apps and services, so Otty needs a general way to connect to them, not a one-off per app. Every connection sits behind one interface, is opted into separately, and starts read-only. Connection content is **private data and outside text at once**: a stranger can write a calendar invite's title. So it's handled as data, never a decision, and a run holding it has no web and no tools with side effects.

This doesn't reopen "Watching". Context comes from connections and local signals the user agreed to, never from sending the screen to a model.

**How connections plug in** (built as D-54; what's next is in BRAINSTORM's [Connections](BRAINSTORM.md#connections-apis-and-mcp-behind-one-door) note). Native adapters for the few that matter most (Google, Apple, Microsoft 365, Slack, Canvas, Notion), and an MCP client for the long tail. Either way a connection's tools get rows in `toolSafety.ts`, its tokens stay in the Keychain, its requests go through the one door out (`net.ts`), and its reads appear in What left your Mac. An MCP server's tool descriptions are outside text too, and a tool that changes after it was approved is asked about again.

**What it stands on.** Built: the shared tool loop, allowed tools in `runTool`, saved jobs, one timer, the policy decision with grants (D-99), the attention budget (D-97), the good-moment check and **Less of this** (D-105), and the event log (D-100).

**Lessons from what shipped:** a job gets no `learn` in its `ToolContext`, so it can't touch memories by default (D-10). Step cards kept their own simple state, since sharing job states would have cost more than it saved (D-11). Long chats make room only once a request is too long; look-ups do it earlier (D-104).

## Beyond Look after me

The stages above measure who starts the work, not how much Otty takes on. By that ladder alone, Otty tops out as a thoughtful assistant that hands everything back. This is where it goes after that. It's long-term, and it all sits behind [the trust ceiling](#the-trust-ceiling).

**The relationship comes first.** The further Otty goes, the more it risks becoming a generic agent with an otter on top. One character that grows with you, knows you and is allowed to tell you the truth is what a big assistant can't easily copy. So every capability here reaches the user through the otter, and any feature that makes Otty feel less like *your* otter is the wrong design, however capable.

**A second ladder: reach.** How far Otty goes on its own, separate from who starts it:

| Reach | What it means | Example |
| --- | --- | --- |
| **Show** | It tells you | Answers, today |
| **Suggest** | It offers | Look after me |
| **Prepare** | It does the work, and stops one tap short | The brief is ready, the reply is drafted, the form is filled in |
| **Do, with undo** | It does it, and says how to reverse it | "Moved your 3pm, tap to reverse" |
| **Act in your name** | It does what can't be taken back | Sending, booking, paying |

Each action climbs separately, and only as its record earns it. **Prepare is the sweet spot:** it gives most of the value of acting, and it has nothing to undo. Acting in your name isn't a goal for now.

**On the screen, the same ladder** (after [Skydive](design/skydive-research.md), 2026-12-22): the paw points (**Show**), Otty presses one control when you say so (**Press it for me**: your click, one action), and much later it finishes the steps left on a card (**Do the rest**). That last one is a new level of reach, so the trust ceiling's rule applies in full.

**Where Otty grows:**
- **Prepared, not done.** You sit down and the work is waiting, one tap from finished.
- **Goals, not tasks.** You say "get my Japan visa sorted" or "conversational Spanish by May", and Otty owns it for weeks: it keeps the plan, tracks deadlines, notices when things stall, and adjusts. Goals outlive any one job, so they have their own saved state (D-110, first version).
- **Understanding you, not only remembering.** It can answer "what did I decide about this last spring?" across years of chats, and spot what you can't see, like overcommitting the week before a deadline. Recall answers the first (D-112); the patterns are next.
- **Honest pushback.** "You said this was your priority, but it's slipped three weeks." Few assistants risk disagreeing with you, so this may be Otty's most distinctive trait. It has to come from warmth, stay rare, and be easy to turn down. It's the attention budget's hardest case, because being wrong here hurts more than being quiet.
- **Tools it builds for you.** Otty notices a repeat and makes a small automation, so over time you have skills nobody else has, learned from how you work. Generated code is the riskiest thing it can run, so it runs sealed off, with no way to chats, files or the web (D-55, D-119).
- **A place, not only a pet.** The roomy window, Home, the Logbook, the Pouch and the calendar are built (D-64 to D-86): one window, compact beside your work or a place to sit down in. The otter stays the most important thing in it.
- **Features you make yourself.** Your own tiles (a saved question, D-56), recipes (a trigger and a fixed set of tools, agreed on a card, D-110), routines you show once (D-123) and small tools (D-55) are all built. The model drafts a feature; code decides what it may touch, and a user's feature never runs code in main. They live on their own host, apart from core: each is a component that reaches only the services it declared, runs sandboxed, and unloads leaving Otty as it was. Otty builds them when you ask (D-55); core features offer services to the host and don't move onto it. See [Build your own feature](BRAINSTORM.md#build-your-own-feature-otty-made-to-measure).
- **Otty's own calendar, and Otties that meet.** A calendar Otty owns is the safest place for "do, with undo", because every change is its own and reversible. Shared later, then multi-person, then your Otty and a friend's find a time together, exchanging free and busy times only, through typed messages. Another Otty is a stranger's words: nothing it sends can widen what yours may do. See [Otty's own calendar](BRAINSTORM.md#ottys-own-calendar-shared-and-multi-person).
- **A phone app, after 1.0.** Otty goes with you, so one relationship spans your devices. An always-on machine at home runs Otty's brain, one for each person in the family, and the Mac and the phone are its faces (D-90).

## What other assistants do (2026-12-23)

The big assistants all started speaking first this autumn. Read on their own pages unless marked.

| Assistant | How it starts things | What keeps it in check | What to learn |
| --- | --- | --- | --- |
| [Google's Gemini agent](https://blog.google/innovation-and-ai/products/gemini-app/new-gemini-agent/) (2026-12-14) | A morning rundown, then "stays quiet unless something is worth the nudge", such as a bill before its late fee | One tap or a spoken yes to send or buy; an activity view with a way to take over | Its [Daily Brief](https://support.google.com/gemini/answer/17077455?hl=en) shows the source of each item, with Helpful, Not helpful and Dismiss |
| [OpenAI's dots](https://openai.com/index/introducing-dots/) (2026-09-29) | Looks into things between chats, with tools that can only read | Acting needs a yes; allow, ask and block rules; changing a password "always stays with you" | Reading and acting are different rights. A page shows what it's working on between chats |
| [xAI's Grok Bot](https://docs.x.ai/grok-bot/initiative) | Offers first: a Suggested routine card with Add and Dismiss | [Ask wins over allow](https://docs.x.ai/grok-bot/approvals-security-and-privacy); text in emails and pages isn't an instruction; background approvals expire after 30 minutes | If you undo something it did, it doesn't do it again. But its check-ins can only be turned off through support, and it can't reverse finished work |
| Claude Duet (read [second-hand](https://memx.app/blog/claude-duet-privacy-what-it-can-see/), **verify**) | A morning brief, then a look at connected apps every few hours | An approval names the action, the place, the words and everyone who gets it | Disconnecting an app keeps what was learned from it. Otty should offer to forget |
| [Siri AI in macOS 27](https://support.apple.com/guide/mac-help/mac88e1mkh19) (beta) | When asked | Apps offer their own actions through App Intents | A door Otty could open: "Ask Otty" from Siri, Spotlight and Shortcuts |

OpenAI is also retiring ChatGPT Pulse, its daily digest, in favour of scheduled tasks (from a search summary, **verify**).

**What the research says about timing** (abstracts read):
- Models are poor at it. In [When Should AI Chime In?](https://arxiv.org/abs/2610.25896), picking the best turn fell from 57.8% to 19.0% once the conversation was live, and nearly half of the attempts came too early. Their reasons were almost always "this is relevant", almost never "should I wait?".
- Being visibly there helps. In [Assistance or Disruption?](https://arxiv.org/abs/2502.18658) (18 people), showing presence and context made proactive help less disruptive.
- Guilt works, and costs trust. A study of [AI companions' goodbyes](https://arxiv.org/abs/2508.19258) found manipulative lines in 37% of 1,200 farewells. They raised engagement up to 14 times, and also the wish to leave.

**What that means for Otty.**
- **Whether it's worth saying and whether now is the moment are two questions.** The model may judge the first. Code answers the second.
- **The line is its own reason.** "Your essay is due Friday" needs no explanation. The source and "less of this" wait behind a click, because explaining every line would be its own annoyance.
- **Undo teaches.** What the user took back isn't done or offered again.
- **Otty earns the next visit, and never guilts anyone into it.** Useful mornings, finished work and a happy hello bring people back. No sad face, plea or streak when it's hidden, quit or ignored.
- **The gap to own:** none of the pages read describes undoing what the assistant did, and all of them work in the maker's cloud. Otty has the ledger, Pause, and a record of what left the Mac.

The ideas are in [BRAINSTORM](BRAINSTORM.md#look-after-me-help-nobody-asked-for).

## The trust ceiling

**Trust is Otty's ceiling, not model ability.** Better models keep arriving. What limits how much Otty can do is how much can safely be undone, how well it can explain itself, and how well it holds up against people trying to misuse it. So trust is one of the largest engineering efforts in Otty, not a layer of safety on top. Rented models improve by themselves, and this has to be built.

**1. Version control for a digital life.** A coding agent has git, and Otty needs something like it for everything it touches:
- **A ledger of every change:** what changed, where, why and what it looked like before, saved before the action runs.
- **Reversible by design:** each action declares how it's undone. Anything that can't be undone can't be done without a click.
- **Time to change your mind:** a delay on things that leave the Mac, like Gmail's undo send, so a mistake can be caught.
- **Rewind:** undo one action, or everything from one job or one day, including what Otty learned from it. *Shipped as D-116, with a ledger row for each change (D-46).*
- **The honest limit:** a sent email stays sent. Connections have to say which of their actions are truly reversible, and the rest stay at Prepare.

**2. Visibility.** The user should never have to wonder:
- **"Why did you do that?"** on anything, following the links from action to job, trigger and the moment they agreed. *Shipped as D-116.*
- **What left the Mac:** a plain record of what was sent, to where, and why. *Shipped as D-31, now a view in the Logbook: built from names and counts, and a request path without a reason won't compile.*
- **What it knows and what it cost,** in everyday words, with honest uncertainty. *The usage meter and D-33's monthly limit are the first half: past the limit, nothing Otty starts by itself runs without a yes.*
- It has to stay readable for someone non-technical. A log nobody can read isn't visibility.

**3. Defending against attacks.** Once Otty reads the world and acts on it, people will try to steer it:
- **Prompt injection** through pages, emails, documents and calendar invites. Outside text stays data, and code tracks which runs have touched it, so what a run may do depends on what it has read.
- **Memory poisoning:** planting a false "fact" that shapes answers for months. D-10's guard is the start, and rewind is the recovery.
- **Leaking data:** the Rule of Two in code, and no private data and outside text in a run with a way out.
- **Tools that turn hostile:** connections and generated automations run with the least they need, in a sandbox.
- **The Mac itself:** signed updates (D-88), and an encrypted `otty.db` (D-101), because a memory of someone's life is worth stealing.
- **Attacking ourselves:** red-team sets in the eval that grow with every feature and every real attack, run before each release.

**4. Autonomy that's earned.** Limits widen from a measured record, not a hunch: how often Otty was right, how often it was undone, per action. A mistake narrows them again. Above it all sits one control that stops everything at once, in reach of anyone.

**The rule:** a new level of reach ships only when its undo, its visibility and its attack tests ship with it, and they're built first.

## What we're not taking

- **Driving the Mac from a live feed of the screen.** Fast tools now do this. It sends everything visible to a third party, and hostile words on the screen or in a call can steer it. Otty finds controls on the Mac and acts one step at a time.
- **An always-open microphone.** Voice comes by a held key, and never answers a card.
- **Cloud compute.** It conflicts with privacy and bring-your-own-key, for a benefit (running while the Mac sleeps) that catch-up on wake partly covers, and a machine of the user's own at home covers fully (ROADMAP, After 1.0).
- **A model in front of every message.** That adds latency and cost, and Otty's inputs are mostly unambiguous.
- **Monitoring other people's conversations.** Fine for a team's agent, wrong for "without ever making you feel watched".
- **A supervisor that can widen its own limits.** See idea 10. Improving how work gets done is fine.
- **Authority that grows as it's handed down.** Agents starting agents is coming (see idea 1): goals, parallel research, and keeping private data and the web in separate runs all need it, and models choose how to split the work. What we're not taking: a child getting a tool, grant or budget its parent lacks, hand-offs as free text with no source attached, agents checking agents as the only safety net, or workers speaking to the user. Models plan and delegate, and code checks each request, sets its limits and passes back typed results. See [BRAINSTORM](BRAINSTORM.md#parked--rejected-with-reasons).
- **Many-to-many subscriptions.** Nothing Otty does needs them. A topic's follow-ups go to its owner (idea 5).
- **Sessionless agents and multiple Routers.** Open research problems that don't apply to one person on one Mac.

## Checklist for every feature

Not every feature needs all of this now, but none should make the direction harder.

1. **Does it block?** Could it keep the conversation busy for more than a few seconds? Then it's a job.
2. **Does it survive?** If the Mac restarts or sleeps halfway, what's left? State goes in `otty.db`.
3. **What starts it?** Could this be written as an event, rather than wired to one button?
4. **Who can trigger it?** Could outside text cause it, or shape what it does?
5. **Is the guarantee in code?** If a safety property depends on a prompt, move it.
6. **Cheapest check first?** Could a rule or local model settle this before a model call?
7. **What does it cost?** In attention as well as tokens. Does it fit the budget, and is that visible?
8. **Can it be seen, stopped and undone?** And can Otty say why it happened?
9. **Does a better model make it better?** Or is it a scaffold to remove later?
10. **Does it strengthen the relationship?** Does it feel like *your* otter did this, or a generic agent?
11. **Could it be misused?** What would an attacker do with it, and is that in the red-team set?
12. **Does it keep the brain apart from the face?** No new electron import outside the shell, plain JSON over channels, folders handed in, a Mac-only ability that can be missing, and one person per brain (D-90).

## Open decisions

- **Does a phone app need the cloud?** Decided 2026-12-23: no. Otty stays local, on hardware the user owns. A home machine runs one brain per person, and the Mac and the phone are its faces ([ROADMAP](ROADMAP.md#built-to-split-one-brain-many-faces-many-otties)). Still open: the private way in from outside, a VPN or a relay that sees only ciphertext.
- **How small should the attention budget start?** It began at one unprompted thing a day, shared by everything (D-97). Whether it may grow when people engage is still open.
- **What does "private" cover for cloud models?** Already open in Otty's chores, and it decides how far Stage 4 can go.
- **How do Otties talk to each other?** A typed protocol with fixed fields (propose, counter, accept, free and busy times), with both people confirming. Inside one home, the home machine passes the messages. Between homes it needs a relay, still to be decided. After 1.0.
