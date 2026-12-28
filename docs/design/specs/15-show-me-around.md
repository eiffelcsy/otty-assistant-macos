# Spec 15 · Show me around: Otty walks you through Otty

**Status:** built (D-129, 2026-12-27; CHANGELOG). Builds on Show me and Guide me (D-94, `point/Point.tsx`), the frame (Spec 05), Settings (Spec 02) and DESIGN.md's Foundations. Every value is a token in `styles.css` unless it's listed under New values.

**Why.** Otty can point at the next button in any app, but not in its own window. There are eight screens, ten Settings sections and several things that only happen outside the window, and the first run (D-127) shows one of them on purpose. People find the rest by accident or not at all. Show me around is the same painted paw, pointing at Otty's own controls, one at a time.

## Part 1 · The rules

1. **It points at the real thing.** Every stop is a control that's on screen, ringed by the paw. No pictures of the app, no slides, no dimmed page.
2. **The user presses it.** A stop that opens a screen waits for the real press, as Guide me does, and goes on by itself. The box's own button does the same press for whoever would rather not hunt.
3. **Nothing is changed.** The tour opens screens and Settings sections and nothing else. It never types, sends, switches, saves or makes anything, and never starts a new chat.
4. **Leavable at any moment, and it keeps its place.** Esc or ✕ ends it. Settings then offers to carry on.
5. **It never traps.** Everything under it stays usable. Wander off, and it waits with one button to come back.
6. **No model, no network, no key.** It works before a service is connected and while Otty is paused.
7. **Nobody reads ahead.** One title and at most two short sentences a stop.

## Part 2 · Where it lives

| Place | What |
| --- | --- |
| Settings, a section **Show me around** right above Help (icon `route`) | The tour's page (Part 3). Its line in the list: *A tour of everything Otty does* · *3 of 10 parts seen* · *All seen* |
| Find a setting | “Show me around”, also found by: tour tutorial guide walkthrough learn features how |
| Home, just after the first run | The first-tip line gains a quiet button, **Show me around**, which starts from the beginning |

## Part 3 · The page in Settings

The section's usual bar (back, title), then:

1. **The start card**, a `set-group__box` with `--s-4` padding: Otter 64 at the left, 16 to the words. Words (`--fs-ui`): *Otty points at one thing at a time, right here in this window. Press what it points at, or press Next.* Under them, 12 below, one primary button: **Start the tour** when nothing's seen; **Carry on from {part}** when it was left part way (it starts at the exact stop); **Start again** when every part's seen. Left part way, a quiet **Start again** sits beside it.
2. **Or pick a part**, a group of tap rows, one per part: icon, title, the part's line, and at the right a check (`check`, `--brand-text`, labelled *Seen*) once its last stop has been shown, otherwise the chevron. A press starts there, and the tour runs on into the next part.

What's seen and where it was left are the window's own (`localStorage`, `otty.tour`: `{ seen: string[], at?: string }`), like the first run's step. Anything unreadable there reads as nothing seen.

## Part 4 · A stop

The layer covers the panel (`position: absolute; inset: 0`, over the frame, under tooltips) and lets every press through; only the box takes the pointer. It's placed after the frame in the DOM and the box is `no-drag`, because it can sit over the header.

