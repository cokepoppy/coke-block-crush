#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Three-way quantitative dealer benchmark: v2 (beloved baseline) vs v8 (old v3 dealer) vs v9 (pure dealer feel).
 *
 * Loads v2 and v8 `shapes.js` + `dealer.js` directly from git commits into isolated CommonJS sandboxes,
 * and evaluates v2, v8, and current v9 on identical fixed seeds across 4 suites:
 *   1. L1–L3 Honeymoon Standard Human-Play Benchmark (10 seeds × 3 levels × 18 racks = 540 racks / 1,620 pieces)
 *   2. L1–L3 Real Opening Feel (First 3 racks of L1/L2/L3 across 10 seeds = 90 opening racks)
 *   3. L1–L6 150-Rack Mixed-Stage Benchmark (seed 20261219, 450 pieces)
 *   4. Late-Game (L10 + Classic High Score, 20 runs) Natural Deadlock & Rewarded-Ad Rescue Verification
 */

const ROOT = path.resolve(__dirname, '..');
const { Board, BOARD_SIZE } = require(path.join(ROOT, 'wechat-minigame/src/engine/board.js'));
const { getLevelConfig, CHAR_TO_CELL } = require(path.join(ROOT, 'wechat-minigame/src/config/levels.js'));
const palette = require(path.join(ROOT, 'wechat-minigame/src/config/palette.js'));

