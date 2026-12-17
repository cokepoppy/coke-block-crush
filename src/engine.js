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

// Exact 29 valid shapes from accepted GameCity #01, with Chinese labels for truthful failure display
export const SHAPES = Object.freeze([
  { id: 0, label: '单格', cells: [[0, 0]], weight: 5 },
  { id: 1, label: '横二格', cells: [[0, 0], [0, 1]], weight: 9 },
  { id: 2, label: '竖二格', cells: [[0, 0], [1, 0]], weight: 9 },
  { id: 3, label: '横三格', cells: [[0, 0], [0, 1], [0, 2]], weight: 10 },
  { id: 4, label: '竖三格', cells: [[0, 0], [1, 0], [2, 0]], weight: 10 },
  { id: 5, label: '横四格', cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 7 },
  { id: 6, label: '竖四格', cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 7 },
  { id: 7, label: '横五格', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], weight: 4 },
  { id: 8, label: '竖五格', cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], weight: 4 },
  { id: 9, label: '二乘二方块', cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 12 },
  { id: 10, label: '二乘三矩形', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], weight: 5 },
  { id: 11, label: '三乘二矩形', cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], weight: 5 },
  { id: 12, label: '三乘三大块', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 4 },
  { id: 13, label: '三格折角', cells: [[0, 0], [1, 0], [1, 1]], weight: 9 },
  { id: 14, label: '三格折角', cells: [[0, 1], [1, 0], [1, 1]], weight: 9 },
  { id: 15, label: '三格折角', cells: [[0, 0], [0, 1], [1, 0]], weight: 9 },
  { id: 16, label: '三格折角', cells: [[0, 0], [0, 1], [1, 1]], weight: 9 },
  { id: 17, label: '五格大折角', cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], weight: 3 },
  { id: 18, label: '五格大折角', cells: [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 3 },
  { id: 19, label: '五格大折角', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], weight: 3 },
  { id: 20, label: '五格大折角', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], weight: 3 },
  { id: 21, label: '四格折角', cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 6 },
  { id: 22, label: '四格折角', cells: [[0, 1], [1, 1], [2, 1], [2, 0]], weight: 6 },
  { id: 23, label: '四格折角', cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 6 },
  { id: 24, label: '四格折角', cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 6 },
  { id: 25, label: '丁字方块', cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 6 },
  { id: 26, label: '倒丁字方块', cells: [[1, 0], [1, 1], [1, 2], [0, 1]], weight: 6 },
  { id: 27, label: '曲折方块', cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 5 },
  { id: 28, label: '曲折方块', cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 5 },
]);

// Progressive level ladder with distinct readable goals and gentle ramp
export const LEVEL_CONFIGS = Object.freeze([
  { level: 1, title: '新手连消', target: 600, largeWeightScale: 0.0, mediumWeightScale: 1.0, openingFill: 39 },
  { level: 2, title: '畅快进阶', target: 1100, largeWeightScale: 0.45, mediumWeightScale: 1.0, openingFill: 25 },
  { level: 3, title: '节奏布局', target: 1650, largeWeightScale: 0.75, mediumWeightScale: 1.1, openingFill: 22 },
  { level: 4, title: '技巧挑战', target: 2300, largeWeightScale: 1.0, mediumWeightScale: 1.15, openingFill: 24 },
  { level: 5, title: '空间大师', target: 3000, largeWeightScale: 1.2, mediumWeightScale: 1.2, openingFill: 26 },
  { level: 6, title: '巅峰消除', target: 3800, largeWeightScale: 1.35, mediumWeightScale: 1.25, openingFill: 27 },
]);

export const LEVEL_TARGETS = Object.freeze(LEVEL_CONFIGS.map((cfg) => cfg.target));

// Protection floor: at least first 18 valid placements OR 30 seconds of active play (whichever comes later).
export const PROTECTED_MIN_MOVES = 18;
export const PROTECTED_ACTIVE_MS = 30000;
export const LEVEL2_MIN_PROTECTED_MOVES = PROTECTED_MIN_MOVES;
export const LEVEL2_FULL_PROTECTED_MOVES = PROTECTED_MIN_MOVES;
export const LEVEL2_PROTECTED_ACTIVE_MS = PROTECTED_ACTIVE_MS;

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
  if (safeLevel <= LEVEL_CONFIGS.length) {
    return LEVEL_CONFIGS[safeLevel - 1];
  }
  const extra = safeLevel - LEVEL_CONFIGS.length;
  return {
    level: safeLevel,
    title: '无尽挑战',
    target: LEVEL_CONFIGS[LEVEL_CONFIGS.length - 1].target + extra * 850,
    largeWeightScale: Math.min(1.65, 1.35 + extra * 0.1),
    mediumWeightScale: 1.25,
    openingFill: Math.min(28, 26 + Math.floor(extra / 2)),
  };
}

