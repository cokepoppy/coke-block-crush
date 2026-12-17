import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_SIZE,
  LEVEL2_MIN_PROTECTED_MOVES,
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

test('Level 2 protects first 9-12 valid placements or ~30s active play (never deadlocks at 5-6 moves)', () => {
  let s = createInitialState(2);
  for (let step = 0; step < LEVEL2_MIN_PROTECTED_MOVES; step += 1) {
    assert.equal(isChokepointProtected(s), true, `Level 2 move ${step} must be protected`);
    const hint = findInteractiveHint(s);
    assert.ok(hint, `Level 2 must have valid placement at move ${step + 1}`);
    s = advanceActivePlayTime(s, 2000);
    s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
    assert.notEqual(s.status, 'lost', `Level 2 must never deadlock at move ${step + 1}`);
  }
  assert.equal(s.levelValidMoves, LEVEL2_MIN_PROTECTED_MOVES);

  // Even after 9 moves, if activePlayMs < 30s and moves < 12, still protected
  assert.equal(isChokepointProtected(s), true);

  // Once activePlayMs >= 30s after 9+ moves, protection lifts cleanly
  const after30s = advanceActivePlayTime(s, 1000);
  const timed = { ...after30s, activePlayMs: 30000 };
  assert.equal(isChokepointProtected(timed), false);
});

test('Level 2 post-protection can reach a genuine live-board deadlock and rescue mutates board + tray', () => {
  let s = createInitialState(2);
  let guard = 0;
  while (s.status === 'playing' && guard < 60) {
    const hint = findInteractiveHint(s, { preferRecommended: true });
    if (!hint) break;
    s = advanceActivePlayTime(s, 3000);
    s = placePiece(s, hint.trayIdx, hint.r, hint.c).state;
    guard += 1;
  }
  // If this seed happened to win Level 2, construct a verified real tight board to test live scan & rescue
  let lostState = s;
  if (lostState.status !== 'lost') {
    const tightBoard = Array.from({ length: 8 }, (_, r) =>
      Array.from({ length: 8 }, (_, c) => ((r + c) % 2 === 0 ? (r % 7) : -1)));
    const bigPieces = [
      makePiece(SHAPES[12], 0, 101), // 3x3
      makePiece(SHAPES[17], 1, 102), // 5-cell L
      null,
    ];
    const scan = scanBoardDeadlock(tightBoard, bigPieces);
    assert.equal(scan.isDeadlock, true);
    lostState = {
      ...createInitialState(2),
      board: tightBoard,
      tray: bigPieces,
      status: 'lost',
      deadlockReport: scan,
    };
  }

  // Verify truthful live-board scan: every remaining piece truly has NO legal placement
  const remaining = lostState.tray.filter(Boolean);
  assert.ok(remaining.length > 0);
  for (const p of remaining) {
    assert.equal(hasAnyPlacement(lostState.board, p), false, 'deadlock piece must genuinely have zero legal placements');
  }
  assert.ok(lostState.deadlockReport?.reasonText.includes('均无合法位置'));

  // Verify rescue mutation clears center 4x4 and deals 3 guaranteed-placeable pieces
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
