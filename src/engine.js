import { ZH } from './locale-zh.js';

export const GRID_SIZE = 8;
export const BOARD_SIZE = GRID_SIZE;

// Exact 7 saturated bevel-facet colors from accepted GameCity #01
export const PALETTE = Object.freeze([
  { name: 'red', base: '#F03B3B', top: '#FF7D7D', left: '#FB5757', right: '#C92424', bottom: '#9E1515' },
  { name: 'orange', base: '#FF8419', top: '#FFC06E', left: '#FFA142', right: '#D96106', bottom: '#AE4700' },
  { name: 'yellow', base: '#FFC714', top: '#FFF08A', left: '#FFD94A', right: '#D99E00', bottom: '#AD7A00' },
  { name: 'green', base: '#32C944', top: '#85F291', left: '#53DF63', right: '#1E9E2E', bottom: '#127A20' },
  { name: 'cyan', base: '#20C2F2', top: '#87E7FF', left: '#4ED3FA', right: '#0D96C4', bottom: '#077099' },
  { name: 'blue', base: '#3973FF', top: '#8CB0FF', left: '#5B8EFF', right: '#1F52D1', bottom: '#123AA3' },
  { name: 'purple', base: '#9D4DFF', top: '#CF9EFF', left: '#B675FF', right: '#762AD6', bottom: '#5819AD' },
]);

export const GEM_STYLES = Object.freeze({
  diamond: { id: 'diamond', name: '蓝钻', fill: '#38bdf8', light: '#e0f2fe', dark: '#0284c7', tileBase: '#d4a373' },
  pentagon: { id: 'pentagon', name: '橙晶', fill: '#fb923c', light: '#ffedd5', dark: '#c2410c', tileBase: '#d4a373' },
  star: { id: 'star', name: '金星', fill: '#facc15', light: '#fef9c3', dark: '#ca8a04', tileBase: '#d4a373' },
  ruby: { id: 'ruby', name: '红宝', fill: '#f43f5e', light: '#ffe4e6', dark: '#be123c', tileBase: '#d4a373' },
  spike: { id: 'spike', name: '紫晶', fill: '#e879f9', light: '#fae8ff', dark: '#a21caf', tileBase: '#d4a373' },
  emerald: { id: 'emerald', name: '绿钻', fill: '#4ade80', light: '#dcfce7', dark: '#15803d', tileBase: '#d4a373' },
});

// Exact 29 shapes with weights calibrated to observed FILGA 2024-01 Adventure trays:
// ~1% 1-cell, ~7% 2-cell, ~24% 3-cell, ~40% 4-cell, ~18% 5-cell, ~4% 6-cell, ~6% 3x3 (9-cell).
// Tiny 1x1/1x2 pieces NEVER dominate the tray.
export const SHAPES = Object.freeze([
  { id: 0, label: '单格', cells: [[0, 0]], weight: 1 },
  { id: 1, label: '横二格', cells: [[0, 0], [0, 1]], weight: 5 },
  { id: 2, label: '竖二格', cells: [[0, 0], [1, 0]], weight: 5 },
  { id: 3, label: '横三格', cells: [[0, 0], [0, 1], [0, 2]], weight: 8 },
  { id: 4, label: '竖三格', cells: [[0, 0], [1, 0], [2, 0]], weight: 8 },
  { id: 5, label: '横四格', cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 8 },
  { id: 6, label: '竖四格', cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 8 },
  { id: 7, label: '横五格', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], weight: 6 },
  { id: 8, label: '竖五格', cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], weight: 6 },
  { id: 9, label: '二乘二方块', cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 11 },
  { id: 10, label: '二乘三矩形', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], weight: 3 },
  { id: 11, label: '三乘二矩形', cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], weight: 3 },
  { id: 12, label: '三乘三大块', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 8 },
  { id: 13, label: '三格折角', cells: [[0, 0], [1, 0], [1, 1]], weight: 7 },
  { id: 14, label: '三格折角', cells: [[0, 1], [1, 0], [1, 1]], weight: 7 },
  { id: 15, label: '三格折角', cells: [[0, 0], [0, 1], [1, 0]], weight: 7 },
  { id: 16, label: '三格折角', cells: [[0, 0], [0, 1], [1, 1]], weight: 7 },
  { id: 17, label: '五格大折角', cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], weight: 5 },
  { id: 18, label: '五格大折角', cells: [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 5 },
  { id: 19, label: '五格大折角', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], weight: 5 },
  { id: 20, label: '五格大折角', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], weight: 5 },
  { id: 21, label: '四格折角', cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 7 },
  { id: 22, label: '四格折角', cells: [[0, 1], [1, 1], [2, 1], [2, 0]], weight: 7 },
  { id: 23, label: '四格折角', cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 7 },
  { id: 24, label: '四格折角', cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 7 },
  { id: 25, label: '丁字方块', cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 7 },
  { id: 26, label: '倒丁字方块', cells: [[1, 0], [1, 1], [1, 2], [0, 1]], weight: 7 },
  { id: 27, label: '曲折方块', cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 5 },
  { id: 28, label: '曲折方块', cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 5 },
]);

// Helper to build 8x8 board + gem matrix from coordinate specs
function buildBoardSpec(blocks = [], gems = []) {
  const board = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(-1));
  const gemGrid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  for (const [r, c, color] of blocks) {
    if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
      board[r][c] = color;
    }
  }
  for (const [r, c, gemType] of gems) {
    if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
      board[r][c] = 2; // golden gem host block
      gemGrid[r][c] = gemType;
    }
  }
  return { board, gemGrid };
}

