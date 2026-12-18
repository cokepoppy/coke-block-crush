# Gemini v4 Handoff — Block Blast! Adventure level fidelity

## Assignment

- Project: the standalone WeChat version of Hungry Studio's **Block Blast!**, specifically **Adventure mode**.
- New branch: `wx/standalone/block-blast-original-levels-v4`.
- Baseline: v3 commit `33d32ef` on `wx/standalone/block-blast-original-adventure-v3`.
- v3 stays untouched. Only Gemini edits game source and performs the requested visible interaction/E2E tests. Codex prepares this branch/package, imports Gemini's returned ZIP byte-for-byte, and handles WeChat CLI preview/QR only after the owner re-enables its service port.

## Owner's correction — do not repeat v3's claim

The owner rejects v3's stages as **not the original levels**. The v3 evidence CSV records broad descriptions such as “V shape”, “arch”, “ship” and approximate targets; the code then labels them “replicated”. Those are not exact level evidence. Do not carry forward that claim or present a similar-looking generated board as an original board.

Before changing code, audit the game currently running in v3 against original footage. Select and clearly pin one target official Block Blast! Adventure build/era. v3 mixed 2024 FILGA footage with a 2026 Adventure Master video; do not mix those variants into one level sequence. Prefer the exact current Hungry Studio official game/build the owner means. Record how each source was identified and any version uncertainty.

## Short original prompt

This is a Hungry Studio game. The target is **Block Blast! Adventure**. Research its official game page and gameplay videos, inspect the original gameplay frame by frame, study its real board/level progression, difficulty and visible ad moments, and make the standalone WeChat game match the original as closely as the evidence permits. Do not call a level an original replica unless its actual board and gameplay are supported by evidence. Complete and report visible tests.

The constraints and required evidence below are part of this handoff; they do not replace the short prompt.

## Required source research and exact level records

Start with the sources already provided in `docs/BLOCK_BLAST_EVIDENCE_SEED.md` and independently open/check them. Search for additional, better recordings of the **same** official build/era when current sources do not show a full board. Use official Hungry Studio/store pages to establish product/mode identity and use gameplay recordings for board evidence. Record source ID, URL, publisher, publication date, visible app version/device/OS, mode and confidence. Do not treat a third-party clip as official merely because the title says Block Blast.

For every level that will be advertised in the standalone game as original, capture and preserve:

1. A clean, legible frame of the settled initial board before the first placement, plus the source timestamp and local screenshot filename. Also capture visible state transitions needed to substantiate the level's goal, pieces, clears, progress, failure/revive and level-end/ad behavior.
2. The exact 8×8 board in row-major order with documented tokens for empty, ordinary block color, gem color/type, obstacle and any other cell state. Include zero-based cell coordinates and a screenshot overlay that labels row/column coordinates. If video pixels do not let you distinguish a cell, mark that cell unknown; do not fill it from symmetry or a guess.
3. The exact goal/counters, obstacle or gem counts, board geometry, and every visible tray piece in the observed sequence as a normalized 5×5 bitmask/coordinate list. Record placement, clear and progress transitions that are visible in the source.
4. A per-level implementation mapping to the source evidence and a comparison screenshot/overlay. Exact means cell-by-cell agreement on every legible cell, goal, mode and special rule; a matching target score or silhouette alone does not pass.
5. Separate columns/labels for **directly observed**, **inferred**, and **unknown**. If only one recorded run exists, call the piece sequence “observed run”, not the game's deterministic or universal sequence.

Populate `docs/v4-level-evidence.template.csv` (or a documented equivalent) and add per-level board matrices/screenshots to the returned evidence bundle. Do not mark an entire level `observed` when only its goal or a portion of its board is visible. Audit every v3 L1–L18 claim and correct/remove false `replicated` labels. New footage must be sampled at meaningful transitions (settled state before move, drag/placement, clear/progress, next tray, modal and modal result); discrete sparse seeks must not be described as full frame-by-frame analysis.

If a board/level is not recoverable from reputable public evidence, expand the search before deciding. If it still cannot be verified, mark it unknown and do not ship it under an “original level” label or silently invent an exact board. Report the number and range of levels truly verified. Do not claim all 96 levels or a full original campaign unless the evidence actually covers them.

## Gameplay / difficulty / ads

- Reproduce only observable rules and pacing for the pinned target version. The exact first board and visible level objectives matter; make the observed initial board playable, not merely a decorative overlay.
- Preserve the owner's contract: the opening should feel welcoming; trays must retain natural, original-like size/shape variety (never flood the tray with 1-cell/2-cell pieces to make difficulty easier); genuine failure comes from the board and available pieces, not fixed forced death, hidden score changes, or an eCPM/revenue-targeted kill switch.
- Reproduce visible progression, level-complete feedback and ad prompts only where a source proves them and their timing. Record the exact source condition and timestamp. An optional rewarded ad stays optional; cancel/failure leaves state unchanged and a completed reward makes the advertised, visible state change. Any interstitial appears only at a supported natural break and remains non-blocking. Keep WeChat ad unit IDs empty and safe.
- Do not claim the source reveals server-side randomization, A/B assignments, ad frequency caps or hidden difficulty policy when it does not. The previous public research in `docs/BLOCK_BLAST_EVIDENCE_SEED.md` is a research index, not proof of current live parameters.

## Scope protection

Only revise level fidelity, original-piece sequence/selection behavior where the evidence supports it, difficulty progression, and visible level/ad timing needed for that fidelity. Keep the standalone shell and its accepted drag interaction. **Do not change the GameCity #01 source audio/music/SFX, event mappings, UI theme/layout, app identity or other unrelated behavior.** The owner had already requested the #01 audio to be carried over unchanged; v4 must preserve it byte/code-equivalently and report hashes/comparison evidence.

Do not touch the GameCity collection repository, original worktree, v2 or v3 branches. Do not upload an experience release, merge, tag or publish.

## Tests and return package

Gemini must make and test the changes in this branch baseline, and return one complete ZIP of all required changed project files plus a manifest and SHA-256. Include:

- exact per-level board matrices and evidence CSV/JSON;
- original-source screenshots with timestamps and annotated comparison overlays;
- source/version decision and a correction table for each v3 L1–L18 claim;
- test commands/results, visibly demonstrated drag/placement/line clear/progression/level clear/failure/rewarded-ad cancel and completed-reward flows, console/page errors, and an audible video if available;
- before/after frame comparisons for every level claimed as faithfully reproduced;
- audio-source hashes or a diff proving v4 did not alter the approved #01 audio path;
- a manifest listing ZIP members and SHA-256, plus an explicit list of unverified behavior (especially WeChat-native ad fill and physical-device checks).

Codex's follow-up is limited to source-ZIP integrity and byte-for-byte import validation, branch/ledger bookkeeping, and official WeChat CLI development preview QR after current owner authorization. Gemini's tests are reported as Gemini tests; do not label them as independently verified by Codex.