function loadDealerFromGit(gitRef) {
  const shapesCode = execFileSync('git', ['show', `${gitRef}:wechat-minigame/src/config/shapes.js`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const dealerCode = execFileSync('git', ['show', `${gitRef}:wechat-minigame/src/engine/dealer.js`], {
    cwd: ROOT,
    encoding: 'utf8',
  });

  const shapesMod = { exports: {} };
  vm.runInNewContext(
    `(function(exports, require, module) {\n${shapesCode}\n})`,
    { console }
  )(shapesMod.exports, () => { throw new Error('unexpected require in shapes.js'); }, shapesMod);

  const dealerMod = { exports: {} };
  const customRequire = (req) => {
    if (req === '../config/shapes') return shapesMod.exports;
    if (req === '../config/palette') return palette;
    if (req === './board') return { Board, BOARD_SIZE };
    throw new Error(`Unexpected require in ${gitRef} dealer.js: ${req}`);
  };
  vm.runInNewContext(
    `(function(exports, require, module) {\n${dealerCode}\n})`,
    { console, Date, Math, Set, Map, Array }
  )(dealerMod.exports, customRequire, dealerMod);

  return {
    shapes: shapesMod.exports,
    dealer: dealerMod.exports,
  };
}

function loadCurrentDealer() {
  const shapesPath = path.join(ROOT, 'wechat-minigame/src/config/shapes.js');
  const dealerPath = path.join(ROOT, 'wechat-minigame/src/engine/dealer.js');
  delete require.cache[require.resolve(shapesPath)];
  delete require.cache[require.resolve(dealerPath)];
  return {
    shapes: require(shapesPath),
    dealer: require(dealerPath),
  };
}

/**
 * Standard human-like E2E player heuristic (exact match with record-video-exp E2E smart player):
 * Always prioritizes immediate clears (All-Clear > Multi-Line > Single-Line),
 * then compact board placement that builds toward 6+ cell lines.
 */
function playRackSmartHuman(board, rack) {
  const rem = rack.slice();
  const boardWasNonEmpty = board.countOccupied() > 0;
  let piecesCleared = 0;
  let totalLines = 0;
  let multiLineMoves = 0;
  let crossMoves = 0;
  let allClears = 0;
  let deadlocked = false;

  // Measure immediate-clear capability on the ORIGINAL board right when the 3-piece rack is dealt!
  let immediateClearPiecesOnDeal = 0;
  for (const p of rack) {
    const placements = board.findAllPlacements(p.shape);
    let canClearNow = false;
    for (const pos of placements) {
      const prev = board.previewPlacement(p.shape, pos.r, pos.c);
      if (prev.willClear) {
        canClearNow = true;
        break;
      }
    }
    if (canClearNow) immediateClearPiecesOnDeal++;
  }

  while (rem.length > 0) {
    let best = null;
    for (let i = 0; i < rem.length; i++) {
      const p = rem[i];
      const placements = board.findAllPlacements(p.shape);
      for (const pos of placements) {
        const sim = board.clone();
        const res = sim.applyPlacement(p, pos.r, pos.c);
        if (!res) continue;

        let sc = res.linesCleared * 260;
        if (res.linesCleared >= 2) sc += res.linesCleared * 260;
        if (res.clearedRows.length > 0 && res.clearedCols.length > 0) sc += 240;
        if (res.isAllClear) sc += 2200;
        sc -= sim.countOccupied() * 2.4;
        for (let r = 0; r < BOARD_SIZE; r++) {
          let cnt = 0;
          for (let c = 0; c < BOARD_SIZE; c++) if (sim.grid[r][c]) cnt++;
          if (cnt >= 6) sc += cnt * 10;
        }
        for (let c = 0; c < BOARD_SIZE; c++) {
          let cnt = 0;
          for (let r = 0; r < BOARD_SIZE; r++) if (sim.grid[r][c]) cnt++;
          if (cnt >= 6) sc += cnt * 10;
        }
        if (!best || sc > best.sc) {
          best = { i, pos, sc };
        }
      }
    }
    if (!best) {
      deadlocked = true;
      break;
    }
    const [chosen] = rem.splice(best.i, 1);
    const res = board.applyPlacement(chosen, best.pos.r, best.pos.c);
    if (res && res.linesCleared > 0) {
      piecesCleared++;
      totalLines += res.linesCleared;
      if (res.linesCleared >= 2) multiLineMoves++;
      if (res.clearedRows.length > 0 && res.clearedCols.length > 0) crossMoves++;
      if (res.isAllClear) allClears++;
    }
  }

  return {
    boardWasNonEmpty,
    immediateClearPiecesOnDeal,
    piecesCleared,
    totalLines,
    multiLineMoves,
    crossMoves,
    allClears,
    deadlocked,
  };
}

function runHoneymoonSuite(bundle, seeds, racksPerLevel = 18) {
  const { dealRack, hasFullRackSolution, createRng } = bundle.dealer;
  const stats = {
    racks: 0,
    nonEmptyRacks: 0,
    pieces: 0,
    nonEmptyPieces: 0,
    dot1: 0,
    small2: 0,
    tier3: 0,
    sq3BigL: 0,
    totalCells: 0,
    solvableRacks: 0,
    immediateClearPieces: 0,
    racksWithImmediateClear: 0,
    nonEmptyRacksWithImmediateClear: 0,
    racksWithAtLeast1Clear: 0,
    racksWithAtLeast2Clears: 0,
    racksWithAll3Clear: 0,
    piecesThatCleared: 0,
    totalLinesCleared: 0,
    multiLineMoves: 0,
    crossMoves: 0,
    allClears: 0,
    plannedClearsSum: 0,
    plannedAllClears: 0,
    deadlocks: 0,
  };

  for (const seed of seeds) {
    const rng = createRng(seed);
    for (let lvl = 1; lvl <= 3; lvl++) {
      const cfg = getLevelConfig(lvl);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);

      for (let r = 0; r < racksPerLevel; r++) {
        const dealt = dealRack(board, {
          mode: cfg.mode,
          assistLevel: cfg.assistLevel,
          rackIndex: r,
          score: r * 45,
          remainingGems: Object.assign({}, cfg.gems),
          gemDropRate: cfg.gemDropRate,
        }, rng);

        stats.racks++;
        if (hasFullRackSolution(board, dealt.rack)) stats.solvableRacks++;
        stats.plannedClearsSum += (dealt.meta && dealt.meta.plannedClears) || 0;
        if (dealt.meta && dealt.meta.plannedAllClear) stats.plannedAllClears++;

        for (const p of dealt.rack) {
          stats.pieces++;
          stats.totalCells += p.shape.cells.length;
          if (p.shape.id === 'dot1') stats.dot1++;
          if (p.shape.id === 'h2' || p.shape.id === 'v2') stats.small2++;
          if (p.shape.tier === 3) stats.tier3++;
          if (p.shape.id === 'sq3' || p.shape.id.startsWith('bigL')) stats.sq3BigL++;
        }

        const res = playRackSmartHuman(board, dealt.rack);
        if (res.boardWasNonEmpty) {
          stats.nonEmptyRacks++;
          stats.nonEmptyPieces += 3;
          if (res.immediateClearPiecesOnDeal >= 1) stats.nonEmptyRacksWithImmediateClear++;
        }
        stats.immediateClearPieces += res.immediateClearPiecesOnDeal;
        if (res.immediateClearPiecesOnDeal >= 1) stats.racksWithImmediateClear++;
        if (res.piecesCleared >= 1) stats.racksWithAtLeast1Clear++;
        if (res.piecesCleared >= 2) stats.racksWithAtLeast2Clears++;
        if (res.piecesCleared >= 3) stats.racksWithAll3Clear++;
        stats.piecesThatCleared += res.piecesCleared;
        stats.totalLinesCleared += res.totalLines;
        stats.multiLineMoves += res.multiLineMoves;
        stats.crossMoves += res.crossMoves;
        stats.allClears += res.allClears;
        if (res.deadlocked) {
          stats.deadlocks++;
          board.clearCenterRescue();
        }
      }
    }
  }

  return stats;
}

function runMixedL1L6Suite(bundle, seed) {
  const { dealRack, createRng } = bundle.dealer;
  const rng = createRng(seed);
  const stats = {
    racks: 0,
    nonEmptyRacks: 0,
    pieces: 0,
    dot1: 0,
    small2: 0,
    tier3: 0,
    sq3BigL: 0,
    totalCells: 0,
    multiLineMoves: 0,
    crossMoves: 0,
    allClears: 0,
    piecesThatCleared: 0,
    immediateClearPieces: 0,
    racksWithAtLeast1Clear: 0,
    racksWithAtLeast2Clears: 0,
    racksWithImmediateClear: 0,
    nonEmptyRacksWithImmediateClear: 0,
  };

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

      stats.racks++;
      for (const p of dealt.rack) {
        stats.pieces++;
        stats.totalCells += p.shape.cells.length;
        if (p.shape.id === 'dot1') stats.dot1++;
        if (p.shape.id === 'h2' || p.shape.id === 'v2') stats.small2++;
        if (p.shape.tier === 3) stats.tier3++;
        if (p.shape.id === 'sq3' || p.shape.id.startsWith('bigL')) stats.sq3BigL++;
      }

      const res = playRackSmartHuman(board, dealt.rack);
      if (res.boardWasNonEmpty) {
        stats.nonEmptyRacks++;
        if (res.immediateClearPiecesOnDeal >= 1) stats.nonEmptyRacksWithImmediateClear++;
      }
      stats.immediateClearPieces += res.immediateClearPiecesOnDeal;
      if (res.immediateClearPiecesOnDeal >= 1) stats.racksWithImmediateClear++;
      if (res.piecesCleared >= 1) stats.racksWithAtLeast1Clear++;
      if (res.piecesCleared >= 2) stats.racksWithAtLeast2Clears++;
      stats.piecesThatCleared += res.piecesCleared;
      stats.multiLineMoves += res.multiLineMoves;
      stats.crossMoves += res.crossMoves;
      stats.allClears += res.allClears;
      if (res.deadlocked) {
        board.clearCenterRescue();
      }
    }
  }
  return stats;
}

