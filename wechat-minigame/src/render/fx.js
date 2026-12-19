'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');

/**
 * 视觉特效系统：
 * - 行/列消除光束扫描
 * - 立体方块粉碎粒子与星芒
 * - 宝石沿贝塞尔曲线飞向顶部计数器 + 到达星爆
 * - 连击升调夸赞飘字（漂亮！/超赞！/完美！/无敌！/全清！）
 * - 进度里程碑飘带（已完成 25% / 50% / 80%）
 * - 全清/通关彩带喷发与微震屏
 */
class FxSystem {
  constructor() {
    this.particles = [];
    this.beams = [];
    this.floatingTexts = [];
    this.flyingGems = [];
    this.ribbon = null;
    this.boardGoldGlow = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
  }

  clearTransient() {
    this.particles = [];
    this.beams = [];
    this.floatingTexts = [];
    this.flyingGems = [];
    this.ribbon = null;
    this.boardGoldGlow = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
  }

  triggerShake(power, duration) {
    this.shakePower = Math.max(this.shakePower, power || 5);
    this.shakeTime = Math.max(this.shakeTime, duration || 0.22);
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const mag = this.shakePower * Math.min(1, this.shakeTime / 0.2);
    return {
      x: (Math.random() * 2 - 1) * mag,
      y: (Math.random() * 2 - 1) * mag,
    };
  }

