# Gemini Handoff — Block Blast! Adventure Master (iOS App Store Real-Device Edition `block-blast-ios-store-v1`)

## 1. Mission, Branch Isolation & Role Split

- **Project**: Standalone WeChat Mini Game edition of the owner's freshly downloaded **iOS App Store Block Blast! Adventure Master (`v1.9.131_109_B`)**, built directly from 6 real-device HD iPhone screenshots supplied in `docs/ios-reference/`.
- **Branch**: `wx/standalone/block-blast-ios-store-v1` (cut cleanly from `wx/standalone/block-blast-2026-season-v1` commit `db265f5`).
- **Role Split**: **Gemini is the SOLE editor of game source code** (`src/engine.js`, `src/locale-zh.js`, `wechat-minigame/src/game.js`, `wechat-minigame/game.js` via build script, tests, and comparison evidence). The local host packages this handoff, imports Gemini's returned ZIP byte-for-byte after SHA-256 verification, runs build/tests/3-minute audible E2E video recording, and generates a test-AppID WeChat CLI preview QR.
- **Test AppID Strictly Pinned**: `wechat-minigame/project.config.json` MUST remain test AppID **`wx91b93b31d0145e09`** (NEVER change to formal AppID `wxc7fd8fd8b4292315`).

---

## 2. Included iOS App Store Reference Screenshots (`docs/ios-reference/`)

All 6 real-device HD screenshots are included in `docs/ios-reference/`:

| File | SHA-256 (prefix) | Screen & Key Elements to Replicate 1:1 |
| --- | --- | --- |
| `docs/ios-reference/01-hungry-studio-splash.jpg` | `be6d04ec…` | Brand blue vertical gradient splash (`#1238B0` → `#0B70D5`) |
| `docs/ios-reference/02-block-blast-loading.jpg` | `90c2cbbc…` | Royal-to-azure blue loading screen with glossy 3D multicolor **BLOCK** (`B` orange, `L` sky blue, `O` red + tilted golden 3-prong crown, `C` yellow, `K` purple), slanted cyan 3D **BLAST**, **ADVENTURE MASTER** subtitle, and floating tilted yellow 4-cell L-block loader |
| `docs/ios-reference/03-home-dual-mode.jpg` | `d441aa4b…` | **Dual-Mode Home Hall**: same royal-to-azure gradient + 3D crown logo; stacked warm orange 3D **Adventure / 冒险模式** button (left white clock icon + top-left diagonal red ribbon **`6d19h`**) and emerald-teal 3D **Classic / 经典模式** button (left white `∞` icon + top-right chestnut-brown & gold-trimmed crest badge with golden crown + dynamic Classic Best Score) |
| `docs/ios-reference/04-adventure-96-map.jpg` | `c92f0a7f…` | **96-Level Adventure Jigsaw Silhouette Map**: slate-blue top bar (`#4D67B8`) with `<` back + `冒险模式` title, deep periwinkle-indigo stage (`#3A4F94`), dark-navy trophy silhouette with star + prompt text, **exact 13-row 96-cell irregular jigsaw grid (`1..96`)**, completed tiles bright icy cyan, current/selected frontier tile glowing golden yellow with white border + floating golden diamond above it, locked tiles muted navy, bottom emerald-green 3D button **`第 N 关`** |
| `docs/ios-reference/05-adventure-level3-eggplant.jpg` | `01bf14de…` | **Adventure L3 Giant Eggplant In-Game**: deep cobalt-indigo background (`#39539E` → `#3E5CA8`), faint `v1.9.131_109_B` top watermark (capsule-safe), minimal top bar (`<` left, `⚙️` right, centered large glossy **Blue Diamond `25`** & **Orange Pentagon `25`** counters), recessed 8×8 dark navy board (`#1E264F`) filled with diagonal **Giant Eggplant pixel art** (green stem + purple body + **10 beveled Wooden Sand-Gold Gem Crates** holding gems), bottom 3-slot tray with **mixed-material pieces** (colored blocks + wooden gem crates in the SAME piece), **ZERO cluttered bottom buttons!** |
| `docs/ios-reference/06-classic-mode.jpg` | `8aef77c6…` | **Classic Endless Mode**: deep cobalt-indigo background, top-left golden crown + golden best score, top-right theme switcher icon (`Beta` pill optional) + `⚙️` gear, huge crisp bold white centered current score, clean empty 8×8 start board, glossy 3D chamfered beveled colorful blocks, 3-piece tray, **ZERO cluttered bottom buttons!** |

