# Block Blast! Adventure Master (iOS App Store `v1.9.131_109_B`) — Handoff Report

- **Branch**: `wx/standalone/block-blast-ios-store-v1`
- **Target Build**: Hungry Studio — Block Blast! Adventure Master (`v1.9.131_109_B`, iOS App Store)
- **Test AppID**: `wx91b93b31d0145e09` (`wechat-minigame/project.config.json`, 0-byte diff)
- **Built Bundle**: `wechat-minigame/game.js` (`95.73 kB`, GameCity `#01` WebAudio synthesis, 0 WAV files)

---

## 1. Honest Evidence Classification (`screenshot_exact` vs `ios_v1_9_style_authored`)

### 1.1 Five-Screen UI & Mechanics

| Screen / Feature | Classification | Reference / Notes |
| --- | --- | --- |
| Screen 0 — Brand Loading (~0.8s, tap to skip) | `screenshot_exact` | `docs/ios-reference/02-block-blast-loading.jpg` — Royal-to-azure blue gradient, 3D multicolor crown `BLOCK BLAST` / `ADVENTURE MASTER` logo, floating tilted yellow 4-cell L-block loader (`docs/ios-store-overlays/00-loading-compare.png`). |
| Screen 1 — Dual-Mode Home Hall | `screenshot_exact` | `docs/ios-reference/03-home-dual-mode.jpg` — 3D crown logo, stacked orange 3D `冒险模式` button (white clock icon + folded top-left red ribbon `6d19h`) and emerald-teal 3D `经典模式` button (white `∞` icon + chestnut-gold crown best-score crest). WeChat Game Club button visible top-left safe area on Home only (`docs/ios-store-overlays/01-home-compare.png`). |
| Screen 2 — 96-Level Adventure Jigsaw Map | `screenshot_exact` | `docs/ios-reference/04-adventure-96-map.jpg` — Slate-blue top bar (`<` + `冒险模式`), trophy silhouette + caption, exact 13-row 96-cell irregular silhouette (`1..96`: row lengths `11,9,8,6,6,7,8,9,8,8,7,6,3`), icy-cyan completed tiles, golden-white highlighted frontier tile + floating 3D yellow diamond, deep-navy locked tiles, bottom emerald 3D `第 N 关` button (`docs/ios-store-overlays/02-map-96-compare.png`). |
| Screen 3 — Adventure Minimal HUD + Wooden Gem Crates + Mixed-Material Tray | `screenshot_exact` | `docs/ios-reference/05-adventure-level3-eggplant.jpg` — Capsule-safe `<` & `⚙️` top bar, centered large faceted gem counters, recessed dark-navy 8×8 board, beveled Wooden Sand-Gold Gem Crates, mixed-material tray pieces (colored blocks + wooden gem crates in the same piece), flying gem arc VFX, zero bottom restart button (`docs/ios-store-overlays/03-level3-eggplant-compare.png`). |
| Screen 4 — Classic Endless Mode | `screenshot_exact` (default theme) + `ios_v1_9_style_authored` (2 extra themes) | `docs/ios-reference/06-classic-mode.jpg` — Top-left golden crown + persisted `classicBestScore`, top-right theme switcher (3 palettes: `经典深蓝` / `翡翠夜空` / `暖琥珀夜`) + `⚙️` gear, huge centered white score, clean empty 8×8 start, Combo streaks, genuine deadlock → Rewarded Ad Rescue (clear center 4×4 + 3 placeable pieces), zero bottom restart button (`docs/ios-store-overlays/04-classic-mode-compare.png`). |

### 1.2 Adventure Levels (`L1–L96`)

| Level(s) | Motif / Title | Goal | Classification | Notes |
| --- | --- | --- | --- | --- |
| **L3** | **紫韵大茄 (Giant Eggplant)** | `蓝钻 25 + 橙晶 25` (50) | **`screenshot_exact`** | 100% cell-for-cell verified against `docs/ios-reference/05-adventure-level3-eggplant.jpg`: 4 Green stem `(0,5),(1,4),(1,5),(1,6)` + 14 Purple skin + 10 Wooden Gem Crates (4 Blue Diamonds + 6 Orange Pentagons) = 28 filled cells, plus exact Wave 1 3-piece mixed-material opening tray. *(Note: the handoff prose noted "15 purple = 29" while listing the exact 14 purple coordinates visible in Screenshot 5; implementation follows the exact 14 purple cells in Screenshot 5 = 28 filled cells.)* |
| L1 | 红润苹果 (Red Apple) | `蓝钻 12` | `ios_v1_9_style_authored` | Full-canvas pixel-art board + 6 Wooden Diamond Crates, welcoming curve (`solvableAssist: true`). |
| L2 | 金耀皇冠 (Golden Crown) | `蓝钻 8 + 红宝 8` | `ios_v1_9_style_authored` | Full-canvas pixel-art board + 8 Wooden Gem Crates, smooth early clear (`solvableAssist: true`). |
| L4–L20 | 草莓 / 西瓜 / 双樱 / 爱心 / 蝴蝶 / 菠萝 / 奖杯 / 蘑菇 / 小鱼 / 火箭 / 小鸭 / 五星 / 城堡 / 秘匣 / 彩虹 / 枭羽 / 圣杯 | Mixed multi-gem & score goals | `ios_v1_9_style_authored` | Every level is a full-canvas 8×8 pixel-art board (20–32 filled cells) with Wooden Gem Crates and mixed-material dealing; zero sparse 4-block placeholders. |
| L21–L96 | Remixed Pixel-Art Continuations | Escalating gem & score goals | `ios_v1_9_style_authored` | Deterministic palette/gem remixes of the 20 pixel-art templates so all 96 map levels are playable end-to-end. |

