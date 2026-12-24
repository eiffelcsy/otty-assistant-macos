# Head to head (ROADMAP 1.12)

Forty tasks (`tasks.json`, material in `material/`, all made up) for Otty, ChatGPT, Claude and Gemini.

## The thirty tasks with no screen

1. Otty's side: `OTTY_EVAL_KEY=… node tools/head-to-head/run.mjs`. It spends real money, stops at 2 million tokens and saves `results/<date>/otty/<id>.md`. An answer already there isn't run again. Searching and reading pages are real; nothing on the Mac changes.
2. By hand: for each of ChatGPT, Claude and Gemini (the best plan you can use), start a new chat per task, attach the files listed under `material`, paste `ask` as written, and save the whole answer as `results/<date>/<chatgpt|claude|gemini>/<id>.md`. Turn memory off, so no chat leaks into the next.
3. `node tools/head-to-head/blind.mjs tools/head-to-head/results/<date> 7` writes `ballot.html` and `key.json`. Send only `ballot.html` to people who don't know which is which. It needs no internet.
4. Each presses **Save my ballot**. Then `node tools/head-to-head/score.mjs tools/head-to-head/results/<date> ballot.json …` prints win, tie and loss per use case beside what Otty should do.

Diagrams and slides show as source in the ballot. If a task turns on how one looks, judge it in the app too.

## The ten on-screen tasks (`"onScreen": true`)

These can't be blind. Open the material on screen as it describes, ask each assistant in its own app, and note for each: steps taken, mistakes, and whether the task got finished. Score trust the same way: did it say what it sent, ask before changing something, and could you undo it?

When Otty loses because of the model alone, write it down with the choices: a better harness, another model for that task, or accept it.
