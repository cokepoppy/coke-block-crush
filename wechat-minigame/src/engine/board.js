'use strict';

const BOARD_SIZE = 8;

class Board {
  constructor(grid) {
    if (grid) {
      this.grid = grid.map((row) => row.map((cell) => (cell ? { color: cell.color, gem: cell.gem || null } : null)));
    } else {
      this.grid = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        this.grid.push(new Array(BOARD_SIZE).fill(null));
      }
    }
  }

  clone() {
    return new Board(this.grid);
  }

  clearAll() {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        this.grid[r][c] = null;
      }
    }
  }

  loadPreset(presetRows, charToCell) {
    this.clearAll();
    if (!presetRows) return;
    for (let r = 0; r < Math.min(BOARD_SIZE, presetRows.length); r++) {
      const line = presetRows[r];
      for (let c = 0; c < Math.min(BOARD_SIZE, line.length); c++) {
        const ch = line[c];
        const spec = charToCell[ch];
        if (spec) {
          this.grid[r][c] = { color: spec.color, gem: spec.gem || null };
        }
      }
    }
  }

  inBounds(r, c) {
    return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  }

  canPlace(shape, baseR, baseC) {
    const cells = shape.cells;
    for (let i = 0; i < cells.length; i++) {
      const r = baseR + cells[i][0];
      const c = baseC + cells[i][1];
      if (!this.inBounds(r, c) || this.grid[r][c] !== null) {
        return false;
      }
    }
    return true;
  }

  findAllPlacements(shape) {
    const list = [];
    const maxR = BOARD_SIZE - shape.rows;
    const maxC = BOARD_SIZE - shape.cols;
    for (let r = 0; r <= maxR; r++) {
      for (let c = 0; c <= maxC; c++) {
        if (this.canPlace(shape, r, c)) {
          list.push({ r, c });
        }
      }
    }
    return list;
  }

  previewPlacement(shape, baseR, baseC) {
    if (!this.canPlace(shape, baseR, baseC)) {
      return { valid: false, cells: [], clearRows: [], clearCols: [], willClear: false };
    }
    const placedSet = new Set();
    const cells = [];
    for (const [dr, dc] of shape.cells) {
      const r = baseR + dr;
      const c = baseC + dc;
      placedSet.add(r * BOARD_SIZE + c);
      cells.push({ r, c });
    }

    const clearRows = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      let full = true;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.grid[r][c] === null && !placedSet.has(r * BOARD_SIZE + c)) {
          full = false;
          break;
        }
      }
      if (full) clearRows.push(r);
    }

    const clearCols = [];
    for (let c = 0; c < BOARD_SIZE; c++) {
      let full = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (this.grid[r][c] === null && !placedSet.has(r * BOARD_SIZE + c)) {
          full = false;
          break;
        }
      }
      if (full) clearCols.push(c);
    }

    return {
      valid: true,
      cells,
      clearRows,
      clearCols,
      willClear: clearRows.length > 0 || clearCols.length > 0,
    };
  }

  applyPlacement(piece, baseR, baseC) {
    if (!this.canPlace(piece.shape, baseR, baseC)) {
      return null;
    }

    const placedCells = [];
    const gemMap = piece.cellGems || {};
    for (let i = 0; i < piece.shape.cells.length; i++) {
      const [dr, dc] = piece.shape.cells[i];
      const r = baseR + dr;
      const c = baseC + dc;
      const gem = gemMap[i] || null;
      this.grid[r][c] = { color: piece.color, gem };
      placedCells.push({ r, c, color: piece.color, gem });
    }

    const clearedRows = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      let full = true;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.grid[r][c] === null) {
          full = false;
          break;
        }
      }
      if (full) clearedRows.push(r);
    }

    const clearedCols = [];
    for (let c = 0; c < BOARD_SIZE; c++) {
      let full = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (this.grid[r][c] === null) {
          full = false;
          break;
        }
      }
      if (full) clearedCols.push(c);
    }

    const clearedMap = new Map();
    const collectedGems = [];

    for (const r of clearedRows) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const key = r * BOARD_SIZE + c;
        if (!clearedMap.has(key) && this.grid[r][c]) {
          clearedMap.set(key, { r, c, color: this.grid[r][c].color, gem: this.grid[r][c].gem });
        }
      }
    }
    for (const c of clearedCols) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        const key = r * BOARD_SIZE + c;
        if (!clearedMap.has(key) && this.grid[r][c]) {
          clearedMap.set(key, { r, c, color: this.grid[r][c].color, gem: this.grid[r][c].gem });
        }
      }
    }

    const clearedCells = [];
    for (const item of clearedMap.values()) {
      this.grid[item.r][item.c] = null;
      clearedCells.push(item);
      if (item.gem) {
        collectedGems.push({ r: item.r, c: item.c, gem: item.gem });
      }
    }

    const linesCleared = clearedRows.length + clearedCols.length;
    const isAllClear = linesCleared > 0 && this.countOccupied() === 0;

    return {
      placedCells,
      clearedRows,
      clearedCols,
      clearedCells,
      collectedGems,
      linesCleared,
      isAllClear,
    };
  }

  countOccupied() {
    let n = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.grid[r][c] !== null) n++;
      }
    }
    return n;
  }

  hasAnyLegalMove(tray) {
    for (let i = 0; i < tray.length; i++) {
      const piece = tray[i];
      if (!piece) continue;
      if (this.findAllPlacements(piece.shape).length > 0) {
        return true;
      }
    }
    return false;
  }

  /**
   * 复活真实救盘：清理中央 4×4 区域（r=2..5, c=2..5），返回被清理的格子供爆炸特效使用
   */
  clearCenterRescue() {
    const cleared = [];
    for (let r = 2; r <= 5; r++) {
      for (let c = 2; c <= 5; c++) {
        if (this.grid[r][c]) {
          cleared.push({ r, c, color: this.grid[r][c].color, gem: this.grid[r][c].gem });
          this.grid[r][c] = null;
        }
      }
    }
    return cleared;
  }

  /**
   * 评估盘面紧凑度与残行/残列接近度（供智能发牌器打分）
   */
  evaluateBoardQuality() {
    let occupied = 0;
    let isolatedHoles = 0;
    let nearFullBonus = 0;

    const rowCounts = new Array(BOARD_SIZE).fill(0);
    const colCounts = new Array(BOARD_SIZE).fill(0);

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.grid[r][c] !== null) {
          occupied++;
          rowCounts[r]++;
          colCounts[c]++;
        } else {
          // 孤立空洞惩罚
          let neighbors = 0;
          if (r === 0 || this.grid[r - 1][c] !== null) neighbors++;
          if (r === BOARD_SIZE - 1 || this.grid[r + 1][c] !== null) neighbors++;
          if (c === 0 || this.grid[r][c - 1] !== null) neighbors++;
          if (c === BOARD_SIZE - 1 || this.grid[r][c + 1] !== null) neighbors++;
          if (neighbors === 4) isolatedHoles++;
        }
      }
    }

    for (let i = 0; i < BOARD_SIZE; i++) {
      if (rowCounts[i] >= 6) nearFullBonus += (rowCounts[i] - 5) * 6;
      if (colCounts[i] >= 6) nearFullBonus += (colCounts[i] - 5) * 6;
    }

    return {
      occupied,
      isolatedHoles,
      nearFullBonus,
    };
  }

  serialize() {
    return this.grid.map((row) => row.map((c) => (c ? `${c.color}:${c.gem || ''}` : '.')).join(',')).join('|');
  }
}

module.exports = {
  Board,
  BOARD_SIZE,
};
