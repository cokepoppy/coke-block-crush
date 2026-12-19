import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVENTURE_LEVELS,
  ADVENTURE_MAP_CELLS,
  ADVENTURE_MAP_ROWS,
  ADVENTURE_TOTAL_LEVELS,
  GRID_SIZE,
  PINNED_TARGET_BUILD,
  SHAPES,
  advanceToNextLevel,
  applyRescue,
  createClassicState,
  createInitialState,
  findInteractiveHint,
  getCollectProgress,
  getLevelConfig,
  makePiece,
  placePiece,
  restartClassic,
  restartLevel,
  scanBoardDeadlock,
} from '../src/engine.js';

test('96-level Adventure jigsaw silhouette matches iOS v1.9.131 13-row layout exactly', () => {
  assert.equal(ADVENTURE_TOTAL_LEVELS, 96);
  assert.equal(ADVENTURE_MAP_ROWS.length, 13);
  assert.equal(ADVENTURE_MAP_CELLS.length, 96);

  const expectedRowLengths = [11, 9, 8, 6, 6, 7, 8, 9, 8, 8, 7, 6, 3];
  ADVENTURE_MAP_ROWS.forEach((rowSpec, idx) => {
    assert.equal(rowSpec.row, idx);
    assert.equal(rowSpec.endCol - rowSpec.startCol + 1, expectedRowLengths[idx]);
    assert.equal(rowSpec.endLevel - rowSpec.startLevel + 1, expectedRowLengths[idx]);
  });

  // Verify contiguous numbering 1..96 and row 12 top cap cols 4..6 = 94, 95, 96
  for (let i = 0; i < 96; i += 1) {
    assert.equal(ADVENTURE_MAP_CELLS[i].level, i + 1);
  }
  const topThree = ADVENTURE_MAP_CELLS.slice(93);
  assert.deepEqual(
    topThree.map((c) => [c.level, c.row, c.col]),
    [[94, 12, 4], [95, 12, 5], [96, 12, 6]],
  );
});

test('Level 3 Giant Eggplant matches Screenshot 5 cell-for-cell (board, goals, and Wave 1 mixed tray)', () => {
  assert.equal(PINNED_TARGET_BUILD.version, 'v1.9.131_109_B');
  const l3 = createInitialState(3);
  assert.equal(l3.evidenceStatus, 'screenshot_exact');
  assert.equal(l3.goalType, 'collect');
  assert.deepEqual(l3.collectTargets, { diamond: 25, pentagon: 25 });

  // Verify exact 4 Green stem + 14 Purple skin + 10 Wooden Gem Crates (4 diamond + 6 pentagon) = 28 cells
  const expectedRows = [
    '.....G..',
    '....GGG.',
    '....PPP.',
    '...PNDP.',
    '..PNDNP.',
    '.PNDNP..',
    '.PDNP...',
    '.PPP....',
  ];
  let greenCount = 0;
  let purpleCount = 0;
  let diamondCount = 0;
  let pentagonCount = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const ch = expectedRows[r][c];
      if (ch === '.') {
        assert.equal(l3.board[r][c], -1, `cell (${r},${c}) must be empty`);
        assert.equal(l3.gemGrid[r][c], null);
      } else if (ch === 'G') {
        assert.equal(l3.board[r][c], 3, `cell (${r},${c}) must be Green`);
        assert.equal(l3.gemGrid[r][c], null);
        greenCount += 1;
      } else if (ch === 'P') {
        assert.equal(l3.board[r][c], 6, `cell (${r},${c}) must be Purple`);
        assert.equal(l3.gemGrid[r][c], null);
        purpleCount += 1;
      } else if (ch === 'D') {
        assert.equal(l3.gemGrid[r][c], 'diamond', `cell (${r},${c}) must be Diamond crate`);
        diamondCount += 1;
      } else if (ch === 'N') {
        assert.equal(l3.gemGrid[r][c], 'pentagon', `cell (${r},${c}) must be Pentagon crate`);
        pentagonCount += 1;
      }
    }
  }
  assert.equal(greenCount, 4);
  assert.equal(purpleCount, 14);
  assert.equal(diamondCount, 4);
  assert.equal(pentagonCount, 6);

  // Verify exact Wave 1 mixed-material 3-piece tray
  assert.equal(l3.tray.length, 3);
  assert.equal(l3.tray[0].color, 3); // Green + 2 pentagon crates
  assert.deepEqual(l3.tray[0].cellGems, [null, null, 'pentagon', 'pentagon']);
  assert.equal(l3.tray[1].color, 5); // Blue + pentagon + diamond crates
  assert.deepEqual(l3.tray[1].cellGems, [null, null, 'pentagon', 'diamond', null]);
  assert.equal(l3.tray[2].color, 2); // Yellow + pentagon + diamond crates
  assert.deepEqual(l3.tray[2].cellGems, ['pentagon', 'diamond', null, null]);
});

