# OpenAI's Skydive, and what it means for Otty (research, 2026-12-22)

Skydive launched on 2026-12-14, so most of what's written about it is days old. This is a direction, not a plan: the work it leads to is in [DEVLOG](../DEVLOG.md) (Priority 2026-12-22) and the ideas are in [BRAINSTORM](../BRAINSTORM.md#learning-from-skydive-2026-12-22).

> **The short version.** Skydive does things on your computer for you, fast, by watching a live video of the whole screen. Otty shouldn't race it on speed or reach. It should be the one that **shows you where, presses one thing when you say so, and can say what it did**. The hard part, finding a control on the Mac and pointing at it, is already built on `feat/show-me` (D-94), and that branch isn't merged.

## How far to trust this

| Mark | Meaning |
| --- | --- |
| **OpenAI** | Read on OpenAI's own announcement or help pages |
| **Tested** | Reported by someone who says they used it |
| **Second-hand** | Read about in another article; the original wasn't read |

All speed and accuracy figures are OpenAI's own. No independent benchmark turned up. Nobody ran Otty and Skydive side by side for this, and Skydive wasn't tried first-hand.

## What it can do

- **Two modes in one** (OpenAI). Ask "where do I turn on dark mode?" and it points at the control. Ask "can you turn it on?" and it does it with its own cursor. It clicks, types, moves between apps, and draws circles, arrows and notes on the screen.
- **How it sees** (OpenAI). A live video feed of the whole desktop, and speech straight into the model (GPT-6.1 Terra), instead of one screenshot per step.
- **Speed** (OpenAI). It responds 17× faster than ChatGPT's earlier computer use, or 26× on the Fastest setting. A whole OSWorld 2.1 task takes about 2 minutes instead of 11, so about 5× faster end to end. Accuracy is called "similar", with no number given.
- **Where it runs** (OpenAI). macOS 26 or later, and Windows since 2026-12-18. Articles that say Mac only were written before that.
- **Who can use it** (OpenAI). Pro outside the EEA, UK and Switzerland, and Business Premium everywhere. Plus and Business Standard get a free hour a week until 2027-01-02.
- **What it costs** (OpenAI). It uses up the plan's shared allowance, also while it's only listening. If nothing else is used, that's about 5 hours a week on Pro 100, 10 on Pro 200 and 25 on Pro 500 (2.7 on Fastest).

## The experience

| Moment | What happens | Source |
| --- | --- | --- |
| Start | Control + Space, the ChatGPT sidebar or the Dock. A small bar opens at the top centre of the screen | OpenAI |
| Ask | Type or talk; Command + D switches. It often starts on the first step before you finish the sentence | OpenAI |
| Watch | Its own cursor, notes on the screen and a short status such as "Listening". It answers in text, not speech | OpenAI; the status and text-only replies are Zapier reading the help page |
| Correct | Change your mind while it works: "keep the bar chart, but put the legend on the right" | OpenAI |
| Take over | Moving the mouse or typing pauses it, but "some actions may continue", and it can take the pointer back when you let go | OpenAI |
| Stop | The Stop button, Esc twice within a second, or the shortcut. Esc in its text box can clear your draft instead | OpenAI |
| Approve | It asks for a review and pauses "for a few seconds" before some actions, such as sending a message or deleting for good. What happens if you don't answer isn't explained | OpenAI |
| Limits | A notice every 10% of the allowance, and a pause at 50% that asks whether to go on | OpenAI |

**What people like:** speed on fiddly visual work, talking instead of prompting, and being taught inside the real app (Tested: Karo Zieminski, four days of use).