function runLateGameDeadlockSuite(bundle, seeds) {
  const { dealRack, hasFullRackSolution, createRng } = bundle.dealer;
  let games = 0;
  let naturalDeadlocks = 0;
  let rescueSolvable = 0;
  let dot1InLate = 0;
  let totalPiecesLate = 0;

  for (const seed of seeds) {
    const rng = createRng(seed + 9000);
    for (const scenario of ['L10', 'classic_high']) {
      games++;
      const board = new Board();
      if (scenario === 'L10') {
        const cfg = getLevelConfig(10);
        board.loadPreset(cfg.preset, CHAR_TO_CELL);
      }
      let score = scenario === 'classic_high' ? 1400 : 200;

      for (let r = 0; r < 60; r++) {
        const dealt = dealRack(board, {
          mode: scenario === 'classic_high' ? 'classic' : 'gem',
          assistLevel: 'strategic',
          rackIndex: r,
          score,
          remainingGems: scenario === 'L10' ? { diamond: 20, amber: 20, emerald: 20 } : {},
          gemDropRate: 0.4,
        }, rng);

        for (const p of dealt.rack) {
          totalPiecesLate++;
          if (p.shape.id === 'dot1') dot1InLate++;
        }

        let stuck = false;
        for (const p of dealt.rack) {
          const placements = board.findAllPlacements(p.shape);
          if (placements.length === 0) {
            stuck = true;
            break;
          }
          const pos = placements[Math.floor(placements.length / 2)];
          const res = board.applyPlacement(p, pos.r, pos.c);
          if (res) score += p.shape.cells.length * 2 + res.linesCleared * 25;
        }

        if (stuck) {
          naturalDeadlocks++;
          board.clearCenterRescue();
          const rescueDealt = dealRack(board, {
            mode: scenario === 'classic_high' ? 'classic' : 'gem',
            assistLevel: 'strategic',
            rackIndex: r + 1,
            score,
            isRescue: true,
          }, rng);
          for (const p of rescueDealt.rack) {
            totalPiecesLate++;
            if (p.shape.id === 'dot1') dot1InLate++;
          }
          if (hasFullRackSolution(board, rescueDealt.rack)) {
            rescueSolvable++;
          }
          break;
        }
      }
    }
  }

  return {
    games,
    naturalDeadlocks,
    rescueSolvable,
    dot1InLate,
    totalPiecesLate,
  };
}