- **The paw, ring and ripples** are Show me's own, drawn by one shared component with the same numbers. The first stop surfaces in place; each next one swims an arc from the last. All of it runs once (NFR-3). The ripple is a small drop at the fingertips, 80 across, whatever the size of the control: the ring says which one it is, and rings sized to a wide control were scrawled over its words. A stop points at one control, card or line, never at a whole pane, and the paw is never cut off by the window's edge.
- **The box** is Show me's speech box, with its tail under the paw: `min(300px, the window − 16)` wide, `--s-4` padding, `--r-md`, `--surface`, `--elev-3`.
  - Line 1, `--fs-meta`/`--lh-meta`, 500, `--text-2`: the part's name, then “2 of 6”. ✕ (`icon-btn--sm`, *Stop the tour*) at the right.
  - Title, `--fs-title`/`--lh-title`, 700, `--heading`, 4 below. Words, `--fs-ui`/`--lh-ui`, `--text`, 4 below.
  - Buttons, 12 below: **Back** (`btn--quiet btn--small`, not on the tour's first stop) at the left, the primary (`btn--primary btn--small`) at the right: **Next**, **Open it** on a stop that waits for a press, **Done** on the end.
- **Where the box goes:** under the paw when it fits in the window with 8 to spare; otherwise above the control; otherwise (a control as tall as the window) at the window's bottom, 8 in, with no tail. Never outside the window, down to 360 × 420.
- **Finding the control.** Each stop lists where to look, best first; the first that's visible wins (it has a size, isn't `hidden`, `inert` or `visibility: hidden`). It's scrolled into view if it isn't wholly there (centre). The paw waits until the control has been still for 6 frames, 1.2 s at most, so it never points at something mid-glide. After that it follows: a resize, a scroll or a change in the page looks again, and only a different control replays the swim. Nothing is watched by a timer or a running loop.
- **Not there** (an empty chat has no answer to point at): no paw, and the box sits at the window's bottom. The words are written to stand on their own.
- **Narrow windows** have no rail. A stop that waits for a screen points at the screen menu's button first, and once the menu is open, at the screen's line in it. On a page that has a Back button instead of the menu, it points at Back.
- **Going on by itself:** when the screen a stop waits for opens, however it was opened, the tour moves to the next stop. A stop reached with Back, on a screen that's already open, just says Next.
- **Wandered off** (the user or a shortcut opened another screen): no paw; the box says *We were looking at {part}.* with **Take me back** (primary) and **Stop here** (quiet).
- **Keys.** The focus moves to the primary button at each stop, so Return goes on. ← and → go back and on while the focus is in the box. Esc ends the tour and doesn't close the window.
- **Said out loud.** The box is a `dialog` that isn't modal, named *Show me around*; its title and words are one polite live region. The paw is decoration.
- **Reduced motion:** the paw and box fade in place, 200 ms, as Show me's do.
- **Closing or hiding the window** keeps the stop for when it's opened again in this run of Otty; after a restart Settings offers to carry on.

The end is a stop with no control: Otter 40 (`happy`) over the words, and **Done**. It leaves the user on the tour's page in Settings.

## Part 5 · The parts and stops

“Opens” is the screen or Settings section the stop is on; **press** marks a stop that waits for the user to open that screen. `{key}` is the person's own shortcut. Den is left out while it's switched off, and *Find an old chat* while chats aren't remembered. A press stop takes its title from the screen's name.