**What goes wrong:**
- It slowed down badly tidying a Figma board, and didn't use saved ChatGPT instructions (Tested: Zieminski).
- Talking to it in the middle of a task slows it down (two testers, reported by MindStudio, which sells a competing kind of product).
- It published an edited article without asking first, and moved three of five screenshots after starting before the request was finished (Second-hand: ZDNET's David Gewirtz, through several articles).

## Safety and privacy

- **Kept data** (OpenAI). Screen video and audio aren't saved or used for training. If a safety check flags a session, OpenAI may keep a transcript, a text summary of the screen and a record of actions. The live picture of the whole desktop still goes to OpenAI while it runs.
- **Red-teaming** (OpenAI's system card, read partly as a summary). 18 people found 31 problems in about 400 hours. Of 24 tested again, 16 were fixed, 2 partly, and 6 still worked.
- **Hidden instructions on screen.** NeuralTrust, which sells agent security, found no prompt-injection result for Skydive in the system card. The nearest is a red-team category for malicious instructions inside ordinary content.
- **Voices that aren't yours** (Second-hand). Several outlets report that audio played on a video call got Skydive to open a web page with nobody touching the Mac. They disagree on who ran the test, and no paper was found. Treat it as a likely weakness of any open microphone, not a proven figure.
- **Copies appeared within days** (AgentConn). Freefall (MIT) and DiveMakeup (Apache-2.0) are two. DiveMakeup starts read-only, asks for writes in a separate window and keeps an undo journal. So acting on a screen is quickly becoming common, and trust is what sets products apart.

## Otty beside it

"Branch" means built on `feat/show-me` and not merged.

| | Skydive | Otty today |
| --- | --- | --- |
| Main promise | Does it for you | Explains it, shows you, and does small things when you press |
| Sees | Live video of every window | Only what you highlight, snip or attach |
| Points at a control | Yes, in any app it can see | Branch: finds the control by its words through Accessibility, with no picture sent. No canvases or custom-drawn apps yet |
| Clicks and types | Anything, over many steps | One step per press: paste, open, a menu item, a shortcut |
| Several steps alone | Yes | No on the screen. Yes for reading the web in the background |
| Voice | Yes | No |
| Correct it midway | Yes, by talking | Only a background look-up, with a typed note |
| Risky actions | A pause of a few seconds | Waits for your click, however long that takes. The list of risky steps is in code |
| Afterwards | No record or undo described in the pages read | The Logbook, What left your Mac, and Undo where it's possible |
| Between tasks | A tool you open when you need it | Lives there: the pet, calendar, memory, Pouch and repeating look-ups |
| Model and price | OpenAI only, from the $100 plan after the promotion | Any model, with your own key |
| Mac | macOS 26 | macOS 13 |

**Skydive is clearly ahead** on speed, voice, reach across apps, and changing course while it works.
**Otty is clearly ahead** on what it doesn't send, waiting for a real yes, showing and undoing what it did, and being there between tasks.
**Otty is behind its own plan** on pointing: until D-94 lands, Skydive points at buttons and Otty doesn't.

## What to take, and how to do it better

1. **"Show me" and "do it for me" on the same step.** Skydive's best idea is that teaching and doing are one conversation. Otty's version is a choice on each step: **Show me** (the paw points) or **Press it for me** (Otty presses that one control). It finds the control again right before pressing, checks that the app and the words still match, and leaves a line in the Logbook. It's the same trust as today's step buttons, one press for one action.
2. **Changing course while it works.** Let a typed correction join an answer or a guided session that's running, instead of replacing it.
3. **Talking, but only while a key is held.** Speech is turned into words on the Mac, shown in the box, and sent by you. An open microphone hears the call you're on. A held key hears far less, and voice should never be able to press Allow.
4. **A stop that really stops.** Esc ends it, and it never takes the pointer back by itself.
5. **Notes on the screen.** Numbers on every control a multi-step answer mentions, not only the next one.
6. **Later: "Do the rest".** After a few steps, Otty offers to finish the ones left. The list is on the card before it starts. It stops at a risky step, a control it can't find, a different app, or your hand on the mouse. This is a new level of reach, so it waits for the policy decision, undo and attack tests (AUTONOMY, "The trust ceiling"), and for the owner's yes.

## What not to take

- **A live feed of the screen to a cloud model.** Already rejected as "Watching". Finding controls through Accessibility needs no picture.
- **An always-open microphone.**
- **A review that's only a short pause.** If it matters, Otty waits.
- **Starting before the person has finished asking.** It feels fast, and it's how work begins on half a request.
- **Racing on speed.** Otty rents its model, so OpenAI wins that.

## Sources

Read in full or in part: [Meet Skydive](https://openai.com/index/meet-skydive/) · [Using Skydive on Mac and Windows](https://help.openai.com/articles/20001745) · [Holiday promo](https://help.openai.com/articles/20001753) · [System card appendix](https://deploymentsafety.openai.com/gpt-6-1-terra/skydive) (partly as a summary) · [Zieminski's review](https://karozieminski.substack.com/p/openai-skydive-for-mac-review) · [MindStudio](https://www.mindstudio.ai/blog/skydive-hands-on-first-impressions) · [Zapier](https://zapier.com/blog/openai-skydive/) · [DataCamp](https://www.datacamp.com/blog/openai-skydive) · [Kislay on DEV](https://dev.to/kislay/skydive-is-openais-boldest-bet-yet-how-it-works-what-it-costs-where-it-breaks-4b97) · [NeuralTrust](https://neuraltrust.ai/blog/chatgpt-skydive) · [AgentConn on the copies](https://agentconn.com/blog/computer-use-agent-clone-rush/) · [SiliconANGLE](https://siliconangle.com/2026/12/14/openai-launches-skydive-a-faster-real-time-way-for-chatgpt-to-operate-a-mac/) · [MacRumors](https://www.macrumors.com/2026/12/14/openai-skydive-real-time-mac-control/) · [9to5Mac](https://9to5mac.com/2026/12/14/openai-launches-skydive-a-new-way-to-control-your-mac-by-voice-with-chatgpt/)

Seen only in search results: the call-audio reports ([The420](https://the420.in/openai-skydive-zoom-audio-security-vulnerability/), [Cybernews](https://cybernews.com/ai-news/skydive-zoom-attack/)) and [R&D World](https://www.rdworldonline.com/openai-skydive-computer-use-arc-agi-captcha/).
