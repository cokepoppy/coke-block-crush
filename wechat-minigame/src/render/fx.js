'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');

// 60fps 手机性能铁闸：硬上限 260 粒，零 shadowBlur
const MAX_PARTICLES = 260;

/**
 * v3 爆裂爽感视觉特效引擎（对照 docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md A01–A14）：
 * - A06: 110ms 落块 Q 弹果冻挤压回弹 + 贴合高光白闪 + 斜向高光扫过
 * - A07: 38–42ms 干脆顿帧闪白 → 耀眼白芯+炫彩能量光柱 → 每格炸裂 4~6 块带体积感斜切高光立体碎块
 *        （高初速 180–420 px/s 向外炸飞 + 强重力抛物线 + 高速自旋渐隐）+ 强四角星芒火花 + 彩雾微光
 * - A08: 多行/十字同消超级爆发：横竖交叉冲击波 + 交叉白金爆闪 + 6 级巨型立体过冲弹跳中文大赞美词 + 阻尼震屏
 * - A09: 破箱木屑/古铜金屑爆散 → 1.85× 超大晶莹多面体立体宝石微停顿闪光微旋（95ms）→ 三阶贝塞尔流光飞入
 *        → 命中顶部剧烈 Q 弹（1.0->1.45->1.0）+ 10 射线金白星芒炸开
 * - A10: 纯中文「进度 80%！」冲刺红金飘带 + 棋盘金光脉冲
 * - A12–A14: 全清双层冲击波+礼花喷泉、通关持续彩带雨、复活清中央 4×4 震撼爆破
 */
class FxSystem {
  constructor(opts) {
    this.onGemHit = opts && typeof opts.onGemHit === 'function' ? opts.onGemHit : null;

    this.particles = [];
    this.beams = [];
    this.crossFlares = []; // 横竖交叉点瞬间爆裂星芒
    this.clearingCells = [];
    this.placedAnims = [];
    this.floatingTexts = [];
    this.flyingGems = [];
    this.gemHudImpacts = {}; // { [gemType]: { life, duration, color } }
    this.pendingGemCounts = {}; // { [gemType]: number }
    this.slotRipples = [];
    this.shockwaves = [];
    this.returnAnim = null;

    // 底部新 3 块错峰 55ms 弹性过冲弹入
    this.trayEntry = [
      { delay: 0, elapsed: 1, duration: 0.24 },
      { delay: 0.055, elapsed: 1, duration: 0.24 },
      { delay: 0.11, elapsed: 1, duration: 0.24 },
    ];

    this.ribbon = null;
    this.entryBanner = null;
    this.boardGoldGlow = 0;
    this.boardAllClearFlash = 0;
    this._feverSparkTimer = 0;

    // 阻尼微震屏
    this.shakeTime = 0;
    this.shakeDuration = 0.22;
    this.shakePower = 0;
    this.shakePhase = 0;

    this._winFountainTimer = 0;
  }

  clearTransient() {
    this.particles = [];
    this.beams = [];
    this.crossFlares = [];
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
    this.entryBanner = null;
    this.boardGoldGlow = 0;
    this.boardAllClearFlash = 0;
    this._feverSparkTimer = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
    this.shakePhase = 0;
    this._winFountainTimer = 0;
  }