---

## 3. Mandatory 5-Screen Native Experience Specification

> **Language & Localization**: Use clean, natural Simplified Chinese UI copy across buttons/headers/modals (`冒险模式`, `经典模式`, `第 N 关`, `参与冒险挑战，赢取专属奖杯。`, `游戏设置`, `返回主页`, `重新开始本关`, etc.) while keeping the iconic `BLOCK BLAST` 3D multicolor crown logo (with crisp Chinese subtitle or `ADVENTURE MASTER`) and iconic red ribbon `6d19h` visually faithful to the 6 iOS screenshots!
>
> **WeChat Capsule Safe Area (CRITICAL)**: Every screen MUST strictly respect `wechat-minigame/src/layout.js` (`LAYOUT.hudY`, `LAYOUT.menuRectClient`, `LAYOUT.gameClubRectClient`, `LAYOUT.usableBottomLogical`) so **ZERO interactive buttons, titles, icons, or watermarks overlap the top-right WeChat capsule** on `390×844`, `375×667`, and `360×800`!
> - **WeChat Game Club Button (`game-club.js`)**: Show on the **Home Hall** screen (`LAYOUT.gameClubRectClient`, top-left aligned with capsule, 0 overlap); **automatically hide** on Splash, 96-Map, Adventure gameplay, Classic gameplay, and whenever ANY modal/overlay is open!

### Screen 0 — Fast Brand Loading Transition (~0.8s)
- Renders the `02-block-blast-loading.jpg` royal-to-azure blue gradient + 3D multicolor crown `BLOCK BLAST` logo + floating tilted yellow L-block animation.
- Automatically transitions to **Home Hall** after ~0.8 seconds (any tap immediately skips to Home so startup never feels sluggish).

### Screen 1 — Dual-Mode Home Hall (1:1 `03-home-dual-mode.jpg`)
- Background: royal-to-azure vertical gradient (`#143BB6` → `#0F7AD9`).
- Upper half: glossy 3D multicolor crown `BLOCK BLAST` / `ADVENTURE MASTER` logo (with clean subtle Chinese subtitle `冒险大师` if tasteful, keeping exact proportions of Screenshot 3).
- Lower half:
  1. **Adventure Button (`冒险模式`)**: warm orange 3D rounded button (`#FFB010` → `#F08800` + bottom bevel shadow), white circular clock icon on left, bold white text `冒险模式`, and crisp diagonal bright-red ribbon on top-left corner displaying **`6d19h`** (or live weekly countdown). Clicking enters **Screen 2 (96-Level Adventure Map)**.
  2. **Classic Button (`经典模式`)**: emerald-teal 3D rounded button (`#1AD4A1` → `#0CB082` + bottom bevel shadow), white bold `∞` icon on left, bold white text `经典模式`, and perched on its top-right border a chestnut-brown + gold-trimmed crest badge containing a golden crown + persisted `classicBestScore`. Clicking enters **Screen 4 (Classic Endless Mode)**.
- Expose home button hitboxes in `window.__GAME_DEBUG__.getState()` for reliable pointer click automation!

