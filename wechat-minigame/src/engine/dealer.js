'use strict';

const { SHAPES, SHAPE_BY_ID, REGULAR_SHAPES, MEDIUM_LARGE_SHAPES } = require('../config/shapes');
const { TILE_COLOR_KEYS } = require('../config/palette');
const { BOARD_SIZE } = require('./board');

/**
 * v9 还原 v2 灵魂的棋盘感知智能发牌引擎（Pure Dealer Feel · Zero 1×1）
 *
 * 设计宗旨（根治 v3 改发牌带来的三大副作用，100% 还原并升华 v2「拿到 3 块一放进去啪一下就消」的爽感）：
 * 1. 仅剔除 1×1 单格块（dot1 常规池 0.00%），绝不连坐误杀 1×2 / 2×1（恢复自然健康权重，同轮最多自然出现 1 块）；
 * 2. 彻底删除 v3 的大块尺寸霸凌加分（cellLen*4.8+16+12）与废步铺垫加分（setupCrossBonus），
 *    恢复 honeymoon（L1–L3）与 rescue 的 allowTier3=false（仅当 tier 3 大块当下就能直接多行同消或一步全清时特批入选）；
 * 3. 绝对优先「当下立刻能消 + 多行连消 + 丝滑无 1×1 全清」：
 *    - 当存在当下可消除块时，绝不因 topK 随机抽到 0 消块稀释手感；
 *    - 精准全清规划器完整保留 v2 丝滑全清体验，用 >=2 格合法块与 h2..h5 / v2..v5 严丝合缝清盘（6 空缺自动拆 4+2 防留 1 格孤洞）；
 * 4. 中后期关卡（assisted -> balanced -> strategic）与经典无尽模式平滑回归空间博弈与真实死局 → 激励救盘闭环。
 */
const ASSIST_PROFILES = {
  honeymoon: {
    assistChance: 0.96,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 480,
    multiLineBonus: 185,
    crossClearBonus: 120,
    singleLineBonus: 96,
    finisherWeight: 1.0,
    topK: 2,
  },
  assisted: {
    assistChance: 0.80,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 340,
    multiLineBonus: 135,
    crossClearBonus: 90,
    singleLineBonus: 70,
    finisherWeight: 0.72,
    topK: 3,
  },
  balanced: {
    assistChance: 0.52,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 220,
    multiLineBonus: 90,
    crossClearBonus: 60,
    singleLineBonus: 46,
    finisherWeight: 0.30,
    topK: 5,
  },
  strategic: {
    assistChance: 0.24,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 130,
    multiLineBonus: 55,
    crossClearBonus: 35,
    singleLineBonus: 26,
    finisherWeight: 0,
    topK: 7,
  },
  rescue: {
    assistChance: 0.98,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 440,
    multiLineBonus: 175,
    crossClearBonus: 110,
    singleLineBonus: 92,
    finisherWeight: 0.90,
    topK: 2,
  },
};