  /**
   * 粒子池硬上限保护（<= 260 粒），优先淘汰最老的微雾/拖尾以保主角 3D 碎块
   */
  _pushParticle(p) {
    if (this.particles.length >= MAX_PARTICLES) {
      let evictIdx = -1;
      for (let i = 0; i < this.particles.length; i++) {
        if (this.particles[i].kind === 'mist' || this.particles[i].kind === 'spark') {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx >= 0) this.particles.splice(evictIdx, 1);
      else this.particles.shift();
    }
    this.particles.push(p);
  }

  getPendingGemCount(gemKey) {
    return Math.max(0, this.pendingGemCounts[gemKey] || 0);
  }

  /**
   * A03 触发底部 3 块错峰 55ms 利落弹性滑入
   */
  triggerTrayDeal() {
    for (let i = 0; i < 3; i++) {
      this.trayEntry[i] = {
        delay: i * 0.055,
        elapsed: 0,
        duration: 0.24,
      };
    }
  }

  getTraySlotAnim(slotIndex) {
    const entry = this.trayEntry[slotIndex];
    if (!entry) return { scale: 1, offsetY: 0, alpha: 1 };
    if (entry.elapsed < entry.delay) {
      return { scale: 0.01, offsetY: 44, alpha: 0 };
    }
    const raw = (entry.elapsed - entry.delay) / entry.duration;
    if (raw >= 1) return { scale: 1, offsetY: 0, alpha: 1 };
    let scale;
    if (raw < 0.62) {
      const k = raw / 0.62;
      const easeOut = 1 - Math.pow(1 - k, 3);
      scale = 0.24 + easeOut * 0.87; // -> 1.11
    } else {
      const k = (raw - 0.62) / 0.38;
      scale = 1.11 - Math.sin(k * Math.PI * 0.5) * 0.11; // -> 1.0
    }
    const easeY = 1 - Math.pow(1 - raw, 3);
    return {
      scale,
      offsetY: (1 - easeY) * 44,
      alpha: Math.min(1, raw * 3.8),
    };
  }

  /**
   * A04 托盘拾起瞬间青白方框涟漪
   */
  spawnPickupRipple(cx, cy, colorKey) {
    const glow = (PALETTE.tiles[colorKey] && PALETTE.tiles[colorKey].glow) || '#5CEBFF';
    this.slotRipples.push({
      x: cx,
      y: cy,
      color: glow,
      life: 0,
      maxLife: 0.26,
    });
  }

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
      duration: 0.18,
    };
  }

  isSlotReturning(slotIndex) {
    return !!(this.returnAnim && this.returnAnim.slotIndex === slotIndex);
  }

  triggerShake(power, duration) {
    const p = power || 5.0;
    const d = duration || 0.22;
    if (p >= this.shakePower || this.shakeTime <= 0.02) {
      this.shakePower = p;
      this.shakeDuration = d;
      this.shakeTime = d;
    } else {
      this.shakeTime = Math.max(this.shakeTime, d * 0.85);
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0 || this.shakePower <= 0) return { x: 0, y: 0 };
    const ratio = Math.max(0, Math.min(1, this.shakeTime / Math.max(0.05, this.shakeDuration)));
    const decay = ratio * ratio;
    const mag = this.shakePower * decay;
    return {
      x: Math.sin(this.shakePhase * 1.0) * mag,
      y: Math.cos(this.shakePhase * 1.37) * mag * 0.84,
    };
  }

  /**
   * R6 D3 落块 35ms 微弹压回弹曲线（1.0 -> 0.90 -> 1.05 -> 1.0）
   */
  static evalPlacementSquish(elapsedSec, durationSec) {
    const dur = durationSec || 0.105;
    const u = Math.max(0, Math.min(1, elapsedSec / dur));
    let scaleX = 1;
    let scaleY = 1;
    if (u < 0.333) {
      // 0..35ms：干脆砸入微弹压 1.0 -> 0.90（横向微扩至 1.08 保持体积感）
      const k = u / 0.333;
      const s = Math.sin(k * Math.PI * 0.5);
      scaleY = 1.0 - 0.10 * s;
      scaleX = 1.0 + 0.08 * s;
    } else if (u < 0.686) {
      // 35..72ms：利落弹起过冲 0.90 -> 1.05
      const k = (u - 0.333) / 0.353;
      const ease = 1 - Math.pow(1 - k, 2);
      scaleY = 0.90 + 0.15 * ease;
      scaleX = 1.08 - 0.11 * ease; // -> 0.97
    } else {
      // 72..105ms：丝滑回稳 1.05 -> 1.00
      const k = (u - 0.686) / 0.314;
      scaleY = 1.05 - 0.05 * k;
      scaleX = 0.97 + 0.03 * k;
    }
    return {
      scaleX,
      scaleY,
      glossProgress: u,
      flashAlpha: u < 0.40 ? (1 - u / 0.40) * 0.56 : 0,
    };
  }

  /**
   * A06 / R6 落块 35ms 微弹压回弹 + 贴合高光白闪
   */
  getPlacedCellAnim(r, c) {
    for (let i = 0; i < this.placedAnims.length; i++) {
      const a = this.placedAnims[i];
      if (a.r === r && a.c === c) {
        return FxSystem.evalPlacementSquish(a.life, a.duration);
      }
    }
    return null;
  }

  onPlacementResult(result, ctx) {
    const { layout, combo, gainedScore, pieceColor, targetGems } = ctx;
    const { boardRect, cellSize } = layout;

    // 1. A06 刚落下格子触发 110ms Q 弹果冻形变与高亮扫光
    let sumR = 0;
    let sumC = 0;
    for (const cell of result.placedCells) {
      sumR += cell.r;
      sumC += cell.c;
      this.placedAnims.push({
        r: cell.r,
        c: cell.c,
        life: 0,
        duration: 0.105,
        color: pieceColor,
      });
    }
    const originR = result.placedCells.length > 0 ? sumR / result.placedCells.length : 3.5;
    const originC = result.placedCells.length > 0 ? sumC / result.placedCells.length : 3.5;

    if (result.linesCleared === 0) {
      // 落块边沿清脆闪光尘点
      for (const cell of result.placedCells) {
        const cx = boardRect.x + (cell.c + 0.5) * cellSize;
        const cy = boardRect.y + (cell.r + 0.5) * cellSize;
        for (let i = 0; i < 2; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 32 + Math.random() * 52;
          this._pushParticle({
            x: cx + (Math.random() - 0.5) * cellSize * 0.5,
            y: cy + (Math.random() - 0.5) * cellSize * 0.5,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 14,
            size: 3.4 + Math.random() * 2.0,
            color: '#FFFFFF',
            alpha: 0.65,
            life: 0,
            maxLife: 0.22,
            rot: 0,
            vrot: 0,
            gravity: 65,
            kind: 'star4',
          });
        }
      }
      return;
    }

    const isCross = result.clearedRows.length > 0 && result.clearedCols.length > 0;

    // 2. 干脆阻尼震屏（按多行/十字/高连击/全清分层加力）
    const shakePow = result.isAllClear
      ? 11.0
      : Math.min(9.5, 3.6 + result.linesCleared * 1.9 + (isCross ? 1.4 : 0) + Math.min(combo, 6) * 0.35);
    this.triggerShake(shakePow, result.isAllClear ? 0.36 : (result.linesCleared >= 2 ? 0.25 : 0.19));

    const tilePal = PALETTE.tiles[pieceColor] || PALETTE.tiles.green;

    // 3. R4 方向性波浪扫光能量束（40ms 顿帧闪白 → 沿行/列方向 12ms/格同步推进的白金流光波前！）
    const hitStopSec = 0.040;
    const waveStepSec = 0.012;
    const originX = boardRect.x + (originC + 0.5) * cellSize;
    const originY = boardRect.y + (originR + 0.5) * cellSize;
    for (const r of result.clearedRows) {
      this.beams.push({
        axis: 'row',
        x: boardRect.x,
        y: boardRect.y + r * cellSize,
        w: boardRect.w,
        h: cellSize,
        originCoord: originX,
        waveStepSec,
        color: tilePal.glow,
        baseColor: tilePal.base,
        life: 0,
        laserDuration: hitStopSec,
        maxLife: 0.38,
        intensity: Math.min(1.6, 1 + (result.linesCleared - 1) * 0.22),
      });
    }
    for (const c of result.clearedCols) {
      this.beams.push({
        axis: 'col',
        x: boardRect.x + c * cellSize,
        y: boardRect.y,
        w: cellSize,
        h: boardRect.h,
        originCoord: originY,
        waveStepSec,
        color: tilePal.glow,
        baseColor: tilePal.base,
        life: 0,
        laserDuration: hitStopSec,
        maxLife: 0.38,
        intensity: Math.min(1.6, 1 + (result.linesCleared - 1) * 0.22),
      });
    }

    // 十字交叉格耀眼白金爆闪星芒 + 局部扩散光环
    if (isCross) {
      for (const r of result.clearedRows) {
        for (const c of result.clearedCols) {
          const ix = boardRect.x + (c + 0.5) * cellSize;
          const iy = boardRect.y + (r + 0.5) * cellSize;
          this.crossFlares.push({
            x: ix,
            y: iy,
            color: tilePal.glow,
            radius: cellSize * 1.45,
            life: 0,
            maxLife: 0.36,
          });
        }
      }
    }

    // 4. R4 沿行/列方向 12ms 逐格波浪爆破（顿帧闪白后从落点向外 12ms/格逐格缩放弹爆 1.18x->0 + 3D 翻滚碎块）
    const stepDelay = waveStepSec;

    for (const cell of result.clearedCells) {
      const dist = Math.abs(cell.r - originR) + Math.abs(cell.c - originC);
      const delay = 0.036 + dist * stepDelay;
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
        duration: 0.125,
        burstSpawned: false,
        linesCleared: result.linesCleared,
        originX,
        originY,
      });
    }

    // 5. R4 宝石收集错峰三次贝塞尔S形花束弧线飞入顶栏目标槽 + 顶栏 1.38x~1.45x 弹簧跳动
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
      const waveDelay = 0.036 + dist * stepDelay;

      const altSign = idx % 2 === 0 ? -1 : 1;
      const sideSign = Math.abs(startX - targetX) > 24 ? (startX < targetX ? -1 : 1) : altSign;
      const arcFan = (46 + (idx % 3) * 24) * (idx % 3 === 2 ? -sideSign : sideSign);
      const popDx = sideSign * (12 + (idx % 2) * 8);
      const popDy = -18 - (idx % 2) * 8;

      this.pendingGemCounts[g.gem] = (this.pendingGemCounts[g.gem] || 0) + 1;

      this.flyingGems.push({
        gem: g.gem,
        orderIdx: idx,
        sx: startX,
        sy: startY,
        popX: startX + popDx,
        popY: startY + popDy,
        c1x: startX + arcFan * 1.35,
        c1y: startY + 28,
        c2x: targetX + arcFan * 0.48,
        c2y: (startY + targetY) * 0.36,
        tx: targetX,
        ty: targetY,
        delay: waveDelay + idx * 0.034,
        elapsed: 0,
        popDuration: 0.095, // 95ms 微停顿放大至 1.85× 闪光微旋
        flightDuration: 0.44,
        trailTimer: 0,
      });
    });

    // 6. A08 & A12 多行/十字同消超级爆发 + 全清终极冲击波 + 6 级巨型中文大赞美词
    const midX = boardRect.x + boardRect.w / 2;
    const midY = boardRect.y + boardRect.h * 0.46;

    if (result.linesCleared >= 2 && !result.isAllClear) {
      this.shockwaves.push({
        x: midX,
        y: midY,
        maxRadius: boardRect.w * (result.linesCleared >= 3 ? 0.44 : 0.34),
        color: tilePal.glow,
        life: 0,
        maxLife: 0.38,
        burstStyle: 'radiant',
      });
      if (result.linesCleared >= 3 || isCross) {
        this.shockwaves.push({
          x: midX,
          y: midY,
          maxRadius: boardRect.w * 0.38,
          color: '#FFE359',
          life: -0.04,
          maxLife: 0.36,
          burstStyle: 'starburst',
        });
      }
    }

    if (result.isAllClear) {
      this.boardAllClearFlash = 0.44;
      this.shockwaves.push({
        x: midX,
        y: midY,
        maxRadius: boardRect.w * 0.54,
        color: '#FFE359',
        life: 0,
        maxLife: 0.52,
        burstStyle: 'starburst',
      });
      this.shockwaves.push({
        x: midX,
        y: midY,
        maxRadius: boardRect.w * 0.42,
        color: '#5CEBFF',
        life: -0.05,
        maxLife: 0.46,
        burstStyle: 'radiant',
      });
      this.spawnPraise(STRINGS.PRAISE_ALL_CLEAR, midX, midY - 30, '#FFE359', 46, { hero: true, tilt: -0.05 });
      this.spawnConfetti(midX, midY, 54);
      this._spawnStarFountain(midX, midY, 20);
    } else if (result.linesCleared >= 5 || combo >= 7) {
      this.spawnPraise(STRINGS.PRAISE_GODLIKE || STRINGS.PRAISE_UNSTOPPABLE, midX, midY - 28, '#FFE359', 44, { hero: true, tilt: -0.06 });
    } else if (result.linesCleared >= 4 || combo >= 5) {
      this.spawnPraise(STRINGS.PRAISE_UNSTOPPABLE, midX, midY - 26, '#FF6B6B', 40, { hero: true, tilt: -0.06 });
    } else if (result.linesCleared >= 3 || combo >= 4) {
      this.spawnPraise(STRINGS.PRAISE_AMAZING, midX, midY - 24, '#C475FF', 38, { hero: true, tilt: -0.05 });
    } else if (combo === 3 || (isCross && result.linesCleared >= 2)) {
      this.spawnPraise(STRINGS.PRAISE_PERFECT, midX, midY - 22, '#FFB833', 36, { hero: true, tilt: -0.05 });
    } else if (result.linesCleared === 2 || combo === 2) {
      this.spawnPraise(STRINGS.PRAISE_GREAT, midX, midY - 20, '#5CEBFF', 33, { hero: true, tilt: -0.04 });
    } else {
      this.spawnPraise(STRINGS.PRAISE_NICE, midX, midY - 16, '#7CF26E', 29, { hero: false, tilt: -0.03 });
    }

    if (combo >= 2) {
      this.spawnPraise(STRINGS.comboLabel(combo), midX, midY + 22, '#FFF08A', 24, { hero: false, tilt: 0 });
    }
    this.spawnPraise(`+${gainedScore}`, midX, midY + 52, '#FFFFFF', result.linesCleared >= 2 ? 22 : 19, { hero: false, tilt: 0 });
  }

  /**
   * A07 核心消除爆裂粒子生成：
   * 每格炸裂 4~6 块带体积感斜切高光的 3D 立体碎块（高初速度 180–420 px/s + 抛物线重力 + 高速自旋）
   * + 强四角星芒火花 + 柔和彩雾微光 + 宝石箱木/金碎屑
   */
  _spawnCellBurst(cc) {
    const pal = PALETTE.tiles[cc.color] || PALETTE.tiles.yellow;
    // 动态控制单格碎块数：单行 5 块，多行 4~6 块（由 MAX_PARTICLES=260 兜底稳 60fps）
    const shardCount = cc.linesCleared >= 3 ? 4 : (cc.linesCleared === 2 ? 5 : 5);
    const outAng = Math.atan2(cc.cy - (cc.originY || cc.cy), cc.cx - (cc.originX || cc.cx));

    // 1. 立体带斜切高光彩色方块碎片（高初速度 180–420 px/s）
    for (let i = 0; i < shardCount; i++) {
      const baseAng = (Math.PI * 2 * i) / shardCount + (Math.random() - 0.5) * 0.65;
      // 混合径向外冲与炸散方向
      const ang = i === 0 ? outAng + (Math.random() - 0.5) * 0.5 : baseAng;
      const spd = 180 + Math.random() * 240; // 180–420 px/s 爆裂初速度！
      this._pushParticle({
        x: cc.cx + (Math.random() - 0.5) * cc.cellSize * 0.42,
        y: cc.cy + (Math.random() - 0.5) * cc.cellSize * 0.42,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (75 + Math.random() * 65),
        size: 6.5 + Math.random() * 6.0,
        color: pal.base,
        topColor: pal.top,
        darkColor: pal.bottom,
        alpha: 1,
        life: 0,
        maxLife: 0.44 + Math.random() * 0.24,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 9),
        tumble: Math.random() * Math.PI * 2,
        vtumble: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 10),
        gravity: 560,
        kind: 'cube',
      });
    }

    // 2. 强四角星芒火花（2 颗）
    for (let s = 0; s < 2; s++) {
      const starAng = Math.random() * Math.PI * 2;
      const starSpd = 110 + Math.random() * 170;
      this._pushParticle({
        x: cc.cx + (Math.random() - 0.5) * cc.cellSize * 0.3,
        y: cc.cy + (Math.random() - 0.5) * cc.cellSize * 0.3,
        vx: Math.cos(starAng) * starSpd,
        vy: Math.sin(starAng) * starSpd - 55,
        size: 7.5 + Math.random() * 5.0,
        color: s === 0 ? '#FFFFFF' : pal.glow,
        alpha: 1,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.14,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 8,
        gravity: 140,
        kind: 'star4',
      });
    }

    // 3. 轻盈彩雾微光（烘托爆裂通透体积感）
    this._pushParticle({
      x: cc.cx,
      y: cc.cy,
      vx: (Math.random() - 0.5) * 40,
      vy: -25 - Math.random() * 35,
      size: cc.cellSize * 0.55,
      color: pal.glow,
      alpha: 0.38,
      life: 0,
      maxLife: 0.28,
      rot: 0,
      vrot: 0,
      gravity: -20,
      kind: 'mist',
    });

    // 4. A09 宝石箱破箱木屑/古铜金屑爆散
    if (cc.gem) {
      const crateColors = ['#FFE299', '#CFA049', '#8B5E1A', '#F5D687'];
      for (let k = 0; k < 5; k++) {
        const ang = (Math.PI * 2 * k) / 5 + (Math.random() - 0.5) * 0.5;
        const spd = 160 + Math.random() * 190;
        this._pushParticle({
          x: cc.cx,
          y: cc.cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 95,
          size: 6.0 + Math.random() * 4.5,
          color: crateColors[k % crateColors.length],
          alpha: 1,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.20,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 16,
          gravity: 520,
          kind: 'splinter',
        });
      }
    }
  }

  _spawnStarFountain(cx, cy, count) {
    const colors = ['#FFFFFF', '#FFE359', '#5CEBFF'];
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 160 + Math.random() * 220;
      this._pushParticle({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 6.5 + Math.random() * 5.5,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.68 + Math.random() * 0.35,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 9,
        gravity: 280,
        kind: 'star4',
      });
    }
  }

  spawnPraise(text, x, y, color, fontSize, opts) {
    const o = opts || {};
    this.floatingTexts.push({
      text,
      x,
      y,
      vy: o.hero ? -52 : -44,
      color: color || '#FFE359',
      fontSize: fontSize || 28,
      hero: !!o.hero,
      tilt: o.tilt || 0,
      life: 0,
      maxLife: o.hero ? 1.18 : 1.05,
    });
  }

  /**
   * R4 紫小怪里程碑飘带（复刻原版 t=28s 紫小怪里程碑丝带：纯中文 进度 25%/50%/75%！并兼容 80% 冲刺态）
   */
  spawnMilestoneRibbon(text, layout, pct) {
    const resolvedPct = pct !== undefined
      ? pct
      : (String(text).indexOf('80') !== -1 ? 80 : (String(text).indexOf('75') !== -1 ? 75 : (String(text).indexOf('50') !== -1 ? 50 : 25)));
    const is80 = resolvedPct >= 75;
    this.ribbon = {
      text,
      pct: resolvedPct,
      is80,
      x: layout.width / 2,
      y: layout.boardRect.y + 34,
      life: 0,
      maxLife: is80 ? 2.4 : 2.0,
    };
    this.boardGoldGlow = is80 ? 2.8 : 1.9;
  }

  /**
   * R4 D5 关卡进场仪式横幅（非阻塞，进关自动滑入展示关名/难度徽章/目标分数或宝石）
   */
  spawnLevelEntryBanner(levelConfig, layout) {
    if (!levelConfig || !layout) return;
    this.entryBanner = {
      levelId: levelConfig.id || 1,
      name: levelConfig.name || '',
      tierLabel: STRINGS.difficultyTierLabel(levelConfig.assistLevel),
      mode: levelConfig.mode || 'score',
      targetScore: levelConfig.targetScore || 0,
      gems: Object.assign({}, levelConfig.gems || {}),
      x: layout.width / 2,
      y: layout.boardRect.y + layout.boardRect.h * 0.44,
      life: 0,
      maxLife: 1.55,
    };
  }

  /**
   * R4 Fever 连击狂热边缘火星颗粒（严守 MAX_PARTICLES=260 与零 shadowBlur）
   */
  updateFeverEmbers(dt, layout, feverBlend) {
    if (!layout || !layout.boardRect || feverBlend <= 0.15) return;
    this._feverSparkTimer += dt;
    const interval = feverBlend > 0.7 ? 0.085 : 0.14;
    if (this._feverSparkTimer < interval) return;
    this._feverSparkTimer = 0;
    if (this.particles.length >= MAX_PARTICLES - 28) return;

    const br = layout.boardRect;
    const onLeft = Math.random() < 0.5;
    const sx = onLeft ? br.x - 4 + Math.random() * 6 : br.x + br.w - 2 + Math.random() * 6;
    const sy = br.y + br.h * (0.28 + Math.random() * 0.70);
    this._pushParticle({
      x: sx,
      y: sy,
      vx: (onLeft ? -1 : 1) * (10 + Math.random() * 18) + (Math.random() - 0.5) * 14,
      vy: -(52 + Math.random() * 64),
      size: 2.6 + Math.random() * 2.4,
      color: Math.random() < 0.55 ? '#FFE270' : '#FF7244',
      alpha: 0.92 * feverBlend,
      life: 0,
      maxLife: 0.52 + Math.random() * 0.30,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 6,
      gravity: -35,
      kind: 'spark',
    });
  }

  /**
   * A14 激励复活清理中央 4×4 震撼爆破特效
   */
  spawnRescueExplosion(clearedCells, layout) {
    const { boardRect, cellSize } = layout;
    this.triggerShake(10.5, 0.36);
    const midX = boardRect.x + boardRect.w / 2;
    const midY = boardRect.y + boardRect.h / 2;
    this.boardAllClearFlash = 0.30;
    this.shockwaves.push({
      x: midX,
      y: midY,
      maxRadius: boardRect.w * 0.50,
      color: '#5CEBFF',
      life: 0,
      maxLife: 0.44,
      burstStyle: 'starburst',
    });
    this.shockwaves.push({
      x: midX,
      y: midY,
      maxRadius: boardRect.w * 0.38,
      color: '#FFE359',
      life: -0.04,
      maxLife: 0.38,
      burstStyle: 'radiant',
    });
    for (const cell of clearedCells) {
      const cx = boardRect.x + (cell.c + 0.5) * cellSize;
      const cy = boardRect.y + (cell.r + 0.5) * cellSize;
      const pal = PALETTE.tiles[cell.color] || PALETTE.tiles.cyan;
      const outAng = Math.atan2(cy - midY, cx - midX);
      for (let i = 0; i < 4; i++) {
        const ang = outAng + (Math.random() - 0.5) * 1.1;
        const spd = 190 + Math.random() * 220;
        this._pushParticle({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 70,
          size: 7 + Math.random() * 4.5,
          color: pal.base,
          topColor: pal.top,
          darkColor: pal.bottom,
          alpha: 1,
          life: 0,
          maxLife: 0.52 + Math.random() * 0.2,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 14,
          gravity: 520,
          kind: 'cube',
        });
      }
    }
    this.spawnConfetti(midX, midY, 30);
    this._spawnStarFountain(midX, midY, 12);
  }

  spawnWinBurst(layout, gemTypes) {
    const cx = layout.width / 2;
    const cy = layout.height * 0.40;
    this.shockwaves.push({
      x: cx,
      y: cy,
      maxRadius: layout.width * 0.75,
      color: '#FFE359',
      life: 0,
      maxLife: 0.62,
    });
    this.spawnConfetti(cx, cy, 56);
    this._spawnStarFountain(cx, cy, 16);
    if (gemTypes && gemTypes.length > 0) {
      for (let i = 0; i < 10; i++) {
        const g = gemTypes[i % gemTypes.length];
        const ang = (Math.PI * 2 * i) / 10;
        this._pushParticle({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * (120 + Math.random() * 95),
          vy: Math.sin(ang) * (120 + Math.random() * 95) - 45,
          size: 9.5,
          color: (PALETTE.gems[g] || PALETTE.gems.diamond).light,
          alpha: 1,
          life: 0,
          maxLife: 0.95,
          rot: 0,
          vrot: 4.5,
          gravity: 160,
          kind: 'star4',
        });
      }
    }
  }

  updateWinConfetti(dt, layout) {
    if (!layout) return;
    this._winFountainTimer += dt;
    if (this._winFountainTimer >= 0.38) {
      this._winFountainTimer = 0;
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? layout.width * 0.16 : layout.width * 0.84;
      const sy = layout.height * 0.28;
      this.spawnConfetti(sx, sy, 9);
    }
  }

  spawnConfetti(cx, cy, count) {
    const colors = ['#FFE359', '#5CEBFF', '#7CF26E', '#FF6B6B', '#C475FF', '#FFA81C'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 250;
      this._pushParticle({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 115,
        size: 5.5 + Math.random() * 5.5,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.48,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 13,
        gravity: 340,
        kind: 'confetti',
      });
    }
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.shakePhase += dt * 48;
      if (this.shakeTime === 0) this.shakePower = 0;
    }

    if (this.boardGoldGlow > 0) {
      this.boardGoldGlow = Math.max(0, this.boardGoldGlow - dt);
    }
    if (this.boardAllClearFlash > 0) {
      this.boardAllClearFlash = Math.max(0, this.boardAllClearFlash - dt);
    }

    for (let i = 0; i < 3; i++) {
      if (this.trayEntry[i].elapsed < this.trayEntry[i].delay + this.trayEntry[i].duration + 0.05) {
        this.trayEntry[i].elapsed += dt;
      }
    }

    for (let i = this.placedAnims.length - 1; i >= 0; i--) {
      this.placedAnims[i].life += dt;
      if (this.placedAnims[i].life >= this.placedAnims[i].duration) {
        this.placedAnims.splice(i, 1);
      }
    }

    for (let i = this.slotRipples.length - 1; i >= 0; i--) {
      this.slotRipples[i].life += dt;
      if (this.slotRipples[i].life >= this.slotRipples[i].maxLife) {
        this.slotRipples.splice(i, 1);
      }
    }

    if (this.returnAnim) {
      this.returnAnim.life += dt;
      if (this.returnAnim.life >= this.returnAnim.duration) {
        this.returnAnim = null;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life += dt;
      if (this.shockwaves[i].life >= this.shockwaves[i].maxLife) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.crossFlares.length - 1; i >= 0; i--) {
      this.crossFlares[i].life += dt;
      if (this.crossFlares[i].life >= this.crossFlares[i].maxLife) {
        this.crossFlares.splice(i, 1);
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) {
        this.beams.splice(i, 1);
      }
    }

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

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity !== undefined ? p.gravity : 460) * dt;
      p.rot += p.vrot * dt;
      if (p.vtumble) p.tumble = (p.tumble || 0) + p.vtumble * dt;
      const ratio = p.life / p.maxLife;
      p.alpha = p.kind === 'mist' ? (1 - ratio) * 0.38 : 1 - ratio * ratio;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= 0.93;
    }

    for (const k of Object.keys(this.gemHudImpacts)) {
      const imp = this.gemHudImpacts[k];
      imp.life += dt;
      if (imp.life >= imp.duration) {
        delete this.gemHudImpacts[k];
      }
    }

    // A09 宝石弧线飞行与命中顶部 10 射线金白星爆
    for (let i = this.flyingGems.length - 1; i >= 0; i--) {
      const g = this.flyingGems[i];
      g.elapsed += dt;
      const tFlight = g.elapsed - g.delay - g.popDuration;
      if (tFlight > 0 && tFlight < g.flightDuration) {
        g.trailTimer += dt;
        if (g.trailTimer >= 0.028) {
          g.trailTimer = 0;
          const pos = this._evalGemPosition(g);
          const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
          this._pushParticle({
            x: pos.x + (Math.random() - 0.5) * 8,
            y: pos.y + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 22,
            vy: (Math.random() - 0.5) * 22,
            size: 4.2 + Math.random() * 2.8,
            color: gemPal.light,
            alpha: 0.9,
            life: 0,
            maxLife: 0.24,
            rot: Math.random() * Math.PI,
            vrot: 5,
            gravity: 10,
            kind: 'star4',
          });
        }
      }

      if (tFlight >= g.flightDuration) {
        if (this.pendingGemCounts[g.gem] > 0) {
          this.pendingGemCounts[g.gem]--;
        }
        const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
        this.gemHudImpacts[g.gem] = {
          life: 0,
          duration: 0.34,
          color: gemPal.light,
        };
        for (let k = 0; k < 10; k++) {
          const ang = (Math.PI * 2 * k) / 10;
          const spd = 75 + Math.random() * 55;
          this._pushParticle({
            x: g.tx,
            y: g.ty,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 5.0 + Math.random() * 2.8,
            color: k % 2 === 0 ? '#FFFFFF' : '#FFE88A',
            alpha: 1,
            life: 0,
            maxLife: 0.30,
            rot: ang,
            vrot: 6,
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

    if (this.entryBanner) {
      this.entryBanner.life += dt;
      if (this.entryBanner.life >= this.entryBanner.maxLife) {
        this.entryBanner = null;
      }
    }
  }

  /**
   * A09 计算飞行中宝石的位置、超大立体缩放（弹出高达 1.85×）与微旋角度
   */
  _evalGemPosition(g) {
    const localT = g.elapsed - g.delay;
    if (localT < 0) {
      return { visible: false, x: g.sx, y: g.sy, scale: 1, rot: 0 };
    }
    if (localT < g.popDuration) {
      // 阶段 1：破箱弹出放大至 1.85× 超大晶莹立体态微停顿微旋
      const p = localT / g.popDuration;
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      return {
        visible: true,
        x: g.sx + (g.popX - g.sx) * easeOut,
        y: g.sy + (g.popY - g.sy) * easeOut,
        scale: 0.85 + easeOut * 1.00, // -> 1.85×
        rot: Math.sin(p * Math.PI) * 0.24,
      };
    }
    // 阶段 2：三阶贝塞尔弧线高速飞向顶部 HUD
    const rawU = Math.min(1, (localT - g.popDuration) / g.flightDuration);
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
    const scale = 1.85 - u * 0.82; // 1.85 -> 1.03
    const rot = (1 - u) * 0.16;
    return { visible: true, x, y, scale, rot };
  }
}

FxSystem.MAX_PARTICLES = MAX_PARTICLES;

module.exports = {
  FxSystem,
  MAX_PARTICLES,
};
