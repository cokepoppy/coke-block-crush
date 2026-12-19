import { ZH } from './locale-zh.js';

export const GRID_SIZE = 8;
export const BOARD_SIZE = GRID_SIZE;
export const ADVENTURE_TOTAL_LEVELS = 96;

// Exact 7 saturated bevel-facet colors matching iOS Block Blast! v1.9.131
export const PALETTE = Object.freeze([
  { name: 'red', base: '#EE3A3A', top: '#FF7D7D', left: '#FB5757', right: '#C92424', bottom: '#9E1515' },
  { name: 'orange', base: '#FF8419', top: '#FFC06E', left: '#FFA142', right: '#D96106', bottom: '#AE4700' },
  { name: 'yellow', base: '#F5BE20', top: '#FFF08A', left: '#FFD94A', right: '#D49408', bottom: '#A87000' },
  { name: 'green', base: '#2DC43F', top: '#7CF289', left: '#4EDB5F', right: '#1C9A2C', bottom: '#11751E' },
  { name: 'cyan', base: '#20C2F2', top: '#87E7FF', left: '#4ED3FA', right: '#0D96C4', bottom: '#077099' },
  { name: 'blue', base: '#3D6FF5', top: '#8AB0FF', left: '#5C8BFF', right: '#2350CC', bottom: '#163A9E' },
  { name: 'purple', base: '#9A4CF2', top: '#CF9BFF', left: '#B674FF', right: '#7529CF', bottom: '#5718A6' },
]);

export const GEM_STYLES = Object.freeze({
  diamond: { id: 'diamond', name: '蓝钻', fill: '#1EC8FF', light: '#D6F6FF', dark: '#0369A1', tileBase: '#C9A063' },
  pentagon: { id: 'pentagon', name: '橙晶', fill: '#FF8C14', light: '#FFE8B8', dark: '#B44200', tileBase: '#C9A063' },
  star: { id: 'star', name: '金星', fill: '#FACC15', light: '#FEF9C3', dark: '#B45309', tileBase: '#C9A063' },
  ruby: { id: 'ruby', name: '红宝', fill: '#F43F5E', light: '#FFE4E6', dark: '#9F1239', tileBase: '#C9A063' },
  spike: { id: 'spike', name: '紫晶', fill: '#D946EF', light: '#FAE8FF', dark: '#86198F', tileBase: '#C9A063' },
  emerald: { id: 'emerald', name: '绿钻', fill: '#22C55E', light: '#DCFCE7', dark: '#15803D', tileBase: '#C9A063' },
});

// Exact 13-row, 96-cell irregular jigsaw silhouette transcribed pixel-for-pixel
// from iOS App Store Block Blast! v1.9.131_109_B (docs/ios-reference/04-adventure-96-map.jpg).
// 11 columns (0..10), numbered bottom-to-top (row 0 = bottom, row 12 = top), left-to-right 1..96.
export const ADVENTURE_MAP_ROWS = Object.freeze([
  { row: 0, startCol: 0, endCol: 10, startLevel: 1, endLevel: 11 },   // 11 cells
  { row: 1, startCol: 1, endCol: 9, startLevel: 12, endLevel: 20 },   // 9 cells
  { row: 2, startCol: 2, endCol: 9, startLevel: 21, endLevel: 28 },   // 8 cells
  { row: 3, startCol: 3, endCol: 8, startLevel: 29, endLevel: 34 },   // 6 cells
  { row: 4, startCol: 2, endCol: 7, startLevel: 35, endLevel: 40 },   // 6 cells
  { row: 5, startCol: 2, endCol: 8, startLevel: 41, endLevel: 47 },   // 7 cells
  { row: 6, startCol: 2, endCol: 9, startLevel: 48, endLevel: 55 },   // 8 cells
  { row: 7, startCol: 1, endCol: 9, startLevel: 56, endLevel: 64 },   // 9 cells
  { row: 8, startCol: 1, endCol: 8, startLevel: 65, endLevel: 72 },   // 8 cells
  { row: 9, startCol: 1, endCol: 8, startLevel: 73, endLevel: 80 },   // 8 cells
  { row: 10, startCol: 2, endCol: 8, startLevel: 81, endLevel: 87 },  // 7 cells
  { row: 11, startCol: 2, endCol: 7, startLevel: 88, endLevel: 93 },  // 6 cells
  { row: 12, startCol: 4, endCol: 6, startLevel: 94, endLevel: 96 },  // 3 cells
]);

