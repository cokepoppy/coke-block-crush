# Block Blast! Adventure — Gemini v4 Original Levels Handoff Report

## 1. Pinned Official Build & Era Decision

- **Pinned Target Product**: Hungry Studio — *Block Blast!* Adventure Master (`com.block.juggle` on Android / `id1617391485` on iOS; official page `https://www.blockblast.com/`).
- **Pinned Target Era / Season**: **Android Jan 2024 — Palm-Tree Weekly Adventure Season**, evidenced continuously across two recordings from the exact same weekly jigsaw season (confirmed by the identical Palm-Tree Adventure jigsaw silhouette shown on the level-select screen at `fXc_7xwqIt4 @ 06:03` for Level 9 and at `5GBg429vOqM @ 06:15` for Level 16):
  1. `FILGA_2024_P1` — *BLOCK BLAST! Adventure Mode Part 1 Level 1 to 11* (`https://www.youtube.com/watch?v=fXc_7xwqIt4`, publisher: FILGA, published `2024-01-16`, Android 3-button nav + Google Play banners).
  2. `FILGA_2024_P2` — *BLOCK BLAST! Adventure Mode Part 2 Level 12 to 18* (`https://www.youtube.com/watch?v=5GBg429vOqM`, publisher: FILGA, published `2024-01-25`, Android).
- **Why This Build/Era Was Pinned (No Cross-Era Mixing)**:
  - Hungry Studio's Adventure Mode rotates weekly jigsaw seasons and updates level tables across major builds.
  - Newer 2026 recordings were independently inspected and **explicitly excluded** from the level table so zero cross-era mixing occurs:
    - *CherieGaming* (`https://www.youtube.com/watch?v=69vR9XN-LlY`, `2026-03-04`, L19 emerald×36 + star×36) — different 2026 season/build.
    - *Nova's Puzzle Den* (`https://www.youtube.com/watch?v=xVpOH2LS8yM` L1–L10 & `https://www.youtube.com/watch?v=_f5K-c-iaB8` L11–L20, `2026-03-06`, bird silhouette, L1 red smiley face) — offline no-ad capture from a different 2026 weekly season (no visible ad triggers or deadlock/revive modal).
    - *RSQ World* (`https://www.youtube.com/watch?v=2NFOkNJCbyU`, `2026-08-30`, horse silhouette, PRISM Live watermark) — different 2026 v10+ season.
  - Pinning the Jan 2024 FILGA Palm-Tree season provides **17 fully legible, cell-by-cell verified initial boards** (`L1–L8`, `L10–L18`), **directly observed between-level interstitial ad timing** (`L3` post-clear @ `01:44–01:45`), **directly observed genuine spatial deadlock + rewarded-video Revive modal** (`L18` @ `14:04–14:06`), and a direct 1-to-1 audit of every v3 L1–L18 claim.
- **Verified Range & Honest Boundaries**:
  - **17 levels verified cell-by-cell (`observed_exact`)**: `L1, L2, L3, L4, L5, L6, L7, L8, L10, L11, L12, L13, L14, L15, L16, L17, L18`.
  - **1 level partially occluded (`partial_occluded`, NOT claimed exact replica)**: `L9` (`fXc_7xwqIt4 @ 06:04–06:05`), where the `Target Collection` modal confirms the true goal is **6 rubies** (`06:04`, timer `00:02`) while occluding rows 2–5 (32 cells), followed by a 23-second jump cut (`06:05`, timer `00:25`).
  - **Levels 19+ (`unverified_provisional`)**: No public footage from the pinned Jan 2024 Palm-Tree season was recovered beyond L18; L19+ are explicitly marked `unverified_provisional` in code and never advertised as original replicas.

---

## 2. v3 L1–L18 Audit & Correction Table

Out of the 18 levels v3 labeled `observed / implemented`, **only 5 boards** (`L2, L5, L6, L13, L17`) actually matched the settled initial board cell-for-cell, and **13 levels** had concrete board, goal, mid-play contamination, jump-cut, or level-order errors:

| Level | Pinned Source & Settled Frame | v3 Claim & Error Found | v4 Correction & Status |
| --- | --- | --- | --- |
| **L1** | `FILGA_2024_P1 @ 00:02` | Had 7 green blocks — **missed `[2,7]=G`** | Restored all **8 exact green blocks** (`score: 128`). Status: `observed_exact`. |
| **L2** | `FILGA_2024_P1 @ 00:45` | Board matched 4 diamonds, but CSV only wrote vague "V字对称" with no matrix/tray | Exact 8×8 matrix + tray masks recorded (`diamond x6`). Status: `observed_exact`. |
| **L3** | `FILGA_2024_P1 @ 01:06` | **Hallucinated `[2,4,'diamond']`** from mid-play frame `01:08` (7 gems instead of 6) | Restored exact **6-gem board** (`diamond x4, pentagon x4`). Interstitial verified @ `01:44–01:45`. Status: `observed_exact`. |
| **L4** | `FILGA_2024_P1 @ 01:47` | **Hallucinated `[7,2,'pentagon']` and `[7,5,'pentagon']`** (10 gems instead of 8) | Restored exact **8-gem board** (`diamond x4, pentagon x4, star x4`). Status: `observed_exact`. |
| **L5** | `FILGA_2024_P1 @ 02:30` | Code matched 2 rubies, but CSV falsely wrote `+辅助色块` (0 ordinary blocks exist) | Corrected CSV & matrix (`ruby x4`, 2 gems, 0 blocks). Status: `observed_exact`. |
| **L6** | `FILGA_2024_P1 @ 03:26` | Board matched 8 gems, but CSV only wrote vague "拱形预置" | Exact 8×8 matrix + tray masks recorded (`diamond/ruby/star x6`). Status: `observed_exact`. |
| **L7** | `FILGA_2024_P1 @ 04:09` | **Read mid-play frame**: baked 4 purple blocks into row 5, shifted rows 6–7 up to 5–6, hallucinated `[5,2,'ruby']` | Restored exact **8-gem, 0-block board** at rows 4, 6, 7 (`diamond/ruby/star x7`). Status: `observed_exact`. |
| **L8** | `FILGA_2024_P1 @ 05:16` | **Read mid-play frame `05:17`**: baked 3 orange blocks + `[1,6,'ruby']` from player's first move | Restored exact **8-gem, 0-block board** (`diamond x7, ruby x7, spike x8`). Status: `observed_exact`. |
| **L9** | `FILGA_2024_P1 @ 06:04–06:05` | **Missed 23-second jump cut** (`00:02 -> 00:25`): misread remaining `3` as goal (true goal is `6`) and copied mid-game board @ `06:05` | Fixed goal to **`ruby x6`**, seeded only 3 verified visible blocks (`[0,3]=B,[0,4]=B,[7,4]=G`), marked **32 cells (`r2..r5`) `unknown`**. Status: `partial_occluded` (NOT exact replica). |
| **L10** | `FILGA_2024_P1 @ 06:24` | **Hallucinated `[1,4,'diamond']`** from mid-play frame `06:26` (7 gems instead of 6) | Restored exact **6-gem board** (`diamond/pentagon/spike x10`). Status: `observed_exact`. |
| **L11** | `FILGA_2024_P1 @ 07:46` | **Read mid-play frame `07:48`**: baked 7 orange/purple blocks from player's first 2 moves | Restored exact **6-gem, 0-block board** at rows 5–7 (`diamond/pentagon/spike x12`). Status: `observed_exact`. |
| **L12** | `FILGA_2024_P2 @ 00:06` | **Row-shift error**: placed 2×2 blue diamonds at rows 3–4 instead of rows 4–5 | Restored exact **8-gem board** with 2×2 diamonds at rows 4–5 (`diamond/pentagon/ruby x12`). Status: `observed_exact`. |
| **L13** | `FILGA_2024_P2 @ 02:21` | Board matched 18 blocks, but CSV only wrote vague "蓝青色弧船形" | Exact 8×8 matrix + tray masks recorded (`score: 340`). Status: `observed_exact`. |
| **L14** | `FILGA_2024_P2 @ 04:14` | **Omitted 6 bottom orange blocks** (`[6,3],[6,4],[7,2..5]`); had 14 blocks instead of 20 | Restored all **20 exact blocks** (`score: 400`). Status: `observed_exact`. |
| **L15** | `FILGA_2024_P2 @ 08:18` | **Swapped with L16** (trusted YouTube chapters despite `08:16` showing `Score 400 -> Next Level`) AND baked 4 orange blocks + 3 extra emeralds from mid-play | Restored true **L15** (`emerald x8`, **1 emerald at `[3,4]`**, 0 blocks). Status: `observed_exact`. |
| **L16** | `FILGA_2024_P2 @ 06:17` | **Swapped with L15** (despite menu @ `06:15` explicitly saying **`Level 16`**) AND invented a 26-block multicolored "ship" from mid-play | Restored true **L16** (`score: 470`, exact **22 blue/red blocks**). Status: `observed_exact`. |
| **L17** | `FILGA_2024_P2 @ 08:57` | Board matched 18 blocks, but CSV lacked exact matrix/tray | Exact 8×8 matrix + tray masks recorded (`score: 530`). Status: `observed_exact`. |
| **L18** | `FILGA_2024_P2 @ 12:08` | **Read mid-play frame `12:09`** (baked 4 cyan S cells + hallucinated `[7,1]=B`: 29 vs 24 blocks) AND missed `14:04–14:06` Revive modal | Restored exact **24 blue/cyan blocks** (`score: 580`) and logged `14:04–14:06` Revive modal. Status: `observed_exact`. |

