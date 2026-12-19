'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');

const MAX_PARTICLES = 220;

/**
 * v2 视觉特效与微动效系统（严控 60fps 手机性能铁闸：粒子硬上限 220 粒）：
 * - 110ms 落块 Q 弹果冻回弹（Squash & Stretch）+ 斜向高光扫过
 * - 30ms 顿帧耀眼激光扫描光带 + 距离错峰（22ms/格）波浪级联爆裂残影
 * - 立体高光彩色小碎块 + 亮白四角星芒 + 宝石箱木屑/金屑碎粒
 * - 宝石破箱放大 1.5x 悬停微弹（85ms）→ 三阶贝塞尔弧线流光飞入顶部计数 → 命中瞬间星爆 + 图标 Q 弹膨胀 + 数字跳动
 * - 拾起青白方框涟漪、回弹归位弹簧曲线、底部新 3 块错峰 60ms 弹入
 * - 全清棋盘冲击波光环 + 彩带星芒喷泉 + 平滑阻尼微震屏
 */
class FxSystem {
  constructor(opts) {
    this.onGemHit = opts && typeof opts.onGemHit === 'function' ? opts.onGemHit : null;

    this.particles = [];
    this.beams = [];
    this.clearingCells = [];
    this.placedAnims = [];
    this.floatingTexts = [];
    this.flyingGems = [];
    this.gemHudImpacts = {}; // { [gemType]: { life, duration, color } }
    this.pendingGemCounts = {}; // { [gemType]: number } 飞行中尚未入账的宝石数
    this.slotRipples = [];
    this.shockwaves = [];
    this.returnAnim = null;

    // 底部新 3 块错峰 60ms 弹入状态
    this.trayEntry = [
      { delay: 0, elapsed: 1, duration: 0.26 },
      { delay: 0.06, elapsed: 1, duration: 0.26 },
      { delay: 0.12, elapsed: 1, duration: 0.26 },
    ];

    this.ribbon = null;
    this.boardGoldGlow = 0;

    // 阻尼微震屏
    this.shakeTime = 0;
    this.shakeDuration = 0.22;
    this.shakePower = 0;
    this.shakePhase = 0;

    // 通关持续彩带喷泉计时器
    this._winFountainTimer = 0;
  }

  clearTransient() {
    this.particles = [];
    this.beams = [];
    this.clearingCells = [];
    this.placedAnims = [];
    this.floatingTexts = [];
    this.flyingGems = [];
    this.gemHudImpacts = {};
    this.pendingGemCounts = {};
    this.slotRipples = [];
    this.shockwaves = [];
    this.returnAnim = null;
    this.ribbon = null;
    this.boardGoldGlow = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
    this.shakePhase = 0;
    this._winFountainTimer = 0;
  }

  /**
   * 粒子池硬上限保护（<= 220 粒），避免手机真机高连击掉帧
   */
  _pushParticle(p) {
    if (this.particles.length >= MAX_PARTICLES) {
      // 优先替换最老的普通拖尾/微粒
      this.particles.shift();
    }
    this.particles.push(p);
  }

  getPendingGemCount(gemKey) {
    return Math.max(0, this.pendingGemCounts[gemKey] || 0);
  }

  /**
   * 触发底部 3 块错峰 60ms 弹性滑入
   */
  triggerTrayDeal() {
    for (let i = 0; i < 3; i++) {
      this.trayEntry[i] = {
        delay: i * 0.06,
        elapsed: 0,
        duration: 0.26,
      };
    }
  }

