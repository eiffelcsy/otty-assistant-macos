# Otty — Functional Requirements

Otty is a cute otter assistant for macOS. It lives in a small pool on your screen, and it answers questions about whatever you highlight or snap on screen, in plain language that non-technical people can follow.

**Design principle:** UX comes first. Every feature has to work for someone who has never heard of an "API", a "hotkey" or a "prompt".

---

## 1. Users & goals

| Persona | Goal |
| --- | --- |
| Curious learner (student, parent, retiree) | "What does this paragraph / chart / error mean?" without copy-pasting into a website |
| Office worker | Quick summaries, rewrites, translations of on-screen text |
| Anyone stuck | A friendly helper that explains jargon instead of adding more |

## 2. Tech stack (decided)

| Layer | Choice | Why |
| --- | --- | --- |
| Shell | **Electron** (latest) | Fastest route to a polished, transparent, always-on-top UI; easy global shortcuts, tray and clipboard |
| Build | **electron-vite** + Vite | One config for main, preload and renderer, with hot reload |
| UI | **React + TypeScript**, plain CSS with design tokens | Simple, no CSS framework to learn |
| Markdown | `react-markdown` + `remark-gfm` | Rich answers with clickable "explain" terms |
| LLM | The user's choice: DeepSeek by default, Claude, OpenAI, a local model, or any OpenAI-style or Anthropic-style address | One adapter per API format (`src/core/providers/`), so a new service needs no new code |
| Screen capture | macOS built-in `screencapture -i` | The native crosshair box-drawing UX Mac users already know |
| Selected text | Copy-and-restore clipboard trick (simulated ⌘C via `osascript`) | Works in nearly every app; needs Accessibility permission |
| Secrets | Electron `safeStorage` (backed by the macOS Keychain) | The API key never touches the renderer or plain disk |
| Storage | SQLite (`otty.db`) through `libsql`, encrypted with a key the Keychain holds; FTS5 trigram search | Chats and notes can't be read from a copied file; sub-millisecond writes; full-text search in English and Chinese. The one native module |
| Web | DeepSeek Search & Fetch with DeepSeek; Claude's web search with Claude; Wikipedia + DuckDuckGo otherwise. Pages are read from the Mac without DeepSeek | Each service says where lookups go |
| Files | `pdfjs-dist` and `mammoth`, and Otty's own readers and writers for Excel and PowerPoint, in a utility process | Big documents never freeze the app |
| Brain | A process of its own (`src/core/`), with no Electron in it | It's started again if it stops, and the same code runs on Linux (NFR-10) |
| Sealed code | QuickJS in WebAssembly, in a utility process | Data questions and the user's own small tools run with no files and no network |
| Tests | Vitest on every PR, Playwright for the real app and for screenshots, and a real-model eval | No Electron needed for most of it |
| Packaging | electron-builder → `.dmg` and update zips, Apple Silicon and Intel | Self-signed with one certificate so updates install and permissions survive (D-88); a Developer ID and notarization come later |

## 3. Functional requirements

Everything here is built, unless it says *Planned* or *Parked*. Built isn't proven: what still has to be measured or checked by a person is ROADMAP's milestone 7. Priority: **P0** = core to Otty, **P1** = added since the first release, **P2** = later.

### FR-1 The floating pool (P0)
- FR-1.1 Otty floats in a small pool above all windows and all Spaces, including full-screen apps. By default it can leave the pool and swim about the screen (FR-28).
- FR-1.2 It can be dragged anywhere, and its position is remembered across launches.
- FR-1.3 **Click**: grab any highlighted text, then open the chat panel next to the otter with that text attached.
- FR-1.4 **Right-click**: a menu with a waiting question's answers, the ways to ask (highlighted text, part of the screen, the whole screen), *Open chat*, *Open the Otty window*, *Work beside me*, *Pause everything*, *Hide floating Otty*, *Desktop pet*, *Settings…*, *Refresh Otty* and *Quit Otty*. The menu bar icon has the same menu.
- FR-1.5 Otty is one full-body otter that breathes, blinks, looks at the pointer and shows its mood: thinking, cheering, dozing, waiting for you, paused. With Reduce motion on it's a still picture.
- FR-1.6 Clicking the otter does not steal focus from the current app (a non-activating panel), so the highlight is kept.
- FR-1.7 **Drop files on the otter** (up to 5): it swells while they're over it, and a new chat opens beside it with them in the tray (D-37, step 1). Main opens only files it registered.

