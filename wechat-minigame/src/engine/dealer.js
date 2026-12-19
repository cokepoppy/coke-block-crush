'use strict';

const { SHAPES, SHAPE_BY_ID, REGULAR_SHAPES, MEDIUM_LARGE_SHAPES } = require('../config/shapes');
const { TILE_COLOR_KEYS } = require('../config/palette');
const { BOARD_SIZE } = require('./board');

/**
 * v3 多行同消棋盘感知智能发牌引擎（Multi-Line Sweep Smart Dealer）
 *
 * 核心升级目标：
 * 1. 彻底禁绝常规 1×1（dot1）泛滥：常规发牌池默认 0% 出现 dot1，压低 1×2/2×1（<= 8%）；
 * 2. 全阶段（含 L1–L3 蜜月期）开放并重仓 3~9 格中大块（2×2/2×3/3×2/3×3/1×4/1×5/L/T/大L），
 *    保持平均单块格数 >= 3.8 格；
 * 3. 3 步序贯前瞻搜索 + 多行/十字同消专项加权：
 *    - 实时扫描 8×8 棋盘近满行/列（5~7 格）与横竖十字交汇位；
 *    - 高权重构造“第 1 块铺垫近满十字 + 第 2/3 块用中大块一举同时消掉 2~4 行/列或全清”的爆爽组合；
 *    - 中后期与经典模式平滑过渡到真实策略博弈与真实死局 → 激励救盘闭环。
 */
const ASSIST_PROFILES = {
  honeymoon: {
    assistChance: 0.96,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 460,
    multiLineBonus: 210,
    crossClearBonus: 310,
    singleLineBonus: 58,
    setupCrossBonus: 48,
    finisherWeight: 1.0,
    small2Allowance: 0.04,
    topK: 2,
  },
  assisted: {
    assistChance: 0.84,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 340,
    multiLineBonus: 165,
    crossClearBonus: 245,
    singleLineBonus: 46,
    setupCrossBonus: 36,
    finisherWeight: 0.72,
    small2Allowance: 0.06,
    topK: 3,
  },
  balanced: {
    assistChance: 0.56,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 220,
    multiLineBonus: 120,
    crossClearBonus: 175,
    singleLineBonus: 32,
    setupCrossBonus: 24,
    finisherWeight: 0.35,
    small2Allowance: 0.07,
    topK: 4,
  },
  strategic: {
    assistChance: 0.28,
    guaranteeSolvable: false,
    allowTier3: true,
    allClearBonus: 150,
    multiLineBonus: 82,
    crossClearBonus: 120,
    singleLineBonus: 22,
    setupCrossBonus: 14,
    finisherWeight: 0.1,
    small2Allowance: 0.08,
    topK: 6,
  },
  rescue: {
    assistChance: 0.98,
    guaranteeSolvable: true,
    allowTier3: true,
    allClearBonus: 420,
    multiLineBonus: 205,
    crossClearBonus: 295,
    singleLineBonus: 60,
    setupCrossBonus: 44,
    finisherWeight: 0.9,
    small2Allowance: 0.04,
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
    if (ctx.score < 280) return ASSIST_PROFILES.assisted;
    if (ctx.score < 1100) return ASSIST_PROFILES.balanced;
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
 * 扫描盘面近满行/列（5~7 格）与十字交汇潜力，供「铺垫→大块多行爆消」打分
 */
function analyzeMultiLinePotential(board) {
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

  let nearRows = 0;
  let nearCols = 0;
  let crossSetupCells = 0;
  let adjacentNearPairs = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    if (rowCounts[r] >= 5 && rowCounts[r] <= 7) nearRows++;
    if (r > 0 && rowCounts[r] >= 5 && rowCounts[r - 1] >= 5) adjacentNearPairs++;
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    if (colCounts[c] >= 5 && colCounts[c] <= 7) nearCols++;
    if (c > 0 && colCounts[c] >= 5 && colCounts[c - 1] >= 5) adjacentNearPairs++;
  }

  // 横竖同时接近满行且交叉点为空：下一手放中大块极易触发十字双消/三消
  for (let r = 0; r < BOARD_SIZE; r++) {
    if (rowCounts[r] < 5) continue;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (colCounts[c] >= 5 && board.grid[r][c] === null) {
        crossSetupCells++;
      }
    }
  }

  return { nearRows, nearCols, crossSetupCells, adjacentNearPairs };
}