  /**
   * 获取底部第 i 个托盘槽的入场动画参数 { scale, offsetY, alpha }
   */
  getTraySlotAnim(slotIndex) {
    const entry = this.trayEntry[slotIndex];
    if (!entry) return { scale: 1, offsetY: 0, alpha: 1 };
    if (entry.elapsed < entry.delay) {
      return { scale: 0.01, offsetY: 42, alpha: 0 };
    }
    const raw = (entry.elapsed - entry.delay) / entry.duration;
    if (raw >= 1) return { scale: 1, offsetY: 0, alpha: 1 };
    // 弹性过冲曲线（Overshoot Spring）
    let scale;
    if (raw < 0.65) {
      const k = raw / 0.65;
      const easeOut = 1 - Math.pow(1 - k, 3);
      scale = 0.25 + easeOut * 0.83; // -> 1.08
    } else {
      const k = (raw - 0.65) / 0.35;
      scale = 1.08 - Math.sin(k * Math.PI * 0.5) * 0.08; // -> 1.0
    }
    const easeY = 1 - Math.pow(1 - raw, 3);
    return {
      scale,
      offsetY: (1 - easeY) * 42,
      alpha: Math.min(1, raw * 3.5),
    };
  }

  /**
   * 托盘拾起瞬间青白方框涟漪（1:1 复刻原版视频手感）
   */
  spawnPickupRipple(cx, cy, colorKey) {
    const glow = (PALETTE.tiles[colorKey] && PALETTE.tiles[colorKey].glow) || '#5CEBFF';
    this.slotRipples.push({
      x: cx,
      y: cy,
      color: glow,
      life: 0,
      maxLife: 0.28,
    });
  }

  /**
   * 拖拽未落盘时平滑弹性回弹归位动画
   */
  spawnReturnAnim(piece, slotIndex, fromX, fromY, toX, toY, fromCellSize, toCellSize) {
    this.returnAnim = {
      piece,
      slotIndex,
      fromX,
      fromY,
      toX,
      toY,
      fromCellSize,
      toCellSize,
      life: 0,
      duration: 0.19,
    };
  }

  isSlotReturning(slotIndex) {
    return !!(this.returnAnim && this.returnAnim.slotIndex === slotIndex);
  }

  triggerShake(power, duration) {
    const p = power || 4.5;
    const d = duration || 0.20;
    if (p >= this.shakePower || this.shakeTime <= 0.02) {
      this.shakePower = p;
      this.shakeDuration = d;
      this.shakeTime = d;
    } else {
      this.shakeTime = Math.max(this.shakeTime, d * 0.8);
    }
  }

  /**
   * 阻尼振荡微震屏（平滑衰减，干脆有力绝不晕屏）
   */
  getShakeOffset() {
    if (this.shakeTime <= 0 || this.shakePower <= 0) return { x: 0, y: 0 };
    const ratio = Math.max(0, Math.min(1, this.shakeTime / Math.max(0.05, this.shakeDuration)));
    const decay = ratio * ratio;
    const mag = this.shakePower * decay;
    return {
      x: Math.sin(this.shakePhase * 1.0) * mag,
      y: Math.cos(this.shakePhase * 1.37) * mag * 0.82,
    };
  }

  /**
   * 查询指定格子的 110ms 落块 Q 弹果冻形变参数
   */
  getPlacedCellAnim(r, c) {
    for (let i = 0; i < this.placedAnims.length; i++) {
      const a = this.placedAnims[i];
      if (a.r === r && a.c === c) {
        const u = Math.min(1, a.life / a.duration);
        let scaleX = 1;
        let scaleY = 1;
        if (u < 0.36) {
          const k = u / 0.36;
          scaleX = 1 + 0.12 * Math.sin(k * Math.PI * 0.5);
          scaleY = 1 - 0.12 * Math.sin(k * Math.PI * 0.5);
        } else if (u < 0.72) {
          const k = (u - 0.36) / 0.36;
          scaleX = 1.12 - 0.15 * k; // -> 0.97
          scaleY = 0.88 + 0.16 * k; // -> 1.04
        } else {
          const k = (u - 0.72) / 0.28;
          scaleX = 0.97 + 0.03 * k;
          scaleY = 1.04 - 0.04 * k;
        }
        return {
          scaleX,
          scaleY,
          glossProgress: u,
          flashAlpha: u < 0.45 ? (1 - u / 0.45) * 0.45 : 0,
        };
      }
    }
    return null;
  }