export function targetForLevel(level) {
  return getLevelConfig(level).target;
}

export function cloneBoard(src) {
  return src.map((row) => row.slice());
}

// Level 1 opening: GameCity #01 proven commercial opening (Move 1 Cross-Clear, Move 2 Row Clear Combo x2)
export function seedLevel1Board() {
  return [
    [1, -1, 2, 3, -1, 4, 5, -1],
    [-1, 3, 4, 5, 6, -1, 1, 2],
    [4, 5, 6, -1, 1, 2, 3, 4],
    [2, -1, 1, 6, 2, -1, 4, 5],
    [5, -1, -1, 3, -1, 1, 2, -1],
    [1, -1, -1, 4, 5, 6, 2, 3],
    [-1, 2, 3, 1, -1, -1, -1, 6],
    [3, 4, -1, 2, 5, -1, 1, -1],
  ];
}

// Level 2 opening: ~39% occupancy with an inviting Row 3 & Col 4 immediate cross-clear at (3,4)
export function seedLevel2Board() {
  return [
    [-1, 2, -1, -1, 5, -1, 1, -1],
    [3, -1, -1, -1, 2, 6, -1, -1],
    [-1, 1, -1, 6, 3, -1, -1, -1],
    [5, 4, 2, 1, -1, 3, 6, 0],
    [-1, -1, 3, -1, 4, -1, -1, 2],
    [-1, 2, -1, -1, 1, -1, 5, -1],
    [-1, -1, 4, -1, 0, 2, -1, -1],
    [1, -1, -1, 2, 6, -1, -1, -1],
  ];
}

// Level 3+ deterministic varied opening (~34-42% occupancy) with clean open lanes
export function seedHigherLevelBoard(level, rng) {
  const cfg = getLevelConfig(level);
  const board = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(-1));
  const targetFilled = cfg.openingFill;
  let filled = 0;
  let guard = 0;
  while (filled < targetFilled && guard < 360) {
    guard += 1;
    const r = Math.floor(randFloat(rng) * GRID_SIZE);
    const c = Math.floor(randFloat(rng) * GRID_SIZE);
    if (board[r][c] !== -1) continue;
    // Keep rows and cols from starting overly crowded
    const rowCount = board[r].filter((v) => v !== -1).length;
    let colCount = 0;
    for (let rr = 0; rr < GRID_SIZE; rr += 1) if (board[rr][c] !== -1) colCount += 1;
    if (rowCount >= 5 || colCount >= 5) continue;
    board[r][c] = Math.floor(randFloat(rng) * PALETTE.length);
    filled += 1;
  }
  return board;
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

export function makePiece(shapeDef, colorIdx, id) {
  const norm = normalizeShape(shapeDef.cells);
  return {
    id,
    shapeId: shapeDef.id,
    label: shapeDef.label,
    cells: norm.cells,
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

function evaluateMaxLineFill(testBoard) {
  let best = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    let cnt = 0;
    for (let c = 0; c < GRID_SIZE; c += 1) if (testBoard[r][c] !== -1) cnt += 1;
    if (cnt > best) best = cnt;
  }
  for (let c = 0; c < GRID_SIZE; c += 1) {
    let cnt = 0;
    for (let r = 0; r < GRID_SIZE; r += 1) if (testBoard[r][c] !== -1) cnt += 1;
    if (cnt > best) best = cnt;
  }
  return best;
}

function findBestFriendlyPlacement(simBoard, piece, preferClear) {
  let best = null;
  for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
    for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
      if (!canPlaceOnBoard(simBoard, piece, r, c)) continue;
      const sim = simulatePlacement(simBoard, piece, r, c);
      const maxFill = evaluateMaxLineFill(sim.board);
      const rank = preferClear
        ? (sim.clears >= 2 ? 1100 : sim.clears === 1 ? 1000 : maxFill * 16 + piece.cells.length * 4)
        : ((sim.clears > 0 ? 480 : 180) + maxFill * 14 + piece.cells.length * 6);
      if (!best || rank > best.rank) {
        best = { r, c, clears: sim.clears, board: sim.board, rank };
      }
    }
  }
  return best;
}

