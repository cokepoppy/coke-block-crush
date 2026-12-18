import test from 'node:test';
import assert from 'node:assert/strict';
import { ZH } from '../src/locale-zh.js';

test('standalone Block Blast player-facing copy is Simplified Chinese with no hall/coin/ticket remnants', () => {
  const copy = [
    ZH.gameName,
    ZH.appDescription,
    ZH.level(2),
    ZH.target(1400),
    ZH.collectTarget(6),
    ZH.goalAchieved(128),
    ZH.collectAchieved(6),
    ZH.bestScore(880),
    ZH.score(640),
    ZH.combo(3),
    ZH.praiseDouble,
    ZH.praiseTriple,
    ZH.levelClear(1),
    ZH.unplaceableBadge,
    ZH.dangerBanner(2),
    ZH.deadlockTitle,
    ZH.deadlockReason(68, 2, '三乘三大块、五格大折角'),
    ZH.deadlockGap(2, 920, 1400, 480),
    ZH.deadlockCollectGap(2, 4, 6, 2),
    ZH.rescueDesc,
    ZH.rescueAdReal,
    ZH.rescueAdSimulated,
    ZH.rescueSimBadge,
    ZH.rescueCancelToast,
    ZH.rescueSuccessToast,
    ZH.simAdTitle,
    ZH.simAdNotice,
    ZH.simAdCancel,
    ZH.simAdComplete,
    ZH.settings,
    ZH.music,
    ZH.sounds,
    ZH.restartLevel,
    ZH.retryLevel,
    ZH.nextLevel(2),
    ...Object.values(ZH.gemNames),
  ];

  for (const text of copy) {
    assert.doesNotMatch(text, /[A-Za-z]/, `unexpected Latin letters in: ${text}`);
    assert.doesNotMatch(text, /大厅|投币|彩券|钱包|机台|老板娘|村庄/, `forbidden collection/old copy in: ${text}`);
  }
  assert.ok(ZH.simAdTitle.includes('模拟'), 'simulated ad copy must explicitly label itself as simulated');
  assert.ok(ZH.simAdNotice.includes('非真实微信广告'), 'simulated ad notice must clarify non-real WeChat ad');
});