---

## 2. Protected Files — Zero-Byte Diff SHA-256 Verification

All 7 protected files were verified with `sha256sum -c` after final build and testing (**0-byte diff**):

| Protected File | Verified SHA-256 | Status |
| --- | --- | --- |
| `src/audio.js` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | OK (0-byte diff) |
| `wechat-minigame/src/audio.js` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | OK (0-byte diff) |
| `wechat-minigame/src/layout.js` | `3241789399c6cd948ceee2f95ac261557cd80f97833f722e66a637cae388924d` | OK (0-byte diff) |
| `wechat-minigame/src/ad-config.js` | `de8c3173d34777d699c541ed08db63bcbf4f1d98beb9801dca8aacf90b43e44a` | OK (0-byte diff) |
| `wechat-minigame/src/ads.js` | `9b2fed52ec0d6780b105e04dad9a14f17385c16f2c60c62c2b9786c6ba7f501d` | OK (0-byte diff) |
| `wechat-minigame/src/game-club.js` | `19112a50c2720db4abdcd0fde66dc99b71d30aa87b90cd4cfa6d4998aa0963fc` | OK (0-byte diff) |
| `wechat-minigame/project.config.json` | `cd48ffd725ddfd566db348fce8aa3458f2e92c8aff4efe543e7841fa914da095` | OK (0-byte diff) |

---

## 3. Build, Unit Test & 3-Viewport E2E Verification

### 3.1 Build & Unit Tests
- `node scripts/build-wechat.mjs`: **PASS** (`wechat-minigame/game.js` built cleanly, `95.73 kB`, 0 WAV assets).
- `node --test test/*.test.js`: **22/22 PASS** (`ads.test.js`, `audio-parity.test.js`, `engine.test.js`, `game-club.test.js`, `layout.test.js`, `locale-zh.test.js`).

### 3.2 Three-Viewport Runtime Playwright E2E (`node scripts/test-wechat-runtime.mjs`)

| Viewport | Audio Auto-Unlock & Mute | Capsule Overlap (All 5 Screens) | Game Club Visibility (Home Only) | L3 Mixed-Tray Drag & Classic Theme | Genuine Deadlock + Sim Ad Cancel / Rescue | Console / Page Errors |
| --- | --- | --- | --- | --- | --- | --- |
| `390×844` (iPhone 14) | PASS (SHA-256 verified) | **0 overlap** | PASS (Home: true; Map/Play/Modal: false) | PASS | **PASS** (Cancel = board 100% unchanged; Complete = center 4×4 cleared) | **0 / 0** |
| `375×667` (iPhone SE) | Covered | **0 overlap** | PASS | PASS | Covered on `390×844` | **0 / 0** |
| `360×800` (Android) | Covered | **0 overlap** | PASS | PASS | Covered on `390×844` | **0 / 0** |

### 3.3 Side-by-Side Reference vs Live Comparison Overlays (`docs/ios-store-overlays/`)
- `docs/ios-store-overlays/00-loading-compare.png`
- `docs/ios-store-overlays/01-home-compare.png`
- `docs/ios-store-overlays/02-map-96-compare.png`
- `docs/ios-store-overlays/03-level3-eggplant-compare.png`
- `docs/ios-store-overlays/04-classic-mode-compare.png`

---

## 4. Modified Files List
- `src/engine.js`
- `src/locale-zh.js`
- `wechat-minigame/src/game.js`
- `wechat-minigame/game.js` (compiled via `node scripts/build-wechat.mjs`)
- `test/engine.test.js`
- `scripts/test-wechat-runtime.mjs`
- `docs/V_IOS_STORE_HANDOFF_REPORT.md`
- `docs/ios-store-overlays/00-loading-compare.png` .. `04-classic-mode-compare.png`
- `MANIFEST.json` & `SHA256SUMS.txt`

---

## 5. Explicitly Unverified Boundaries
- **WeChat DevTools Simulator & Physical iPhone/Android WeChat Client**: Not executed in this sandbox environment; all E2E assertions ran in headless Chromium against `test/fixtures/wechat-canvas-harness.html` simulating WeChat APIs (`wx.createCanvas`, `wx.getMenuButtonBoundingClientRect`, `wx.createGameClubButton`, `wx.createWebAudioContext`).
- **Real WeChat Ad Fill**: All 3 ad unit IDs in `wechat-minigame/src/ad-config.js` remain intentionally blank; Rewarded Ad Rescue was verified via the explicitly labeled local simulated ad flow (`模拟激励广告（测试模式）`), not live Tencent ad fill.
- **No Git Merge / Tag / Publish**: Per handoff instructions, no git commit, merge, tag, or WeChat CLI upload was performed.