### Screen 2 — 96-Level Adventure Jigsaw Silhouette Map (1:1 `04-adventure-96-map.jpg`)
- Top slate-blue bar (`#4D67B8`) sitting safely below WeChat capsule (`y >= LAYOUT.hudY`, or full-width header whose interactive `<` back button and `冒险模式` title sit safely at `y >= LAYOUT.hudY` with 0 capsule overlap!).
- Deep periwinkle-indigo body (`#3A4F94`) containing:
  - Centered dark-navy trophy silhouette with inner star + concise Chinese caption `参与冒险挑战，赢取专属奖杯。`
  - **EXACT 13-row, 96-cell irregular jigsaw silhouette** transcribed pixel-for-pixel from `04-adventure-96-map.jpg` (11 columns `col 0..10`, numbered bottom-to-top, left-to-right `1..96`):
    - Row 0 (bottom): cols `0..10` → `1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11` (11 cells)
    - Row 1: cols `1..9` → `12..20` (9 cells)
    - Row 2: cols `2..9` → `21..28` (8 cells)
    - Row 3: cols `3..8` → `29..34` (6 cells)
    - Row 4: cols `2..7` → `35..40` (6 cells)
    - Row 5: cols `2..8` → `41..47` (7 cells)
    - Row 6: cols `2..9` → `48..55` (8 cells)
    - Row 7: cols `1..9` → `56..64` (9 cells)
    - Row 8: cols `1..8` → `65..72` (8 cells)
    - Row 9: cols `1..8` → `73..80` (8 cells)
    - Row 10: cols `2..8` → `81..87` (7 cells)
    - Row 11: cols `2..7` → `88..93` (6 cells)
    - Row 12 (top): cols `4..6` → `94, 95, 96` (3 cells)
    - Total = `11+9+8+6+6+7+8+9+8+8+7+6+3 = 96` cells!
  - Tile states:
    - Completed (`level < highestUnlockedLevel`): glossy icy-cyan 3D bevel tile (`#5EE2FF` → `#27B4E8`)
    - Selected / Current frontier (`level === selectedLevel`): bright golden-yellow tile (`#FFD83B`) with crisp white outline + animated **floating 3D golden diamond** above it!
    - Locked (`level > highestUnlockedLevel`): muted deep-navy cell (`#28376B`) with subtle border & level number
  - Tapping any unlocked cell (`1..highestUnlockedLevel`) selects it; tapping the bottom emerald-green 3D button **`第 N 关`** (`#3CE11E` → `#25B80E`, matching Screenshot 4's `Level 3` button) launches that level directly!

### Screen 3 — Adventure Gameplay: Pixel-Art Boards + Wooden Gem Crates + Mixed-Material Tray (1:1 `05-adventure-level3-eggplant.jpg`)
- **Minimal Top HUD** (strictly capsule-safe, `y >= LAYOUT.hudY`):
  - Top-left: `<` back button (returns to Adventure 96-map).
  - Top-right: `⚙️` settings gear icon (opens Settings modal containing: 背景音乐 toggle, 游戏音效 toggle, 重新开始本关, 返回冒险地图, 返回主页).
  - Center below top icons: ONLY the level's core objective —
    - For gem-collection levels: large glossy faceted gem icons side-by-side with bold white remaining numbers underneath (e.g., L3 shows Blue Diamond `25` and Orange Pentagon `25`).
    - For score levels: crisp large current score / target score progress bar.
  - **REMOVE the bottom "重新开始本关" button from gameplay!** Keeping the bottom area completely clean below the 3-piece tray makes the board and tray spacious and 1:1 faithful to Screenshot 5 & Screenshot 6 (restart lives cleanly inside `⚙️` Settings and in end-of-level modals!).
- **Wooden Sand-Gold Gem Crate Material**:
  - Render gem-carrying cells as warm beveled wooden sand-gold crates (`#E5C287` top highlight, `#C49B5E` wood face with subtle horizontal wood-grain texture, `#9A7440` bottom/right bevel, `#7A572A` recessed inner frame) with the glossy faceted gem centered on top (matching Screenshot 5!).
- **Mixed-Material Candidate Pieces (CRITICAL MECHANIC FROM SCREENSHOT 5)**:
  - Extend the piece data model cleanly in `src/engine.js` so each cell in a tray piece can optionally carry its own `color` and/or `gem` (`cellGems` / `cellColors` array or per-cell descriptor, while staying backward-compatible with existing helpers!).
  - On gem-collection levels, trays naturally deal **mixed-material pieces** where some cells are normal glossy colored blocks and some cells are **Wooden Gem Crates** carrying target gems (just like all 3 tray pieces in Screenshot 5!).
  - Clearing a row/column containing Wooden Gem Crates pops each gem out with a flying arc particle into the top goal counter, decrementing remaining count (`25 → 24 → ... → 0`)!
- **Level 3 — Giant Eggplant (100% EXACT CELL-BY-CELL LOCK FROM `05-adventure-level3-eggplant.jpg`)**:
  - Exact 8×8 initial board (`r = 0..7` top-to-bottom, `c = 0..7` left-to-right):
    - `r=0`: `. . . . . G . .` → `(0,5)=Green`
    - `r=1`: `. . . . G G G .` → `(1,4)=Green, (1,5)=Green, (1,6)=Green`
    - `r=2`: `. . . . P P P .` → `(2,4)=Purple, (2,5)=Purple, (2,6)=Purple`
    - `r=3`: `. . . P N D P .` → `(3,3)=Purple, (3,4)=Crate(pentagon), (3,5)=Crate(diamond), (3,6)=Purple`
    - `r=4`: `. . P N D N P .` → `(4,2)=Purple, (4,3)=Crate(pentagon), (4,4)=Crate(diamond), (4,5)=Crate(pentagon), (4,6)=Purple`
    - `r=5`: `. P N D N P . .` → `(5,1)=Purple, (5,2)=Crate(pentagon), (5,3)=Crate(diamond), (5,4)=Crate(pentagon), (5,5)=Purple`
    - `r=6`: `. P D N P . . .` → `(6,1)=Purple, (6,2)=Crate(diamond), (6,3)=Crate(pentagon), (6,4)=Purple`
    - `r=7`: `. P P P . . . .` → `(7,1)=Purple, (7,2)=Purple, (7,3)=Purple`
    - *(Exact cell count: 4 Green stem + 15 Purple skin + 10 Wooden Gem Crates [4 Blue Diamonds + 6 Orange Pentagons] = 29 filled cells!)*
  - Exact L3 goal: `collectTargets: { diamond: 25, pentagon: 25 }` (total 50 gems).
  - Exact L3 opening wave (Wave 1 tray, reproducing Screenshot 5's 3 mixed-material pieces!):
    1. Left: 3×2 J-shape (`[[0,1],[1,1],[2,0],[2,1]]`) — `(0,1),(1,1)` Green + `(2,0),(2,1)` Wooden Crate (`pentagon`)
    2. Middle: 3×3 inverted-L (`[[0,0],[0,1],[0,2],[1,2],[2,2]]`) — `(0,0),(0,1),(2,2)` Blue + `(0,2)` Wooden Crate (`pentagon`) + `(1,2)` Wooden Crate (`diamond`)
    3. Right: 3×2 inverted-L (`[[0,0],[0,1],[1,1],[2,1]]`) — `(0,0)` Wooden Crate (`pentagon`) + `(0,1)` Wooden Crate (`diamond`) + `(1,1),(2,1)` Yellow
- **L1–L20 Complete Full-Canvas Pixel-Art Adventure Campaign (NO sparse 4-block placeholder boards!)**:
  - Design **L1–L20** (and clean procedural/authored continuations for L21–L96 on the 96-level map) in the exact same `v1.9.131` visual language — every single level L1–L20 has a **rich, charming, full-board 8×8 pixel-art motif** (fruits, cherries, strawberry, eggplant [L3 exact], watermelon, heart, crown, butterfly, pineapple, trophy, mushroom, fish, duck, rocket, star, castle, gem-vault, rainbow, owl, diamond chalice, etc.) combined with Wooden Gem Crates and mixed-material gem dealing (plus score-target pixel-art levels)!
  - **Welcoming early curve**:
    - **L1**: Charming full-canvas pixel-art motif (e.g., Red Apple or Cherry with green leaf & bright colored blocks + 4–6 Wooden Gem Crates, brisk achievable goal like ~12 gems or score 220 so players feel instant satisfaction and clear L1 in ~6–10 moves!).
    - **L2**: Vibrant full-canvas pixel-art motif (e.g., Golden Crown or Strawberry with Wooden Gem Crates, ~16–20 gems or score 320, clears smoothly in ~8–12 moves!).
    - **L3**: **100% Exact Screenshot 5 Giant Eggplant** (`diamond: 25, pentagon: 25`) with generous mixed-material gem dealing so it feels crisp, exciting, and rewarding!
    - **L4–L20**: Rich escalating pixel-art motifs with multi-gem & score challenges, natural multi-size piece variety (never spamming 1×1/1×2), genuine live-board spatial deadlock detection, and Rewarded Ad Rescue (cancel = 100% unchanged board; complete = clear center 4×4 + deal 3 placeable pieces)!
  - **Honest Evidence Classification in `docs/V_IOS_STORE_HANDOFF_REPORT.md`**:
    - Clearly separate `screenshot_exact` items (Home UI `03`, 96-level jigsaw silhouette `04`, L3 Giant Eggplant board + goals + Wave 1 mixed tray `05`, Classic UI `06`, Loading logo `02`) from `ios_v1_9_style_authored` levels (L1–L2, L4–L20, L21–L96 designed to faithfully match the `v1.9.131` pixel-art + wooden-crate + mixed-tray style; if you also verify any other exact `v1.9.131` public iOS levels, document them with exact source/timestamp and never overclaim).

### Screen 4 — Classic Endless Mode (1:1 `06-classic-mode.jpg`)
- Top minimal bar (strictly capsule-safe, `y >= LAYOUT.hudY`):
  - Top-left: Golden crown icon + golden-orange bold `classicBestScore` (dynamically persisted).
  - Top-right: **Theme Switcher** icon button (toggles cleanly through 3 tasteful palettes: `经典深蓝` matching Screenshot 6, `翡翠夜空`, `暖琥珀夜`) + `⚙️` Settings gear (with 音效/音乐/重新开始/返回主页).
  - Center below top bar: HUGE bold crisp white current score (`score`).
- Gameplay:
  - Starts with a clean empty 8×8 dark-navy recessed board.
  - High-gloss 3D chamfered beveled blocks (`PALETTE`), natural multi-size piece variety, Combo streaks (`连击 ×2/×3…`), multi-line blasts, floating score popups, real-time high score updates.
  - Genuine live-board spatial deadlock → Rewarded Ad Rescue modal (cancel leaves board 100% unchanged; complete clears center 4×4 + deals 3 placeable pieces; or restart Classic run).

---

## 4. 100% Protected Files (ZERO-BYTE DIFF REQUIRED)

You MUST NOT modify a single byte of the following files (exact baseline SHA-256 hashes):

| Protected File | Required Exact SHA-256 (0-byte diff) | Reason |
| --- | --- | --- |
| `src/audio.js` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | Approved GameCity `#01` audio bridge |
| `wechat-minigame/src/audio.js` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | Approved GameCity `#01` WebAudio BGM & SFX |
| `wechat-minigame/src/layout.js` | `3241789399c6cd948ceee2f95ac261557cd80f97833f722e66a637cae388924d` | v5 WeChat capsule dynamic safe-area calculator |
| `wechat-minigame/src/ad-config.js` | `de8c3173d34777d699c541ed08db63bcbf4f1d98beb9801dca8aacf90b43e44a` | v5 3-slot IAA config (blank safe IDs) |
| `wechat-minigame/src/ads.js` | `9b2fed52ec0d6780b105e04dad9a14f17385c16f2c60c62c2b9786c6ba7f501d` | v5 Rewarded + Interstitial + Banner adapter |
| `wechat-minigame/src/game-club.js` | `19112a50c2720db4abdcd0fde66dc99b71d30aa87b90cd4cfa6d4998aa0963fc` | v5 WeChat built-in Game Club controller |
| `wechat-minigame/project.config.json` | `cd48ffd725ddfd566db348fce8aa3458f2e92c8aff4efe543e7841fa914da095` | Test AppID `wx91b93b31d0145e09` strictly pinned |

*(Compute all extra UI rects for Splash / Home / 96-Map / Minimal Adventure & Classic Top Bar cleanly inside `wechat-minigame/src/game.js` anchored strictly below `LAYOUT.hudY` so `layout.js` stays 0-byte diff and `test/layout.test.js` passes 100%!)*

---

## 5. Required Evidence, Comparison Screenshots, Tests & Return ZIP

Before packaging your return ZIP, run and verify:

1. `node scripts/build-wechat.mjs` — builds `wechat-minigame/game.js` cleanly with zero WAV files.
2. `node --test test/*.test.js` — ALL unit tests PASS (keep `ads.test.js`, `audio-parity.test.js`, `game-club.test.js`, `layout.test.js`, `locale-zh.test.js` passing 100%, and update `test/engine.test.js` to thoroughly verify the 96-level map silhouette, L3 Giant Eggplant exact 8×8 matrix + opening mixed tray, wooden gem crates, mixed-material piece placement/collection, L1–L20 pixel-art campaign, Classic mode scoring/best/deadlock/rescue!).
3. Visible Playwright WeChat Canvas runtime E2E (`scripts/test-wechat-runtime.mjs`) across `390×844`, `375×667`, and `360×800`:
   - 0 console errors, 0 page errors;
   - 0 WeChat capsule overlap across Home, 96-Map, Adventure gameplay, and Classic gameplay;
   - Game Club button visible on Home (0 overlap with capsule), hidden on Map / Adventure / Classic / Modals;
   - Full interactive flow verified via real clicks/drags: Home → Adventure 96-Map → L1/L2/L3 Giant Eggplant (mixed-material placement & gem collection) → genuine deadlock + cancelled ad (board 100% unchanged) + completed ad rescue (center 4×4 cleared) → return Home → Classic Endless mode (theme toggle, placement, line clear, score increment).
4. **Side-by-Side Reference vs Live Comparison PNGs** saved in `docs/ios-store-overlays/`:
   - `01-home-compare.png` (`docs/ios-reference/03-home-dual-mode.jpg` vs live `390×844` Home)
   - `02-map-96-compare.png` (`docs/ios-reference/04-adventure-96-map.jpg` vs live `390×844` 96-Level Map)
   - `03-level3-eggplant-compare.png` (`docs/ios-reference/05-adventure-level3-eggplant.jpg` vs live `390×844` L3 Giant Eggplant)
   - `04-classic-mode-compare.png` (`docs/ios-reference/06-classic-mode.jpg` vs live `390×844` Classic Mode)
   - *(Optional bonus: `00-loading-compare.png` comparing `02-block-blast-loading.jpg` vs live loading screen!)*
5. Write `docs/V_IOS_STORE_HANDOFF_REPORT.md` containing:
   - Honest classification table (`screenshot_exact` vs `ios_v1_9_style_authored` for all screens and L1–L20+);
   - Protected-file 0-byte diff SHA-256 verification table;
   - Unit test + 3-viewport E2E results + capsule/game-club clearance table;
   - Explicit list of unverified boundaries (real WeChat DevTools / physical phone / real ad fill).
6. **Return ONE clean, complete source ZIP** as a clickable download attachment (`block-blast-ios-store-v1-source.zip`, excluding `node_modules` and `.git`), including updated `MANIFEST.json`, `SHA256SUMS.txt`, built `wechat-minigame/game.js`, `docs/V_IOS_STORE_HANDOFF_REPORT.md`, and `docs/ios-store-overlays/*.png`, and print the ZIP's SHA-256 in your reply.
7. Do NOT merge, tag, upload to WeChat, or publish.