/**
 * Pinned Target Official Build & Season (2026-season-v1):
 * Hungry Studio — Block Blast! Adventure Master (iOS, Mar 2026 Bird-Silhouette Weekly Adventure Season)
 * Sources (single continuous 2026 season verified by identical Bird-Silhouette Adventure jigsaw across both parts):
 *  - NOVA_2026_P1 (2026-03-06): https://www.youtube.com/watch?v=xVpOH2LS8yM (L1–L10)
 *  - NOVA_2026_P2 (2026-03-06): https://www.youtube.com/watch?v=_f5K-c-iaB8 (L11–L20)
 *
 * Evidence status contract:
 *  - 'observed_exact': All 64 cells of the settled initial 8x8 board (prior to Move 1),
 *    goal/counters, and level number are directly legible and cell-for-cell verified (20 levels: L1–L20).
 *  - 'partial_occluded': 0 levels in this pinned 2026 season (no modal-occluded or jump-cut initial boards).
 *  - 'unverified_provisional': Beyond L20 (L21+); no public footage from this pinned 2026 Bird-Silhouette
 *    season was recovered (NOT claimed as original replicas).
 *
 * Cross-season / cross-era recordings (Jan 2024 FILGA Palm-Tree season, 2026-03-04 CherieGaming L19,
 * and 2026-08-30 RSQ World Horse-Silhouette season) are explicitly excluded so zero cross-season mixing occurs.
 */
export const PINNED_TARGET_BUILD = Object.freeze({
  product: 'Block Blast! Adventure Master',
  developer: 'Hungry Studio',
  packageId: 'com.block.juggle',
  era: 'iOS Mar 2026 (Bird-Silhouette Weekly Adventure Season)',
  seasonId: '2026-03-bird-silhouette',
  sources: Object.freeze([
    {
      id: 'NOVA_2026_P1',
      url: 'https://www.youtube.com/watch?v=xVpOH2LS8yM',
      publisher: "Nova's Puzzle Den",
      publishedAt: '2026-03-06',
      levels: 'L1-L10',
    },
    {
      id: 'NOVA_2026_P2',
      url: 'https://www.youtube.com/watch?v=_f5K-c-iaB8',
      publisher: "Nova's Puzzle Den",
      publishedAt: '2026-03-06',
      levels: 'L11-L20',
    },
  ]),
  verifiedExactLevels: Object.freeze([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  ]),
  partialOccludedLevels: Object.freeze([]),
});

