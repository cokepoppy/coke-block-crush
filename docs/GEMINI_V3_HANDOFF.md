# Gemini v3 handoff: Block Blast standalone

## Assignment

Use the uploaded v2 project snapshot as the only editable target. The target branch is `wx/standalone/block-blast-original-adventure-v3`, based on v2 commit `8fa7f9f9a6ad9e2c01387f2ff334e7dedeace782`. This is the single-game WeChat app that replaces the old “消消方块” app. Keep its app identity and WeChat adapter, and keep the already accepted standalone visuals and drag interaction.

The owner explicitly rejected two v2 results:

1. v2 used its own WAV/audio player and changed the collection game’s sound. Reuse the current GameCity `#01 炫动方块` audio source and event mapping as the sound authority; do not redesign, resynthesize, or substitute another sample pack.
2. v2 made the tray overwhelmingly one-cell/two-cell pieces. That felt boring. Restore the natural, varied shape sizes and the observed source-game pacing; never make “all small pieces” the easy-mode solution.

Gemini Web Neon + Task is the only game-source editor and visible gameplay E2E tester. Return a downloadable ZIP and evidence. Codex handles branch bookkeeping, byte-for-byte import validation, and WeChat CLI preview QR only. Do not push commits from the Gemini environment.

## Scope

Change only:

- Music and sound effects, to match the sound currently used by GameCity collection `#01`.
- The level/Adventure progression, piece dealing and pressure curve, failure/victory presentation, and visible advertising prompt timing, using traceable public observations of Hungry Studio’s official Block Blast! as the reference.

Preserve the existing accepted stand-alone shell, visual style, input/drag feel, and WeChat application/ad bridge unless a small change is strictly necessary for the requested sound or level flow. Do not reintroduce the arcade hall, coins, or other games.

## Sound source of truth

Read-only source files in the handoff package come from `/Users/shangguan/Documents/home2026/coke-gamecity`, branch `wx/exp/gpt-6.3-astra/12-tap-tile-01`, commit `bb55bd5d1181446648303cf7a666221d7eedbf10`:

- `wechat-minigame/js/wx-audio.js` — SHA-256 `12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f`
- `wechat-minigame/js/games/game-01-block-blast.js` — SHA-256 `41f4ce1c74898217cda0e21d52ca5319ff3d20ccc992ba99d8ad01cfc8385511`
- `wechat-minigame/js/wx-platform.js` — hash recorded in `SHA256SUMS.txt`
- `shared/arcade-audio.js` — hash recorded in `SHA256SUMS.txt`

The original collection uses synthesized WebAudio via `wx-audio.js`; GameCity `#01` calls the shared event API (`place`, `clear(lines, combo)`, `blast`, `reward`, `warn`, `click`, `hover`, and related events). The v2 `src/audio.js` WAV/synth player is not sound-equivalent. Port the exact reference oscillator notes, envelopes, event ordering, mix and tempo into the standalone runtime, adapting only the platform context/unlock plumbing. Do not keep a parallel v2 music loop or duplicate event calls. The first real touch/drag must unlock and start the enabled background music; the player must not need to find the settings button first. Keep settings mute behavior.

The official public collection modules are supplied as read-only references. Do not edit or copy changes back into Coke GameCity.

## Source research and evidence

Use `research/block-blast-evidence-seed.md` as the verified starting index, then do the requested live browsing and video review yourself. Identify the product as Hungry Studio’s Block Blast! (Android `com.block.juggle`, iOS App Store ID `1617391485`); exclude same-name games. For each video/reference, record publisher/channel, URL, source date, visible build/device clues, level number, exact timecodes, and whether a statement is directly observed, inferred, or unknown.

Inspect the gameplay by event-dense frames, not a vague “watched it” claim: initial board and goal, every new tray, actual drag/place, clear/score/progress, obstacle/collectible change, near-failure, ad offer, ad cancel/complete, rescue mutation, level clear animation/dialog, next level, restart. Map every distinct publicly observable Adventure level into an implementation/data table and report coverage (`observed / implemented / unobservable`). Search for additional relevant level videos if a linked recording stops before useful coverage. Clearly label older recordings as older builds; do not silently combine build variants.

Public reports about hidden eCPM-targeted death traits are disputed or cannot establish actual per-player online behavior. Do not reproduce forced death, hidden score changes, eCPM-based difficulty, or fake board states. Exact server-side ad frequencies/thresholds and unavailable level data are unknown. For unobserved content, label a small provisional extension as such instead of claiming a complete one-to-one clone.

## Gameplay and monetization requirements

- Replace v2’s invented six-score-level curve with the closest evidence-supported Adventure progression that the target mini-game shell can support. Document each implemented level’s initial board/mask, goal, piece-size distribution, obstacles/collectibles (if visible), win/fail conditions, and source evidence.
- Keep variety in the deal: singleton/tiny pieces must not dominate the three-piece tray. Compare observed tray samples/size histogram against the implementation and include the measurements in the report.
- The first level should be welcoming and rewarding; later challenge must come from the observed goal/layout/space pressure and ordinary placements, with sensible relief beats. Do not force an impossible deal or use an arbitrary move-count death switch. Show a failure only when the actual live board and remaining pieces establish that no legal placement exists.
- Match visible ad prompt types and timing only where public gameplay evidence shows them. Keep rewarded video optional and explicit. Cancel/fail/no fill leaves board/progress unchanged; successful completion gives the declared, visible, idempotent rescue. Interstitials may appear only at an observed or defensible natural between-level/result pause, never during a drag, animation, or active move. Keep ad IDs empty and never simulate real revenue in claims.
- Preserve and improve the level-complete celebration in the existing accepted shell; tie any cue/animation to a true level clear.

## Gemini E2E and return package

Run visible, ordinary pointer/touch gameplay in Chromium at `390x844` and a narrow/tall viewport. Cover first launch audio start, place/clear/combo sound event parity, mute, varied tray sizes, at least one observed level transition and a later pressure/fail state, real board-derived failure, ad cancel/failure unchanged, ad completion true rescue, clear animation, restart/resume, and console/page errors. Include a playable E2E video plus screenshots/trace frames. For audio, provide an event log and a short recorded output or waveform/spectral comparison against the supplied GameCity source; if direct speaker comparison is unavailable, state that honestly.

Return a ZIP containing the full edited project source, SHA-256, changed-file list, exact test commands/results, E2E video/screenshots, `level-evidence.csv` or Markdown, audio parity notes, and a concise observed/inferred/unknown summary. The ZIP must not contain secrets or unrelated account data. Do not describe the implementation as a full original-level clone if evidence coverage is partial.