| Part · its line in Settings | Stop | Opens | Points at | Title | Words |
| --- | --- | --- | --- | --- | --- |
| **Ask from any app** · Highlight, snip or talk, wherever you are (`keyboard`) | `ask-key` | Settings › Shortcuts | the Ask Otty row | Ask about anything | In any app, highlight something and press {key}. With nothing highlighted, draw a box round what you mean. |
| | `ask-talk` | Settings › Shortcuts | the Talk to Otty row | Talk instead of typing | Hold {key} while you talk, then let go. Your words wait in the box until you send them. |
| | `ask-pool` | Settings › You & Otty | Show the floating otter | Otty in the pool | Click the floating otter to open this window. Right-click it for Pause and more. |
| | `ask-roam` | Settings › You & Otty | Desktop pet | Where Otty swims | Let it roam your screen, keep it in the pool, or keep it quiet. |
| **Home** · Your day at a glance | `home-go` | **press** Home | its place in the nav | Home | How your day stands, at a glance. Press it to open. |
| | `home-words` | Home | the greeting | Your day in one line | If something needs your OK, it says so here, and the card is just below. |
| | `home-cards` | Home | the first card | Cards for your day | Your calendar, what’s due, your goals, and what Otty is looking after. |
| | `home-custom` | Home | Customise Home | Make Home yours | Choose which cards you see. |
| | `home-box` | Home | the message box | Ask from here too | What you type here starts a new chat. |
| **Chat** · Questions, files and things Otty makes | `chat-go` | **press** Chat | its place in the nav | Chat | Where you and Otty talk. Press it to open. |
| | `chat-box` | Chat | the message box | Ask anything | Otty can look things up, work out sums, draw charts, and write documents, slides and sheets. |
| | `chat-snip` | Chat | the scissors | Show Otty what you see | Snip part of your screen, then ask about it. |
| | `chat-files` | Chat | the paperclip | Give it files | PDFs, Office files, pictures and code. You can drop them on this window too. |
| | `chat-steps` | Chat | the message box | Let Otty point the way | Ask how to do something in an app you have open. Otty can point at each button there, just as it’s doing now. |
| | `chat-answer` | Chat | the latest answer's buttons | Under each answer | Copy it or try again. The ··· menu has more, like making it shorter or keeping it. |
| | `chat-new` | Chat | New chat | Start fresh | A new subject goes best in a new chat. |
| | `chat-past` | Chats | the chats' search box | Find an old chat | Search by a word you remember, or by what it was about. |
| **Logbook** · What Otty did, and how to undo it | `log-go` | **press** Logbook | its place in the nav | Logbook | Everything Otty did, is doing and will do. Press it to open. |
| | `log-views` | Logbook | the first view, or the views' menu | Look for one thing | What needs you, what’s coming up, what Otty changed, and what left your Mac. |
| | `log-list` | Logbook | the newest line | Every line opens | See what happened and why. When a change can be taken back, Undo is on its line. |
| **Notebook** · What Otty knows about you | `note-go` | **press** Notebook | its place in the nav | Notebook | What Otty knows about you. Press it to open. |
| | `note-add` | Notebook | Add something | Yours to change | Add something Otty should know. You can change or delete any note, any time. |
| | `note-words` | Notebook | the Phrasebook tab | Words you’re learning | Save a word from an explanation, and a Phrasebook shows up here to practise with. |
| **Calendar** · Your week, and help with it | `cal-go` | **press** Calendar | its place in the nav | Calendar | Your week, with your connected calendars beside it. Press it to open. |
| | `cal-add` | Calendar | Add | Add an event | Press here, or ask Otty in a chat to find a free hour and plan it. |
| | `cal-view` | Calendar | Week and Month | The view you like | Switch between the week and the month. A small paw marks what Otty added. |
| **Pouch** · Things worth keeping | `pouch-go` | **press** Pouch | its place in the nav | Pouch | Charts, pictures, slides and whole answers you kept. Press it to open. |
| | `pouch-keep` | Pouch | the search box, or the empty Pouch | Keep what you like | Press Keep under a chart or a picture, and find it here later. |
| | `pouch-new` | Pouch | New | Make something yourself | Start a document, slides or a sheet. Otty can help you write and edit it. |
| **Plans** · Goals, and things done for you | `plans-go` | **press** Plans | its place in the nav | Plans | Your goals, and things Otty does for you. Press it to open. |
| | `plans-new` | Plans | New | Hand something over | Track a goal, watch a web page, get a brief before meetings, or teach Otty a routine by doing it once. |
| **Den** · Play with Otty | `den-go` | **press** Den | its place in the nav | Den | A quiet place to play with Otty. Press it to open. |
| | `den-shelf` | Den | the keepsakes | Keepsakes and snacks | Asking Otty things fills its snack basket, and first times leave a keepsake on the shelf. |
| **Make Otty yours** · Connections, folders and privacy (`settings`) | `set-links` | Settings › Connections | the connections | Connect your apps | Calendars, mail, Slack, Canvas and Notion. Otty only reads, until you let it add things. |
| | `set-folders` | Settings › Connections | Folders | Share a folder | Otty sees only the folders you pick here, and only looks until you say otherwise. |
| | `set-tiles` | Settings › My tiles | the section | Questions you ask often | Save one as a tile, and it’s one press away. |
| | `set-care` | Settings › Look after me | the section | Look after me | Gentle words about breaks and clashes. Off until you choose them. |
| | `set-features` | Settings › Your features | the section | Small tools, made for you | Ask Otty for a timer or a tracker. It builds it, and you find it here. |
| | `set-sent` | Settings › Privacy | See what left my Mac | What left your Mac | Every question, search and page read is listed there. |
| | `set-pause` | Settings › Privacy | Pause | Stop everything | One press pauses Otty, and nothing runs until you say so. |
| the end | `end` | Settings › Show me around | nothing | That’s all of it | Come back to any part here, whenever you like. |

Counted in the box per part, press stops included. A new screen or feature adds its stop here and in `tour/steps.ts`; the tour's own scenes fail when a stop's control can't be found.

### In Chinese