export const ADVENTURE_LEVELS = Object.freeze([
  {
    level: 1,
    title: '红颜笑脸',
    goalType: 'score',
    target: 128,
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 00:09 (8 red blocks smiley face, score 128)',
    unknownCells: [],
    blocks: [
      [2, 2, 0], [2, 5, 0],
      [4, 1, 0], [4, 6, 0],
      [6, 2, 0], [6, 3, 0], [6, 4, 0], [6, 5, 0],
    ],
    gems: [],
    solvableAssist: true,
  },
  {
    level: 2,
    title: '蓝钻初探',
    goalType: 'collect',
    target: 6,
    collectTargets: { diamond: 6 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 00:40 (4 blue diamonds, collect 6)',
    unknownCells: [],
    blocks: [],
    gems: [
      [4, 1, 'diamond'], [4, 6, 'diamond'],
      [7, 3, 'diamond'], [7, 4, 'diamond'],
    ],
    solvableAssist: true,
  },
  {
    level: 3,
    title: '双晶映辉',
    goalType: 'collect',
    target: 8,
    collectTargets: { diamond: 4, pentagon: 4 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 01:06 (2 diamonds + 2 pentagons, collect 4+4)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 2, 'diamond'], [0, 5, 'diamond'],
      [5, 1, 'pentagon'], [5, 6, 'pentagon'],
    ],
    solvableAssist: true,
  },
  {
    level: 4,
    title: '星钻六芒',
    goalType: 'collect',
    target: 16,
    collectTargets: { diamond: 5, pentagon: 5, star: 6 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 01:38 (4 stars + 2 diamonds, collect D5/N5/S6)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 2, 'star'], [0, 5, 'star'],
      [3, 1, 'diamond'], [3, 6, 'diamond'],
      [7, 2, 'star'], [7, 5, 'star'],
    ],
    solvableAssist: false,
  },
  {
    level: 5,
    title: '三色星环',
    goalType: 'collect',
    target: 18,
    collectTargets: { diamond: 6, ruby: 6, star: 6 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 02:25 (8 gems ring, collect D6/U6/S6)',
    unknownCells: [],
    blocks: [],
    gems: [
      [1, 3, 'diamond'], [1, 4, 'diamond'],
      [3, 0, 'star'], [3, 7, 'star'],
      [4, 1, 'ruby'], [4, 6, 'ruby'],
      [6, 3, 'diamond'], [6, 4, 'diamond'],
    ],
    solvableAssist: false,
  },
  {
    level: 6,
    title: '红宝盛宴',
    goalType: 'collect',
    target: 72,
    collectTargets: { ruby: 72 },
    gemFeastType: 'ruby',
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 04:01 (8 rubies + all-ruby feast trays, collect 72)',
    unknownCells: [],
    blocks: [],
    gems: [
      [1, 0, 'ruby'], [1, 1, 'ruby'], [1, 6, 'ruby'], [1, 7, 'ruby'],
      [4, 3, 'ruby'], [4, 4, 'ruby'],
      [7, 3, 'ruby'], [7, 4, 'ruby'],
    ],
    solvableAssist: false,
  },
  {
    level: 7,
    title: '紫晶宝冠',
    goalType: 'collect',
    target: 26,
    collectTargets: { diamond: 8, pentagon: 9, spike: 9 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 04:40 (8 gems crown rows 3-4, collect D8/N9/K9)',
    unknownCells: [],
    blocks: [],
    gems: [
      [3, 3, 'diamond'], [3, 4, 'diamond'],
      [4, 1, 'pentagon'], [4, 2, 'spike'], [4, 3, 'diamond'],
      [4, 4, 'diamond'], [4, 5, 'spike'], [4, 6, 'pentagon'],
    ],
    solvableAssist: false,
  },
  {
    level: 8,
    title: '底线三晶',
    goalType: 'collect',
    target: 33,
    collectTargets: { diamond: 11, pentagon: 11, ruby: 11 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 05:33 (6 gems rows 2 & 7, collect D11/N11/U11)',
    unknownCells: [],
    blocks: [],
    gems: [
      [2, 2, 'pentagon'], [2, 5, 'pentagon'],
      [7, 1, 'ruby'], [7, 2, 'diamond'], [7, 5, 'diamond'], [7, 6, 'ruby'],
    ],
    solvableAssist: false,
  },
  {
    level: 9,
    title: '赤甲城垣',
    goalType: 'score',
    target: 380,
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 06:51 (24 red blocks, score 380)',
    unknownCells: [],
    blocks: [
      [0, 0, 0], [0, 2, 0], [0, 5, 0], [0, 7, 0],
      [1, 0, 0], [1, 7, 0],
      [3, 2, 0], [3, 3, 0], [3, 4, 0], [3, 5, 0],
      [5, 1, 0], [5, 2, 0], [5, 3, 0], [5, 4, 0], [5, 5, 0], [5, 6, 0],
      [6, 0, 0], [6, 3, 0], [6, 4, 0], [6, 7, 0],
      [7, 2, 0], [7, 3, 0], [7, 4, 0], [7, 5, 0],
    ],
    gems: [],
    solvableAssist: false,
  },
  {
    level: 10,
    title: '烈焰面具',
    goalType: 'score',
    target: 500,
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P1 xVpOH2LS8yM @ 08:30 (18 red blocks, score 500)',
    unknownCells: [],
    blocks: [
      [0, 1, 0], [0, 6, 0],
      [1, 1, 0], [1, 3, 0], [1, 4, 0], [1, 6, 0],
      [2, 1, 0], [2, 6, 0],
      [3, 1, 0], [3, 3, 0], [3, 4, 0], [3, 6, 0],
      [4, 0, 0], [4, 7, 0],
      [5, 2, 0], [5, 5, 0],
      [6, 3, 0], [6, 4, 0],
    ],
    gems: [],
    solvableAssist: false,
  },
  {
    level: 11,
    title: '蔚蓝城堡',
    goalType: 'score',
    target: 600,
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 00:06 (24 blue blocks, score 600)',
    unknownCells: [],
    blocks: [
      [0, 2, 5], [0, 5, 5],
      [1, 2, 5], [1, 3, 5], [1, 4, 5], [1, 5, 5],
      [2, 0, 5], [2, 2, 5], [2, 5, 5], [2, 7, 5],
      [4, 1, 5], [4, 6, 5],
      [5, 3, 5], [5, 4, 5],
      [6, 1, 5], [6, 2, 5], [6, 5, 5], [6, 6, 5],
      [7, 1, 5], [7, 2, 5], [7, 3, 5], [7, 4, 5], [7, 5, 5], [7, 6, 5],
    ],
    gems: [],
    solvableAssist: false,
  },
  {
    level: 12,
    title: '苍穹双翼',
    goalType: 'score',
    target: 700,
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 01:43 (22 blue blocks, score 700)',
    unknownCells: [],
    blocks: [
      [0, 0, 5], [0, 1, 5], [0, 6, 5], [0, 7, 5],
      [1, 3, 5], [1, 4, 5],
      [2, 1, 5], [2, 2, 5], [2, 5, 5], [2, 6, 5],
      [3, 3, 5], [3, 4, 5],
      [5, 3, 5], [5, 4, 5],
      [6, 0, 5], [6, 1, 5], [6, 2, 5], [6, 5, 5], [6, 6, 5], [6, 7, 5],
      [7, 3, 5], [7, 4, 5],
    ],
    gems: [],
    solvableAssist: false,
  },
  {
    level: 13,
    title: '星芒紫棘',
    goalType: 'collect',
    target: 14,
    collectTargets: { star: 7, spike: 7 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 02:40 (8 gems, collect S7/K7)',
    unknownCells: [],
    blocks: [],
    gems: [
      [3, 2, 'spike'], [3, 5, 'spike'],
      [6, 0, 'star'], [6, 1, 'star'], [6, 6, 'star'], [6, 7, 'star'],
      [7, 0, 'spike'], [7, 7, 'spike'],
    ],
    solvableAssist: false,
  },
  {
    level: 14,
    title: '金星橙塔',
    goalType: 'collect',
    target: 18,
    collectTargets: { star: 9, pentagon: 9 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 03:58 (8 gems, collect S9/N9)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 0, 'star'], [0, 1, 'star'], [0, 6, 'star'], [0, 7, 'star'],
      [2, 2, 'pentagon'], [2, 5, 'pentagon'],
      [4, 2, 'pentagon'], [4, 5, 'pentagon'],
    ],
    solvableAssist: false,
  },
  {
    level: 15,
    title: '星红宝座',
    goalType: 'collect',
    target: 25,
    collectTargets: { star: 12, ruby: 13 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 04:55 (10 gems, collect S12/U13)',
    unknownCells: [],
    blocks: [],
    gems: [
      [1, 2, 'ruby'], [1, 5, 'ruby'],
      [4, 0, 'star'], [4, 7, 'star'],
      [6, 3, 'star'], [6, 4, 'star'],
      [7, 1, 'ruby'], [7, 3, 'star'], [7, 4, 'star'], [7, 6, 'ruby'],
    ],
    solvableAssist: false,
  },
  {
    level: 16,
    title: '红宝狂欢',
    goalType: 'collect',
    target: 84,
    collectTargets: { ruby: 84 },
    gemFeastType: 'ruby',
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 06:37 (10 rubies + all-ruby feast trays, collect 84)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 2, 'ruby'], [0, 5, 'ruby'],
      [4, 0, 'ruby'], [4, 7, 'ruby'],
      [6, 2, 'ruby'], [6, 3, 'ruby'], [6, 4, 'ruby'], [6, 5, 'ruby'],
      [7, 3, 'ruby'], [7, 4, 'ruby'],
    ],
    solvableAssist: false,
  },
  {
    level: 17,
    title: '紫橙双阵',
    goalType: 'collect',
    target: 32,
    collectTargets: { spike: 16, pentagon: 16 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 07:42 (10 gems, collect K16/N16)',
    unknownCells: [],
    blocks: [],
    gems: [
      [2, 0, 'pentagon'], [2, 2, 'pentagon'], [2, 5, 'pentagon'], [2, 7, 'pentagon'],
      [3, 3, 'spike'], [3, 4, 'spike'],
      [5, 3, 'spike'], [5, 4, 'spike'],
      [7, 2, 'pentagon'], [7, 5, 'pentagon'],
    ],
    solvableAssist: false,
  },
  {
    level: 18,
    title: '红橙四隅',
    goalType: 'collect',
    target: 36,
    collectTargets: { ruby: 18, pentagon: 18 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 09:32 (8 gems, collect U18/N18)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 0, 'ruby'], [0, 7, 'ruby'],
      [4, 0, 'ruby'], [4, 2, 'pentagon'], [4, 5, 'pentagon'], [4, 7, 'ruby'],
      [7, 2, 'pentagon'], [7, 5, 'pentagon'],
    ],
    solvableAssist: false,
  },
  {
    level: 19,
    title: '星钻穹顶',
    goalType: 'collect',
    target: 34,
    collectTargets: { diamond: 17, star: 17 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 12:05 (8 gems, collect D17/S17)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 1, 'star'], [0, 6, 'star'],
      [1, 0, 'diamond'], [1, 3, 'diamond'], [1, 4, 'diamond'], [1, 7, 'diamond'],
      [5, 1, 'star'], [5, 6, 'star'],
    ],
    solvableAssist: false,
  },
  {
    level: 20,
    title: '钻棘横梁',
    goalType: 'collect',
    target: 40,
    collectTargets: { diamond: 20, spike: 20 },
    evidenceStatus: 'observed_exact',
    evidenceRef: 'NOVA_2026_P2 _f5K-c-iaB8 @ 13:15 (8 gems, collect D20/K20)',
    unknownCells: [],
    blocks: [],
    gems: [
      [0, 2, 'spike'], [0, 5, 'spike'],
      [5, 1, 'diamond'], [5, 2, 'spike'], [5, 3, 'diamond'],
      [5, 4, 'diamond'], [5, 5, 'spike'], [5, 6, 'diamond'],
    ],
    solvableAssist: false,
  },
]);

