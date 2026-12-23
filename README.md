# Otty 🦦

[![ci](https://github.com/eiffelcsy/otty-assistant-macos/actions/workflows/ci.yml/badge.svg)](https://github.com/eiffelcsy/otty-assistant-macos/actions/workflows/ci.yml)

A cute otter AI companion for macOS. It floats in a little pool on your screen and appears at your cursor. Highlight text or snap part of your screen and Otty explains it in plain words, with tap-to-learn pop-ups for tricky terms. Open it wide and it's a place of its own: a cove that changes with the hour, a Home that looks after your day, a calendar, and a Pouch for what you keep.

- **Click the otter** or press **⌥ Space** to ask about highlighted text
- **⌥ ⇧ Space** to snap part of your screen and ask about it
- **⌘ ⌥ ⇧ Space** to capture the whole screen in one press
- Collect several highlights and snips from different apps into one question ("compare these")
- **Drop files on the otter** and a new chat opens with them attached
- Attach PDFs, Word documents, pictures, text files, code and Jupyter notebooks. Keys and passwords in files, highlights and pages are hidden before sending
- Ask for a diagram, a picture or slides: drawn on your Mac, ready to copy, save as PNG or PDF, or present
- **Charts from your data:** "chart sales by month" on a CSV or a highlighted table, with every number worked out by Otty, not guessed
- **Pick up text:** select and copy the words in a snip, on your Mac with no AI involved
- **Summarize this page** in one tap, and **Check my writing** with each fix marked and explained
- **Gets to know you,** in the open: it shows what it notes, with Undo, and Settings lists all of it
- **Math that's right:** a typed sum is answered instantly on your Mac, and equations render properly
- **Do it with me:** steps become a checklist whose buttons paste, click menus and press shortcuts, only when you press them. **Show me** points Otty's paw at the button to press next, in the real app, and **Guide me** walks you through them all. Stuck starting? "I can't start the essay" gets small steps, and the first one goes on your calendar
- **Talk to Otty:** hold **⌃⌥T** and speak, in English or Cantonese. Your Mac turns it into words in the box, and you send them
- **A morning note,** if you want one: your day from your calendars and Otty's look-ups, waiting on Home
- **A deadline nudge,** if you want one: something due on Canvas, brought up once, with free time you can set aside for it
- **Work beside me:** 25 or 50 quiet minutes with Otty next to you, then one question about how it went
- **Otty speaks:** short lines over the floating otter, like "Copied!" or "Reminder set", when the chat isn't open
- **Lives on your desktop:** Otty is a whole otter that looks at your pointer, naps, and can swim about and sit on your windows, or stay in its pool. It moves out of the way when you click or drag, and never reads what you type
- **Keeps going:** answers carry on while you do something else, and big questions run in the background, right in the chat that asked, and end in a report you can keep as a doc, now or later, once or every Monday
- **Home** (⌘1) says how things stand in one sentence, shows what needs you, and has widgets you pick: today's calendar, Today, Looking after and your own tiles
- **A calendar of Otty's own** (⌘5), with your Apple or Google calendars beside it. "Block two hours on Thursday" asks first, and Undo takes it back
- **Connections:** Apple Calendar and Reminders, Google Calendar, Canvas, Notion, or any app with an MCP address, read-only first and each turned on by you
- **The Pouch** (⌘6) keeps the charts, diagrams and slides you liked, on shelves, even after their chat is gone
- **My tiles:** your own one-tap questions
- **Nothing hidden:** the Logbook lists what Otty did, what it changed (with Undo) and everything that left your Mac, and a monthly limit makes Otty ask before starting anything by itself
- **Help when something's wrong:** Settings › Help has How do I…, Send feedback and Copy diagnostics, each shown in full (never your chats or keys) before anything is copied
- **Updates itself** from GitHub releases, quietly, and never while nothing may leave your Mac
- Copied tables paste as real tables in Word, Pages and spreadsheets
- Saved chats with search (⇧⌘F) and find in a chat (⌘F)
- Help in English, or in 繁體中文（香港） when you want it
- Works with DeepSeek, Claude, OpenAI or any OpenAI-style or Anthropic-style server. Models on your Mac are experimental
- Tools: search the web, read a web page, open links, copy text, work out numbers, draw charts, add Apple Reminders, plan calendar events, read the apps you connected (side effects always ask first, and **Always for this site** stops repeat questions about a site you trust)

Docs: [Roadmap to 1.0](docs/ROADMAP.md) · [Functional requirements](docs/REQUIREMENTS.md) · [Dev log](docs/DEVLOG.md) · [Changelog](docs/CHANGELOG.md) · [Brainstorm](docs/BRAINSTORM.md) · [Autonomy direction](docs/AUTONOMY.md) · [Launch readiness](docs/LAUNCH_READINESS.md) · [First run](docs/FIRST_RUN.md) · [Efficiency](docs/EFFICIENCY.md) · [Design](docs/DESIGN.md) · [Rules and their checks](docs/RULES.md)

## Run it (on a Mac)

```bash
npm install
npm run dev
```

On first launch, Otty walks you through choosing a service, pasting its API key (stored encrypted via the Keychain) and granting permissions. To skip the key step in dev, you can also set `DEEPSEEK_API_KEY` in your shell.

> **Permissions in dev:** macOS grants Accessibility and Screen Recording to the app that launched Electron, such as Terminal, iTerm or VS Code. Allow that app in **System Settings → Privacy & Security**, then restart `npm run dev`.

## Build a DMG

```bash
npm run build:mac
```

Releases are signed with Otty's own self-signed certificate (not yet notarized), so the first open needs **System Settings › Privacy & Security › Open Anyway**. After that, Otty updates itself. Otty needs macOS 13 or later.

The `dmg` workflow on GitHub Actions builds and signs the same thing on every `v*` tag, with the update feed installed copies read.

## Check it

```bash
npm run verify:quick
```

Lint, typecheck and the unit tests for what changed: the same check a coding agent runs before it stops. `npm run verify` adds dead-code checks, every unit test held to coverage floors, the build and the release check, which is what CI runs.

```bash
npm run screens
```

Screenshots every UI preview scene in light and dark, and compares them with the committed ones (needs `npx playwright install chromium` once).

```bash
npm run smoke
```

Drives the real app with Playwright against a fake model, search and web (about 30 minutes for all of it, `-- --changed` for only what you touched; nothing leaves the Mac, and your own Otty and keychain are left alone). `npm run smoke -- --grep @gate` runs just the release gate. Steps marked ✋ in DEVLOG's smoke-test checklist still need a person.

## Stack

Electron + electron-vite + React + TypeScript. Model services are called from the main process, behind one adapter per API format: raw `fetch` for OpenAI's `/chat/completions`, and the Anthropic SDK for Anthropic's Messages. The default is DeepSeek, and the API key never reaches the renderer. What only a Mac can do (reading words in a picture, calendars, pointing at controls, the desktop pet, voice) is in small Swift helpers, built automatically by `npm run dev` and `npm run build:mac`.

```
src/
  shared/              IPC types and rules used on both sides: services, captures, diff, reading order, matching
  main/                Electron main: windows, hotkeys, capture, chat loop, tools, web, settings
  main/providers/      model services: one adapter per API format, and what each service needs
  main/store/          saved chats: ChatStore on SQLite, schema and search
  main/files/          attachments, read in a utility process
  main/jobs/           background and repeating look-ups
  main/connections/    calendars, Canvas, Notion and MCP addresses
  main/pet/            where the desktop otter goes
  main/net.ts          the one door out: every request, and "nothing leaves" with a local model
  preload/             window.otty bridge (contextIsolation, sandboxed)
  renderer/src/        React UI: bubble/ (the pool), quick/ (ask at the cursor), frame/ (the window's layout), home/, calendar/, pouch/, panel/ (chat, Logbook, onboarding, settings), pickup/, say/, point/ (the paw), viewer/, draw/
tools/                 ui-preview (renderer in a browser), smoke and eval (test harnesses), otty-art (painted frames), otty-rig (the moving otter), otty-ocr, otty-calendar, otty-hands, otty-pet-sensor and otty-voice (Swift helpers), release, verify
```