/**
 * Determines whether the current level is still inside its fair protection window:
 * - Level 1: ALWAYS protected (generous tutorial, zero engineered deadlocks).
 * - Level 2+: Protected for at least the first 18 valid placements OR 30 seconds
 *   of active play (whichever comes later).
 */
export function isChokepointProtected(state) {
  if (state.level <= 1) return true;
  return state.levelValidMoves < PROTECTED_MIN_MOVES || state.activePlayMs < PROTECTED_ACTIVE_MS;
}

function countPlacements(board, piece, cap = 6) {
  if (!piece) return 0;
  let count = 0;
  for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
    for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
      if (canPlaceOnBoard(board, piece, r, c)) {
        count += 1;
        if (count >= cap) return count;
      }
    }
  }
  return count;
}

function dealFriendlyWave(board, colors, nextPieceId, rng, level) {
  const occ = getBoardOccupancy(board);
  const compactPool = [1, 2, 3, 4, 9, 13, 14, 15, 16, 0];
  const helperPool = occ >= 0.48
    ? [0, 1, 2, 3, 4, 13, 14, 15, 16, 9]
    : [3, 4, 1, 2, 0, 9, 13, 14, 15, 16, 5, 6];
  const slotPool = occ >= 0.45
    ? compactPool
    : level <= 1
      ? [3, 4, 1, 2, 9, 13, 14, 15, 16, 0]
      : [9, 13, 14, 15, 16, 3, 4, 1, 2, 21, 22, 23, 24, 0];
  const minRoom = occ >= 0.50 ? 4 : 3;
  const usedShapeIdx = new Set();
  const chosen = [];
  let simBoard = cloneBoard(board);
  let idCursor = nextPieceId;

  // Slot 0: prioritize a helpful clearing or roomy piece
  let slot0Pick = null;
  for (const sIdx of helperPool) {
    const cand = makePiece(SHAPES[sIdx], colors[0], idCursor);
    const room = countPlacements(board, cand, 5);
    if (room === 0 || !hasAnyPlacement(simBoard, cand)) continue;
    const evalRes = findBestFriendlyPlacement(simBoard, cand, true);
    if (!evalRes) continue;
    const score = evalRes.rank + Math.min(room, 5) * 45;
    if (!slot0Pick || score > slot0Pick.score) {
      slot0Pick = { sIdx, piece: cand, evalRes, score };
    }
  }
  if (slot0Pick) {
    usedShapeIdx.add(slot0Pick.sIdx);
    simBoard = slot0Pick.evalRes.board;
    chosen.push(slot0Pick.piece);
  } else {
    chosen.push(makePiece(SHAPES[0], colors[0], idCursor));
  }
  idCursor += 1;

  // Slots 1 & 2: roomy, agile pieces that stay placeable even under casual/suboptimal play
  for (let slot = 1; slot < 3; slot += 1) {
    const ordered = shuffleArray(slotPool, rng)
      .filter((idx) => !usedShapeIdx.has(idx))
      .concat([1, 2, 0]);
    let bestPick = null;
    for (const sIdx of ordered) {
      const cand = makePiece(SHAPES[sIdx], colors[slot], idCursor);
      const room = countPlacements(board, cand, 6);
      if (room === 0 || !hasAnyPlacement(simBoard, cand)) continue;
      if (occ >= 0.45 && cand.cells.length > 3 && room < minRoom) continue;
      const evalRes = findBestFriendlyPlacement(simBoard, cand, slot === 1);
      if (!evalRes) continue;
      const score = evalRes.rank + Math.min(room, 6) * 65 - (occ >= 0.50 ? cand.cells.length * 40 : 0);
      if (!bestPick || score > bestPick.score) {
        bestPick = { sIdx, piece: cand, evalRes, score, room };
      }
      if (room >= minRoom && (evalRes.clears > 0 || (cand.cells.length >= 1 && cand.cells.length <= 3))) break;
    }
    if (bestPick) {
      usedShapeIdx.add(bestPick.sIdx);
      simBoard = bestPick.evalRes.board;
      chosen.push(bestPick.piece);
    } else {
      chosen.push(makePiece(SHAPES[0], colors[slot], idCursor));
    }
    idCursor += 1;
  }

  chosen.forEach((p, idx) => { p.spawnT = -idx * 0.08; });
  return { tray: chosen, nextPieceId: idCursor };
}