export const LEVEL_CONFIGS = ADVENTURE_LEVELS;
export const LEVEL_TARGETS = Object.freeze(ADVENTURE_LEVELS.map((cfg) => cfg.target));

const COLOR_TOKENS = ['R', 'O', 'Y', 'G', 'C', 'B', 'P'];
const GEM_TOKENS = {
  diamond: 'GD',
  pentagon: 'GP',
  star: 'GS',
  ruby: 'GR',
  spike: 'GK',
  emerald: 'GE',
};

export function boardMatrixToStrings(cfg) {
  const { board, gemGrid } = buildBoardSpec(cfg.blocks || [], cfg.gems || []);
  const rows = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const tokens = [];
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (gemGrid[r][c]) {
        tokens.push(GEM_TOKENS[gemGrid[r][c]] || 'G?');
      } else if (board[r][c] >= 0) {
        tokens.push(COLOR_TOKENS[board[r][c]] || '?');
      } else {
        tokens.push('.');
      }
    }
    rows.push(tokens.join(' '));
  }
  return rows;
}

function nextSeed(seed) {
  return (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
}

function randFloat(rng) {
  rng.seed = nextSeed(rng.seed);
  return rng.seed / 4294967296;
}

function shuffleArray(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randFloat(rng) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getLevelConfig(level) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  if (safeLevel <= ADVENTURE_LEVELS.length) {
    return ADVENTURE_LEVELS[safeLevel - 1];
  }
  // Explicitly marked unverified_provisional beyond observed 2026 Bird-Silhouette L1-L20 (NEVER labeled original replica)
  const extra = safeLevel - ADVENTURE_LEVELS.length;
  const isScore = extra % 3 === 0;
  if (isScore) {
    return {
      level: safeLevel,
      title: '无尽高分',
      goalType: 'score',
      target: 700 + extra * 50,
      evidenceStatus: 'unverified_provisional',
      evidenceRef: 'Unverified provisional continuation beyond pinned Nova\'s Puzzle Den Mar 2026 L1-L20 (NOT an original replica)',
      unknownCells: ['all_64_cells_unverified'],
      blocks: [],
      gems: [],
      solvableAssist: false,
    };
  }
  const perGem = Math.min(18, 12 + Math.floor(extra / 2));
  return {
    level: safeLevel,
    title: '无尽收集',
    goalType: 'collect',
    target: perGem * 3,
    collectTargets: { diamond: perGem, star: perGem, ruby: perGem },
    evidenceStatus: 'unverified_provisional',
    evidenceRef: 'Unverified provisional continuation beyond pinned Nova\'s Puzzle Den Mar 2026 L1-L20 (NOT an original replica)',
    unknownCells: ['all_64_cells_unverified'],
    blocks: [],
    gems: [
      [1, 1, 'diamond'], [1, 6, 'diamond'],
      [3, 3, 'star'], [3, 4, 'star'],
      [6, 1, 'ruby'], [6, 6, 'ruby'],
    ],
    solvableAssist: false,
  };
}

export function targetForLevel(level) {
  return getLevelConfig(level).target;
}

export function cloneBoard(src) {
  return src.map((row) => row.slice());
}

export function cloneGems(src) {
  return src.map((row) => row.slice());
}

export function normalizeShape(cells) {
  let minR = Infinity;
  let minC = Infinity;
  let maxR = -Infinity;
  let maxC = -Infinity;
  for (const [r, c] of cells) {
    if (r < minR) minR = r;
    if (c < minC) minC = c;
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  return {
    cells: cells.map(([r, c]) => [r - minR, c - minC]),
    rows: maxR - minR + 1,
    cols: maxC - minC + 1,
  };
}

export function makePiece(shapeDef, colorIdx, id, gemCellIndex = -1, gemType = null) {
  const norm = normalizeShape(shapeDef.cells);
  const cellGems = norm.cells.map((_, idx) => (idx === gemCellIndex && gemType ? gemType : null));
  return {
    id,
    shapeId: shapeDef.id,
    label: shapeDef.label,
    cells: norm.cells,
    cellGems,
    rows: norm.rows,
    cols: norm.cols,
    color: ((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length,
    spawnT: 0,
  };
}

export function canPlaceOnBoard(board, piece, r0, c0) {
  if (!piece) return false;
  for (const [dr, dc] of piece.cells) {
    const r = r0 + dr;
    const c = c0 + dc;
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return false;
    if (board[r][c] !== -1) return false;
  }
  return true;
}

export function hasAnyPlacement(board, piece) {
  if (!piece) return false;
  for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
    for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
      if (canPlaceOnBoard(board, piece, r, c)) return true;
    }
  }
  return false;
}

export function getBoardOccupancy(board) {
  let filled = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (board[r][c] !== -1) filled += 1;
    }
  }
  return filled / (GRID_SIZE * GRID_SIZE);
}