| English | 繁體中文 |
| --- | --- |
| Show me around | 帶我逛逛 |
| A tour of everything Otty does | 看看 Otty 會做的一切 |
| {n} of {total} parts seen | 看過 {total} 部分中的 {n} 部分 |
| All seen | 全部看過了 |
| Otty points at one thing at a time, right here in this window. Press what it points at, or press Next. | Otty 會在這個視窗裏逐一指給你看。按它指着的地方，或者按「下一步」。 |
| Start the tour | 開始逛逛 |
| Carry on from {part} | 由「{part}」繼續 |
| Start again | 重新開始 |
| Or pick a part | 或者選一部分 |
| Seen | 看過了 |
| Stop the tour | 結束導覽 |
| {n} of {total} | {n} / {total} |
| We were looking at {part}. | 剛才看到「{part}」。 |
| Take me back | 帶我回去 |
| Stop here | 到此為止 |
| Ask from any app | 在任何應用程式發問 |
| Highlight, snip or talk, wherever you are | 無論在哪裏，都可以反白、截圖或說話 |
| Ask about anything | 甚麼都可以問 |
| In any app, highlight something and press {key}. With nothing highlighted, draw a box round what you mean. | 在任何應用程式反白文字，然後按 {key}。沒有反白的話，就框起你想問的地方。 |
| Hold {key} while you talk, then let go. Your words wait in the box until you send them. | 按住 {key} 說話，然後放開。你的話會留在輸入框，等你傳送。 |
| Otty in the pool | 池中的 Otty |
| Click the floating otter to open this window. Right-click it for Pause and more. | 按一下浮動的 Otty 就會打開這個視窗。按右鍵可以暫停，還有更多選項。 |
| Where Otty swims | Otty 在哪裏游泳 |
| Let it roam your screen, keep it in the pool, or keep it quiet. | 讓它在螢幕上游來游去、留在池中，或者保持安靜。 |
| Your day at a glance | 一眼看清今天 |
| How your day stands, at a glance. Press it to open. | 一眼看清今天的情況。按一下打開。 |
| Your day in one line | 一句話看今天 |
| If something needs your OK, it says so here, and the card is just below. | 有事情需要你同意時，這裏會告訴你，卡片就在下面。 |
| Cards for your day | 今天的卡片 |
| Your calendar, what’s due, your goals, and what Otty is looking after. | 你的日曆、快到期的事、目標，還有 Otty 正在照看的事。 |
| Make Home yours | 把主頁變成你的 |
| Choose which cards you see. | 選擇想看到的卡片。 |
| Ask from here too | 在這裏也可以問 |
| What you type here starts a new chat. | 在這裏輸入，就會開始新對話。 |
| Questions, files and things Otty makes | 問題、檔案和 Otty 做的東西 |
| Where you and Otty talk. Press it to open. | 你和 Otty 對話的地方。按一下打開。 |
| Ask anything | 甚麼都可以問 Otty |
| Otty can look things up, work out sums, draw charts, and write documents, slides and sheets. | Otty 可以查找資料、計數、畫圖表，還會寫文件、簡報和試算表。 |
| Show Otty what you see | 讓 Otty 看看你看到的 |
| Snip part of your screen, then ask about it. | 截取螢幕的一部分，然後發問。 |
| Give it files | 給它檔案 |
| PDFs, Office files, pictures and code. You can drop them on this window too. | PDF、Office 檔案、圖片和程式碼都可以。你也可以直接拖到這個視窗。 |
| Let Otty point the way | 讓 Otty 指路 |
| Ask how to do something in an app you have open. Otty can point at each button there, just as it’s doing now. | 問問怎樣在打開了的應用程式裏做一件事。Otty 可以逐個按鈕指給你看，就像現在這樣。 |
| Under each answer | 每個回答下面 |
| Copy it or try again. The ··· menu has more, like making it shorter or keeping it. | 可以拷貝或再試一次。「···」選單還有更多，例如縮短或保留回答。 |
| Start fresh | 重新開始話題 |
| A new subject goes best in a new chat. | 新話題最好用新對話。 |
| Find an old chat | 找回舊對話 |
| Search by a word you remember, or by what it was about. | 用你記得的字，或者對話的內容來搜尋。 |
| What Otty did, and how to undo it | Otty 做過的事，以及怎樣還原 |
| Everything Otty did, is doing and will do. Press it to open. | Otty 做過、正在做和將會做的一切。按一下打開。 |
| Look for one thing | 只看一樣 |
| What needs you, what’s coming up, what Otty changed, and what left your Mac. | 需要你的事、即將發生的事、Otty 改過的東西，還有離開過你 Mac 的資料。 |
| Every line opens | 每一行都可以打開 |
| See what happened and why. When a change can be taken back, Undo is on its line. | 看看發生了甚麼和原因。可以還原的改動，那一行會有「還原」。 |
| What Otty knows about you. Press it to open. | Otty 對你的認識。按一下打開。 |
| Yours to change | 由你決定 |
| Add something Otty should know. You can change or delete any note, any time. | 加入 Otty 應該知道的事。任何筆記都可以隨時更改或刪除。 |
| Words you’re learning | 你正在學的字詞 |
| Save a word from an explanation, and a Phrasebook shows up here to practise with. | 從解釋中儲存字詞，這裏就會出現詞語簿，讓你練習。 |
| Your week, and help with it | 你的一週，還有幫手 |
| Your week, with your connected calendars beside it. Press it to open. | 你的一週，連同已連接的日曆。按一下打開。 |
| Press here, or ask Otty in a chat to find a free hour and plan it. | 按這裏，或者在對話中叫 Otty 找個空檔來安排。 |
| The view you like | 選你喜歡的檢視 |
| Switch between the week and the month. A small paw marks what Otty added. | 在一週和一個月之間切換。小爪印代表是 Otty 加入的。 |
| Things worth keeping | 值得保留的東西 |
| Charts, pictures, slides and whole answers you kept. Press it to open. | 你保留的圖表、圖片、簡報和整個回答。按一下打開。 |
| Keep what you like | 保留你喜歡的 |
| Press Keep under a chart or a picture, and find it here later. | 在圖表或圖片下按「保留」，之後就可以在這裏找到。 |
| Make something yourself | 自己動手做 |
| Start a document, slides or a sheet. Otty can help you write and edit it. | 開始寫文件、簡報或試算表。Otty 可以幫你寫和修改。 |
| Goals, and things done for you | 目標，還有替你做的事 |
| Your goals, and things Otty does for you. Press it to open. | 你的目標，還有 Otty 替你做的事。按一下打開。 |
| Hand something over | 交給 Otty |
| Track a goal, watch a web page, get a brief before meetings, or teach Otty a routine by doing it once. | 跟進目標、留意網頁、會議前收到簡介，或者示範一次來教 Otty 一套步驟。 |
| Play with Otty | 和 Otty 玩 |
| A quiet place to play with Otty. Press it to open. | 一個可以安靜地和 Otty 玩的地方。按一下打開。 |
| Keepsakes and snacks | 紀念品和小食 |
| Asking Otty things fills its snack basket, and first times leave a keepsake on the shelf. | 向 Otty 發問會為它添小食，而每個第一次都會在架上留下紀念品。 |
| Make Otty yours | 把 Otty 變成你的 |
| Connections, folders and privacy | 連接、資料夾和私隱 |
| Connect your apps | 連接你的應用程式 |
| Calendars, mail, Slack, Canvas and Notion. Otty only reads, until you let it add things. | 日曆、郵件、Slack、Canvas 和 Notion。Otty 只會閱讀，除非你准許它加入東西。 |
| Share a folder | 分享資料夾 |
| Otty sees only the folders you pick here, and only looks until you say otherwise. | Otty 只看到你在這裏選的資料夾，而且只會看，除非你另外准許。 |
| Questions you ask often | 你常問的問題 |
| Save one as a tile, and it’s one press away. | 存成快捷問題，之後按一下就可以問。 |
| Gentle words about breaks and clashes. Off until you choose them. | 溫柔地提醒你休息和時間衝突。你選了才會開啟。 |
| Small tools, made for you | 為你而做的小工具 |
| Ask Otty for a timer or a tracker. It builds it, and you find it here. | 叫 Otty 做個計時器或記錄工具。它做好之後，就會放在這裏。 |
| Every question, search and page read is listed there. | 每個問題、搜尋和讀過的網頁都會列在那裏。 |
| Stop everything | 全部停下來 |
| One press pauses Otty, and nothing runs until you say so. | 按一下就會暫停 Otty，直至你叫它繼續。 |
| That’s all of it | 全部逛完了 |
| Come back to any part here, whenever you like. | 想重看哪一部分，隨時回來這裏。 |

## Part 6 · Scenes and tests

- **Preview scenes** (panel): `tour` (the page, nothing seen), `tour-part` (three parts seen, left part way), `tour-stop` (a stop in the wide window), `tour-menu` (compact, a press stop with the screen menu open), `tour-away`, `tour-end`.
- **A walk** (`tools/ui-preview/screens/tour.screens.ts`): at 420, 760 and 1280 wide, every stop from the first to the end, by the primary button alone; each stop's control is found (except those that need something the scene hasn't got), the ring is on it, and the box is inside the window.
- **Unit:** the parts for each setting (den off, chats off); where the box goes; what's kept and a damaged `otty.tour`; going on by itself; Back; wandered off; Esc doesn't reach the window.
- **Smoke:** steps 377 to 379 in the checklist.

## New values

The box's width, 300, and the ripple's, 80. Everything else is a token or Show me's own number.
