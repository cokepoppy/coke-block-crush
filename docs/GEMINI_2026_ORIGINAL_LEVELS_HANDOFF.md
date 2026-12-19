# Gemini 2026 Season Handoff — Block Blast! Adventure 2026 Exact Level Replication

## 1. Assignment & Branch Isolation

- **Project**: Standalone WeChat Mini Game edition of Hungry Studio's **Block Blast! Adventure** — specifically targeting a **2026 official Adventure season** (`2026-season-v1`).
- **Branch**: `wx/standalone/block-blast-2026-season-v1` (cut cleanly from `wx/standalone/block-blast-commercial-v5` commit `94b0b88a`).
- **Inherited v5 Commercial Foundation (MUST STAY INTACT)**:
  - Dynamic WeChat capsule HUD avoidance (`wechat-minigame/src/layout.js`)
  - Approved GameCity `#01` WebAudio music & SFX (`src/audio.js`, `wechat-minigame/src/audio.js`)
  - Three IAA ad slots configured with blank safe IDs (`wechat-minigame/src/ad-config.js`, `wechat-minigame/src/ads.js`: Rewarded Video, Interstitial, Banner)
  - Built-in WeChat Game Club button controller (`wechat-minigame/src/game-club.js`)
  - **Test AppID strictly pinned**: `wechat-minigame/project.config.json` uses test AppID **`wx91b93b31d0145e09`** (NEVER switch to formal AppID `wxc7fd8fd8b4292315`).
- **Role Split**: **Gemini is the SOLE editor of game source code** (`src/engine.js`, level definitions, `wechat-minigame/game.js` via build script, tests, and 2026 evidence artifacts). The local host only packages this handoff, imports Gemini's returned ZIP byte-for-byte after SHA-256 verification, runs build/tests/3-minute audible E2E recording, and generates a test-AppID WeChat CLI preview QR.

## 2. Short Original Prompt (Core Objective)

This is a Hungry Studio game. The target is **Block Blast! Adventure (2026 Official Season)**. Research its official game page and 2026 gameplay videos, inspect the original 2026 gameplay frame by frame, study its real 2026 board/level progression, gem/score objectives, piece variety, difficulty pacing and visible ad/revive moments, and make this standalone WeChat game replicate one pinned continuous 2026 Adventure season cell-by-cell as closely as public evidence permits. Do not call a level an original replica unless its actual board and gameplay are supported by frame-level evidence. Complete and report unit tests and visible interaction E2E tests.

## 3. Target 2026 Official Season Leads (MUST Independently Inspect & Pin ONE)

In v4, we intentionally excluded 2026 recordings so they would not mix with the Jan 2024 FILGA Palm-Tree season. **In this `2026-season-v1` branch, we explicitly retire the 2024 FILGA levels and target a single continuous 2026 official Block Blast! Adventure season.**

Start by independently inspecting and verifying these 2026 YouTube gameplay recordings (and search for any corroborating clips from the **same** 2026 season if needed):

1. **Nova's Puzzle Den** (published `2026-03-06`, bird silhouette jigsaw season, L1 features red smiley face):
   - Part 1 (L1–L10): `https://www.youtube.com/watch?v=xVpOH2LS8yM`
   - Part 2 (L11–L20): `https://www.youtube.com/watch?v=_f5K-c-iaB8`
2. **RSQ World** (published `2026-08-30`, horse silhouette, v10+ season):
   - `https://www.youtube.com/watch?v=2NFOkNJCbyU`
3. **CherieGaming** (published `2026-03-04`, L19):
   - `https://www.youtube.com/watch?v=69vR9XN-LlY`

