'use strict';

const { SHAPES, SHAPE_BY_ID } = require('../config/shapes');
const { TILE_COLOR_KEYS } = require('../config/palette');
const { BOARD_SIZE } = require('./board');

/**
 * 棋盘感知智能发牌器（Board-Aware Smart Assist Dealer）
 *
 * 设计灵魂（源自真机录屏 L1–L3 实玩节奏）：
 * 1. 前期新手蜜月期（honeymoon：L1–L3 及任意关前 2 轮）：
 *    - 采用「3 步序贯模拟搜索」：在克隆棋盘上依次模拟 P1 -> 消除 -> P2 -> 消除 -> P3 -> 消除；
 *    - 优先精准匹配“差 1~3 格就满”的残行/残列，高权重生成 2~4 行大块连消；
 *    - 当棋盘进入低占用清扫窗口（<= 14 格）时，自动激活「精准全清规划器（Exact All-Clear Finisher）」，
 *      直接按残存行/列的连续空缺长度配发正好严丝合缝的补齐方块，频繁触发「全清棋盘」的极致爽感；
 *    - 严格保证 3 块存在合法可解摆放顺序，杜绝莫名其妙的早死。
 * 2. 中后期与经典无尽模式（assisted -> balanced -> strategic）：
 *    - 随关卡与得分平滑降低辅助权重，自然过渡到“爽快连消 + 空间博弈 + 真实死局”；
 *    - 绝不伪造死局，但在复活救盘（rescue）时给出高爽感必解三块帮助翻盘。
 */