function createRng(seed) {
  let s = (seed >>> 0) || 123456789;
  return function rng() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getProfileForContext(ctx) {
  if (ctx.isRescue) return ASSIST_PROFILES.rescue;
  if (ctx.mode === 'classic') {
    if (ctx.score < 260) return ASSIST_PROFILES.assisted;
    if (ctx.score < 1050) return ASSIST_PROFILES.balanced;
    return ASSIST_PROFILES.strategic;
  }
  const baseKey = ctx.assistLevel || 'balanced';
  if (ctx.rackIndex < 2 && baseKey === 'balanced') {
    return ASSIST_PROFILES.assisted;
  }
  return ASSIST_PROFILES[baseKey] || ASSIST_PROFILES.balanced;
}

function pickWeightedShape(candidates, rng) {
  let total = 0;
  for (let i = 0; i < candidates.length; i++) {
    total += Math.max(0.1, candidates[i].weight || 1);
  }
  let roll = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= Math.max(0.1, candidates[i].weight || 1);
    if (roll <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function pickDistinctColor(usedColors, rng) {
  const pool = TILE_COLOR_KEYS.filter((c) => !usedColors.has(c));
  const list = pool.length > 0 ? pool : TILE_COLOR_KEYS;
  return list[Math.floor(rng() * list.length)];
}

function attachGemsToPiece(shape, ctx, rng) {
  const cellGems = {};
  if (!ctx.remainingGems) return cellGems;

  const neededTypes = Object.keys(ctx.remainingGems).filter((k) => ctx.remainingGems[k] > 0);
  if (neededTypes.length === 0) return cellGems;

  const totalRemaining = neededTypes.reduce((acc, k) => acc + ctx.remainingGems[k], 0);
  const baseRate = ctx.gemDropRate || 0.45;
  const rate = totalRemaining <= 6 ? Math.min(0.85, baseRate + 0.25) : baseRate;

  let attached = 0;
  const maxGemsPerPiece = shape.cells.length >= 4 ? 2 : 1;
  for (let i = 0; i < shape.cells.length && attached < maxGemsPerPiece; i++) {
    if (rng() < rate) {
      let roll = rng() * totalRemaining;
      let chosen = neededTypes[0];
      for (const t of neededTypes) {
        roll -= ctx.remainingGems[t];
        if (roll <= 0) {
          chosen = t;
          break;
        }
      }
      cellGems[i] = chosen;
      attached++;
    }
  }
  return cellGems;
}

function countActiveLines(board) {
  let activeRows = 0;
  let activeCols = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board.grid[r][c] !== null) {
        activeRows++;
        break;
      }
    }
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (board.grid[r][c] !== null) {
        activeCols++;
        break;
      }
    }
  }
  return { activeRows, activeCols };
}

/**
 * 精准全清规划器（v9：完整找回 v2 高频全清爽感，且绝不吐出 dot1！）
 * 1. 先检查全部 >=2 格常规形态能否 1 步直接全清棋盘（含 h2/v2、h3/v3、sq2、l3、h4/v4、h5/v5 等）；
 * 2. 若仅剩 1~2 个活跃行/列，按连续空缺长度严丝合缝配发 h2..h5 或 v2..v5：
 *    - 当连续空缺恰好为 6 格时，自动先发 4 格（留 2 格给下一槽完美收尾），避免发 5 格留下 1 格孤洞！
 */
