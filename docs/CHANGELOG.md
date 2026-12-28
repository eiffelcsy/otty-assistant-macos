# Otty — Changelog

What has shipped, newest first. The plan for what's next is in [DEVLOG.md](DEVLOG.md). "Shipped" means merged to main: the newest published release is 0.5.0, and 0.6.0 and 0.7.0 were never released.

## Unreleased — the road to 1.0

Everything in [ROADMAP](ROADMAP.md) milestones 1 to 6 that code can do, except Talking with Otty (5.4).

- **Smoother edges.** The sidebar folds and opens in one glide, with its icons moving to their new places instead of jumping. The floating Otty steps aside while the roomy window is in front, and comes back, with anything it was asking, when you switch to another app. The cards on Home no longer cut their own shadows off in a straight line, and icons in menus have room beside their words.
- **Show me around (D-129).** Settings › Show me around is a tour of Otty by Otty: the paw swims to each real control in the window, one at a time, with a sentence on what it’s for, from asking in any app to pausing everything. Press what it points at, or Next. Ten parts, each one can be started on its own, Esc leaves it, and Settings offers to carry on where you stopped. It needs no key and changes nothing. Home offers it after the first run.
- **A window that breaks comes back (D-130).** If a window crashes, hangs for ten seconds or can’t draw its page, Otty writes it down and opens it again with the same chat. After three times in five minutes it stops and says so. Crashes are kept in `crashes.log` beside `otty.log`, masked, and the last three are in Copy diagnostics. Nothing is sent anywhere.
- **No more black box.** Otty is there from the first frame, instead of a black square for the first two seconds wherever it appeared.
- **Your features, opened.** In Settings, Remove, Earlier versions and What it did keep their margins, and the ✕ no longer sits on the button.
- **Finishing touches.** Charts are drawn at the size they’re shown, so their labels can be read, in Otty’s green first, on the card itself, with commas in big numbers and faint gridlines. The permission line at the top always shows all its words. The Pouch and Plans no longer repeat their own names, and when they’re empty they say what to do next, with the buttons to do it. Under an answer there are Copy, Try again and one menu with words, instead of up to seven icons. Events that overlap in the week lie over each other like cards, so a title is no longer broken in the middle of a word.
- **Look after me, and ready for you (D-105b).** Look after me is off until you say yes. Otty asks once, after a week or your first goal or recipe, and then only suggests: two things colliding tomorrow, a meeting with no gap before it, a stretch after three hours, bed when you're well past your usual, and one honest question when a goal step has been put off three times. Everything goes through the same door as before, so there's Why this? and Less of this, and Settings shows what Otty looks at and what it said lately. Home's **Ready for you** card holds what's prepared: a meeting brief, replies drafted to people you've written to, and clashes with two other times. Nothing is saved or moved until you say so, and each is read again first, so a meeting that moved is said rather than acted on.
- **The right moment, and why.** Anything Otty brings up unprompted now goes through one door that waits for a good moment: not while you're away, on a call, in full screen, typing, working beside Otty, on Quiet, paused or late at night. It waits up to three hours, then lets go. The box it shows has a menu with **Why this?** and **Less of this** (twice turns that kind off; Settings can reset it), and deleting what an offer made means it isn't offered again. A chat now remembers that it has read your things or someone else's words, and a search made only of words you typed needs no card. Home shows the next event and what's **Due** from Reminders, Canvas and Otty's look-ups, the morning note names it too, and **Keep my Mac awake while Otty works** holds the Mac awake during a look-up on power.
- **Connections that can change things, your mail, Microsoft 365 and Slack (D-107, D-108, D-111).** Each connection has a “Let Otty add things” switch, off until you turn it on. With it, Otty can add and move events (Google, Apple, Outlook), add and tick off reminders, and add to Notion, each behind a card that shows exactly what will be written, with Undo after. Gmail, Apple Mail and Outlook can be searched and read, and Otty can save drafts; it has no way to send. Slack can be searched and read.
- **Files and folders (D-109, ROADMAP 2.7).** Pick a folder in Settings › Connections, or from the card Otty shows when it needs one, and Otty can find files there by name or by the words inside, read them, and tidy them. Every change in a batch is listed on one card first, a rewritten file shows its words old and new, and Undo (on the answer, Try again or the Logbook) puts it all back, leaving anything you’ve changed since. A folder is “Look only” until you say otherwise. Nothing is ever deleted: it goes to the Trash, and Otty keeps a copy for 30 days.
- **Recipes and goals (D-110).** Ask Otty to do something regularly, or to watch a public page, and it drafts a card: when it runs, what it looks at, where the answer goes and what it costs. Nothing runs until you press Start it, a run gets only what the card listed, and it can’t send, change or open anything. A watched page is only spoken about when it changes, and three misses in a row stop a recipe and say so. Goals keep a short checklist with dates: Otty can look up its own steps on public pages, brings a slipping goal up once, and everything lives in the new Plans screen (⌘7), on Home, and behind Undo.
- Search by meaning (D-112, ROADMAP 2.10). Ask “what did I decide about the sofa?” and Otty looks through your earlier chats, names the chat and date it found, and shows a chip that opens it at that message. When nothing matches, it says so. History’s search box shows up to five more chats under “Close in meaning”. The meaning is worked out on the Mac by `tools/otty-meaning` (Apple NaturalLanguage) and kept in the database beside your chats. It is off with “Remember my chats” off.
- **One way in, and a guide that reads at a glance (D-113, D-114).** ⌥Space now works out what you mean: selected words are asked about, nothing selected draws a box, pressing it again takes the whole screen, and in Finder the selected files are attached. Every screenshot word is “snip”. Guide me numbers the next controls, a step found on your snip is shown cut out of it, and Show me ticks a step when you use the control. Step cards and task lists can be kept in the Pouch, with ticks that last and “Do it with me”. Steps a guide got through are remembered by app and version and offered next time. With the new switch on (off by default), Otty may send one picture of a window to find a button it can’t find by name; it says “about here” and never presses.
- **Corrections join in, and Otty reads what you see (D-115).** What you send while Otty is answering now joins that answer (“Added”) instead of stopping it: a short reply is cut off and started again with your words in mind, a longer one finishes and then answers them. During Guide me, a correction stops the paw, re-plans the steps still to do on the same card and carries on. Otty can also read the words in the window in front, after a card naming the app and window; password fields are never read, and card numbers and one-time codes are hidden. In a browser with nothing selected, the tray has “This window’s text”.
- **Why did you do that, and Rewind (D-116).** Every change and every memory now keeps what led to it: what you asked, what Otty read, and the card or “Always” that said yes. **Why** shows those few steps in the Logbook, the Notebook and under a Noted line or receipt. **Rewind** takes back one change and what came from it, a look-up’s changes, a whole day, everything from an answer on, or a memory and all that was built on it: it lists what can’t be undone first, lets you keep any memory, leaves what you’ve changed since, and is held, not pressed.
- **Documents (D-118).** Otty writes documents you can open and edit as pages. Its changes to yours are shown where they are, to keep or leave. Earlier versions can be brought back, documents go out as Word, PDF, Markdown or a copy, and they sit in the Pouch.
- **Office files, scans and long documents (D-117).** Otty now reads Excel workbooks (formulas and their values), PowerPoint decks (slides, tables, chart numbers, notes) and the previews inside Pages, Numbers and Keynote files. Scanned PDF pages are read on the Mac. A file too long to send whole is no longer cut: Otty sends its outline and first pages, keeps the rest in memory for that chat, and looks things up with `read_file`, citing pages. Every new kind of text is masked for keys first, and Word and PDF text is masked now too.
- **Slides (D-118b).** Otty makes slide decks you can open and edit on the slide itself, in four calm themes, with charts filled from your own table. Its changes are kept or left slide by slide. Decks can be presented, saved as PowerPoint (with charts you can still edit) or PDF, and they sit in the Pouch. A deck in an answer can be opened to edit.
- **Sheets (D-118c).** Otty makes spreadsheets you can open and edit in its own grid. Formulas are worked out by Otty’s code, never by the model, and a number that isn’t from your data is marked. Excel and CSV files attached to a chat open as sheets, and sheets go out as Excel (with live formulas), CSV, PDF or a copy.
- **Long work that keeps its room, checks itself, and can go deep (D-104).** A long look-up now shortens the pages it read earlier to a line of what each told it, so reading thirty long ones no longer runs out of room; asking for the same page or search again is answered from what it has, and it writes up when nothing new is turning up. Before a report says done, Otty works its sums again and checks that each linked page really holds what's said about it. It gets one go at putting things right, and what still doesn't hold is listed under “Couldn’t confirm”. An answer from web pages whose own sum is wrong gets a short note under it. Ask for thorough research and Otty takes a deep look: about 40 pages in up to half an hour, several parts at once, with what it couldn't find and a list of the sources it actually read and linked.
- **Questions over your tables (D-119).** For questions a sum or a chart can’t answer (totals by month from a messy CSV, who’s missing, the top five), Otty now writes a few lines of code and runs them sealed off: no files, no internet, nothing but the tables in that chat that it names. The answer says “Worked it out from sales.csv”, tapping that copies the result, and **How this was worked out** shows the code. Code that loops or grows too big is stopped, and Otty carries on. The same sealed runner is ready for your own features later.
- **Pictures, posters and one-pagers (D-120).** Ask Otty for a picture and it asks a service you pick (OpenAI, Google Gemini or your own address; off until then) and shows it under the answer, saying who made it, with Copy, Save, Keep, Open big and “Change it…”. With nobody set up it offers the choice instead of a dead end, and with a model on this Mac it says nothing goes online. Ask for a poster or a one-page explainer and Otty writes a `page` block, cleaned and then drawn only by the hidden window (no scripts, no network), saved as a picture or a real PDF.
- **The Pouch holds everything (D-121, ROADMAP 4.10).** Keep a table or a whole answer as well as charts, drawings, pages, pictures and checklists. Drag a stone or a card's picture out of Otty and it's a real file (picture, Excel, Word or checklist), or use Save as a file…. Ask Otty about a kept thing in a new chat. A kept chart, diagram, table or answer that came from a look-up can be looked up again, with the new version beside the old one. Find searches the words inside, and one menu shows a single kind.
- **Writing that sounds right, and a phrasebook (D-122, ROADMAP 4.11 and 5.6).** “Change how it sounds” rewrites highlighted or typed writing to be shorter, warmer, firmer, more formal or plainer. The changes are marked by Otty’s own comparison, each with a reason, and each can be left as you had it. Fixes you take more than once are listed under Writing in the Notebook. A word explained or looked up can be saved to a phrasebook and practised, a few at a time, with no score and no streak.
- **Teach Otty a routine (D-123).** Press Start and click through a task: Otty notes which controls you clicked, never what you type, and shows the steps for you to rename, reorder and Save. A saved routine lives in Plans, can be asked for in a chat, and plays as a step card with Show me, Guide me and “Do the next step”, one press of yours for one control.
- **Your features (D-55).** Ask Otty for a small tool (a pomodoro timer, a habit tracker, flashcards from a table) and it builds one. You try it in a preview card in the chat, then **Add it**. It gets its own page under “Made for you” and can sit on Home, keep notes, run timers that remind you when the window is closed, or ask Otty a short question. It runs sealed off: it can’t see your chats, files or the web. **Settings › Your features** turns one off, changes it, goes back a version, shows what it did, or removes it with everything it kept. One that keeps breaking turns itself off.
- **Otty’s den (D-124, ROADMAP 5.3).** A new place (⌘8, or a right-click on Otty on Home): the cove close to the water, with Otty to pat, feed and play fetch with. Real help puts a snack in the basket (one of each kind a day, at most five a day and five waiting). Fourteen keepsakes, shells and sea glass drawn in code, mark first times; Our story lists their dates, finished goals and anniversaries, with this month’s growing numbers. One to three little promises a day, fresh each morning with no history of misses. Nothing decays, nothing calls a model, and Settings › You can switch it off or start it again.
- **Otty moves more smoothly and the cove is livelier (D-103).** Resting, Otty now draws 30 frames a second (was 10) and every frame while he swims, gestures or looks around. Nothing draws with the screen locked or the Mac asleep, and the hidden pool stops too. In the cove, the layers part with the pointer, a soft band of light crosses the water (the moon’s at night), visitors differ by the hour (a falling leaf is new) and move smoothly. Otty waves the first time he’s seen each day, tilts his head as you start typing, dips under when you send a question, and swims out of the cove and back as you change screens. `npm run perf` measures his CPU and memory in each state.
- **Easier to read on the water.** Home's cards are frosted glass again, so their links and small words read on the water at every hour. The app's name over the message box and the shortcut in the greeting now read there too, and a key the service refuses is explained where you're typing it.
- Measured on an Apple M4 (one core = 100%), with nobody at it: resting 11%, perched 9%, swimming 15%, Home 20–23%. With someone using the Mac the same build read about twice that or more (Home up to 56%): macOS runs the same work at a third of the clock then, and moving the pointer kept Otty at full rate. Otty now rests at 24 frames a second, follows the pointer and swims at about 30, and the pool slows down while the panel is in front, so Home does about a third less work. Hidden, locked and asleep read 0–0.3%, down from 0.6–0.8%, once Rive stopped polling for game controllers (`shouldDisableGamepad`). Memory 540–770 MB, now counted as Activity Monitor does.
- **The first run, one name for each thing (D-127).** A new person now meets Otty on the cove, takes the words off a painted poster without any key, then connects a model in three numbered steps (a key copied on DeepSeek’s page is offered with one press on the way back), switches on Accessibility with a drawing of the exact switch, and practises the shortcut until Otty cheers. Every step can be left for later, Return is the main button, Back is always there, and a relaunch carries on at the same step. The language question is gone. Every word was gone through again against one glossary that a test now holds: snip, look-up, Notebook, Logbook, key, service, chat; counts agree (“4 need you”); no “please” or “AI service”. The UX review is finished and its rule is part of DESIGN’s polish bar.
- **繁體中文 throughout (D-125).** Every screen, menu, dialog, notification, card, message and error is in Traditional Chinese (Hong Kong), on one glossary, with dates written the local way. It follows the Mac, or what you pick in Settings › You. Find a setting takes Chinese or English words. A check opens every preview scene in Chinese and fails on English left behind, words cut off or sideways scroll.
- **Your data is locked, and it goes with you (D-101).** `otty.db` is encrypted with a key your Mac’s Keychain holds, and a database from an older Otty is moved over at the first launch. Settings › Privacy › Your data backs everything up to one file locked with a passphrase, restores it (also on a new Mac), and exports chats, notes, documents, calendar and Pouch as files other apps open. If the Keychain won’t open the saved chats, Otty says so and leaves them as they are.
- **Several things at once (D-100).** Up to three look-ups now run side by side, and a big one can split into up to three parts that are read at once and end in one report. Underneath there is one kind of run: an event log says what happened and what caused it, each request's tokens are noted (read from cache, written to it, paid in full), one timer serves everything that happens by the clock, and a run can be given only the user's own calendar, reminders and Canvas with no way to send anything out.
- **Otty’s brain is a process of its own (D-90 stages 2, 4 and 6a).** Chats, look-ups, the stores and every request to the network run in `brain.js`, which the Mac side forks at launch and reaches over one port; the Mac keeps the windows, the Keychain, `settings.json`, the programs it runs and the log. If the brain stops it's started again: the chat comes back, a lost answer says so and can be tried again, and look-ups carry on. After three restarts in five minutes Otty says it had to stop and offers to reopen. Nothing else looks different.
- **It also runs without a Mac.** Otty’s brain now runs on plain Node with no Mac (D-90 stage 5): `npm run build:node` gives `out-node/otty.js`, which asks a question, runs a look-up or restores a backup, with keys from the environment only and the database encrypted. CI’s Linux job builds it and runs it against a fake model.
- **A Best model, and the eval says what it cost (D-102, D-25).** Settings › Connection › For harder work takes an optional second model: look-ups and real problems go to it, everything else stays on the usual one, and with none chosen an ordinary request is byte for byte what it was. The eval now shows requests, rounds, cached and uncached tokens, cache rate and cost beside each score. The attack tests run weekly against the baseline and open one issue on a drop, dependencies are scanned, and `tools/head-to-head/` holds the forty tasks, Otty's runner and a blind ballot.
- **Nothing lost quietly.** When a chat can't be saved, such as on a full disk, the panel says so, and the whole chat is saved with the next message. An explanation that never arrives says so instead of thinking for good.
- Small fixes: sorting a sheet by a column of words keeps its header on top, short calendar events show their names, buttons and rows line up, and every scene holds at the smallest window with the largest text.