  onPlacementResult(result, ctx) {
    const { layout, combo, gainedScore, pieceColor, targetGems } = ctx;
    const { boardRect, cellSize } = layout;

    // 1. 无论是否消除，所有刚落下的格子都触发 110ms 果冻回弹
    let sumR = 0;
    let sumC = 0;
    for (const cell of result.placedCells) {
      sumR += cell.r;
      sumC += cell.c;
      this.placedAnims.push({
        r: cell.r,
        c: cell.c,
        life: 0,
        duration: 0.11,
        color: pieceColor,
      });
    }
    const originR = result.placedCells.length > 0 ? sumR / result.placedCells.length : 3.5;
    const originC = result.placedCells.length > 0 ? sumC / result.placedCells.length : 3.5;

    if (result.linesCleared === 0) {
      // 柔和落子边沿尘光微粒
      for (const cell of result.placedCells) {
        const cx = boardRect.x + (cell.c + 0.5) * cellSize;
        const cy = boardRect.y + (cell.r + 0.5) * cellSize;
        for (let i = 0; i < 2; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 24 + Math.random() * 44;
          this._pushParticle({
            x: cx + (Math.random() - 0.5) * cellSize * 0.5,
            y: cy + (Math.random() - 0.5) * cellSize * 0.5,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 12,
            size: 3.2 + Math.random() * 1.8,
            color: '#FFFFFF',
            alpha: 0.55,
            life: 0,
            maxLife: 0.22,
            rot: 0,
            vrot: 0,
            gravity: 60,
            kind: 'star4',
          });
        }
      }
      return;
    }

    // 2. 阻尼微震屏（多行/高连击/全清分层递进）
    const shakePow = result.isAllClear
      ? 9.5
      : Math.min(8.0, 2.8 + result.linesCleared * 1.65 + Math.min(combo, 5) * 0.32);
    this.triggerShake(shakePow, result.isAllClear ? 0.34 : 0.21);

    const tilePal = PALETTE.tiles[pieceColor] || PALETTE.tiles.green;

    // 3. 行/列 30ms 顿帧耀眼激光扫描光带 + 能量光柱渐散
    for (const r of result.clearedRows) {
      this.beams.push({
        axis: 'row',
        x: boardRect.x,
        y: boardRect.y + r * cellSize,
        w: boardRect.w,
        h: cellSize,
        color: tilePal.glow,
        baseColor: tilePal.base,
        life: 0,
        laserDuration: 0.032,
        maxLife: 0.36,
      });
    }
    for (const c of result.clearedCols) {
      this.beams.push({
        axis: 'col',
        x: boardRect.x + c * cellSize,
        y: boardRect.y,
        w: cellSize,
        h: boardRect.h,
        color: tilePal.glow,
        baseColor: tilePal.base,
        life: 0,
        laserDuration: 0.032,
        maxLife: 0.36,
      });
    }

    // 4. 波浪级联爆裂消除（按距离落点网格距离错峰 22ms，保留膨胀→碎裂残影）
    const maxDist = Math.max(1, result.clearedCells.reduce((m, cell) => {
      const d = Math.abs(cell.r - originR) + Math.abs(cell.c - originC);
      return d > m ? d : m;
    }, 0));
    const stepDelay = maxDist > 6 ? 0.018 : 0.022;

    for (const cell of result.clearedCells) {
      const dist = Math.abs(cell.r - originR) + Math.abs(cell.c - originC);
      const delay = 0.030 + dist * stepDelay; // 30ms 顿帧后波浪级联
      this.clearingCells.push({
        r: cell.r,
        c: cell.c,
        color: cell.color || pieceColor,
        gem: cell.gem || null,
        cx: boardRect.x + (cell.c + 0.5) * cellSize,
        cy: boardRect.y + (cell.r + 0.5) * cellSize,
        cellSize,
        delay,
        elapsed: 0,
        duration: 0.16,
        burstSpawned: false,
        linesCleared: result.linesCleared,
      });
    }

    // 5. 宝石破箱弹出（1.5x 悬停微弹 85ms）→ 三阶贝塞尔弧线飞入顶部 HUD 计数器
    const gemKeys = Object.keys(targetGems || {});
    const spacing = 64;
    const totalW = Math.max(0, (gemKeys.length - 1) * spacing);
    result.collectedGems.forEach((g, idx) => {
      const startX = boardRect.x + (g.c + 0.5) * cellSize;
      const startY = boardRect.y + (g.r + 0.5) * cellSize;
      const gIdx = Math.max(0, gemKeys.indexOf(g.gem));
      const targetX = layout.width / 2 - totalW / 2 + gIdx * spacing;
      const targetY = layout.hudCenterY - 2;

      const dist = Math.abs(g.r - originR) + Math.abs(g.c - originC);
      const waveDelay = 0.030 + dist * stepDelay;

      // 弧线向外微散开再优雅收束到顶部计数图标
      const sideSign = startX < targetX ? -1 : (startX > targetX ? 1 : (idx % 2 === 0 ? -1 : 1));
      const spreadX = sideSign * (36 + (idx % 3) * 18);
      const popDx = sideSign * (10 + (idx % 2) * 8);
      const popDy = -12 - (idx % 2) * 6;

      this.pendingGemCounts[g.gem] = (this.pendingGemCounts[g.gem] || 0) + 1;

      this.flyingGems.push({
        gem: g.gem,
        orderIdx: idx,
        sx: startX,
        sy: startY,
        popX: startX + popDx,
        popY: startY + popDy,
        c1x: startX + spreadX * 1.25,
        c1y: startY + 24,
        c2x: targetX + spreadX * 0.45,
        c2y: (startY + targetY) * 0.42,
        tx: targetX,
        ty: targetY,
        delay: waveDelay + idx * 0.022,
        elapsed: 0,
        popDuration: 0.085,
        flightDuration: 0.44,
        trailTimer: 0,
      });
    });

    // 6. 全清棋盘（All Clear）大特效：冲击波光环 + 彩带 + 星芒喷泉
    const midX = boardRect.x + boardRect.w / 2;
    const midY = boardRect.y + boardRect.h * 0.46;

    if (result.isAllClear) {
      this.shockwaves.push({
        x: midX,
        y: midY,
        maxRadius: Math.max(boardRect.w, boardRect.h) * 0.92,
        color: '#FFE359',
        life: 0,
        maxLife: 0.56,
      });
      this.shockwaves.push({
        x: midX,
        y: midY,
        maxRadius: Math.max(boardRect.w, boardRect.h) * 0.72,
        color: '#5CEBFF',
        life: -0.06,
        maxLife: 0.50,
      });
      this.spawnPraise(STRINGS.PRAISE_ALL_CLEAR, midX, midY - 28, '#FFE359', 38);
      this.spawnConfetti(midX, midY, 44);
      this._spawnStarFountain(midX, midY, 16);
    } else if (result.linesCleared >= 4 || combo >= 5) {
      this.spawnPraise(STRINGS.PRAISE_UNSTOPPABLE, midX, midY - 24, '#FF6B6B', 34);
    } else if (result.linesCleared >= 3 || combo >= 4) {
      this.spawnPraise(STRINGS.PRAISE_AMAZING || STRINGS.PRAISE_PERFECT, midX, midY - 22, '#C475FF', 32);
    } else if (result.linesCleared >= 3 || combo >= 3) {
      this.spawnPraise(STRINGS.PRAISE_PERFECT, midX, midY - 22, '#FFB833', 31);
    } else if (result.linesCleared === 2 || combo === 2) {
      this.spawnPraise(STRINGS.PRAISE_GREAT, midX, midY - 18, '#5CEBFF', 28);
    } else {
      this.spawnPraise(STRINGS.PRAISE_NICE, midX, midY - 14, '#7CF26E', 25);
    }

    if (combo >= 2) {
      this.spawnPraise(STRINGS.comboLabel(combo), midX, midY + 18, '#FFF08A', 22);
    }
    this.spawnPraise(`+${gainedScore}`, midX, midY + 46, '#FFFFFF', 18);
  }

