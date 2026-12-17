# Gemini one-round handoff: standalone Block Blast / IAA pacing

## Task

Turn the existing `coke-block-crush` WeChat Mini Game into a focused standalone game using the accepted GameCity `#01 炫动方块` (Block Blast) gameplay as the source of truth for the board, pieces, drag feel, clears, combos, VFX, and audio. The target project is `target-standalone/`; the GameCity files under `reference-gamecity/` are read-only references. This is one implementation pass in Gemini Web Neon + Task. Gemini owns all gameplay/source edits and end-to-end testing. Return the complete changed source as a ZIP with SHA-256 and a concise evidence report.

## Product boundary

Keep the existing standalone app identity, package, release structure, and WeChat ad adapter. Remove the multi-game hall, cabinet/coin/ticket/wallet gate, other game modes, and any path that sends the player back to an arcade cabinet. Start directly in the block game. Do not edit or overwrite local-only/private configuration. The sample `project.config.json` uses a test AppID; the official submission manifest is provided only as identity context. Do not invent or expose AppIDs, ad-unit IDs, secrets, or revenue claims. The current rewarded-video ad-unit value is blank: preserve the adapter/config point and clearly label any mocked ad tests as simulated.

## Gameplay and monetization

Use the visual and interaction quality of GameCity `#01`: saturated bevelled blocks, readable 8×8 board, varied valid shapes, immediate one-finger drag with lift, accurate snap/ghost preview, satisfying line clears, combo feedback, particles, and audio. Adapt the game as a standalone product rather than copying GameCity’s hall, coin economy, or cabinet UI.

Design a fair difficulty ladder: Level 1 is a rewarding onboarding run with no engineered ad deadlock. Level 2 introduces the first possible monetization chokepoint only after the player has enjoyed real clears and combos; protect at least the first 9–12 valid placements or about 30 seconds of active play. Never reproduce the current complaint of an unplaceable tray after roughly 5–6 moves. Tune later pressure from real board state and progress, not a fixed hidden turn, timer, or arbitrary RNG. Before declaring failure, scan every remaining piece against the live board. Show the actual unplaceable pieces and a truthful reason; no fake deadlocks, hidden board substitutions, or deceptive progress.

Offer rewarded video only as a voluntary rescue at a real failure point. Completion must perform a visible, useful mutation to the actual board/tray (for example, clear a defined center area and deal guaranteed-placeable rescue pieces); cancel, failure, or early close must leave the run unchanged. Do not show an ad on launch or during active play. If the existing adapter supports interstitials, use them only at natural level transitions with a conservative cap and cooldown; otherwise leave them out. Keep a clean non-ad exit and persist the player’s legitimate level/best-score progress.

## End-to-end evidence

Test the actual WeChat game flow with visible taps/drags in the best available runtime at 390×844 and one narrow/tall phone viewport: launch directly into play; first moves and combo; all of Level 1 without an engineered ad stop; Level 2 first chokepoint timing; truthful live-board failure; rewarded-ad completion and cancellation; successful rescue mutation; restart/continue; sound toggle/background-resume; console errors and WeChat build. Include screenshots or a short recording, exact test environment/commands/results, and limitations. Do not report a simulated ad as a real WeChat ad, or a browser run as a WeChat-device pass. If a runtime step is unavailable, say exactly what could not be tested.

## Return

One complete source ZIP, its SHA-256, changed-file list, concise E2E report with evidence, and known limitations. Do not make a second blind revision; finish the best complete first pass and package it.

## Files in the context archive

- `target-standalone/`: isolated `coke-block-crush` source snapshot from commit `17c15a0` plus this task brief.
- `reference-gamecity/`: accepted `#01` game module and its drawing/audio/VFX helpers, read-only.
- `contracts/`: current `WX_EXPERIENCE_CONTRACT.md` and `WX_MODAL_FLOW_IAA_CONTRACT.md`; apply their gameplay, clarity, audio, and voluntary-rescue principles. Ignore all collection-only hall/coin/cabinet rules.
- `reference-gamecity/wx-r1-parity-compare.png`: use only its `#01 炫动方块` gameplay panel as a visual reference; ignore the surrounding collection/cabinet UI.
