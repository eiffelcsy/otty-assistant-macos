## Changelog

**The first run, one name for each thing (D-127).** A new person now meets Otty on the cove, takes the words off a painted poster without any key, then connects a model in three numbered steps (a key copied on DeepSeek’s page is offered with one press on the way back), switches on Accessibility with a drawing of the exact switch, and practises the shortcut until Otty cheers. Every step can be left for later, Return is the main button, Back is always there, and a relaunch carries on at the same step. The language question is gone. Every word was gone through again against one glossary that a test now holds: snip, look-up, Notebook, Logbook, key, service, chat; counts agree (“4 need you”); no “please” or “AI service”. The UX review is finished and its rule is part of DESIGN’s polish bar.

## Smoke steps

1261. Start Otty with no settings, press Show me, Pick up its words, Copy all, Next, paste a key, Save & test, Next, Next, highlight the sentence and press ⌥Space, then ↵ → the answer arrives and Otty says it works in any app; nothing had to be chosen before the poster. ✋ a real Mac with a free screen: the hotkey and the focus
1262. At the key step, copy a DeepSeek key and come back to Otty → Paste the key you copied is offered; pressing it saves and tests. ✋ with the real DeepSeek page
1263. Press Skip, then Later at each step → Home works (calendar, Pouch), and tiles that need a model are greyed with “Needs a model”.
1264. Quit at the key step and open Otty again → it is on the key step.

✋ A real Mac: switch Accessibility on while the permission step is up → the tick appears and Otty’s window comes forward; Pick up its words reads the Chinese line; the cheer and wave of the rigged otter.

## CLAUDE.md

- The first run (D-127, `Onboarding.tsx`): one idea and one primary button a step, nothing asked before the first wow, every step leavable and fitting 420×580; the step is kept in the window’s localStorage (`otty.firstRun`). The clipboard is read only by `onboarding:copied-key`, which answers only before onboarding ends and only with text shaped like that service’s key (`Service.keyShape`).
- One name for each thing: `rules/words.test.ts` holds the glossary over every shown string and its Chinese; exceptions are exact strings with a reason, ten at most.

## Requirements

- The first run reaches a result without a key, and never requires a choice before it.

## Ideas

- Cheer in onboarding when words are copied from the poster (the pick-up window doesn’t tell the panel).
- Check the pasted key step against DeepSeek’s real key format, and show the minimum top-up once it can be confirmed.
- Wrap the remaining English-only strings (“Chat”, “Ask a follow-up…”, Logbook headings, connection test messages) in t().
- “Summarize” and “Summarise” style: pick one English spelling for the whole app.
