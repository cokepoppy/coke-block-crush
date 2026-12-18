// WeChat Mini Game ad unit placement IDs (intentionally blank in repository;
// never store secrets or fabricate ad revenue).
export const REWARDED_VIDEO_AD_UNIT_ID = '';
export const INTERSTITIAL_AD_UNIT_ID = '';

// Publicly observed Adventure ad cadence anchor:
// FILGA 2024-01-16 (fXc_7xwqIt4 @ 01:43) showed a skippable interstitial immediately
// after clearing Level 3 (not after Level 1 or Level 2), never mid-move or mid-drag.
// Exact server-side frequency caps/experiments are unknown; keep conservative client defaults.
export const INTERSTITIAL_START_LEVEL = 3;
export const INTERSTITIAL_LEVEL_CADENCE = 3;
export const INTERSTITIAL_MIN_COOLDOWN_MS = 90000;
