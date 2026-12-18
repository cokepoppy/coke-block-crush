import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVENTURE_LEVELS,
  GRID_SIZE,
  SHAPES,
  advanceToNextLevel,
  applyRescue,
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

test('Evidence-anchored Adventure table covers observed Levels 1–18 and marks 19+ provisional', () => {
  assert.equal(ADVENTURE_LEVELS.length, 18);
  assert.equal(getLevelConfig(1).goalType, 'score');
  assert.equal(getLevelConfig(1).target, 128);
  assert.equal(getLevelConfig(1).evidenceStatus, 'observed');

  assert.equal(getLevelConfig(2).goalType, 'collect');
  assert.deepEqual(getLevelConfig(2).collectTargets, { diamond: 6 });

  assert.equal(getLevelConfig(3).goalType, 'collect');
  assert.deepEqual(getLevelConfig(3).collectTargets, { diamond: 4, pentagon: 4 });

  assert.equal(getLevelConfig(9).goalType, 'collect');
  assert.deepEqual(getLevelConfig(9).collectTargets, { ruby: 3 });

  assert.equal(getLevelConfig(13).goalType, 'score');
  assert.equal(getLevelConfig(13).target, 340);

  assert.equal(getLevelConfig(16).goalType, 'collect');
  assert.deepEqual(getLevelConfig(16).collectTargets, { emerald: 8 });

  assert.equal(getLevelConfig(18).goalType, 'score');
  assert.equal(getLevelConfig(18).target, 580);
  assert.equal(getLevelConfig(18).evidenceStatus, 'observed');

  const l19 = getLevelConfig(19);
  assert.equal(l19.evidenceStatus, 'provisional');
});

test('Level 1 opens with observed 128-point score goal, varied pieces, and completes cleanly', () => {
  let s = createInitialState(1);
  assert.equal(s.level, 1);
  assert.equal(s.board.length, GRID_SIZE);
  assert.equal(s.goalType, 'score');
  assert.equal(s.levelTarget, 128);
  assert.equal(s.tray.length, 3);
  assert.ok(s.tray.every((p) => hasAnyPlacement(s.board, p)), 'all 3 opening pieces must be placeable');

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
    // Even if a random seed loses, collected count must be strictly < 6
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

  // Idempotency: calling applyRescue again when status === 'playing' must be ignored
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