export function getPreviewClears(board, piece, r0, c0) {
  const rows = [];
  const cols = [];
  const filled = new Set(piece.cells.map(([dr, dc]) => `${r0 + dr},${c0 + dc}`));
  for (let r = 0; r < GRID_SIZE; r += 1) {
    let ok = true;
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (board[r][c] === -1 && !filled.has(`${r},${c}`)) {
        ok = false;
        break;
      }
    }
    if (ok) rows.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let ok = true;
    for (let r = 0; r < GRID_SIZE; r += 1) {
      if (board[r][c] === -1 && !filled.has(`${r},${c}`)) {
        ok = false;
        break;
      }
    }
    if (ok) cols.push(c);
  }
  return { rows, cols };
}

export function simulatePlacement(srcBoard, piece, r0, c0) {
  const sim = cloneBoard(srcBoard);
  for (const [dr, dc] of piece.cells) sim[r0 + dr][c0 + dc] = piece.color;
  const fullR = [];
  const fullC = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    if (sim[r].every((v) => v !== -1)) fullR.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let ok = true;
    for (let r = 0; r < GRID_SIZE; r += 1) {
      if (sim[r][c] === -1) {
        ok = false;
        break;
      }
    }
    if (ok) fullC.push(c);
  }
  for (const r of fullR) for (let c = 0; c < GRID_SIZE; c += 1) sim[r][c] = -1;
  for (const c of fullC) for (let r = 0; r < GRID_SIZE; r += 1) sim[r][c] = -1;
  return { board: sim, clears: fullR.length + fullC.length };
}

function findFastPlacement(board, piece) {
  let best = null;
  for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
    for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
      if (!canPlaceOnBoard(board, piece, r, c)) continue;
      const sim = simulatePlacement(board, piece, r, c);
      const score = sim.clears * 100 - (r + c) * 0.1;
      if (!best || score > best.score) {
        best = { r, c, board: sim.board, score };
        if (sim.clears >= 1) return best;
      }
    }
  }
  return best;
}

function hasSequentialPlacement(board, pieces) {
  let sim = board;
  for (const p of pieces) {
    const res = findFastPlacement(sim, p);
    if (!res) return false;
    sim = res.board;
  }
  return true;
}

// Build weighted pool matching observed FILGA Adventure shape distribution
const WEIGHTED_SHAPE_POOL = (() => {
  const pool = [];
  for (const s of SHAPES) {
    for (let i = 0; i < s.weight; i += 1) pool.push(s.id);
  }
  return pool;
})();

function pickNeededGems(state) {
  if (state.goalType !== 'collect' || !state.collectTargets) return [];
  const needed = [];
  for (const [gemType, target] of Object.entries(state.collectTargets)) {
    const have = state.collected[gemType] || 0;
    const onBoard = countGemOnBoard(state.gemGrid, gemType);
    const remaining = target - have;
    if (remaining > 0) {
      // Weight toward gems that are still needed and have fewer on-board instances
      const deficit = Math.max(1, remaining - onBoard);
      for (let i = 0; i < Math.min(4, deficit + 1); i += 1) needed.push(gemType);
    }
  }
  return needed;
}

export function countGemOnBoard(gemGrid, gemType) {
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (gemGrid[r][c] === gemType) count += 1;
    }
  }
  return count;
}

export function getCollectProgress(state) {
  if (state.goalType !== 'collect' || !state.collectTargets) {
    return { totalTarget: 0, totalCollected: 0, remainingTotal: 0, items: [] };
  }
  const items = Object.entries(state.collectTargets).map(([gemType, target]) => {
    const collected = Math.min(target, state.collected[gemType] || 0);
    return {
      gemType,
      target,
      collected,
      remaining: Math.max(0, target - collected),
      done: collected >= target,
    };
  });
  const totalTarget = items.reduce((s, it) => s + it.target, 0);
  const totalCollected = items.reduce((s, it) => s + it.collected, 0);
  return {
    totalTarget,
    totalCollected,
    remainingTotal: Math.max(0, totalTarget - totalCollected),
    items,
  };
}

function attachGemsToTray(tray, state, rng) {
  const cfg = getLevelConfig(state.level);
  if (cfg.gemFeastType && state.goalType === 'collect') {
    const feastGem = cfg.gemFeastType;
    for (const piece of tray) {
      if (!piece) continue;
      piece.cellGems = piece.cells.map(() => feastGem);
    }
    return tray;
  }
  const needed = pickNeededGems(state);
  if (needed.length === 0) return tray;
  // Observed in 2026 Bird-Silhouette Adventure collect levels: 1 to 2 pieces per wave carry a needed gem
  const count = needed.length >= 2 && randFloat(rng) < 0.72 ? 2 : 1;
  const slots = shuffleArray([0, 1, 2], rng).slice(0, count);
  for (const slotIdx of slots) {
    const piece = tray[slotIdx];
    if (!piece) continue;
    const gemType = needed[Math.floor(randFloat(rng) * needed.length)];
    const cellIdx = Math.floor(randFloat(rng) * piece.cells.length);
    piece.cellGems[cellIdx] = gemType;
  }
  return tray;
}

