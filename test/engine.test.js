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

test('Pinned Jan 2024 FILGA Adventure table verifies 17 exact boards, flags L9 partial_occluded, and marks L19+ unverified_provisional', () => {
  assert.equal(ADVENTURE_LEVELS.length, 18);
  assert.equal(PINNED_TARGET_BUILD.verifiedExactLevels.length, 17);
  assert.deepEqual(PINNED_TARGET_BUILD.partialOccludedLevels, [9]);

  // L1: 8 green blocks (v3 missed [2,7])
  const l1 = getLevelConfig(1);
  assert.equal(l1.goalType, 'score');
  assert.equal(l1.target, 128);
  assert.equal(l1.evidenceStatus, 'observed_exact');
  assert.equal(l1.blocks.length, 8);
  assert.equal(boardMatrixToStrings(l1)[2], 'G . . . . . . G');

  // L2: 4 blue diamonds
  const l2 = getLevelConfig(2);
  assert.equal(l2.goalType, 'collect');
  assert.deepEqual(l2.collectTargets, { diamond: 6 });
  assert.equal(l2.gems.length, 4);

  // L3: 6 gems (v3 hallucinated [2,4])
  const l3 = getLevelConfig(3);
  assert.deepEqual(l3.collectTargets, { diamond: 4, pentagon: 4 });
  assert.equal(l3.gems.length, 6);

  // L4: 8 gems (v3 hallucinated [7,2] and [7,5])
  const l4 = getLevelConfig(4);
  assert.deepEqual(l4.collectTargets, { diamond: 4, pentagon: 4, star: 4 });
  assert.equal(l4.gems.length, 8);

  // L7: 8 gems at rows 4/6/7, 0 purple blocks (v3 read mid-play frame)
  const l7 = getLevelConfig(7);
  assert.equal(l7.blocks.length, 0);
  assert.equal(l7.gems.length, 8);
  assert.equal(boardMatrixToStrings(l7)[6], 'GD . . . . . . GD');
  assert.equal(boardMatrixToStrings(l7)[7], '. GR . GS GS . GR .');

  // L8: 8 gems, 0 orange blocks (v3 read mid-play frame)
  const l8 = getLevelConfig(8);
  assert.equal(l8.blocks.length, 0);
  assert.equal(l8.gems.length, 8);

  // L9: goal=ruby x6 (v3 missed 23s jump cut and wrote 3), explicitly partial_occluded
  const l9 = getLevelConfig(9);
  assert.equal(l9.goalType, 'collect');
  assert.deepEqual(l9.collectTargets, { ruby: 6 });
  assert.equal(l9.evidenceStatus, 'partial_occluded');
  assert.equal(l9.unknownCells.length, 4);

  // L10: 6 gems (v3 hallucinated [1,4])
  assert.equal(getLevelConfig(10).gems.length, 6);

  // L11: 6 gems, 0 ordinary blocks (v3 read mid-play frame)
  assert.equal(getLevelConfig(11).blocks.length, 0);
  assert.equal(getLevelConfig(11).gems.length, 6);

  // L12: 2x2 blue diamonds at rows 4-5 (v3 shifted to rows 3-4)
  const l12Rows = boardMatrixToStrings(getLevelConfig(12));
  assert.equal(l12Rows[3], '. . . . . . . .');
  assert.equal(l12Rows[4], '. . . GD GD . . .');
  assert.equal(l12Rows[5], '. . . GD GD . . .');

  // L13: 340 score, 18 blocks
  assert.equal(getLevelConfig(13).target, 340);
  assert.equal(getLevelConfig(13).blocks.length, 18);

  // L14: 400 score, 20 blocks (v3 missed 6 bottom orange blocks)
  assert.equal(getLevelConfig(14).target, 400);
  assert.equal(getLevelConfig(14).blocks.length, 20);

  // L15: true L15 is emerald x8 with 1 emerald at (3,4) and 0 blocks (v3 swapped with L16)
  const l15 = getLevelConfig(15);
  assert.equal(l15.goalType, 'collect');
  assert.deepEqual(l15.collectTargets, { emerald: 8 });
  assert.equal(l15.blocks.length, 0);
  assert.deepEqual(l15.gems, [[3, 4, 'emerald']]);

  // L16: true L16 is score 470 with 22 blue/red blocks (menu @ 06:15 explicitly says Level 16)
  const l16 = getLevelConfig(16);
  assert.equal(l16.goalType, 'score');
  assert.equal(l16.target, 470);
  assert.equal(l16.blocks.length, 22);

  // L17: 530 score, 18 blocks
  assert.equal(getLevelConfig(17).target, 530);
  assert.equal(getLevelConfig(17).blocks.length, 18);

  // L18: 580 score, 24 blocks (v3 included mid-play cyan S + [7,1])
  const l18 = getLevelConfig(18);
  assert.equal(l18.target, 580);
  assert.equal(l18.blocks.length, 24);
  assert.equal(l18.evidenceStatus, 'observed_exact');

  // L19+: explicitly unverified_provisional
  const l19 = getLevelConfig(19);
  assert.equal(l19.evidenceStatus, 'unverified_provisional');
});

test('Level 1 opens with observed 128-point score goal, 8 green blocks, varied pieces, and completes cleanly', () => {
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
      if (s.board[r][c] >= 0) filled += 1;
    }
  }
  assert.equal(filled, 8, 'Level 1 initial board must have exactly 8 green blocks');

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