  _spawnCellBurst(cc) {
    const pal = PALETTE.tiles[cc.color] || PALETTE.tiles.yellow;
    const shardCount = cc.linesCleared >= 2 ? 4 : 3;

    // 立体高光彩色小碎块
    for (let i = 0; i < shardCount; i++) {
      const ang = (Math.PI * 2 * i) / shardCount + (Math.random() - 0.5) * 0.75;
      const spd = 75 + Math.random() * 165;
      this._pushParticle({
        x: cc.cx + (Math.random() - 0.5) * cc.cellSize * 0.35,
        y: cc.cy + (Math.random() - 0.5) * cc.cellSize * 0.35,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        size: 5.5 + Math.random() * 5.5,
        color: pal.base,
        topColor: pal.top,
        alpha: 1,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.24,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 11,
        gravity: 440,
        kind: 'cube',
      });
    }

    // 亮白四角星芒粒子
    const starAng = Math.random() * Math.PI * 2;
    const starSpd = 55 + Math.random() * 95;
    this._pushParticle({
      x: cc.cx,
      y: cc.cy,
      vx: Math.cos(starAng) * starSpd,
      vy: Math.sin(starAng) * starSpd - 42,
      size: 6 + Math.random() * 4,
      color: '#FFFFFF',
      alpha: 1,
      life: 0,
      maxLife: 0.34 + Math.random() * 0.14,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 6,
      gravity: 120,
      kind: 'star4',
    });

    // 若为宝石箱格子，额外爆出古铜金/木纹碎屑
    if (cc.gem) {
      const crateColors = ['#F5D687', '#CFA049', '#805717'];
      for (let k = 0; k < 4; k++) {
        const ang = (Math.PI * 2 * k) / 4 + Math.random() * 0.5;
        const spd = 90 + Math.random() * 120;
        this._pushParticle({
          x: cc.cx,
          y: cc.cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 70,
          size: 5 + Math.random() * 4,
          color: crateColors[k % crateColors.length],
          alpha: 1,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.18,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 14,
          gravity: 460,
          kind: 'splinter',
        });
      }
    }
  }