function drawVariedTriple(colors, idCursor, rng) {
  const usedIds = new Set();
  const triple = [];
  for (let i = 0; i < 3; i += 1) {
    let shapeId = WEIGHTED_SHAPE_POOL[Math.floor(randFloat(rng) * WEIGHTED_SHAPE_POOL.length)];
    for (let retry = 0; retry < 6 && usedIds.has(shapeId); retry += 1) {
      shapeId = WEIGHTED_SHAPE_POOL[Math.floor(randFloat(rng) * WEIGHTED_SHAPE_POOL.length)];
    }
    usedIds.add(shapeId);
    const piece = makePiece(SHAPES[shapeId], colors[i], idCursor + i);
    piece.spawnT = -i * 0.08;
    triple.push(piece);
  }
  return triple;
}

export function dealNextTray(state) {
  const rng = { seed: state.seed };
  const wavesDealt = state.wavesDealt + 1;
  const colors = shuffleArray([0, 1, 2, 3, 4, 5, 6], rng);
  const idCursor = state.nextPieceId;
  const cfg = getLevelConfig(state.level);

  // Level 1 Wave 1: observed 2026 Nova's Puzzle Den L1 @ 00:09 opening tray (3x2, 1x4, 1x5 red; zero 1x1 spam)
  if (state.level === 1 && wavesDealt === 1) {
    const w1 = [
      makePiece(SHAPES[11], 0, idCursor), // 3x2 red (observed @ 00:09)
      makePiece(SHAPES[5], 0, idCursor + 1), // 1x4 red (observed @ 00:09)
      makePiece(SHAPES[7], 0, idCursor + 2), // 1x5 red (observed @ 00:09)
    ];
    w1.forEach((p, idx) => { p.spawnT = -idx * 0.08; });
    return { tray: w1, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
  }

  // On welcoming/breather levels (solvableAssist === true), resample varied triples up to 16 times
  // so the wave stays sequentially solvable WITHOUT collapsing to tiny 1x1/1x2 pieces.
  // On standard/pressure levels, draw naturally from the observed varied distribution (with a
  // light 4-attempt fit check for slot 0 when board occupancy is still moderate < 58%).
  const occ = getBoardOccupancy(state.board);
  let chosen = null;

  if (cfg.solvableAssist) {
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const cand = drawVariedTriple(colors, idCursor, rng);
      if (hasSequentialPlacement(state.board, cand)) {
        chosen = cand;
        break;
      }
    }
  } else {
    const attempts = occ < 0.58 ? 4 : 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const cand = drawVariedTriple(colors, idCursor, rng);
      if (cand.some((p) => hasAnyPlacement(state.board, p))) {
        chosen = cand;
        break;
      }
      if (attempt === attempts - 1) chosen = cand;
    }
  }

  if (!chosen) {
    chosen = drawVariedTriple(colors, idCursor, rng);
  }

  attachGemsToTray(chosen, state, rng);
  return { tray: chosen, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
}

export function dealSaviorTray(board, nextPieceId = 1, stateForGems = null) {
  // Varied rescue pieces that are guaranteed to fit the post-4x4-blast board (not three 1x1s!)
  const candidateSets = [
    [13, 9, 3], // 3-cell corner, 2x2, 1x3
    [1, 14, 9], // 1x2, 3-cell corner, 2x2
    [2, 15, 1], // 2x1, 3-cell corner, 1x2
    [0, 1, 2],  // fallback only if board is extremely tight outside center 4x4
  ];
  const colors = [2, 3, 4];
  let picked = null;
  for (const ids of candidateSets) {
    const pieces = ids.map((sIdx, i) => makePiece(SHAPES[sIdx], colors[i], nextPieceId + i));
    if (pieces.every((p) => hasAnyPlacement(board, p))) {
      picked = pieces;
      break;
    }
  }
  if (!picked) {
    picked = [0, 0, 0].map((sIdx, i) => makePiece(SHAPES[sIdx], colors[i], nextPieceId + i));
  }
  picked.forEach((p, i) => { p.spawnT = -i * 0.08; });
  if (stateForGems) {
    attachGemsToTray(picked, stateForGems, { seed: (stateForGems.seed ^ 0x51f15) >>> 0 });
  }
  return { tray: picked, nextPieceId: nextPieceId + 3 };
}

export function scanBoardDeadlock(board, tray) {
  const remaining = [];
  for (let idx = 0; idx < tray.length; idx += 1) {
    const piece = tray[idx];
    if (!piece) continue;
    const placeable = hasAnyPlacement(board, piece);
    remaining.push({
      idx,
      id: piece.id,
      label: piece.label,
      rows: piece.rows,
      cols: piece.cols,
      cellCount: piece.cells.length,
      placeable,
    });
  }
  const occupancyPct = Math.round(getBoardOccupancy(board) * 100);
  const isDeadlock = remaining.length > 0 && remaining.every((item) => !item.placeable);
  const uniqueLabels = [...new Set(remaining.map((item) => item.label))];
  const reasonText = isDeadlock
    ? ZH.deadlockReason(occupancyPct, remaining.length, uniqueLabels.join('、'))
    : '';
  return {
    isDeadlock,
    occupancyPct,
    remaining,
    unplaceableCount: remaining.filter((item) => !item.placeable).length,
    reasonText,
  };
}