function dealFairLevelWave(board, colors, nextPieceId, rng, level) {
  // Fair, natural level-tuned shape distribution after the protection window.
  // Never engineers a squeeze trap or fakes a deadlock; deadlocks arise only when
  // the live board genuinely runs out of legal placements.
  const cfg = getLevelConfig(level);
  const weightedPool = [];
  for (const s of SHAPES) {
    const size = s.cells.length;
    let mult = 1;
    if (size >= 5) mult = cfg.largeWeightScale;
    else if (size === 4) mult = cfg.mediumWeightScale;
    const count = Math.round(s.weight * mult);
    for (let k = 0; k < count; k += 1) weightedPool.push(s.id);
  }
  const pool = weightedPool.length > 0 ? weightedPool : [0, 1, 2, 3, 4, 9];
  const next = [];
  let idCursor = nextPieceId;

  for (let i = 0; i < 3; i += 1) {
    let picked = null;
    const attempts = i === 0 ? 10 : 4;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const sIdx = pool[Math.floor(randFloat(rng) * pool.length)];
      const cand = makePiece(SHAPES[sIdx], colors[i], idCursor);
      if (hasAnyPlacement(board, cand)) {
        picked = cand;
        break;
      }
      if (attempt === attempts - 1) picked = cand;
    }
    if (!picked) {
      const fallbackIdx = pool[Math.floor(randFloat(rng) * pool.length)];
      picked = makePiece(SHAPES[fallbackIdx], colors[i], idCursor);
    }
    picked.spawnT = -i * 0.08;
    next.push(picked);
    idCursor += 1;
  }
  return { tray: next, nextPieceId: idCursor };
}

export function dealSaviorTray(board, nextPieceId = 1) {
  const saviorIndices = [0, 1, 2, 9, 13, 14, 15, 16];
  const colors = [2, 3, 4];
  const next = [];
  let idCursor = nextPieceId;
  for (let i = 0; i < 3; i += 1) {
    let picked = null;
    for (const idx of saviorIndices) {
      const cand = makePiece(SHAPES[idx], colors[i], idCursor);
      if (hasAnyPlacement(board, cand)) {
        picked = cand;
        if ((i === 0 && idx === 0) || (i === 1 && idx === 1) || (i === 2 && idx === 9)) break;
      }
    }
    if (!picked) picked = makePiece(SHAPES[0], colors[i], idCursor);
    picked.spawnT = -i * 0.08;
    next.push(picked);
    idCursor += 1;
  }
  return { tray: next, nextPieceId: idCursor };
}