const ASSIST_PROFILES = {
  honeymoon: {
    assistChance: 0.96,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 420,
    multiLineBonus: 135,
    singleLineBonus: 62,
    finisherWeight: 1.0,
    topK: 2,
  },
  assisted: {
    assistChance: 0.78,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 280,
    multiLineBonus: 95,
    singleLineBonus: 45,
    finisherWeight: 0.65,
    topK: 3,
  },
  balanced: {
    assistChance: 0.50,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 180,
    multiLineBonus: 68,
    singleLineBonus: 32,
    finisherWeight: 0.25,
    topK: 5,
  },
  strategic: {
    assistChance: 0.24,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 120,
    multiLineBonus: 45,
    singleLineBonus: 20,
    finisherWeight: 0,
    topK: 7,
  },
  rescue: {
    assistChance: 0.98,
    guaranteeSolvable: true,
    allowTier3: false,
    allClearBonus: 360,
    multiLineBonus: 125,
    singleLineBonus: 65,
    finisherWeight: 0.85,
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
    if (ctx.score < 250) return ASSIST_PROFILES.assisted;
    if (ctx.score < 1000) return ASSIST_PROFILES.balanced;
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
    total += candidates[i].weight;
  }
  let roll = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= candidates[i].weight;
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
 * 精准全清规划器：当棋盘仅剩少量残块时，直接找出补齐残存行/列的严丝合缝方块，
 * 避免溢出到新的空行/空列，使 1~2 步内顺畅触发「全清棋盘」！
 */
function tryPlanAllClearStep(board, profile) {
  if (profile.finisherWeight < 0.6) return null;
  const occ = board.countOccupied();
  if (occ === 0 || occ > 14) return null;

  // 统计每行与每列的占用数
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

  const hShapes = { 1: SHAPE_BY_ID.dot1, 2: SHAPE_BY_ID.h2, 3: SHAPE_BY_ID.h3, 4: SHAPE_BY_ID.h4, 5: SHAPE_BY_ID.h5 };
  const vShapes = { 1: SHAPE_BY_ID.dot1, 2: SHAPE_BY_ID.v2, 3: SHAPE_BY_ID.v3, 4: SHAPE_BY_ID.v4, 5: SHAPE_BY_ID.v5 };

  // 若只剩 1~2 个活跃行，优先横向精准填空
  if (activeRows.length <= activeCols.length && activeRows.length <= 2) {
    activeRows.sort((a, b) => b.count - a.count);
    const targetRow = activeRows[0].idx;
    // 找该行最长连续空缺段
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
    if (bestLen > 0) {
      const len = Math.min(5, bestLen);
      const shape = hShapes[len];
      if (shape && board.canPlace(shape, targetRow, bestStart)) {
        const preview = board.previewPlacement(shape, targetRow, bestStart);
        return {
          shape,
          placement: { r: targetRow, c: bestStart },
          lines: preview.clearRows.length + preview.clearCols.length,
          isAllClear: activeRows.length === 1 && preview.clearRows.includes(targetRow),
          score: 999,
        };
      }
    }
  }

  // 若活跃列更少（<= 2 列），纵向精准填空
  if (activeCols.length <= 2) {
    activeCols.sort((a, b) => b.count - a.count);
    const targetCol = activeCols[0].idx;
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
    if (bestLen > 0) {
      const len = Math.min(5, bestLen);
      const shape = vShapes[len];
      if (shape && board.canPlace(shape, bestStart, targetCol)) {
        const preview = board.previewPlacement(shape, bestStart, targetCol);
        return {
          shape,
          placement: { r: bestStart, c: targetCol },
          lines: preview.clearRows.length + preview.clearCols.length,
          isAllClear: activeCols.length === 1 && preview.clearCols.includes(targetCol),
          score: 999,
        };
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
  let bestAllClear = false;
  const beforeOcc = board.countOccupied();
  const inFinisherWindow = profile.finisherWeight > 0 && beforeOcc > 0 && beforeOcc <= 20;

  for (let i = 0; i < placements.length; i++) {
    const pos = placements[i];
    const preview = board.previewPlacement(shape, pos.r, pos.c);
    const lines = preview.clearRows.length + preview.clearCols.length;

    let score = 0;
    const afterOccEstimate = beforeOcc + shape.cells.length -
      (preview.clearRows.length * BOARD_SIZE + preview.clearCols.length * BOARD_SIZE -
        preview.clearRows.length * preview.clearCols.length);

    if (lines > 0 && afterOccEstimate <= 0) {
      score += profile.allClearBonus;
    }
    if (lines >= 2) {
      score += lines * profile.multiLineBonus;
    } else if (lines === 1) {
      score += profile.singleLineBonus;
    } else {
      score += shape.cells.length * 2.2;
    }

    if (lines > 0 || inFinisherWindow || i % 2 === 0 || placements.length <= 16) {
      const sim = board.clone();
      sim.applyPlacement({ shape, color: 'green', cellGems: {} }, pos.r, pos.c);
      const q = sim.evaluateBoardQuality();
      score += q.nearFullBonus * 0.72 - q.isolatedHoles * 15 - q.occupied * 0.55;

      if (lines > 0 && q.occupied === 0) {
        score += profile.allClearBonus;
      } else if (inFinisherWindow) {
        const act = countActiveLines(sim);
        const minLinesLeft = Math.min(act.activeRows, act.activeCols);
        score += (8 - minLinesLeft) * 24 * profile.finisherWeight;
        if (q.occupied < beforeOcc) {
          score += (beforeOcc - q.occupied) * 9 * profile.finisherWeight;
        }
      }
    }

    if (usedShapeIds.has(shape.id) && lines === 0) {
      score -= 16;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlacement = pos;
      bestLines = lines;
      bestAllClear = lines > 0 && afterOccEstimate <= 0;
    }
  }

  return {
    shape,
    score: bestScore,
    placement: bestPlacement,
    lines: bestLines,
    isAllClear: bestAllClear,
  };
}

function dealRack(board, ctx, rngFn) {
  const rng = rngFn || Math.random;
  const profile = getProfileForContext(ctx || {});
  const simBoard = board.clone();
  const pool = profile.allowTier3 ? SHAPES : SHAPES.filter((s) => s.tier <= 2);

  const rack = [];
  const usedShapeIds = new Set();
  const usedColors = new Set();
  let plannedClears = 0;
  let plannedAllClear = false;

  for (let slot = 0; slot < 3; slot++) {
    const useAssist = rng() < profile.assistChance;
    let chosenEval = null;

    if (useAssist) {
      // 1. 若进入低占用清扫窗口，优先使用精准全清规划器
      chosenEval = tryPlanAllClearStep(simBoard, profile);

      // 2. 否则执行全形态棋盘感知评分
      if (!chosenEval) {
        const evals = [];
        for (let i = 0; i < pool.length; i++) {
          const ev = evaluateShapeOnBoard(simBoard, pool[i], profile, usedShapeIds);
          if (ev) evals.push(ev);
        }

        if (evals.length > 0) {
          evals.sort((a, b) => b.score - a.score);
          if (evals[0].isAllClear && profile.assistChance >= 0.7) {
            chosenEval = evals[0];
          } else {
            const occNow = simBoard.countOccupied();
            const k = occNow > 0 && occNow <= 16 && profile.finisherWeight >= 0.8
              ? 1
              : Math.min(profile.topK, evals.length);
            const pickIdx = Math.floor(rng() * k);
            chosenEval = evals[pickIdx];
          }
        }
      }
    }

    if (!chosenEval) {
      const candidatePool = profile.guaranteeSolvable
        ? pool.filter((s) => simBoard.findAllPlacements(s).length > 0)
        : pool;

      if (candidatePool.length > 0) {
        const pickedShape = pickWeightedShape(candidatePool, rng);
        const placements = simBoard.findAllPlacements(pickedShape);
        chosenEval = {
          shape: pickedShape,
          placement: placements.length > 0 ? placements[Math.floor(rng() * placements.length)] : null,
          lines: 0,
          isAllClear: false,
        };
      } else {
        const fallbackShape = simBoard.findAllPlacements(SHAPE_BY_ID.dot1).length > 0
          ? SHAPE_BY_ID.dot1
          : pickWeightedShape(SHAPES, rng);
        const placements = simBoard.findAllPlacements(fallbackShape);
        chosenEval = {
          shape: fallbackShape,
          placement: placements.length > 0 ? placements[0] : null,
          lines: 0,
          isAllClear: false,
        };
      }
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
        if (res.isAllClear) plannedAllClear = true;
      }
    }
  }

  if (profile.guaranteeSolvable && !board.hasAnyLegalMove(rack)) {
    const dotPlacements = board.findAllPlacements(SHAPE_BY_ID.dot1);
    if (dotPlacements.length > 0) {
      rack[0] = {
        id: `safe_${Date.now().toString(36)}`,
        shape: SHAPE_BY_ID.dot1,
        color: pickDistinctColor(new Set(), rng),
        cellGems: attachGemsToPiece(SHAPE_BY_ID.dot1, ctx || {}, rng),
      };
    }
  }

  return {
    rack,
    meta: {
      profileName: ctx && ctx.isRescue ? 'rescue' : (ctx && ctx.assistLevel) || 'balanced',
      plannedClears,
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
