#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const { Board, BOARD_SIZE } = require(path.join(ROOT, 'wechat-minigame/src/engine/board.js'));
const { getLevelConfig, CHAR_TO_CELL } = require(path.join(ROOT, 'wechat-minigame/src/config/levels.js'));
const { dealRack, createRng, hasFullRackSolution } = require(path.join(ROOT, 'wechat-minigame/src/engine/dealer.js'));

function playRackBestSequence(board, rack) {
  const boardWasNonEmpty = board.countOccupied() > 0;
  let immediateClearPiecesOnDeal = 0;
  for (const p of rack) {
    const placements = board.findAllPlacements(p.shape);
    for (const pos of placements) {
      if (board.previewPlacement(p.shape, pos.r, pos.c).willClear) {
        immediateClearPiecesOnDeal++;
        break;
      }
    }
  }

  // Human-smart greedy order (identical player model across R0/R1/R2/R3 for fair A/B!)
  const rem = rack.slice();
  let piecesCleared = 0;
  let totalLines = 0;
  let multiLineMoves = 0;
  let crossMoves = 0;
  let allClears = 0;
  let maxLinesInMove = 0;
  let deadlocked = false;
  let setupToMultiChain = false;
  let firstMoveCleared = false;

  let moveIdx = 0;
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
        if (res.linesCleared >= 2) sc += res.linesCleared * 280;
        if (res.clearedRows.length > 0 && res.clearedCols.length > 0) sc += 260;
        if (res.isAllClear) sc += 2400;
        sc -= sim.countOccupied() * 2.4;

        // Also check 1-step synergy if another remaining piece can clear >=2 lines or all-clear!
        if (rem.length > 1 && res.linesCleared === 0 && placements.length <= 24) {
          let bestNextBonus = 0;
          for (let j = 0; j < rem.length; j++) {
            if (j === i) continue;
            const np = rem[j];
            const nps = sim.findAllPlacements(np.shape);
            for (let k = 0; k < nps.length; k++) {
              const prev = sim.previewPlacement(np.shape, nps[k].r, nps[k].c);
              const nl = prev.clearRows.length + prev.clearCols.length;
              if (nl >= 2) {
                const nCross = prev.clearRows.length > 0 && prev.clearCols.length > 0;
                const b = nl * 95 + (nCross ? 90 : 0);
                if (b > bestNextBonus) bestNextBonus = b;
              }
            }
          }
          sc += bestNextBonus;
        }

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

        if (!best || sc > best.sc) best = { i, pos, sc };
      }
    }

    if (!best) {
      deadlocked = true;
      break;
    }

    const [chosen] = rem.splice(best.i, 1);
    const res = board.applyPlacement(chosen, best.pos.r, best.pos.c);
    if (res && res.linesCleared > 0) {
      if (moveIdx === 0) firstMoveCleared = true;
      piecesCleared++;
      totalLines += res.linesCleared;
      if (res.linesCleared > maxLinesInMove) maxLinesInMove = res.linesCleared;
      if (res.linesCleared >= 2) {
        multiLineMoves++;
        if (moveIdx >= 1 && !firstMoveCleared) setupToMultiChain = true;
      }
      if (res.clearedRows.length > 0 && res.clearedCols.length > 0) crossMoves++;
      if (res.isAllClear) {
        allClears++;
        if (moveIdx >= 1) setupToMultiChain = true;
      }
    }
    moveIdx++;
  }

  return {
    boardWasNonEmpty,
    immediateClearPiecesOnDeal,
    piecesCleared,
    totalLines,
    multiLineMoves,
    crossMoves,
    allClears,
    maxLinesInMove,
    deadlocked,
    setupToMultiChain,
  };
}