function tryPlanAllClearStep(board, profile) {
  if (profile.finisherWeight < 0.6) return null;
  const occ = board.countOccupied();
  if (occ === 0 || occ > 16) return null;

  // 1. 优先搜索能一步直接全清棋盘的任何 >=2 格合法块（绝不包含 dot1）
  let bestDirect = null;
  for (let i = 0; i < REGULAR_SHAPES.length; i++) {
    const shape = REGULAR_SHAPES[i];
    const placements = board.findAllPlacements(shape);
    for (let j = 0; j < placements.length; j++) {
      const pos = placements[j];
      const preview = board.previewPlacement(shape, pos.r, pos.c);
      const lines = preview.clearRows.length + preview.clearCols.length;
      if (lines === 0) continue;
      const clearedEst = preview.clearRows.length * BOARD_SIZE +
        preview.clearCols.length * BOARD_SIZE -
        preview.clearRows.length * preview.clearCols.length;
      if (occ + shape.cells.length - clearedEst <= 0) {
        // 优先消更多行，其次优先略饱满的形态（仍允许 h2/v2 一步全清）
        const sc = 1200 + lines * 120 + shape.cells.length * 10;
        if (!bestDirect || sc > bestDirect.score) {
          bestDirect = {
            shape,
            placement: pos,
            lines,
            isCross: preview.clearRows.length > 0 && preview.clearCols.length > 0,
            isAllClear: true,
            score: sc,
          };
        }
      }
    }
  }
  if (bestDirect) return bestDirect;

  // 2. 统计活跃行/列，沿剩余 <=2 行或 <=2 列用 >=2 格条块顺畅推进全清
  const rowCounts = new Array(BOARD_SIZE).fill(0);
  const colCounts = new Array(BOARD_SIZE).fill(0);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board.grid[r][c] !== null) {
        rowCounts[r]++;
        colCounts[c]++;
      }
    }
  }

  const activeRows = [];
  const activeCols = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (rowCounts[i] > 0) activeRows.push({ idx: i, count: rowCounts[i] });
    if (colCounts[i] > 0) activeCols.push({ idx: i, count: colCounts[i] });
  }

  const hShapes = { 2: SHAPE_BY_ID.h2, 3: SHAPE_BY_ID.h3, 4: SHAPE_BY_ID.h4, 5: SHAPE_BY_ID.h5 };
  const vShapes = { 2: SHAPE_BY_ID.v2, 3: SHAPE_BY_ID.v3, 4: SHAPE_BY_ID.v4, 5: SHAPE_BY_ID.v5 };

  if (activeRows.length <= activeCols.length && activeRows.length <= 2) {
    activeRows.sort((a, b) => b.count - a.count);
    for (let k = 0; k < activeRows.length; k++) {
      const targetRow = activeRows[k].idx;
      let bestStart = -1;
      let bestLen = 0;
      let curStart = -1;
      let curLen = 0;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board.grid[targetRow][c] === null) {
          if (curStart === -1) curStart = c;
          curLen++;
          if (curLen > bestLen) {
            bestLen = curLen;
            bestStart = curStart;
          }
        } else {
          curStart = -1;
          curLen = 0;
        }
      }
      if (bestLen >= 2) {
        // 关键无 1×1 技巧：连续空缺恰为 6 格时拆成 4+2（而非 5+1），确保下一块可无缝全清！
        const len = bestLen === 6 ? 4 : Math.min(5, bestLen);
        const shape = hShapes[len];
        if (shape && board.canPlace(shape, targetRow, bestStart)) {
          const preview = board.previewPlacement(shape, targetRow, bestStart);
          return {
            shape,
            placement: { r: targetRow, c: bestStart },
            lines: preview.clearRows.length + preview.clearCols.length,
            isCross: preview.clearRows.length > 0 && preview.clearCols.length > 0,
            isAllClear: activeRows.length === 1 && preview.clearRows.includes(targetRow),
            score: 999,
          };
        }
      }
    }
  }

  if (activeCols.length <= 2) {
    activeCols.sort((a, b) => b.count - a.count);
    for (let k = 0; k < activeCols.length; k++) {
      const targetCol = activeCols[k].idx;
      let bestStart = -1;
      let bestLen = 0;
      let curStart = -1;
      let curLen = 0;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (board.grid[r][targetCol] === null) {
          if (curStart === -1) curStart = r;
          curLen++;
          if (curLen > bestLen) {
            bestLen = curLen;
            bestStart = curStart;
          }
        } else {
          curStart = -1;
          curLen = 0;
        }
      }
      if (bestLen >= 2) {
        const len = bestLen === 6 ? 4 : Math.min(5, bestLen);
        const shape = vShapes[len];
        if (shape && board.canPlace(shape, bestStart, targetCol)) {
          const preview = board.previewPlacement(shape, bestStart, targetCol);
          return {
            shape,
            placement: { r: bestStart, c: targetCol },
            lines: preview.clearRows.length + preview.clearCols.length,
            isCross: preview.clearRows.length > 0 && preview.clearCols.length > 0,
            isAllClear: activeCols.length === 1 && preview.clearCols.includes(targetCol),
            score: 999,
          };
        }
      }
    }
  }

  return null;
}

