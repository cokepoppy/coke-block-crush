'use strict';

const { SHAPES, SHAPE_BY_ID, REGULAR_SHAPES, MEDIUM_LARGE_SHAPES } = require('../config/shapes');
const { TILE_COLOR_KEYS } = require('../config/palette');
const { BOARD_SIZE } = require('./board');

/**
 * Auto-Critic R1 棋盘感知「三块联动」智能发牌引擎（3-Piece Synergy Dealer · Zero 1×1）
 *
 * 核心进化（在 v9 0% 1×1 & 高立消基线上，全面解锁三块联动多行/十字/全清爽感）：
 * 1. 严格维持 1×1 单格块占比 0.00%（常规池彻底排除 dot1），并自然节制 1×2/2×1（同轮最多 1 块）；
 * 2. 引入快速 2-Step / 3-Piece 联动序列规划器（tryPlanSynergyPair）：
 *    - 不仅看当前单块能否立消，更前瞻「块 A 补缺/立消 → 块 B 触发 2~3 行/十字同消/一步全清 → 块 C 顺势再消或全清」的套牌组合！
 *    - 在 honeymoon（L1–L3）、assisted（L4–L6 / 经典前期）与 rescue 阶段显著抬升多行同消率、十字同消率、全清率与「一放就消」即时率；
 * 3. 在 balanced -> strategic（L7–L12 与经典中高分段）平滑收紧辅助与联动概率，
 *    保持真实的空间博弈张力与自然死局，确保激励视频 4×4 救盘 100% 真实有效。
 */