function runAdventure300() {
  const seeds = [101, 202, 303, 404, 505, 606, 707, 808, 909, 1010];
  const levels = [
    { id: 1, racks: 8 },
    { id: 2, racks: 8 },
    { id: 3, racks: 7 },
    { id: 4, racks: 7 },
  ]; // 10 * (8+8+7+7) = 300 racks exact!

  let totalRacks = 0;
  let totalPieces = 0;
  let dot1Count = 0;
  let small2Count = 0;
  let giantL13Count = 0;
  let totalL13Pieces = 0;
  let cellSum = 0;
  let solvableRacks = 0;
  let nonEmptyRacks = 0;
  let nonEmptyImmPieces = 0;
  let nonEmptyRackAtLeast1Imm = 0;
  let rackAtLeast1Clr = 0;
  let rackAtLeast2Clr = 0;
  let rackAll3Clr = 0;
  let multiLineMoves = 0;
  let racksWithMultiLine = 0;
  let crossMoves = 0;
  let racksWithCross = 0;
  let allClears = 0;
  let synergyChains = 0;
  let totalLines = 0;

  for (const seed of seeds) {
    const rng = createRng(seed * 7919);
    for (const lv of levels) {
      const cfg = getLevelConfig(lv.id);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);
      const remGems = Object.assign({}, cfg.gems || {});

      for (let r = 0; r < lv.racks; r++) {
        const dealt = dealRack(
          board,
          {
            mode: cfg.mode,
            assistLevel: cfg.assistLevel,
            rackIndex: r,
            score: r * 90,
            remainingGems: remGems,
            gemDropRate: cfg.gemDropRate || 0,
            isRescue: false,
          },
          rng
        );
        const rack = dealt.rack;
        totalRacks++;
        if (hasFullRackSolution(board, rack)) solvableRacks++;

        for (const p of rack) {
          totalPieces++;
          const len = p.shape.cells.length;
          cellSum += len;
          if (p.shape.id === 'dot1') dot1Count++;
          if (p.shape.isSmall2) small2Count++;
          if (lv.id <= 3) {
            totalL13Pieces++;
            if (p.shape.id === 'sq3' || p.shape.id.startsWith('bigL')) giantL13Count++;
          }
        }

        const res = playRackBestSequence(board, rack);
        if (res.boardWasNonEmpty) {
          nonEmptyRacks++;
          nonEmptyImmPieces += res.immediateClearPiecesOnDeal;
          if (res.immediateClearPiecesOnDeal >= 1) nonEmptyRackAtLeast1Imm++;
        }
        if (res.piecesCleared >= 1) rackAtLeast1Clr++;
        if (res.piecesCleared >= 2) rackAtLeast2Clr++;
        if (res.piecesCleared === 3) rackAll3Clr++;
        multiLineMoves += res.multiLineMoves;
        if (res.multiLineMoves > 0) racksWithMultiLine++;
        crossMoves += res.crossMoves;
        if (res.crossMoves > 0) racksWithCross++;
        allClears += res.allClears;
        if (res.setupToMultiChain || res.piecesCleared >= 2) synergyChains++;
        totalLines += res.totalLines;

        if (res.deadlocked) {
          board.clearCenterRescue();
        }
      }
    }
  }

  return {
    totalRacks,
    totalPieces,
    dot1Pct: Number(((dot1Count / totalPieces) * 100).toFixed(2)),
    small2Pct: Number(((small2Count / totalPieces) * 100).toFixed(2)),
    giantL13Pct: Number(((giantL13Count / Math.max(1, totalL13Pieces)) * 100).toFixed(2)),
    avgCells: Number((cellSum / totalPieces).toFixed(2)),
    solvablePct: Number(((solvableRacks / totalRacks) * 100).toFixed(2)),
    nonEmptyImmPiecePct: Number(((nonEmptyImmPieces / Math.max(1, nonEmptyRacks * 3)) * 100).toFixed(2)),
    nonEmptyRackImmPct: Number(((nonEmptyRackAtLeast1Imm / Math.max(1, nonEmptyRacks)) * 100).toFixed(2)),
    rack1ClrPct: Number(((rackAtLeast1Clr / totalRacks) * 100).toFixed(2)),
    rack2ClrPct: Number(((rackAtLeast2Clr / totalRacks) * 100).toFixed(2)),
    rack3ClrPct: Number(((rackAll3Clr / totalRacks) * 100).toFixed(2)),
    multiLineMoves,
    multiLineRackPct: Number(((racksWithMultiLine / totalRacks) * 100).toFixed(2)),
    crossMoves,
    crossRackPct: Number(((racksWithCross / totalRacks) * 100).toFixed(2)),
    allClears,
    allClearRackPct: Number(((allClears / totalRacks) * 100).toFixed(2)),
    synergyChainPct: Number(((synergyChains / totalRacks) * 100).toFixed(2)),
    avgLinesPerRack: Number((totalLines / totalRacks).toFixed(2)),
  };
}