function evaluateShapeOnBoard(board, shape, profile, usedShapeIds) {
  const placements = board.findAllPlacements(shape);
  if (placements.length === 0) return null;

  let bestScore = -1e9;
  let bestPlacement = null;
  let bestLines = 0;
  let bestCross = false;
  let bestAllClear = false;
  const beforeOcc = board.countOccupied();
  const inFinisherWindow = profile.finisherWeight > 0 && beforeOcc > 0 && beforeOcc <= 20;
  const cellLen = shape.cells.length;

  for (let i = 0; i < placements.length; i++) {
    const pos = placements[i];
    const preview = board.previewPlacement(shape, pos.r, pos.c);
    const rCleared = preview.clearRows.length;
    const cCleared = preview.clearCols.length;
    const lines = rCleared + cCleared;
    const isCross = rCleared > 0 && cCleared > 0;

    let score = 0;
    const afterOccEstimate = beforeOcc + cellLen -
      (rCleared * BOARD_SIZE + cCleared * BOARD_SIZE - rCleared * cCleared);

    // 1. 当下立刻消除 / 多行同消 / 全清 绝对优先（彻底移除 v3 尺寸霸凌与 setupCrossBonus！）
    if (lines > 0 && afterOccEstimate <= 0) {
      score += profile.allClearBonus;
    }
    if (lines >= 2) {
      score += lines * profile.multiLineBonus;
      if (isCross) {
        score += profile.crossClearBonus || 0;
      }
    } else if (lines === 1) {
      score += profile.singleLineBonus;
    } else {
      // 未消行时仅保留 v2 风格极克制的格数微调（<= +10），绝不压倒当下立即消除！
      score += Math.min(cellLen, 5) * 2.0;
    }

    // 2. 盘面紧凑度与全清清扫评估（完全沿用 v2 简洁平衡公式）
    if (lines > 0 || inFinisherWindow || i % 2 === 0 || placements.length <= 16) {
      const sim = board.clone();
      sim.applyPlacement({ shape, color: 'green', cellGems: {} }, pos.r, pos.c);
      const q = sim.evaluateBoardQuality();
      score += q.nearFullBonus * 0.72 - q.isolatedHoles * 16 - q.occupied * 0.55;

      if (lines > 0 && q.occupied === 0) {
        score += profile.allClearBonus;
      } else if (inFinisherWindow) {
        const beforeAct = countActiveLines(board);
        const beforeMin = Math.min(beforeAct.activeRows, beforeAct.activeCols);
        const act = countActiveLines(sim);
        const minLinesLeft = Math.min(act.activeRows, act.activeCols);
        score += (8 - minLinesLeft) * 28 * profile.finisherWeight;
        if (minLinesLeft < beforeMin) {
          score += (beforeMin - minLinesLeft) * 45 * profile.finisherWeight;
        }
        if (q.occupied < beforeOcc) {
          score += (beforeOcc - q.occupied) * 11 * profile.finisherWeight;
        }
      }
    }

    // 3. 同轮块型多样化（避免 3 块重复无趣）
    if (usedShapeIds.has(shape.id) && lines === 0) {
      score -= 18;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlacement = pos;
      bestLines = lines;
      bestCross = isCross;
      bestAllClear = lines > 0 && afterOccEstimate <= 0;
    }
  }

  return {
    shape,
    score: bestScore,
    placement: bestPlacement,
    lines: bestLines,
    isCross: bestCross,
    isAllClear: bestAllClear,
  };
}

