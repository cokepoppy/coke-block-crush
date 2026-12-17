import test from 'node:test';
import assert from 'node:assert/strict';
import { ZH } from '../src/locale-zh.js';

test('shared player-facing copy is Simplified Chinese across game states', () => {
  const copy = [
    ZH.gameName,
    ZH.level(7),
    ZH.objective({ kind: 'pear', collected: 2, target: 3 }),
    ZH.remainingObjective({ kind: 'apple', collected: 1, target: 3 }),
    ZH.boardCell(1, 2, { color: 'green', fruit: 'apple' }),
    ZH.piece({ color: 'blue', name: 'long bar', cells: [[], [], [], []] }, 'avocado'),
    ZH.toolLabel('hammer', false, 2),
    ZH.toast.invalid,
    ZH.toast.unlock(4),
    ZH.settings,
    ZH.chestProgress(12),
    ZH.villageLine1,
    ZH.won,
    ZH.lost,
    ZH.score(900),
    ZH.nextLevel,
  ];

  for (const text of copy) assert.doesNotMatch(text, /[A-Za-z]/, `unexpected English in: ${text}`);
  assert.equal(ZH.level(7), '第 7 关');
  assert.equal(ZH.objective({ kind: 'pear', collected: 2, target: 3 }), '梨 2/3');
});
