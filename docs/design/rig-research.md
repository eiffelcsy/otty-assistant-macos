# Otty, alive: rigging and emotes (research, 2026-12-03)

Research for moving Otty from swapped painted frames to a layered puppet that moves, and for a set of moods and emotes. **Decided (2026-12-03): Rive, authored as text with the Rive CLI, and a full-body Otty everywhere.** The bust retires, so Otty is one creature that lives in the laptop, not a portrait. The plan is DEVLOG's D-95; the sections below that talk about a bust are the research as it was.

## Where Otty is today

- Painted busts (`tools/otty-art/source/*.webp`, made by `generate.py`, cut by `prepare.py`) shown one per face by `components/Otter.tsx`: "swapped, never tweened". Only idle blinks (a second frame cross-faded).
- The pool's full-body `float*` frames, the cove's `CoveOtty`, and `InWater.tsx`, which shows each frame twice (above the waterline, and a refracted underwater copy) under a wavy mask.
- Motion is CSS on the whole picture (bob, settle), stepped while idle to meet NFR-3 (under 0.5% of a core; about 0.25% today).
- So every new mood is a new painting, nothing in between two faces moves, and nothing inside Otty moves (no breath, no ears, no whiskers, no eyes following anything).

## How professionals animate a painted 2D character

Three families, which can mix:

1. **Cut-out with bones** (Spine, Rive, Moho, Toon Boom): the art is split into parts (head, ears, arms, tail), each part pinned to a bone, bones rotate. Cheap and clean, but hard part edges show on soft art unless meshes bend them.
2. **Mesh deformation** (Live2D, Inochi2D, Rive/Spine meshes): each part is a triangle mesh over the painting; vertices move, so the paint itself bends, squashes and turns. This is how VTuber models get a head that seems to turn in 3D from one flat painting: parameters like *angle X/Y* warp the face parts by different amounts, giving parallax.
3. **Procedural on top**: springs, noise and small rules in code (breath, sway, physics on ears and whiskers, eyes that track) driving the same parameters every frame, so idle motion never loops visibly.

**Otty's painting is a strong fit for meshes.** Fluffy fur edges hide the seams between parts far better than hard cel lines do, and a round face with big eyes reads beautifully with a small head-turn parallax. The painted texture just has to bend, never be redrawn.

The craft pieces that make a rig feel alive (none of them needs new paintings once the rig exists):

| Principle | What it means for Otty |
| --- | --- |
| Breath | A slow chest/shoulder rise, never perfectly regular. The single biggest "it's alive" cue |
| Blinks | Random gaps (2–6 s), sometimes a double blink, lids slightly lagging the head |
| Eyes lead, head follows | Pupils go first, the head turns after, the body last (overlapping action) |
| Secondary motion | Ears, whiskers, the fur tuft and the tail settle after the head stops (springs) |
| Anticipation and follow-through | A small dip before a cheer, a wobble after landing |
| Squash and stretch | Soft-bodied, volume kept: Otty is a fluffy round thing |
| Weight shifts and fidgets | Every so often: scratch an ear, groom a whisker, yawn, look around. Chosen from a pool with cooldowns, like the cove's visitors (D-84) |
| Smoothed reactions | Reactions start a beat late and ease in, so Otty seems to *notice* rather than *track* (desktop-pet builders report the same) |

## The tools

