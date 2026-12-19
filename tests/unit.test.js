'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const STRINGS = require('../wechat-minigame/src/config/strings');
const { LEVELS, CHAR_TO_CELL, getLevelConfig } = require('../wechat-minigame/src/config/levels');
const { SHAPE_BY_ID, REGULAR_SHAPES } = require('../wechat-minigame/src/config/shapes');
const { Board } = require('../wechat-minigame/src/engine/board');
const { dealRack, hasFullRackSolution, createRng } = require('../wechat-minigame/src/engine/dealer');
const { GameState, SCREENS } = require('../wechat-minigame/src/engine/gameState');
const { AdAdapter, DEFAULT_AD_IDS } = require('../wechat-minigame/src/platform/ads');
const { getSystemMetrics } = require('../wechat-minigame/src/platform/env');
const { computeLayout, checkCapsuleSafe } = require('../wechat-minigame/src/render/layout');
const { FxSystem, MAX_PARTICLES } = require('../wechat-minigame/src/render/fx');
const { SoundEngine, SFX_MANIFEST, VOICE_MANIFEST, COMBO_CHORD_SEMITONES, COMBO_SCALE_HZ, GEM_SCALE_HZ, MASTER_LPF_HZ, renderSfxBuffer, renderBgmStepBuffer } = require('../wechat-minigame/src/audio/soundEngine');

const results = [];

function runTest(name, fn) {
  try {
    const ret = fn();
    if (ret && typeof ret.then === 'function') {
      return ret.then(
        () => results.push({ name, ok: true }),
        (err) => results.push({ name, ok: false, err })
      );
    }
    results.push({ name, ok: true });
    return Promise.resolve();
  } catch (err) {
    results.push({ name, ok: false, err });
    return Promise.resolve();
  }
}

