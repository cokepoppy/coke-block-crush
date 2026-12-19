import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVENTURE_LEVELS,
  GRID_SIZE,
  PINNED_TARGET_BUILD,
  SHAPES,
  advanceToNextLevel,
  applyRescue,
  boardMatrixToStrings,
  canPlaceOnBoard,
  createInitialState,
  findInteractiveHint,
  getCollectProgress,
  getLevelConfig,
  hasAnyPlacement,
  makePiece,
  placePiece,
  restartLevel,
  scanBoardDeadlock,
} from '../src/engine.js';

test('Pinned Mar 2026 Bird-Silhouette Adventure table verifies 20 exact boards (L1-L20), 0 occluded, and marks L21+ unverified_provisional', () => {
  assert.equal(ADVENTURE_LEVELS.length, 20);
  assert.equal(PINNED_TARGET_BUILD.seasonId, '2026-03-bird-silhouette');
  assert.equal(PINNED_TARGET_BUILD.verifiedExactLevels.length, 20);
  assert.deepEqual(PINNED_TARGET_BUILD.partialOccludedLevels, []);

  for (let lvl = 1; lvl <= 20; lvl += 1) {
    const cfg = getLevelConfig(lvl);
    assert.equal(cfg.level, lvl);
    assert.equal(cfg.evidenceStatus, 'observed_exact', `L${lvl} must be observed_exact`);
    assert.deepEqual(cfg.unknownCells, [], `L${lvl} must have 0 unknown cells`);
  }

  // L1: Red smiley face (8 red blocks, score 128)
  const l1 = getLevelConfig(1);
  assert.equal(l1.goalType, 'score');
  assert.equal(l1.target, 128);
  assert.equal(l1.blocks.length, 8);
  const l1Rows = boardMatrixToStrings(l1);
  assert.equal(l1Rows[2], '. . R . . R . .');
  assert.equal(l1Rows[4], '. R . . . . R .');
  assert.equal(l1Rows[6], '. . R R R R . .');

  // L2: 4 blue diamonds at rows 4 & 7, collect 6
  const l2 = getLevelConfig(2);
  assert.equal(l2.goalType, 'collect');
  assert.deepEqual(l2.collectTargets, { diamond: 6 });
  assert.equal(l2.gems.length, 4);
  const l2Rows = boardMatrixToStrings(l2);
  assert.equal(l2Rows[4], '. GD . . . . GD .');
  assert.equal(l2Rows[7], '. . . GD GD . . .');

  // L3: 2 diamonds + 2 pentagons, collect D4/N4
  const l3 = getLevelConfig(3);
  assert.deepEqual(l3.collectTargets, { diamond: 4, pentagon: 4 });
  assert.equal(l3.gems.length, 4);

  // L4: 4 stars + 2 diamonds, collect D5/N5/S6
  const l4 = getLevelConfig(4);
  assert.deepEqual(l4.collectTargets, { diamond: 5, pentagon: 5, star: 6 });
  assert.equal(l4.gems.length, 6);

  // L5: 8 gems ring, collect D6/U6/S6
  const l5 = getLevelConfig(5);
  assert.deepEqual(l5.collectTargets, { diamond: 6, ruby: 6, star: 6 });
  assert.equal(l5.gems.length, 8);

  // L6: 2026 All-Ruby Feast bonus level (8 rubies on board, collect 72)
  const l6 = getLevelConfig(6);
  assert.deepEqual(l6.collectTargets, { ruby: 72 });
  assert.equal(l6.gemFeastType, 'ruby');
  assert.equal(l6.gems.length, 8);

  // L7: 8 gems crown (rows 3-4), collect D8/N9/K9
  const l7 = getLevelConfig(7);
  assert.deepEqual(l7.collectTargets, { diamond: 8, pentagon: 9, spike: 9 });
  assert.equal(l7.gems.length, 8);
  assert.equal(boardMatrixToStrings(l7)[4], '. GP GK GD GD GK GP .');

  // L8: 6 gems, collect D11/N11/U11
  const l8 = getLevelConfig(8);
  assert.deepEqual(l8.collectTargets, { diamond: 11, pentagon: 11, ruby: 11 });
  assert.equal(l8.gems.length, 6);

  // L9-L12: Score levels (380, 500 red; 600, 700 blue)
  assert.equal(getLevelConfig(9).target, 380);
  assert.equal(getLevelConfig(9).blocks.length, 24);
  assert.equal(getLevelConfig(10).target, 500);
  assert.equal(getLevelConfig(10).blocks.length, 18);
  assert.equal(getLevelConfig(11).target, 600);
  assert.equal(getLevelConfig(11).blocks.length, 24);
  assert.equal(getLevelConfig(12).target, 700);
  assert.equal(getLevelConfig(12).blocks.length, 22);

  // L13-L15: Collect levels
  assert.deepEqual(getLevelConfig(13).collectTargets, { star: 7, spike: 7 });
  assert.equal(getLevelConfig(13).gems.length, 8);
  assert.deepEqual(getLevelConfig(14).collectTargets, { star: 9, pentagon: 9 });
  assert.equal(getLevelConfig(14).gems.length, 8);
  assert.deepEqual(getLevelConfig(15).collectTargets, { star: 12, ruby: 13 });
  assert.equal(getLevelConfig(15).gems.length, 10);

  // L16: 2026 All-Ruby Feast bonus level (10 rubies on board, collect 84)
  const l16 = getLevelConfig(16);
  assert.deepEqual(l16.collectTargets, { ruby: 84 });
  assert.equal(l16.gemFeastType, 'ruby');
  assert.equal(l16.gems.length, 10);

  // L17-L20: Collect levels
  assert.deepEqual(getLevelConfig(17).collectTargets, { spike: 16, pentagon: 16 });
  assert.equal(getLevelConfig(17).gems.length, 10);
  assert.deepEqual(getLevelConfig(18).collectTargets, { ruby: 18, pentagon: 18 });
  assert.equal(getLevelConfig(18).gems.length, 8);
  assert.deepEqual(getLevelConfig(19).collectTargets, { diamond: 17, star: 17 });
  assert.equal(getLevelConfig(19).gems.length, 8);
  assert.deepEqual(getLevelConfig(20).collectTargets, { diamond: 20, spike: 20 });
  assert.equal(getLevelConfig(20).gems.length, 8);
  assert.equal(boardMatrixToStrings(getLevelConfig(20))[5], '. GD GK GD GD GK GD .');

  // L21+: explicitly unverified_provisional
  const l21 = getLevelConfig(21);
  assert.equal(l21.evidenceStatus, 'unverified_provisional');
});