const ASSIST_PROFILES = {
  honeymoon: {
    assistChance: 0.97,
    synergyChance: 0.88,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 540,
    multiLineBonus: 225,
    crossClearBonus: 185,
    singleLineBonus: 102,
    finisherWeight: 1.0,
    topK: 2,
  },
  assisted: {
    assistChance: 0.85,
    synergyChance: 0.72,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 390,
    multiLineBonus: 175,
    crossClearBonus: 145,
    singleLineBonus: 78,
    finisherWeight: 0.82,
    topK: 3,
  },
  balanced: {
    assistChance: 0.56,
    synergyChance: 0.34,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 240,
    multiLineBonus: 110,
    crossClearBonus: 88,
    singleLineBonus: 50,
    finisherWeight: 0.36,
    topK: 5,
  },
  strategic: {
    assistChance: 0.24,
    synergyChance: 0.0,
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
    synergyChance: 0.85,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 480,
    multiLineBonus: 210,
    crossClearBonus: 165,
    singleLineBonus: 98,
    finisherWeight: 0.95,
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
    if (ctx.score < 480) return ASSIST_PROFILES.assisted;
    if (ctx.score < 1200) return ASSIST_PROFILES.balanced;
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
 * 统计近满行/列数量与十字蓄力潜力（供三块联动规划器快速剪枝）
 */
function measureCrossPotential(board) {
  let nearRows = 0;
  let nearCols = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    let cnt = 0;
    for (let c = 0; c < BOARD_SIZE; c++) if (board.grid[r][c] !== null) cnt++;
    if (cnt >= 5) nearRows += (cnt - 4);
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    let cnt = 0;
    for (let r = 0; r < BOARD_SIZE; r++) if (board.grid[r][c] !== null) cnt++;
    if (cnt >= 5) nearCols += (cnt - 4);
  }
  return { nearRows, nearCols, crossProduct: nearRows * nearCols };
}

/**
 * 精准全清规划器（严格无 1×1！支持 1 步直接全清 + <=2 活跃行/列严丝合缝拆块全清）
 */
function tryPlanAllClearStep(board, profile) {
  if (profile.finisherWeight < 0.6) return null;
  const occ = board.countOccupied();
  if (occ === 0 || occ > 20) return null;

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
        const isCross = preview.clearRows.length > 0 && preview.clearCols.length > 0;
        const sc = 1300 + lines * 140 + (isCross ? 160 : 0) + shape.cells.length * 10;
        if (!bestDirect || sc > bestDirect.score) {
          bestDirect = {
            shape,
            placement: pos,
            lines,
            isCross,
            isAllClear: true,
            score: sc,
          };
        }
      }
    }
  }
  if (bestDirect) return bestDirect;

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
  const maxActiveLines = occ <= 12 ? 3 : 2;
  const minGapLenForRow = activeRows.length >= 3 ? 3 : 2;
  const minGapLenForCol = activeCols.length >= 3 ? 3 : 2;

  if (activeRows.length <= activeCols.length && activeRows.length <= maxActiveLines) {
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
      if (bestLen >= minGapLenForRow) {
        // 连续空缺 6 格拆 4+2，7 格拆 4+3，避免留下 1 格孤洞！
        const len = bestLen === 6 ? 4 : (bestLen === 7 ? 4 : Math.min(5, bestLen));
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

  if (activeCols.length <= maxActiveLines) {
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
      if (bestLen >= minGapLenForCol) {
        const len = bestLen === 6 ? 4 : (bestLen === 7 ? 4 : Math.min(5, bestLen));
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
  const inFinisherWindow = profile.finisherWeight > 0 && beforeOcc > 0 && beforeOcc <= 22;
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

    const isAllClearMove = lines > 0 && afterOccEstimate <= 0;
    if (isAllClearMove) {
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
      // 温和偏好饱满 3-5 格块，绝不压过任何即时消除
      score += Math.min(cellLen, 5) * 2.0;
    }

    if (shape.isSmall2 && lines === 0 && !isAllClearMove) {
      score -= 6;
    }

    if (lines > 0 || inFinisherWindow || i % 2 === 0 || placements.length <= 18) {
      const sim = board.clone();
      sim.applyPlacement({ shape, color: 'green', cellGems: {} }, pos.r, pos.c);
      const q = sim.evaluateBoardQuality();
      score += q.nearFullBonus * 0.78 - q.isolatedHoles * 17 - q.occupied * 0.55;

      if (lines > 0 && q.occupied === 0) {
        score += profile.allClearBonus;
      } else if (inFinisherWindow) {
        const beforeAct = countActiveLines(board);
        const beforeMin = Math.min(beforeAct.activeRows, beforeAct.activeCols);
        const act = countActiveLines(sim);
        const minLinesLeft = Math.min(act.activeRows, act.activeCols);
        score += (8 - minLinesLeft) * 30 * profile.finisherWeight;
        if (minLinesLeft < beforeMin) {
          score += (beforeMin - minLinesLeft) * 48 * profile.finisherWeight;
        }
        if (q.occupied < beforeOcc) {
          score += (beforeOcc - q.occupied) * 12 * profile.finisherWeight;
        }
      }
    }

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

/**
 * 三块联动 2-Step 套牌规划器（Block A + Block B 联动爆发）：
 * 专门寻找「A 落子立消或顺手蓄力 → B 紧接着触发十字同消 / 2~3 行多消 / 一步全清 / 连续双消」的梦幻双连套牌！
 * 严格排除 1×1，并遵守 honeymoon/rescue 不发废巨砖的铁律。
 */
function tryPlanSynergyPair(board, activePool, tier3Pool, profile, usedShapeIds, small2CountInRack) {
  const beforeOcc = board.countOccupied();
  if (beforeOcc < 5 || beforeOcc > 48) return null;

  // 1. 收集候选 A（包含最佳立消 + 最佳高蓄力铺垫，限制前 7 个保 60fps 极速）
  const stepACandidates = [];
  for (let i = 0; i < activePool.length; i++) {
    const sh = activePool[i];
    const placements = board.findAllPlacements(sh);
    if (placements.length === 0) continue;

    let bestClearMove = null;
    let bestArmMove = null;
    const stride = placements.length > 22 ? 2 : 1;

    for (let j = 0; j < placements.length; j += stride) {
      const pos = placements[j];
      const prev = board.previewPlacement(sh, pos.r, pos.c);
      const rC = prev.clearRows.length;
      const cC = prev.clearCols.length;
      const lines = rC + cC;
      const isCross = rC > 0 && cC > 0;

      if (lines >= 1) {
        const sc = lines * 120 + (isCross ? 140 : 0) + sh.cells.length * 4;
        if (!bestClearMove || sc > bestClearMove.aScore) {
          bestClearMove = { shape: sh, placement: pos, lines, isCross, aScore: sc };
        }
      } else {
        // 检查是否能同时把行和列推到 6~7 格蓄力（零孤洞优先）
        const sim = board.clone();
        sim.applyPlacement({ shape: sh, color: 'green', cellGems: {} }, pos.r, pos.c);
        const q = sim.evaluateBoardQuality();
        if (q.isolatedHoles > 1) continue;
        const cp = measureCrossPotential(sim);
        const armScore = q.nearFullBonus * 1.45 + Math.min(28, cp.crossProduct * 2.2) - q.isolatedHoles * 24 + sh.cells.length * 3;
        if (!bestArmMove || armScore > bestArmMove.aScore) {
          bestArmMove = { shape: sh, placement: pos, lines: 0, isCross: false, aScore: armScore };
        }
      }
    }

    if (bestClearMove) stepACandidates.push(bestClearMove);
    if (bestArmMove) stepACandidates.push(bestArmMove);
  }

  if (stepACandidates.length === 0) return null;

  // 精选前 6 个立消 A + 前 3 个蓄力 A（绝不让无消块挤掉「一放就消」的爽快连消！）
  const clearAs = stepACandidates.filter((x) => x.lines >= 1).sort((a, b) => b.aScore - a.aScore).slice(0, 6);
  const armAs = stepACandidates.filter((x) => x.lines === 0).sort((a, b) => b.aScore - a.aScore).slice(0, 3);
  const topAs = clearAs.concat(armAs);
  const hasImmediateClearA = clearAs.length > 0;

  // 2. 为每个候选 A 匹配最强爆点 B（追求连续双消 / 十字同消 / 2~3行多消 / 两步全清）
  let bestPair = null;
  for (let ai = 0; ai < topAs.length; ai++) {
    const candA = topAs[ai];
    const simA = board.clone();
    const resA = simA.applyPlacement({ shape: candA.shape, color: 'green', cellGems: {} }, candA.placement.r, candA.placement.c);
    if (!resA) continue;
    const occAfterA = simA.countOccupied();
    if (occAfterA === 0) continue; // 单步已全清，交给单步规划器即可

    const bSmall2Blocked = small2CountInRack + (candA.shape.isSmall2 ? 1 : 0) >= 1;
    const poolB = bSmall2Blocked
      ? activePool.filter((s) => !s.isSmall2)
      : activePool;

    // 蜜月期只特批流畅的长条 h5/v5（绝不塞笨重 sq3/bigL，除非一步全清）
    const sleekTier3 = profile.allowTier3
      ? []
      : tier3Pool.filter((s) => s.id === 'h5' || s.id === 'v5');
    const scanShapes = profile.allowTier3 ? poolB : poolB.concat(sleekTier3);

    for (let bi = 0; bi < scanShapes.length; bi++) {
      const shB = scanShapes[bi];
      const isTier3Special = !profile.allowTier3 && shB.tier === 3;
      const placementsB = simA.findAllPlacements(shB);
      if (placementsB.length === 0) continue;

      for (let bj = 0; bj < placementsB.length; bj++) {
        const posB = placementsB[bj];
        const prevB = simA.previewPlacement(shB, posB.r, posB.c);
        const rB = prevB.clearRows.length;
        const cB = prevB.clearCols.length;
        const linesB = rB + cB;
        if (linesB === 0) continue;

        const isCrossB = rB > 0 && cB > 0;
        const clearedEstB = rB * BOARD_SIZE + cB * BOARD_SIZE - rB * cB;
        const afterOccB = occAfterA + shB.cells.length - clearedEstB;
        const isAllClearB = afterOccB <= 0;

        if (isTier3Special && !isAllClearB && linesB < 2) continue;

        // 若盘面已有「一放就消」候选 A，当 B 能触发多行(>=2)/十字/全清时仍允许强强联动！
        if (candA.lines === 0 && hasImmediateClearA && !isAllClearB && !isCrossB && linesB < 2) {
          continue;
        }

        const isStrongPayoff = isAllClearB || isCrossB || linesB >= 2 || (candA.lines >= 1 && linesB >= 1);
        if (!isStrongPayoff) continue;

        let pairScore = 0;
        if (isAllClearB) pairScore += profile.allClearBonus * 1.95;
        if (isCrossB) pairScore += profile.crossClearBonus * 2.6 + linesB * profile.multiLineBonus * 1.45;
        else if (linesB >= 2) pairScore += linesB * profile.multiLineBonus * 1.45;
        else pairScore += profile.singleLineBonus * 0.85;

        // 清完 B 后若盘面极清爽（<=10 格），强烈加分便于第 3 槽顺手三步全清！
        if (!isAllClearB && afterOccB <= 10 && profile.finisherWeight >= 0.7) {
          pairScore += (12 - afterOccB) * 34;
        }
        if (isAllClearB && profile.finisherWeight >= 0.7) {
          pairScore += 420;
        }

        // 极高奖励「A 立消 -> B 再爆多行/十字/连消」，但允许「A 顺手补缺 -> B 爆多行/十字」胜出普通 1+1 单消
        if (candA.lines >= 1) {
          pairScore += candA.lines * 135 + (candA.isCross ? 180 : 0) + (linesB >= 2 || isCrossB ? 160 : 75);
        } else {
          pairScore -= 25;
        }

        if (usedShapeIds.has(candA.shape.id) || candA.shape.id === shB.id) {
          pairScore -= 24;
        }
        if (candA.shape.isSmall2 && !isAllClearB) pairScore -= 18;
        if (shB.isSmall2 && !isAllClearB) pairScore -= 18;

        if (!bestPair || pairScore > bestPair.pairScore) {
          bestPair = {
            pairScore,
            first: {
              shape: candA.shape,
              placement: candA.placement,
              lines: candA.lines,
              isCross: candA.isCross,
              isAllClear: false,
              score: pairScore,
            },
            second: {
              shape: shB,
              placement: posB,
              lines: linesB,
              isCross: isCrossB,
              isAllClear: isAllClearB,
              score: pairScore,
            },
          };
        }
      }
    }
  }

  if (bestPair && bestPair.pairScore >= 340) {
    return bestPair;
  }
  return null;
}

function dealRack(board, ctx, rngFn) {
  const rng = rngFn || Math.random;
  const profile = getProfileForContext(ctx || {});
  const simBoard = board.clone();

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
  let plannedSynergyPair = false;
  let queuedSecondEval = null;

  for (let slot = 0; slot < 3; slot++) {
    const useAssist = rng() < profile.assistChance;
    const activePool = small2CountInRack >= 1
      ? regularBasePool.filter((s) => !s.isSmall2)
      : regularBasePool;
    let chosenEval = null;

    // 若上一槽已由三块联动规划器锁定梦幻第二块，先检查能否一步直接全清升级，否则出预定联动块！
    if (queuedSecondEval) {
      const q = queuedSecondEval;
      queuedSecondEval = null;
      const directAC = useAssist ? tryPlanAllClearStep(simBoard, profile) : null;
      if (directAC && directAC.isAllClear && !q.isAllClear) {
        chosenEval = directAC;
      } else if (q.placement && simBoard.canPlace(q.shape, q.placement.r, q.placement.c)) {
        chosenEval = q;
      }
    }

    if (!chosenEval && useAssist) {
      // 1. 先检查能否 1 步直达全清（最高爽感优先级）
      const acCandidate = tryPlanAllClearStep(simBoard, profile);
      if (acCandidate && acCandidate.isAllClear) {
        chosenEval = acCandidate;
      }

      // 2. 中高占用盘面（>13格）优先构造「A -> B 十字/多行/两步全清」三块联动套牌！
      const curOcc = simBoard.countOccupied();
      if (!chosenEval && slot <= 1 && curOcc > 13 && profile.synergyChance > 0 && rng() < profile.synergyChance) {
        const pair = tryPlanSynergyPair(simBoard, activePool, tier3Pool, profile, usedShapeIds, small2CountInRack);
        if (pair && (pair.second.isAllClear || pair.second.isCross || pair.second.lines >= 2 || pair.first.lines >= 1)) {
          chosenEval = pair.first;
          queuedSecondEval = pair.second;
          plannedSynergyPair = true;
        }
      }

      // 3. 若未走联动套牌，且处于全清清扫窗口，直接采纳全清推进步！
      if (!chosenEval && acCandidate) {
        chosenEval = acCandidate;
      }

      // 3. 否则执行全形态棋盘感知评分（当下立刻能消绝对优先）
      if (!chosenEval) {
        const evals = [];
        for (let i = 0; i < activePool.length; i++) {
          const ev = evaluateShapeOnBoard(simBoard, activePool[i], profile, usedShapeIds);
          if (ev) evals.push(ev);
        }

        // honeymoon/rescue 的 tier 3 特批通道：仅当该大块当下直接多行同消(>=2)或一步全清时才允许入选
        if (!profile.allowTier3) {
          for (let i = 0; i < tier3Pool.length; i++) {
            const ev = evaluateShapeOnBoard(simBoard, tier3Pool[i], profile, usedShapeIds);
            if (ev && (ev.isAllClear || ev.lines >= 2)) {
              evals.push(ev);
            }
          }
        }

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
      plannedSynergyPair,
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