export const ADVENTURE_MAP_CELLS = Object.freeze(
  (() => {
    const cells = [];
    for (const r of ADVENTURE_MAP_ROWS) {
      let lvl = r.startLevel;
      for (let col = r.startCol; col <= r.endCol; col += 1) {
        cells.push(Object.freeze({ level: lvl, row: r.row, col }));
        lvl += 1;
      }
    }
    return cells;
  })(),
);

// 31 polyomino shapes with balanced natural weights (tiny 1x1/1x2 pieces never dominate).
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
  { id: 29, label: '四格折角', cells: [[0, 0], [0, 1], [1, 1], [2, 1]], weight: 6 },
  { id: 30, label: '四格折角', cells: [[0, 0], [0, 1], [1, 0], [2, 0]], weight: 6 },
]);

const CHAR_COLOR = Object.freeze({
  R: 0,
  O: 1,
  Y: 2,
  G: 3,
  C: 4,
  B: 5,
  P: 6,
});

const CHAR_GEM = Object.freeze({
  D: 'diamond',
  N: 'pentagon',
  S: 'star',
  U: 'ruby',
  K: 'spike',
  E: 'emerald',
});

function parsePixelArtBoard(rows) {
  const blocks = [];
  const gems = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const rowStr = rows[r] || '........';
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const ch = rowStr[c] || '.';
      if (ch in CHAR_COLOR) {
        blocks.push([r, c, CHAR_COLOR[ch]]);
      } else if (ch in CHAR_GEM) {
        gems.push([r, c, CHAR_GEM[ch]]);
      }
    }
  }
  return { blocks, gems };
}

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
      board[r][c] = 2; // wooden sand-gold gem crate host marker
      gemGrid[r][c] = gemType;
    }
  }
  return { board, gemGrid };
}

function makeAuthoredLevel({
  level,
  title,
  goalType,
  target,
  collectTargets = null,
  evidenceStatus = 'ios_v1_9_style_authored',
  evidenceRef,
  art,
  solvableAssist = false,
  openingWave = null,
}) {
  const parsed = parsePixelArtBoard(art);
  return Object.freeze({
    level,
    title,
    goalType,
    target,
    collectTargets: collectTargets ? Object.freeze({ ...collectTargets }) : null,
    evidenceStatus,
    evidenceRef,
    unknownCells: Object.freeze([]),
    blocks: Object.freeze(parsed.blocks),
    gems: Object.freeze(parsed.gems),
    solvableAssist,
    openingWave,
  });
}

/**
 * Pinned Target Official Build (block-blast-ios-store-v1):
 * Hungry Studio — Block Blast! Adventure Master (iOS App Store v1.9.131_109_B)
 *
 * Honest Evidence Classification:
 *  - 'screenshot_exact': Directly verified cell-for-cell / pixel-for-pixel from the 6 owner-supplied
 *    real-device iOS screenshots in docs/ios-reference/ (Loading logo 02, Dual-Mode Home 03,
 *    96-Level Jigsaw Silhouette Map 04, L3 Giant Eggplant board + goals + Wave 1 mixed tray 05,
 *    and Classic Mode UI 06).
 *  - 'ios_v1_9_style_authored': L1–L2, L4–L20, and L21–L96 authored to faithfully match the
 *    iOS v1.9.131 full-canvas pixel-art + Wooden Sand-Gold Gem Crate + mixed-material dealing style.
 */
export const PINNED_TARGET_BUILD = Object.freeze({
  product: 'Block Blast! Adventure Master',
  developer: 'Hungry Studio',
  packageId: 'com.block.juggle',
  version: 'v1.9.131_109_B',
  era: 'iOS App Store Real-Device Edition (v1.9.131_109_B)',
  seasonId: 'ios-store-v1.9.131-96-map',
  referenceScreenshots: Object.freeze([
    'docs/ios-reference/01-hungry-studio-splash.jpg',
    'docs/ios-reference/02-block-blast-loading.jpg',
    'docs/ios-reference/03-home-dual-mode.jpg',
    'docs/ios-reference/04-adventure-96-map.jpg',
    'docs/ios-reference/05-adventure-level3-eggplant.jpg',
    'docs/ios-reference/06-classic-mode.jpg',
  ]),
  screenshotExactLevels: Object.freeze([3]),
  authoredStyleLevels: Object.freeze([
    1, 2, 4, 5, 6, 7, 8, 9, 10,
    11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  ]),
});

