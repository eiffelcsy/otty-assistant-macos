## Changelog
**Otty moves more smoothly and the cove is livelier (D-103).** Resting, Otty now draws 30 frames a second (was 10) and every frame while he swims, gestures or looks around. Nothing draws with the screen locked or the Mac asleep, and the hidden pool stops too. In the cove, the layers part with the pointer, a soft band of light crosses the water (the moon’s at night), visitors differ by the hour (a falling leaf is new) and move smoothly. Otty waves the first time he’s seen each day, tilts his head as you start typing, dips under when you send a question, and swims out of the cove and back as you change screens. `npm run perf` measures his CPU and memory in each state.

Measured on an Apple M4 (one core = 100%), at 30 fps with other work running (load 15): resting 25%, perched 25%, swimming 28%, Home 33%; with less load (about 3): resting 23%, perched 18%, swimming 39%, Home 18%; 60 fps: Home 56%. Screen locked for real: hidden 0.5%, locked 0.7%, asleep 0.7% (all the harness’s main process). Memory 620–900 MB.

## Smoke steps
1031. Leave Otty idle with the panel on Home, then lock the screen → only reviewed animations run while idle, and nothing animates while locked; unlocking brings it back.
1032. On Home, open the Logbook and come back, also before he’s gone → Otty swims out and back and ends exactly where he was.
1033. Watch Otty resting, perched and swimming → ✋ only a person can tell whether it looks smooth.

## CLAUDE.md
- Motion and cost (D-103): the rig rests at `IDLE_FPS` (30, `lib/rig.ts`); measure with `caffeinate -i npm run perf` on an unlocked, quiet Mac before raising it or adding anything that runs while idle. A locked or sleeping screen sets `data-asleep` on every window (`screenOff.ts`, `sleepWhenHidden`), so a new window must call `sleepWhenHidden`. The cove’s light and visitors share one chain (`lib/visitors.ts`), one thing at a time; screen moves go through `lib/swim.ts`.

## Requirements
NFR-3: 25% of one core while Otty is on show, under 0.5% when nobody can see it, under 900 MB (`npm run perf`).

## Ideas
- Publish `otty.riv` without Rive’s splash (paid plan): every new rig draws a black box for about 2.35 s (app start, Home after another screen, the pet leaving the pool). Seen on main too.
- Once published, swim with the rig’s `Swim` artboard in the cove instead of the painted kick.
- A wave and a head-tilt gesture in the rig (heart and curious stand in).