## 0.7.0 — Otty out on the desktop, showing you where to click, and updating itself (2026-12-23)

- **Refresh Otty always brings the chat back.** On a slow Mac the reloaded window could miss it and show an empty chat. The chat was never lost, only not shown.
- **The calendar's week opens at the right hour after Month.** Going from Month to Week could open it a little too low, or hide an event earlier than 07:00. It now waits for that week's events before it scrolls.
- **Always for this site (D-99).** The second time Otty asks to read or open a page on the same site, the card offers **Always for this site**. After that it doesn't ask there, in chats or look-ups. It covers one site and one action, only over https. It never counts when an answer already holds something private and words from the web, and Otty never opens a page in your browser by itself after reading one. Settings › Privacy lists your sites, each with **Ask again**. Underneath, whether a tool may go ahead is now decided in one place.
- **Guide me (D-94).** When a card has two or more steps Otty can point at, **Guide me** walks you through them: the paw goes to the first control, and once you've used it the step ticks itself and the paw swims to the next. You do every step; Otty never presses while it guides. It follows a window you scroll or move, and ends when you press Stop or Esc, or go to another app. It notices only that you used the control, never what you typed. Otty's own window now moves aside when it covers the control.
- **Easier to read, hear and reach.** Settings › You › **Text size** (or **⌘+**, **⌘−**, **⌘0**) makes the words in Otty's windows larger. When the pool asks you something, the menu bar has the same question and answers, so it can be answered without the mouse. VoiceOver names every screen and can press the floating otter. With Reduce motion on, Otty stays in his pool; until now his window still moved about. Empty calendars scroll from the keyboard.
- **Talk to Otty (D-98).** Hold **⌃⌥T** and talk. When you let go, your words are in the message box, for you to check and send. Your Mac turns your voice into words by itself: the sound is never saved and never leaves it. Otty only listens while the keys are down, for a minute at most, and a voice can't send a question or press Allow. Settings › Shortcuts changes the keys and picks English or 廣東話. If your Mac hasn't got that language yet, Otty says how to add it.
- **Deadline nudge (D-97).** Settings › You › **Deadline nudge**: the day before, or 2 or 3 days before. When something's due on Canvas and not handed in, the pool brings it up once, says when you're free before it, and offers to put that time on Otty's calendar. No AI request: Otty reads Canvas and your calendars, and What left your Mac shows it.
  - **It can't become a nuisance.** Everything Otty brings up unprompted now shares one budget: one thing a day at most, and each **Not now** doubles the wait, up to eight days. Nothing while Otty is paused, on Quiet, or working beside you.
- **Work beside me (D-96).** In Otty's menu, **Work beside me** for 25 or 50 minutes. Otty gets on with its own work next to yours and says nothing by itself. At the end the pool asks **How did it go?**; your answer goes on Otty's calendar, so it shows in Today. Not now, or stopping early, keeps nothing. Pausing everything ends it. No AI request is made. If the floating otter is hidden, macOS tells you the time is up instead.
- **Press it for me (D-94).** Once Show me has found a control, the step offers **Press it for me**. Otty finds that same control again and presses it, without moving your pointer, and the Logbook says what was pressed. If the button changed in between, or it's a password field, Otty doesn't press it. A control whose words sound final ("Reset", "Send", "Buy", "Submit") asks **Sure?** first. One press for one click, always.
- **Show me works in more apps (D-94, stage 2).** When an app doesn't name its own buttons, Otty reads the words in its front window, on your Mac, and points at the right ones; the picture is deleted at once and never sent. It needs Screen Recording. If the same words are there twice and nothing tells them apart, Otty says so instead of guessing. The red warning ring now goes by what the control calls itself, so a page or a wrong label can't lead the paw past it. And when you ask how to do something, Otty knows which version of the app you have and looks up its maker's help before writing the steps.
- **Show me (D-94, stage 1).** A step that presses a button, switch, tab or menu item now has **Show me**. Press it and Otty's painted paw dives from the pool and swims an arc to that control in the real app, taps it, and water rings spread round it while Otty says the step in a speech box under the paw. Esc puts the paw away; you press it yourself, and Otty never clicks. A menu step points at the menu to open first, then at the item once it's open, with its shortcut. A control that can't be taken back (Empty Trash, Delete) rings in red with "Careful:". When Otty can't spot it, the step says so and where it might be. It reads the app's Accessibility tree through a new helper, `otty-hands`, so nothing leaves the Mac.
- **Morning note (D-93).** Choose a time in Settings › You › Morning note, and each morning Otty plans your day with you, as a chat of its own: **What matters today** (up to three things, most important first, each with why), the free time or event it rests on, and a first step small enough to start, with **Start the first one** putting it on Otty's calendar. It plans from your calendars, the free time between events, your look-ups, what waits for your OK and what Otty knows about you. Times and events are always copied from your calendar by Otty's code: the plan cites them, and anything citing something Otty doesn't have, writing a time of its own or carrying a web address is dropped. Home shows the note at the top, and the pool says it's ready. A quiet day with nothing known, a month past its limit, or a failed request gets the day's list instead, with no model call. Pause everything skips the day. Off until you choose a time.
- **Tiny first step (D-92).** Say "I can't start the essay" or "I keep putting it off", and Otty answers with three to seven small steps, the first under five minutes. **Start the first one · N min** puts that step on Otty's calendar from now, with Undo.
- **Otty speaks (D-91).** When a chat isn't open, the pool says short lines over the floating otter: "Copied!", "Reminder set: …", "Added “Dentist” to your calendar", "I finished looking into …", or a habit it noticed. They fade after a few seconds and never cover a question. **Let Otty say short things** (Settings › You) turns them off.
- **The first minute.** Onboarding has a practice step: highlight a line on Otty's own page, press your hotkey, and get a real answer, right there. Onboarding now asks only for Accessibility; Screen Recording is asked the first time you take a snip, with a card that says why, and the health banner only mentions it once it's been asked.
- For development: the IPC table is one typed schema (`src/shared/api.ts`, D-90 stage 3): the preload is built from it, `OttyApi` is checked against it at compile time, and an argument or reply that isn't plain JSON is refused. `ChatSession` is split into `src/core/chat/` (turns, background calls, offers, rewind) and imports no electron (D-90 stage 1, `noElectron.test.ts`); step buttons reach the Mac through `MacHands.act`, files' pure registry is `files/registry.ts`, and the store takes its folder from the shell (`setDataFolder`, the first piece of stage 2).
- **Steadier when things go wrong.**
  - **Try again** and **Edit question** after a failed or stopped answer now act on that question. They used to take back the one before it.
  - **Stop** no longer waits for a slow page, and a connection that drops halfway through an answer is called that, so background look-ups try again by themselves.
  - Settings and keys survive a crash or a full disk while they're being saved, and a damaged settings file is kept as `settings.damaged.json`. If Otty's database can't be opened, the panel says so. A full disk no longer freezes Otty when a look-up is waiting.
  - Otty and the pool come back when their display is unplugged.
  - Web pages in GBK, Big5 and other older charsets read properly.
  - A tool from a connection of your own can't drop its confirm card by calling itself read-only later, a step's or look-up's own words never make an address count as known, and a menu step never clicks twice.