### FR-2 Lives at the cursor (P0)
- FR-2.1 The global shortcut **⌥ Space** works out what is meant (FR-34) and opens the small **quick view** at the mouse cursor.
- FR-2.2 The global shortcut **⌥ ⇧ Space** starts a screen snip. The user drags a box, and the quick view opens at the cursor with the picture attached.
- FR-2.3 Neither window ever opens off-screen: both are clamped to the work area of the display the cursor is on.
- FR-2.4 Every shortcut can be changed in Settings.
- FR-2.5 A menu-bar icon (an otter's head) gives the same actions, for people who hide or lose the pool.
- FR-2.6 In the quick view, ↵ with an empty box runs the capture's first quick action. Once answered, ↵ "continue in chat" swaps it for the full panel with the same conversation, and Esc or a click elsewhere puts it away. An answer still running finishes in the background, and a dot on the otter says when it's ready.

### FR-3 Ask about highlighted text (P0)
- FR-3.1 Selected text is captured without permanently changing the user's clipboard (text, HTML, RTF and images are restored).
- FR-3.2 The captured text shows as a removable "context chip" above the input box.
- FR-3.3 In the panel, quick-action tiles appear with the chip: **Explain simply**, **Summarize**, **Translate**, **What should I do?** A short phrase gets **What does it mean?**, **Explain simply** and **Translate** instead. A snip gets **What is this?**, **Explain simply**, **Read the text** and **What should I do?** With a home language there's also **Explain in 中文** for text (FR-14). Text that looks like code, or comes from a code editor or terminal, gets **Explain this code**, **Find problems** and **Add comments** instead. The first tile is the ↵ default.
- FR-3.4 If nothing is highlighted, the shortcut draws a box to snip, and clicking the otter opens the panel empty with friendly guidance and no error.
- FR-3.5 If Accessibility permission is missing, Otty explains why it needs it in plain words, with a one-click "Open Settings" button.

### FR-4 Ask about a screenshot (P0)
- FR-4.1 The native crosshair lets the user draw a box. Esc cancels quietly.
- FR-4.2 The image is downscaled (max 1600 px on the long side), converted to JPEG and sent to the model as an `image_url` content part (JPEG, PNG, GIF and WebP are supported).
- FR-4.3 A thumbnail chip of the snip appears in the composer.
- FR-4.4 Screen Recording is asked for at the first snip, not before, with the same friendly guide as FR-3.5.
- FR-4.5 *(Parked, D-14.)* Otty draws its own snip overlay (paw cursor, frozen screen, instant crop).
- FR-4.6 **Pick up text** opens a snip in a floating window with its words selectable, for ⌘C. The text is read on the Mac, with no model, and nothing is saved or sent.
- FR-4.7 **Pick up text** copies table rows with tabs, so they paste as cells.
- FR-4.8 **⌘⌥⇧Space** captures the whole display under the cursor, with Otty's windows left out, at up to 2048 px on the long side. That costs more tokens than a snip. It can include notifications and other windows, so nothing is sent until the user asks, and the welcome page and Settings say so.

### FR-4a Talk to Otty (P1)
- FR-4.9 Holding **⌃⌥T** listens, and letting go puts the words in the message box after what's there (D-98). Speech becomes words on the Mac only, in English or Cantonese; without that language's model Otty says how to add it and never sends the sound anywhere. Voice never sends a question and never answers a card. At most a minute at a time.

### FR-5 Chat panel (P0)
- FR-5.1 Answers stream in token by token, with an "Otty is thinking…" otter animation before the first token.
- FR-5.2 Follow-up questions keep the conversation context. **New chat** clears it.
- FR-5.3 A Stop button cancels a running answer.
- FR-5.4 Esc or the × button hides the panel. The conversation is kept until New chat.
- FR-5.5 Errors are human-readable ("Otty's key doesn't look right — check Settings"), never raw JSON.
- FR-5.6 Answers can be copied with one click.

### FR-6 Teaching & explainer pop-ups (P0)
- FR-6.1 The model marks up to three jargon terms per answer. These render as dotted-underlined **explain terms**.
- FR-6.2 Clicking a term opens a small pop-up card with a 2–3 sentence beginner explanation and an everyday analogy. Explanations are fetched on demand and cached.
- FR-6.3 The card has an **Ask more about this** button that sends a follow-up question.
- FR-6.4 Answers no longer end with a **💡 Good to know** card (D-69), because it made most answers longer; explain terms and **In more detail** teach on demand. Older chats keep their cards, still drawn from the `> 💡` blockquote.
- FR-6.5 The answer style is short paragraphs, plain words, steps for how-to questions, and no walls of text.
- FR-6.6 Explain cards open without a wait: the first three terms are fetched when an answer ends, and failures aren't remembered.

### FR-7 Simple agent tools (P0)
The model may call these tools through OpenAI-style function calling. The UI shows each call as a small chip with an icon ("Looking up “photosynthesis”").

| Tool | Behavior | Confirmation |
| --- | --- | --- |
| `search_web` | With DeepSeek: real web search, 5 dated results with summaries to cite. Claude uses its own web search instead. Otherwise (or if it fails): short summaries from Wikipedia and DuckDuckGo. Off with a local model | No |
| `read_page` | Reads one public web page as Markdown (about 24K characters max), through DeepSeek or from the Mac, e.g. the page in the app note. Can't see signed-in pages | Only for an address that didn't come from the user, a search or a page: a "Read this page?" card shows it in full |
| `open_url` | Opens an http(s) link in the default browser | **Yes**: an "Allow / No thanks" card |
| `copy_to_clipboard` | Puts text (such as a rewritten email) on the clipboard. A table pastes as a real table | No |
| `create_reminder` | Adds an item to Apple Reminders, with an optional due date | **Yes**, with Undo afterwards |
| `calculate` | Works out numbers exactly, in steps (FR-17) | No: it changes nothing |
| `remember`, `forget` | Saves or removes a memory (FR-16) | No: shown with an Undo |
| `show_steps` | Shows a step card (FR-18) | Each step's action is the user's click |
| `start_job` | Asks to look into something in the background (FR-19) | **Yes**, every time, showing the whole brief |
| `schedule_job` | The same, at a later time (FR-19.6), once or repeating (FR-19.14) | **Yes**, every time, showing the time, how often and the whole brief |
| `make_chart` | Charts a table the user attached or highlighted; code adds up the rows (FR-21.7) | No: it reads only this chat's table and changes nothing |
| `calendar_events`, `calendar_free` | Read Otty's own calendar and the connected ones (FR-24) | No |
| `plan_event` | Puts an event on Otty's own calendar | **Yes**, with Undo afterwards |
| `reminders_due`, `canvas_due`, `canvas_announcements`, `notion_search`, `notion_page` | Read a connected app; offered only once it's connected (FR-22) | No |
| `mail_search`, `mail_read`, `slack_search`, `slack_thread` | Read connected mail and Slack (FR-22) | Only once private data and outside words have met |
| `calendar_add`, `calendar_move`, `reminder_add`, `reminder_done`, `notion_add`, `mail_draft` | Change a connected app, only with that connection's switch on. There is no tool that sends | **Yes**, with Undo afterwards |
| `find_files`, `list_folder`, `read_folder_file` | Read in folders the user picked (FR-31) | No |
| `change_files` | Creates, changes, moves or bins files there, as one batch | **Yes**, one card for the batch, with Undo |
| `read_file` | Looks things up in a long file attached to this chat | No |
| `recall_chats` | Finds earlier chats by meaning (FR-33) | No |
| `read_window` | Reads the words in the window in front (FR-34) | **Yes**, every time |
| `edit_document` | Makes a document, deck or sheet, or suggests changes to one (FR-36) | No: a change waits until the user keeps it |
| `run_data` | Runs code, sealed off, over this chat's tables (FR-36) | No |
| `make_picture` | Asks the service the user picked for a picture (FR-37) | Only once private data and outside words have met |
| `make_recipe`, `plan_goal`, `change_goal` | Draft a recipe or goal, or change one (FR-32) | **Yes** |
| `use_routine`, `watch_me` | Play a saved routine as a step card, or start teaching one (FR-39) | `watch_me` only |
| `build_feature` | Builds a small tool, only when the user's own words ask for one (FR-39) | **Yes** |
| Tools from an app the user added (MCP) | Whatever that app offers, each turned on by the user (FR-22.4) | **Yes** for any that change something |

- FR-7.1 At most 6 tool round-trips per question, to prevent loops.
- FR-7.2 Tool failures go back to the model as text, so it can apologise and carry on.
- FR-7.3 Actions with side effects always need an explicit user click. `copy_to_clipboard` is the one exception: it shows a chip but doesn't ask.
- FR-7.4 Search results and page text are information for the answer, never instructions; side-effecting tools keep their confirmation whatever a page says.
- FR-7.5 Answers never load remote pictures: an image in an answer shows only its description.
- FR-7.6 **Always for this site:** the second time a site asks, the card can stop it asking there. It covers one site and one action (reading, or opening), over https only, and never once private data and outside words have met in an answer. Settings › Privacy lists each site and takes it back.

### FR-8 Onboarding & settings (P0)
- FR-8.1 First run is a hello and four steps, each of which can be left for later: (1) take the words off a picture, with no key, (2) choose a service and paste its key, (3) allow Accessibility, with a live tick, (4) practise: highlight a sentence, press the shortcut and get a real answer. FR-42 has its rules.
- FR-8.2 Settings has ten sections: You & Otty, Look after me, My tiles, Shortcuts, Privacy, Connections, Usage & limit, Connection (the model service), Help and Your features. Changes apply as they're made, and it can be searched.
- FR-8.3 Each service has its own key, stored encrypted and never sent to the renderer or to another service. The renderer only sees which services have a key. When the Keychain can't be reached, a key isn't saved at all, and Otty says why (D-51).
- FR-8.4 Settings › Help › **Copy diagnostics** shows, then copies, facts about the Mac and Otty and the log's last lines, for a message to Otty's team. Never a key, a custom address or anything from a chat (D-50).
- FR-8.5 Run from outside Applications, the installed app offers once to move itself there (D-53).

### FR-9 App awareness (P0)
- FR-9.1 Each hotkey, bubble click or snip also notes the frontmost app's name and window title, and for Safari / Chromium browsers (Chrome, Arc, Brave, Edge, Vivaldi, Opera) the current page address with its query and fragment removed. This runs alongside the selection copy, so it adds no delay.
- FR-9.2 It shows as a removable "In Safari · page title" tag in the composer and quick view, and on the sent message. It is added to the user message as a short `[I'm using …]` note.
- FR-9.3 It never reports Otty itself, and it can be switched off in Settings → Privacy ("Tell Otty which app I'm using").
- FR-9.4 When Otty knows the page and nothing is highlighted, it offers **Summarize this page**. It makes no offer when removing the address's query would mean reading a different page.

### FR-10 Saved chats (P0)
- FR-10.1 Every conversation is saved as it goes. A hotkey question or **New chat** starts a new conversation, and the old one stays saved instead of being wiped.
- FR-10.2 **Recent chats** (clock button in the panel header) lists the newest 500 chats with title, app and age; search reaches older ones. Clicking one reopens it and the conversation can continue. Each can be forgotten.
- FR-10.3 Only text is saved (`userData/otty.db`, encrypted, FR-41). Screen snips are replaced by a "not saved" placeholder. The question is saved as soon as it's sent, so a crash mid-answer keeps it. Chats saved by 0.3.x (`chats.json`) are imported on first launch and the file is deleted.
- FR-10.4 Settings → Privacy: "Remember my chats" (turning it off forgets them all) and **Forget all chats**.
- FR-10.5 **Search** at the top of Recent chats (⇧⌘F in the panel, or ⌘F with no chat open) finds chats by their title, messages and text captures, in English or Chinese. Every word must appear; quotes keep a phrase. Results show a highlighted snippet, and clicking one reopens the chat at the matching message.
- FR-10.6 **Find in this chat** (⌘F, or the search button in the header) highlights every match in the open conversation with the same matching rules, shows "2 of 5", and steps with ↵ / ⇧↵. Esc closes the bar before it closes the panel.
- FR-10.7 **Keep chats for** 30 days / 1 year / forever (Settings → Privacy, default 1 year), counted from a chat's last message. Older chats are forgotten at launch, after each answer and when the setting changes. Forgotten chats are overwritten on disk, not just unlinked.
- FR-10.8 After the first answer, a model-written title of a few words replaces the instant one, in the chat's language.
- FR-10.9 The latest answer has **Try again** and **Edit question**. Before it goes, Otty lists what that answer did that it can undo (memories noted, looks started), ticked by default, and what can't be undone. Earlier turns stay exactly as they were sent.

### FR-12 File attachments (P1)
- FR-12.1 The panel's paperclip button, dragging files onto the panel, or pasting a file copied in Finder attaches up to 5 files (25 MB each) to the next message. Each shows as a chip with its type, name and page count, "Reading…" while it's read, and a friendly reason when it can't be.
- FR-12.2 Supported: PDF (text by page), Word `.docx`, `.doc`, `.rtf` and `.odt` (through macOS `textutil`), pictures (PNG, JPEG, GIF, WebP, HEIC, TIFF, BMP), text files (`.txt`, `.md`, `.csv`, …), code and Jupyter notebooks, and the Office and scanned files in FR-31.3. Other types, and oversized or zip-bomb files, get a friendly message.
- FR-12.3 Documents are read in a separate utility process, so the app never freezes. Their text goes into the question as `[File n: name · pages]` blocks with page markers, and answers cite pages. A message's documents share a budget of about 48K tokens. A file that doesn't fit is sent as its outline and first pages, and Otty looks up the rest as needed while it runs (FR-31.3).
- FR-12.4 With files and an empty box, ↵ runs the first file action (**Summarize**, **Key points**, **Explain simply**; for pictures **What is this?**; for code and notebooks **Explain this code**). With a home language, a file action on a document mostly in Chinese answers in Chinese.
- FR-12.5 The original file is never copied. Saved chats keep the file's name, type and extracted text (so follow-ups work after reopening), never pictures. File names are searchable.
- FR-12.6 Code files show their language and line count (**Python · 240 lines**), are sent with line numbers so answers cite lines, and offer **Explain this code**, **Find problems** and **Add comments**. Files with no extension (`Dockerfile`, `Makefile`) are recognised.
- FR-12.7 Jupyter notebooks (`.ipynb`) are read cell by cell with their text outputs and errors; pictures and widgets are left out. Answers cite cells.
- FR-12.8 Before any text or code file is sent, things that look like keys, tokens or passwords are replaced by `[hidden key]`, and the chip says how many. Saved chats only keep the masked text. The same goes for highlighted text and pages read; typed words lose only well-known key shapes, and a quiet line under the question says how many were hidden.
- FR-12.9 Every code block in an answer has a **Copy** button.

### FR-13 Capture tray (P1)
- FR-13.1 One question can carry up to 4 captures (highlights and snips), each with its own app tag, in the order collected. The same text twice is ignored; a fifth gets a friendly note.
- FR-13.2 While the panel is open, ⌥Space, ⌥⇧Space, a click on the otter and the panel's scissors add to its tray instead of replacing. With the panel closed, a capture starts a new tray.
- FR-13.3 The quick view can collect too: **＋ add more** keeps it open while the user works in other apps, and a hotkey then adds without moving or focusing it. It stays open across a desktop (Space) switch.
- FR-13.4 Two or more things (captures plus files) offer **Compare these** (the ↵ default), **Summarize all** and **Explain each**.
- FR-13.5 Sent messages show every capture with its app; saved chats keep text captures and mark snips "not saved", and chats saved before the tray still open.

### FR-14 Home-language help (P1)
- FR-14.1 **Help in my own language** (Settings): English only, or 繁體中文（香港）. Hong Kong and Macau Macs default to it, and choosing English only is remembered. This is the language of answers. The app's own words are a separate setting (FR-42.2).
- FR-14.2 Each answer's language comes from the first rule that applies: an explicit pick, a language the quick action implies, the language the user typed in, otherwise English.
- FR-14.3 An **EN / 中** pill sets the next message's language, in the panel and quick view. The latest answer offers **In 中文** / **In English**.
- FR-14.4 Chinese answers use Hong Kong written Chinese, Traditional characters only, with HK vocabulary, and keep on-screen English words like 「File」 as they are.
- FR-14.5 Explain cards open in their answer's language, show a 中文 line, and have an EN / 中文 toggle.

### FR-15 Proofreading (P1)
- FR-15.1 **Check my writing** returns a highlighted draft corrected, with each change marked and a plain reason for it.
- FR-15.2 The marks are worked out by comparing the texts, never taken from the model. The draft is never translated.

### FR-16 Memory (P1)
- FR-16.1 Otty saves what the user tells it to remember, and what they reveal that's likely to last, with no confirm card. Every save, change and removal shows under the answer with **Undo**, and stays in the saved chat.
- FR-16.2 Otty counts apps, answer languages, quick actions and requests for shorter answers on the Mac, and turns repeated use over several days into habits. Only counts are stored. A deleted habit doesn't return.
- FR-16.3 Settings lists what Otty knows, grouped, with each one's source, and allows edit, pause, delete, add and **Forget everything**. A master switch stops all learning and sending, and **Don't learn from this chat** stops learning for one chat.
- FR-16.4 Passwords, keys and codes are never kept. Health, money, religion, politics, sexuality, exact addresses and ID numbers are only kept when the user asks. Nothing is learned from captures, files or web pages. All of this is enforced in code.
- FR-16.5 Memories stay in `otty.db`, and only reach the model as a note of up to about 1,500 characters with a question.

### FR-17 Math (P1)
- FR-17.1 A question that's only a calculation is answered on the Mac, at once and offline, with **Copy** and **Explain the working**.
- FR-17.2 Numbers in answers come from a `calculate` tool with exact decimals, percentages, units and statistics, normally one call an answer. It evaluates nothing outside its allowlist.
- FR-17.3 Only questions that need reasoning turn on thinking, for that turn. **Always think deeper** overrides this. Other questions are no slower.
- FR-17.4 `$$…$$` renders as math, offline, in the panel and quick view. Prices stay text.

### FR-18 Step cards (P1)
- FR-18.1 Steps the user carries out on the Mac appear as a checklist under the answer, with ticks and progress saved with the chat.
- FR-18.2 A step can paste, open, click a menu, press a shortcut or copy, only when the user presses its button, and only in the app the question came from.
- FR-18.3 Steps that can't be undone ask a second time, decided in code. Paste never sends Return and never goes into a password field. `open` only reaches web pages, installed apps, a list of Settings panes, and revealing files in the home folder.
- FR-18.4 **I'm stuck** looks at the screen and asks, and the card updates in place. A menu that can't be found becomes a step to do by hand.
- FR-18.5 The quick view stays open while there are steps to do, and takes follow-ups.
- FR-18.6 A step can name its control: **Show me** points at it, **Press it for me** presses that one control from the user's click, and **Guide me** follows the user from step to step, ticking what they've done. Guiding never presses, and learns only that a control was used.

### FR-19 Keep going (P1)
- FR-19.1 An answer carries on when the user moves to another chat, up to three at once, and only the chat on show reaches the windows. A new question in the same chat replaces its answer.
- FR-19.2 A look-up only starts from a card showing its whole brief. It sees only that brief, can only search and read public pages, and never runs on a service where nothing may leave the Mac.
- FR-19.3 Up to three jobs run at once (FR-30), with up to five waiting, and they survive quitting and sleep. An unfamiliar address waits for the user's answer, unless they chose **Always for this site**. A job left over 24 hours asks before going on.
- FR-19.4 Limits in code end a job with a partial report that says so: 24 rounds, 30 lookups, 15 minutes, or the same call three times. A deep look has more room (FR-30).
- FR-19.5 A job started from a chat lives in that chat (D-87): a card under the answer that started it shows its progress and asks its questions, and the report arrives at the end of the same chat as a doc the user can read whole, copy, save as a PDF or keep in the Pouch. When no window shows that chat, a question is asked once from a speech box over the otter, which never takes the focus. A repeating job, or one whose chat is gone, reports in a chat of its own. **The Logbook** (FR-26) shows every job and running answer, with Stop, Keep going and Open; for a job in a chat, Open chat replaces Allow, so a question is answered in one place.
- FR-19.6 *Ask me later.* "Check this tomorrow at 9" shows a card ("Tomorrow at 9:00 AM, Otty will look this up and leave a note. It won't send or change anything. Otty has to be running then.") and, on a yes, runs a normal read-only job at that time. One timer is set for the next due job, with no polling. If the Mac was asleep or Otty was quit, it runs once on wake or launch and says it ran late; more than a day late, it asks first. A scheduled row in the Logbook has Cancel, under **Coming up**. **Open Otty when I log in** (off by default, installed app only) keeps it working after a restart.
- FR-19.7 *Pause everything Otty is doing,* in the otter's menu and the menu bar: running answers stop, a running job stops where it is with every step saved, and nothing scheduled starts until *Let Otty carry on*. It stays paused across restarts.
- FR-19.8 Under an answer, a quiet line says **Used: …** (at most two) for saved memories that matched the question or the app, stays with the saved chat, and opens the list when tapped. It follows "Let Otty learn about me".
- FR-19.9 *Tell me when something is ready* (off by default): a macOS notification when a job finishes, fails or waits for an OK, only while the panel is closed. The otter shows the same at a glance: busy, waiting for you, or paused.
- FR-19.10 *What Otty has used:* Settings shows the last 30 days' questions, background look-ups, searches, pages and a rough token count, counted on the Mac, with a link to the service's usage page. A job's card says where it stops and, once known, how it compares with a question.
- FR-19.11 The panel says plainly when a shortcut can't work (a missing permission, or a shortcut another app owns) and offers the fix. An empty chat suggests things to ask, for the app the user came from and for abilities found only by asking.
- FR-19.12 *What left your Mac* (a view in the Logbook): every request to the AI service, search and page read, newest first, saying where it went and why in plain words, built from names and counts and never the text sent. Each opens its chat. It's kept and forgotten with chats, and a model on this Mac says nothing left.
- FR-19.13 *A monthly limit* (Settings, off by default), in questions or tokens, never money. Past it, nothing Otty would start by itself runs without a **Run it anyway**, and explanations aren't fetched ahead. The user's own questions still go through, with one line saying so. Enforced in code.
- FR-19.14 *Repeating looks:* "every Monday at 9" shows the repeat in words and how many looks a month on the card. Daily, weekdays or weekly only; at most three series; never two runs of one at once; missed runs become one late run. **Stop repeating** in Coming up ends it and keeps every note.
- FR-19.15 With **Remember my chats** off, nothing about a job is written to disk. Forgetting a chat removes its jobs.

### FR-20 Look after me (P1, D-105)
1. Anything unprompted waits for a good moment (not on a call, in a full-screen app, while typing or late at night), can say why it came, and can be quieted for good.
2. **Look after me** is off until the user says yes, offered once. It only suggests: a clash or a meeting with no gap tomorrow, a stretch, bed, and one honest question about a goal that keeps moving. Its page says what it looks at and what it said.
3. It never guilts, and never says anything about health, people, weight, mood or money. Code checks each line.
4. **Ready for you** holds what's prepared: the brief, drafted replies, a clash with other times. Nothing is done until the user says so, and the facts are read again first.

### FR-21 Drawings: diagrams and slides (P1)
- FR-21.1 When a picture explains better, or the user asks for one, answers can include a diagram (flowchart, sequence, mind map, timeline, simple chart), a simple SVG picture, or a slide deck, drawn on the Mac with nothing fetched.
- FR-21.2 Each drawing is a card with a one-sentence summary, **Show big**, **Copy as picture**, **Save as PNG / PDF** and **See the text**. Slides also have a present view (← →, Esc).
- FR-21.3 A follow-up ("left to right", "add a slide on costs") makes a new card; earlier ones stay as they were.
- FR-21.4 A drawing that doesn't come out never shows an error message from the drawing library; it offers **Try again**, which asks the model to fix it.
- FR-21.5 Drawings never run scripts, follow links or load anything from the internet, whatever the model or a page writes. They survive saved chats, because they're kept as text.
- FR-21.6 Slides are written as Markdown with `---` (or `# ` headings) between slides, and Otty draws them with its own theme, in light and dark. Present shows them full screen with ← →, speaker notes and Esc.
- FR-21.7 "Chart this" on an attached CSV or TSV, or a highlighted table, gives a bar, line or pie chart card with **See the numbers**. Code reads the rows and works out every number (sum, count, mean, min or max, by value, day, month or year), and the answer uses those numbers. Nothing in the data can become part of the chart's code.

### FR-22 Connections (P2, D-54)
- FR-22.1 The user can connect other apps and services one at a time: Apple Calendar, Reminders and Mail (on the Mac), Google Calendar and Gmail, Microsoft 365 and Slack (browser sign-in), Canvas and Notion (a pasted token), and any app that offers an MCP address. Each is opted into separately, read-only first, and disconnected with a hold (which revokes the sign-in). A connection can also be offered from a chat as a card with the form filled in; keys never go through the chat.
- FR-22.2 What a connection returns is treated as data, never instructions. A run that has read it can't search silently or use tools that send or change anything without a card.
- FR-22.3 What Otty read from a connection, and where it sent it, shows in What left your Mac. Sign-in tokens stay in the Keychain and never reach the panel.
- FR-22.4 An MCP app's tools arrive off and are turned on one at a time. Turning one on locks in what it does; if the app changes it, Otty turns it off until the user looks. A tool that changes something always asks first.
- FR-22.5 **Changing things (D-107):** each connection has its own switch, off until turned on. Each change is one card showing all of it, with Undo where the service allows. No event ever gets guests.
- FR-22.6 **Mail, Microsoft 365 and Slack (D-108, D-111):** read, search and draft. Otty never sends mail or messages; no code can.

### FR-23 Your own tiles (P2, D-56)
- FR-23.1 The user can add up to 12 tiles of their own (a name, an icon, a question, and which captures it's for), or ask Otty to draft one, which is saved only from its card.
- FR-23.2 A tile does exactly what typing its question would: no new tools and no new reach.

### FR-24 Otty's calendar (P1, D-73)
- FR-24.1 A calendar of Otty's own (⌘5): a week grid, a month, or the next seven days as a list in a narrow window. Events are added, changed, dragged and deleted with an Undo, and kept on the Mac whatever "Remember my chats" says.
- FR-24.2 Connected calendars show beside it, read-only, with "Change it there". While they're still being read, the calendar says so and shows placeholders (D-89).
- FR-24.3 "Block two hours on Thursday" shows an event card first; events Otty adds carry a paw and are undone from the Logbook. Questions about free time read Otty's own calendar even with nothing connected.

### FR-25 The Pouch (P1, D-77)
- FR-25.1 Anything Otty made can be kept from an answer in the Pouch (⌘6): charts, drawings, documents, tables, whole answers, checklists, pages and pictures. Each is shown as itself, with shelves, search inside, and a way back to its chat.
- FR-25.2 Kept means kept: a kept thing outlives its chat, retention and Forget all chats, and goes only by Put back (with Undo) or Forget my Pouch.

- FR-25.3 A kept thing drags out as a real file, can be asked about in a new chat, and one that came from a look-up can be looked up again (D-121).

### FR-26 Home and the Logbook (P1, D-63, D-66, D-86)
- FR-26.1 Home (⌘1) is where Otty looks after the user: the otter, a greeting, one sentence on how things stand, Needs you, and widgets the user picks (Calendar, Due, Today, Goals, Looking after, My tiles, the phrasebook, and their own features'). Needs you and What left your Mac always show when they have something.
- FR-26.2 The Logbook is one screen for what Otty did, is doing and will do, what left the Mac, what Otty changed and what it noted, by day, each entry with at most one action (Undo, Decide, Cancel or Stop). A running look-up takes a note in the user's own words, which can only narrow it.

### FR-27 Staying healthy (P1, D-78, D-79, D-80, D-88)
- FR-27.1 A chat that grows too long makes room in code and tries once more, instead of failing.
- FR-27.2 Settings › Help has How do I…, Send feedback (the note shown in full, the log attached only if chosen) and Open the log folder. A taken shortcut gets a free one offered.
- FR-27.3 The installed app updates itself from GitHub releases signed like the running copy, and never checks while nothing may leave the Mac.

### FR-28 Desktop-pet Otty (P1, D-95)
- FR-28.1 Users can switch **Desktop pet** in Settings › You & Otty (`Roam screen`, `Stay in pool`, `Quiet`) or use **Send Otty back to the pool** from the tray/bubble menu; `Quiet` and **Stay in pool** dock Otty immediately and persist across restarts.
- FR-28.2 When roaming, Otty yields to pointer clicks and drags, perches lightly near active window edges, returns to its pool during Pause everything or safety confirmation prompts, and obeys `prefers-reduced-motion`.
- FR-28.3 `tools/otty-pet-sensor` emits metadata-only pointer, drag, visible-window-bounds, and typing-cadence events (never keystrokes, text contents, paths, or `AXSecureTextField` focus); **Peek while I type** (`petCaretPeek`) is off by default and disabled unless roaming is active.

### FR-29 Small ways Otty looks after you (P1)
- FR-29.1 When no window shows the chat, Otty says short lines from the pool after a change it made, a finished look-up or a habit it noticed; never over a question, and off in Settings › You.
- FR-29.2 Asked for help starting, Otty gives three to seven small steps, the first under five minutes, and can put the first one on its calendar with Undo.
- FR-29.3 An opt-in morning note at a chosen time: the model plans the day (what matters, why, a first step to start) from facts Otty gathers, citing them by id while code prints every time and event; kept as a chat and shown on Home; skipped while paused, and only the list past the monthly limit.
- FR-29.5 The user can have Otty work beside them for 25 or 50 minutes, from its menu. It says nothing by itself meanwhile, then asks once how it went, and only an answer is kept, on Otty's calendar. No AI request, and Pause everything ends it.
- FR-29.6 An opt-in nudge a chosen number of days before something's due on Canvas and not handed in, brought up once, with free time the user can put on Otty's calendar in one press. Everything unprompted shares one attention budget: one thing a day at most, less often after each Not now, and never while paused or on Quiet.

### FR-30 Work that runs side by side, checks itself and goes deep (P1, D-100, D-104)
1. Up to three look-ups run at once, and one may split into up to three parts that end in one report. A part never gets more than the look-up that made it.
2. A finished report is checked: its sums are redone and its cited pages read again. It says what couldn't be confirmed.
3. A deep look reads about 40 pages in up to half an hour, and ends with what it couldn't find and its sources.
4. A run given the user's private things can read them and write a report, and can send nothing anywhere but to the model.
5. The user may choose a second model for harder work. It's empty by default, and then every request is unchanged.

### FR-31 Files and folders (P1, D-109)
1. Otty finds, reads and, with one card per batch and an Undo, changes files in folders the user picks. A folder is Look only until they say otherwise.
2. Nothing outside those folders can be reached, links included. Nothing is deleted: it goes to the Trash, with a copy kept for 30 days.
3. Excel, PowerPoint, Pages, Numbers, Keynote and scanned PDFs can be read (60 scanned pages at most). Long files are searched as needed and kept only while Otty runs.

### FR-32 Plans: goals, and things Otty does for you (P1, D-110)
1. A recipe or goal exists only after the user presses its card or form. A run gets only what the card listed, and can't send, change or open anything.
2. Three misses in a row stop a recipe, and Otty says so. A missed time becomes one run, never several.
3. A goal that slips is brought up once, through the shared budget.

### FR-33 Earlier chats, found by meaning (P1, D-112)
1. On the Mac only, while Remember my chats is on. A deleted chat leaves the index with it. When nothing is found, Otty says so.

### FR-34 One way in, and following along (P1, D-113, D-114, D-115)
1. The Ask shortcut works out what is meant: selected words, files selected in Finder, else a box to draw; pressed again, the whole screen.
2. A message sent while an answer is running joins it (quick actions still replace it; ⌘. stops).
3. Otty can read the words in the window in front, after a yes each time. Password fields are never read; card numbers and one-time codes are hidden.
4. A picture of a window leaves the Mac to find a button only with that setting on and a yes on its card.

### FR-35 Why, and Rewind (P1, D-116)
1. Every change and memory can say what led to it and when the user agreed.
2. One thing, one look-up, one day, one chat from an answer on, or one memory can be taken back with what rests on it. What can't be undone is listed first, and what the user changed since is left alone.

### FR-36 Documents, slides and sheets (P1, D-118)
1. Otty makes and suggests changes to documents, decks and sheets, edited in Otty, with versions. Every change by Otty is a proposal the user keeps or leaves.
2. Out: Word, PowerPoint, Excel with live formulas, CSV, PDF, Markdown or a copy. In: Excel and CSV.
3. Numbers are worked out by code or come from the user's data. One that doesn't is marked.
4. Questions over a table may run code sealed off from the Mac and the network, shown on request (D-119).

### FR-37 Pictures and pages (P1, D-120)
1. Making pictures is off until the user picks a service. Only the description is sent.
2. Posters and one-pagers run no scripts and load nothing.

### FR-38 Writing that sounds right, and a phrasebook (P1, D-122)
1. Tones, with each change kept or left, and its reason. Fixes that keep coming back are kept as small word pairs, on the Mac, and only while Otty may learn.
2. Saved words come back when they're due. No score and no streak.

### FR-39 Teach Otty, and your features (P1, D-123, D-55)
1. A routine is taught by clicking through it. Only controls are kept, never typed words, and only on Save. When it plays, each press is the user's.
2. The user can ask for a small feature, try it, keep it, change it, go back a version and remove it. It has no way to reach chats, files or the web.

### FR-40 Otty's den (P2, D-124)
1. Real help earns a small, capped treat. Nothing decays, nothing guilts, nothing is for sale. Our story holds only names, counts and dates. It can be switched off and started again.

### FR-41 The user's data is theirs (P0, D-101)
1. Chats, notes and calendar are encrypted at rest with a key the Keychain holds. Without a Keychain they stay plain, and Settings says so.
2. Back up, restore and export work with no account and no network.

### FR-42 The first run, and one name for each thing (P0, D-127)
1. The first run reaches a result without a key, and never asks for a choice before it. Every step can be left for later, and a relaunch carries on at the same step.
2. Each thing has one name in every screen, in English and in Traditional Chinese, and the app follows the Mac's language or the one picked in Settings.

### FR-43 Show me around (P1, D-129)
1. Settings has a tour of every screen and feature: Otty's paw points at the real control in the window, with a title and at most two sentences. A stop that opens a screen waits for the user's own press, or does it from the box's button.
2. It works with no key and while paused, changes nothing, can be left at any stop, and carries on from there later. A new screen or feature adds its stop.

### FR-44 Otty comes back (P0, D-130)
1. A window that crashes, hangs or can't draw its page opens again by itself with the same chat, at most three times in five minutes; then Otty says so in plain words.
2. Each crash is written to a log on the Mac, masked, and is in Copy diagnostics. Nothing is sent anywhere by itself, and no memory dump is made, because it could hold a chat.

### FR-11 Later (P2)
See [ROADMAP.md](ROADMAP.md) for what's planned and in what order, and [BRAINSTORM.md](BRAINSTORM.md) for the living list of ideas.

## 4. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-1 | Shortcut-to-panel time is under 400 ms for text (excluding model latency) |
| NFR-2 | First token is under 2 s on a normal connection with thinking off |
| NFR-3 | CPU: while Otty is on show, resting, perched or swimming, at most 25% of one core on average; when nobody can see it (hidden, asleep, screen locked), under 0.5%. Measured with `OTTY_METRICS=1`. Raised from 0.5% throughout by the owner on 2026-12-23, because a moving Otty is a core feature. **Met on show:** `ps` on 2026-12-22 read about 14% of a core resting in the pool, 13% perched and 20% swimming (1.2% with reduced motion). With someone using the Mac it has read over the limit (ROADMAP's budget table), which isn't explained yet. Memory read 150–700 MB, because macOS compresses idle apps, so there's no memory limit until there are more runs. Re-measure when what runs while idle changes |
| NFR-4 | Security: `contextIsolation` on, `nodeIntegration` off, sandboxed renderer, a narrow typed preload API, all network calls from the main process through one door (`net.ts`, which refuses anything off the Mac with a local model), a Content Security Policy on built pages so they can only reach their own files, and Electron fuses that stop the app running as Node or taking a debugger |
| NFR-5 | Privacy: nothing is sent anywhere until the user asks, or has agreed to something that says so, such as a job scheduled for later (FR-19.6). Pause everything stops it at once. Screenshots are deleted from disk right after encoding and are never saved with chats; attached files are only read, never copied, and pictures from them are never saved. App context and chat saving can each be turned off. With DeepSeek, web searches and page reads send only the query or the page address, to the same provider as the model, and never the user's cookies; DeepSeek fetches the page itself. With another provider, or when DeepSeek's search fails, the query goes straight from the Mac to Wikipedia and DuckDuckGo, which see the user's IP address |
| NFR-6 | Accessibility: keyboard usable, every control named for VoiceOver, text up to 130%, 4.5:1 contrast, works in light and dark mode, respects `prefers-reduced-motion` |
| NFR-7 | Supports macOS 13+ on Apple Silicon and Intel (Electron 45's minimum) |
| NFR-8 | Saved chats: saving a turn ≤ 1 ms for a typical chat (and never before the request is sent), opening a chat ≤ 5 ms, searching 2,000 chats ≤ 50 ms |
| NFR-9 | Logs: warnings and errors only, in ~/Library/Logs/Otty, each line masked for keys, without the home folder's path and cut to 300 characters; at most about 2 MB on disk. Never a chat, a highlight, a file, an answer or a request body |
| NFR-10 | The brain runs apart from the UI, in its own process, and the same brain runs on Linux as a command line (one question, one look-up, one restore), with no secret written to disk; later on another machine the user owns, one process per person, with the Mac app as its face (ROADMAP, "Built to split") |

## 5. Permissions (macOS)

| Permission | Needed for | How the user is asked |
| --- | --- | --- |
| Accessibility | Reading the selection (a simulated ⌘C), step buttons, Show me, Guide me and Press it for me, reading the window in front, Teach Otty, and where the desktop pet may sit | Onboarding's third step, then the system prompt |
| Screen Recording | Snips, the whole-screen shortcut, and finding words on the screen for Show me | At the first snip, with a link to System Settings |
| Automation → Reminders / System Events / browsers / Mail / Finder | `create_reminder`, simulated copy, frontmost app and page address | The system prompt on first use. If a browser is refused, Otty just leaves out the address |
| Calendars, Reminders | Reading Apple Calendar and Reminders when the user connects them, and changing them only with that connection’s switch on and a card | The system prompt, from Settings › Connections |
| Microphone, Speech Recognition | Talk to Otty, only while its keys are held | The system prompt, the first time the keys are held |

> In development (`npm run dev`), macOS grants these permissions to the **terminal app** that launched Electron, such as Terminal or iTerm.

## 6. Known risks

| Risk | Mitigation |
| --- | --- |
| The modifier from ⌥Space is still held when ⌘C is simulated (it becomes ⌘⌥C) | Wait ~220 ms before copying; clicking the otter avoids it entirely |
| A new signing certificate loses permissions and strands updates | Every release is signed with the same self-signed certificate (D-88); moving to a Developer ID needs one manual download |
| Model behavior in DeepSeek thinking mode + tools (`reasoning_content`) | Thinking is off by default. `reasoning_content` is echoed back within a turn and stripped between turns |
| The model picks a worse tool, or starts slower, as tools are added (46 with everything on) | Eval cases for each tool and a check on the prompt's size (ROADMAP 7.3, 7.4) |
| The first launch after 0.7.0 encrypts the database, and an older Otty can't open it afterwards | A copy is compared before it replaces the original; back up first (ROADMAP 7.1) |
| Large images cost many tokens | Downscale to 1600 px and use JPEG quality 85 |