  onPlacementResult(result, ctx) {
    const { layout, combo, gainedScore, pieceColor, targetGems } = ctx;
    const { boardRect, cellSize } = layout;

    if (result.linesCleared === 0) {
      // 轻柔落子尘光
      for (const cell of result.placedCells) {
        const cx = boardRect.x + (cell.c + 0.5) * cellSize;
        const cy = boardRect.y + (cell.r + 0.5) * cellSize;
        this.particles.push({
          x: cx,
          y: cy,
          vx: (Math.random() - 0.5) * 35,
          vy: (Math.random() - 0.5) * 35,
          size: 4,
          color: '#FFFFFF',
          alpha: 0.5,
          life: 0,
          maxLife: 0.24,
          rot: 0,
          vrot: 0,
          kind: 'spark',
        });
      }
      return;
    }

    // 震屏强度随消除行数与全清递进
    this.triggerShake(
      result.isAllClear ? 11 : Math.min(9, 3.5 + result.linesCleared * 2.1),
      result.isAllClear ? 0.36 : 0.22
    );

    const tilePal = PALETTE.tiles[pieceColor] || PALETTE.tiles.green;

    // 整行光束
    for (const r of result.clearedRows) {
      this.beams.push({
        x: boardRect.x,
        y: boardRect.y + r * cellSize,
        w: boardRect.w,
        h: cellSize,
        color: tilePal.glow,
        life: 0,
        maxLife: 0.34,
      });
    }
    // 整列光束
    for (const c of result.clearedCols) {
      this.beams.push({
        x: boardRect.x + c * cellSize,
        y: boardRect.y,
        w: cellSize,
        h: boardRect.h,
        color: tilePal.glow,
        life: 0,
        maxLife: 0.34,
      });
    }

    // 粉碎立体小方块粒子
    for (const cell of result.clearedCells) {
      const cx = boardRect.x + (cell.c + 0.5) * cellSize;
      const cy = boardRect.y + (cell.r + 0.5) * cellSize;
      const col = (PALETTE.tiles[cell.color] || PALETTE.tiles.yellow).base;
      const count = result.linesCleared >= 2 ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 170;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 55,
          size: 5 + Math.random() * 6,
          color: i === 0 ? '#FFFFFF' : col,
          alpha: 1,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.25,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 10,
          kind: i === 0 ? 'spark' : 'cube',
        });
      }
    }

    // 宝石飞向顶部 HUD 计数器动画
    const gemKeys = Object.keys(targetGems || {});
    result.collectedGems.forEach((g, idx) => {
      const startX = boardRect.x + (g.c + 0.5) * cellSize;
      const startY = boardRect.y + (g.r + 0.5) * cellSize;
      const gIdx = Math.max(0, gemKeys.indexOf(g.gem));
      const spacing = 64;
      const totalW = (gemKeys.length - 1) * spacing;
      const targetX = layout.width / 2 - totalW / 2 + gIdx * spacing;
      const targetY = layout.hudCenterY;
      this.flyingGems.push({
        gem: g.gem,
        sx: startX,
        sy: startY,
        cx: (startX + targetX) / 2 + (Math.random() - 0.5) * 80,
        cy: Math.min(startY, targetY) - 40,
        tx: targetX,
        ty: targetY,
        t: -idx * 0.06,
        duration: 0.48,
      });
    });

    // 连击与夸赞飘字
    const midX = boardRect.x + boardRect.w / 2;
    const midY = boardRect.y + boardRect.h * 0.46;

    if (result.isAllClear) {
      this.spawnPraise(STRINGS.PRAISE_ALL_CLEAR, midX, midY - 26, '#FFE359', 36);
      this.spawnConfetti(midX, midY, 46);
    } else if (result.linesCleared >= 4 || combo >= 5) {
      this.spawnPraise(STRINGS.PRAISE_UNSTOPPABLE, midX, midY - 22, '#FF6B6B', 32);
    } else if (result.linesCleared >= 3 || combo >= 3) {
      this.spawnPraise(STRINGS.PRAISE_PERFECT, midX, midY - 22, '#FFB833', 30);
    } else if (result.linesCleared === 2 || combo === 2) {
      this.spawnPraise(STRINGS.PRAISE_GREAT, midX, midY - 18, '#5CEBFF', 27);
    } else {
      this.spawnPraise(STRINGS.PRAISE_NICE, midX, midY - 14, '#7CF26E', 24);
    }

    if (combo >= 2) {
      this.spawnPraise(STRINGS.comboLabel(combo), midX, midY + 18, '#FFF08A', 22);
    }
    this.spawnPraise(`+${gainedScore}`, midX, midY + 46, '#FFFFFF', 18);
  }

  spawnPraise(text, x, y, color, fontSize) {
    this.floatingTexts.push({
      text,
      x,
      y,
      vy: -42,
      color: color || '#FFE359',
      fontSize: fontSize || 26,
      life: 0,
      maxLife: 1.05,
    });
  }

  spawnMilestoneRibbon(text, layout) {
    this.ribbon = {
      text,
      x: layout.width / 2,
      y: layout.boardRect.y + 34,
      life: 0,
      maxLife: 1.9,
    };
    this.boardGoldGlow = 1.8;
  }

  spawnRescueExplosion(clearedCells, layout) {
    const { boardRect, cellSize } = layout;
    this.triggerShake(9, 0.32);
    for (const cell of clearedCells) {
      const cx = boardRect.x + (cell.c + 0.5) * cellSize;
      const cy = boardRect.y + (cell.r + 0.5) * cellSize;
      const col = (PALETTE.tiles[cell.color] || PALETTE.tiles.cyan).base;
      for (let i = 0; i < 4; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 140;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          size: 6,
          color: col,
          alpha: 1,
          life: 0,
          maxLife: 0.55,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 9,
          kind: 'cube',
        });
      }
    }
    this.spawnConfetti(boardRect.x + boardRect.w / 2, boardRect.y + boardRect.h / 2, 28);
  }

  spawnWinBurst(layout, gemTypes) {
    const cx = layout.width / 2;
    const cy = layout.height * 0.42;
    this.spawnConfetti(cx, cy, 60);
    if (gemTypes && gemTypes.length > 0) {
      for (let i = 0; i < 10; i++) {
        const g = gemTypes[i % gemTypes.length];
        const ang = (Math.PI * 2 * i) / 10;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * (110 + Math.random() * 90),
          vy: Math.sin(ang) * (110 + Math.random() * 90) - 40,
          size: 10,
          color: (PALETTE.gems[g] || PALETTE.gems.diamond).mid,
          alpha: 1,
          life: 0,
          maxLife: 0.95,
          rot: 0,
          vrot: 4,
          kind: 'spark',
        });
      }
    }
  }

  spawnConfetti(cx, cy, count) {
    const colors = ['#FFE359', '#5CEBFF', '#7CF26E', '#FF6B6B', '#C475FF', '#FFA81C'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 240;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 100,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.45,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 12,
        kind: 'confetti',
      });
    }
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakePower = 0;
    }
    if (this.boardGoldGlow > 0) {
      this.boardGoldGlow = Math.max(0, this.boardGoldGlow - dt);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) {
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 380 * dt;
      p.rot += p.vrot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= 0.94;
    }

    for (let i = this.flyingGems.length - 1; i >= 0; i--) {
      const g = this.flyingGems[i];
      g.t += dt;
      if (g.t >= g.duration) {
        // 到达计数器爆发一圈微星光
        const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI * 2 * k) / 6;
          this.particles.push({
            x: g.tx,
            y: g.ty,
            vx: Math.cos(ang) * 75,
            vy: Math.sin(ang) * 75,
            size: 5,
            color: gemPal.light,
            alpha: 1,
            life: 0,
            maxLife: 0.28,
            rot: 0,
            vrot: 0,
            kind: 'spark',
          });
        }
        this.flyingGems.splice(i, 1);
      }
    }

    if (this.ribbon) {
      this.ribbon.life += dt;
      if (this.ribbon.life >= this.ribbon.maxLife) {
        this.ribbon = null;
      }
    }
  }
}

module.exports = {
  FxSystem,
};