  _spawnStarFountain(cx, cy, count) {
    const colors = ['#FFFFFF', '#FFE359', '#5CEBFF'];
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 140 + Math.random() * 190;
      this._pushParticle({
        x: cx + (Math.random() - 0.5) * 30,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 6 + Math.random() * 5,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 8,
        gravity: 260,
        kind: 'star4',
      });
    }
  }

  spawnPraise(text, x, y, color, fontSize) {
    this.floatingTexts.push({
      text,
      x,
      y,
      vy: -44,
      color: color || '#FFE359',
      fontSize: fontSize || 26,
      life: 0,
      maxLife: 1.08,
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
    this.boardGoldGlow = 1.9;
  }

  spawnRescueExplosion(clearedCells, layout) {
    const { boardRect, cellSize } = layout;
    this.triggerShake(8.5, 0.32);
    const midX = boardRect.x + boardRect.w / 2;
    const midY = boardRect.y + boardRect.h / 2;
    this.shockwaves.push({
      x: midX,
      y: midY,
      maxRadius: boardRect.w * 0.68,
      color: '#5CEBFF',
      life: 0,
      maxLife: 0.45,
    });
    for (const cell of clearedCells) {
      const cx = boardRect.x + (cell.c + 0.5) * cellSize;
      const cy = boardRect.y + (cell.r + 0.5) * cellSize;
      const pal = PALETTE.tiles[cell.color] || PALETTE.tiles.cyan;
      for (let i = 0; i < 3; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 140;
        this._pushParticle({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 45,
          size: 6,
          color: pal.base,
          topColor: pal.top,
          alpha: 1,
          life: 0,
          maxLife: 0.52,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 9,
          gravity: 400,
          kind: 'cube',
        });
      }
    }
    this.spawnConfetti(midX, midY, 26);
  }

  spawnWinBurst(layout, gemTypes) {
    const cx = layout.width / 2;
    const cy = layout.height * 0.40;
    this.shockwaves.push({
      x: cx,
      y: cy,
      maxRadius: layout.width * 0.72,
      color: '#FFE359',
      life: 0,
      maxLife: 0.62,
    });
    this.spawnConfetti(cx, cy, 52);
    this._spawnStarFountain(cx, cy, 14);
    if (gemTypes && gemTypes.length > 0) {
      for (let i = 0; i < 10; i++) {
        const g = gemTypes[i % gemTypes.length];
        const ang = (Math.PI * 2 * i) / 10;
        this._pushParticle({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * (110 + Math.random() * 90),
          vy: Math.sin(ang) * (110 + Math.random() * 90) - 40,
          size: 9,
          color: (PALETTE.gems[g] || PALETTE.gems.diamond).light,
          alpha: 1,
          life: 0,
          maxLife: 0.95,
          rot: 0,
          vrot: 4,
          gravity: 160,
          kind: 'star4',
        });
      }
    }
  }

  /**
   * 过关结算界面的持续轻盈彩带喷泉
   */
  updateWinConfetti(dt, layout) {
    if (!layout) return;
    this._winFountainTimer += dt;
    if (this._winFountainTimer >= 0.42) {
      this._winFountainTimer = 0;
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? layout.width * 0.16 : layout.width * 0.84;
      const sy = layout.height * 0.28;
      this.spawnConfetti(sx, sy, 8);
    }
  }

  spawnConfetti(cx, cy, count) {
    const colors = ['#FFE359', '#5CEBFF', '#7CF26E', '#FF6B6B', '#C475FF', '#FFA81C'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 230;
      this._pushParticle({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 105,
        size: 5 + Math.random() * 5.5,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.48,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 12,
        gravity: 340,
        kind: 'confetti',
      });
    }
  }

  update(dt) {
    // 阻尼震屏推进
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.shakePhase += dt * 46;
      if (this.shakeTime === 0) this.shakePower = 0;
    }

    if (this.boardGoldGlow > 0) {
      this.boardGoldGlow = Math.max(0, this.boardGoldGlow - dt);
    }

    // 底部 3 块错峰入场推进
    for (let i = 0; i < 3; i++) {
      if (this.trayEntry[i].elapsed < this.trayEntry[i].delay + this.trayEntry[i].duration + 0.05) {
        this.trayEntry[i].elapsed += dt;
      }
    }

    // 落块果冻动画推进
    for (let i = this.placedAnims.length - 1; i >= 0; i--) {
      this.placedAnims[i].life += dt;
      if (this.placedAnims[i].life >= this.placedAnims[i].duration) {
        this.placedAnims.splice(i, 1);
      }
    }

    // 拾起青白方框涟漪推进
    for (let i = this.slotRipples.length - 1; i >= 0; i--) {
      this.slotRipples[i].life += dt;
      if (this.slotRipples[i].life >= this.slotRipples[i].maxLife) {
        this.slotRipples.splice(i, 1);
      }
    }

    // 回弹归位动画推进
    if (this.returnAnim) {
      this.returnAnim.life += dt;
      if (this.returnAnim.life >= this.returnAnim.duration) {
        this.returnAnim = null;
      }
    }

    // 全清冲击波推进
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life += dt;
      if (this.shockwaves[i].life >= this.shockwaves[i].maxLife) {
        this.shockwaves.splice(i, 1);
      }
    }

    // 行/列激光与能量光束推进
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) {
        this.beams.splice(i, 1);
      }
    }

    // 波浪级联消除残影推进
    for (let i = this.clearingCells.length - 1; i >= 0; i--) {
      const cc = this.clearingCells[i];
      cc.elapsed += dt;
      if (!cc.burstSpawned && cc.elapsed >= cc.delay) {
        cc.burstSpawned = true;
        this._spawnCellBurst(cc);
      }
      if (cc.elapsed >= cc.delay + cc.duration) {
        this.clearingCells.splice(i, 1);
      }
    }

    // 粒子物理更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity !== undefined ? p.gravity : 380) * dt;
      p.rot += p.vrot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    // 夸赞飘字推进
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= 0.935;
    }

    // 顶部宝石计数器星爆与 Q 弹膨胀推进
    for (const k of Object.keys(this.gemHudImpacts)) {
      const imp = this.gemHudImpacts[k];
      imp.life += dt;
      if (imp.life >= imp.duration) {
        delete this.gemHudImpacts[k];
      }
    }

    // 宝石弧线飞行推进（悬停放大 -> 三阶贝塞尔流光飞行 -> 命中星爆）
    for (let i = this.flyingGems.length - 1; i >= 0; i--) {
      const g = this.flyingGems[i];
      g.elapsed += dt;
      const tFlight = g.elapsed - g.delay - g.popDuration;
      if (tFlight > 0 && tFlight < g.flightDuration) {
        g.trailTimer += dt;
        if (g.trailTimer >= 0.032) {
          g.trailTimer = 0;
          const pos = this._evalGemPosition(g);
          const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
          this._pushParticle({
            x: pos.x + (Math.random() - 0.5) * 6,
            y: pos.y + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 18,
            vy: (Math.random() - 0.5) * 18,
            size: 3.5 + Math.random() * 2.5,
            color: gemPal.light,
            alpha: 0.85,
            life: 0,
            maxLife: 0.22,
            rot: Math.random() * Math.PI,
            vrot: 4,
            gravity: 10,
            kind: 'star4',
          });
        }
      }

      if (tFlight >= g.flightDuration) {
        // 命中顶部宝石计数器！
        if (this.pendingGemCounts[g.gem] > 0) {
          this.pendingGemCounts[g.gem]--;
        }
        const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
        this.gemHudImpacts[g.gem] = {
          life: 0,
          duration: 0.30,
          color: gemPal.light,
        };
        for (let k = 0; k < 7; k++) {
          const ang = (Math.PI * 2 * k) / 7;
          const spd = 65 + Math.random() * 45;
          this._pushParticle({
            x: g.tx,
            y: g.ty,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 4.5 + Math.random() * 2.5,
            color: k % 2 === 0 ? '#FFFFFF' : '#FFE88A',
            alpha: 1,
            life: 0,
            maxLife: 0.28,
            rot: ang,
            vrot: 5,
            gravity: 25,
            kind: 'star4',
          });
        }
        if (this.onGemHit) {
          this.onGemHit(g.gem, g.orderIdx);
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

  /**
   * 计算飞行中宝石在当前时刻的位置与缩放（供渲染器与单元测试调用）
   */
  _evalGemPosition(g) {
    const localT = g.elapsed - g.delay;
    if (localT < 0) {
      return { visible: false, x: g.sx, y: g.sy, scale: 1 };
    }
    if (localT < g.popDuration) {
      // 阶段 1：弹出并放大至 ~1.52x 微停顿弹跳
      const p = localT / g.popDuration;
      const easeOut = 1 - Math.pow(1 - p, 2);
      return {
        visible: true,
        x: g.sx + (g.popX - g.sx) * easeOut,
        y: g.sy + (g.popY - g.sy) * easeOut,
        scale: 0.8 + easeOut * 0.72, // -> 1.52
      };
    }
    // 阶段 2：三阶贝塞尔弧线高速飞向顶部计数器
    const rawU = Math.min(1, (localT - g.popDuration) / g.flightDuration);
    // 缓入加速飞抵目标（Cubic ease-in-out）
    const u = rawU < 0.5
      ? 2 * rawU * rawU
      : 1 - Math.pow(-2 * rawU + 2, 2) / 2;
    const inv = 1 - u;
    const x = inv * inv * inv * g.popX
      + 3 * inv * inv * u * g.c1x
      + 3 * inv * u * u * g.c2x
      + u * u * u * g.tx;
    const y = inv * inv * inv * g.popY
      + 3 * inv * inv * u * g.c1y
      + 3 * inv * u * u * g.c2y
      + u * u * u * g.ty;
    const scale = 1.52 - u * 0.56; // 1.52 -> 0.96
    return { visible: true, x, y, scale };
  }
}

FxSystem.MAX_PARTICLES = MAX_PARTICLES;

module.exports = {
  FxSystem,
  MAX_PARTICLES,
};