async function main() {
  // 1. 微信小游戏测试 AppID 与空置广告 ID 硬底线校验
  await runTest('WeChat project.config.json preserves exact AppID wx91b93b31d0145e09', () => {
    const cfgPath = path.join(__dirname, '..', 'wechat-minigame', 'project.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.strictEqual(cfg.appid, 'wx91b93b31d0145e09');
    assert.strictEqual(cfg.compileType, 'game');
    assert.strictEqual(DEFAULT_AD_IDS.rewardedVideo, '');
    assert.strictEqual(DEFAULT_AD_IDS.interstitial, '');
    assert.strictEqual(DEFAULT_AD_IDS.banner, '');
  });

  // 2. 全界面 100% 简体中文零英文字母扫描（含「进度 80%！」冲刺飘带）
  await runTest('Zero English letters across all visible UI strings & 进度 80%！ milestone', () => {
    const asciiLetters = /[A-Za-z]/;
    const checked = [];
    for (const [k, v] of Object.entries(STRINGS)) {
      if (typeof v === 'string') {
        assert.ok(!asciiLetters.test(v), `Found English letter in STRINGS.${k}: "${v}"`);
        checked.push(v);
      } else if (Array.isArray(v)) {
        for (const item of v) {
          assert.ok(!asciiLetters.test(item), `Found English letter in STRINGS.${k}: "${item}"`);
          checked.push(item);
        }
      } else if (typeof v === 'function') {
        const sample = v(80, 12);
        assert.ok(!asciiLetters.test(sample), `Found English letter in STRINGS.${k}(): "${sample}"`);
        checked.push(sample);
      }
    }
    assert.strictEqual(STRINGS.milestoneDone(80), '进度 80%！');
    assert.strictEqual(STRINGS.milestoneDone(50), '进度 50%！');
    assert.ok(checked.length >= 30, 'Should scan all UI string entries');
  });

  // 3. 微信右上角胶囊安全区三视口零遮挡校验（390x844, 375x667, 360x800）
  await runTest('WeChat capsule safe-area 0-overlap across 390x844, 375x667, 360x800', () => {
    const viewports = [
      [390, 844],
      [375, 667],
      [360, 800],
    ];
    for (const [w, h] of viewports) {
      const metrics = getSystemMetrics(w, h);
      const layout = computeLayout(metrics);
      const res = checkCapsuleSafe(layout);
      assert.strictEqual(
        res.safe,
        true,
        `Viewport ${w}x${h} has capsule overlap: ${res.violations.join(', ')}`
      );
      assert.ok(layout.btnBack.y >= layout.capsuleRect.y + layout.capsuleRect.h + 8);
      assert.ok(layout.btnSettings.y >= layout.capsuleRect.y + layout.capsuleRect.h + 8);
      assert.ok(layout.boardRect.w >= 240 && layout.boardRect.y + layout.boardRect.h <= layout.trayY);
    }
  });

  // 4. 棋盘感知智能发牌算法：蜜月期（L1-L3）100% 可解且高连消/高全清率验证
  await runTest('Board-Aware Smart Dealer: L1-L3 honeymoon 100% solvable & high combo/all-clear rate', () => {
    const rng = createRng(20261219);
    let totalRacks = 0;
    let solvableRacks = 0;
    let comboClearRacks = 0;
    let allClearOpportunities = 0;

    for (let lvlNum = 1; lvlNum <= 3; lvlNum++) {
      const cfg = getLevelConfig(lvlNum);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);

      for (let r = 0; r < 18; r++) {
        const dealt = dealRack(board, {
          mode: cfg.mode,
          assistLevel: cfg.assistLevel,
          rackIndex: r,
          score: r * 40,
          remainingGems: Object.assign({}, cfg.gems),
          gemDropRate: cfg.gemDropRate,
        }, rng);
        totalRacks++;
        if (hasFullRackSolution(board, dealt.rack)) {
          solvableRacks++;
        }
        if (dealt.meta.plannedClears >= 1) {
          comboClearRacks++;
        }
        if (dealt.meta.plannedAllClear) {
          allClearOpportunities++;
        }

        for (const piece of dealt.rack) {
          const placements = board.findAllPlacements(piece.shape);
          if (placements.length === 0) break;
          placements.sort((a, b) => {
            const pa = board.previewPlacement(piece.shape, a.r, a.c);
            const pb = board.previewPlacement(piece.shape, b.r, b.c);
            return (pb.clearRows.length + pb.clearCols.length) - (pa.clearRows.length + pa.clearCols.length);
          });
          board.applyPlacement(piece, placements[0].r, placements[0].c);
        }
      }
    }

    const solvableRate = solvableRacks / totalRacks;
    const clearRate = comboClearRacks / totalRacks;
    assert.strictEqual(solvableRate, 1.0, `Expected 100% solvable racks in L1-L3, got ${solvableRate}`);
    assert.ok(clearRate >= 0.70, `Expected >=70% planned clear racks in L1-L3, got ${(clearRate * 100).toFixed(1)}%`);
    assert.ok(allClearOpportunities >= 1, `Expected >=1 all-clear setup in L1-L3 simulation, got ${allClearOpportunities}`);
  });

  // 5. [v9 Pure Dealer Feel] 150 轮大样本统计断言：1x1 严格 0%、1x2/2x1 恢复自然健康区间、平均格数 3.4-4.35、保留多行同消
  await runTest('v9 Pure Dealer Feel: 150-rack stats (1x1=0%, healthy 1x2/2x1, avgCells 3.4-4.35, multi-line intact)', () => {
    assert.ok(!REGULAR_SHAPES.some((s) => s.id === 'dot1'), 'Regular shape pool must exclude dot1');

    const rng = createRng(20261219);
    let totalPieces = 0;
    let dot1Count = 0;
    let small2Count = 0;
    let totalCells = 0;
    let multiLineMoves = 0;
    let maxSingleMoveLines = 0;

    for (let lvl = 1; lvl <= 6; lvl++) {
      const cfg = getLevelConfig(lvl);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);

      for (let r = 0; r < 25; r++) {
        const dealt = dealRack(board, {
          mode: cfg.mode,
          assistLevel: cfg.assistLevel,
          rackIndex: r,
          score: r * 55,
          remainingGems: Object.assign({}, cfg.gems),
          gemDropRate: cfg.gemDropRate,
        }, rng);

        for (const p of dealt.rack) {
          totalPieces++;
          totalCells += p.shape.cells.length;
          if (p.shape.id === 'dot1') dot1Count++;
          if (p.shape.id === 'h2' || p.shape.id === 'v2') small2Count++;
        }

        const rem = dealt.rack.slice();
        while (rem.length > 0) {
          let best = null;
          for (let i = 0; i < rem.length; i++) {
            const p = rem[i];
            for (const pos of board.findAllPlacements(p.shape)) {
              const prev = board.previewPlacement(p.shape, pos.r, pos.c);
              const lines = prev.clearRows.length + prev.clearCols.length;
              const isCross = prev.clearRows.length > 0 && prev.clearCols.length > 0;
              const sc = lines * 100 + (isCross ? 60 : 0) + p.shape.cells.length;
              if (!best || sc > best.sc) best = { i, pos, sc };
            }
          }
          if (!best) {
            board.clearCenterRescue();
            break;
          }
          const [chosen] = rem.splice(best.i, 1);
          const res = board.applyPlacement(chosen, best.pos.r, best.pos.c);
          if (res) {
            if (res.linesCleared > maxSingleMoveLines) maxSingleMoveLines = res.linesCleared;
            if (res.linesCleared >= 2) multiLineMoves++;
          }
        }
      }
    }

    const dot1Ratio = dot1Count / totalPieces;
    const small2Ratio = small2Count / totalPieces;
    const avgCells = totalCells / totalPieces;

    assert.strictEqual(dot1Count, 0, `Expected strictly 0% 1x1 (dot1), got ${dot1Count}/${totalPieces} (${(dot1Ratio * 100).toFixed(2)}%)`);
    assert.ok(small2Ratio >= 0.05 && small2Ratio <= 0.28, `Expected healthy 1x2/2x1 ratio in [5%, 28%], got ${(small2Ratio * 100).toFixed(2)}%`);
    assert.ok(avgCells >= 3.4 && avgCells <= 4.35, `Expected healthy avg cells per piece in [3.4, 4.35], got ${avgCells.toFixed(2)}`);
    assert.ok(multiLineMoves >= 8, `Expected multi-line clears >=8 in 150 racks, got ${multiLineMoves}`);
    assert.ok(maxSingleMoveLines >= 2, `Expected max single-move lines >= 2, got ${maxSingleMoveLines}`);
  });

  // 6. 残局精准补齐与全清棋盘（All Clear）专项验证
  await runTest('Board-Aware Dealer detects 1-piece ALL CLEAR opportunity immediately', () => {
    const board = new Board();
    for (let c = 0; c < 5; c++) {
      board.grid[7][c] = { color: 'green', gem: null };
    }
    const rng = createRng(42);
    const dealt = dealRack(board, {
      mode: 'score',
      assistLevel: 'honeymoon',
      rackIndex: 2,
      score: 120,
    }, rng);

    const hasExactAllClearPiece = dealt.rack.some((p) => {
      const placements = board.findAllPlacements(p.shape);
      return placements.some((pos) => {
        const sim = board.clone();
        const res = sim.applyPlacement(p, pos.r, pos.c);
        return res && res.isAllClear;
      });
    });
    assert.strictEqual(hasExactAllClearPiece, true, 'Dealer must issue an exact All-Clear piece when 1x3 completes the whole board');
  });

  // 7. 完整模拟通关 L1（368分）、L2（40蓝钻）、L3（25蓝钻+25琥珀）
  await runTest('Simulated greedy player smoothly clears L1, L2, and L3 with combos', () => {
    const rng = createRng(777);
    for (const lvlNum of [1, 2, 3]) {
      const state = new GameState({ rng });
      state.startAdventureLevel(lvlNum, true);
      let steps = 0;
      while (state.screen === SCREENS.PLAYING && steps < 180) {
        let bestMove = null;
        for (let i = 0; i < 3; i++) {
          const piece = state.tray[i];
          if (!piece) continue;
          const placements = state.board.findAllPlacements(piece.shape);
          for (const pos of placements) {
            const prev = state.board.previewPlacement(piece.shape, pos.r, pos.c);
            const score = (prev.clearRows.length + prev.clearCols.length) * 100 + piece.shape.cells.length;
            if (!bestMove || score > bestMove.score) {
              bestMove = { slot: i, r: pos.r, c: pos.c, score };
            }
          }
        }
        assert.ok(bestMove, `Level ${lvlNum} hit unexpected deadlock at step ${steps}`);
        state.placePiece(bestMove.slot, bestMove.r, bestMove.c, null);
        steps++;
      }
      assert.strictEqual(state.screen, SCREENS.WIN, `Level ${lvlNum} should reach WIN state (ended in ${state.screen})`);
      assert.ok(state.maxCombo >= 2, `Level ${lvlNum} should achieve combos >= 2, got ${state.maxCombo}`);
    }
  });

  // 8. 真实死局检测 + 激励视频取消（盘面 100% 不变）+ 完整观看（真实清理中央 4×4 并续命）
  await runTest('Deadlock & Revive: cancelled ad keeps board 100% identical; completed ad rescues board', async () => {
    const ads = new AdAdapter();
    const state = new GameState({ ads, rng: createRng(99) });
    state.startClassicMode(true);

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        state.board.grid[r][c] = { color: 'blue', gem: null };
      }
    }
    state.board.grid[0][0] = null;
    state.tray = [
      { id: 'big1', shape: SHAPE_BY_ID.sq3, color: 'red', cellGems: {} },
      null,
      null,
    ];
    assert.strictEqual(state.board.hasAnyLegalMove(state.tray), false);
    state._triggerDeadlock();
    assert.strictEqual(state.screen, SCREENS.DEADLOCK_COUNTDOWN);

    const beforeBoardSnapshot = state.board.serialize();
    const beforeTrayId = state.tray[0].id;

    ads.setMockBehavior('cancel');
    const cancelRes = await state.requestRevive(null);
    assert.strictEqual(cancelRes.revived, false);
    assert.strictEqual(state.screen, SCREENS.DEADLOCK_COUNTDOWN);
    assert.strictEqual(state.board.serialize(), beforeBoardSnapshot);
    assert.strictEqual(state.tray[0].id, beforeTrayId);
    assert.strictEqual(state.revivedThisRun, false);

    ads.setMockBehavior('complete');
    const okRes = await state.requestRevive(null);
    assert.strictEqual(okRes.revived, true);
    assert.strictEqual(okRes.clearedCount, 16);
    assert.strictEqual(state.screen, SCREENS.PLAYING);
    assert.strictEqual(state.revivedThisRun, true);
    assert.strictEqual(state.board.hasAnyLegalMove(state.tray), true);
  });

  // 9. [v3 Audio] 15 级连击升调音阶（C4->A6）与 8 级宝石音阶严格递增
  await runTest('v3 Audio Scales: 15-level combo scale & 8-level gem scale strictly ascend', () => {
    assert.strictEqual(COMBO_SCALE_HZ.length, 15);
    for (let i = 1; i < COMBO_SCALE_HZ.length; i++) {
      assert.ok(COMBO_SCALE_HZ[i] > COMBO_SCALE_HZ[i - 1], 'Combo scale must strictly ascend');
    }
    assert.ok(GEM_SCALE_HZ.length >= 6);
    for (let i = 1; i < GEM_SCALE_HZ.length; i++) {
      assert.ok(GEM_SCALE_HZ[i] > GEM_SCALE_HZ[i - 1], 'Gem scale must strictly ascend');
    }
  });

  // 10. [v3 VFX] 粒子池 <= 260 铁闸 + 38–42ms 顿帧闪白 + 高初速 3D 碎块炸裂 + 进度 80%！红金冲刺飘带
  await runTest('v3 FX: <=260 particle cap, 40ms hit-stop, 180-420px/s 3D shards & 进度 80%！ ribbon', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const fx = new FxSystem();

    // 极限连发彩带验证粒子池硬上限 <= 260
    fx.spawnConfetti(195, 400, 400);
    assert.ok(fx.particles.length <= 260 && fx.particles.length <= MAX_PARTICLES,
      `Particles (${fx.particles.length}) exceeded cap ${MAX_PARTICLES}`);
    assert.ok(MAX_PARTICLES <= 260);

    fx.clearTransient();
    const clearedCells = [];
    for (let c = 0; c < 8; c++) {
      clearedCells.push({ r: 3, c, color: 'cyan', gem: c === 2 ? 'diamond' : null });
    }
    fx.onPlacementResult({
      placedCells: [{ r: 3, c: 0 }],
      clearedRows: [3],
      clearedCols: [2],
      clearedCells,
      linesCleared: 2,
      isAllClear: false,
      collectedGems: [{ r: 3, c: 2, gem: 'diamond' }],
    }, {
      layout,
      combo: 3,
      gainedScore: 148,
      pieceColor: 'cyan',
      targetGems: { diamond: 20 },
    });

    // 落块果冻在 35ms 处于微压阶段
    fx.update(0.035);
    const jelly = fx.getPlacedCellAnim(3, 0);
    assert.ok(jelly && jelly.scaleX > 1.05 && jelly.scaleY < 0.95);

    // 38–42ms 顿帧闪白 + 十字交叉爆闪
    assert.strictEqual(fx.clearingCells.length, 8);
    assert.ok(fx.clearingCells[0].delay >= 0.035 && fx.clearingCells[0].delay <= 0.048);
    assert.strictEqual(fx.beams.length, 2);
    assert.ok(fx.beams[0].laserDuration >= 0.035 && fx.beams[0].laserDuration <= 0.045);
    assert.strictEqual(fx.crossFlares.length, 1, 'Cross clear must spawn intersection flare');

    // 推进触发碎块炸裂，校验 3D 碎块存在且初速度高（爆发力充足）
    fx.update(0.06);
    const cubes = fx.particles.filter((p) => p.kind === 'cube');
    assert.ok(cubes.length >= 4, `Expected >=4 volumetric 3D shards, got ${cubes.length}`);
    const maxSpd = Math.max(...cubes.map((p) => Math.hypot(p.vx, p.vy)));
    assert.ok(maxSpd >= 160, `Expected explosive shard speed >=160px/s, got ${maxSpd.toFixed(1)}`);

    // 进度 80%！红金冲刺飘带与金框脉冲
    fx.spawnMilestoneRibbon(STRINGS.milestoneDone(80), layout, 80);
    assert.strictEqual(fx.ribbon.text, '进度 80%！');
    assert.strictEqual(fx.ribbon.is80, true);
    assert.ok(fx.boardGoldGlow >= 2.5);
  });

  // 11. [v3 VFX] 1.85× 超大立体宝石破箱弹出微旋 + 命中顶部 HUD 星爆 + 零 shadowBlur 铁闸
  await runTest('v3 FX: 1.85x huge gem pop, HUD impact callback, tray micro-anims & zero shadowBlur', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const hits = [];
    const fx = new FxSystem({ onGemHit: (gem, idx) => hits.push({ gem, idx }) });

    fx.triggerTrayDeal();
    fx.update(0.03);
    assert.ok(fx.getTraySlotAnim(0).alpha > 0);
    assert.strictEqual(fx.getTraySlotAnim(2).alpha, 0);

    fx.spawnPickupRipple(100, 700, 'cyan');
    assert.strictEqual(fx.slotRipples.length, 1);
    fx.spawnReturnAnim({ shape: SHAPE_BY_ID.sq2, color: 'green', cellGems: {} }, 1, 180, 420, 195, 720, 42, 21);
    assert.strictEqual(fx.isSlotReturning(1), true);

    fx.onPlacementResult({
      placedCells: [{ r: 4, c: 4 }],
      clearedRows: [4],
      clearedCols: [],
      clearedCells: [{ r: 4, c: 4, color: 'blue', gem: 'diamond' }],
      linesCleared: 1,
      isAllClear: true,
      collectedGems: [{ r: 4, c: 4, gem: 'diamond' }],
    }, {
      layout,
      combo: 3,
      gainedScore: 340,
      pieceColor: 'blue',
      targetGems: { diamond: 10 },
    });

    assert.strictEqual(fx.getPendingGemCount('diamond'), 1);
    assert.ok(fx.shockwaves.length >= 2);

    // 推进至弹出峰值（接近 1.85× 超大立体态）
    fx.update(0.125);
    const midPos = fx._evalGemPosition(fx.flyingGems[0]);
    assert.ok(midPos.visible && midPos.scale >= 1.70, `Expected huge gem pop scale >=1.70, got ${midPos.scale.toFixed(2)}`);

    // 推进至命中顶部计数器
    for (let i = 0; i < 40; i++) fx.update(0.02);
    assert.strictEqual(fx.getPendingGemCount('diamond'), 0);
    assert.strictEqual(hits.length, 1);
    assert.strictEqual(hits[0].gem, 'diamond');
    assert.ok(fx.particles.length <= MAX_PARTICLES);

    // 静态扫描 wechat-minigame/src 确保零 shadowBlur（稳 60fps 铁闸）
    const srcRoot = path.join(__dirname, '..', 'wechat-minigame', 'src');
    function scanNoShadowBlur(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) scanNoShadowBlur(full);
        else if (e.name.endsWith('.js')) {
          const code = fs.readFileSync(full, 'utf8');
          assert.ok(!/\.shadowBlur\s*=/.test(code), `Forbidden shadowBlur assignment found in ${full}`);
        }
      }
    }
    scanNoShadowBlur(srcRoot);
  });

  // 12. [v5 Audio Assets] 校验全部 33 条 MP3 文件存在、有效 MP3 头且总大小 <= 260 KB
  await runTest('v5 MP3 Asset Pack: all 33 SFX + Voice MP3 files exist, valid MP3 headers, total <= 260 KB', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    const sfxFiles = Object.values(SFX_MANIFEST);
    const voiceFiles = Object.values(VOICE_MANIFEST).map((v) => v.file);
    const allFiles = sfxFiles.concat(voiceFiles);
    assert.strictEqual(allFiles.length, 33, `Expected 33 total MP3 assets, got ${allFiles.length}`);

    let totalBytes = 0;
    for (const file of allFiles) {
      const full = path.join(sfxDir, file);
      assert.ok(fs.existsSync(full), `Missing required MP3 asset: ${file}`);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length >= 300, `MP3 asset too small/corrupt: ${file} (${buf.length} bytes)`);
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      assert.ok(isId3 || isFrameSync, `Invalid MP3 header in ${file}: 0x${buf[0].toString(16)} 0x${buf[1].toString(16)}`);
      totalBytes += buf.length;
    }
    assert.ok(totalBytes <= 260 * 1024, `Total MP3 size ${totalBytes} bytes exceeds 260 KB ceiling`);
  });

  // 13. [v5 SoundEngine] 统一 _playAssetEvent 钩子、全事件映射、Combo 1→12 映射与 playbackRate 单调上扬
  await runTest('v5 SoundEngine: unified _playAssetEvent hook, full event mapping & Combo 1-12 ascending pitch', () => {
    assert.ok(MASTER_LPF_HZ >= 9500 && MASTER_LPF_HZ <= 11000, `Master LPF must be 9500-11000Hz, got ${MASTER_LPF_HZ}`);

    let fakeNow = 10000;
    const sound = new SoundEngine({ nowFn: () => fakeNow });
    const events = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      events.push({ eventName, assetFile, opts });
      return true;
    };

    sound.playTap();
    sound.playPickup(4);
    sound.playPlace(4);
    sound.playPlace(9);
    sound.playInvalid();
    sound.playGemCollect(1);
    sound.playGemHit(0);
    sound.playGemHit(5);
    sound.playMilestone();
    sound.playTick();
    sound.playFail();
    sound.playReviveBlast();

    const mapped = new Map(events.map((e) => [e.eventName + ':' + e.assetFile, e]));
    assert.ok(mapped.has('tap:tap.mp3'));
    assert.ok(mapped.has('pickup:pickup.mp3'));
    assert.ok(mapped.has('place:place.mp3'));
    assert.ok(mapped.has('place:place_big.mp3'));
    assert.ok(mapped.has('invalid:invalid.mp3'));
    assert.ok(mapped.has('gemCollect:gem_break.mp3'));
    assert.ok(mapped.has('gemHit:gem_hit_0.mp3'));
    assert.ok(mapped.has('gemHit:gem_hit_5.mp3'));
    assert.ok(mapped.has('milestone:milestone_80.mp3'));
    assert.ok(mapped.has('tick:tick.mp3'));
    assert.ok(mapped.has('fail:fail.mp3'));
    assert.ok(mapped.has('reviveBlast:revive.mp3'));

    // 验证 Combo 1→12 映射与 playbackRate 严格单调上扬
    const clearEvents = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      if (eventName === 'clear') clearEvents.push({ assetFile, rate: opts.playbackRate });
      return true;
    };
    for (let c = 1; c <= 12; c++) {
      fakeNow += 2000;
      sound.playClear(1, c, false, false);
    }
    assert.strictEqual(clearEvents.length, 12);
    for (let c = 1; c <= 8; c++) {
      assert.strictEqual(clearEvents[c - 1].assetFile, `clear_c${c}.mp3`);
      assert.strictEqual(clearEvents[c - 1].rate, 1);
    }
    for (let c = 9; c <= 12; c++) {
      assert.strictEqual(clearEvents[c - 1].assetFile, 'clear_c8.mp3');
      assert.ok(
        clearEvents[c - 1].rate > clearEvents[c - 2].rate,
        `Combo ${c} playbackRate (${clearEvents[c - 1].rate}) must strictly exceed Combo ${c - 1} (${clearEvents[c - 2].rate})`
      );
    }
  });

  // 14. [v5 Voiceover] 中文人声播报冷却防重叠（>=900ms）、高优先级抢占（全清/过关）与 sfxEnabled 开关控制
  await runTest('v5 Chinese Voiceover: >=900ms cooldown, high-priority preemption & sfxEnabled gate', () => {
    let fakeNow = 5000;
    const sound = new SoundEngine({ nowFn: () => fakeNow });
    const captured = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      captured.push({ eventName, assetFile, opts });
      return true;
    };

    // 双行消除触发 voice_good.mp3
    sound.playClear(2, 1, false, false);
    assert.ok(captured.some((e) => e.assetFile === 'clear_multi_layer.mp3'), 'Multi-line clear must layer clear_multi_layer.mp3');
    assert.strictEqual(captured.filter((e) => e.opts.category === 'voice').length, 1);
    assert.strictEqual(captured.find((e) => e.opts.category === 'voice').assetFile, 'voice_good.mp3');

    // 300ms 内普通连击人声应被冷却防撞拦截
    fakeNow += 300;
    sound.playClear(3, 4, false, false);
    assert.strictEqual(captured.filter((e) => e.opts.category === 'voice').length, 1, 'Normal voice within 900ms must be suppressed');

    // 高优先级全清可在冷却内抢占播报 voice_allclear.mp3（且 playClear 带 isAllClear=true 时不撞普通人声）
    fakeNow += 100;
    sound.playClear(2, 5, true, true);
    sound.playAllClear();
    const voicesAfterAllClear = captured.filter((e) => e.opts.category === 'voice');
    assert.strictEqual(voicesAfterAllClear.length, 2);
    assert.strictEqual(voicesAfterAllClear[1].assetFile, 'voice_allclear.mp3');

    // 过关最高优先级播报 voice_win.mp3
    fakeNow += 200;
    sound.playWin();
    const voicesAfterWin = captured.filter((e) => e.opts.category === 'voice');
    assert.strictEqual(voicesAfterWin.length, 3);
    assert.strictEqual(voicesAfterWin[2].assetFile, 'voice_win.mp3');

    // 关闭 sfxEnabled 后，调用真实 _playAssetEvent 应完全静音（SFX + 人声均不触发）
    const gated = new SoundEngine({ nowFn: () => (fakeNow += 2000) });
    gated.setSfxEnabled(false);
    assert.strictEqual(gated._playAssetEvent('tap', 'tap.mp3', { category: 'ops' }), false);
    assert.strictEqual(gated._tryPlayVoice('good'), false);
  });

  // 15. [v5 Dual Platform] 模拟微信（WebAudio+FS 与 InnerAudioContext 池）、浏览器 HTTP（零 assets/sfx 404）与离线降级 0 报错
  await runTest('v5 Dual-Platform Playback: WeChat WebAudio/InnerAudio pool, Browser HTTP path & offline fallback', async () => {
    // A. 模拟微信小游戏 WebAudio + FileSystemManager.readFile + decodeAudioData
    const readPaths = [];
    let wxSourcesStarted = 0;
    const prevWx = global.wx;
    global.wx = {
      createWebAudioContext: () => ({
        sampleRate: 44100,
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => ({ gain: { setValueAtTime() {}, value: 1 }, connect() {} }),
        createBiquadFilter: () => ({ type: 'lowpass', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} }),
        decodeAudioData: (_ab, cb) => {
          const fakeBuf = { duration: 0.4, sampleRate: 44100 };
          if (cb) cb(fakeBuf);
          return Promise.resolve(fakeBuf);
        },
        createBufferSource: () => ({
          buffer: null,
          playbackRate: { setValueAtTime() {}, value: 1 },
          connect() {},
          start() { wxSourcesStarted++; },
        }),
      }),
      getFileSystemManager: () => ({
        readFile: ({ filePath, success }) => {
          readPaths.push(filePath);
          if (success) success({ data: new ArrayBuffer(16) });
        },
      }),
    };
    try {
      const wxSound = new SoundEngine();
      assert.strictEqual(wxSound._getAssetBasePath(), 'assets/sfx/');
      await wxSound._loadDecodedAsset('clear_c1.mp3');
      wxSound.playClear(1, 1, false, false);
      assert.strictEqual(readPaths[0], 'assets/sfx/clear_c1.mp3');
      assert.strictEqual(wxSourcesStarted, 1);
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }

    // B. 模拟老版本微信（无 WebAudio，降级至 wx.createInnerAudioContext 复用池）
    let innerPlays = 0;
    const innerSrcs = [];
    global.wx = {
      createInnerAudioContext: () => {
        const obj = {
          src: '',
          volume: 1,
          playbackRate: 1,
          _onEnd: null,
          onEnded(fn) { this._onEnd = fn; },
          onError() {},
          play() {
            innerPlays++;
            innerSrcs.push(this.src);
            if (this._onEnd) this._onEnd();
          },
          stop() {},
        };
        return obj;
      },
    };
    try {
      const wxLegacy = new SoundEngine();
      wxLegacy.playPickup(4);
      wxLegacy.playPlace(4);
      assert.strictEqual(innerPlays, 2);
      assert.deepStrictEqual(innerSrcs, ['assets/sfx/pickup.mp3', 'assets/sfx/place.mp3']);
      assert.strictEqual(wxLegacy._innerAudioPool.length, 1, 'InnerAudioContext pool must reuse idle instance');
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }

    // C. 模拟浏览器 HTTP 环境（必须走 wechat-minigame/assets/sfx/，绝不请求 assets/sfx/）
    const fetchedUrls = [];
    const prevWin = global.window;
    const prevDoc = global.document;
    const prevFetch = global.fetch;
    global.window = {
      location: { protocol: 'http:' },
      AudioContext: function MockAC() {
        this.sampleRate = 44100;
        this.currentTime = 0;
        this.state = 'running';
        this.destination = {};
        this.createGain = () => ({ gain: { setValueAtTime() {}, value: 1 }, connect() {} });
        this.createBiquadFilter = () => ({ type: 'lowpass', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} });
        this.decodeAudioData = () => Promise.resolve({ duration: 0.4 });
        this.createBufferSource = () => ({
          buffer: null,
          playbackRate: { setValueAtTime() {}, value: 1 },
          connect() {},
          start() {},
        });
      },
    };
    global.document = {};
    global.fetch = (u) => {
      fetchedUrls.push(u);
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    };
    try {
      const webSound = new SoundEngine();
      assert.strictEqual(webSound._getAssetBasePath(), 'wechat-minigame/assets/sfx/');
      await webSound._loadDecodedAsset('win.mp3');
      assert.deepStrictEqual(fetchedUrls, ['wechat-minigame/assets/sfx/win.mp3']);
    } finally {
      if (prevWin === undefined) delete global.window; else global.window = prevWin;
      if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
      if (prevFetch === undefined) delete global.fetch; else global.fetch = prevFetch;
    }

    // D. 离线 / Node 降级环境：全事件 0 报错且不发任何网络请求
    const offlineSound = new SoundEngine();
    assert.strictEqual(offlineSound._getAssetBasePath(), null);
    offlineSound.playTap();
    offlineSound.playPickup(4);
    offlineSound.playPlace(6);
    offlineSound.playInvalid();
    offlineSound.playClear(3, 5, true, false);
    offlineSound.playGemCollect(0);
    offlineSound.playGemHit(2);
    offlineSound.playMilestone();
    offlineSound.playAllClear();
    offlineSound.playWin();
    offlineSound.playTick();
    offlineSound.playFail();
    offlineSound.playReviveBlast();
  });

  // 16. [v5 Backward Compat] Combo 1-6 半音 [0,1,2,3,5,6] 严格递增 + 兼容缓冲导出紧凑无削顶
  await runTest('v5 Backward Compat: Combo semitones [0,1,2,3,5,6] & compact renderSfxBuffer/renderBgmStepBuffer', () => {
    assert.deepStrictEqual(COMBO_CHORD_SEMITONES.slice(0, 6), [0, 1, 2, 3, 5, 6]);
    assert.strictEqual(COMBO_CHORD_SEMITONES.length, 15);
    for (let i = 1; i < COMBO_CHORD_SEMITONES.length; i++) {
      assert.ok(COMBO_CHORD_SEMITONES[i] > COMBO_CHORD_SEMITONES[i - 1]);
    }
    const clearBuf = renderSfxBuffer('clear', { linesCleared: 1, combo: 1, isCross: false }, 44100);
    assert.ok(clearBuf instanceof Float32Array && clearBuf.length <= 44100 * 0.50, 'Compact clear buffer must be <= 0.50s');
    const bgmBuf = renderBgmStepBuffer(0, 44100);
    assert.ok(bgmBuf instanceof Float32Array && bgmBuf.length > 0);
  });


  // 17. [v6 Audio Fidelity] 33 条 MP3 存在且总体积严格 <= 220 KB（立体声板式光泽 + 商业人声融合）
  await runTest('v6 Audio Pack Contract: 33 MP3 assets exist, valid headers & total size <= 220 KB', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    const allFiles = Object.values(SFX_MANIFEST).concat(Object.values(VOICE_MANIFEST).map((v) => v.file));
    assert.strictEqual(allFiles.length, 33, `Expected 33 v6 MP3 assets, got ${allFiles.length}`);

    let totalBytes = 0;
    for (const file of allFiles) {
      const full = path.join(sfxDir, file);
      assert.ok(fs.existsSync(full), `Missing v6 MP3 asset: ${file}`);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length >= 400, `v6 MP3 asset too small: ${file} (${buf.length} bytes)`);
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      assert.ok(isId3 || isFrameSync, `Invalid MP3 header in ${file}`);
      totalBytes += buf.length;
    }
    assert.ok(
      totalBytes <= 220 * 1024,
      `v6 total MP3 size ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KB) exceeds 220 KB ceiling`
    );
  });

  // 18. [v6 Golden Timing & Routing] 消除人声黄金卡点 delayMs <= 60ms (40-48ms)、全清 65ms、通关 240ms、高优先级防撞与双端零 404
  await runTest('v6 Golden Voice Timing (40-48ms clear / 65ms allClear / 240ms win), preemption & dual-platform zero-404', () => {
    let fakeNow = 20000;
    const sound = new SoundEngine({ nowFn: () => fakeNow });
    const voiceEvents = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      if (opts && opts.category === 'voice') {
        voiceEvents.push({ eventName, assetFile, delayMs: opts.delayMs, priority: opts.params.priority });
      }
      return true;
    };

    // 普通消除/多行/连击人声全部命中 40-48ms（严格 <= 60ms）黄金融合卡点
    sound.playClear(2, 1, false, false);
    fakeNow += 1200;
    sound.playClear(3, 4, false, false);
    fakeNow += 1200;
    sound.playClear(4, 6, true, false);
    fakeNow += 1200;
    sound.playClear(2, 8, false, false);

    assert.strictEqual(voiceEvents.length, 4);
    const clearDelays = voiceEvents.map((e) => e.delayMs);
    for (const d of clearDelays) {
      assert.ok(d >= 40 && d <= 48 && d <= 60, `Expected clear voice delayMs in [40, 48] (<=60), got ${d}`);
    }
    assert.deepStrictEqual(
      voiceEvents.map((e) => e.assetFile),
      ['voice_good.mp3', 'voice_great.mp3', 'voice_perfect.mp3', 'voice_unbelievable.mp3']
    );

    // 冷却期内高优先级全清（65ms）与通关（240ms）可抢占且不撞音
    fakeNow += 150;
    sound.playClear(2, 5, true, true); // isAllClear=true 让位
    sound.playAllClear();
    fakeNow += 150;
    sound.playWin();

    assert.strictEqual(voiceEvents.length, 6);
    assert.strictEqual(voiceEvents[4].assetFile, 'voice_allclear.mp3');
    assert.strictEqual(voiceEvents[4].delayMs, 65);
    assert.strictEqual(voiceEvents[5].assetFile, 'voice_win.mp3');
    assert.strictEqual(voiceEvents[5].delayMs, 240);

    // 双端零 404 路径再次校验（微信 assets/sfx/ vs 浏览器 HTTP wechat-minigame/assets/sfx/）
    const prevWx = global.wx;
    global.wx = {};
    try {
      assert.strictEqual(sound._resolveAssetUrl('clear_c1.mp3'), 'assets/sfx/clear_c1.mp3');
    } finally {
      if (prevWx === undefined) delete global.wx; else global.wx = prevWx;
    }
    const prevWin = global.window;
    const prevDoc = global.document;
    global.window = { location: { protocol: 'https:' } };
    global.document = {};
    try {
      assert.strictEqual(sound._resolveAssetUrl('clear_c1.mp3'), 'wechat-minigame/assets/sfx/clear_c1.mp3');
    } finally {
      if (prevWin === undefined) delete global.window; else global.window = prevWin;
      if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
    }
  });

  // 19. [v7 Voice Announcer] 6 条中文播音员人声升级校验（措辞/体积 4-10 KB/完整 MP3 头 + 0 英文字母）
  await runTest('v7 Voice Announcer Contract: 6 refined Chinese announcer voices (4-10 KB each, 0 English)', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    assert.strictEqual(VOICE_MANIFEST.good.text, '漂亮！');
    assert.strictEqual(VOICE_MANIFEST.great.text, '太棒啦！');
    assert.strictEqual(VOICE_MANIFEST.perfect.text, '完美！');
    assert.strictEqual(VOICE_MANIFEST.unbelievable.text, '不可思议！');
    assert.strictEqual(VOICE_MANIFEST.allclear.text, '全清啦！');
    assert.strictEqual(VOICE_MANIFEST.win.text, '过关啦！');

    const asciiLetters = /[A-Za-z]/;
    for (const [key, spec] of Object.entries(VOICE_MANIFEST)) {
      assert.ok(!asciiLetters.test(spec.text), `Voice text ${key} must have 0 English letters: ${spec.text}`);
      const full = path.join(sfxDir, spec.file);
      const sz = fs.statSync(full).size;
      assert.ok(sz >= 4000 && sz <= 10500, `v7 voice ${spec.file} expected 4-10 KB, got ${sz} bytes`);
    }
  });

  // 20. [v9 Pure Dealer Feel] L1-L3 高即时消除手感、0 块 1x1、L1 开局零巨砖堵塞与高频全清回归
  await runTest('v9 Pure Dealer Feel: L1-L3 high immediate-clear feel, zero 1x1, zero opening sq3 brick clog & frequent All-Clears', () => {
    // A. 验证 L1 开局第 1 轮不再出现 v3/v8 的 sq3 巨砖 0 消卡手
    const l1Cfg = getLevelConfig(1);
    const l1Board = new Board();
    l1Board.loadPreset(l1Cfg.preset, CHAR_TO_CELL);
    const l1First = dealRack(l1Board, {
      mode: l1Cfg.mode,
      assistLevel: l1Cfg.assistLevel,
      rackIndex: 0,
      score: 0,
      remainingGems: {},
      gemDropRate: 0,
    }, createRng(20261219));
    assert.ok(l1First.meta.plannedClears >= 1, `L1 Rack0 must plan >=1 clear, got ${l1First.meta.plannedClears}`);
    assert.ok(l1First.rack.every((p) => p.shape.id !== 'dot1' && p.shape.id !== 'sq3'),
      `L1 Rack0 must not deal dot1 or sq3 brick: ${l1First.rack.map((p) => p.shape.id).join(',')}`);

    // B. 多随机种子 L1–L3 蜜月期高即时消除率 + 高频全清 + 0% 1x1 + 100% 可解
    const seeds = [20261219, 777, 42, 1337, 202601];
    let totalRacks = 0;
    let solvableRacks = 0;
    let nonEmptyRacks = 0;
    let nonEmptyImmediateClearRacks = 0;
    let dot1Count = 0;
    let sq3BigLCount = 0;
    let totalPieces = 0;
    let totalCells = 0;
    let allClears = 0;

    for (const seed of seeds) {
      const rng = createRng(seed);
      for (let lvl = 1; lvl <= 3; lvl++) {
        const cfg = getLevelConfig(lvl);
        const board = new Board();
        board.loadPreset(cfg.preset, CHAR_TO_CELL);

        for (let r = 0; r < 18; r++) {
          const dealt = dealRack(board, {
            mode: cfg.mode,
            assistLevel: cfg.assistLevel,
            rackIndex: r,
            score: r * 45,
            remainingGems: Object.assign({}, cfg.gems),
            gemDropRate: cfg.gemDropRate,
          }, rng);
          totalRacks++;
          if (hasFullRackSolution(board, dealt.rack)) solvableRacks++;

          const wasNonEmpty = board.countOccupied() > 0;
          let hasImmediateClear = false;
          for (const p of dealt.rack) {
            totalPieces++;
            totalCells += p.shape.cells.length;
            if (p.shape.id === 'dot1') dot1Count++;
            if (p.shape.id === 'sq3' || p.shape.id.startsWith('bigL')) sq3BigLCount++;
            if (!hasImmediateClear) {
              for (const pos of board.findAllPlacements(p.shape)) {
                if (board.previewPlacement(p.shape, pos.r, pos.c).willClear) {
                  hasImmediateClear = true;
                  break;
                }
              }
            }
          }
          if (wasNonEmpty) {
            nonEmptyRacks++;
            if (hasImmediateClear) nonEmptyImmediateClearRacks++;
          }

          const rem = dealt.rack.slice();
          while (rem.length > 0) {
            let best = null;
            for (let i = 0; i < rem.length; i++) {
              const p = rem[i];
              for (const pos of board.findAllPlacements(p.shape)) {
                const sim = board.clone();
                const res = sim.applyPlacement(p, pos.r, pos.c);
                if (!res) continue;
                let sc = res.linesCleared * 260 + (res.linesCleared >= 2 ? res.linesCleared * 260 : 0) + (res.isAllClear ? 2200 : 0) - sim.countOccupied() * 2.4;
                for (let rr = 0; rr < 8; rr++) {
                  let cnt = 0;
                  for (let cc = 0; cc < 8; cc++) if (sim.grid[rr][cc]) cnt++;
                  if (cnt >= 6) sc += cnt * 10;
                }
                for (let cc = 0; cc < 8; cc++) {
                  let cnt = 0;
                  for (let rr = 0; rr < 8; rr++) if (sim.grid[rr][cc]) cnt++;
                  if (cnt >= 6) sc += cnt * 10;
                }
                if (!best || sc > best.sc) best = { i, pos, sc };
              }
            }
            if (!best) break;
            const [ch] = rem.splice(best.i, 1);
            const res = board.applyPlacement(ch, best.pos.r, best.pos.c);
            if (res && res.isAllClear) allClears++;
          }
        }
      }
    }

    const immRate = nonEmptyImmediateClearRacks / nonEmptyRacks;
    const avgCells = totalCells / totalPieces;
    assert.strictEqual(dot1Count, 0, `Expected 0% dot1 in L1-L3 honeymoon, got ${dot1Count}`);
    assert.strictEqual(solvableRacks, totalRacks, `Expected 100% solvable in L1-L3, got ${solvableRacks}/${totalRacks}`);
    assert.ok(immRate >= 0.72, `Expected >=72% non-empty racks with immediate clear in L1-L3, got ${(immRate * 100).toFixed(2)}%`);
    assert.ok(sq3BigLCount / totalPieces <= 0.02, `Expected <=2% sq3/bigL in L1-L3 honeymoon, got ${sq3BigLCount}/${totalPieces}`);
    assert.ok(avgCells >= 3.4 && avgCells <= 4.3, `Expected healthy avgCells [3.4, 4.3] in L1-L3, got ${avgCells.toFixed(2)}`);
    assert.ok(allClears >= 50, `Expected high All-Clear frequency (>=50 in 270 racks), got ${allClears}`);
  });

  // 打印结果摘要
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      console.log(`  [PASS] ${r.name}`);
    } else {
      failed++;
      console.error(`  [FAIL] ${r.name}\n         ${r.err.stack || r.err.message}`);
    }
  }
  console.log(`\nUnit Test Summary: ${results.length - failed}/${results.length} passed.`);
  if (failed > 0) process.exit(1);
}

main();