export const ADVENTURE_LEVELS = Object.freeze([
  // L1: Welcoming Red Apple pixel-art board (clears briskly in ~6-10 moves)
  makeAuthoredLevel({
    level: 1,
    title: '红润苹果',
    goalType: 'collect',
    target: 12,
    collectTargets: { diamond: 12 },
    evidenceStatus: 'ios_v1_9_style_authored',
    evidenceRef: 'iOS v1.9.131 style-authored L1 full-canvas Red Apple pixel art + 6 Wooden Diamond Crates (collect 12)',
    solvableAssist: true,
    art: [
      '....GG..',
      '...G....',
      '..RRRR..',
      '.RRDDRR.',
      '.RDDRDR.',
      '.RRDDRR.',
      '..RRRR..',
      '........',
    ],
  }),

  // L2: Vibrant Golden Crown pixel-art board (clears smoothly in ~8-12 moves)
  makeAuthoredLevel({
    level: 2,
    title: '金耀皇冠',
    goalType: 'collect',
    target: 16,
    collectTargets: { diamond: 8, ruby: 8 },
    evidenceStatus: 'ios_v1_9_style_authored',
    evidenceRef: 'iOS v1.9.131 style-authored L2 Golden Crown pixel art + 8 Wooden Gem Crates (collect D8/U8)',
    solvableAssist: true,
    art: [
      '........',
      '.Y.YY.Y.',
      '.Y.YY.Y.',
      '.YDUUDY.',
      '.YUDDUY.',
      '.YYYYYY.',
      '..OOOO..',
      '........',
    ],
  }),

  // L3: 100% SCREENSHOT-EXACT GIANT EGGPLANT (docs/ios-reference/05-adventure-level3-eggplant.jpg)
  // Exact 4 Green stem + 14 Purple skin + 10 Wooden Gem Crates (4 Blue Diamonds + 6 Orange Pentagons) = 28 cells
  makeAuthoredLevel({
    level: 3,
    title: '紫韵大茄',
    goalType: 'collect',
    target: 50,
    collectTargets: { diamond: 25, pentagon: 25 },
    evidenceStatus: 'screenshot_exact',
    evidenceRef: 'docs/ios-reference/05-adventure-level3-eggplant.jpg (exact 8x8 Giant Eggplant + D25/N25 + Wave 1 mixed tray)',
    solvableAssist: true,
    art: [
      '.....G..',
      '....GGG.',
      '....PPP.',
      '...PNDP.',
      '..PNDNP.',
      '.PNDNP..',
      '.PDNP...',
      '.PPP....',
    ],
    openingWave: Object.freeze([
      // Left: 3x2 J-shape — (0,1),(1,1) Green + (2,0),(2,1) Wooden Crate (pentagon)
      Object.freeze({ shapeId: 22, color: 3, cellGems: Object.freeze([null, null, 'pentagon', 'pentagon']) }),
      // Middle: 3x3 inverted-L — (0,0),(0,1),(2,2) Blue + (0,2) pentagon + (1,2) diamond
      Object.freeze({ shapeId: 20, color: 5, cellGems: Object.freeze([null, null, 'pentagon', 'diamond', null]) }),
      // Right: 3x2 inverted-L — (0,0) pentagon + (0,1) diamond + (1,1),(2,1) Yellow
      Object.freeze({ shapeId: 29, color: 2, cellGems: Object.freeze(['pentagon', 'diamond', null, null]) }),
    ]),
  }),

  // L4: Sweet Strawberry pixel art
  makeAuthoredLevel({
    level: 4,
    title: '甜心草莓',
    goalType: 'collect',
    target: 24,
    collectTargets: { star: 12, pentagon: 12 },
    evidenceRef: 'iOS v1.9.131 style-authored L4 Strawberry pixel art + Wooden Gem Crates (S12/N12)',
    art: [
      '..GGGG..',
      '.GGRRGG.',
      '.RNSNSR.',
      '.RSNNSR.',
      '..RNSR..',
      '..RSSR..',
      '...RR...',
      '........',
    ],
  }),

  // L5: Watermelon Slice pixel art (score challenge)
  makeAuthoredLevel({
    level: 5,
    title: '翡翠西瓜',
    goalType: 'score',
    target: 480,
    evidenceRef: 'iOS v1.9.131 style-authored L5 Watermelon pixel art (score 480)',
    art: [
      '........',
      '...RR...',
      '..RURR..',
      '.RRURRR.',
      '.RURRUR.',
      '.GRRRRG.',
      '.GGGGGG.',
      '........',
    ],
  }),

  // L6: Twin Cherries pixel art
  makeAuthoredLevel({
    level: 6,
    title: '双樱蜜果',
    goalType: 'collect',
    target: 30,
    collectTargets: { ruby: 16, diamond: 14 },
    evidenceRef: 'iOS v1.9.131 style-authored L6 Twin Cherries pixel art (U16/D14)',
    art: [
      '...GG...',
      '..G..G..',
      '.G....G.',
      '.RR..RR.',
      'RUDRRDUR',
      'RDURRUDR',
      '.RR..RR.',
      '........',
    ],
  }),

  // L7: Glowing Heart pixel art
  makeAuthoredLevel({
    level: 7,
    title: '炽热爱心',
    goalType: 'collect',
    target: 34,
    collectTargets: { ruby: 18, star: 16 },
    evidenceRef: 'iOS v1.9.131 style-authored L7 Glowing Heart pixel art (U18/S16)',
    art: [
      '........',
      '.RR..RR.',
      'RUSRRSUR',
      'RSUURUSR',
      '.RURRUR.',
      '..RSSR..',
      '...RR...',
      '........',
    ],
  }),

  // L8: Crystal Butterfly pixel art
  makeAuthoredLevel({
    level: 8,
    title: '幻彩蝴蝶',
    goalType: 'collect',
    target: 32,
    collectTargets: { diamond: 16, spike: 16 },
    evidenceRef: 'iOS v1.9.131 style-authored L8 Butterfly pixel art (D16/K16)',
    art: [
      '.CC..CC.',
      'CDKP PKDC'.replace(' ', ''),
      'CKDYYDKC',
      '..PYYP..',
      '.PKYYKP.',
      '.CD..DC.',
      '..C..C..',
      '........',
    ],
  }),

  // L9: Tropical Pineapple pixel art (score challenge)
  makeAuthoredLevel({
    level: 9,
    title: '热带菠萝',
    goalType: 'score',
    target: 650,
    evidenceRef: 'iOS v1.9.131 style-authored L9 Pineapple pixel art (score 650)',
    art: [
      '..G..G..',
      '..GGGG..',
      '..YYYY..',
      '.YONNOY.',
      '.YNOONY.',
      '.YONNOY.',
      '..OOOO..',
      '........',
    ],
  }),

  // L10: Champion Trophy pixel art
  makeAuthoredLevel({
    level: 10,
    title: '荣耀奖杯',
    goalType: 'collect',
    target: 42,
    collectTargets: { star: 14, diamond: 14, pentagon: 14 },
    evidenceRef: 'iOS v1.9.131 style-authored L10 Champion Trophy pixel art (S14/D14/N14)',
    art: [
      '.YYYYYY.',
      'Y.SDNS.Y',
      'Y.NDSN.Y',
      '..YSSY..',
      '...YY...',
      '...OO...',
      '..OOOO..',
      '........',
    ],
  }),

  // L11: Fairy Mushroom pixel art
  makeAuthoredLevel({
    level: 11,
    title: '童话蘑菇',
    goalType: 'collect',
    target: 38,
    collectTargets: { ruby: 20, star: 18 },
    evidenceRef: 'iOS v1.9.131 style-authored L11 Mushroom pixel art (U20/S18)',
    art: [
      '..RRRR..',
      '.RUSURR.',
      '.URRRUS.',
      '.RRRRRR.',
      '..YSSY..',
      '..YUUY..',
      '..YYYY..',
      '........',
    ],
  }),

  // L12: Deep-Sea Tropical Fish pixel art
  makeAuthoredLevel({
    level: 12,
    title: '深海小鱼',
    goalType: 'collect',
    target: 40,
    collectTargets: { diamond: 20, pentagon: 20 },
    evidenceRef: 'iOS v1.9.131 style-authored L12 Tropical Fish pixel art (D20/N20)',
    art: [
      '........',
      '...CC...',
      'O.CDNC..',
      'OOCDNDC.',
      'OOCNDNC.',
      'O.CNDC..',
      '...CC...',
      '........',
    ],
  }),

  // L13: Sky Rocket pixel art (score challenge)
  makeAuthoredLevel({
    level: 13,
    title: '冲天火箭',
    goalType: 'score',
    target: 820,
    evidenceRef: 'iOS v1.9.131 style-authored L13 Sky Rocket pixel art (score 820)',
    art: [
      '...RR...',
      '..RRRR..',
      '..CDDC..',
      '..CGGC..',
      '.BCCBBC.',
      '.B.OO.B.',
      '...YY...',
      '........',
    ],
  }),

  // L14: Rubber Duck pixel art
  makeAuthoredLevel({
    level: 14,
    title: '萌趣小鸭',
    goalType: 'collect',
    target: 42,
    collectTargets: { star: 22, pentagon: 20 },
    evidenceRef: 'iOS v1.9.131 style-authored L14 Rubber Duck pixel art (S22/N20)',
    art: [
      '..YYY...',
      '.YYBYY..',
      'OOYYY...',
      '..YNSYY.',
      '.YSNNSY.',
      '.YNSNSY.',
      '..YYYY..',
      '........',
    ],
  }),

  // L15: Radiant Five-Point Star pixel art
  makeAuthoredLevel({
    level: 15,
    title: '闪耀五星',
    goalType: 'collect',
    target: 48,
    collectTargets: { star: 16, diamond: 16, ruby: 16 },
    evidenceRef: 'iOS v1.9.131 style-authored L15 Big Star pixel art (S16/D16/U16)',
    art: [
      '...YY...',
      '...YY...',
      '.YYSDYY.',
      'YYDUUSYY',
      '..YSSY..',
      '.YY..YY.',
      '.Y....Y.',
      '........',
    ],
  }),

  // L16: Fantasy Castle pixel art
  makeAuthoredLevel({
    level: 16,
    title: '奇幻城堡',
    goalType: 'collect',
    target: 52,
    collectTargets: { spike: 18, diamond: 18, emerald: 16 },
    evidenceRef: 'iOS v1.9.131 style-authored L16 Castle pixel art (K18/D18/E16)',
    art: [
      '.P.PP.P.',
      '.PPPPPP.',
      '.PKDDKP.',
      '.PDEEDP.',
      '.PKEEKP.',
      '.PP..PP.',
      '.BB..BB.',
      '........',
    ],
  }),

  // L17: Gem Vault Chest pixel art (score challenge)
  makeAuthoredLevel({
    level: 17,
    title: '宝石秘匣',
    goalType: 'score',
    target: 980,
    evidenceRef: 'iOS v1.9.131 style-authored L17 Gem Vault pixel art (score 980)',
    art: [
      '........',
      '.OOOOOO.',
      'OYDUUDYO',
      'OYYYYYYO',
      'OOSDDSOO',
      'OORUUROO',
      '.OOOOOO.',
      '........',
    ],
  }),

  // L18: Seven-Color Rainbow Arch pixel art
  makeAuthoredLevel({
    level: 18,
    title: '七彩虹桥',
    goalType: 'collect',
    target: 54,
    collectTargets: { diamond: 18, emerald: 18, star: 18 },
    evidenceRef: 'iOS v1.9.131 style-authored L18 Rainbow Arch pixel art (D18/E18/S18)',
    art: [
      '..RRRR..',
      '.ROOOOR.',
      'ROYSSYOR',
      'ROGEGGOR',
      'RD.EE.DR',
      'RC.DD.CR',
      '........',
      '........',
    ],
  }),

  // L19: Night Owl pixel art
  makeAuthoredLevel({
    level: 19,
    title: '夜空枭羽',
    goalType: 'collect',
    target: 58,
    collectTargets: { spike: 20, star: 20, pentagon: 18 },
    evidenceRef: 'iOS v1.9.131 style-authored L19 Night Owl pixel art (K20/S20/N18)',
    art: [
      '.P....P.',
      '.PPPPPP.',
      '.PSNPSP.',
      '.PPNNPP.',
      '.PKSSKP.',
      '..PNNP..',
      '..O..O..',
      '........',
    ],
  }),

  // L20: Diamond Chalice pixel art
  makeAuthoredLevel({
    level: 20,
    title: '钻石圣杯',
    goalType: 'collect',
    target: 62,
    collectTargets: { diamond: 22, ruby: 20, emerald: 20 },
    evidenceRef: 'iOS v1.9.131 style-authored L20 Diamond Chalice pixel art (D22/U20/E20)',
    art: [
      '.CCCCCC.',
      '.CDUUDC.',
      '.CEUDDC.',
      '..CEEC..',
      '...BB...',
      '..BBBB..',
      '.BBBBBB.',
      '........',
    ],
  }),
]);