test('2026 Gem Feast levels (L6 & L16) deal all-ruby trays so high ruby targets are playable', () => {
  for (const lvl of [6, 16]) {
    const s = createInitialState(lvl);
    assert.equal(s.goalType, 'collect');
    assert.equal(s.tray.length, 3);
    for (const p of s.tray) {
      assert.ok(p && p.cells.length > 0);
      assert.equal(p.cellGems.length, p.cells.length);
      assert.ok(p.cellGems.every((g) => g === 'ruby'), `L${lvl} feast piece must carry ruby on every cell`);
    }
  }
});

test('Level 1 opens with observed 128-point score goal, 8 red smiley blocks, observed opening tray, and completes cleanly', () => {
  let s = createInitialState(1);
  assert.equal(s.level, 1);
  assert.equal(s.board.length, GRID_SIZE);
  assert.equal(s.goalType, 'score');
  assert.equal(s.levelTarget, 128);
  assert.equal(s.tray.length, 3);
  assert.ok(s.tray.every((p) => hasAnyPlacement(s.board, p)), 'all 3 opening pieces must be placeable');

  let filled = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (s.board[r][c] >= 0) {
        assert.equal(s.board[r][c], 0, 'L1 initial blocks must be red (color 0)');
        filled += 1;
      }
    }
  }
  assert.equal(filled, 8, 'Level 1 initial board must have exactly 8 red blocks');

  let guard = 0;
  while (s.status === 'playing' && guard < 45) {
    const hint = findInteractiveHint(s);
    assert.ok(hint, `Level 1 should remain playable at move ${s.moves}`);
    s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
    guard += 1;
  }
  assert.equal(s.status, 'won', 'Level 1 should complete cleanly');
  assert.ok(s.levelScore >= 128);
});

test('Level 2 gem-collection goal tracks blue diamonds accurately and wins when 6 collected', () => {
  let s = createInitialState(2);
  assert.equal(s.goalType, 'collect');
  const prog0 = getCollectProgress(s);
  assert.equal(prog0.totalTarget, 6);
  assert.equal(prog0.totalCollected, 0);

  let guard = 0;
  while (s.status === 'playing' && guard < 80) {
    const hint = findInteractiveHint(s);
    if (!hint) break;
    s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
    guard += 1;
  }
  const progEnd = getCollectProgress(s);
  if (s.status === 'won') {
    assert.equal(progEnd.totalCollected, 6);
    assert.equal(progEnd.remainingTotal, 0);
  } else {
    assert.ok(progEnd.totalCollected < 6);
  }
});

