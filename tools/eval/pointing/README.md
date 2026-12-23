# Pointing from a picture (D-113)

Measures how often the model finds a control on a picture of a window, with the prompt and checks the app uses.

```bash
OTTY_EVAL_KEY=sk-… OTTY_EVAL_MODEL=<a model that reads pictures> npx vitest run --config tools/eval/pointing/vitest.config.ts
```

A case is `name.json` (`{ "png", "label", "box": { "x", "y", "w", "h" } }`, the box as fractions of the picture) next to
its PNG. A hit is the answer's centre inside the box.

The six cases here are drawings made by `draw.mjs` (`CHROME=1` uses the installed Chrome). They only check the kit.
**No app is supported because of them.** Before an app is called supported, a person must add real screenshots of it
(with nothing private in them) and run the kit on those.