// Procedural continuation for L21..L96 reusing and remixing the 20 pixel-art templates
// with rotated palettes and gem combinations so all 96 map levels are rich and playable.
const GEM_ROTATION = ['diamond', 'pentagon', 'star', 'ruby', 'spike', 'emerald'];
const EXTRA_TITLES = [
  '星辉秘境', '翡翠迷宫', '赤焰试炼', '极光之境', '紫晶回廊', '碧海遗珠',
  '鎏金圣殿', '霓虹拼图', '苍穹跃动', '幻彩工坊', '宝石奇旅', '王者之路',
];

export function getLevelConfig(level) {
  const safeLevel = Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Math.floor(Number(level) || 1)));
  if (safeLevel <= ADVENTURE_LEVELS.length) {
    return ADVENTURE_LEVELS[safeLevel - 1];
  }
  const template = ADVENTURE_LEVELS[(safeLevel - 1) % ADVENTURE_LEVELS.length];
  const tier = Math.floor((safeLevel - 1) / ADVENTURE_LEVELS.length);
  const colorShift = (safeLevel * 2) % PALETTE.length;
  const gemShift = safeLevel % GEM_ROTATION.length;
  const mapGem = (g) => {
    const idx = GEM_ROTATION.indexOf(g);
    return GEM_ROTATION[(Math.max(0, idx) + gemShift) % GEM_ROTATION.length];
  };

  const blocks = template.blocks.map(([r, c, col]) => [r, c, (col + colorShift) % PALETTE.length]);
  const gems = template.gems.map(([r, c, g]) => [r, c, mapGem(g)]);
  const title = EXTRA_TITLES[(safeLevel - 21) % EXTRA_TITLES.length];

  if (template.goalType === 'score') {
    const target = template.target + tier * 240;
    return {
      level: safeLevel,
      title,
      goalType: 'score',
      target,
      collectTargets: null,
      evidenceStatus: 'ios_v1_9_style_authored',
      evidenceRef: `iOS v1.9.131 style-authored L${safeLevel} remixed pixel-art score challenge`,
      unknownCells: [],
      blocks,
      gems,
      solvableAssist: false,
      openingWave: null,
    };
  }

  const collectTargets = {};
  let total = 0;
  for (const [g, count] of Object.entries(template.collectTargets || { diamond: 18, pentagon: 18 })) {
    const mapped = mapGem(g);
    const nextCount = Math.min(36, count + tier * 4);
    collectTargets[mapped] = (collectTargets[mapped] || 0) + nextCount;
    total += nextCount;
  }
  return {
    level: safeLevel,
    title,
    goalType: 'collect',
    target: total,
    collectTargets,
    evidenceStatus: 'ios_v1_9_style_authored',
    evidenceRef: `iOS v1.9.131 style-authored L${safeLevel} remixed pixel-art gem challenge`,
    unknownCells: [],
    blocks,
    gems,
    solvableAssist: false,
    openingWave: null,
  };
}