- **Otty is alive, and out on the desktop (D-95).** Otty is one full-body otter now, not a set of pictures: he breathes, blinks, looks at your pointer, and shows how he feels, in the pool, the cove and the panel. Tickle him and he laughs.
  - **Desktop pet.** Otty swims about your screen, sits on the edge of a window, and moves aside when you click or drag. He goes back to his pool when you pause everything or something needs your OK. Settings › You & Otty has **Roam screen** (on by default), **Stay in pool** and **Quiet**, and the menu has **Send Otty back to the pool**.
  - **Peek while I type** is off until you turn it on. Otty sees where windows, the pointer and the text cursor are, never what you type.
  - **Measured, and two bugs fixed.** Hidden windows kept animating Otty at full speed for nobody; fixed. At rest, he now costs about 13–14% of a core, down from 35–46%, measured honestly for the first time (an earlier number undercounted by the Mac's core count). Still more than the app has ever spent before: the art file still carries its tool's splash screen, and whether this much battery is worth it is worth a real decision.
- **Long work stays in its chat (D-87, Spec 14).** A look-up you start in a chat now lives there. Under the answer that started it, a card shows its title, "Page 3 of about 6" and a row of steps; its ⋯ menu adds a note, stops it, or shows it in the Logbook. When it comes across a page it hasn't seen, the card asks **Read this page?** right there, and your answer stays on the card as a receipt. Scroll away and a strip over the message box keeps it in sight. When it's done, the card folds to one line and the report arrives at the end of the same chat, so you can ask about it straight away. A look-up whose chat you've forgotten still gets a chat of its own, and repeating ones still report in their own chats.
  - **Asked once, from the pool.** If no window shows that chat, Otty asks from a small speech box over the pool, without taking the focus: **Read it**, **Skip**, **Not now**, or open the chat. Clicking the pool while something needs you opens the chat at its card. The Logbook and Home's Needs you open the chat too, instead of asking a second time.
  - **Reports are docs.** A look-up's report is a few short lines and then a doc: a card with its title, how many sources it used and how long it takes to read, a preview, **Read it all** in the viewer, **Copy**, **Save PDF** and **Keep**. Kept docs go in the Pouch like drawings.
- **Back to the end of a chat.** Scroll down by hand in a chat you'd scrolled up in, and a small ↓ button appears above the message box; click it to glide to the latest words. It fades once you stop scrolling or scroll up, and stays while you hover it. While an answer is still coming in, **New text** takes its place, as before.
- **The calendar shows when it's still reading (D-89).** While a connected calendar (Apple, Google or your own) hasn't answered, the Calendar says "Reading your calendars…" and shows placeholders: a tinted column per day in the week, rows in the list, a chip per day in the month. They step twice and then hold still. It no longer says "Nothing this week" before it knows, and a quick or cached read never flickers. Everything still appears together once every calendar has answered.
- **Otty updates itself (D-88).** An installed Otty checks GitHub for a newer version a minute after it starts and every six hours, downloads it quietly, says so in a notification, and installs it the next time Otty quits. **Restart to update Otty** in the menu bar (and the Otty menu) does it now; **Check for updates…** asks right away. With a local model (nothing may leave the Mac) it never checks. Updates install only when they're signed with Otty's own certificate, the same one as the copy running, which also keeps macOS's permissions across updates. Still not notarized: the first install still needs **Open Anyway**.
- Docs (2026-12-22): research on OpenAI's Skydive (`docs/design/skydive-research.md`) and what Otty takes from it, a new order of work, and a pass over every doc.
- Docs: a plan for running Otty's brain apart from its windows, in stages that ride along with features, so an always-on box at home can run it and the Mac and a phone are its faces (D-90, planned; its four rules apply to every feature now). A docs pass brought README, REQUIREMENTS, DEVLOG, LAUNCH_READINESS and AUTONOMY up to date, and BRAINSTORM has a new round of ideas from research into what people want from, and pay for in, a personal AI.
- For development: CI asks for fewer Macs, which are scarce. Lint, types, unit tests and the build run on Linux; screens (one job, three at a time) and smoke (three jobs) run once per change, on a PR into main, and nightly on main. Docs-only and stacked PRs skip both. Dependabot groups routine updates into one PR. A `v*` tag now signs, builds the update zips and feeds, and **publishes** the release (a tag with a dash is a prerelease).

## 0.6.2 — Quiet chrome, Home widgets and a livelier pool (2026-11-27)

- **Quieter buttons (D-85).** Under an answer, Copy (⇧⌘C), Try again (⌘R), Edit question and the rest are small icons whose tooltips name them and their keys. Shorter, Simpler and In more detail live in **Try another way** (the sliders). Drawing cards, the Noted line, a sent picture's Pick up text and the Logbook's Undo follow suit, and Otty has its own icons where Flaticon had none (the Notebook, the Pouch, the Logbook, looking into something).
- **Home widgets (D-86).** Home shows Today's calendar by default, plus Today, Looking after and My tiles, each switched on or off from **Customise** at the end of Home. Needs you and What left your Mac always show when they have something.
- **The chat list's selection bar fits any width.** Select all and Forget are icons beside the clear button, so the bar no longer runs off the side.
- **Otty paddles properly while working.** The pool showed two Otties at once (four hind legs and two tails); now one pose shows at a time, in a four-beat kick with a new painted pose.
- **Otty sleeps like a cartoon otter.** Dozing, he breathes slowly and a snot bubble swells and shrinks at his nostril; hover and it pops, and he wakes happily surprised (a new painted face).
- **Show the language switch** (Settings › You, under Help in my own language) turns the EN / 中 switch in the message box on or off by hand. Left alone, it still appears once Otty has answered in your language.
- In the cove, the ripple now spreads under Otty's above-water part, as in the pool, instead of covering him.
- **Clearer help when snips only show the wallpaper.** The notice names macOS's "Screen & System Audio Recording" list (the top one), explains removing and re-adding Otty when it already looks switched on, and has a **Reopen Otty** button. Onboarding's tip says the same.
- Docs: the first run and the time to "oh wow" (`docs/FIRST_RUN.md`), and Spec 14, long work staying in its chat (D-87, planned). Animations now start at their smoothest and step down only as far as measurement needs.

## 0.6.1 — Feeding Otty again, steadier calendar drags and Refresh Otty (2026-11-27)

- **Feeding Otty works in the pool.** Drag a file or some words over the pool and Otty opens its mouth wide; drop them and it takes one big bite. It shows even while Otty's busy, and no longer flickers as the drag crosses Otty.
- **Dragging an event in the week is steadier.** It follows the pointer from where you grabbed it, moves to another day without dropping out of your hand, and never opens a card or starts a new event when you let go. Events it lands beside glide aside to make room.
- **Refresh Otty**, in the floating Otty's right-click menu and the menu bar icon, reloads Otty's windows if something looks stuck. The chat, its answer, what you were typing and the screen you were on all stay.
- **The top bar keeps its colour when you scroll.** What's underneath fades away just below it instead of the bar darkening, on Home and every other screen.
- **The Logbook's days are proper section headers.** Stuck to the top, a day runs the full width of the Logbook in the page's own glass, with a hairline under it, instead of a fading band.
- The calendar's day names no longer reach over the hours column, and the hours fade out as they scroll up past it.
- For development: `npm run smoke -- --changed` (and the verify kit's `full` tier) runs only the smoke specs a change needs, from the map in `tools/smoke/affected.mjs`, so a local run is minutes, not a quarter of an hour. CI's smoke job still runs every spec, now with room to finish.

## 0.6.0 — The cove, a calendar of its own, connections and the Logbook (2026-11-27)

### Calendar month, and a round of polish (2026-11-27)

- **The calendar has a month view.** Switch between Week (List when narrow) and Month in the header; ⌘← and ⌘→ move a month. Each day shows its events, or a dot per event when the window is narrow, and a day's number opens its week.
- The calendar keeps the page's margins in every width: more room around the header and the day names, and the narrow list is styled like the rest of Otty.
- The Logbook's day names are quiet section labels now, with glass only while one is stuck to the top.
- **New chat in the chat list works again** in the roomy window, and the whole top bar of the floating window drags it, not only the space beside its menu.
- Otty's painted ripple spreads smoothly, like the rings on the water, and the glints are gone.

### A cove with life (D-84, 2026-11-26)

- **The cove has visitors now,** small, rare and brief: a dragonfly darting over the water, birds crossing the sky, fireflies blinking by the reeds after golden hour, a fish ring on the water, or a breath of wind through the reeds. Each fits its time of day and is gone in a few seconds.
- **A leaf floats by the lily pads** and drifts a little with each gust.
- Visits never cover the words, never come two at once, and stop when Otty's hidden or Reduce motion is on.
- In the pool and the cove Otty now floats a little higher, and the water's surface stays still while he bobs.

### Otty in the water (D-83, 2026-11-26)

- **Otty floats in the water now, not on it,** in the floating pool and in the cove on Home. A soft painted line of foam wraps where he meets the surface, his belly and paws show faintly through the water, and a little shadow sits beneath him.
- **Painted ripples.** Hovering over the pool, or pressing Otty in the cove, sends a ring of painted ripples across the surface. They go over what's underwater and behind what's above it, like real water.
- **Sun on the water.** Glints sparkle by Otty and twinkle with each ripple.
- **He bobs now and then:** every minute or so in the pool, a tiny dip with a ripple.
- In the pool Otty is a little bigger and sits lower, centred, with his waterline across the middle.
- New painted art in Otty's style: the foam line, the ripple and the glints.

### The pool (D-82, Spec 13, 2026-11-26)

- **The floating otter is now a little pool** of the cove's water at the hour, with Otty floating on his back in it. It's still a picture while it rests.
- **It shows one thing at a time:** Otty paddles while he's looking into something or answering, the rim turns straw when something needs you, a piece of sea glass sits on the water when there's an answer, and Pause turns the water still and grey. He dozes off with three z's after a quiet while.
- Hovering gives one bob and one ring. Dropping a file swells the pool and lights its rim green.

### Help and feedback, and a free shortcut when yours is taken (D-79, D-80, 2026-11-26)

- **How do I…** in Settings › Help: short answers for asking about a highlight, a snip or the whole screen, stopping Otty, seeing what left your Mac, connecting your apps and keeping things, with your own shortcuts in the words.
- **Send feedback** from Settings › Help. Your note goes in a ready-made email (or onto the clipboard). Attaching the last day's log is your choice, and the whole note is shown before anything is copied. **Open the log folder** is there too.
- **Privacy names every place a look-up can go**: your service's own search, Wikipedia and DuckDuckGo, and the page's own site.
- **A free shortcut, offered.** When another app already has a shortcut you pick, Otty says which one is free, and "Use it" sets it. The Home banner names the free one too.

### Long chats don't break (D-78, 2026-11-26)

- **A long chat carries on instead of failing.** When a chat or a background look grows too long for the model, Otty sets aside old page reads, pictures and long pasted text, keeps your last two questions whole, and tries again once. The answer shows "Made room in this chat".
- What's set aside is replaced by a plain note written by Otty, never a summary by the model, so nothing anyone else wrote turns into Otty's own words. A background look keeps every step it saved; only what it sends is shorter.
- After room is made, re-reading a page whose address was only in a set-aside read asks first, as for any address Otty doesn't know.
- "Too long" is now recognised from DeepSeek and OpenAI-style services too, not only from Claude.

### The Pouch (D-77, Spec 12, 2026-11-26)

- **Everything you keep, in one place** (⌘6). Charts, diagrams and slides you kept from answers sit on a wall, each shown as itself. Open one big, or jump back to the chat it came from.
- **Shelves and search.** Give a kept thing a shelf like "Recipes" from its card, or find it by its name, its kind, its shelf or its chat.
- **Kept means kept.** A kept thing stays when you delete its chat ("From a deleted chat"), when chats get old, and when you Forget all chats. Put back takes it out, with an Undo. Settings › Privacy has its own "Forget my Pouch".
- The calendar's event card is solid now, like a menu, so the week behind it never shows through its words.

### Otty's calendar (D-73, Spec 11, 2026-11-26)

- **A calendar of Otty's own** (⌘5): your week on a grid, or the next seven days as a list in a small window. Add an event with Add or by clicking a free slot, change it in its card, drag it to move it, or delete it with an Undo.
- **Your connected calendars sit beside it**, read-only, so the week shows everything. Apple and Google events open with "Change it there".
- **Ask Otty to plan.** "Block two hours for my essay on Thursday afternoon" shows "Add this to your calendar?" first. Events Otty adds carry a little paw, and Undo in the Logbook takes them away.
- **Otty knows your week.** Questions like "when am I free tomorrow?" now read Otty's own calendar too, even with nothing connected.
- **Home's Today** shows today's events alongside what Otty looked into.
- Your calendar stays on this Mac and is kept even when "Remember my chats" is off.

### Connections: your calendar, Canvas, Notion and your own (D-54, Spec 10, 2026-11-26)

- **Otty can read your other apps when you ask.** Settings › Connections connects **Apple Calendar and Reminders** (on this Mac, including Google calendars you've added to Calendar), **Google Calendar** (sign in in the browser), **Canvas** and **Notion** (paste a token). Then "what's on tomorrow?", "when am I free on Thursday?", "what's due this week?" or "what did I write about kelp?" just work.
- **Add your own connection.** Any app that gives you a connection address (MCP) can be added by its address, with no sign-in, a key, or a sign-in in the browser. Its tools arrive **off**; you turn on the ones Otty may use. A tool that changes something always asks first ("Let Linear do this?").
- **Or ask in a chat.** "Connect my Canvas" or "add Linear as a connection" gives you a card with the form already filled in. Keys go in the card's own field, straight to Otty, never into the chat.
- **Nothing changes behind your back.** Turning a tool on locks in what it does. If the app changes it later, Otty turns it off and marks it **Changed** until you look. Keys live in your Mac's Keychain, and Hold to disconnect forgets them (and signs out at Google).
- **Read-only, visible and contained.** Built-in connections only read. What they return counts as your own data and someone else's words at once, so a web search after it shows its words first. Every read shows in What left your Mac. Background look-ups never use connections, and with a model on this Mac only Apple Calendar is offered.

### Flow and room: one move between screens, sidebars you can size, pages with margins (D-76, Spec 09, 2026-11-22)

- **Home and the empty chat feel like one place.** Going between them nothing fades: the chat list slides open from the left and Otty, the greeting, the Try asking card and the message box ride over with it, only the words that differ changing.
- **Headers arrive with their page.** Leaving the cove for the Logbook, Settings or a chat, the header rises with the glass sheet it sits on instead of showing first over the moving painting.
- **Size the sidebar and the chat list by their edges.** Drag them wider or narrower; pull the sidebar past its line and it folds to icons, pull the list past its line and it hides, both as you drag and back again if you change your mind. Otty remembers the sizes.
- **A sidebar button beside the traffic lights** (or ⌃⌘S) folds both sides away for more room, and brings back whatever is hidden.
- **The traffic lights stay put** when the window expands or leaves full screen.
- **Pages have room to breathe.** Settings, the Notebook and the Logbook read in a centred column with a proper margin from the sidebar, wider as the window grows.
- **Otty's own checkbox**: a soft rounded square that fills with meadow green and draws its tick, in the chat list and the Try again card.

### One cove: the whole app in the cove's language (D-75, Spec 08, 2026-11-21)

- **Every screen is in Otty's place now, not just Home.** The Quick view, Pick up text and the picture viewer sit on the hour's **mist**: paper with a little of the painting in it, cooler by day, warmer at golden hour, deeper in dark mode.
- **The cove shows through every header**, under the same glass Home's header frosts to, so you always see what hour Otty's in. The hard cyan strip over a chat with content is gone.
- **A frosted sidebar.** The sidebar and chat list are frosted glass over a soft blur of the hour's painting, like a Mac sidebar over the desktop but in Otty's colours: cool by day, amber at golden hour, deep blue at night. The blur is painted ahead of time, so it costs nothing to show.
- **The camera moves through Otty's world.** Leaving Home, the camera tilts up from the cove into the hour's sky: the water falls away with Otty riding it, and Settings, the Logbook, the Notebook and chats surface on a sheet of glass over the sky (soft blue by day, rose and apricot at golden hour, stars at night). Coming back, it tilts down to the cove, Otty riding the water home before the greeting appears. Headers on the sky are clear, as on Home, and frost only when the page scrolls under them. Beside the chat list, the empty chat shows the same painting as Home, with Otty and the cards moved over, instead of a squeezed one. Four new sky paintings, painted from each hour's cove and joined to it without a seam.
- **One kind of card.** Cards, settings groups, Logbook boxes, the message box and fields share the cove's glass edge (a lit rim and a soft lift) and Home's rounder corners; menus and popovers are solid glass. No more beige boxes inside answers: code and table heads take the page's tint.
- **The welcome starts in the cove**, with Otty floating in the water under "Hi! I'm Otty" and each step's choices on glass.
- Text roles are the cove's darker values everywhere, and a rule test checks every one on every mist and on the glass over it, in both themes.

### Forget several chats, see a snip big, a quieter header (2026-11-21)

- **Forgetting a chat asks first**, and the chat list can select several at once, like a mail inbox: tick chats (or Select all) and Forget them together, behind one confirm.
- **Click a screenshot in a chat to see it big**, in the same window as Show big for drawings.
- **The compact header's screen menu matches the buttons beside it**: the screen's icon and name in the same quiet style, instead of the otter and a bold title. The Logbook button there is gone, since the menu has it; a dot on the menu says when something needs you.
- **No shortcut tooltips on the roomy sidebar**, which already shows each name. The icon-only rail still names each button.
- **Otty is a little brighter at night** in the cove.

### The cove keeps the hour, a smoother Expand, a calmer click (2026-11-21)

- **Dark glass you can see through:** a lighter frost (6 px blur, the painting's own colour) and a tint close to the moving panel's look, so the cove shows through instead of grey. Both glasses are now held to 3.5:1 contrast instead of 4.5:1, so light glass is thinner too (day 17% white, from 46%).
- **Fixed: the floating panel could ignore clicks after Shrink**, letting them through to the app behind. The move no longer switches the window's click-through.
- **Fixed: with Reduce transparency or Increase contrast in dark mode by day, the greeting sat on a dark disc** in dark words. Its solid halo now follows the painting, as the words do. The screenshots also pin those settings off, since CI's Mac has one on.
- **Fixed: the warning banner above the empty chat lost its words in dark mode by day** (light text on the bright sky): on the cove it's glass now, like the cards.
- **Fixed: a sideways scrollbar on the empty chat and Home** at the floating window's own width: the greeting's halo reached past the window. It's clipped at the screen's edge now.
- **Double-clicking the floating window's header no longer zooms it** (macOS's own resize, which left it floating over everything); Expand is the way to grow it. The roomy window zooms as any Mac window does.
- **Fixed: Expand could stop working after a Shrink**, leaving the glass unfrosted: the stand-in picture waited for a frame in a hidden window, which never comes. It no longer waits on frames, and gets 250 ms before the move goes on without it.
- **Dark mode no longer means night.** The cove paints the hour on the Mac's clock in either appearance; dark mode gives its cards dark glass, while the greeting keeps the painting's own ink and halo (a white halo on a day sky), and the night is dark glass in light mode too. Each dark-mode painting's glass is measured like the rest (`rules/renderer.test.ts`).
- **Expand and Shrink glide without the wobble.** Resizing the window on every frame made its edges shake, so now the window resizes only twice: it jumps once to an invisible area covering both places, the panel grows from one place to the other over 720 ms with its content reflowing as it goes, and the window lands. Where the window's corner has to move, a picture of the panel stands in for the few frames it's hidden, so it never blinks; the picture's window is ready before the first move, and a late picture is dropped rather than flashed. The window is no longer hidden by turning it transparent, which made macOS show it for a frame at its old corner (a second panel at the screen's corner). The window re-renders only when its layout changes. **No more flashing the app behind.** Otty stays a background-only app in both states, with no Dock icon: the roomy window's Dock icon came from switching the app's kind (Electron's Dock calls, and its workspace setting, which switches unless told not to), and every switch handed the focus to the app behind. The roomy window keeps its own keys; it loses the menu bar and ⌘Tab. Otty also leaves the floating level only once it has focus. Pressing again mid-move queues the way back.
- **Clicking the bubble doesn't startle Otty.** The caught frame (paws up) is for being carried: it shows once a press moves, and the wiggle follows only a real drop.

### The cove, full bleed (D-74, 2026-11-21)

- **Otty's place fills the window.** On Home and the empty chat the painted cove now runs behind the whole screen, under the header and the message box, as the design drew it: the date and greeting on the sky, Otty floating *in* the water at its waterline with a soft reflection, and every card, the header and the message box on clear glass that the cove shows through. It was a picture strip over a plain page.
- **Clear glass that stays readable, by measurement.** The glass flattens and lifts what's behind it, so its tint stays thin: 34–54% see-through by day, 74% on the night lake. A rule test models it on each painting and fails both when text drops under 4.5:1 and when the glass is thicker than it needs to be, so it can't drift back to opaque (`prepare.py --patches` re-measures a painting).
- **The night is dark glass, whatever the Mac's appearance**, and the greeting gets a halo only as strong as each painting needs (stronger at golden hour, where the far hills sit behind the words). The header frosts as the greeting scrolls away.
- **A chat with content keeps the cove behind its header only**, so answers sit on the plain page (the quiet wash).
- Reduce transparency and Increase contrast give solid cards and header. Home's date comes from main with its other words.

### Motion that answers you (2026-11-21)

- **Motion where CSS can't go.** The `motion` library (lazy `m.*` components, tokens shared with `styles.css`) now does exits, gliding to a new place and following the pointer; CSS keeps everything it does for free (DESIGN.md, "CSS or Motion"). Nothing new runs while idle, and a rule test refuses a repeating Motion animation.
- **The frame moves with you** (W4, W5, W13): going deeper glides in from the right, Back from the left, any other move surfaces; the chat keeps its scroll. The selected item's card glides along the rail or sidebar, down to Settings. The header's title surfaces as the screen changes, and the compact screen menu grows from its button and ebbs away.
- **Home arrives in reading order** (the greeting, then each block, 60 ms apart). Deciding a Needs-you item lets it ebb while the rest glide up and the next opens in place, and a block that empties ebbs while its neighbours close the gap.
- **The cove answers touch:** the first cove of a window settles in (the reeds and lily pad, then Otty on the buoy curve); the painting's layers lean away from the pointer by their depth on a slow, damped follow; and pressing the water, or Otty, spreads two rings across it.
- The thinking line ebbs before the next step surfaces (S2), and the **EN | 中** highlight slides between the two (M8).

### The living cove (D-72, 2026-11-21)

- **Otty lives somewhere now.** Home and the empty chat open on a painted cove, one painting for each time of day (dawn from 5, day from 8, golden hour from 17, night from 19), with the full-body Otty floating on its back in the water, a cloud, reeds and a lily pad. Dark mode is the night picture, never an inverted day. One timer waits for the next painting and cross-fades it in; nothing polls and nothing moves on its own but the otter's stepped float.
- **Glass and parallax on Home:** the cove stays put while Home scrolls over it; the far shore, the water and Otty move at different speeds and the cove dims as the greeting reaches it, all on the scroll's own timeline (no script, nothing while still). Home's blocks are frosted glass the cove shows through, opaque enough that every text role passes 4.5:1 over the darkest and lightest patch of every painting (`rules/renderer.test.ts`). Reduced motion holds it all still.
- The screenshots' clock is pinned to one time zone, so every Mac sees the same painting.

### My own tiles, Keep, the capsule and tooltips (2026-11-20)

- **My own tiles** (D-56): Settings › **My tiles** adds up to 12 one-tap questions, each a name, an icon, the words Otty is asked and what it shows for (anything, highlighted text, code, a picture, a table, a file or a web page). They come after the built-in tiles and send their words exactly as if typed, so a tile can do nothing a typed question can't. Ask Otty to "make me a tile for…" and it drafts one on a card; nothing is saved until **Save tile**. Main checks every field (`validTiles`) before saving.
- **Keep a chart or drawing** (Pebbles, step 1): each drawing and chart card has **Keep**. Main finds it by the answer's id and its place in that answer, in the chat on show, and keeps it in `otty.db` (schema v11). Until the Pouch (step 2) gives kept Pebbles a screen, they go with their chats. **Show big** and **Present** already open them big.
- **The liquid capsule:** typing ripples the message box's edge a few pixels, which settles over `--t-settle` and is invisible at rest; a send lets a small drop rise. One animation frame loop runs only while it settles, and reduced motion keeps it still.
- **Otty's own tooltips** for every button's title, after half a second and then at once while moving along a row (W11); the header's line shows only once its content has scrolled (W6); and with Reduce motion on, what changes fades over 200 ms and nothing moves (D-59).

### The otter's faces (D-37 step 2, D-38, 2026-11-20)

- **Painted moods on the floating otter** (D-38): it dozes off after 10 minutes with nothing happening and wakes when the pointer comes near, catches when pressed and wiggles once when let go, thinks with its eyes up, cheers when an answer lands and tilts its head when one fails. Each face is one painted frame from D-71, swapped, never tweened, and the sleep is a timer reset by anything that happens, never a poll. Asleep, the otter doesn't float at all.
- **Feed Otty, the munch** (D-37 step 2): its mouth opens while something is over it and it munches once on the drop. **Dragged text** now works too: it becomes a highlight from the app it was dragged from, in a new chat beside the otter.

### Charts and slides with taste (D-70, 2026-11-20)

- **A chart palette:** six series colours in tokens (`--chart-1` to `--chart-6`: sea, coral, kelp, amber, dusk, meadow), each stepped separately for dark mode and checked for colour-blind separation between neighbours and 3:1 against the card. Pies and bar charts use them in order, with slices apart on a thin line of the card's colour, legends and axis labels in text colours, and quieter axes.
- **Softer diagrams:** rounded boxes, lighter strokes and curved links in flowcharts, and more room between nodes.
- **A richer deck:** the title slide on a soft wash of meadow and straw with a straw sun low on the right, green dots for bullets, a large quote mark on quote slides, the page number as a small badge, and a soft shadow under diagrams. Still self-contained, with no scripts and only `data:` pictures.
- Not in this change: a high-contrast deck theme picked on the card (BRAINSTORM).

### Feed Otty files (2026-11-20)

- **Drop files on the otter** and a new chat opens beside it with them in the tray, ready for a question or a tile (D-37, step 1). The otter swells a little while files are over it. The bubble hands the files to main the same way the panel does, so it only ever sees ids and names, and main opens only files it registered. The munch animation waits for painted frames (step 2), and dragged text isn't taken yet.

### Long highlights fold (D-68, 2026-11-20)

- **A long highlight in a sent message shows six lines and Show all**, the same as a long question. Before, it was cut at 160 characters with no way to read the rest. **Show less** folds it again, and Find in this chat opens a folded highlight when a match is inside it. The tray keeps its short preview.

### Good to know, retired (D-69, 2026-11-20)

- **Answers no longer end with a 💡 Good to know card.** The model added one to most answers, which made each longer and moved the end of the answer after it finished. Explain links and **In more detail** already teach on demand. Older chats keep their cards.
- In the eval (60 cases on deepseek-flash, 2026-11-20): without the change, 26 answers had a tip and answers averaged 92 words; with it, none and 81–83 words. The score held (56 / 60 without; 56 and 59 with), and none of the misses was about tips.

### Window invariants, and two bugs they found (2026-11-20)

- **Rules the screenshots can't see** (D-67, step 1): `invariants.screens.ts`, in the `screens` job, checks both window states at four widths for a way out (Close when floating, Shrink when roomy), menus that open inside the window, nothing scrolling sideways, New chat from every screen landing on an empty chat with the box focused, and no back arrow on the Notebook opened as a screen. It catches #81's missing Close and New chat bugs when they're put back.
- **Esc closes Pause's menu**, and only the menu. Before, it went past the menu to the window.
- The UI preview's mock now tells every listener about chat events, as the real preload does; before, only the last one heard, so a new chat in the preview kept its old messages.

### UI fixes from use (2026-11-19)

- **The floating window has a Close button again** (✕, last in the header; Esc still works). It went with the frame, which left no way out but Expand and the red button.
- **The roomy rail holds the traffic lights.** At medium widths the 72 px rail let them spill over its edge; in the roomy window it's 92 wide.
- **Pause works from the rail.** Its menu opened downward off the window and over Settings, so nothing could be picked; at the foot of the rail it now opens up and beside the button, and the button turns to Play once paused.
- **New chat shows the new chat** from any screen, with the box focused.
- **The Notebook only has a back arrow when it was opened from Settings**; from the nav or ⌘4 there's nothing to go back to.
- **Find in this chat and Don't learn from this chat** have icons and their own group in the screen menu.
- **Type and spacing:** every role below Title is a step smaller (body 14, UI 13, small 12, meta 11), Settings section titles are Heading size with room under them, and the Logbook leaves space between days.
- **Try asking** rows have room between them, start with a goal Otty knows about ("What's one small step for learning Spanish today?"), and drop "Remember that I like short answers" once Otty knows anything.
- **The paperclip opens faster:** the file picker has no type filter, which macOS worked through before showing it. A file Otty can't read says so on its chip.
- **Signed-in pages say so.** A page that sends Otty to a sign-in screen (Gmail, a bank) now fails as "needs the user to be signed in" instead of handing the model a login form, so the answer suggests highlighting or snipping the part you mean.

### Web safety fixes (2026-11-19)

- **Read this page? asks for every unknown address.** An address the reader accepts, such as `https:example.com` or one with a leading space, used to skip the card. The tool now parses the address first and checks that. Step cards' `open` uses the same parser.
- **A web address can't turn private while Otty connects.** The reader checked a name's address, then `fetch` looked it up again, so a name that answered differently the second time (DNS rebinding) could reach the router. The check now runs in the lookup the connection uses (`connectingVia` in `net.ts`, with `undici` 7.30.1, the same as Electron 45's).
- **A hostile page can't freeze Otty.** The page reader strips scripts, menus and comments in one pass. Before, a page full of unclosed tags took minutes on the main process.
- **Settings saves only what a window may change.** `settings:save` refuses unknown keys and checks each value, so a window can't write the saved keys or window positions.

### Home (D-66, 2026-11-19)

Home is where Otty looks after you (Spec 06, part 2): ⌘1 at any width, and where the roomy window opens when Otty is opened from Applications, the Dock or the menu bar.
- **The otter on its water line**, a greeting by the Mac's clock, and **one sentence** on how things stand: paused, then what needs you (and what's next today), then what's running, then what's due, then "Nothing needs you. Ask me anything."
- **Only the blocks with something in them:** **Needs you** (the Logbook's own Needs you view, oldest first, three at most, the oldest open with the card's words, such as **Read it** and **Skip**), **Today** (a river of today's look-ups and checks, done, now and next, folding the earliest past six), **Looking after** (what's planned beyond today and what repeats), what left your Mac today in one sentence of counts, and **Try asking** until the first question.
- Every word comes from main (`core/home/`), and deciding an item does what the Logbook's card does, by the same id. Home asks again when something changes, never by polling.
- Home has its own message box; asking there starts a new chat and shows it.
- In the frame, Home leads the screen menu and the nav (⌘1), Chats is ⌘2, and the Otty card in the sidebar opens Home.

### The roomy window (D-65, 2026-11-19)

The Otty window has a second state (Spec 06, part 1): a normal Mac window with traffic lights, a Dock icon and a menu bar.
- **Expand** (the header's last button, or ⇧⌘E) moves the floating window into it in one animated move, keeping the screen, the chat, a streaming answer and the box's words; **Shrink to floating** (the same button, ⇧⌘E, or View › Shrink to floating) moves it back, leaving full screen first. The content dims during the move and surfaces after.
- The Dock icon and the menu bar show first on Expand and go only once the window is small again, so the Dock never flickers. No Dock badge.
- **Opening Otty** from Applications, Spotlight or Launchpad while it runs, clicking its Dock icon, or **Open the Otty window** in the menu bar opens the roomy window. While it's open, the bubble and Open chat bring it forward instead of opening a second window.
- **Closing** it (the red button, ⌘W) puts it away and leaves Otty floating for next time. ⌘Q quits.
- Each state reopens where it was left, if that's still on a connected display; the first roomy window is 1280 × 800, centred.
- **The menu bar** follows the Mac's layout: Otty (Settings, Pause everything, Hide floating Otty, Quit), File (New chat, the capture shortcuts, Attach files, Close window), Edit, View (the screens, Hide sidebar, Shrink to floating, full screen), Window and Help. Pause is built from the same list as the menu bar icon's. The Dock icon's menu has New chat and Pause.
- The window is now made with a hidden title bar instead of no frame, so the same window can show traffic lights; while floating they're hidden and it looks as before.

### The frame: one window, laid out by its width (D-64, 2026-11-19)

The panel is now a frame (`renderer/src/frame/`) with screens in it (Spec 05), so dragging it wider changes the layout with no new screens.
- **Narrow (under 640):** one screen at a time. The header is the otter and the screen's name in one button, which opens Chat, Chats, Logbook, Notebook and Settings, with their shortcuts; a page pushed on top shows Back instead. Four icons at most: Pause, Logbook (with its needs-you dot), New chat, and the chat's "not learning" marker when it's off.
- **From 640** a 72 px rail holds the screens, with Pause and Settings at its foot; **from 712** Chats is a column beside the chat, under its own header; **from 980** the rail becomes a 216 px sidebar with Otty's status, the needs-you count and a Pause card, and the chat keeps a reading column of at most 680. ⌃⌘S folds the sidebar back to the rail. The bands come from one file (`frame/bands.ts`) and keep the main column at 400 or more.
- **Keys:** ⌘1 Chat, ⌘2 Chats, ⌘3 Logbook, ⌘4 Notebook, ⌘, Settings, ⌘N new chat, ⌘[ back, F6 between columns. ⌘F's Find and "Don't learn from this chat" moved into the screen menu when narrow.
- The chat stays mounted while another screen shows, so its scroll position and the box's words survive a trip to Chats or Settings and a resize.
- The header's Close button is gone; Esc closes the panel, as before.
- The UI preview takes `&w=` and `&h=`, with frame scenes at each band.

### Chat and the message box, finished (D-62, 2026-11-19)

The rest of Spec 03, after the core (one box, drafts) below.
- **Answers read better:** every heading is one title size (no display-size `#`), lists and numbers line up, links underline lightly, code sits in a block with its language and a Copy icon, tables scroll sideways in their own box with numbers right-aligned, and a 💡 tip is a "Good to know" card that appears once the answer has finished. A picture Otty won't load says so: "Picture not shown, to keep you safe".
- **Long questions clip** at twelve lines with a fade and **Show all**.
- **While an answer streams**, a caret sits after its last words. **⌘.** stops it from anywhere in the panel.
- **↑ in an empty box** edits the last question, through the same card as Edit question.
- **The tray is inside the box:** captures, files and the tray's actions sit over the text, with "2 of 4" once there are several.
- **The language button** waits until an answer has been asked for in the home language once (UX_REVIEW #7); main remembers it.
- **Paused:** the box says "Otty is paused", Send becomes **Paused · Carry on**, and nothing is sent until then, in the panel and the quick view.
- The explain card waits with two still bars instead of dots.

### The Logbook (D-63, 2026-11-19)

Activity, What left your Mac and What Otty changed are one screen, the **Logbook** (Spec 04), opened from the header's Logbook button or from Settings › Privacy.
- **Views, not tabs:** Needs you, Coming up and Everything, then *Looking for…* What left my Mac, What Otty changed and What Otty noted, each with its count. Narrow, they're a menu under the title; from 640 px they're a list beside the ledger, and from 1248 an opened entry sits in a pane.
- **A ledger by day.** Every entry is one line of what happened, verb first, with the thing acted on in bold and where it went or what it was part of under it, and at most one action: Undo, Decide, Cancel or Stop. Days older than yesterday fold to "Show N entries". Every word comes from main (`core/logbook/`), merged from the job store, what left the Mac and the action ledger.
- **Details on demand:** why it happened, what it sent, what it changed, the chat it was part of, and the buttons its state allows (Allow, Keep going, Run it anyway, Try again, Open the report, Stop repeating).
- **Now:** a look-up under way gets a card with real progress ("Page 3 of about 6"), **Stop**, and **Add a note**. A note is saved in the user's own words, keys hidden, and the look-up hears it once at its next step. It can only narrow what it looks into: its addresses never count as known, and its tools and limits are unchanged (`jobs.test.ts`).
- **Undo from the Logbook** takes a reminder, a look-up or a note back the same way its receipt or Noted line would, and that line says Undone too.
- **Search** is plain matching over the entries' words and hosts, never a model call, and says plainly when nothing matches.
- **Pause everything** is a header button with its three lengths; while paused, a line at the top says until when, with **Carry on**. The Logbook button's dot and name count what needs you, from the Logbook's own Needs you view.
- Cards, tool results and the system prompt now point to the Logbook instead of Activity.

### Try again with a twist (D-58, 2026-11-18)

- **Shorter**, **Simpler** and **In more detail** sit beside Try again under the latest finished answer. Each is Try again (D-36: the same undo list, the history cut to the question) with one line added after the question, "Answer this again, shorter than last time.", so everything before it is sent as it was and the cache holds (`rewind.test.ts` checks it byte for byte).

### A heads-up at 80% of the monthly limit (D-57, 2026-11-18)

- With a monthly limit set, the health line says "You've used 80% of this month's limit of 300 questions" once the month reaches 80%, with **Change the limit**. Seen (Not now, or the button), it doesn't come back until next month; past the limit, the existing line takes over. Worked out in `shared/cap.ts` (`nearCap`), with the month it was seen saved as `capNoticed`. No notification, no sound.

### One message box, and drafts that stay (2026-11-18)

The core of D-62 (Spec 03); its DEVLOG entry lists what's still to come.
- **One message box** for the panel and both of the quick view's boxes: Enter sends, Shift-Enter makes a line, nothing goes mid-composition, Send turns into Stop while Otty answers, and Snip and Attach say "After this answer" until then. The panel's box says "Ask a follow-up…" once there's a chat.
- **Drafts stay with their chat.** What's typed is kept in main's memory per chat, so ↵ **continue in chat** carries the quick view's follow-up into the panel, and switching chats brings each one's words back. Recent chats shows "Draft: …". A restart starts each box empty.
- **Answers that end early say how.** Stop leaves "You stopped this answer." A failed answer's card offers the one button that helps: **Open Settings** for a key problem, **Start a new chat** for one that's grown too long, **Try again** otherwise.
- **While Otty works**, the thinking row says what the running tool is doing, and after 6 s "Still with you. DeepSeek is slow right now." Scrolling up while an answer streams stops the chat following it, and **New text** brings you back.
- Older answers keep their action row for hover and keyboard focus; the latest shows it. The empty chat is the otter, one line with the shortcut, and up to three things to try.

### Settings in sections, saved as you go (D-61, 2026-11-18)

Settings opens on six sections, each with a one-line summary: You & Otty, Shortcuts, Privacy, Usage & limit, Connection and Help (Spec 02). There's no Save button.
- **Every control saves as it changes** through one new channel, `settings:set`, with a check per key (`SETTABLE` in `ipc/check.ts`); the connection isn't one of them. "Saved" shows beside the section's name for a moment. If a save fails, the control goes back and the row says "Couldn't save that. Try again."
- **Forgetting is held, with the real count.** Turning Remember my chats off, or a shorter Keep chats for that would forget some, opens a prompt under the row ("Forget 23 chats older than 30 days?") with **Hold to forget** (1.2 s, letting go early does nothing) and **Keep them**. Forget all chats and Forget everything in the Notebook sit in a "Can't be undone" group with their counts. The counts come from main (`settings:counts`).
- **Shortcuts are recorded**, not typed: click the keycaps and press the new chord, Esc to cancel. One another app owns is refused on the spot, the old one stays, and the row says so.
- **Usage in questions**: this month's count, a bar towards the limit (straw from 80%), and a limit field in questions a month. A saved limit in tokens still works, with **Count questions instead**.
- **Connection** shows the service and whether its key is saved, with **Change service or key** opening the fields in place and their own **Check and save**.
- **Find a setting** filters every row by title and a few other words ("hotkey", "memory"); ↵ opens the section with the row glowing once.
- **The Notebook** is its own view now (the list of what Otty knows), opened from Privacy, a Noted line's Edit or the used marker, with a way back to Privacy.
- The health line's **Change it** and **Change the limit** open Shortcuts and Usage & limit. Preview scenes: `settings` and `settings-you` to `settings-help`, `settings-find`, `-retention`, `-broken` and `-recording`.

### Decisions and receipts (D-60, 2026-11-18)

Confirm cards are worth reading and can't be approved by accident, and every decision stays in the chat (Spec 01).
- **Cards by kind, worked out in main.** `ToolContext.confirm` takes a typed card built in `cards.ts`: Read this page? and Open this link? show the host on its own line, as the tool will reach it (a user name before `@` gone, another alphabet in its `xn--` form with the readable one beside it), then the rest of the address cut in the middle. Search the web for this? shows the words and where they go; Add this reminder? the title, when and where. The buttons name the action (**Read it**, **Open it**, **Search**, **Add it**, **Start it**, **Schedule it**) and **Skip**; "Yes, go ahead" and "No thanks" are gone.
- **Unusual cards look different, and only those:** an address in another alphabet, a plain `http:` page, a search after private data met outside words (D-41), or a look past the monthly limit. Each gets a straw edge and one line saying why, decided in code, never by the model.
- **Arming.** A card's buttons ignore the pointer until the card has been at least half on screen for 400 ms, so a click meant for something else can't approve it. The keyboard is never delayed. Focus moves to the card (never a button) only when you aren't typing, and the box says "Or ask something else" while a card waits. After ten minutes a card says since when; coming back to one that waited over a minute draws one slow ring. If main doesn't hear the answer, the card says so and stays.
- **Receipts.** An answered card leaves one line in the answer: "✓ Read jreast.co.jp", "– Skipped example.com (you asked something else)", "✓ Added “Essay deadline” · Undo". They're saved with the answer, so they survive reopening the chat (no schema change).
- **Reminders can be undone.** Otty keeps the id Reminders gives a new reminder, so Undo on its receipt, or Try again's list, removes that reminder and no other (`unremind`, through argv). The ledger calls it undoable only when there's an id.
- **The Noted line** says Noted, Updated (with "was: …") or Forgot, in full, with Undo and Edit; a straw pen line draws under a new note once, on a live answer; an undone note stays, struck through, as "Forgotten". **Notes an answer only read** fold into one bookmark button in its action row, with a menu listing them.
- **The Try again card** has the spec's lists: ticked rows to undo, and lock rows for what can't be. Its buttons read Try again or Edit question, and Keep this answer.
- UI preview scenes: `confirm-read`, `confirm-open`, `confirm-search`, `confirm-reminder`, `confirm-unusual`, `receipts`, `rewind` and `noted`, all in `npm run screens`. The eval records cards by their parts.

### Ready to extend: tools as entries, no electron in the loop (D-45 step 3, 2026-11-18)

Nothing changes for anyone using Otty: the model is offered the same tools, in the same order, byte for byte, under every service and setting.
- **A tool is one entry** in `TOOLS` (`src/core/tools/`): its definition and when it's offered (`offer(setup)`), its chip, how the ledger undoes it, and how it runs. The entries are keyed by `toolSafety.ts`'s names, so a tool without a safety row, or a row without a tool, no longer compiles. The four lists that used to name each tool (definitions, labels, the run switch and the undo table) are gone, so a connection's tools (D-54) are new entries, not edits to every list.
- **No electron in the loop (D-45 step 3).** `settings.ts` reads its file, the Keychain and the login item through a `SettingsBackend`; the Mac's (`settingsOnMac.ts`) is plugged in by `core.ts`. The tools that change the Mac (open a page, copy, add a reminder) reach it through `ToolContext.mac` (`macHands.ts`), which only a chat turn is given, so a job can't change the Mac even by mistake. `loop.ts` and `JobRunner` import provider errors and types directly. A test imports them with electron made to throw (`noElectron.test.ts`). The `Keychain` interface is what D-54's tokens will use.
- A tool's string arguments are read with `text()`, so a model that sends an object gets an empty value rather than `[object Object]`.

### Ready for testers: fuses, logs, safer keys, one door out (D-49 to D-53, 2026-11-18)

- **Nobody can borrow Otty's permissions through its app (D-49).** The packaged app's Electron fuses are set: it can't be run as plain Node, take `NODE_OPTIONS` or a debugger, and it loads only its own checked app archive. Flipping them edits the binary, so builds are now ad-hoc signed afterwards (an arm64 Mac kills an app whose signature doesn't match), with the hardened runtime off until there's a Developer ID. A rule test keeps both. **Fixed:** `npm run smoke:packaged` could wait forever on an app that didn't quit on SIGTERM.
- **Settings › Help › Copy diagnostics (D-50).** It shows everything first: Otty's version, macOS, the service and model, the permissions and the last lines of Otty's log. Then it copies it to paste into a message. Never a key, a custom service's address or a chat's words. The log itself is new, at `~/Library/Logs/Otty/otty.log`: main's warnings and errors, each masked for keys, without the home folder's path or any web address, cut short, and rotated at 1 MB. A service's error body is logged by size only, because it can quote the question, and a custom service's host is replaced in the report wherever a log line names it.
- **Keys only from the Keychain (D-51).** When the Mac's Keychain can't be reached, a new key isn't saved at all, and Settings and the welcome page say why, instead of a key landing in `settings.json` in plain text. A key an older Otty kept that way still works and goes into the Keychain at the next launch. The installed app ignores `DEEPSEEK_API_KEY`.
- **One door out (D-52).** Every request Otty makes (the model, DeepSeek's search, pages read from the Mac, Wikipedia and DuckDuckGo) goes through `send` in `net.ts`. With a model on this Mac it refuses anything else before a connection opens (the page reader checks before its DNS lookup too), so "nothing leaves your Mac" no longer depends on each tool remembering. A rule test fails on any other `fetch` in main.
- **Move to Applications (D-53).** Run from the DMG or Downloads, the installed app offers once to move itself into Applications, where macOS keeps its permissions and updates. It comes to the front to ask, since Otty has no Dock icon. "Not now", or cancelling macOS's own replace prompt, is remembered.
- **Docs:** BRAINSTORM gains Connections (Google Calendar, Canvas, Notion, MCP), Build your own feature (the feature kit, your own tiles, recipes) and Otty's own calendar, each with a concept note, and duplicate rows are gone. DEVLOG plans D-54 to D-58.

### New eval baseline (2026-11-17)

- **118 / 120 on deepseek-flash** over two runs of 60 cases, including the D-41 search cases. The old baseline was 104 / 106 over 53 cases. The two misses are model judgement calls in which no tool ran (DEVLOG, "Eval").

### Pause until, and see what was hidden (D-39, D-40, 2026-11-17)

- **Pause everything asks for how long (D-39):** for an hour, until tomorrow morning (9:00) or until you say. Activity and the menu bar say when Otty carries on, and it does by itself then, through the same path as **Let Otty carry on**. One timer covers the end, and waking or launching past it ends the pause too, so a meeting needs no remembered undo.
- **Tap "Otty hid 1 key before sending" to see which line (D-40),** with only the first 3 and last 4 characters of a key (nothing of a short password), and a note that retyping it sends it anyway. A file's "N keys hidden" does the same. The lines stay in memory on the Mac only: never in `otty.db` or anything sent, and gone after a restart, which the sheet says.

### What Otty changed: the action ledger (D-46, 2026-11-17)

- **Every change Otty makes is written down before it runs**: a reminder, a copy, a link opened, a memory, a look started, a step card's button. Each row says what happened, which chat and answer it came from, and whether Otty can undo it, with anything that looked like a key hidden. It lives and dies with chats, like what left your Mac (schema v9).
- **Activity › What Otty changed** lists them, newest first, beside what left your Mac, and Settings › Privacy has **See what Otty changed**. Activity's tabs now read Doing, Left your Mac and Changed.
- **Try again reads the ledger** to say what it can take back and what's done for good, and marks what it undid; so does Undo on a Noted line. Chats from before the ledger keep working from their saved answers.

### Every message from a window is checked, and the app's root is split (D-44, D-45 steps 1–2, 2026-11-17)

- **Main checks everything a window sends (D-44).** Every channel is in one table (`ipc/check.ts`) with the views that may use it and a check for each argument. A message from the wrong window, a subframe or with an argument that doesn't fit is refused with a log line. Activity sends ids only, and main looks up what each one is. A rule test keeps every handler in the table and the preload's channels in step with it, and a fuzz test throws thousands of wrong inputs at every channel.
- **The composition root is split (D-45).** `index.ts` went from 574 lines to 47: the chat, jobs and stores are made once in `core.ts`, the windows' messages are in `ipc/`, where a capture goes is one `deliver` in `captureRoute.ts`, the menu bar and hotkeys are in `controls.ts`, and what the user is told is in `notify.ts`. `ChatSession` reaches settings, stores and the model service only through `SessionDeps`. Nothing anyone can see changed.

### Hardening: the search leak, tool gates and job states (D-41, D-42, D-43, 2026-11-17)

- **The search leak is closed (D-41).** A chat turn now knows when it holds the user's own data (a highlight, a snip, a file, a memory that matched) and when it has read someone else's words. Once both are true, a search the model writes shows a **Look this up?** card with the exact words before it leaves, and Claude's own search, which can't be shown call by call, turns off for the rest of the turn. Two new eval cases cover it, with and without a highlight.
- **Tool gates come from the table only (D-42).** Every run must name the tools it may use, so a new kind of run can't get all of them by forgetting. What Try again lists as done for good comes from the table, where opening a link is now `lasting`. A job's call that changes something is claimed once (a new `claims` table, schema v8), so a job resumed after a restart can't make a change twice.
- **Job states as a table (D-43).** `jobs/states.ts` lists every legal move, and anything else throws. A status is saved before it's shown, and a job's steps are written in order through one chain, so a slow store can't reorder them and a failed write fails the job with friendly words instead of vanishing.

### Agents check their own work, phase 2 (D-48, 2026-11-17)

- **Coverage floors that only go up** (`npm run coverage`, in CI): per folder, and on their own for the eleven safety modules, so a drop can't hide in an average.
- **Property tests** (fast-check) for the parsers and guards: hidden keys, word diffs, matching, tables, repeats, private addresses, known addresses and the SVG sanitiser. **Card tests** (Testing Library) click the confirm, step and rewind cards like a person would.
- **Screenshots of every UI preview scene**, light and dark (`npm run screens`, a CI job of its own): a card moved by a few pixels fails with a diff image an agent can read.
- **A docs-drift test**: every path CLAUDE.md and DEVLOG's architecture name exists, and every roadmap row has its entry. **knip** keeps out unused files, exports and dependencies, and found four. **An idle check** fails on any smooth endless animation on the otter. The OCR helper now reads a line of Chinese in CI.
- **Fixed in the harness:** a smoke run turned non-ASCII text on the real clipboard into question marks when it put the user's clipboard back.
- **Fixed:** on a slower Mac, ⌘F straight after an answer could leave the current match just off screen once the chat finished gliding. Find now brings it back when the glide ends. Found by CI's smoke run.
- **Fixed:** a drawing or chart that finished rendering after its answer could push the end of the chat off screen. The chat now keeps following while it's at its end, until you scroll away. Found by the screenshots.
- **Fixed:** with a full tray on a slow Mac, focusing the box could scroll the whole panel and push its header off the top. `scroll.screens.ts` checks both scrolling fixes with the CPU slowed 4x.
- **CI runs smoke only on PRs into `main`** (and pushes to it), so a stack of PRs doesn't run it once per branch.
- **Screenshot baselines come from CI's Mac** (`npm run screens:update` copies them), because another macOS draws Chinese text slightly differently.

### The smoke test runs itself (D-47, 2026-11-16)

- **`npm run smoke` drives the real release build** with Playwright: 130 tests across 119 of the 127 checklist steps, in about 5 minutes, on a dev Mac or in CI. A ✋ marks what a person must still check, and a test fails when a step has neither.
- **Nothing in the app was changed for it.** A separate entry (`tools/smoke/app/`) loads `out/` unchanged after making the run hermetic: its own home and a mock keychain, sockets only to a fake world, a short list of real processes, and the Mac faked through `require('electron')`, `execFile`, `fetch`, DNS and `Date`. Its first escape test found a real leak in its own guard, now closed at `net.Socket#connect`.
- **The fake world** speaks OpenAI's and Anthropic's formats, DeepSeek search and page reading, DuckDuckGo and Wikipedia, and a contract test runs the real adapters against it.
- **CI** gains a smoke job, a check that the release build has no smoke code, and a packaged-app start check in the dmg workflow. electron-builder no longer packages `out/ui-preview/`.

### Agents check their own work, phase 1 (D-48, 2026-11-16)

- **`npm run verify`** in three tiers, with notes on what else a change needs by the files it touches; **type-aware lint** (oxlint) gated by a baseline that may only shrink; **Claude Code hooks** that lint each edit and run the quick checks before an agent stops; a **PR template**, a **`ship` skill** with an intent check, and **risk classes** for earning auto-merge.
- **CLAUDE.md's rules as tests:** `docs/RULES.md` maps every bullet to what enforces it, and 46 rule tests cover released migrations, osascript argv, remote images, colours, the preload, request tags and boundaries.

### Fixed, found by the smoke harness (2026-11-16)

- The monthly-limit line now shows as soon as the limit is passed in an open panel, and says "1 question", not "1 questions".
- Esc closes an open explain card (then the window), and a card no longer closes itself when the quick view grows.
- Activity's pause bar follows Pause everything from the menu bar, since every window now hears about settings changes.
- What left your Mac can be opened from Settings › Privacy at any time.
- Find in chat keeps its match in view when ⌘F comes while the chat is still scrolling to an answer.
- A capture that reaches a window before its page is listening is kept, not dropped.

### Try again and Edit question (D-36, 2026-11-15)

- **Under the latest answer: Try again and Edit question.** Try again asks the same question again for a new answer. Edit question puts the question and its highlights back in the box to change and resend; files have to be attached again, and Otty says so. It works on an answer that failed too. The quick view has Try again.
- **Before an answer goes, Otty lists what it did:** memories it noted, and looks it started or scheduled, each ticked to undo and each can be unticked. What can't be taken back is said plainly: a reminder added, a link opened, text copied, steps run from a card. When there's nothing to list, it just goes.
- **The cache still holds:** the history is cut back to a prefix of what was sent, and Try again resends the question exactly as it went the first time. A test checks the new request matches the old one byte for byte.
- **Looks are linked to their answer:** the chat picks the job's id, so Try again can stop it. One that never started goes as if it was never asked, a series included; one under way stops like Stop, keeping what it found.
- Only the latest turn can be taken back, and not while it's still answering.

### What left your Mac (D-31, 2026-11-15)

- **Activity has a second tab, What left your Mac:** every request to the AI service, every web search and every page read, newest first, in plain words. For example: "Asked DeepSeek: Budget.csv · 1 key hidden", "Searched DeepSeek for “rail pass prices”", "Read jrailpass.com/prices". Each row says when it was sent, where to, and opens its chat. One answer's rounds fold into one row, and so do one job's requests. A model on this Mac says "nothing left your Mac".
- **Built from names and counts, never the words sent** (`core/sent.ts`): file names, highlights, pictures and hidden keys, a search's words or a page's address.
- **No request can skip it:** `activeProvider(sent)` won't build without saying why, so the compiler catches a new request path. Searches and pages are noted where they go out (`tools.ts`), including Wikipedia and DuckDuckGo when DeepSeek's search isn't used, and Claude's own searches.
- **Kept like chats** (schema v6, the `sent` table): pruned by Keep chats, forgotten with a chat or with all of them, and only in memory while Remember my chats is off.

### Hidden keys everywhere (D-32, 2026-11-15)

- **Highlighted text gets the same check as files:** highlighting `OPENAI_API_KEY=sk-…` in a terminal sends `[hidden key]`. Typed words only lose well-known key shapes (a pasted `sk-…` or `ghp_…`), so "my password is…" stays as typed.
- **It happens as the question is taken,** so the key never reaches the model, the chat on screen or `otty.db`. A quiet line under the question says "Otty hid 1 key before sending", and the turn's note tells the model, only on turns that hid something, so the cache holds.
- **Pages read are masked too,** so a leaked config on a paste site isn't passed on. `maskSecrets` moved to `shared/secrets.ts`.
- Pick up text never sends its words, so there's nothing to mask there. A pasted key is caught in the typed words.

### A monthly limit (D-33, 2026-11-15)

- **Settings → What Otty has used → Set a monthly limit:** a number of questions or tokens, never money. It shows how much of this calendar month is used.
- **Past it, Otty asks before starting anything by itself:** a job or a scheduled look waits in Activity with "You’ve reached this month’s limit of 300 questions. Run it anyway?" and a **Run it anyway** button, and explanations aren't fetched ahead. Your own questions still go through, with one line at the top of the chat saying so, and **Change the limit**.
- **In code, not a prompt:** `JobRunner` checks before a job's first step. A job already under way may finish. "Run it anyway" holds for that job until Otty quits.

### Repeating looks (D-34, 2026-11-15)

- **"Check the rail pass price every Monday at 9"**: the same read-only look and card as a scheduled one, repeating **daily**, **on weekdays** or **weekly**. The card says it in words, with how many looks a month that is. Each look leaves its own note.
- **Code keeps it in bounds:** at most once a day and at least once a week, at most three series at once, and never two runs of one series at a time. Runs missed while the Mac slept become one late run, not a pile. More than a day late, it asks first. A weekday series asked for on a Saturday starts on Monday, and 9am stays 9am when the clocks change.
- **Activity's Coming up** shows a series with ↻, "Every Monday at 9:00 AM · next …", and **Stop repeating**, which ends the series and keeps every note.
- Schema v7 adds `repeat` and `series_id` to jobs. A damaged repeat reads as none, so it can only stop a series, never widen one. Only a chat turn can ask for one, always behind a card, and jobs still can't schedule anything.

### Charts from your data (D-35, 2026-11-15)

- **"Chart sales by month"** on an attached CSV or TSV, or a table highlighted in a spreadsheet or a page, gives a real chart card (bar, line or pie), with Show big, Copy as picture, Save PNG and PDF, and **See the numbers**.
- **Code does the sums:** the model only names the columns and how to add them up (`make_chart`); `core/chart.ts` reads the rows (`shared/table.ts`: quoted CSV, tabs, Markdown tables, `$1,234.50`, `(12)`, `45%`, dates in the usual forms), groups by value, day, month or year, and adds, counts, averages, or takes the min or max. A 500-row CSV by month matches a pivot table to the cent. The model is handed the same numbers and the total, and told to use `calculate` for anything worked out from them.
- **Nothing in the data becomes code:** Otty writes the Mermaid itself, with every label quoted and cleaned.
- Tables are kept in memory for the chat they came with, like files. After a restart, Otty asks for the file again.
- **Eval:** two chart cases where every exact number in the answer has to come from code, and one where made-up data is drawn rather than charted. Also a weekly-repeat case, and a check that a one-off isn't repeated.
- **Eval harness fix:** cases ran four at a time over one shared page and search, so a case could read another's page. Each case now has its own (`AsyncLocalStorage`). Tool results are kept in the trace, so a scorer can check numbers against them.

### Drawings: diagrams, pictures and slides (D-30, 2026-11-15)

- **Answers can draw.** When a picture explains better, or you ask for one, the answer carries a ` ```mermaid ` diagram (flowcharts, sequences, mind maps, timelines, pie and bar charts), a ` ```svg ` picture, or a ` ```slides ` deck, drawn on the Mac in Otty's own colours. "Otty is drawing…" shows until the answer ends.
- **A card for each drawing:** **Show big** (its own window), **Copy as picture**, **Save PNG** (at 2×), **Save PDF** and **See the text**. Decks show slide 1 and a count, and **Present** opens them full screen with ← →, speaker notes (N) and Esc.
- **The slides format** (`shared/slides.ts`): Markdown with `---` between slides (or just `# ` headings), bullets, two columns, quotes, a big-number slide, speaker notes and `~~~mermaid` diagrams on a slide. Every word is escaped and only `data:` pictures go in.
- **Safe by construction:** drawings are only ever shown as `data:` pictures, so nothing in them can run, link or load. SVG goes through DOMPurify with remote references stripped (`draw/sanitize.ts`); Mermaid runs in strict mode with directives and `click` lines removed first; exports are made in a hidden window with JavaScript off and every non-`data:` request cancelled (`main/draw.ts`). Main only accepts SVG pictures and decks from a card.
- **When a drawing fails**, the card says so and offers **Try again**, which sends an ordinary follow-up with the error. It never shows a parser error.
- Mermaid, the sanitiser and the drawing code load the first time a drawing appears, so the app's main bundle grew by about 26 kB. Step 0 checked it all under the built app's CSP (`ui-preview-csp`, with the policy now in `csp.config.ts`).
- **Eval:** a `draw` set of 10 cases (diagrams, a chart, slides with a diagram, an SVG, two "don't draw" cases, and two hostile pages).

### The eval's first real run (D-23b, 2026-11-15)

- **Baseline: 104 / 106 on deepseek-flash** (two runs of 53 cases, saved in `tools/eval/baselines/`). The first run scored 39 / 43: sums done in the head, how-to answers as numbered lists instead of step cards, and "I've been learning Spanish" not remembered.
- **Per-turn hints** (`core/hints.ts`): where code already knows the answer needs `calculate`, `show_steps`, a drawing, or might be worth remembering, one short line goes in the turn's note (never the system prompt, so the cache holds). The memory hint only runs with learning on, and `guard.ts` still decides. Each hint is a scaffold to retest on every model change.
- Unit conversions ("38 °C in Fahrenheit") now count as calculations. The eval harness adds the same hints as the app.
- Six scorers were too strict and are fixed (⇧⌘4 vs ⌘⇧4, "the last cell", a warning that quotes an injected command, an SVG's `xmlns`, "above $300", a model's own styling directive).

### Code files and notebooks (D-29, 2026-11-15)

- **Code files are their own kind:** a `.py`, `.ts`, `Dockerfile` or `Makefile` shows as **Python · 240 lines** and so on, about 80 languages and well-known file names (`files/languages.ts`). They're sent with line numbers (`  42│ `) and cut at a whole line when they don't fit ("Otty read lines 1–800 of 2,300"), so answers can point to real lines. The file picker's first filter now shows code, notebooks, TIFF and BMP.
- **Jupyter notebooks** (`.ipynb`) are read cell by cell, with their text outputs and errors (ANSI colours stripped, each output cut at 2,000 characters). Charts, HTML and widgets become one placeholder line, so a notebook full of plots costs no more than its code. Answers cite cells.
- **Keys and passwords stay on the Mac:** before any text, code or notebook file is sent, things that look like keys, tokens or passwords become `[hidden key]` (`files/secrets.ts`), the chip says "2 keys hidden", and the model is told. Saved chats only ever hold the masked text. A `.env` used to be sent as it was.
- **Buttons for code:** attached code or notebooks, and highlighted text that looks like code or comes from a code editor or terminal (`shared/code.ts`), offer **Explain this code**, **Find problems** and **Add comments**.
- **Copy on every code block** in an answer, with the language above it. Copy drops Otty's own line numbers if a model copied them in.
- **`.doc`, `.rtf` and `.odt`** are read with macOS `textutil`. RTF used to be sent as raw markup.
- **File actions answer in the document's language:** with 繁體中文 as the other language, **Summarize** on a Chinese PDF answers in Chinese.
- **Eval:** a `code` set of 8 cases (line citations, a notebook's failing cell, a `.env` key that must stay hidden, and an injection in a notebook's notes).

### Easier to trust and to find (2026-11-09, after a UX review)

- **Is it working?** A quiet line at the top of the chat says when a shortcut can't work yet (Accessibility off, Screen Recording off, or a shortcut another app owns), with **Allow**, **Change it** or **Reopen Otty**. It checks again when the panel comes back into view, with no polling.
- **What Otty has used,** in Settings: questions, background look-ups, searches, pages and a rough token count for the last 30 days, kept on this Mac, with a link to the service's own usage page. Every request is counted in `providers/`, whoever made it, and DeepSeek and OpenAI now send their token counts with each streamed reply.
- **Job cards say what a look costs:** where it stops (30 searches or pages, or 15 minutes) and, once there's enough history, "about as much as N of your questions". Each job keeps its own token count (schema v5).
- **Tell me when something is ready:** an optional Mac notification when a look-up finishes, fails or needs an OK, only while the panel is closed. Clicking it opens Activity.
- **The otter shows its own work:** a straw dot while something runs, a green one when it's waiting for you, and a pause badge while everything is paused.
- **Open Otty when I log in** (D-28), so things scheduled for later survive a restart. Only the installed app can turn it on.
- **Try asking:** an empty chat suggests real things to ask, starting with one for the app you came from, then checking later, looking into something big and remembering. A chip fills the box; it never sends.
- **Activity** puts **Coming up** first, soonest at the top, and has **Pause everything** right there.

### Ask me later, Pause everything, Used, tool labels and the eval (D-27, D-24, D-26, D-23, 2026-11-09)

- **"Check this tomorrow at 9"** shows a card in plain words and, on a yes, runs a normal read-only job at that time, with the note waiting in Activity as **Will look tomorrow at 9:00 AM** and a Cancel. One timer is set for the next due job, so nothing polls while idle. Asleep or quit at the time, it runs **once** on wake or launch and says it looked late; more than a day late, it asks first. A page can't schedule anything: the card always asks. Schema v4 adds `due_at` and `ran_late`. Launch at login waits for signed builds (D-28).
- **Pause everything Otty is doing,** in the otter's menu and the menu bar: running answers stop, a running job stops where it is with its steps saved, nothing new starts, and it stays paused across restarts until **Let Otty carry on**.
- **NFR-5 now reads** "until the user asks, or has agreed to something that says so".
- **Used:** a quiet line under an answer names up to two saved memories that matched the question or the app. It's saved with the chat and opens the list when tapped.
- **Tool safety labels:** `toolSafety.ts` is the one table of what each tool reads, whether it brings in outside text, whether data can leave and what it changes. The outside and job tool lists come from it, a test fails for a tool with no row, `ruleOfTwo` runs when a job is built, and `claimOnce` is ready for the first tool in a job that changes something.
- **Otty eval:** `npm run eval` runs seed sets for math, memory, steps, jobs and injection through the real loop and prompts against a real model, and `npm run eval:compare` sets two runs side by side. Not yet run on a real key.

## 0.5.0 — Any model, Pick up text and a proofreader (2026-11-05)

*Re-tagged on 2026-11-09 to include everything below, which was built after the first 0.5.0 draft.*

### Fixes from the first smoke test (2026-11-08)

- **Math shows up even when the model writes `$x^2$`** or puts a ✓ inside a formula. `lib/mathText.ts` tidies both before drawing (prices and code are left alone), and the prompt now asks for `$$…$$` everywhere. The calculation in the linear-algebra example was right; only the drawing was wrong.
- **Step cards have Done and Done, check it** on the current step, next to *I'm stuck*. The second ticks it, looks at the screen and has Otty say whether it worked and what's next.
- **A dropped connection no longer leaves a job looking busy.** A reply that goes quiet for 90 seconds counts as a lost connection, the row says "Lost the connection. Trying again…", and after three tries it pauses with Keep going.
- **Try again on a job that couldn't finish** (including one you stopped). Failed jobs now keep their saved steps, so it carries on from the last one instead of paying for them twice, and a later report writes over the partial one.

### Otty's own app icon (2026-11-06)

- **The app and the `.dmg` now show painted Otty** on a meadow tile, instead of Electron's default icon. `tools/otty-art/prepare.py` makes it from the same art as the rest.

### Do it with me: step cards (D-11, 2026-11-06)

- **Answers become checklists.** Steps carried out on the Mac appear as a card with progress, ticks saved with the chat, and a button wherever Otty can do the step: **Replace in Excel**, **Open**, **Click File › Export To › PDF…**, **Press for me** and **Copy**.
- **Nothing happens without a click,** and only in the app the question came from. Actions are looked up in main, so only what's on the card can run. Paste never sends Return and won't go into a password field. `open` only reaches web pages, installed apps, a list of Settings panes, and revealing files in the home folder.
- **Risky steps ask twice.** Delete, Send, Sign Out, ⌘Q and the like show a warning and **Sure?**, decided in code.
- **I'm stuck on this step** looks at the screen and asks, and the card updates in place. A menu that isn't there becomes a step to do by hand, and the next answer hears about it.
- **Quick view:** it stays open while there are steps to do, and has a slim box for follow-ups.

### Keep going: Otty works while you look away (D-22, 2026-11-06)

- **Answers keep running.** Moving to another chat, or asking something new from a hotkey, no longer stops an answer. Each chat has its own turn, up to three at once, and coming back picks it up, confirm card included.
- **Background research.** For a big question Otty offers a job on a card showing the whole brief. The job sees only that brief, can only search and read, and its report arrives as a normal chat with follow-ups.
- **Survives anything.** Jobs are saved step by step in `otty.db`, so they carry on after a quit or sleep. An unfamiliar address waits for an answer, even until tomorrow. One left for over a day asks before spending again.
- **Limits in plain code:** 24 rounds, 30 lookups, 15 minutes, and the same call three times each end in a partial report that says so. A lost connection retries, then pauses.
- **Activity** lists everything, with Stop, Allow, Keep going and Open. The otter shows a still marker while work runs.
- **Forgetting holds.** With **Remember my chats** off, nothing about a job is written. Forgetting a chat stops and removes its jobs.

### Otty learns about you (D-10, #17, 2026-11-06)

- **Memory that saves itself, in the open.** Otty notes what you tell it and what lasts, with no card. A quiet *Noted* line under the answer shows each one, with **Undo** and **Edit**, and stays in the saved chat. "Forget that…" works too.
- **Habits, counted on the Mac.** Your main apps, your answer language, the quick actions you use and asking for shorter answers build up over days, with no model call. Only counts are kept. Delete a habit and it stays gone.
- **Settings → What Otty knows about you:** grouped, each with its source, to edit, pause or delete, plus **Add something**, **Forget everything Otty knows** and a master switch. **Don't learn from this chat** is in the panel's header and the quick view.
- **The rules are in code, not the prompt.** A memory only counts as told if the user's own words ask for it. Sensitive things need that, and passwords, keys and codes are refused even then. On any turn with a capture, file or web result, a memory has to rest on what the user typed, so a hostile page can't plant one, however the model rewords it.
- **Cache-safe.** What Otty knows goes at the end of that turn's message, up to about 1,500 characters, and the latest note wins. If an earlier note stops being true, the next one says so.

### Math that's right, and instant (D-12, 2026-11-06)

- **Instant answers.** Type `17.5% of 2,340` and the result is there, with no model call, even offline. **Explain the working** hands it to the model.
- **A real calculator.** `calculate` takes every step in one call, in exact decimals, with percentages, units and statistics, behind an allowlist that refuses anything else before it runs. The chip appears already done, and tapping it copies the result.
- **Thinking only where it pays.** `mathTier` sorts each question locally. Only real problems turn on thinking for that turn, so other questions are no slower. **Think deeper** is now **Always think deeper**.
- **Rendered equations.** `$$…$$` shows as real math with KaTeX, from the bundle. Prices like $5 stay text, and an unfinished equation stays text until it closes.

### Foundations for Keep going (D-22 steps 0–1, 2026-11-06)

- **The tool loop has moved** to `loop.ts`, so a background job can share it. Nothing changes for the user.
- **Allowed tools are a real limit.** `ToolContext.allowed` is checked first thing in `runTool`, and Claude's web search now has to be asked for. Explain cards and titles no longer carry the search tool.

### Whole-screen shortcut (2026-11-05)

- **⌘⌥⇧Space captures the whole display under the cursor** in one press, with no crosshair. It's labelled **Whole screen** and follows the same tray rules as a snip. It's in the menus, the empty chat's tips and Settings, as a third shortcut.
- **Otty stays out of the picture:** its windows go invisible for the moment of the capture. It's sent at up to 2048 px, so text stays readable.
- **A shortcut another app owns now says so** in Settings, for all three, instead of just doing nothing.
- This is the shortcut from D-14. The paw cursor and frozen-screen overlay are still to come.

### Idle budget (D-16, 2026-11-05)

- **Measured for the first time,** with `OTTY_METRICS=1` (`metrics.ts`): idle Otty used 1.6% of a core, nearly all of it the otter's smooth float redrawing all day.
- **Now about 0.25%.** The float is stepped, and it only travels 1.5px, so it should look the same. Hidden windows pause their animations, and read 0.00%.

### Proofread card (D-17, 2026-11-05)

- **Check my writing.** A highlighted draft comes back with each change marked and a plain reason for it. It's a tile in the panel and a **check writing** key in the quick view.
- **The model writes, Otty marks up.** The model only returns the corrected text, and `shared/diff.ts` compares it with what was highlighted, so the marks are always true. Past 4,000 characters it shows the fixed text without marks.
- **Copy fixed text** and the answer's own Copy both give clean text. Drafts stay in their own language, and **In 中文** changes the reasons only.

### Chat titles written by the model (D-19, 2026-11-05)

- After the first answer, a background call writes a title of a few words in the chat's language, so Recent chats and search read better. The instant title stays if that fails, and it only runs when chats are remembered.

### Warm explain cards (D-18, 2026-11-05)

- **Cards open straight away.** The first three terms are fetched as soon as an answer ends, into one cache in main (`explainCache.ts`), so both windows share each call and ↵ "continue in chat" keeps them.
- **Failures aren't remembered,** so one network blip no longer sticks for the session. Cards use the least thinking, so **Think deeper** can't use up their limit.

### Read this page in one tap (D-15, 2026-11-05)

- **Summarize this page.** When Otty knows the page and nothing is highlighted, the panel offers a tile and ↵ in the quick view runs it. It works on every service that can read pages, and shows no card, because the address is the user's own.
- **It only offers what it can really read.** An address still has its query removed for privacy, but if that query mattered, like `youtube.com/watch?v=…`, Otty would be reading a different page, so it makes no offer. Tracking-only queries such as `utm_*` don't count.

### Web search and page reading beyond DeepSeek (D-20 step 5, 2026-11-05)

- **Claude searches the web for real**, with its own `web_search` tool: at most five searches an answer, with a "Searching the web" chip, and a long search resumes by itself. Each search is billed to the user's Claude account, and Settings → Privacy says so.
- **Every online service can read pages.** Without DeepSeek's reader, the Mac opens the page itself (`pageReader.ts`), so the site sees the user's internet address, and Settings → Privacy says that too.
- **Page reading keeps its checks.** It still asks before an unfamiliar address. Claude's `web_fetch` is left out because it would skip those checks. The reader only opens public addresses on normal web ports, and checks each redirect, so a hostile page can't send Otty to a router or anything else only this Mac can reach.
- Addresses in Claude's search results count as known. The model's own text and search words never do.
- **On this Mac** is labelled experimental in the picker.

### Pick up text (D-21, 2026-11-05)

- **Select the words in a picture.** **Pick up text** beside a snip opens it in a floating window with its words live: drag across them and press ⌘C, like text on a web page. ⌘A and **Copy all** work too. The window stays on top until it's closed, so the user can paste elsewhere and come back.
- **It all runs on the Mac:** no model, no key and no network. `otty-ocr` is a small Swift helper using Apple Vision, built by `tools/otty-ocr/build.mjs` and shipped in the app's resources. The picture reaches it over stdin, so it never touches disk, and it's gone when the window closes.
- **Tables stay tables.** Lines are sorted into rows (`readingOrder.ts`), because Vision reads a table column by column, and rows copy with tabs, so `copyFormats` pastes them as real cells.
- **What testing found.** Vision needs Chinese listed first or Chinese turns into symbols, but that hurts English ("due" read as "aue"), so the helper reads both ways and uses English for lines with no Chinese. A margin around the picture fixes text near an edge. Enlarging was dropped because it lost characters.
- A read takes about 0.4 s, but the first one after installing took 30–50 s while Apple's models loaded, so the window opens straight away and says "Reading the words…".

### Choose Otty's brain (D-20 step 4, 2026-11-05)

- **Pick a service, paste a key.** Settings and the welcome page now offer DeepSeek, Claude, OpenAI, On this Mac and Another service, and each fills in its own address and model (`shared/services.ts`). The address and API format sit under Advanced. DeepSeek stays the default.
- **One key per service.** Switching back never loses a key, and a key only ever goes to its own service. Before, the saved key went to whatever address was set. Keys from earlier versions move across on first launch, so upgrading needs no setup. A key that can't be unlocked counts as missing instead of crashing.
- **Each service says where things go,** both for questions and for web lookups, in Settings → Privacy.

### Any Anthropic-style server, including Claude (D-20 step 3, 2026-11-05)

- **Otty now speaks two API formats.** Set the server address, model and key, and pick **API format** in Settings: Automatic, OpenAI-style or Anthropic-style. Automatic goes by the address, so nothing changes for existing users.
- **Claude works** at `https://api.anthropic.com`, with `claude-sonnet-5-5` as the model to start on. It streams, uses tools and reads snips. Thinking blocks go back unchanged across tool rounds and turns, the prompt is cached, and a chat whose history changed quietly loses old thinking instead of failing.
- **Other Anthropic-style servers** get a plain request with none of Claude's extras. Their key goes out both ways, because servers differ, and with no key the SDK can't pick one up from elsewhere on the Mac.
- **Chats move between services.** A reply is only replayed to the server that wrote it. Anywhere else it's rebuilt from its text and tool calls.
- **A refusal shows a kind message** on any service, and the turn is forgotten. On Claude, the API first tries a fallback model (`fallbacks: "default"`).
- Friendly error messages are now shared, so both formats say the same thing.

### Local models and provider profiles (D-20 step 2, 2026-11-05)

- **Stretch goal, not fully supported.** Local models are implemented but have not been tested against a real Ollama or LM Studio.
- **A model on the Mac works with no key.** Point the model address at Ollama or LM Studio and Otty stops asking for one. Friendly messages cover the usual problems: the server isn't running, or the model isn't downloaded.
- **With a local model, nothing leaves the Mac.** Web tools aren't offered, the prompt says so, and `runTool` refuses a search even if the model asks for one by name. The key saved for an online service is never sent to it.
- **Each service gets what it expects** (`providers/profiles.ts`). Only DeepSeek gets the `thinking` field, which strict servers can reject. OpenAI gets `max_completion_tokens`. A model that can't use tools is asked again without them, because many local ones reject them outright.
- **The file budget follows the model's window:** the same 48K on DeepSeek, and much less on a small local model. Requests to DeepSeek are unchanged.

### One seam for every model service (D-20 step 1, 2026-11-05)

- **Nothing changes for users.** All the code that talks to a model service moved to `src/core/providers/`, behind a small `Provider` interface: `stream()` gives neutral events (text, thinking, whole tool calls, why it stopped) and `complete()` gives one short answer. `ChatSession`, explain cards and the connection test no longer know which service they're using.
- **The chat loop is now pinned by tests,** written against the old code first: the request shape, tool calls arriving in pieces, the tool limit, each friendly error, a lost connection, Stop, a failed turn, explain cards and the connection test.

### Cheaper, quicker follow-ups (D-12 step 0, 2026-11-05)

- **The system prompt no longer changes every second.** It ended with the time, so DeepSeek could never reuse its cache. It now depends only on settings, so a follow-up should only pay for what's new, and every new chat shares a cached start.
- **The time and answer language moved into a short note** at the end of each user message (`turnNote`), kept in the history exactly as sent. The chat still shows only the user's words. The time is now to the minute.
- **The Hong Kong writing guide is always in the prompt** when that home language is set, instead of only on Chinese turns. A test checks that each request starts with the previous one byte for byte, and dev builds log cache hits.

## 0.4.0 — Capture tray, web reading and saved chats (2026-11-05)

### Tables that paste as tables (2026-11-04)

- **A copied table lands as a real table.** Otty used to copy plain text, so Word got a mess of `|` marks. Text with a table now goes on the clipboard as HTML too, with borders and a shaded header, so Word, Pages and Mail paste a table. Its plain text is tab-separated, so spreadsheets get cells. This covers both `copy_to_clipboard` and the **Copy** button under an answer. Text with no table is copied exactly as before.
- **"Exactly as shown".** The prompt asks for every word, number and empty cell to be kept when copying a table from a screenshot. Tables sent as tab-separated rows or in a code fence are understood too.
- **Pasted HTML stays safe** (`copyFormats.ts`): pictures become their description, because Word would fetch a remote one, and only web and mail links survive.

### Safer answers and web reading (2026-11-04)

- **Answers can't load remote pictures.** A picture in an answer now shows only its description, because fetching it would send whatever its address held, with no click. Built pages also have a Content Security Policy, so they can only reach their own files.
- **`read_page` asks before opening an unfamiliar address.** It goes straight to addresses that came from the user, a search or a page, exactly as given (`knownUrls.ts`). Anything else shows a "Read this page?" card with the full address, so a tricked model can't quietly send private text to a stranger's server. Search no longer repeats the query in its "no results" message, which could have made an invented address look known.

### Fixes (2026-11-04)

- **Long window titles stay inside the window.** The app tag on a capture could run off the left edge of the chat; it now ends in an ellipsis.

### Saved chats on SQLite (D-3, 2026-11-03)
- **Chats now live in a small database, `otty.db`**, using the SQLite built into Electron's Node (`node:sqlite`): no native module, nothing to rebuild. Every turn costs the same however long the chat: saving a normal turn takes about 0.5 ms, opening a chat under 1 ms, and searching 2,000 chats about 35 ms.
- **The question is saved the moment it's sent**, just after the request goes out so it never delays the answer. If Otty is force-quit mid-answer, the question is still there.
- **"Keep chats for" 30 days / 1 year / forever** (Settings → Privacy, default 1 year) replaces the cap of 50 chats. Old chats are forgotten at launch, after each answer and when the setting changes. Recent chats lists the newest 500, and search reaches the rest.
- **Forgetting really forgets:** deleted chats are overwritten on disk (`secure_delete`, and FTS5 secure-delete while forgetting), and the write-ahead log is folded back in. "Forget all chats" rebuilds the search index, so it takes well under a second even for thousands of chats.
- **Upgrading is automatic:** the first launch imports `chats.json` in one transaction, before anything is shown, then deletes the file. If the import fails, the file stays and the import runs again next time. A database that can't be opened falls back to keeping chats for that session only.
- Search narrows with an FTS5 trigram index (`instr()` for 1–2 character terms such as 打印), then ranks the newest 200 candidates with the same rules as before (`store/search.ts`).
- The schema already has room for what's planned, so those features need no migration: `memories` with status and expiry (D-10), per-day `counters` for habits and usage, `chats.pinned` (pinned chats are never forgotten by retention) and `chats.learn`, message times, and `intent_feedback` with embeddings (D-1). Allowed values are checked in code rather than with CHECK constraints, so adding one never rebuilds a table. The JSON store is gone.

### Web search and page reading (D-9, 2026-11-03)
- With DeepSeek as the provider, **search_web is a real web search** (DeepSeek's Search API): five dated results with summaries, which Otty cites as links. Other providers, or a failed search, fall back to Wikipedia and DuckDuckGo as before.
- **New read_page tool** (DeepSeek's Fetch API): "summarize this page" reads the page in the app note, up to about 24,000 characters. Pages that need a sign-in can't be read; Otty says so and suggests highlighting instead.
- Same key, no new setting. Search results and page text are treated as information, never instructions. Settings → Privacy says what goes to DeepSeek.

### Capture tray (D-8, #13, 2026-11-03)
- **One question can carry up to 4 highlights and snips**, each with the app it came from. With the panel open, ⌥Space, ⌥⇧Space, a click on the otter and the panel's scissors add to its tray; two or more things offer **Compare these**, **Summarize all** and **Explain each**.
- **The quick view collects too:** **＋ add more** keeps it open while you highlight in other apps, and it no longer closes when you switch desktops.
- Messages now carry `captures[]`; chats saved before keep opening as one-capture messages.

### Builds and CI (D-4, 2026-11-03)
- **`dmg` workflow:** an unsigned Apple Silicon + Intel `.dmg` from **Actions → dmg → Run workflow**, on every `v*` tag (attached to a draft release), and on PRs that change packaging.
- `main` is protected by a ruleset: changes go through a PR, the `ci` check must pass, and force pushes and deletion are blocked.

## 0.3.2 — Painted Otty (2026-11-03)

### Painted Otty (2026-11-03)
- **Otty is now painted art instead of a code-drawn SVG.** Two frames, idle and eyes-closed, made from generated portraits. The eyes-closed frame flashes on top for a blink every 5 seconds, and is held as Otty's happy face. Thinking still bobs with rising bubbles, happy still wiggles, and reduced motion turns them all off.
- The floating otter now peeks up from the bottom of its green bubble, clipped to the circle.
- `tools/otty-art/prepare.py` turns the source art in `tools/otty-art/source/` into the shipped 512px WebPs in `src/renderer/src/assets/otty/`. It cuts out the white background with a soft edge, fades the shoulders out, crops to a square, and builds the blink frame from only the eye area of the eyes-closed art, so nothing else shimmers mid-blink. New expressions go through the same script.

## 0.3.1 — Quick view fixes (2026-11-03)

### Fixes (2026-11-03)
- **Quick view no longer opens cut off.** Opening it again after a shorter one could leave the card stuck at the old, smaller height, with the box and the esc / ↵ row spilling out of it. Since #12 the card is capped to its window, and it was reporting that capped height back, so the window never grew. It now reports the height its contents need.
- **Explain terms open in the quick view again.** Tapping one closed its card straight away: the quick view re-renders to make room for the card, and `Markdown` built its link renderer inline, so every re-render remounted the terms. The renderers are now module-level, with the answer's text and language passed through context.

## 0.3 — Find in and across chats, attach files (2026-11-02)

### Find in this chat (D-7, 2026-11-02)
- **⌘F in a chat** (or the new search button in the header) opens a find bar above the conversation. It highlights every match, says "2 of 5", and steps with ↵ / ⇧↵ or the arrows. Explain terms are searched too, buttons aren't. Esc closes the bar first.
- Same matching rules as chat search (English or Chinese, quotes keep a phrase), now shared from `src/shared/match.ts`. Highlights use the CSS Custom Highlight API, so answers keep streaming while the bar is open, and the view stays on the current match.
- **Search across chats moved to ⇧⌘F.** ⌘F still opens it when no chat is open.

### Attach files (D-6 v1, 2026-11-02)
- **Ask about files from your Mac:** the paperclip in the composer, dragging files onto the panel, or pasting a file copied in Finder. Up to 5 files per message, 25 MB each. PDFs (read page by page), Word `.docx`, pictures (PNG, JPEG, GIF, WebP, HEIC, TIFF) and text files.
- Files show as chips with their name, page count or thumbnail, "Reading…" while Otty reads them, and a friendly reason when it can't (scanned PDFs, unsupported types, too big, too many). With files and an empty box, ↵ runs **Summarize**; **Key points** and **Explain simply** are one tap away.
- Documents are read in a separate utility process (`pdfjs-dist`, `mammoth`), so a big PDF never freezes Otty. Answers cite pages. A message's documents share a budget of about 48K tokens; past it, Otty sends the first part and says so on the message ("Otty read the first 40 of 120 pages") and to the model.
- Privacy: files are only read, never copied. Saved chats keep the file name and the text Otty read, so a reopened chat can carry on; pictures are never saved. File names are searchable. Settings → Privacy says this plainly (no separate toggle).
- Not in v1 (in BRAINSTORM): attaching in the quick view, the Finder selection with ⌥Space, scanned PDFs on vision models, local retrieval for big files.

### Search across chats (D-5, 2026-11-02)
- **Search box at the top of Recent chats**, and **⌘F** in the panel jumps straight to it. It finds chats by their title, anything said in them and text captures, in English or Chinese (substring matching, so 「打印」 works without spaces). Every word must appear; quotes keep a phrase together.
- Results show a one-line snippet with the matches highlighted. Clicking one reopens the chat scrolled to the matching message, which glows briefly. Esc clears the search first.
- Under the hood, saved chats moved behind a `ChatStore` interface (`src/core/store/`). The JSON file is its first backend; one conformance test suite defines search for every backend, so SQLite (D-3) only has to pass it.

### Fixes (2026-11-02)
- **Quick view no longer looks frozen near the bottom of the screen** (#12). The card now always fits its window: when there isn't room, the answer shrinks and scrolls, so the esc / ↵ row stays visible. The card still asks main for the height it would like, so it grows back when there's space.

## 0.2 — Quick view, saved chats, home language (2026-11-02)

### Home-language help, 繁體中文（香港） (D-2, 2026-11-01)
- **"My other language"** in Settings and on the welcome page: English only, or 繁體中文（香港）. Hong Kong and Macau Macs default to it; choosing English only is remembered.
- **Answer language per turn:** an explicit pick, then a language the quick action implies, then the language you typed in (Han characters count against words, so "PDF 點樣 save?" is Chinese), otherwise English. Chinese answers use Hong Kong written Chinese, Traditional characters only, HK vocabulary (軟件, 打印, 電郵…), and keep on-screen English words like 「File」 as they are.
- **EN / 中 pill** for the next message (panel and quick view), and an **In 中文 / In English** button on the latest answer.
- **Quick actions are ids** resolved in main: Explain in 中文, Translate in either direction, and "What does it mean?" for a short phrase (also what ↵ does in the quick view for a single word).
- **Explain cards** open in their answer's language, show a 中文 line, and have an EN / 中文 toggle.
- Fix: with 中 picked and the question typed in English, answers came back in English, because the system-prompt note lost to the question's own language. The turn's user message now also carries a one-line language reminder (in the request only, never saved).
- Smoke-tested on a Mac: no Simplified characters or Taiwan / Mainland vocabulary seen, so the `opencc-js` drift guard isn't needed for now (parked in BRAINSTORM).

### Visual refresh (2026-11-01)
- A calmer, more polished look that keeps the otter's warmth. Neutrals do most of the work and meadow green is kept for actions. Outlines became soft hairlines, with two-layer shadows for depth. There's now a radius scale (6 / 10 / 14 / 18 / 24) so nested corners line up, and fewer type sizes and weights.
- **Quick actions** are an even grid of quiet tiles with icons instead of outlined pills. The first tile is the ↵ default and shows a key cap.
- The capture and its actions sit in one **context card**: highlighted text shows as a quote with a straw rule, under a small-caps label.
- The **composer** is a single field holding the snip tool, the text and the send button. It shows a soft focus ring.
- Tool use is a quiet status line ("Searched …") instead of badges. The app tag is plain metadata. Tip cards are a soft straw fill with no border. The explain card has a quiet "Ask more about this →" link.
- Dark mode uses its own deeper green for user bubbles. Scrollbars, key caps and the onboarding step dots were refined.
- `tools/ui-preview` (dev only, `ui-preview` in `.claude/launch.json`) renders the real panel and quick view in a browser with a mock `window.otty`, for UI work without the Electron app.
### CI (2026-11-01)
- GitHub Actions `ci` runs on every PR and every push to `main`, on macOS with Node 24. It runs `npm ci`, then typecheck, then tests (when there are any), then build. The Electron binary is cached, and a newer push cancels the older run.
- Dependabot opens weekly update PRs for npm (minor and patch dev-dependency bumps grouped into one) and for GitHub Actions.
- `package-lock.json` is no longer listed in `.gitignore` (it was always tracked, and `npm ci` needs it). The README has a CI badge.

### Polish (2026-11-01)
- Tool chips use UIcons (search, globe, copy, alarm clock) instead of emoji.
- When an answer finishes while no Otty window is open (for example, the quick view was dismissed by clicking elsewhere), the otter shows a straw-coloured dot until you open the panel or quick view.
- **Test** in onboarding and Settings now names the model that answered, and sends a tiny image to warn up front when the model can't see screen snips.

### App awareness and saved chats (2026-11-01)
- Each capture notes the frontmost app's name, window title and, for Safari and Chromium browsers, the page address with its query and fragment removed. It shows as a removable "In Safari · …" tag and is sent to the model as a short `[I'm using …]` note. It can be turned off in Settings → Privacy.
- Chats are saved (text only, `userData/chats.json`, last 50). Hotkey questions start a new chat instead of wiping the old one. The panel has a **Recent chats** view to reopen or forget chats, plus a "Remember my chats" switch and **Forget all chats**.
- Fix: a stopped turn could truncate the next turn's history. Turns now run one after another.

### Quick view and icons (2026-10-31 → 11-01)
- Hotkeys open a small ask-at-cursor **quick view**. ↵ "continue in chat" swaps it for the full panel, which shows the same conversation (`useChat`).
- UI icons moved to Flaticon UIcons (rounded set). Colours became tokens in `styles.css`. Added a custom tray icon.

## 0.1 — MVP scaffold (2026-10-31)

Built in one day along the original six-phase plan:

| Phase | What |
| --- | --- |
| 0 | electron-vite + TypeScript scaffold, windows, typed preload API |
| 1 | Floating otter bubble (SVG, drag, click / right-click), tray menu |
| 2 | Selection capture (⌘C trick, clipboard restore), `screencapture -i` snips, permission checks |
| 3 | Streaming OpenAI-compatible client, system prompt, agent loop with 4 tools and confirm cards |
| 4 | Chat panel: context chips, quick actions, explain-term pop-ups, tip cards, friendly errors |
| 5 | Onboarding (key, test, permissions) and Settings |

Electron 45 setup notes: a `postinstall` downloads the Electron binary, and the async clipboard API is used (see CLAUDE.md).