| | Rive | Live2D Cubism | Spine | Inochi2D | DIY (PixiJS `MeshPlane` + springs) |
| --- | --- | --- | --- | --- | --- |
| Painted raster + meshes + bones | Yes (meshes on images, weighted to bones, PSD import) | Yes, its core strength; best-in-class face turns and physics | Yes (meshes need Spine Pro) | Yes | Yes, but we build the editor ourselves |
| Interactive logic | **State machine** with inputs and data binding, made in the editor | Parameters, motions and expressions; logic in our code | Animations and mixing; logic in our code | Parameters; logic in our code | All in our code |
| Web runtime | `@rive-app/webgl2` / `@rive-app/canvas`, same API | Cubism Web SDK (proprietary core + open framework) | spine-ts / spine-pixi | Inox2D is a prototype, "not for production" | PixiJS |
| iOS runtime (D-90's next face) | Yes, native | Yes | Yes | No | Rewrite |
| Licence | Runtimes MIT; editor is a paid plan | Free for individuals and small businesses under ¥10M yearly sales; a paid release licence above that | Every team that integrates it needs a Spine Editor licence | BSD | Ours |
| Idle cost | Pausing the state machine makes a still graphic cost almost nothing (Rive's own guidance) | Runs our loop; we decide | Runs our loop | — | We decide |

**Recommendation: Rive**, decided by a spike. It is the only one where the moods themselves (states, transitions, blends, emote triggers) live in the art file, so adding a mood is animation work, not code; its runtime is MIT, small, and the same file plays on the Mac and later on iOS. Live2D is the runner-up and would give the richest face (if the spike shows Rive's head turn looks flat on Otty's fur, it wins on looks, and looks win ties), but its proprietary core and the ¥10M line are a business cliff once Otty is paid (LAUNCH_READINESS). Spine's per-team licence and lack of a state machine, Inochi2D's unready web runtime, and a home-made editor all lose.

## What has to change in the art

This is the real cost, more than the code.

- **Layered sources instead of one flat painting.** A rig needs Otty painted in parts, each with the paint that would be hidden behind it filled in: back of head and body, face base, two ears (inner and outer), cheeks and blush, eye whites, irises, highlights, upper and lower lids, brows, nose, a few mouth shapes (closed smile, open, "o", munch, tongue), whiskers as separate strands, arms and paws, tail, belly fur. The bust and the float (on its back) are two rigs; the float is the one the pool and desktop pet need most.
- `generate.py` makes flat pictures today. Options: paint one master Otty, then split and inpaint the hidden parts (in the style reference's look) into a layered PSD; or generate each part on its own against `idle.webp`. Either way a person reviews it by eye, as today.
- `prepare.py` stops cutting frames for faces the rig can make; it keeps making the cove pieces and the paw. Old frames stay as the fallback (below).

## Moods and emotes

Two layers, so they combine freely:

1. **Acting** (the rig): Otty's face and body. Continuous *mood parameters* (energy, joy, worry, affection), not only discrete states, so a happy-sleepy Otty is a blend, not a new painting.
2. **Manpu** (props over the rig): the comic symbols manga uses to show feeling without faces: hearts, sparkles, a lightbulb, a sweat drop, a little storm cloud, music notes, "?" and "!", zzz. Each is a small painted prop in Otty's style, animated in the same file, appearing and leaving on its own.

| Emote | Acting | Props | When it could happen in Otty |
| --- | --- | --- | --- |
| Heart-heart, hehe | Eyes close into happy arcs, cheeks lift, a little wiggle | Two or three hearts float up and pop | The user says thanks, keeps a Pebble, a long streak of good answers, a pat |
| Tickled | Squirms, paws to belly, giggles (shoulders shake) | Small sparkle lines | Fast pointer wiggles over the belly |
| Laughing | Head back, mouth open, eyes squeezed | Little "ha" ripples | The user's message has a joke or "lol"; the model's own tone on the turn (passed as a hint, never trusted for anything else) |
| Aha | Ears up, eyes wide, a quick lift | A lightbulb blinks on | The answer's first word arrives after a long think; a job finds what it was looking for |
| Frustrated tornado | Cheeks puff, paws ball up, a tiny stomp | A swirly storm cloud or tornado spins over the head | A tool fails twice, the network is down. About Otty's own luck, never aimed at the user |
| Eating | Holds a clam on its belly and cracks it with a stone (what real sea otters do), munches | Crumbs | Feeding (the existing hungry/munch faces); a Pebble dropped on Otty |
| Drinking | Sips from a tiny cup or a lily-pad leaf, cheeks warm | A curl of steam | Morning note (D-93), after a break |
| Celebrating | Jumps up out of the water, paws up, splash | Confetti of petals and water drops | A long job finishes, a first-week moment from FIRST_RUN |
| Sleepy | Slow blinks, head nods, curls up | zzz bubbles | Late at night, long idle (already a face) |
| Thinking | Eyes up and to the side, paw to chin | Bubbles (as today) | A turn is running |
| Shy | Paws over eyes, peeks | Blush lines | Praise |
| Curious | Head tilt, ears forward, sniffs | "?" | A capture arrives, a new app in front |

Rules for emotes, from the rest of Otty:

- **Never during safety moments.** Confirm cards, risky steps, warnings stay calm (DESIGN: "no shakes, no red flashes"). The tornado never plays near a confirm card or a failed key.
- **Rare beats charming.** Cooldowns per emote and a budget per hour, or they turn into noise. Most moments get a small reaction (an ear flick), not a full emote.
- **Code decides, not the model.** Emotes come from events the app already knows (tool results, job states, pointer play). A model's tone may only colour which reaction plays, never cause one in a safety moment; outside text never triggers anything (AUTONOMY).
- Reduced motion: emotes become a still face plus the prop shown without movement, or nothing.
- Every emote has a word or an icon somewhere too (DESIGN: "every state also has a word or an icon").

## Floating otters (idle fidgets, 2026-12-04)

The owner found the resting rig too still: only the gaze and a faint breath. Sea otters resting on their backs are rarely still. Their fur, not fat, keeps them warm, so they look after it all day, and they keep adjusting to the water. What they do while floating:

- **Grooming.** The most common thing a resting otter does: paws rub the face and cheeks in small circles, comb the chest, squeeze water out of the fur, and blow air into it. Eyes squint shut while they do it.
- **Paws and feet out of the water.** Paws held up on the chest, hind feet raised and flexed. Feet are the least insulated part, so otters lift them to keep warm or fan them to cool down. Sometimes a forepaw holds a hind foot, the "jug handle".
- **Sculling.** The flat tail and hind feet steer and keep the body pointed into the wind, in slow side-to-side strokes.
- **Shaking off.** After a dip, a quick head shake throws drops, the ears flick, the eyes close.
- **Dozing.** Lids droop, the head sinks back onto the water; a wave or noise brings a little start. Otters also cover their eyes with their paws, and wrap themselves in kelp so they don't drift.
- **Yawning and stretching.** A wide yawn with the head back, paws up and toes spread.
- **Rolling.** A full roll over and back, to clean the fur and wet it. It doesn't read in a side view at pool size.
- **Chest as a table.** A favourite stone kept under the arm, patted on the chest, cracking a shell.

How each became a fidget in Otty's rig (a shake-off with a spray of drops was tried and dropped: the owner didn't like it). Each one is short and starts and ends at rest. One plays at random after a rest of 8 s or more (on average about every 15 s), never two at once, and heart-heart cuts in from any of them:

| Fidget | From | What moves |
| --- | --- | --- |
| Face wash (most often) | grooming | a little dip, then both paws up to the cheek for five round scrubs, eyes in happy arcs, cheeks warming, head leaning into the paws; paws down with a settle, an ear flick and a nod |
| Toe wiggle | feet out of the water | the hind feet flex in turn (squashed toward the ankle), the tail answers |
| Tail swish | sculling | three slow rudder strokes, the body turns a little with them |
| Yawn | yawning | head back, a wide yawn, paws up, toes pointed, a lift |
| Nod off | dozing | slow, heavy blinks that get longer until the eyes stay shut, the head sinks back, then a start: eyes pop, an "o", ears flick |

Not yet, because they need art: paws over the eyes (the arm can't reach without a raised-arm pose), the jug handle and the chest stone (a stone in the paw), wrapping in kelp (a kelp strand prop), and rolling (a three-quarter body). They're in BRAINSTORM.

Craft notes, learned on the way:
- **Pivots.** Each moving part gets its own node with a pivot, so the float loop, the blinks and the gaze keep their keys. The near arm swings from where it meets the body, because its paw-end pivot swung its shoulder out of the outline.
- **Cut the whole limb.** The first cut took only the near forearm, so the upper arm was painted on the body: a lifted paw left it behind and the arm looked broken in two (the owner spotted it). The arm layer is now the whole limb, from the body's lower edge up to the elbow under the chin and across the chest to the paw (`rig.py`'s `arm-near` shape), and the body under the upper arm is repainted (`no-upper-arm`; under the forearm it keeps the first cut's clean chest).
- **Limbs bend, they don't swing.** The arm is a mesh on two bones at the elbow: Arm Base holds the upper arm, Arm Lift raises the forearm, and the fur at the elbow stretches between (`mesh.py`, weights along the forearm and off below it). A contact shadow under the forearm was tried while only the forearm was cut; with the whole limb it only added an edge, so it went.
- **Paws stay on Otty.** The far paw is only a paw, so it slides toward the near one rather than swinging, which lifted it off the outline.
- **Lids, not squashed eyes.** Squashing an open eye to look drowsy made it look small and odd, so dozing is heavy blinks with the painted lids. Otty's right shut lid (image left) was painted small and drooping, so `mesh.py` makes it from the left lid, mirrored (`MIRRORED`).
- **Halos.** The arm layers were cut with a fringe of pale chest fur. It's invisible over the body, but shows on the water when a paw lifts. `mesh.py` trims pale pixels from the edge band of the arms (`TRIM`).
- **Cut boxes.** A foot turned past about 0.1 rad shows a corner of its cut-out, so the toe wiggle squashes instead of turning.

## The cost question (NFR-3)

**Settled 2026-12-23:** NFR-3 now allows 25% of one core while Otty is on show. What follows was written against the old 0.5%.

The biggest risk. A continuously breathing, blinking, WebGL-drawn Otty at 60 fps will almost certainly cost more than 0.5% of a core. Following "smoothest first, step down only as far as measured":

- Measure Rive at full rate first with `OTTY_METRICS=1`, bubble showing.
- If it misses: draw at a lower rate while idle (breath reads fine at 15–20 fps; to check whether the runtime's own loop can be throttled or we drive `advance` ourselves), pause between fidgets (a still painting between moments is how Otty is today anyway), and run full rate only on touch, during emotes and just after an answer (BRAINSTORM's "float smoothly only while it matters").
- Hidden windows and `data-asleep` must stop the loop entirely, as CSS animations stop today. Motion's "never `repeat`" rule has the same reason.

## Fitting it into the app

- `Otter.tsx` keeps its props (`state`, `size`) and becomes a rig player with the frame `<img>` as its fallback (no WebGL, reduced motion, the rig failing to load), so smoke and the screen baselines still have something steady to look at. Smoke and `npm run screens` will need the rig frozen on a fixed pose.
- `InWater.tsx` shows Otty twice (above and refracted below). With a canvas, either the rig draws once and the underwater copy reuses that canvas, or the waterline split moves into the rig file. To settle in the spike.
- The CSP (`csp.config.ts`) must allow Rive's WASM (`wasm-unsafe-eval`) and the `.riv` bundled as an asset, not fetched remotely.
- Mood and emote names cross IPC as plain strings (D-90); main decides *that* Otty is happy, the renderer decides how it looks.
- The `motion` package keeps doing what it does; the rig does what's inside Otty.

## Full body everywhere (decided)

A 2D painting can't turn its whole body 90°, so one full-body Otty is one rig with a few **poses**, each a set of parts drawn from that pose's angle, sharing one face, one set of mood parameters and one state machine. Moving between poses is a short animated turn (a roll in the water) that hides the part swap, which is how cut-out animators handle it.

| Pose | Where | Notes |
| --- | --- | --- |
| **Float** (on its back) | The pool, the cove's water, sleep | Painted already (`float.webp`), the first rig |
| **Tread** (upright, head and shoulders above water) | Where the bust is today: the quick view, the cove's hero, the panel header, cards | `InWater` already splits a picture at the waterline, so the body shows refracted under the water: full body, but reads like a face at small sizes |
| **Swim** (on its belly, paddling) | Moving between places, the desktop pet, Show me's dive | Later |
| **Sit** (on a stone or the screen edge) | The desktop pet out of the water | Later |

Small places (34 px) show the tread pose framed close, the same rig with a closer camera, not a separate drawing.

## Path (effort, S/M/L)

1. **Spike (M), D-95 step 1.** The float, layered and rigged in Rive: breath, random blinks, eyes and head toward the pointer, ears and whiskers on springs, one emote (heart-heart). Measured against NFR-3, played inside `InWater` in the pool, frames kept as fallback.
2. **The float everywhere it's used (M).** The pool's states and the cove's Otty from the rig; `float-*` frames retire to fallback.
3. **The tread pose (L).** Replaces every bust; the float ↔ tread roll.
4. **Emotes (M each batch).** Props painted in style, triggers wired from main's events with cooldowns.
5. **Play (M).** Pat, tickle, toss a shell (BRAINSTORM, "Otty's den"), all local.
6. **Swim and the desktop pet (L).** Otty leaves the pool: swims along the screen's edges and between windows in Show me's click-through window, peeks, and comes home. The Show me paw becomes Otty's own paw.
7. **Sit (M).** On the screen's edges and on windows.

Gaze runs through every step: Otty's eyes, then head, follow the pointer in the app and, from the pool, across the desktop (D-95's design says how without polling).

## v2 Float rig rebuild (2026-12-19)

Audit of the `wip/rig-work` Float rig and rebuild in `tools/otty-rig/` (no new painting API calls, no embedded scripts):

- **Scrapped & replaced:**
  - `MIRRORED` shut lid (`eyes-sleep-l` mirrored from `eyes-sleep-r`): flipping horizontally inverted the −21° head tilt into +21°. The original painting in `source/rig/eyes-sleep.webp` already matched (−21.1° vs −22.1°; open-eye line −23.1°); widening the cut mask in `rig.py` preserves both lids intact.
  - Blocky `MaxFilter(5)` open-eye highlight erasing (left square holes and chewed the bottom rim) → smooth harmonic highlight healing (`heal_specular`), keeping the painted iris rim and warm lower reflection.
  - Whisker stubs baked inside `blush-l`/`blush-r` → pure velvety peach blushes plus four independent tapered gradient whisker strokes on their own look/float/fidget pivots.
  - Oversized `arm-near` cut (included a belly triangle, cream chest fur, and `arm-far`'s toes) and the sharp diagonal repaint seam from `no-upper-arm.webp` → clean forearm + elbow cut over `body.webp` (with the tiny hip notch beside `foot-back` healed from neighbouring fur), plus tight cuts for `arm-far` (stray whisker cleaned), `foot-front`, `foot-back`, and `tail`.
  - Rigid single-node tail rotation → 3-bone curved spine mesh (`Tail Base` → `Tail Mid` → `Tail Tip`) with overlapping wave motion.
  - Conflicting `Blink` vs `Emote` eye nodes and instant hold swaps → decoupled nested `Eye Neutral` (`Blink` layer only) / `Eye Happy` / `Eye Emote Shut`, with blink-squash transitions into happy and shut lids.
- **Kept:** `Float` `768×512` artboard and `(400, 290)` rest alignment, `Otty` view model (`lookX`, `lookY`, `heart` unchanged), script-free state machine + data binding, all painted art and all 15 props.
- **Finished on `Float` (41 timelines, 6 orthogonal layers, 0 errors/0 warnings, `problems: []`):**
  - Core: `Float` breathing/tail S-wave loop; 4-cadence `Blink` layer (`Normal`, `Quick`, `Double`, `Slow`); `Look X` / `Look Y` 1D blends with catchlight lead, brows, whiskers, and counter-parallax ears.
  - Fidgets (idle only, random): `Face Wash`, `Toe Wiggle`, `Tail Swish`, `Yawn`, `Nod Off` (startle shifted off the `Blink Normal` beat), `Ear Flick`.
  - Moods (`mood` custom enum): `idle`, `thinking`, `happy`, `oops`, `sleepy`, `hungry`, `munch`, `caught`, `working` (alternating hind-foot paddle), `waiting` (teal sea-glass pebble).
  - Emotes (triggers, interrupt any mood): `heart`, `laugh`, `aha`, `curious`, `frustrated`, `celebrate`, `eat` (clam → stone tap → open pearl clam + sparkle), `drink` (cup + rising steam), `tickle`, `music`, `shy`, `sweat`.
- **Still pending (outside this pass):** exporting a fresh signed `.riv`/`.rev` (`rive tools/otty-rig --publish` / `--rev` require Rive login), updating `RigOtty.tsx`/`lib/rig.ts` to drive the new `mood` enum and emote triggers, measuring idle CPU against NFR-3, and painting/rigging the future `tread`, `swim`, and `sit` poses.

## Nano Banana seamless layers & 3-bone neck/arm pass (2026-12-19, v8)

Replacing the seam-scarred cut-and-patch layers around Otty's chin, throat, and shoulder with freshly painted Nano Banana (`image-generator`) parts matching `float.webp`'s exact style and proportions:

- **Generated & matted source parts** (`tools/otty-art/source/rig/nb-{head,body,arm-near}.jpg` → `tools/otty-rig/images/`, `arm-far` kept from cleaned cut):
  - `nb-head.jpg` → seamless round head and smooth brown under-chin (removes the baked-in double-chin crease from `no-arm-near.webp`); de-fringed trapped pale matte tufts on the lower rim with a subtle 5px bottom-edge throat feather so it melts cleanly into the torso across all tilts.
  - `nb-body.jpg` → seamless plush torso with zero collar/arm/elbow scars; `tail` tucked slightly into the rounded rump (`x: 1195 → 1165`, `y: 405 → 399`).
  - `nb-arm-near.jpg` → intact rounded shoulder + elbow + 4-toed paw; upper-left shoulder sculpted cleanly behind `head`'s cream chin contour (v8, eliminating the v7 faded flap overlap over the chin) with far-left root faded inside `body`'s silhouette, keeping the entire forearm and paw in front for `Face Wash`, `Yawn`, `Celebrate`, `Eat`, and `Drink`; elbow rim de-fringed of trapped white matte dots.
- **Mesh & bone upgrades** (`tools/otty-rig/mesh.py`, `tools/otty-rig/scene.rml`, zero errors / zero warnings, `problems: []`):
  - `head` (3 bones, 57v/92t, 4 px outside): `Neck Base` (`(238, 286)`, parented to `Joy` so the lower throat stays welded to the chest) + `Head Base` (`(320, 268)`, matching `Head` node world bind position) + `Face Turn` (`(246, 204)` for 2.5D gaze parallax).
  - `arm-near` (3 bones, 63v/105t, 20 px outside): `Arm Base` (`(212, 314)`) → `Arm Lift` (`(256, 336)`) → `Arm Wrist Pivot` (`(322, 286)`, nested **inside** `Arm Lift` so the wrist/paw rides shoulder raises and curls cleanly in `Face Wash`, `Yawn`, `Celebrate`, `Eat`, `Drink`, `Heart`, `Shy`, `Tickle`, `Nod Off`).
  - `body` (2 bones, 34v/50t, 10 px outside) and `tail` (3 bones, 50v/73t, 0 px outside).
- **Verified (v8 headless Metal renders):** rest vs `float.webp`, 3×3 gaze grid, `Face Wash`, `Yawn`, `Nod Off`, `Celebrate`, `Eat`, `Drink`, plus 2.5× chin/neck/arm motion zooms. Zero hairline, zero double-chin crease, zero cream scarf gap, zero faded shoulder flap over the chin, zero elbow speckles; `Face Wash`, `Celebrate`, `Drink`, and `Eat` bend smoothly at shoulder, elbow, and wrist.

## Roaming poses & desktop-pet locomotion (`Tread`, `Swim`, `Sit`)

Following the Nano Banana 3 art + Rive pipeline (`tools/otty-rig/build_poses.py`, source art in `tools/otty-art/source/{tread,swim,sit}.webp`), `otty.riv` now exports four disjoint artboards (`Float` 768×512, `Tread` 512×512, `Swim` 768×512 with `swimSpeed` / `turn` 1D blends, and `Sit` 512×512), verified with 0 errors/warnings and checked headless on GPU:

- **Shared sizing & artboard selection (`src/shared/ottyPet.ts`)**: `pool` (`128×96`, `Float` / `Tread`), `swim` (`144×112`, `Swim`), and `sit` (`144×112`, `Sit`), with `scaleX(-1)` horizontal flip driven by travel direction (`facing`).
- **Locomotion & safety (`src/main/pet/`)**: `brain.ts` and `controller.ts` blend autonomous swimming, visible window-edge perching, drag/click avoidance, opt-in `caretPeek`, and instant docking when Pause everything, safety confirmations, or quiet mode activate.

## Sources

- Rive: [meshes intro](https://rive.app/blog/intro-to-meshes), [meshes docs](https://rive.app/docs/editor/manipulating-shapes/meshes.md), [bones](https://rive.app/docs/editor/manipulating-shapes/bones), [canvas vs WebGL2](https://rive.app/docs/runtimes/web/canvas-vs-webgl), [best practices (pausing)](https://rive.app/docs/getting-started/best-practices), [Rive vs Spine (vendor)](https://rive.app/rive-vs-spine)
- Live2D: [SDK licence](https://www.live2d.com/en/sdk/license/), [help centre on small businesses](https://help.live2d.com/en/?p=2181)
- Spine: [runtimes licence](https://raw.github.com/EsotericSoftware/spine-runtimes/master/LICENSE), [licensing explained](https://us.esotericsoftware.com/blog/Our-new-licensing-explained), [spine-pixi docs](https://esotericsoftware.com/spine-pixi.md)
- Inochi2D: [core library](https://github.com/Inochi2D/inochi2d), [Inox2D runtime](https://github.com/inochi2d/inox2d)
- DIY: [PixiJS mesh guide](https://pixijs.com/8.x/guides/components/scene-objects/mesh), [Toon Boom mesh warp](https://docs.toonboom.com/help/harmony-17/premium/reference/node/deformation/mesh-warp-node.html)
- Desktop pets: [goob (state machine, moods)](https://github.com/NovusEdge/goob), [macOS companion avatar notes](https://dev.to/xadenai/giving-an-ai-a-body-building-a-desktop-companion-avatar-for-macos-5el9), [an AI desktop character that learns expressions](https://dev.to/jakimli/how-i-built-an-ai-character-that-lives-on-my-desktop-and-learns-new-expressions-454j)
- Manpu: [manga iconography](https://wikipedia.com/wiki/Sweat_drop), [16 common symbols](https://whatnerd.com/manga-iconography-explained-common-symbols), [manpu, part 2](https://animeartacademy.artstation.com/projects/G8EORz)