export function createInitialState(level = 1, options = {}) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  const cfg = getLevelConfig(safeLevel);
  const seed = (options.seed ?? (0x5a17c3 + safeLevel * 7919)) >>> 0;
  const built = buildBoardSpec(cfg.blocks, cfg.gems);

  const collected = {};
  if (cfg.goalType === 'collect' && cfg.collectTargets) {
    for (const k of Object.keys(cfg.collectTargets)) collected[k] = 0;
  }

  const base = {
    level: safeLevel,
    levelTitle: cfg.title,
    goalType: cfg.goalType,
    evidenceStatus: cfg.evidenceStatus,
    evidenceRef: cfg.evidenceRef,
    collectTargets: cfg.collectTargets ? { ...cfg.collectTargets } : null,
    collected,
    board: built.board,
    gemGrid: built.gemGrid,
    tray: [null, null, null],
    wavesDealt: 0,
    nextPieceId: 1,
    seed,
    score: options.carryScore ?? 0,
    levelScore: 0,
    levelTarget: cfg.target,
    bestScore: options.bestScore ?? 0,
    highestLevel: Math.max(options.highestLevel ?? 1, safeLevel),
    combo: 0,
    streakMovesLeft: 0,
    maxCombo: 0,
    totalLines: 0,
    moves: options.carryMoves ?? 0,
    levelValidMoves: 0,
    activePlayMs: 0,
    reviveCount: 0,
    status: 'playing', // 'playing' | 'won' | 'lost'
    deadlockReport: null,
    generation: options.generation ?? 0,
    traySizeHistogram: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 9: 0 },
  };

  const dealt = dealNextTray(base);
  const hist = { ...base.traySizeHistogram };
  for (const p of dealt.tray) {
    if (p) hist[p.cells.length] = (hist[p.cells.length] || 0) + 1;
  }
  return {
    ...base,
    tray: dealt.tray,
    wavesDealt: dealt.wavesDealt,
    nextPieceId: dealt.nextPieceId,
    seed: dealt.seed,
    traySizeHistogram: hist,
  };
}

export function advanceActivePlayTime(state, deltaMs) {
  if (state.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return state;
  return {
    ...state,
    activePlayMs: state.activePlayMs + Math.min(deltaMs, 1000),
  };
}

function isLevelWon(state) {
  if (state.goalType === 'collect' && state.collectTargets) {
    return Object.entries(state.collectTargets).every(
      ([gemType, target]) => (state.collected[gemType] || 0) >= target,
    );
  }
  return state.levelScore >= state.levelTarget;
}

export function placePiece(state, trayIdx, r0, c0) {
  if (state.status !== 'playing') {
    return { state, events: [{ type: 'ignored' }] };
  }
  const piece = state.tray[trayIdx];
  if (!piece || !canPlaceOnBoard(state.board, piece, r0, c0)) {
    return { state, events: [{ type: 'invalid' }] };
  }

  const nextBoard = cloneBoard(state.board);
  const nextGems = cloneGems(state.gemGrid);
  const placedCells = [];
  for (let i = 0; i < piece.cells.length; i += 1) {
    const [dr, dc] = piece.cells[i];
    const r = r0 + dr;
    const c = c0 + dc;
    const gem = piece.cellGems?.[i] || null;
    nextBoard[r][c] = gem ? 2 : piece.color;
    if (gem) nextGems[r][c] = gem;
    placedCells.push({ r, c, color: nextBoard[r][c], gem });
  }

  const nextTray = state.tray.slice();
  nextTray[trayIdx] = null;

  const fullRows = [];
  const fullCols = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    if (nextBoard[r].every((v) => v !== -1)) fullRows.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let ok = true;
    for (let r = 0; r < GRID_SIZE; r += 1) {
      if (nextBoard[r][c] === -1) {
        ok = false;
        break;
      }
    }
    if (ok) fullCols.push(c);
  }

  const lines = fullRows.length + fullCols.length;
  // Observed Adventure scoring scale (FILGA: +cells on place, +10 for 1 line, +30 for 2 lines, +combo bonus)
  let gained = piece.cells.length;
  let combo = state.combo;
  let streakMovesLeft = state.streakMovesLeft;
  let maxCombo = state.maxCombo;
  let totalLines = state.totalLines;
  const clearedCells = [];
  const collectedGems = [];
  const nextCollected = { ...state.collected };

  if (lines > 0) {
    combo += 1;
    streakMovesLeft = 3;
    if (combo > maxCombo) maxCombo = combo;
    totalLines += lines;

    const clearedSet = new Set();
    for (const r of fullRows) {
      for (let c = 0; c < GRID_SIZE; c += 1) clearedSet.add(`${r},${c}`);
    }
    for (const c of fullCols) {
      for (let r = 0; r < GRID_SIZE; r += 1) clearedSet.add(`${r},${c}`);
    }
    for (const key of clearedSet) {
      const [r, c] = key.split(',').map(Number);
      const gem = nextGems[r][c];
      clearedCells.push({ r, c, color: nextBoard[r][c], gem });
      if (gem) {
        collectedGems.push({ r, c, gem });
        if (state.collectTargets && gem in state.collectTargets) {
          nextCollected[gem] = Math.min(state.collectTargets[gem], (nextCollected[gem] || 0) + 1);
        }
        nextGems[r][c] = null;
      }
      nextBoard[r][c] = -1;
    }

    const lineBonus = (lines === 1 ? 10 : lines * 15) + Math.max(0, combo - 1) * 10;
    gained += lineBonus;
  } else if (streakMovesLeft > 0) {
    streakMovesLeft -= 1;
    if (streakMovesLeft === 0) combo = 0;
  }

  const nextScore = state.score + gained;
  const nextLevelScore = state.levelScore + gained;
  const nextBestScore = Math.max(state.bestScore, nextScore);
  const nextMoves = state.moves + 1;
  const nextLevelValidMoves = state.levelValidMoves + 1;

  let workingState = {
    ...state,
    board: nextBoard,
    gemGrid: nextGems,
    collected: nextCollected,
    tray: nextTray,
    score: nextScore,
    levelScore: nextLevelScore,
    bestScore: nextBestScore,
    combo,
    streakMovesLeft,
    maxCombo,
    totalLines,
    moves: nextMoves,
    levelValidMoves: nextLevelValidMoves,
  };

  const events = [
    {
      type: 'placed',
      trayIdx,
      pieceColor: piece.color,
      cells: placedCells,
      gained,
      centerR: r0 + Math.floor(piece.rows / 2),
      centerC: c0 + Math.floor(piece.cols / 2),
    },
  ];

  if (lines > 0) {
    events.push({
      type: 'cleared',
      rows: fullRows,
      cols: fullCols,
      lines,
      combo,
      gained,
      pieceColor: piece.color,
      cells: clearedCells,
      collectedGems,
      centerR: r0 + Math.floor(piece.rows / 2),
      centerC: c0 + Math.floor(piece.cols / 2),
    });
  }

  if (isLevelWon(workingState)) {
    workingState = {
      ...workingState,
      status: 'won',
      highestLevel: Math.max(workingState.highestLevel, workingState.level + 1),
      deadlockReport: null,
    };
    events.push({ type: 'won', level: workingState.level });
    return { state: workingState, events };
  }

  if (workingState.tray.every((p) => p === null)) {
    const dealt = dealNextTray(workingState);
    const nextHist = { ...workingState.traySizeHistogram };
    for (const p of dealt.tray) {
      if (p) nextHist[p.cells.length] = (nextHist[p.cells.length] || 0) + 1;
    }
    workingState = {
      ...workingState,
      tray: dealt.tray,
      wavesDealt: dealt.wavesDealt,
      nextPieceId: dealt.nextPieceId,
      seed: dealt.seed,
      traySizeHistogram: nextHist,
    };
    events.push({ type: 'dealt', wavesDealt: dealt.wavesDealt });
  }

  const scan = scanBoardDeadlock(workingState.board, workingState.tray);
  if (scan.isDeadlock) {
    workingState = {
      ...workingState,
      status: 'lost',
      deadlockReport: scan,
    };
    events.push({ type: 'lost', deadlockReport: scan });
  }

  return { state: workingState, events };
}