export function dealNextTray(state) {
  const rng = { seed: state.seed };
  const wavesDealt = state.wavesDealt + 1;
  const colors = shuffleArray([0, 1, 2, 3, 4, 5, 6], rng);
  let idCursor = state.nextPieceId;

  // Wave 1 of Level 1: guaranteed Cross-Clear + Combo x2 opening
  if (state.level === 1 && wavesDealt === 1) {
    const w1 = [
      makePiece(SHAPES[0], 2, idCursor),
      makePiece(SHAPES[3], 1, idCursor + 1),
      makePiece(SHAPES[4], 3, idCursor + 2),
    ];
    w1.forEach((p, idx) => { p.spawnT = -idx * 0.08; });
    return { tray: w1, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
  }

  // Wave 1 of Level 2: satisfying immediate Cross-Clear at (3,4) + 2 friendly follow-ups
  if (state.level === 2 && wavesDealt === 1) {
    const w1 = [
      makePiece(SHAPES[0], 4, idCursor),
      makePiece(SHAPES[1], 1, idCursor + 1),
      makePiece(SHAPES[9], 3, idCursor + 2),
    ];
    w1.forEach((p, idx) => { p.spawnT = -idx * 0.08; });
    return { tray: w1, wavesDealt, nextPieceId: idCursor + 3, seed: rng.seed };
  }

  // Protected window: Level 1 ALWAYS; Level 2+ for first 18 valid moves OR 30s active play (whichever comes later)
  if (isChokepointProtected(state)) {
    const dealt = dealFriendlyWave(state.board, colors, idCursor, rng, state.level);
    return { tray: dealt.tray, wavesDealt, nextPieceId: dealt.nextPieceId, seed: rng.seed };
  }

  // Post-protection: fair level-tuned natural piece distribution
  const dealt = dealFairLevelWave(state.board, colors, idCursor, rng, state.level);
  return { tray: dealt.tray, wavesDealt, nextPieceId: dealt.nextPieceId, seed: rng.seed };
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
  const rng = { seed };
  const board = safeLevel === 1
    ? seedLevel1Board()
    : safeLevel === 2
      ? seedLevel2Board()
      : seedHigherLevelBoard(safeLevel, rng);

  const base = {
    level: safeLevel,
    levelTitle: cfg.title,
    board,
    tray: [null, null, null],
    wavesDealt: 0,
    nextPieceId: 1,
    seed: rng.seed,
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
    generation: (options.generation ?? 0),
  };

  const dealt = dealNextTray(base);
  return {
    ...base,
    tray: dealt.tray,
    wavesDealt: dealt.wavesDealt,
    nextPieceId: dealt.nextPieceId,
    seed: dealt.seed,
  };
}

export function advanceActivePlayTime(state, deltaMs) {
  if (state.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return state;
  return {
    ...state,
    activePlayMs: state.activePlayMs + Math.min(deltaMs, 1000),
  };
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
  const placedCells = [];
  for (const [dr, dc] of piece.cells) {
    nextBoard[r0 + dr][c0 + dc] = piece.color;
    placedCells.push({ r: r0 + dr, c: c0 + dc, color: piece.color });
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
  let gained = piece.cells.length * 10;
  let combo = state.combo;
  let streakMovesLeft = state.streakMovesLeft;
  let maxCombo = state.maxCombo;
  let totalLines = state.totalLines;
  const clearedCells = [];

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
      clearedCells.push({ r, c, color: nextBoard[r][c] });
      nextBoard[r][c] = -1;
    }

    const lineBonus = lines * 30 * (lines >= 2 ? lines : 1) + combo * 15;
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
      centerR: r0 + Math.floor(piece.rows / 2),
      centerC: c0 + Math.floor(piece.cols / 2),
    });
  }

  // Check level completion first!
  if (workingState.levelScore >= workingState.levelTarget) {
    workingState = {
      ...workingState,
      status: 'won',
      highestLevel: Math.max(workingState.highestLevel, workingState.level + 1),
      deadlockReport: null,
    };
    events.push({ type: 'won', level: workingState.level });
    return { state: workingState, events };
  }

  // Deal next wave when all 3 tray slots are consumed
  if (workingState.tray.every((p) => p === null)) {
    const dealt = dealNextTray(workingState);
    workingState = {
      ...workingState,
      tray: dealt.tray,
      wavesDealt: dealt.wavesDealt,
      nextPieceId: dealt.nextPieceId,
      seed: dealt.seed,
    };
    events.push({ type: 'dealt', wavesDealt: dealt.wavesDealt });
  }

  // Live-board truthful scan for deadlock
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
 * Clears center 4x4 (rows 2..5, cols 2..5) and deals 3 guaranteed-placeable rescue pieces.
 */
export function applyRescue(state) {
  if (state.status !== 'lost') {
    return { state, events: [{ type: 'ignored' }] };
  }
  const nextBoard = cloneBoard(state.board);
  const clearedCells = [];
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      if (nextBoard[r][c] !== -1) {
        clearedCells.push({ r, c, color: nextBoard[r][c] });
        nextBoard[r][c] = -1;
      }
    }
  }
  const savior = dealSaviorTray(nextBoard, state.nextPieceId);
  const nextState = {
    ...state,
    board: nextBoard,
    tray: savior.tray,
    nextPieceId: savior.nextPieceId,
    reviveCount: state.reviveCount + 1,
    status: 'playing',
    deadlockReport: null,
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

export function findInteractiveHint(state, options = {}) {
  const { preferRecommended = true } = options;
  for (let i = 0; i < state.tray.length; i += 1) {
    const piece = state.tray[i];
    if (!piece || !hasAnyPlacement(state.board, piece)) continue;
    if (preferRecommended && piece.recommendedPos) {
      const { r, c } = piece.recommendedPos;
      if (canPlaceOnBoard(state.board, piece, r, c)) {
        const sim = simulatePlacement(state.board, piece, r, c);
        return { trayIdx: i, r, c, clears: sim.clears, piece };
      }
    }
  }

  let best = null;
  for (let i = 0; i < state.tray.length; i += 1) {
    const piece = state.tray[i];
    if (!piece) continue;
    for (let r = 0; r <= GRID_SIZE - piece.rows; r += 1) {
      for (let c = 0; c <= GRID_SIZE - piece.cols; c += 1) {
        if (!canPlaceOnBoard(state.board, piece, r, c)) continue;
        const sim = simulatePlacement(state.board, piece, r, c);
        const rank = sim.clears * 1000 + piece.cells.length * 15 - (r + c);
        if (!best || rank > best.rank) {
          best = { trayIdx: i, r, c, clears: sim.clears, piece, rank };
        }
      }
    }
  }
  return best;
}
