# Block Blast! research seed for Gemini v3

Prepared from official public pages and the completed Mac2 item 26 research snapshot (2026-12-17). Treat this as a source index and starting hypothesis, not as a substitute for checking the linked pages/videos and the target build visible in each video.

## Product identity

- Official Hungry Studio games page: <https://www.hungrystudio.com/en/games>
  - Official page describes both Classic Block Puzzle and Block Adventure modes and the drag-match-clear loop.
- Official Google Play identity: <https://play.google.com/store/apps/details?id=com.block.juggle>
- Official Apple App Store identity: <https://apps.apple.com/us/app/block-blast/id1617391485>
- Record OS/build clues from each video; Android and iOS versions and feature rollouts may differ.

## Adventure level video leads

These are third-party walkthroughs, so verify game identity and label the recording build/date rather than treating the channel as an official source.

1. FILGA, *BLOCK BLAST! Adventure Mode Part 1 Level 1 to 11*, published 2024-01-16: <https://www.youtube.com/watch?v=fXc_7xwqIt4>
   - Description time index: L1 00:00, L2 00:44, L3 01:05, L4 01:45, L5 02:29, L6 03:25, L7 04:06, L8 05:14, L9 06:03, L10 06:22, L11 07:44.
2. FILGA, *BLOCK BLAST! Adventure Mode Part 2 Level 12 to 18*: <https://www.youtube.com/watch?v=5GBg429vOqM>
   - Video description identifies levels 12–18. Inspect the full video and create exact timecodes.
3. CherieGaming, *Block Blast Level 19 Adventure Solution Walkthrough*, published 2026-03-03: <https://www.youtube.com/watch?v=69vR9XN-LlY>
   - Low view count in search snapshot; use only as supplemental evidence after checking visible identity, build and level. Search for corroborating recordings.

## Hungry Studio public design statements

- Official Hungry Studio player-first ads article, 2025-11-28: <https://www.linkedin.com/pulse/how-block-blast-approaches-player-first-advertising-xppwc>
  - The company says ad placement/timing/frequency are tested against retention, playtime and satisfaction. Rewarded video is optional and offered at natural need moments, for example a difficult level or extra lives. It gives no universal fixed seconds, level number, cap, experiment allocation or server threshold. Record exact prompt timing only from visible gameplay.
- Official Hungry Studio player-experience/advice article on LinkedIn: <https://www.linkedin.com/pulse/5-tips-improving-player-experience-casual-mobile-game-52lhc/>
  - Says Adventure provides longer-term level progression, difficulty challenges may be deferred to later stages, ads may be deferred, difficulty adapts to performance, and revive opportunities are frequency-optimized. Treat as high-level design claims, not parameter disclosure.
- Jason Wang, VP Brand & Marketing, App Ape Award interview (2026-04-03): <https://note.fuller-inc.com/n/n3cd0520d9415?hl=en>
  - Says Adventure and Classic both went through repeated tuning of scoring rules, failure conditions and progression tempo; the team observes session length, stuck points and achievement moments. No exact formulas are disclosed.
- Hungry Studio on high-density Block AI / testing funnel, source index from prior research: <https://www.globalgamesforum.com/allarticles/block-blast-shattered-records-ai-b-testing-bold-bet-long-term-players>
  - Use only for process inspiration (simulate, test small changes, validate packages, reverse A/B/holdback), not as proof of particular level or ad parameters.

## Reverse-engineering claims and boundaries

- Prior Mac2 public-source research is recorded in Orca item 26 and the global ledger. It compared Technically Unsure’s 2025 Cocos video, Acid Alchamy’s 2026 fact-check and dromzeh’s v11.0.7 teardown. Some public reports claim client code/config contains ad/value-related death traits, but they do not establish how frequently such behavior is enabled for real players, and they do not disclose the current online experiment mix.
- Helpful cross-checks: <https://acidalchamy.com/blog/block-blast-ad-harvest-fact-check> and <https://dromzeh.dev/posts/block-blast>.
- Do not copy a hidden revenue-targeted forced-death mechanic, alter visible scores secretly, defeat DRM, download/run/reverse the official app, extract assets, or claim a value-based/ad-triggered rule is verified in live play. Reproduce visible gameplay and player-first ad moments only.

## Evidence ledger fields

For every observation record: `source_id, URL, channel/publisher, publish date, visible build/device/OS clues, mode, level, timecode/frame, board/goal/pieces/obstacle state before, player action, visible result, ad modal and choice, confidence (observed/inferred/provisional/unknown), target implementation file/field`.

For gameplay clips, sample the frame before input, active drag, placement, clear/progress animation, settled next tray, modal appearance and modal result. Do not call discrete seeks “frame-by-frame.” If the source does not show all levels or a prompt, mark the gap rather than filling it with invented exactness.
