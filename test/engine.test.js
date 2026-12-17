import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_SIZE,
  PROTECTED_ACTIVE_MS,
  PROTECTED_MIN_MOVES,
  SHAPES,
  advanceActivePlayTime,
  advanceToNextLevel,
  applyRescue,
  canPlaceOnBoard,
  createInitialState,
  findInteractiveHint,
  hasAnyPlacement,
  isChokepointProtected,
  makePiece,
  placePiece,
  restartLevel,
  scanBoardDeadlock,
} from '../src/engine.js';

test('Level 1 opens with 8x8 board, instant cross-clear on Move 1, and Combo x2 on Move 2', () => {
  const s0 = createInitialState(1);
  assert.equal(s0.level, 1);
  assert.equal(s0.board.length, GRID_SIZE);
  assert.equal(s0.tray.length, 3);
  assert.ok(s0.tray.every((p) => hasAnyPlacement(s0.board, p)), 'all 3 opening pieces must be placeable');

  // Move 1: 1x1 at (2,3) triggers Row 2 + Col 3 Cross-Clear
  const m1 = placePiece(s0, 0, 2, 3);
  const clear1 = m1.events.find((e) => e.type === 'cleared');
  assert.ok(clear1, 'Move 1 should trigger immediate clear');
  assert.equal(clear1.lines, 2, 'Move 1 should clear 1 row + 1 col (cross-clear)');
  assert.equal(m1.state.combo, 1);
  assert.equal(m1.state.score, 145);

  // Move 2: 1x3 at (5,1) triggers Row 5 clear -> Combo x2
  const m2 = placePiece(m1.state, 1, 5, 1);
  const clear2 = m2.events.find((e) => e.type === 'cleared');
  assert.ok(clear2, 'Move 2 should trigger clear');
  assert.equal(m2.state.combo, 2);
  assert.ok(m2.state.score > m1.state.score);
});

test('Level 1 completes smoothly without any engineered ad deadlock', () => {
  let s = createInitialState(1);
  let guard = 0;
  while (s.status === 'playing' && guard < 40) {
    assert.equal(isChokepointProtected(s), true, 'Level 1 must stay protected from engineered deadlocks');
    const hint = findInteractiveHint(s);
    assert.ok(hint, `Level 1 should remain playable at move ${s.moves}`);
    s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
    guard += 1;
  }
  assert.equal(s.status, 'won', 'Level 1 should complete cleanly without deadlock');
  assert.ok(s.levelScore >= s.levelTarget);
});

test('Level 2 and Level 3 protect at least first 18 valid placements OR 30s active play (whichever comes later)', () => {
  assert.equal(PROTECTED_MIN_MOVES, 18);
  assert.equal(PROTECTED_ACTIVE_MS, 30000);

  for (const level of [2, 3]) {
    const base = createInitialState(level, { seed: 404 });
    // Even if 45s elapsed, < 18 moves must stay protected
    assert.equal(isChokepointProtected({ ...base, levelValidMoves: 17, activePlayMs: 45000 }), true);
    // Even if 22 moves elapsed, < 30s active play must stay protected
    assert.equal(isChokepointProtected({ ...base, levelValidMoves: 22, activePlayMs: 29999 }), true);
    // Only when BOTH >= 18 moves AND >= 30s active play does protection lift
    assert.equal(isChokepointProtected({ ...base, levelValidMoves: 18, activePlayMs: 30000 }), false);
  }
});

test('Level 2 and Level 3 stay free of early deadlocks across 10 fresh seeds each', () => {
  const seeds = [101, 202, 303, 404, 505, 606, 707, 808, 909, 1010];
  for (const level of [1, 2, 3]) {
    for (const seed of seeds) {
      let s = createInitialState(level, { seed });
      let guard = 0;
      while (s.status === 'playing' && guard < 80) {
        const hint = findInteractiveHint(s);
        if (!hint) break;
        s = advanceActivePlayTime(s, 1000);
        s = advanceActivePlayTime(s, 1000);
        s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
        guard += 1;
      }
      if (s.status === 'lost') {
        assert.ok(
          s.levelValidMoves >= PROTECTED_MIN_MOVES && s.activePlayMs >= PROTECTED_ACTIVE_MS,
          `Level ${level} seed ${seed} deadlocked too early at move ${s.levelValidMoves} (${s.activePlayMs}ms)`,
        );
      }
    }
  }
});

test('truthful live-board deadlock scan and rescue mutate center 4x4 + 3 placeable pieces', () => {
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
});

test('restartLevel and advanceToNextLevel preserve bestScore and highestLevel cleanly', () => {
  const s1 = createInitialState(1, { bestScore: 500, highestLevel: 2 });
  const m1 = placePiece(s1, 0, 2, 3).state;
  const reset = restartLevel(m1);
  assert.equal(reset.level, 1);
  assert.equal(reset.score, 0);
  assert.equal(reset.bestScore, 500);
  assert.equal(reset.highestLevel, 2);

  const next = advanceToNextLevel({ ...m1, score: 750, bestScore: 750, highestLevel: 2 });
  assert.equal(next.level, 2);
  assert.equal(next.score, 750);
  assert.equal(next.levelScore, 0);
  assert.equal(next.bestScore, 750);
  assert.equal(next.highestLevel, 2);
  assert.equal(canPlaceOnBoard(next.board, next.tray[0], 3, 4), true);
});
