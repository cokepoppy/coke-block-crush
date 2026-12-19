# Block Blast! Adventure — 2026 Official Season (`2026-season-v1`) Handoff Report

## 1. Pinned 2026 Official Season Decision

- **Pinned Target Product**: Hungry Studio — *Block Blast!* Adventure Master (`com.block.juggle` on Android / `id1617391485` on iOS; official page `https://www.hungrystudio.com/en/games`).
- **Pinned Target 2026 Season**: **iOS Mar 2026 — Bird-Silhouette Weekly Adventure Season** (`seasonId: 2026-03-bird-silhouette`), evidenced continuously across two recordings from the exact same weekly jigsaw season (verified by the identical Bird-Silhouette Adventure jigsaw shown on the level-select screens across both Part 1 at `L1/L3/L4/L5/L7/L9` and Part 2 at `L12/L13/L14/L18`):
  1. `NOVA_2026_P1` — *Block Blast! – Adventure Mode Series Level 1-2-3-4-5-6-7-8-9-10* (`https://www.youtube.com/watch?v=xVpOH2LS8yM`, publisher: Nova's Puzzle Den, published `2026-03-06`, iOS offline no-ad capture).
  2. `NOVA_2026_P2` — *Block Blast! – Adventure Mode Series Level 11-20* (`https://www.youtube.com/watch?v=_f5K-c-iaB8`, publisher: Nova's Puzzle Den, published `2026-03-06`, iOS screen recording confirmed by iOS "Screen Recording video saved to Photos" banner @ `04:54`).
- **Why This Single 2026 Season Was Pinned (Zero Cross-Season Mixing)**:
  - **20/20 continuous settled initial boards (`L1–L20`)** are directly legible before Move 1 with **0 occluded cells** (`observed_exact`: 20/20; `partial_occluded`: 0).
  - Explicitly inspected and **excluded** sources so zero cross-season or cross-era mixing occurs:
    - *RSQ World* (`https://www.youtube.com/watch?v=2NFOkNJCbyU`, `2026-08-30`, Horse-Silhouette v10+ season): PRISM Live livestream with 40s countdown, PRISM Live watermark, and floating audio-mixer overlay obscuring the top HUD; belongs to a different 2026 season.
    - *CherieGaming* (`https://www.youtube.com/watch?v=69vR9XN-LlY`, `2026-03-04`, single L19 clip): different 96-level jigsaw season (`emerald x36 + star x36`), watermarked `@cheriegaming`; excluded.
    - *FILGA Jan 2024 Palm-Tree Season* (`fXc_7xwqIt4`, `5GBg429vOqM`, `2024-01-16` / `2024-01-25`): retired completely from `src/engine.js` (`ADVENTURE_LEVELS` and `PINNED_TARGET_BUILD`).
- **Three-Tier Evidence Classification**:
  - `observed_exact` (**20 levels**): `L1–L20` (all 64 cells of every settled initial board verified cell-by-cell against live `390x844` renders with **0/64 mismatches**).
  - `partial_occluded` (**0 levels**): none in `L1–L20`.
  - `unverified_provisional` (**L21+**): levels beyond L20 are explicitly labeled `unverified_provisional` in code and never advertised as original replicas.

---

## 2. Per-Level 2026 Season Verification Summary (L1–L20)

| Level | Source & Settled Frame | Goal & Counters | Initial Board Summary | 2026 Special Mechanic | Live Render Diff | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **L1** | `NOVA_2026_P1 @ 00:09` | `score: 128` | 8 red blocks (smiley face: r2, r4, r6) | Observed opening tray (`3x2, 1x4, 1x5`) | `0/64` | `observed_exact` |
| **L2** | `NOVA_2026_P1 @ 00:40` | `diamond x6` | 4 blue diamonds (`r4, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L3** | `NOVA_2026_P1 @ 01:06` | `diamond x4, pentagon x4` | 4 gems (`r0, r5`) | Standard collect | `0/64` | `observed_exact` |
| **L4** | `NOVA_2026_P1 @ 01:38` | `diamond x5, pentagon x5, star x6` | 6 gems (`r0, r3, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L5** | `NOVA_2026_P1 @ 02:25` | `diamond x6, ruby x6, star x6` | 8 gems ring (`r1, r3, r4, r6`) | Marked Hard Level | `0/64` | `observed_exact` |
| **L6** | `NOVA_2026_P1 @ 04:01` | `ruby x72` | 8 rubies (`r1, r4, r7`) | **All-Ruby Gem Feast trays** (`gemFeastType: 'ruby'`) | `0/64` | `observed_exact` |
| **L7** | `NOVA_2026_P1 @ 04:40` | `diamond x8, pentagon x9, spike x9` | 8 gems crown (`r3, r4`) | Standard collect | `0/64` | `observed_exact` |
| **L8** | `NOVA_2026_P1 @ 05:33` | `diamond x11, pentagon x11, ruby x11` | 6 gems (`r2, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L9** | `NOVA_2026_P1 @ 06:51` | `score: 380` | 24 red blocks (`r0, r1, r3, r5, r6, r7`) | Marked Hard Level | `0/64` | `observed_exact` |
| **L10** | `NOVA_2026_P1 @ 08:30` | `score: 500` | 18 red blocks (`r0..r6`) | Standard score | `0/64` | `observed_exact` |
| **L11** | `NOVA_2026_P2 @ 00:06` | `score: 600` | 24 blue blocks (`r0..r2, r4..r7`) | Standard score | `0/64` | `observed_exact` |
| **L12** | `NOVA_2026_P2 @ 01:43` | `score: 700` | 22 blue blocks (`r0..r3, r5..r7`) | Standard score | `0/64` | `observed_exact` |
| **L13** | `NOVA_2026_P2 @ 02:40` | `star x7, spike x7` | 8 gems (`r3, r6, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L14** | `NOVA_2026_P2 @ 03:58` | `star x9, pentagon x9` | 8 gems (`r0, r2, r4`) | Standard collect | `0/64` | `observed_exact` |
| **L15** | `NOVA_2026_P2 @ 04:55` | `star x12, ruby x13` | 10 gems (`r1, r4, r6, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L16** | `NOVA_2026_P2 @ 06:37` | `ruby x84` | 10 rubies (`r0, r4, r6, r7`) | **All-Ruby Gem Feast trays** (`gemFeastType: 'ruby'`) | `0/64` | `observed_exact` |
| **L17** | `NOVA_2026_P2 @ 07:42` | `spike x16, pentagon x16` | 10 gems (`r2, r3, r5, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L18** | `NOVA_2026_P2 @ 09:32` | `ruby x18, pentagon x18` | 8 gems (`r0, r4, r7`) | Standard collect | `0/64` | `observed_exact` |
| **L19** | `NOVA_2026_P2 @ 12:05` | `diamond x17, star x17` | 8 gems (`r0, r1, r5`) | Standard collect | `0/64` | `observed_exact` |
| **L20** | `NOVA_2026_P2 @ 13:15` | `diamond x20, spike x20` | 8 gems (`r0, r5`) | Standard collect | `0/64` | `observed_exact` |
| **L21+** | Beyond footage | Escalating score / collect | Procedural continuation | Not an original replica | N/A | `unverified_provisional` |

---

## 3. Ad & Deadlock/Revive Observation (Honest Disclosure)

- **Pinned 2026 Footage Ad Status**: Both `NOVA_2026_P1` and `NOVA_2026_P2` are offline / ad-free iOS captures (only a brief loading spinner appears at `12:02` before the L19 Retry splice, and L17/L19 failed runs were edited to the `So Close! Retry` screen). No interstitial or rewarded-video ad triggers were visibly recorded in the Nova's Puzzle Den footage.
- **Preserved Conservative IAA & Rescue Architecture**: Because the pinned 2026 footage is ad-free, we kept the existing conservative, non-intrusive v5 ad configuration in `wechat-minigame/src/ad-config.js` and `wechat-minigame/src/ads.js` **100% untouched** (blank safe unit IDs `''` across Rewarded Video, Interstitial, and Banner; genuine `scanBoardDeadlock` + idempotent `applyRescue` clearing center 4×4 and dealing 3 placeable pieces only on completed reward).

---

## 4. 100% Scope Protection & SHA-256 Parity Proof

All 6 protected files and `wechat-minigame/project.config.json` (test AppID `wx91b93b31d0145e09`) were verified **0 bytes modified**:

| Protected File | Baseline SHA-256 | Post-Edit SHA-256 | Diff |
| --- | --- | --- | --- |
| `src/audio.js` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | **0 bytes (identical)** |
| `wechat-minigame/src/audio.js` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | **0 bytes (identical)** |
| `wechat-minigame/src/layout.js` | `3241789399c6cd948ceee2f95ac261557cd80f97833f722e66a637cae388924d` | `3241789399c6cd948ceee2f95ac261557cd80f97833f722e66a637cae388924d` | **0 bytes (identical)** |
| `wechat-minigame/src/ad-config.js` | `de8c3173d34777d699c541ed08db63bcbf4f1d98beb9801dca8aacf90b43e44a` | `de8c3173d34777d699c541ed08db63bcbf4f1d98beb9801dca8aacf90b43e44a` | **0 bytes (identical)** |
| `wechat-minigame/src/ads.js` | `9b2fed52ec0d6780b105e04dad9a14f17385c16f2c60c62c2b9786c6ba7f501d` | `9b2fed52ec0d6780b105e04dad9a14f17385c16f2c60c62c2b9786c6ba7f501d` | **0 bytes (identical)** |
| `wechat-minigame/src/game-club.js` | `19112a50c2720db4abdcd0fde66dc99b71d30aa87b90cd4cfa6d4998aa0963fc` | `19112a50c2720db4abdcd0fde66dc99b71d30aa87b90cd4cfa6d4998aa0963fc` | **0 bytes (identical)** |
| `wechat-minigame/project.config.json` | `cd48ffd725ddfd566db348fce8aa3458f2e92c8aff4efe543e7841fa914da095` (`appid: wx91b93b31d0145e09`) | `cd48ffd725ddfd566db348fce8aa3458f2e92c8aff4efe543e7841fa914da095` (`appid: wx91b93b31d0145e09`) | **0 bytes (identical)** |

Modified / added files in `2026-season-v1`:
- `src/engine.js` (replaced 2024 FILGA levels with pinned 2026 Bird-Silhouette L1–L20, added `gemFeastType` support for L6/L16, updated `PINNED_TARGET_BUILD`, L1 opening tray, and L21+ `unverified_provisional` boundary)
- `wechat-minigame/game.js` (rebuilt cleanly via `node scripts/build-wechat.mjs`, 75.38 kB, zero WAV)
- `test/engine.test.js` & `scripts/test-wechat-runtime.mjs` (updated assertions for 2026 L1–L20 matrices, L6/L16 Gem Feast trays, and L21+ provisional boundary)
- `docs/v2026-level-evidence.csv`, `docs/v2026-level-matrices.json`, `docs/V2026_HANDOFF_REPORT.md`, `docs/v2026-overlays/level-01-comparison.png` .. `level-20-comparison.png`
- `MANIFEST.json`, `SHA256SUMS.txt` (updated to cover all files in the return package)

---

## 5. Gemini Test Commands & Results

1. **WeChat Bundle Build**:
   - Command: `node scripts/build-wechat.mjs`
   - Result: **PASS** (`wechat-minigame/game.js` 75.38 kB / gzip 26.31 kB, GameCity `#01` WebAudio synthesis, zero WAV).
2. **Unit Test Suite**:
   - Command: `node --test test/*.test.js`
   - Result: **22 / 22 PASS** (0 failures, ~1.25s; includes all v5 protected tests: `ads`, `audio-parity`, `game-club`, `layout`, `locale-zh`, plus updated `engine` 2026 suite).
3. **Visible Interaction Playwright E2E Suite**:
   - Command: `PLAYWRIGHT_CORE_PATH=/tmp/pw18/node_modules/playwright-core/index.mjs node scripts/test-wechat-runtime.mjs`
   - Result: **PASS** (`consoleErrors: 0`, `pageErrors: 0`, `webAudioCtxCount: 1`):
     - Blocked-autoplay unlock on first ordinary drag (NO Settings visit) + explicit mute persistence across reload: **PASS**.
     - `390x844`, `375x667`, `360x800`: 2026 L1 red smiley won in 11 moves (`>= 128` score), 2026 L2 won (`6/6` blue diamonds), 2026 L3 (`4 diamonds + 4 pentagons`) entered; natural piece-size histogram `{1:1, 2:0, 3:5, 4:15, 5:4, 6:1, 9:1}`; capsule/Game Club/Banner 0 overlap; `bgmTicks: 100`, `sfxTotal: 137` (`click: 35, hover: 62, place: 31, clear: 7, reward: 2`).
     - Genuine spatial deadlock & simulated rewarded-ad revive suite: deadlock reached organically at move 41 (`fail: 1`), cancelled ad preserved board/tray/score/reviveCount 100% (`warn: 1`), completed ad cleared center 4×4 + dealt 3 placeable pieces (`blast: 1, revive: 1`), post-rescue placement succeeded.
4. **Cell-by-Cell Live Render Comparison Overlays**:
   - Generated `docs/v2026-overlays/level-01-comparison.png` .. `level-20-comparison.png` against live Playwright `390x844` renders for all 20 levels: **20/20 `observed_exact` levels passed with 0/64 cell mismatches**.

---

## 6. Explicit List of Unverified / Unobservable Boundaries

- **WeChat-native ad fill & live ad SDK rendering**: Ad unit IDs remain intentionally blank (`''`); rewarded-video rescue, interstitial, and banner flows were verified via deterministic local simulation/mocks, not live WeChat Mini Game ad network fill.
- **Physical device & WeChat DevTools CLI preview**: Not executed in this sandbox (left to the local host / WeChat DevTools after owner acceptance).
- **2026 live ad triggers in pinned footage**: Nova's Puzzle Den (`xVpOH2LS8yM`, `_f5K-c-iaB8`) is an offline/ad-free iOS recording; no ad prompts were observed in the video itself.
- **Levels 21+**: Beyond the continuous 20-level pinned 2026 footage; explicitly marked `unverified_provisional` in code and never claimed as original replicas.
- **Server-side randomization, A/B experiments, ad frequency caps, and hidden difficulty tuning**: Unobservable from client gameplay recordings and not claimed.