---

## 3. Evidenced Ad Timing & Deadlock / Revive Behavior

1. **Between-Level Interstitial (`FILGA_2024_P1 @ 01:43–01:45`)**:
   - L1 clear (`00:42–00:43`) and L2 clear (`01:04`): **no interstitial**.
   - L3 clear (`01:43 Well Done!`): **full-screen skippable interstitial with 5-second countdown** (`01:44–01:45`), followed immediately by L4 (`01:46`).
   - Implementation: `wechat-minigame/src/ad-config.js` (`INTERSTITIAL_START_LEVEL = 3`, `INTERSTITIAL_LEVEL_CADENCE = 3`, `INTERSTITIAL_MIN_COOLDOWN_MS = 90000`, `INTERSTITIAL_AD_UNIT_ID = ''` blank/silent-skip safe). Never interrupts mid-drag or mid-move.
2. **Genuine Spatial Deadlock & Optional Rewarded-Video Revive (`FILGA_2024_P2 @ 14:04–14:06`)**:
   - In L18 at `412/580`, clearing row 6 with a cyan 1×2 leaves a green 3×3 block with zero legal board placements.
   - Immediately at `14:04–14:06`, a 5-second circular countdown (`5..2`) and green **`Revive`** button with a rewarded-video icon appear.
   - Implementation: `src/engine.js:scanBoardDeadlock` + `applyRescue` + `wechat-minigame/src/ads.js:createRewardedAdPlayer` (`REWARDED_VIDEO_AD_UNIT_ID = ''` blank/safe). Cancel/error leaves board state 100% unchanged; completed reward clears center 4×4 and deals 3 placeable pieces.

---

## 4. Scope Protection & Byte-for-Byte Audio Parity Proof

The approved GameCity `#01` audio implementation, UI theme/layout, standalone shell, and drag interaction were **not modified**:

| File | Baseline v3 SHA-256 | Post-v4 SHA-256 | Diff |
| --- | --- | --- | --- |
| `wechat-minigame/src/audio.js` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | **0 bytes (identical)** |
| `src/audio.js` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | **0 bytes (identical)** |
| `wechat-minigame/src/ad-config.js` | `6a6a8f6b7b42c2bf63b17015199d1bcbbae5807f51754b216cd46b15987fc5af` | `6a6a8f6b7b42c2bf63b17015199d1bcbbae5807f51754b216cd46b15987fc5af` | **0 bytes (identical)** |
| `wechat-minigame/src/ads.js` | `a7d956c63e04d243c283c8eb7cec85684ee1bf718671cabc3bf64289bc24c7f8` | `a7d956c63e04d243c283c8eb7cec85684ee1bf718671cabc3bf64289bc24c7f8` | **0 bytes (identical)** |