const WEIGHTED_SHAPE_POOL = (() => {
  const pool = [];
  for (const s of SHAPES) {
    for (let i = 0; i < s.weight; i += 1) pool.push(s.id);
  }
  return pool;
})();

function nextSeed(seed) {
  return (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
}

function randFloat(rng) {
  rng.seed = nextSeed(rng.seed);
  return (rng.seed >>> 0) / 4294967296;
}

function shuffleArray(items, rng) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randFloat(rng) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function makePiece(shape, color, id, cellGems = null, cellColors = null) {
  const rows = Math.max(...shape.cells.map(([r]) => r)) + 1;
  const cols = Math.max(...shape.cells.map(([, c]) => c)) + 1;
  return {
    id,
    shapeId: shape.id,
    label: shape.label,
    cells: shape.cells.map(([r, c]) => [r, c]),
    color,
    cellColors: Array.isArray(cellColors)
      ? cellColors.slice(0, shape.cells.length)
      : shape.cells.map(() => color),
    cellGems: Array.isArray(cellGems)
      ? cellGems.slice(0, shape.cells.length)
      : shape.cells.map(() => null),
    rows,
    cols,
    spawnT: 0,
  };
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function cloneGems(gemGrid) {
  return gemGrid.map((row) => row.slice());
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

export function getPreviewClears(board, piece, r0, c0) {
  if (!canPlaceOnBoard(board, piece, r0, c0)) return { rows: [], cols: [] };
  const temp = cloneBoard(board);
  for (let i = 0; i < piece.cells.length; i += 1) {
    const [dr, dc] = piece.cells[i];
    const gem = piece.cellGems?.[i] || null;
    temp[r0 + dr][c0 + dc] = gem ? 2 : (piece.cellColors?.[i] ?? piece.color);
  }
  const rows = [];
  const cols = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    if (temp[r].every((v) => v !== -1)) rows.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let ok = true;
    for (let r = 0; r < GRID_SIZE; r += 1) {
      if (temp[r][c] === -1) {
        ok = false;
        break;
      }
    }
    if (ok) cols.push(c);
  }
  return { rows, cols };
}

function simulatePlacement(board, piece, r0, c0) {
  const next = cloneBoard(board);
  for (let i = 0; i < piece.cells.length; i += 1) {
    const [dr, dc] = piece.cells[i];
    next[r0 + dr][c0 + dc] = piece.cellColors?.[i] ?? piece.color;
  }
  const fullRows = [];
  const fullCols = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    if (next[r].every((v) => v !== -1)) fullRows.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let ok = true;
    for (let r = 0; r < GRID_SIZE; r += 1) {
      if (next[r][c] === -1) {
        ok = false;
        break;
      }
    }
    if (ok) fullCols.push(c);
  }
  for (const r of fullRows) {
    for (let c = 0; c < GRID_SIZE; c += 1) next[r][c] = -1;
  }
  for (const c of fullCols) {
    for (let r = 0; r < GRID_SIZE; r += 1) next[r][c] = -1;
  }
  return next;
}

function hasSequentialPlacement(board, pieces) {
  const active = pieces.filter(Boolean);
  if (active.length === 0) return true;
  for (let i = 0; i < active.length; i += 1) {
    const piece = active[i];
    const rest = active.filter((_, idx) => idx !== i);
    for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
      for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
        if (!canPlaceOnBoard(board, piece, r, c)) continue;
        if (rest.length === 0) return true;
        const nextBoard = simulatePlacement(board, piece, r, c);
        if (hasSequentialPlacement(nextBoard, rest)) return true;
      }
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

function pickNeededGems(state) {
  if (state.mode === 'classic' || state.goalType !== 'collect' || !state.collectTargets) return [];
  const needed = [];
  for (const [gemType, target] of Object.entries(state.collectTargets)) {
    const remaining = Math.max(0, target - (state.collected[gemType] || 0));
    if (remaining > 0) {
      needed.push({ gemType, remaining });
    }
  }
  needed.sort((a, b) => b.remaining - a.remaining);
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
  if (state.mode === 'classic' || state.goalType !== 'collect' || !state.collectTargets) {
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

/**
 * Mixed-material dealing matching iOS Block Blast! v1.9.131 (Screenshot 5):
 * On collect levels, multiple tray pieces naturally combine normal colored blocks
 * with 1–2 Wooden Sand-Gold Gem Crates carrying needed target gems.
 */
function attachGemsToTray(tray, state, rng) {
  if (state.mode === 'classic' || state.goalType !== 'collect') return tray;
  const needed = pickNeededGems(state);
  if (needed.length === 0) return tray;

  const remainingTotal = needed.reduce((s, it) => s + it.remaining, 0);
  // Deal 2–3 mixed-material pieces when remaining target is substantial (just like Screenshot 5!)
  const pieceCount = remainingTotal >= 20 ? 3 : (remainingTotal >= 8 ? 2 : 1);
  const slots = shuffleArray([0, 1, 2], rng).slice(0, pieceCount);

  for (let sIdx = 0; sIdx < slots.length; sIdx += 1) {
    const piece = tray[slots[sIdx]];
    if (!piece) continue;
    const len = piece.cells.length;
    const maxCrates = len >= 4 && remainingTotal >= 14 ? 2 : 1;
    const crateCount = Math.min(len, maxCrates);
    const cellIndices = shuffleArray(Array.from({ length: len }, (_, i) => i), rng).slice(0, crateCount);
    for (let k = 0; k < cellIndices.length; k += 1) {
      // Pick needed gem type, alternating across needed types so all goals stay balanced
      const pick = needed[(sIdx + k) % needed.length];
      piece.cellGems[cellIndices[k]] = pick.gemType;
    }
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
  const isClassic = state.mode === 'classic';
  const cfg = isClassic ? null : getLevelConfig(state.level);

  // Exact Screenshot 5 opening mixed-material wave for Level 3 (or any level with openingWave)
  if (!isClassic && wavesDealt === 1 && Array.isArray(cfg?.openingWave) && cfg.openingWave.length === 3) {
    const w1 = cfg.openingWave.map((spec, idx) => {
      const piece = makePiece(SHAPES[spec.shapeId], spec.color, idCursor + idx, spec.cellGems, spec.cellColors);
      piece.spawnT = -idx * 0.08;
      return piece;
    });
    return { tray: w1, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
  }

  const occ = getBoardOccupancy(state.board);
  let chosen = null;

  if (!isClassic && cfg?.solvableAssist) {
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const cand = drawVariedTriple(colors, idCursor, rng);
      if (hasSequentialPlacement(state.board, cand)) {
        chosen = cand;
        break;
      }
    }
  } else {
    const attempts = wavesDealt === 1 ? 18 : (occ < 0.58 ? 4 : 1);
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

  if (!isClassic) {
    attachGemsToTray(chosen, state, rng);
  }
  return { tray: chosen, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
}

export function dealSaviorTray(board, nextPieceId = 1, stateForGems = null) {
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
  if (stateForGems && stateForGems.mode !== 'classic') {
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
  const safeLevel = Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Math.floor(Number(level) || 1)));
  const cfg = getLevelConfig(safeLevel);
  const seed = (options.seed ?? (0x5a17c3 + safeLevel * 7919)) >>> 0;
  const built = buildBoardSpec(cfg.blocks, cfg.gems);

  const collected = {};
  if (cfg.goalType === 'collect' && cfg.collectTargets) {
    for (const k of Object.keys(cfg.collectTargets)) collected[k] = 0;
  }

  const base = {
    mode: 'adventure',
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

export function createClassicState(options = {}) {
  const seed = (options.seed ?? (0x2026c1a5 + (options.generation || 0) * 65537)) >>> 0;
  const built = buildBoardSpec([], []);
  const base = {
    mode: 'classic',
    level: 0,
    levelTitle: ZH.classicMode,
    goalType: 'endless',
    evidenceStatus: 'screenshot_exact',
    evidenceRef: 'docs/ios-reference/06-classic-mode.jpg (Classic Endless 8x8 clean start)',
    collectTargets: null,
    collected: {},
    board: built.board,
    gemGrid: built.gemGrid,
    tray: [null, null, null],
    wavesDealt: 0,
    nextPieceId: 1,
    seed,
    score: 0,
    levelScore: 0,
    levelTarget: 0,
    bestScore: Math.max(0, Number(options.bestScore) || 0),
    highestLevel: Math.max(1, Number(options.highestLevel) || 1),
    combo: 0,
    streakMovesLeft: 0,
    maxCombo: 0,
    totalLines: 0,
    moves: 0,
    levelValidMoves: 0,
    activePlayMs: 0,
    reviveCount: 0,
    status: 'playing',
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
  if (state.mode === 'classic' || state.goalType === 'endless') return false;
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
    const cellColor = piece.cellColors?.[i] ?? piece.color;
    nextBoard[r][c] = gem ? 2 : cellColor;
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
      highestLevel: Math.min(ADVENTURE_TOTAL_LEVELS, Math.max(workingState.highestLevel, workingState.level + 1)),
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

export function restartClassic(state) {
  return createClassicState({
    bestScore: Math.max(state.bestScore || 0, state.score || 0),
    highestLevel: state.highestLevel || 1,
    generation: (state.generation || 0) + 1,
    seed: nextSeed((state.seed || 0x2026c1a5) ^ 0x9e3779b9),
  });
}

export function restartLevel(state) {
  if (state.mode === 'classic') return restartClassic(state);
  return createInitialState(state.level, {
    bestScore: state.bestScore,
    highestLevel: state.highestLevel,
    generation: state.generation + 1,
    seed: nextSeed(state.seed ^ 0x9e3779b9),
  });
}

export function advanceToNextLevel(state) {
  const nextLvl = Math.min(ADVENTURE_TOTAL_LEVELS, state.level + 1);
  return createInitialState(nextLvl, {
    carryScore: state.score,
    carryMoves: state.moves,
    bestScore: state.bestScore,
    highestLevel: Math.min(ADVENTURE_TOTAL_LEVELS, Math.max(state.highestLevel, nextLvl)),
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