function dealRack(board, ctx, rngFn) {
  const rng = rngFn || Math.random;
  const profile = getProfileForContext(ctx || {});
  const simBoard = board.clone();

  // 常规候选池：彻底排除 dot1（1×1）；honeymoon/rescue 还原 allowTier3=false
  const regularBasePool = profile.allowTier3
    ? REGULAR_SHAPES
    : REGULAR_SHAPES.filter((s) => s.tier <= 2);
  const tier3Pool = REGULAR_SHAPES.filter((s) => s.tier === 3);

  const rack = [];
  const usedShapeIds = new Set();
  const usedColors = new Set();
  let small2CountInRack = 0;
  let plannedClears = 0;
  let plannedMultiLineMoves = 0;
  let plannedCrossMoves = 0;
  let plannedMaxSingleMoveLines = 0;
  let plannedAllClear = false;

  for (let slot = 0; slot < 3; slot++) {
    const useAssist = rng() < profile.assistChance;
    // 自然节制：同轮最多自然出现 1 块 2 格小块（不锁死、不重罚，全清规划或兜底时仍可正常使用）
    const activePool = small2CountInRack >= 1
      ? regularBasePool.filter((s) => !s.isSmall2)
      : regularBasePool;
    let chosenEval = null;

    if (useAssist) {
      // 1. 进入低占用清扫窗口时，优先激活无 1×1 精准全清规划器
      chosenEval = tryPlanAllClearStep(simBoard, profile);

      // 2. 否则执行全形态棋盘感知评分（当下立刻能消绝对优先）
      if (!chosenEval) {
        const evals = [];
        for (let i = 0; i < activePool.length; i++) {
          const ev = evaluateShapeOnBoard(simBoard, activePool[i], profile, usedShapeIds);
          if (ev) evals.push(ev);
        }

        // honeymoon/rescue 的 tier 3 特批通道：仅当该大块当下直接多行同消(>=2)或一步全清时才允许入选！
        if (!profile.allowTier3) {
          for (let i = 0; i < tier3Pool.length; i++) {
            const ev = evaluateShapeOnBoard(simBoard, tier3Pool[i], profile, usedShapeIds);
            if (ev && (ev.isAllClear || ev.lines >= 2)) {
              evals.push(ev);
            }
          }
        }

        // 若因同轮已有 1 块 2 格块而无合法落点，放开 h2/v2（绝不发 dot1）
        if (evals.length === 0 && small2CountInRack >= 1) {
          for (let i = 0; i < regularBasePool.length; i++) {
            if (!regularBasePool[i].isSmall2) continue;
            const ev = evaluateShapeOnBoard(simBoard, regularBasePool[i], profile, usedShapeIds);
            if (ev) evals.push(ev);
          }
        }

        if (evals.length > 0) {
          evals.sort((a, b) => b.score - a.score);
          const best = evals[0];
          if ((best.isAllClear || best.lines >= 2) && profile.assistChance >= 0.5) {
            chosenEval = best;
          } else if (best.lines >= 1 && profile.assistChance >= 0.7) {
            // 关键手感保障：只要存在当下立刻能消的块，绝不因 topK 随机抽中 0 消块而打断「一放就消」的爽感！
            const clearingEvals = evals.filter((e) => e.lines >= 1);
            const occNow = simBoard.countOccupied();
            const k = occNow > 0 && occNow <= 16 && profile.finisherWeight >= 0.8
              ? 1
              : Math.min(profile.topK, clearingEvals.length);
            chosenEval = clearingEvals[Math.floor(rng() * k)];
          } else {
            const occNow = simBoard.countOccupied();
            const k = occNow > 0 && occNow <= 16 && profile.finisherWeight >= 0.8
              ? 1
              : Math.min(profile.topK, evals.length);
            chosenEval = evals[Math.floor(rng() * k)];
          }
        }
      }
    }

    if (!chosenEval) {
      // 非辅助随机分支：同样彻底排除 dot1，保留自然均衡手感
      let candidatePool = profile.guaranteeSolvable
        ? activePool.filter((s) => simBoard.findAllPlacements(s).length > 0)
        : activePool;

      if (candidatePool.length === 0 && profile.guaranteeSolvable) {
        candidatePool = REGULAR_SHAPES.filter((s) => simBoard.findAllPlacements(s).length > 0);
      }

      if (candidatePool.length > 0) {
        const pickedShape = pickWeightedShape(candidatePool, rng);
        const placements = simBoard.findAllPlacements(pickedShape);
        let bestPos = placements.length > 0 ? placements[Math.floor(rng() * placements.length)] : null;
        let bestL = 0;
        let bestC = false;
        for (let p = 0; p < placements.length; p++) {
          const prev = simBoard.previewPlacement(pickedShape, placements[p].r, placements[p].c);
          const l = prev.clearRows.length + prev.clearCols.length;
          if (l > bestL) {
            bestL = l;
            bestC = prev.clearRows.length > 0 && prev.clearCols.length > 0;
            bestPos = placements[p];
          }
        }
        chosenEval = {
          shape: pickedShape,
          placement: bestPos,
          lines: bestL,
          isCross: bestC,
          isAllClear: false,
        };
      } else {
        // 非必解模式（balanced/strategic）仍按常规无 1×1 池发牌，形成真实空间死局
        const fallbackShape = (profile.guaranteeSolvable && simBoard.findAllPlacements(SHAPE_BY_ID.dot1).length > 0)
          ? SHAPE_BY_ID.dot1
          : pickWeightedShape(regularBasePool, rng);
        const placements = simBoard.findAllPlacements(fallbackShape);
        chosenEval = {
          shape: fallbackShape,
          placement: placements.length > 0 ? placements[0] : null,
          lines: 0,
          isCross: false,
          isAllClear: false,
        };
      }
    }

    if (chosenEval.shape.isSmall2) {
      small2CountInRack++;
    }

    const color = pickDistinctColor(usedColors, rng);
    usedColors.add(color);
    usedShapeIds.add(chosenEval.shape.id);

    const cellGems = attachGemsToPiece(chosenEval.shape, ctx || {}, rng);
    const piece = {
      id: `${Date.now().toString(36)}_${slot}_${Math.floor(rng() * 10000)}`,
      shape: chosenEval.shape,
      color,
      cellGems,
    };
    rack.push(piece);

    if (chosenEval.placement) {
      const res = simBoard.applyPlacement(piece, chosenEval.placement.r, chosenEval.placement.c);
      if (res) {
        plannedClears += res.linesCleared;
        if (res.linesCleared > plannedMaxSingleMoveLines) {
          plannedMaxSingleMoveLines = res.linesCleared;
        }
        if (res.linesCleared >= 2) {
          plannedMultiLineMoves++;
        }
        if (res.clearedRows.length > 0 && res.clearedCols.length > 0) {
          plannedCrossMoves++;
        }
        if (res.isAllClear) plannedAllClear = true;
      }
    }
  }

  // 蜜月/辅助/复活必解安全网：优先 3+ 格，其次 h2/v2，仅极端全盘孤立单格才回退 dot1
  if (profile.guaranteeSolvable && !board.hasAnyLegalMove(rack)) {
    const rescueCandidates = MEDIUM_LARGE_SHAPES.concat([SHAPE_BY_ID.h2, SHAPE_BY_ID.v2, SHAPE_BY_ID.dot1]);
    for (let i = 0; i < rescueCandidates.length; i++) {
      const sh = rescueCandidates[i];
      if (board.findAllPlacements(sh).length > 0) {
        rack[0] = {
          id: `safe_${Date.now().toString(36)}`,
          shape: sh,
          color: pickDistinctColor(new Set(), rng),
          cellGems: attachGemsToPiece(sh, ctx || {}, rng),
        };
        break;
      }
    }
  }

  return {
    rack,
    meta: {
      profileName: ctx && ctx.isRescue ? 'rescue' : (ctx && ctx.assistLevel) || 'balanced',
      plannedClears,
      plannedMultiLineMoves,
      plannedCrossMoves,
      plannedMaxSingleMoveLines,
      plannedAllClear,
    },
  };
}

function hasFullRackSolution(board, rack) {
  const pieces = rack.filter(Boolean);
  if (pieces.length === 0) return true;

  function dfs(curBoard, remaining) {
    if (remaining.length === 0) return true;
    for (let i = 0; i < remaining.length; i++) {
      const p = remaining[i];
      const placements = curBoard.findAllPlacements(p.shape);
      if (placements.length === 0) continue;
      placements.sort((a, b) => {
        const pa = curBoard.previewPlacement(p.shape, a.r, a.c);
        const pb = curBoard.previewPlacement(p.shape, b.r, b.c);
        return (pb.clearRows.length + pb.clearCols.length) - (pa.clearRows.length + pa.clearCols.length);
      });
      const limit = Math.min(placements.length, 10);
      for (let k = 0; k < limit; k++) {
        const nextBoard = curBoard.clone();
        nextBoard.applyPlacement(p, placements[k].r, placements[k].c);
        const nextRem = remaining.slice(0, i).concat(remaining.slice(i + 1));
        if (dfs(nextBoard, nextRem)) return true;
      }
    }
    return false;
  }

  return dfs(board, pieces);
}

module.exports = {
  dealRack,
  hasFullRackSolution,
  createRng,
  ASSIST_PROFILES,
};