function pct(num, den) {
  return den === 0 ? '0.00%' : `${((num / den) * 100).toFixed(2)}%`;
}

function summarize(name, hm, opening, mixed, late) {
  return {
    name,
    honeymoon: {
      racks: hm.racks,
      nonEmptyRacks: hm.nonEmptyRacks,
      pieces: hm.pieces,
      dot1Count: hm.dot1,
      dot1Pct: pct(hm.dot1, hm.pieces),
      small2Count: hm.small2,
      small2Pct: pct(hm.small2, hm.pieces),
      tier3Pct: pct(hm.tier3, hm.pieces),
      sq3BigLPct: pct(hm.sq3BigL, hm.pieces),
      avgCells: (hm.totalCells / hm.pieces).toFixed(2),
      solvablePct: pct(hm.solvableRacks, hm.racks),
      immediateClearPieceRate: pct(hm.immediateClearPieces, hm.nonEmptyPieces),
      nonEmptyRackImmediatePct: pct(hm.nonEmptyRacksWithImmediateClear, hm.nonEmptyRacks),
      rackImmediateClearPct: pct(hm.racksWithImmediateClear, hm.racks),
      rackAtLeast1ClearPct: pct(hm.racksWithAtLeast1Clear, hm.racks),
      rackAtLeast2ClearsPct: pct(hm.racksWithAtLeast2Clears, hm.racks),
      pieceClearRate: pct(hm.piecesThatCleared, hm.pieces),
      totalLinesCleared: hm.totalLinesCleared,
      multiLineMoves: hm.multiLineMoves,
      crossMoves: hm.crossMoves,
      allClears: hm.allClears,
      deadlocks: hm.deadlocks,
    },
    opening: {
      racks: opening.racks,
      dot1Pct: pct(opening.dot1, opening.pieces),
      small2Pct: pct(opening.small2, opening.pieces),
      sq3BigLPct: pct(opening.sq3BigL, opening.pieces),
      avgCells: (opening.totalCells / opening.pieces).toFixed(2),
      nonEmptyRackImmediatePct: pct(opening.nonEmptyRacksWithImmediateClear, opening.nonEmptyRacks),
      rackAtLeast1ClearPct: pct(opening.racksWithAtLeast1Clear, opening.racks),
      rackAtLeast2ClearsPct: pct(opening.racksWithAtLeast2Clears, opening.racks),
      pieceClearRate: pct(opening.piecesThatCleared, opening.pieces),
      multiLineMoves: opening.multiLineMoves,
      allClears: opening.allClears,
    },
    mixedL1L6: {
      racks: mixed.racks,
      pieces: mixed.pieces,
      dot1Pct: pct(mixed.dot1, mixed.pieces),
      small2Pct: pct(mixed.small2, mixed.pieces),
      tier3Pct: pct(mixed.tier3, mixed.pieces),
      sq3BigLPct: pct(mixed.sq3BigL, mixed.pieces),
      avgCells: (mixed.totalCells / mixed.pieces).toFixed(2),
      nonEmptyRackImmediatePct: pct(mixed.nonEmptyRacksWithImmediateClear, mixed.nonEmptyRacks),
      rackAtLeast1ClearPct: pct(mixed.racksWithAtLeast1Clear, mixed.racks),
      rackAtLeast2ClearsPct: pct(mixed.racksWithAtLeast2Clears, mixed.racks),
      pieceClearRate: pct(mixed.piecesThatCleared, mixed.pieces),
      multiLineMoves: mixed.multiLineMoves,
      crossMoves: mixed.crossMoves,
      allClears: mixed.allClears,
    },
    lateGame: late,
  };
}