Changed source/test/evidence files in v4:
- `src/engine.js` (exact v4 L1–L18 matrices, `PINNED_TARGET_BUILD`, `boardMatrixToStrings`, L9 `partial_occluded`, L19+ `unverified_provisional`)
- `wechat-minigame/game.js` (rebuilt bundle from `node scripts/build-wechat.mjs`)
- `test/engine.test.js` & `scripts/test-wechat-runtime.mjs` (updated assertions for exact v4 matrices & `observed_exact`)
- `docs/v4-level-evidence.csv`, `docs/v4-level-matrices.json`, `docs/V4_HANDOFF_REPORT.md`, `docs/v4-overlays/level-01-comparison.png` .. `level-18-comparison.png`

---

## 5. Gemini Test Commands & Results (Reported as Gemini Tests)

1. **WeChat Bundle Build**:
   - Command: `node scripts/build-wechat.mjs`
   - Result: **PASS** (`wechat-minigame/game.js` 63.37 kB, zero WAV assets).
2. **Unit Test Suite**:
   - Command: `node --test test/engine.test.js test/ads.test.js test/locale-zh.test.js test/audio-parity.test.js`
   - Result: **15 / 15 PASS** (0 failures, ~874ms).
3. **Visible Interaction E2E Suite**:
   - Command: `PLAYWRIGHT_CORE_PATH=/tmp/pw18/node_modules/playwright-core/index.mjs node scripts/test-wechat-runtime.mjs`
   - Result: **PASS** (`consoleErrors: 0`, `pageErrors: 0`, `webAudioCtxCount: 1`):
     - Blocked-autoplay unlock on first real drag (no Settings visit) + mute persistence across reload: **PASS**.
     - `390x844` and `360x800`: L1 won in 13 moves (`>= 128` score), L2 won (`6/6` blue diamonds), L3 entered; natural piece-size histogram `{1:1, 2:0, 3:4, 4:16, 5:4, 6:0, 9:2}`; `bgmTicks: 89`, `sfxTotal: 142` (`click: 36, hover: 65, place: 32, clear: 7, reward: 2`).
     - Genuine spatial deadlock & simulated rewarded-ad revive suite: deadlock at move 30 (`fail: 1`), cancelled ad preserved board 100% (`warn: 1`), completed ad cleared center 4×4 + dealt 3 placeable pieces (`blast: 1, revive: 1`), post-rescue placement succeeded.
4. **Cell-by-Cell Live Render Comparison Overlays**:
   - Generated `docs/v4-overlays/level-01-comparison.png` .. `level-18-comparison.png` against live Playwright `390x844` renders for all 18 levels: **17/17 `observed_exact` levels passed with 0/64 cell mismatches**; L9 passed with 32/32 visible cells matched and 32/64 occluded cells explicitly hatched `UNKNOWN`.
5. **Audible Visible E2E Video**:
   - Muxed `test-results/wechat-e2e/e2e-v4-gameplay-390x844-with-audio.mp4` (H.264 `390x844` + AAC 44.1 kHz synthesized from recorded E2E audio log).

---

## 6. Explicit List of Unverified / Unobservable Behaviors

- **WeChat-native ad fill & live ad SDK rendering**: Ad unit IDs remain intentionally blank (`''`); rewarded/interstitial flows were verified via deterministic test harness/mocks, not live WeChat Mini Game ad network fill.
- **Physical device & WeChat DevTools CLI preview**: Not run in this sandbox (Codex handles CLI preview/QR after owner authorization).
- **Raw YouTube stream download**: Direct `yt-dlp` video stream downloads returned HTTP 403 in the sandbox; source frames were inspected directly via `google:load_video` at exact `MM:SS` timestamps and recorded cell-by-cell in `docs/v4-level-evidence.csv`, `docs/v4-level-matrices.json`, and `docs/v4-overlays/`.
- **Level 9 occluded cells (`r2..r5`)**: Occluded behind the `Target Collection` modal at `06:04` followed by a 23-second jump cut; marked `unknown` / `partial_occluded`.
- **Levels 19+**: Unobserved in the pinned Jan 2024 Palm-Tree season; marked `unverified_provisional`.
- **Server-side randomization, A/B experiments, ad frequency caps, and hidden difficulty tuning**: Unobservable from client gameplay footage and not claimed.