test('L1-L20 are full-canvas pixel-art boards (no sparse 4-block placeholders) and L21-L96 stay playable', () => {
  assert.equal(ADVENTURE_LEVELS.length, 20);
  for (let lvl = 1; lvl <= 20; lvl += 1) {
    const cfg = getLevelConfig(lvl);
    const filled = cfg.blocks.length + cfg.gems.length;
    assert.ok(filled >= 18, `L${lvl} (${cfg.title}) must be a full pixel-art board (>=18 cells), got ${filled}`);
    const s = createInitialState(lvl);
    assert.equal(s.status, 'playing');
    assert.ok(findInteractiveHint(s), `L${lvl} must have at least one valid opening placement`);
  }
  for (const lvl of [21, 50, 96]) {
    const cfg = getLevelConfig(lvl);
    assert.equal(cfg.level, lvl);
    assert.equal(cfg.evidenceStatus, 'ios_v1_9_style_authored');
    assert.ok(cfg.blocks.length + cfg.gems.length >= 18);
  }
});

test('Mixed-material piece placement writes both colored cells and Wooden Gem Crates, and line clears collect gems', () => {
  let state = createInitialState(3);
  // Place L3 piece 0 (Green + 2 pentagons) at (0,0) which is empty on L3
  const res = placePiece(state, 0, 0, 0);
  state = res.state;
  assert.equal(state.board[0][1], 3);
  assert.equal(state.gemGrid[0][1], null);
  assert.equal(state.gemGrid[2][0], 'pentagon');
  assert.equal(state.gemGrid[2][1], 'pentagon');

  // Construct a board where row 0 is 7/8 filled with a diamond crate at (0,2), then clear row 0 with 1x1 pentagon crate
  const board = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(-1));
  const gemGrid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  for (let c = 0; c < 7; c += 1) board[0][c] = 5;
  gemGrid[0][2] = 'diamond';
  const piece = makePiece(SHAPES[0], 3, 99, ['pentagon']);
  const customState = {
    ...createInitialState(1),
    collectTargets: { diamond: 1, pentagon: 1 },
    collected: { diamond: 0, pentagon: 0 },
    board,
    gemGrid,
    tray: [piece, null, null],
  };
  const winRes = placePiece(customState, 0, 0, 7);
  assert.equal(winRes.state.status, 'won');
  const prog = getCollectProgress(winRes.state);
  assert.equal(prog.remainingTotal, 0);
});

test('Classic Endless mode starts with clean empty 8x8 board, never wins, tracks bestScore, and rescues deadlock', () => {
  let classic = createClassicState({ bestScore: 50 });
  assert.equal(classic.mode, 'classic');
  assert.equal(classic.goalType, 'endless');
  assert.equal(classic.score, 0);
  assert.equal(classic.bestScore, 50);
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      assert.equal(classic.board[r][c], -1);
      assert.equal(classic.gemGrid[r][c], null);
    }
  }

  // Place a full row clear on Classic and verify score increases without triggering 'won'
  const board = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(-1));
  for (let c = 0; c < 7; c += 1) board[7][c] = 4;
  const single = makePiece(SHAPES[0], 1, 77);
  classic = { ...classic, board, tray: [single, makePiece(SHAPES[1], 2, 78), makePiece(SHAPES[2], 3, 79)] };
  const afterClear = placePiece(classic, 0, 7, 7);
  assert.equal(afterClear.state.status, 'playing');
  assert.ok(afterClear.state.score >= 11);
  assert.equal(afterClear.state.totalLines, 1);

  // Deadlock -> rescue clears center 4x4 and resumes playing
  const checker = Array.from({ length: GRID_SIZE }, (_, r) =>
    Array.from({ length: GRID_SIZE }, (__, c) => ((r + c) % 2 === 0 ? 1 : -1)),
  );
  const big = makePiece(SHAPES[12], 0, 100);
  const dead = {
    ...afterClear.state,
    board: checker,
    tray: [big, makePiece(SHAPES[12], 1, 101), null],
    status: 'lost',
    deadlockReport: scanBoardDeadlock(checker, [big, makePiece(SHAPES[12], 1, 101), null]),
  };
  assert.equal(dead.deadlockReport.isDeadlock, true);
  const rescued = applyRescue(dead);
  assert.equal(rescued.state.status, 'playing');
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      assert.equal(rescued.state.board[r][c], -1);
    }
  }

  // Restart classic preserves bestScore
  const restarted = restartClassic({ ...rescued.state, score: 250, bestScore: 250 });
  assert.equal(restarted.score, 0);
  assert.equal(restarted.bestScore, 250);
});

test('Piece size distribution stays naturally varied (1-cell + 2-cell tiny pieces NEVER dominate)', () => {
  let state = createInitialState(1);
  let tinyCount = 0;
  let totalPieces = 0;
  for (let i = 0; i < 60; i += 1) {
    for (const p of state.tray) {
      if (!p) continue;
      totalPieces += 1;
      if (p.cells.length <= 2) tinyCount += 1;
    }
    state = restartLevel(state);
  }
  const tinyRatio = tinyCount / totalPieces;
  assert.ok(tinyRatio < 0.28, `tiny piece ratio too high: ${(tinyRatio * 100).toFixed(1)}%`);
});

test('restartLevel and advanceToNextLevel preserve bestScore and highestLevel cleanly', () => {
  const s1 = createInitialState(1, { bestScore: 400, highestLevel: 3 });
  const r1 = restartLevel(s1);
  assert.equal(r1.level, 1);
  assert.equal(r1.bestScore, 400);
  assert.equal(r1.highestLevel, 3);
  const s2 = advanceToNextLevel(r1);
  assert.equal(s2.level, 2);
  assert.equal(s2.bestScore, 400);
  assert.equal(s2.highestLevel, 3);
});