### Strict Single-Season Pinning Rules
- **Pin ONE continuous 2026 official season** — strongly prefer **Nova's Puzzle Den (2026-03-06, Bird Silhouette Season, continuous L1–L20)**, OR if **RSQ World (2026-08-30, Horse Silhouette v10+ Season)** provides a continuous verifiable sequence starting from L1 with clear settled initial boards, pin that single season instead.
- **ZERO cross-season mixing**: Do NOT combine levels from Nova's Puzzle Den, RSQ World, CherieGaming, or any other season into one level sequence unless you prove they belong to the exact same weekly jigsaw season/board sequence.
- **ZERO leftover 2024 FILGA levels**: Remove all Jan 2024 FILGA Palm-Tree boards from the active Adventure level table in `src/engine.js` and update `PINNED_TARGET_BUILD` to reflect the pinned 2026 season, source URLs, publishers, dates, and verified level indices.

## 4. Mandatory Cell-by-Cell Evidence Standard (Same Rigor as v4)

For EVERY level in the pinned 2026 season:

1. **Settled Initial Frame Before Move 1**:
   - Inspect the exact settled initial 8×8 board **before** the player places their first block (never accidentally copy a mid-play frame after Move 1!).
   - Record exact `MM:SS` timestamp, source ID, URL, publisher, publication date, visible app/OS/device clues, and verify the in-game level number (do not blindly trust YouTube chapter labels if the screen shows a different level).
2. **Exact 8×8 Row-Major Matrix & Token Legend**:
   - Document every cell `(r, c)` for `r = 0..7, c = 0..7` with explicit tokens for empty `.`, block color (`R/O/Y/G/C/B/P`), gem type (`D=diamond, N=pentagon/orange, S=star, U=ruby, K=spike/purple, E=emerald`, or document any new 2026 gem/obstacle token clearly), and `?` for truly occluded/unreadable cells.
   - **Never guess or fill occluded cells by symmetry**. If a modal, hand, or jump cut hides cells, mark those exact cells `unknown` and classify the level as `partial_occluded` (NOT `observed_exact`).
3. **Strict Three-Tier Evidence Classification**:
   - `observed_exact`: All 64 cells of the settled initial board, goal/counters, and level number are directly legible and cell-for-cell verified.
   - `partial_occluded`: Goal and visible cells are verified, while specific occluded cells are explicitly marked `unknown` and NOT claimed as exact.
   - `unverified_provisional`: Levels beyond the verified 2026 footage range; clearly labeled `unverified_provisional` in code and report, never advertised as original replicas.
4. **Required 2026 Evidence Deliverables**:
   - `docs/v2026-level-evidence.csv` (follow `docs/v2026-level-evidence.template.csv` schema)
   - `docs/v2026-level-matrices.json` (structured per-level matrices, goals, initial observed tray masks, transitions, evidence status, and pinned build metadata)
   - `docs/V2026_HANDOFF_REPORT.md` (pinned 2026 season decision, excluded sources list, per-level summary table, protected-file SHA-256 parity table, unit test + visible E2E results, and explicit list of unverified items)
   - `docs/v2026-overlays/level-XX-comparison.png` (annotated row/column coordinate comparison overlay against live Playwright `390x844` renders for every verified level, proving 0/64 cell mismatches on all `observed_exact` levels)

## 5. Gameplay, Pacing, Deadlock & Ad Rules