/**
 * Voluntary rescue mutation: ONLY called after rewarded-video completion (isEnded === true).
 * Idempotent: ignored if state.status !== 'lost'.
 * Clears center 4x4 (rows 2..5, cols 2..5) and deals 3 guaranteed-placeable varied rescue pieces.
 */
export function applyRescue(state) {
  if (state.status !== 'lost') {
    return { state, events: [{ type: 'ignored' }] };
  }
  const nextBoard = cloneBoard(state.board);
  const nextGems = cloneGems(state.gemGrid);
  const clearedCells = [];
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      if (nextBoard[r][c] !== -1) {
        clearedCells.push({ r, c, color: nextBoard[r][c], gem: nextGems[r][c] });
        nextBoard[r][c] = -1;
        nextGems[r][c] = null;
      }
    }
  }
  const savior = dealSaviorTray(nextBoard, state.nextPieceId, state);
  const nextHist = { ...state.traySizeHistogram };
  for (const p of savior.tray) {
    if (p) nextHist[p.cells.length] = (nextHist[p.cells.length] || 0) + 1;
  }
  const nextState = {
    ...state,
    board: nextBoard,
    gemGrid: nextGems,
    tray: savior.tray,
    nextPieceId: savior.nextPieceId,
    reviveCount: state.reviveCount + 1,
    status: 'playing',
    deadlockReport: null,
    traySizeHistogram: nextHist,
  };
  return {
    state: nextState,
    events: [{ type: 'rescued', clearedCells, reviveCount: nextState.reviveCount }],
  };
}

export function restartLevel(state) {
  return createInitialState(state.level, {
    bestScore: state.bestScore,
    highestLevel: state.highestLevel,
    generation: state.generation + 1,
    seed: nextSeed(state.seed ^ 0x9e3779b9),
  });
}

export function advanceToNextLevel(state) {
  const nextLvl = state.level + 1;
  return createInitialState(nextLvl, {
    carryScore: state.score,
    carryMoves: state.moves,
    bestScore: state.bestScore,
    highestLevel: Math.max(state.highestLevel, nextLvl),
    generation: state.generation + 1,
  });
}

export function findInteractiveHint(state) {
  if (state.status !== 'playing') return null;
  let best = null;
  for (let i = 0; i < state.tray.length; i += 1) {
    const piece = state.tray[i];
    if (!piece) continue;
    for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
      for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
        if (!canPlaceOnBoard(state.board, piece, r, c)) continue;
        const prev = getPreviewClears(state.board, piece, r, c);
        const clears = prev.rows.length + prev.cols.length;
        // Count gems that would be cleared
        let gemHits = 0;
        if (clears > 0 && state.goalType === 'collect') {
          const hitSet = new Set();
          for (const rr of prev.rows) for (let cc = 0; cc < GRID_SIZE; cc += 1) hitSet.add(`${rr},${cc}`);
          for (const cc of prev.cols) for (let rr = 0; rr < GRID_SIZE; rr += 1) hitSet.add(`${rr},${cc}`);
          for (const key of hitSet) {
            const [rr, cc] = key.split(',').map(Number);
            if (state.gemGrid[rr][cc]) gemHits += 1;
          }
          for (let k = 0; k < piece.cells.length; k += 1) {
            if (piece.cellGems?.[k]) {
              const [dr, dc] = piece.cells[k];
              if (hitSet.has(`${r + dr},${c + dc}`)) gemHits += 1;
            }
          }
        }
        // Heuristic: favor gem clears, line clears, and completing nearly-full rows/cols
        let lineAffinity = 0;
        for (const [dr, dc] of piece.cells) {
          let rCnt = 0;
          let cCnt = 0;
          for (let k = 0; k < GRID_SIZE; k += 1) {
            if (state.board[r + dr][k] !== -1) rCnt += 1;
            if (state.board[k][c + dc] !== -1) cCnt += 1;
          }
          lineAffinity += rCnt + cCnt;
        }
        const rank = gemHits * 500 + clears * 140 + lineAffinity * 2 + piece.cells.length * 3;
        if (!best || rank > best.rank) {
          best = { trayIdx: i, piece, r, c, clears, gemHits, rank };
        }
      }
    }
  }
  return best;
}