/**
 * 精准全清规划器（v3 升级版：严禁吐出 dot1 单格块！优先 3~6 格中大块一举清盘）
 */
function tryPlanAllClearStep(board, profile) {
  if (profile.finisherWeight < 0.55) return null;
  const occ = board.countOccupied();
  if (occ === 0 || occ > 18) return null;

  // 1. 优先直接搜寻能一步全清棋盘的 3~9 格中大块（彻底告别 dot1 补洞）
  let bestDirect = null;
  for (let i = 0; i < MEDIUM_LARGE_SHAPES.length; i++) {
    const shape = MEDIUM_LARGE_SHAPES[i];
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
        const sc = 1200 + lines * 120 + shape.cells.length * 25;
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

  // 2. 若仅剩 1~2 个活跃行或活跃列且存在长度 >= 3 的连续空缺，精准配发 3~5 格条块推进全清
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

  // 绝不吐 dot1；len >= 3 随时可用，len === 2 仅当一步直接全清（最后 1 行/列）时允许
  const hShapes = { 2: SHAPE_BY_ID.h2, 3: SHAPE_BY_ID.h3, 4: SHAPE_BY_ID.h4, 5: SHAPE_BY_ID.h5 };
  const vShapes = { 2: SHAPE_BY_ID.v2, 3: SHAPE_BY_ID.v3, 4: SHAPE_BY_ID.v4, 5: SHAPE_BY_ID.v5 };

  if (activeRows.length <= activeCols.length && activeRows.length <= 2) {
    activeRows.sort((a, b) => b.count - a.count);
    const targetRow = activeRows[0].idx;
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
    if (bestLen >= 3 || (bestLen === 2 && activeRows.length === 1)) {
      const len = Math.min(5, bestLen);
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
    if (bestLen >= 3 || (bestLen === 2 && activeCols.length === 1)) {
      const len = Math.min(5, bestLen);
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

  return null;
}

function evaluateShapeOnBoard(board, shape, profile, usedShapeIds, slotIdx) {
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

    // 1. 强力偏好中大块（3~9 格），严格抑制 2 格小块滥用
    if (shape.isSmall2) {
      score -= lines >= 2 || (lines > 0 && afterOccEstimate <= 0) ? 12 : 68;
    } else {
      score += cellLen * 4.8;
      if (cellLen >= 4) score += 16;
      if (cellLen >= 6) score += 12;
    }

    // 2. 多行/十字同消与全清重赏
    if (lines > 0 && afterOccEstimate <= 0) {
      score += profile.allClearBonus;
    }
    if (lines >= 2) {
      const mult = lines >= 4 ? 5.5 : (lines === 3 ? 3.5 : 2.0);
      score += mult * profile.multiLineBonus;
      if (isCross) {
        score += profile.crossClearBonus;
      }
    } else if (lines === 1) {
      score += profile.singleLineBonus;
    }

    // 3. 棋盘紧凑度 + 多行/十字铺垫潜力评估（让下一块大块更容易一举多消！）
    if (lines > 0 || inFinisherWindow || i % 2 === 0 || placements.length <= 18) {
      const sim = board.clone();
      sim.applyPlacement({ shape, color: 'green', cellGems: {} }, pos.r, pos.c);
      const q = sim.evaluateBoardQuality();
      score += q.nearFullBonus * 0.85 - q.isolatedHoles * 16 - q.occupied * 0.45;

      // 在第 1/2 块未立即多消时，大力奖励构造“多条近满行/列 + 十字交汇空位”的盘面，
      // 供后续同轮大块一手炸掉 2~4 条线！
      if (slotIdx < 2 && lines <= 1 && profile.setupCrossBonus > 0) {
        const pot = analyzeMultiLinePotential(sim);
        score += pot.adjacentNearPairs * profile.setupCrossBonus * 0.65;
        score += Math.min(4, pot.crossSetupCells) * profile.setupCrossBonus * 0.55;
        if (pot.nearRows >= 2 || pot.nearCols >= 2) {
          score += profile.setupCrossBonus * 0.8;
        }
      }

      if (lines > 0 && q.occupied === 0) {
        score += profile.allClearBonus;
      } else if (inFinisherWindow) {
        const beforeAct = countActiveLines(board);
        const beforeMin = Math.min(beforeAct.activeRows, beforeAct.activeCols);
        const act = countActiveLines(sim);
        const minLinesLeft = Math.min(act.activeRows, act.activeCols);
        score += (8 - minLinesLeft) * 42 * profile.finisherWeight;
        if (minLinesLeft < beforeMin) {
          score += (beforeMin - minLinesLeft) * 75 * profile.finisherWeight;
        } else if (minLinesLeft > beforeMin) {
          score -= (minLinesLeft - beforeMin) * 55 * profile.finisherWeight;
        }
        if (q.occupied < beforeOcc) {
          score += (beforeOcc - q.occupied) * 16 * profile.finisherWeight;
        }
      }
    }

    // 同轮块型多样化（避免 3 块全一样）
    if (usedShapeIds.has(shape.id) && lines < 2) {
      score -= 22;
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

  // 常规候选池：彻底排除 dot1（1×1），中大块绝对主力；小 2 格块按极低概率开放
  const baseLargePool = MEDIUM_LARGE_SHAPES;
  const fullRegularPool = REGULAR_SHAPES;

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
    // 本槽是否允许考虑 h2/v2：整轮最多 1 块且受 small2Allowance 限制
    const allowSmall2ThisSlot = small2CountInRack === 0 && rng() < profile.small2Allowance;
    const activePool = allowSmall2ThisSlot ? fullRegularPool : baseLargePool;
    let chosenEval = null;

    if (useAssist) {
      // 1. 进入低占用窗口优先尝试中大块精准全清规划
      chosenEval = tryPlanAllClearStep(simBoard, profile);

      // 2. 全形态棋盘感知评分（优先多行/十字同消与 2~3 步大块铺垫）
      if (!chosenEval) {
        const evals = [];
        for (let i = 0; i < activePool.length; i++) {
          const ev = evaluateShapeOnBoard(simBoard, activePool[i], profile, usedShapeIds, slot);
          if (ev) evals.push(ev);
        }

        // 若中大块全放不下，才放开 h2/v2（仍绝不发 dot1）
        if (evals.length === 0 && !allowSmall2ThisSlot) {
          for (let i = 0; i < fullRegularPool.length; i++) {
            if (!fullRegularPool[i].isSmall2) continue;
            const ev = evaluateShapeOnBoard(simBoard, fullRegularPool[i], profile, usedShapeIds, slot);
            if (ev) evals.push(ev);
          }
        }

        if (evals.length > 0) {
          evals.sort((a, b) => b.score - a.score);
          const best = evals[0];
          // 遇到全清、十字同消或 >=2 行爆消时直接锁定，不随机稀释爽感！
          if ((best.isAllClear || best.lines >= 2) && profile.assistChance >= 0.5) {
            chosenEval = best;
          } else {
            const occNow = simBoard.countOccupied();
            const k = occNow > 0 && occNow <= 16 && profile.finisherWeight >= 0.75
              ? 1
              : Math.min(profile.topK, evals.length);
            const pickIdx = Math.floor(rng() * k);
            chosenEval = evals[pickIdx];
          }
        }
      }
    }

    if (!chosenEval) {
      // 非辅助随机分支同样彻底排除 dot1，且优先中大块
      const randomPool = allowSmall2ThisSlot ? fullRegularPool : baseLargePool;
      let candidatePool = profile.guaranteeSolvable
        ? randomPool.filter((s) => simBoard.findAllPlacements(s).length > 0)
        : randomPool;

      if (candidatePool.length === 0) {
        candidatePool = fullRegularPool.filter((s) => simBoard.findAllPlacements(s).length > 0);
      }

      if (candidatePool.length > 0) {
        const pickedShape = pickWeightedShape(candidatePool, rng);
        const placements = simBoard.findAllPlacements(pickedShape);
        // 即使随机挑中块，也优先模拟其能消最多行的落点，以便后续槽位衔接多消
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
        // 极端死局兜底：非必解模式仍发中大块形成真实空间死局；必解模式才在无任何 2+ 格落点时兜底
        const fallbackShape = (profile.guaranteeSolvable && simBoard.findAllPlacements(SHAPE_BY_ID.dot1).length > 0)
          ? SHAPE_BY_ID.dot1
          : pickWeightedShape(baseLargePool, rng);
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

  // 蜜月/辅助/复活必解安全网：优先替换为一个能合法落下的中大块，其次 2 格块，仅当满盘全是孤立单格才动用 dot1
  if (profile.guaranteeSolvable && !board.hasAnyLegalMove(rack)) {
    const rescueCandidates = baseLargePool.concat([SHAPE_BY_ID.h2, SHAPE_BY_ID.v2, SHAPE_BY_ID.dot1]);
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