- Make every observed initial 2026 board genuinely playable (not decorative). If the 2026 season introduces any visible visual/objective nuances (e.g., specific gem types, score targets, or multi-gem targets), support them cleanly in `src/engine.js` (and `wechat-minigame/src/game.js` only if rendering a new verified 2026 gem/tile type requires it — otherwise keep UI/layout untouched).
- Preserve the owner's gameplay contract:
  - Welcoming early levels -> gradually tightening curve on later levels.
  - Natural multi-size piece variety in trays (NEVER flood trays with 1x1 or 1x2 blocks to artificially ease difficulty).
  - Genuine live-board spatial deadlock detection (`scanBoardDeadlock`) and idempotent rewarded-ad rescue (`applyRescue`: cancel leaves board 100% unchanged; completed reward clears center 4×4 and deals 3 placeable pieces).
  - If the pinned 2026 footage is ad-free/offline (e.g., Nova's Puzzle Den), state that honestly in `docs/V2026_HANDOFF_REPORT.md` and keep the existing conservative, non-intrusive ad configuration in `wechat-minigame/src/ad-config.js` untouched.

## 6. 100% Scope Protection (ZERO-BYTE DIFF REQUIRED)

You MUST NOT modify a single byte of the following protected files (exact baseline SHA-256 hashes from `wx/standalone/block-blast-2026-season-v1`):

| Protected File | Required Exact SHA-256 (0-byte diff) | Reason |
| --- | --- | --- |
| `src/audio.js` | `77bcb87841c8fc258de5a1d6fb79f6f83b1f0be8c75aedca8d6640a7e24a9431` | Approved GameCity `#01` audio bridge |
| `wechat-minigame/src/audio.js` | `18b989e46b6bbd27451637aa2332a8d6a721054be94fd769f65980bb258b79aa` | Approved GameCity `#01` WebAudio BGM & SFX |
| `wechat-minigame/src/layout.js` | `3241789399c6cd948ceee2f95ac261557cd80f97833f722e66a637cae388924d` | v5 WeChat capsule dynamic safe-area fix |
| `wechat-minigame/src/ad-config.js` | `de8c3173d34777d699c541ed08db63bcbf4f1d98beb9801dca8aacf90b43e44a` | v5 3-slot IAA config (blank safe IDs) |
| `wechat-minigame/src/ads.js` | `9b2fed52ec0d6780b105e04dad9a14f17385c16f2c60c62c2b9786c6ba7f501d` | v5 Rewarded + Interstitial + Banner adapter |
| `wechat-minigame/src/game-club.js` | `19112a50c2720db4abdcd0fde66dc99b71d30aa87b90cd4cfa6d4998aa0963fc` | v5 WeChat built-in Game Club controller |
| `wechat-minigame/project.config.json` | Test AppID `wx91b93b31d0145e09` | NEVER switch to formal AppID `wxc7fd8fd8b4292315` |

Also preserve all existing v5 unit tests (`test/ads.test.js`, `test/audio-parity.test.js`, `test/game-club.test.js`, `test/layout.test.js`, `test/locale-zh.test.js`) passing 100%, and update `test/engine.test.js` and `scripts/test-wechat-runtime.mjs` to validate the new pinned 2026 season boards and gameplay flow.

## 7. Required Tests & Return Package

Before packaging your return ZIP, run and verify:
1. `node scripts/build-wechat.mjs` (rebuilds `wechat-minigame/game.js` cleanly, zero WAV assets).
2. `node --test test/*.test.js` (ALL 21+ unit tests PASS).
3. Visible Playwright WeChat Canvas runtime E2E (`scripts/test-wechat-runtime.mjs`) across `390x844` (and `360x800` if supported): verify 2026 L1 & L2 gameplay/clears/win, natural piece variety, genuine deadlock + cancelled ad (board unchanged) + completed ad rescue (center 4×4 cleared), capsule safe-area 0 overlap, and 0 console/page errors.
4. Generate `docs/v2026-overlays/level-XX-comparison.png` for every verified 2026 level and verify 0/64 mismatches on every `observed_exact` level.
5. Verify SHA-256 of all 6 protected files above matches the baseline verbatim (0-byte diff) and `wechat-minigame/project.config.json` still has `"appid": "wx91b93b31d0145e09"`.

Return **ONE complete, clean source ZIP** (suggested filename: `block-blast-2026-season-v1-source.zip`, excluding `node_modules` and `.git`) as a clickable download attachment in your reply, including:
- All project source, build output (`wechat-minigame/game.js`), and updated tests
- `docs/v2026-level-evidence.csv`, `docs/v2026-level-matrices.json`, `docs/V2026_HANDOFF_REPORT.md`, `docs/v2026-overlays/level-XX-comparison.png`
- Updated `MANIFEST.json` and `SHA256SUMS.txt` covering all files in the ZIP, plus the ZIP's own SHA-256 printed in your reply
- Do NOT merge, tag, upload to WeChat, or publish.