function main() {
  const SEEDS = [20261219, 777, 42, 1337, 202601, 8888, 9527, 31415, 27182, 65537];
  const v2 = loadDealerFromGit('wx/exp/video-to-game-from-scratch-v2-fx-audio');
  const v8 = loadDealerFromGit('wx/exp/video-to-game-from-scratch-v8-voice-passion');
  const v9 = loadCurrentDealer();

  const versions = [
    { name: 'v2 (原好评基线)', bundle: v2 },
    { name: 'v8 (旧v3发牌)', bundle: v8 },
    { name: 'v9 (修复后)', bundle: v9 },
  ];

  const report = versions.map(({ name, bundle }) => {
    const hm = runHoneymoonSuite(bundle, SEEDS, 18);
    const opening = runHoneymoonSuite(bundle, SEEDS, 3);
    const mixed = runMixedL1L6Suite(bundle, 20261219);
    const late = runLateGameDeadlockSuite(bundle, SEEDS);
    return summarize(name, hm, opening, mixed, late);
  });

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('=== 1. L1–L3 Honeymoon Standard Human-Play Benchmark (540 racks / 1,620 pieces) ===');
  console.table(report.map((r) => ({
    Version: r.name,
    '1×1': r.honeymoon.dot1Pct,
    '1×2/2×1': r.honeymoon.small2Pct,
    'sq3/bigL': r.honeymoon.sq3BigLPct,
    'AvgCells': r.honeymoon.avgCells,
    'Solvable': r.honeymoon.solvablePct,
    'NonEmptyImmPiece': r.honeymoon.immediateClearPieceRate,
    'NonEmptyRack>=1Imm': r.honeymoon.nonEmptyRackImmediatePct,
    'Rack>=1Clr': r.honeymoon.rackAtLeast1ClearPct,
    'Rack>=2Clr': r.honeymoon.rackAtLeast2ClearsPct,
    'MultiLine': r.honeymoon.multiLineMoves,
    'AllClears': r.honeymoon.allClears,
  })));

  console.log('\n=== 2. L1–L3 Opening 3 Racks First-Impression Benchmark (90 racks / 270 pieces) ===');
  console.table(report.map((r) => ({
    Version: r.name,
    '1×1': r.opening.dot1Pct,
    '1×2/2×1': r.opening.small2Pct,
    'sq3/bigL': r.opening.sq3BigLPct,
    'AvgCells': r.opening.avgCells,
    'NonEmptyRack>=1Imm': r.opening.nonEmptyRackImmediatePct,
    'Rack>=1Clr': r.opening.rackAtLeast1ClearPct,
    'Rack>=2Clr': r.opening.rackAtLeast2ClearsPct,
    'PieceClrRate': r.opening.pieceClearRate,
    'MultiLine': r.opening.multiLineMoves,
    'AllClears': r.opening.allClears,
  })));

  console.log('\n=== 3. L1–L6 150-Rack Mixed-Stage Benchmark (seed 20261219, 450 pieces) ===');
  console.table(report.map((r) => ({
    Version: r.name,
    '1×1': r.mixedL1L6.dot1Pct,
    '1×2/2×1': r.mixedL1L6.small2Pct,
    'sq3/bigL': r.mixedL1L6.sq3BigLPct,
    'AvgCells': r.mixedL1L6.avgCells,
    'NonEmptyRack>=1Imm': r.mixedL1L6.nonEmptyRackImmediatePct,
    'Rack>=1Clr': r.mixedL1L6.rackAtLeast1ClearPct,
    'Rack>=2Clr': r.mixedL1L6.rackAtLeast2ClearsPct,
    'MultiLine': r.mixedL1L6.multiLineMoves,
    'Cross': r.mixedL1L6.crossMoves,
    'AllClears': r.mixedL1L6.allClears,
  })));

  console.log('\n=== 4. Late-Game (L10 + Classic High Score, 20 runs) Natural Deadlock & Rescue ===');
  console.table(report.map((r) => ({
    Version: r.name,
    Games: r.lateGame.games,
    NaturalDeadlocks: r.lateGame.naturalDeadlocks,
    RescueSolvable: `${r.lateGame.rescueSolvable}/${r.lateGame.naturalDeadlocks}`,
    '1×1InLate': `${r.lateGame.dot1InLate}/${r.lateGame.totalPiecesLate}`,
  })));
}

main();
