# WeChat Mini Game validation record

## Reference and evidence boundary

- The target is the current browser game in this repository, compared at a
  canonical 390 × 844 viewport. The supplied Video Account screenshot contains
  player controls and a play glyph over the board. The current automated visual
  check does not claim a direct source-video pixel score; it compares the
  browser implementation to the native Canvas implementation in equivalent
  reproducible states.
- `scripts/compare-wechat-render.mjs` compares equivalent visible game states
  and saves screenshots, overlays, and pixel diffs under the ignored
  `test-results/wechat-replica/` directory. Its animation samples are matched
  elapsed-time captures, not source-video frame exports.
- `wechat-minigame/src/game.js` uses the browser game's shared rules engine.
  `scripts/test-wechat-runtime.mjs` drives the registered WeChat touch callbacks
  through 120 pointer moves, checks the drag preview and final board move, and
  records audio trigger calls and viewport corner pixels.

## Audio provenance

- When `public/local-reference/` exists on this machine, the native build uses
  its `button`, `place`, `clear`, `apple`, and `win` WAV candidates. The pack is
  ignored by Git; its exact source recording, timecodes, and usage license are
  not recorded in this checkout.
- `music.wav`, `invalid.wav`, and `lose.wav` are generated for this project.
  The background music follows the web implementation's 112 BPM chord/voice
  schedule; it is not a confirmed original-game soundtrack recording.
- Harness audio checks prove user-gesture unlock and cue dispatch only. A
  matched-level real-device listening check is still required for timbre,
  loudness, loop seam, and speaker output.

## Current automated checks

Run `npm run test:wechat` to rebuild the native package, exercise simulated
touch dragging at 390 × 844 / 1x and 393 × 873 / 3x, then compare browser and
Canvas game states. The runtime check currently expects a maximum 2x Canvas
backing ratio and at most three full redraws for a burst of 120 move events.

Recorded run on 2026-10-20:

| Check | Result |
| --- | ---: |
| 120-move drag burst, 390 × 844 / 1x | 2 Canvas redraws; 1 move placed |
| 120-move drag burst, 393 × 873 / requested 3x | 2 Canvas redraws; backing store capped at 2x; 1 move placed |
| Browser-to-Canvas stable-state pixel difference | 0.66%–2.26% across opening, dialogs, drag, placement, and settled clear |
| Row-clear animation pixel difference at 120 / 360 / 720 ms | 5.05% / 2.36% / 1.46% |
| Unit tests / browser E2E | 10 / 9 passed |

The 120 ms transition remains the largest measured visual mismatch. The fruit
sprite's position and size differ by at most 1.2 px in the sampled transition;
the remaining pixel difference is concentrated in the beam, glow, and flash
rendering. The sequence is not pixel-identical yet, and the cross-renderer
comparison does not replace a WeChat phone test.

The WeChat DevTools CLI service port was disabled during this work. Keep that
security setting off unless the user explicitly enables it; local browser
automation remains available without opening the IDE control port. A guest
DevTools import reached the simulator but showed a black game surface with only
the base-library console entry and zero reported game errors. That session does
not prove the configured test AppID, game startup, or physical-phone playback.