function runClassic100() {
  const seeds = [11, 22, 33, 44, 55, 66, 77, 88, 99, 110];
  let totalRacks = 0;
  let totalPieces = 0;
  let dot1Count = 0;
  let multiLineMoves = 0;
  let crossMoves = 0;
  let allClears = 0;
  let rackAtLeast1Clr = 0;
  let totalLines = 0;

  for (const seed of seeds) {
    const rng = createRng(seed * 3571);
    const board = new Board();
    let score = 0;
    for (let r = 0; r < 10; r++) {
      const dealt = dealRack(board, { mode: 'classic', score, rackIndex: r, isRescue: false }, rng);
      totalRacks++;
      for (const p of dealt.rack) {
        totalPieces++;
        if (p.shape.id === 'dot1') dot1Count++;
      }
      const res = playRackBestSequence(board, dealt.rack);
      if (res.piecesCleared >= 1) rackAtLeast1Clr++;
      multiLineMoves += res.multiLineMoves;
      crossMoves += res.crossMoves;
      allClears += res.allClears;
      totalLines += res.totalLines;
      score += 40 + res.totalLines * 36;
      if (res.deadlocked) break;
    }
  }

  return {
    totalRacks,
    dot1Pct: Number(((dot1Count / Math.max(1, totalPieces)) * 100).toFixed(2)),
    rack1ClrPct: Number(((rackAtLeast1Clr / Math.max(1, totalRacks)) * 100).toFixed(2)),
    multiLineMoves,
    crossMoves,
    allClears,
    avgLinesPerRack: Number((totalLines / Math.max(1, totalRacks)).toFixed(2)),
  };
}

function runLateDeadlock20() {
  let games = 0;
  let naturalDeadlocks = 0;
  let rescueSolvable = 0;
  let lateDot1 = 0;
  let latePieces = 0;

  for (let g = 0; g < 20; g++) {
    games++;
    const rng = createRng(99000 + g * 131);
    const board = new Board();
    const isL10 = g < 10;
    if (isL10) {
      const cfg = getLevelConfig(10);
      board.loadPreset(cfg.preset, CHAR_TO_CELL);
    }
    let dead = false;
    for (let r = 0; r < 80; r++) {
      const dealt = dealRack(
        board,
        isL10
          ? { mode: 'gem', assistLevel: 'strategic', rackIndex: r, score: r * 120, isRescue: false }
          : { mode: 'classic', score: 1500 + r * 120, rackIndex: r, isRescue: false },
        rng
      );
      for (const p of dealt.rack) {
        latePieces++;
        if (p.shape.id === 'dot1') lateDot1++;
      }
      // Deliberately mediocre late-game player (picks first legal placement without lookahead)
      for (const p of dealt.rack) {
        const ps = board.findAllPlacements(p.shape);
        if (ps.length === 0) {
          dead = true;
          break;
        }
        board.applyPlacement(p, ps[0].r, ps[0].c);
      }
      if (dead) {
        naturalDeadlocks++;
        board.clearCenterRescue();
        const rescueDealt = dealRack(board, { mode: 'classic', score: 1600, rackIndex: r + 1, isRescue: true }, rng);
        if (board.hasAnyLegalMove(rescueDealt.rack)) rescueSolvable++;
        break;
      }
    }
  }

  return {
    games,
    naturalDeadlocks,
    rescueSolvable,
    lateDot1,
    latePieces,
    lateDot1Pct: Number(((lateDot1 / Math.max(1, latePieces)) * 100).toFixed(2)),
  };
}

const report = {
  timestamp: new Date().toISOString(),
  adventure300: runAdventure300(),
  classic100: runClassic100(),
  lateDeadlock20: runLateDeadlock20(),
};

const outIdx = process.argv.indexOf('--out');
if (outIdx >= 0 && process.argv[outIdx + 1]) {
  fs.mkdirSync(path.dirname(process.argv[outIdx + 1]), { recursive: true });
  fs.writeFileSync(process.argv[outIdx + 1], JSON.stringify(report, null, 2));
}

console.log('=== 300-Round Monte-Carlo Dealer Benchmark ===');
console.log('1) Adventure L1-L4 (300 racks / 900 pieces):');
console.table([report.adventure300]);
console.log('2) Classic Mode Early-Mid Flow (100 racks):');
console.table([report.classic100]);
console.log('3) Late-Game Natural Deadlock & 4x4 Rescue (20 games):');
console.table([report.lateDeadlock20]);
