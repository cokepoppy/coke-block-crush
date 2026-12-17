# Gemini handoff: restore original audio and soften standalone Block Blast pacing

## Assignment

This is a focused follow-up to the accepted standalone WeChat build at commit `5b82ae5` (`wx/standalone/block-blast-iaa-replacement`). Work only in `target-standalone/`. Gemini Web Neon + Task is the sole gameplay/source editor and the sole owner of visible end-to-end game testing. Return one complete source ZIP, its SHA-256, changed-file list, and a concise evidence report. Do not make a blind second pass after packaging.

The owner reports that the current sound no longer resembles the original and is unpleasant; the game still feels too difficult and repeatedly deadlocks; level progression and the level-complete moment need better design; and music does not start until the player opens/taps the music settings control. Treat these as confirmed player feedback. The prior v1 report's Level 2 deadlock around move 13 is still too early for this owner.

## Scope: fix these issues only

1. Restore the original game's sound. Do not compose, synthesize, replace, resample, normalize, or otherwise modify original music or sound-effect WAV files. The v1 WeChat module introduced a procedural GameCity-style synth layer; remove that replacement behavior and follow the original WeChat audio flow and provided exact samples. Keep each supplied WAV byte-identical and verify its SHA-256 in your report. Preserve the original sound selection, timing, looping, and relative levels as closely as the current host allows. The original `win.wav` is the level-clear cue; play it once on each successful clear.
2. Start music automatically when a run opens if the WeChat host permits it. Keep music enabled by default unless the player explicitly saved mute. Attempt playback on entry, then unlock/resume automatically on the first ordinary game tap or drag if the platform blocks autoplay. The player must not have to visit Settings to start music. Respect explicit mute and app hide/show lifecycle.
3. Rebalance the existing level ladder. Make Level 1 a generous, satisfying tutorial with clearable lines and no deliberately engineered ad stop. Make the next levels ramp gradually. The current early lockouts are not acceptable: protect at least the first 18 valid placements or 30 seconds of active play (whichever comes later) from an engineered deadlock; let players see clear progress before pressure. Do not fake a failure, secretly substitute board contents, or force an ad. A failure prompt may appear only after a fresh scan confirms that every remaining piece is genuinely unplaceable on the live board. Design distinct and readable goals for each existing level and tune its piece distribution so ordinary play is fair.
4. Make level completion feel rewarding. Improve the existing completion flow (or add a minimal completion state if the current level logic has no reliable success event): clear level title, animated score/star reveal, celebratory burst/confetti/bounce that fits the accepted game's colorful style, and the original `win.wav` exactly once. Keep text inside the modal and avoid stacking multiple loud cues.

Do not redesign the app identity, replace the art style, add collection/cabinet/coin systems, alter unrelated screens, add new ad pressure, or claim that this game will earn money. Keep rewarded ads voluntary at real failure points, and do not let cancel/failure mutate the board. Preserve the current honest ad adapter; the unit ID is unconfigured, so all ad-flow evidence must be labeled simulated unless it truly runs in a configured WeChat account.

## Reference materials

- `target-standalone/`: complete v1 source snapshot. Make changes here.
- `reference-original/wechat-audio-v1-baseline.js`: original native WeChat audio module from commit `17c15a0`, before v1's synthesized replacement.
- `reference-original/web-audio-v1-baseline.js`: original web audio behavior from the same baseline.
- `reference-original/wechat-assets/`: baseline tracked WeChat audio assets, including the original music loop.
- `reference-original/local-reference-audio/`: exact original/reference SFX WAVs. Treat as read-only and verify the included manifest.
- `reference-original/current-v1-wechat-audio.js`: the current replacement module for diagnosis only.
- `contracts/`: accepted standalone gameplay/IAA contracts. Apply the player-experience principles while prioritizing the owner's explicit easier pacing and original-audio requests.

The original reference SFX files are supplied with these SHA-256 values:

| File | SHA-256 |
|---|---|
| `apple.wav` | `8ba8a4caa7c5699d9cd2e343a0830190912d8c47365dfb59c7ea884e626195ab` |
| `button.wav` | `050ba09b6caaf452bd2ddbc19d4b809b5865a370b92de95edcf6e44de5176b7c` |
| `clear.wav` | `dfa57ff1511f9a385a3af4ec32b0d61ef16705c64aa175cd711144561d4e9d1f` |
| `place.wav` | `e3420c6edcde74d51b388765566a360c8bf2db3688c89498c0505ef58eefff69` |
| `win.wav` | `43891ea51633cd32c269782b4c9475efd74254580dbd0ec23fef0afda29c2cc8` |

## Gemini-owned acceptance run

Use visible touch/pointer input in the best available WeChat or browser runtime at 390×844 and a narrow/tall phone viewport. In one report, include:

- First-launch audio attempt, first ordinary tap/drag unlock, music playback without Settings, explicit mute persistence, and resume after hide/show. Distinguish sound scheduling from actual speaker evidence.
- Proof that the packaged original WAV files match their supplied hashes, and identification of which original files/paths the runtime actually played. Include a short audible capture if available.
- L1 full completion and the level-clear celebration/cue. Play at least L1–L3; document each level's goal, tested seeds, number of legal placements before the first true deadlock (if any), time to that point, and actual line clears/combo progress. Test enough fresh seeds to show the curve (target 10 per level).
- Real board scan at failure; rewarded-video complete, cancel, failure, and early-close semantics. Clearly mark simulated ad tests.
- Restart/continue, viewport behavior, console/page errors, and exact build/test commands/results. Label browser, simulator, and real WeChat-device evidence separately. State untested host/device/ad gaps precisely.

Return one ZIP of the complete changed project plus `SHA256SUMS`, changed-file list, screenshots or a short recording, and report. Do not claim a real-device pass or revenue without evidence.