test('Piece size distribution stays naturally varied (1-cell + 2-cell tiny pieces NEVER dominate)', () => {
  const hist = {};
  let total = 0;
  for (let level = 1; level <= 6; level += 1) {
    for (const seed of [101, 202, 303, 404, 505]) {
      let s = createInitialState(level, { seed });
      for (let step = 0; step < 24 && s.status === 'playing'; step += 1) {
        const hint = findInteractiveHint(s);
        if (!hint) break;
        s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
      }
      for (const [k, v] of Object.entries(s.traySizeHistogram)) {
        hist[k] = (hist[k] || 0) + v;
        total += v;
      }
    }
  }
  const tinyCount = (hist[1] || 0) + (hist[2] || 0);
  const mediumLargeCount = (hist[3] || 0) + (hist[4] || 0) + (hist[5] || 0) + (hist[6] || 0) + (hist[9] || 0);
  const tinyRatio = tinyCount / Math.max(1, total);
  const mediumLargeRatio = mediumLargeCount / Math.max(1, total);

  assert.ok(total >= 150, `expected >= 150 sampled pieces, got ${total}`);
  assert.ok(tinyRatio < 0.25, `1-cell+2-cell ratio must stay < 25% (got ${(tinyRatio * 100).toFixed(1)}%)`);
  assert.ok(mediumLargeRatio >= 0.75, `3..9-cell pieces must be >= 75% (got ${(mediumLargeRatio * 100).toFixed(1)}%)`);
  assert.ok((hist[4] || 0) > tinyCount, '4-cell pieces must outnumber 1+2-cell pieces');
  assert.ok((hist[9] || 0) > 0, '3x3 (9-cell) pieces must appear naturally');
});

test('truthful live-board deadlock scan and idempotent rescue mutate center 4x4 + 3 placeable pieces', () => {
  const tightBoard = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => ((r + c) % 2 === 0 ? (r % 7) : -1)));
  const bigPieces = [
    makePiece(SHAPES[12], 0, 101), // 3x3
    makePiece(SHAPES[17], 1, 102), // 5-cell L
    null,
  ];
  const scan = scanBoardDeadlock(tightBoard, bigPieces);
  assert.equal(scan.isDeadlock, true);
  assert.ok(scan.reasonText.includes('均无合法位置'));

  const lostState = {
    ...createInitialState(2),
    board: tightBoard,
    tray: bigPieces,
    status: 'lost',
    deadlockReport: scan,
  };

  for (const p of lostState.tray.filter(Boolean)) {
    assert.equal(hasAnyPlacement(lostState.board, p), false, 'deadlock piece must genuinely have zero legal placements');
  }

  const rescued = applyRescue(lostState);
  assert.equal(rescued.state.status, 'playing');
  assert.equal(rescued.state.reviveCount, lostState.reviveCount + 1);
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      assert.equal(rescued.state.board[r][c], -1, `center cell (${r},${c}) must be cleared by rescue`);
    }
  }
  assert.equal(rescued.state.tray.filter(Boolean).length, 3);
  for (const p of rescued.state.tray) {
    assert.equal(hasAnyPlacement(rescued.state.board, p), true, 'every rescue piece must be placeable');
  }

  const second = applyRescue(rescued.state);
  assert.equal(second.state, rescued.state);
  assert.equal(second.events[0].type, 'ignored');
});

test('restartLevel and advanceToNextLevel preserve bestScore and highestLevel cleanly', () => {
  const s1 = createInitialState(1, { bestScore: 500, highestLevel: 2 });
  const hint = findInteractiveHint(s1);
  assert.ok(hint);
  const m1 = placePiece(s1, hint.trayIdx, hint.r, hint.c).state;
  const reset = restartLevel(m1);
  assert.equal(reset.level, 1);
  assert.equal(reset.score, 0);
  assert.equal(reset.bestScore, 500);
  assert.equal(reset.highestLevel, 2);

  const next = advanceToNextLevel({ ...m1, score: 750, bestScore: 750, highestLevel: 2 });
  assert.equal(next.level, 2);
  assert.equal(next.goalType, 'collect');
  assert.equal(next.score, 750);
  assert.equal(next.levelScore, 0);
  assert.equal(next.bestScore, 750);
  assert.equal(next.highestLevel, 2);
  assert.ok(next.tray.every((p) => p && hasAnyPlacement(next.board, p)));
  assert.equal(canPlaceOnBoard(next.board, makePiece(SHAPES[0], 0, 999), 0, 0), true);
});
