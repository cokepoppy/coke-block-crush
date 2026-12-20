'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');
const { LEVELS } = require('../config/levels');
const { BOARD_SIZE } = require('../engine/board');
const { SCREENS } = require('../engine/gameState');
const { isWeChat } = require('../platform/env');
const {
  FONT_FAMILY,
  drawRoundedRect,
  drawStar4,
  drawTileCell,
  drawGemIcon,
  draw3DButton,
  drawChineseLogo,
  drawMascot,
} = require('./drawTiles');
const {
  MONET_PUZZLE_TOTAL,
  drawMonetMosaicGrid,
  drawMonetHeroStage,
  drawMonetChapterArtwork,
  drawMonetPuzzleCard,
} = require('./monetPortrait');

function lerpHex(hexA, hexB, t) {
  const clamp = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - clamp) + ((b >> 16) & 255) * clamp);
  const g = Math.round(((a >> 8) & 255) * (1 - clamp) + ((b >> 8) & 255) * clamp);
  const bl = Math.round((a & 255) * (1 - clamp) + (b & 255) * clamp);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * 弹窗/结算卡片弹性过冲展开曲线（0.82 -> 1.04 -> 1.0）
 */
function overshootScale(t) {
  const u = Math.max(0, Math.min(1, t));
  if (u >= 1) return 1;
  if (u < 0.65) {
    const k = u / 0.65;
    return 0.82 + (1 - Math.pow(1 - k, 3)) * 0.22;
  }
  const k = (u - 0.65) / 0.35;
  return 1.04 - Math.sin(k * Math.PI * 0.5) * 0.04;
}

class Renderer {
  constructor() {
    this.time = 0;
  }

  render(ctx, state, layout, dt) {
    this.time += dt || 0.016;
    const W = layout.width;
    const H = layout.height;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    switch (state.screen) {
      case SCREENS.HOME:
        this._renderHome(ctx, state, layout);
        break;
      case SCREENS.ADVENTURE_MAP:
        this._renderAdventureMap(ctx, state, layout);
        break;
      case SCREENS.TRANSITION:
        this._renderGameplay(ctx, state, layout);
        this._renderHeartTransition(ctx, state, layout);
        break;
      case SCREENS.PLAYING:
        this._renderGameplay(ctx, state, layout);
        break;
      case SCREENS.DEADLOCK_COUNTDOWN:
        this._renderGameplay(ctx, state, layout);
        this._renderDeadlockOverlay(ctx, state, layout);
        break;
      case SCREENS.FAIL:
        this._renderFailScreen(ctx, state, layout);
        break;
      case SCREENS.WIN:
        this._renderWinScreen(ctx, state, layout);
        break;
      default:
        this._renderHome(ctx, state, layout);
        break;
    }

    if (state.settingsOpen) {
      this._renderSettingsModal(ctx, state, layout);
    }

    if (state.toastTimer > 0 && state.toastText) {
      this._renderToast(ctx, state.toastText, layout);
    }

    ctx.restore();
  }

  _drawBackIcon(ctx, rect) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - 8);
    ctx.lineTo(cx - 5, cy);
    ctx.lineTo(cx + 4, cy + 8);
    ctx.stroke();
    ctx.restore();
  }

  _drawSettingsIcon(ctx, rect) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();

    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#E6F0FF';
    ctx.fillStyle = '#E6F0FF';
    const teeth = 8;
    const outerR = 11;
    const innerR = 7.5;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (Math.PI * i) / teeth;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#364A8E';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawBackgroundHearts(ctx, W, H) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    const spots = [
      [W * 0.18, H * 0.16, 26],
      [W * 0.84, H * 0.24, 34],
      [W * 0.14, H * 0.72, 22],
      [W * 0.82, H * 0.82, 30],
    ];
    for (const [hx, hy, hr] of spots) {
      const bob = Math.sin(this.time * 1.4 + hx) * 6;
      ctx.beginPath();
      ctx.arc(hx - hr * 0.36, hy + bob, hr * 0.42, 0, Math.PI * 2);
      ctx.arc(hx + hr * 0.36, hy + bob, hr * 0.42, 0, Math.PI * 2);
      ctx.moveTo(hx - hr * 0.74, hy + bob + hr * 0.14);
      ctx.lineTo(hx, hy + bob + hr * 0.92);
      ctx.lineTo(hx + hr * 0.74, hy + bob + hr * 0.14);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawGameClubPreviewIcon(ctx, rect) {
    if (!rect || isWeChat()) return;
    ctx.save();
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, rect.w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 简洁白色游戏手柄剪影图标（仅在非微信浏览器/E2E预览下展示官方游戏圈对称安全区占位）
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, cx - 9, cy - 5, 18, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#294AA8';
    ctx.fillRect(cx - 5.5, cy - 1, 4, 2);
    ctx.fillRect(cx - 4.5, cy - 2, 2, 4);
    ctx.beginPath();
    ctx.arc(cx + 3.5, cy - 1.2, 1.3, 0, Math.PI * 2);
    ctx.arc(cx + 5.8, cy + 1.2, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderHome(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.homeBgTop);
    bg.addColorStop(0.55, PALETTE.homeBgMid);
    bg.addColorStop(1, PALETTE.homeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackgroundHearts(ctx, W, H);

    // 首页左上角官方游戏圈入口（微信下由 wx.createGameClubButton 渲染；非微信下渲染对称安全区图标占位）
    if (!state.settingsOpen) {
      this._drawGameClubPreviewIcon(ctx, layout.btnGameClub);
    }

    // 顶部设置按钮（严格位于胶囊底部下方）
    this._drawSettingsIcon(ctx, layout.btnSettings);

    // 3D 中文主标题柔和呼吸悬浮
    const logoBob = Math.sin(this.time * 2.2) * 4;
    const logoBreath = 1 + Math.sin(this.time * 2.2) * 0.016;
    drawChineseLogo(ctx, W / 2, layout.homeLogoY + logoBob, (W < 370 ? 0.9 : 1.0) * logoBreath);

    // 吉祥物轻盈眨眼与微晃陪伴
    const isBlinking = (this.time % 3.6) < 0.13;
    const mascotSway = Math.sin(this.time * 2.0) * 0.045;
    drawMascot(ctx, W / 2, layout.homeLogoY + 114 + Math.sin(this.time * 2.8) * 3, 0.88, false, {
      blink: isBlinking,
      sway: mascotSway,
    });

    // 双模式大按钮（带按压下沉反馈）
    draw3DButton(ctx, layout.btnAdventure, STRINGS.BTN_ADVENTURE, {
      topColor: '#FFB32C',
      bottomColor: '#E56D0E',
      lipColor: '#9E4104',
      badge: STRINGS.EVENT_COUNTDOWN,
      fontSize: 23,
      pressed: state.pressedBtn === 'btnAdventure',
      glossTime: this.time,
      glossPhase: 0,
    });

    draw3DButton(ctx, layout.btnClassic, STRINGS.BTN_CLASSIC, {
      topColor: '#37D87B',
      bottomColor: '#199E55',
      lipColor: '#0E6B38',
      fontSize: 23,
      pressed: state.pressedBtn === 'btnClassic',
      glossTime: this.time,
      glossPhase: 0.48,
    });

    // 底部简洁记录条
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const recordText = `${STRINGS.levelLabel(state.unlockedLevel)}  ·  ${STRINGS.BEST_SCORE_LABEL} ${state.bestClassicScore}`;
    ctx.fillText(recordText, W / 2, layout.btnClassic.y + layout.btnClassic.h + 32);
  }

  _renderAdventureMap(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.gameBgTop);
    bg.addColorStop(1, PALETTE.gameBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackIcon(ctx, layout.btnBack);
    ctx.font = `900 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.ADVENTURE_TITLE, W / 2, layout.hudCenterY);

    // 右上角一键切换「查看拼图 ↔ 查看原画」胶囊（严格位于微信胶囊下方 >=10px）
    const showingPuzzle = (state.mapMorphT || 0) >= 0.5;
    if (layout.btnMapToggle) {
      const tb = layout.btnMapToggle;
      ctx.save();
      ctx.fillStyle = showingPuzzle ? 'rgba(255, 206, 86, 0.24)' : 'rgba(92, 235, 255, 0.22)';
      drawRoundedRect(ctx, tb.x, tb.y, tb.w, tb.h, tb.h / 2);
      ctx.fill();
      ctx.strokeStyle = showingPuzzle ? '#FFE07A' : '#8CF2FF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        showingPuzzle ? STRINGS.MAP_TOGGLE_TO_PORTRAIT : STRINGS.MAP_TOGGLE_TO_PUZZLE,
        tb.x + tb.w / 2,
        tb.y + tb.h / 2 + 0.5
      );
      ctx.restore();
    }

    const chapterIdx = Math.min(2, Math.floor((state.currentLevelNum - 1) / 4));
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillStyle = '#A8C5FF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.CHAPTER_NAMES[chapterIdx], W / 2, layout.hudCenterY + 24);

    // 原版级大画幅中央舞台：莫奈主角半身像 + 气泡台词 ↔ 96 块半身轮廓立体拼图流畅变形
    const selectedLevelCfg = LEVELS[(Math.max(1, state.currentLevelNum) - 1) % LEVELS.length];
    const unlockedRatio = Math.max(0, Math.min(1, (state.unlockedLevel || 1) / LEVELS.length));
    const unlockedPieces = Math.max(8, Math.round(unlockedRatio * MONET_PUZZLE_TOTAL));
    drawMonetHeroStage(ctx, layout.mapHeroStage, unlockedPieces, state.mapMorphT || 0, {
      time: this.time,
      unlockedRatio,
      levelConfig: selectedLevelCfg,
    });

    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.fillStyle = '#BFD4FF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      STRINGS.progressLabel(state.unlockedLevel, LEVELS.length),
      W / 2,
      layout.levelPills[0].y - 12
    );

    for (const pill of layout.levelPills) {
      const unlocked = pill.level <= state.unlockedLevel;
      const selected = pill.level === state.currentLevelNum;
      ctx.fillStyle = selected ? '#FFB32C' : (unlocked ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.24)');
      drawRoundedRect(ctx, pill.x, pill.y, pill.w, pill.h, 9);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.fillStyle = unlocked ? '#FFFFFF' : 'rgba(255,255,255,0.4)';
      ctx.fillText(`${pill.level}`, pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.5);
    }

    const startLabel = selectedLevelCfg && selectedLevelCfg.name
      ? STRINGS.levelTitleWithName(state.currentLevelNum, selectedLevelCfg.name)
      : STRINGS.levelLabel(state.currentLevelNum);
    draw3DButton(ctx, layout.btnStartLevel, startLabel, {
      topColor: '#56E83E',
      bottomColor: '#25B81C',
      lipColor: '#167A10',
      fontSize: 20,
      pressed: state.pressedBtn === 'btnStartLevel',
      glossTime: this.time,
      glossPhase: 0.2,
    });
  }

  _renderHeartTransition(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const progress = Math.min(1, state.transitionTimer / state.transitionDuration);
    let scale;
    if (progress < 0.45) {
      const k = progress / 0.45;
      scale = 0.35 + (1 - Math.pow(1 - k, 2)) * 1.48;
    } else {
      const k = (progress - 0.45) / 0.55;
      scale = 1.83 * Math.pow(1 - k, 1.8);
    }

    ctx.save();
    ctx.fillStyle = `rgba(20, 40, 110, ${Math.max(0, 0.85 * (1 - progress))})`;
    ctx.fillRect(0, 0, W, H);

    ctx.translate(W / 2, H / 2);
    ctx.scale(Math.max(0.01, scale), Math.max(0.01, scale));

    // 外层柔和光晕爱心
    ctx.fillStyle = 'rgba(92, 235, 255, 0.25)';
    const r = 135;
    ctx.beginPath();
    ctx.arc(-r * 0.45, -r * 0.16, r * 0.58, 0, Math.PI * 2);
    ctx.arc(r * 0.45, -r * 0.16, r * 0.58, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.94, 0);
    ctx.lineTo(0, r * 1.12);
    ctx.lineTo(r * 0.94, 0);
    ctx.fill();

    ctx.fillStyle = '#1D62E0';
    ctx.beginPath();
    ctx.arc(-r * 0.42, -r * 0.15, r * 0.52, 0, Math.PI * 2);
    ctx.arc(r * 0.42, -r * 0.15, r * 0.52, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.88, 0);
    ctx.lineTo(0, r * 1.05);
    ctx.lineTo(r * 0.88, 0);
    ctx.fill();

    drawMascot(ctx, 0, 6, 1.05, true, { sway: Math.sin(this.time * 6) * 0.06 });
    ctx.restore();
  }

  _renderGameplay(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const fb = state.feverBlend || 0;

    // 常规深靛蓝 <-> 猩红热潮平滑融合背景
    const bgTop = lerpHex(PALETTE.gameBgTop, PALETTE.feverBgTop, fb);
    const bgBottom = lerpHex(PALETTE.gameBgBottom, PALETTE.feverBgBottom, fb);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, bgTop);
    bg.addColorStop(1, bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // A11 猩红热潮红焰呼吸背景 + 底部上升热浪星尘（零 GC）
    if (fb > 0.04) {
      const pulse = 0.10 + 0.07 * Math.sin(this.time * 5.8);
      ctx.fillStyle = `rgba(255, 92, 64, ${pulse * fb})`;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      for (let e = 0; e < 10; e++) {
        const frac = (this.time * (0.28 + (e % 3) * 0.08) + e * 0.13) % 1;
        const ex = ((e + 0.5) / 10) * W + Math.sin(this.time * 2.5 + e * 1.7) * 14;
        const ey = H - frac * H * 0.42;
        ctx.globalAlpha = Math.sin(frac * Math.PI) * 0.45 * fb;
        drawStar4(ctx, ex, ey, 3.2 + (e % 3) * 1.3, e % 2 === 0 ? '#FFD479' : '#FF7B54');
      }
      ctx.restore();
    }

    // 顶部按钮（严格在微信胶囊下方）
    this._drawBackIcon(ctx, layout.btnBack);
    this._drawSettingsIcon(ctx, layout.btnSettings);

    // 顶部中央 HUD
    this._renderGameplayHud(ctx, state, layout);

    // 平滑阻尼微震屏偏移
    const shake = state.fx ? state.fx.getShakeOffset() : { x: 0, y: 0 };
    ctx.save();
    ctx.translate(shake.x, shake.y);

    // 8×8 棋盘容器 + 方块 + 预告高亮 + 级联爆裂残影
    this._renderBoard(ctx, state, layout, fb);

    // A07/A08 38–42ms 顿帧闪白光带 + 能量冲击扫光 + 十字交叉爆闪星芒
    if (state.fx && (state.fx.beams.length > 0 || (state.fx.crossFlares && state.fx.crossFlares.length > 0))) {
      this._renderBeams(ctx, state.fx.beams, state.fx.crossFlares || []);
    }

    ctx.restore();

    // 底部 3 块托盘 + 拾起青白方框涟漪
    this._renderTray(ctx, state, layout);

    // 当前拖拽抬升中的方块
    if (state.drag.active && state.drag.piece) {
      this._renderDraggedPiece(ctx, state, layout);
    }

    // 粒子、回弹归位、宝石飞行、冲击波、里程碑飘带与夸赞飘字
    if (state.fx) {
      this._renderFx(ctx, state.fx, layout);
    }
  }

  _renderGameplayHud(ctx, state, layout) {
    const W = layout.width;
    const cy = layout.hudCenterY;

    if (state.playMode === 'classic') {
      ctx.font = `700 13px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFE07A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${STRINGS.BEST_SCORE_LABEL} ${state.bestClassicScore}`, W / 2, cy - 8);

      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.displayScore !== undefined ? state.displayScore : state.score}`, W / 2, cy + 20);
      return;
    }

    if (state.levelConfig.mode === 'score') {
      const barW = Math.min(180, W - 160);
      const barH = 14;
      const barX = (W - barW) / 2;
      const barY = cy + 6;
      const ratio = state.getProgressRatio();

      ctx.font = `800 13px ${FONT_FAMILY}`;
      ctx.fillStyle = '#DCE8FF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(STRINGS.levelLabel(state.currentLevelNum), W / 2, cy - 11);

      ctx.fillStyle = 'rgba(15, 22, 52, 0.72)';
      drawRoundedRect(ctx, barX, barY, barW, barH, 7);
      ctx.fill();

      if (ratio > 0) {
        const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        grad.addColorStop(0, '#44C8FF');
        grad.addColorStop(1, '#5CF59C');
        ctx.fillStyle = grad;
        drawRoundedRect(ctx, barX, barY, Math.max(12, barW * ratio), barH, 7);
        ctx.fill();
      }

      ctx.fillStyle = '#2A9DF4';
      drawRoundedRect(ctx, barX - 24, barY - 6, 46, 26, 13);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `900 13px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.displayScore !== undefined ? state.displayScore : state.score}`, barX - 1, barY + 7);

      ctx.fillStyle = '#F28B1D';
      drawRoundedRect(ctx, barX + barW - 22, barY - 6, 48, 26, 13);
      ctx.fill();
      ctx.strokeStyle = '#FFE8A3';
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.levelConfig.targetScore}`, barX + barW + 2, barY + 7);
      return;
    }

    // L2 / L3 / L4+ 宝石收集模式（命中瞬间 Q 弹膨胀 1.0 -> 1.38 -> 1.0 + 金白星爆光环 + 数字跳动）
    const gemKeys = Object.keys(state.targetGems);
    const spacing = 64;
    const totalW = (gemKeys.length - 1) * spacing;
    const startX = W / 2 - totalW / 2;

    for (let i = 0; i < gemKeys.length; i++) {
      const gKey = gemKeys[i];
      const pending = state.fx ? state.fx.getPendingGemCount(gKey) : 0;
      const displayedRem = Math.max(0, (state.remainingGems[gKey] || 0) + pending);
      const gx = startX + i * spacing;
      const gy = cy - 2;

      const imp = state.fx && state.fx.gemHudImpacts ? state.fx.gemHudImpacts[gKey] : null;
      let iconScale = 1;
      let numScale = 1;

      if (imp) {
        const u = Math.min(1, imp.life / imp.duration);
        // A09 命中瞬间剧烈 Q 弹（1.0 -> 1.45 -> 1.0）+ 数字跃动
        iconScale = u < 0.32
          ? 1 + 0.45 * Math.sin((u / 0.32) * Math.PI * 0.5)
          : 1 + 0.45 * Math.pow(1 - (u - 0.32) / 0.68, 2);
        numScale = 1 + 0.30 * Math.sin(u * Math.PI);

        // 10 射线金白星芒炸开（零 shadowBlur）
        const haloAlpha = (1 - u) * 0.92;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.globalAlpha = haloAlpha * 0.52;
        ctx.fillStyle = '#FFF3A8';
        ctx.beginPath();
        ctx.arc(0, 0, 17 + u * 19, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = haloAlpha;
        for (let rIdx = 0; rIdx < 10; rIdx++) {
          const ang = (Math.PI * 2 * rIdx) / 10 + u * 0.42;
          const r0 = 11 + u * 7;
          const r1 = (rIdx % 2 === 0 ? 24 : 18) + u * 18;
          ctx.strokeStyle = rIdx % 2 === 0 ? '#FFFFFF' : '#FFE359';
          ctx.lineWidth = (rIdx % 2 === 0 ? 2.6 : 1.8) * (1 - u * 0.45);
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.stroke();
        }
        drawStar4(ctx, 0, 0, 22 * (1 - u * 0.25), '#FFFFFF');
        ctx.restore();
      }

      drawGemIcon(ctx, gx, gy, 15 * iconScale, gKey);

      ctx.save();
      ctx.translate(gx, cy + 22);
      ctx.scale(numScale, numScale);
      ctx.font = `900 15px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (displayedRem <= 0) {
        ctx.fillStyle = '#56F26D';
        ctx.fillText('✓', 0, 0);
      } else {
        ctx.fillStyle = imp ? '#FFF5B8' : '#FFFFFF';
        ctx.fillText(`${displayedRem}`, 0, 0);
      }
      ctx.restore();
    }
  }

  _renderBoard(ctx, state, layout, fb) {
    const { boardRect, cellSize } = layout;
    const frameColor = lerpHex(PALETTE.boardFrame, PALETTE.feverBoardFrame, fb);
    const bgColor = lerpHex(PALETTE.boardBg, PALETTE.feverBoardBg, fb);
    const cellDark = lerpHex(PALETTE.boardCellDark, PALETTE.feverBoardCellDark, fb);
    const cellLight = lerpHex(PALETTE.boardCellLight, PALETTE.feverBoardCellLight, fb);

    ctx.save();
    // 原版棋盘立体外框 + 底部微投影 + 内凹槽高光边（零 shadowBlur）
    ctx.fillStyle = 'rgba(6, 10, 26, 0.42)';
    drawRoundedRect(ctx, boardRect.x - 6, boardRect.y - 2, boardRect.w + 12, boardRect.h + 12, 13);
    ctx.fill();
    ctx.fillStyle = frameColor;
    drawRoundedRect(ctx, boardRect.x - 6, boardRect.y - 6, boardRect.w + 12, boardRect.h + 12, 13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, boardRect.x - 5.2, boardRect.y - 5.2, boardRect.w + 10.4, boardRect.h + 10.4, 12.5);
    ctx.stroke();

    // 连击 2 次起微亮流光边框预告；连击 3+ 热潮暴走升级为炽金流光脉冲边框（零 shadowBlur）
    if (fb > 0.08) {
      const fPulse = 0.45 + 0.55 * Math.sin(this.time * 7);
      ctx.strokeStyle = `rgba(255, 196, 112, ${0.46 * fb * fPulse})`;
      ctx.lineWidth = 7;
      drawRoundedRect(ctx, boardRect.x - 7, boardRect.y - 7, boardRect.w + 14, boardRect.h + 14, 14);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 244, 190, ${0.72 * fb * fPulse})`;
      ctx.lineWidth = 2.2;
      drawRoundedRect(ctx, boardRect.x - 6, boardRect.y - 6, boardRect.w + 12, boardRect.h + 12, 13);
      ctx.stroke();
    } else if (state.combo >= 2) {
      const cPulse = 0.50 + 0.50 * Math.sin(this.time * 6.5);
      ctx.strokeStyle = `rgba(92, 235, 255, ${0.32 * cPulse})`;
      ctx.lineWidth = 4.5;
      drawRoundedRect(ctx, boardRect.x - 6.5, boardRect.y - 6.5, boardRect.w + 13, boardRect.h + 13, 13.5);
      ctx.stroke();
    }

    // A10 进度 80% 冲刺金色呼吸边框 + 四角流光星芒脉冲
    if (state.fx && state.fx.boardGoldGlow > 0) {
      const gAlpha = Math.min(1, state.fx.boardGoldGlow);
      const gPulse = 0.62 + 0.38 * Math.sin(this.time * 11);
      ctx.strokeStyle = `rgba(255, 214, 68, ${gAlpha * 0.42 * gPulse})`;
      ctx.lineWidth = 9;
      drawRoundedRect(ctx, boardRect.x - 7, boardRect.y - 7, boardRect.w + 14, boardRect.h + 14, 14);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 245, 168, ${gAlpha * gPulse})`;
      ctx.lineWidth = 3.2;
      drawRoundedRect(ctx, boardRect.x - 6, boardRect.y - 6, boardRect.w + 12, boardRect.h + 12, 13);
      ctx.stroke();
      const corners = [
        [boardRect.x - 4, boardRect.y - 4],
        [boardRect.x + boardRect.w + 4, boardRect.y - 4],
        [boardRect.x - 4, boardRect.y + boardRect.h + 4],
        [boardRect.x + boardRect.w + 4, boardRect.y + boardRect.h + 4],
      ];
      ctx.save();
      ctx.globalAlpha = gAlpha * gPulse;
      for (let ci = 0; ci < 4; ci++) {
        drawStar4(ctx, corners[ci][0], corners[ci][1], 7 + 3 * Math.sin(this.time * 9 + ci), '#FFF7BA');
      }
      ctx.restore();
    }

    ctx.fillStyle = bgColor;
    drawRoundedRect(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 8);
    ctx.fill();

    // 8×8 棋盘底格
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? cellDark : cellLight;
        ctx.fillRect(
          boardRect.x + c * cellSize + 1,
          boardRect.y + r * cellSize + 1,
          cellSize - 2,
          cellSize - 2
        );
      }
    }

    // 计算当前拖拽预览即将消除的行与列
    const preview = state.drag.active ? state.drag.preview : null;
    const clearRowSet = new Set(preview && preview.valid ? preview.clearRows : []);
    const clearColSet = new Set(preview && preview.valid ? preview.clearCols : []);
    const dragColor = state.drag.piece ? state.drag.piece.color : 'green';
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 11);

    // 绘制已落盘方块（支持 110ms 落块果冻形变 + 预告高亮 + 十字交叉融合高光）
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = state.board.grid[r][c];
        if (!cell) continue;
        const inRow = clearRowSet.has(r);
        const inCol = clearColSet.has(c);
        const willClear = inRow || inCol;
        const isCross = inRow && inCol;
        const drawCell = willClear ? { color: dragColor, gem: cell.gem } : cell;
        const tx = boardRect.x + c * cellSize;
        const ty = boardRect.y + r * cellSize;

        const jelly = state.fx ? state.fx.getPlacedCellAnim(r, c) : null;
        if (jelly) {
          ctx.save();
          ctx.translate(tx + cellSize / 2, ty + cellSize / 2);
          ctx.scale(jelly.scaleX, jelly.scaleY);
          drawTileCell(ctx, -cellSize / 2, -cellSize / 2, cellSize, drawCell, {
            glow: willClear,
            glowPulse: pulse,
            crossGlow: isCross,
            glossProgress: jelly.glossProgress,
            flashAlpha: jelly.flashAlpha,
          });
          ctx.restore();
        } else {
          drawTileCell(ctx, tx, ty, cellSize, drawCell, {
            glow: willClear,
            glowPulse: pulse,
            crossGlow: isCross,
          });
        }
      }
    }

    // 正在波浪级联消除中的方块残影（绝不在第 0ms 瞬间蒸发！）
    if (state.fx && state.fx.clearingCells.length > 0) {
      for (const cc of state.fx.clearingCells) {
        const x = cc.cx - cc.cellSize / 2;
        const y = cc.cy - cc.cellSize / 2;
        if (cc.elapsed < cc.delay) {
          // 顿帧/波浪等待阶段：亮白蓄力高光保留方块
          drawTileCell(ctx, x, y, cc.cellSize, { color: cc.color, gem: cc.gem }, {
            glow: true,
            flashAlpha: 0.38,
          });
        } else {
          // 膨胀 -> 碎裂消失（1.0 -> 1.18 -> 0.0）
          const u = Math.min(1, (cc.elapsed - cc.delay) / cc.duration);
          const scale = u < 0.35
            ? 1 + (u / 0.35) * 0.18
            : Math.max(0.01, 1.18 * (1 - (u - 0.35) / 0.65));
          const alpha = 1 - u * u;
          ctx.save();
          ctx.translate(cc.cx, cc.cy);
          ctx.scale(scale, scale);
          drawTileCell(ctx, -cc.cellSize / 2, -cc.cellSize / 2, cc.cellSize, { color: cc.color, gem: cc.gem }, {
            alpha,
            flashAlpha: Math.min(0.85, u * 1.4),
          });
          ctx.restore();
        }
      }
    }

    // 即将消除行/列的原作级多层柔和霓虹外光晕 + 多行棱镜虹彩预告 + 升腾星芒（零 shadowBlur）
    if (preview && preview.valid && preview.willClear) {
      const glowColor = (PALETTE.tiles[dragColor] || PALETTE.tiles.green).glow;
      const multiPreview = (preview.clearRows.length + preview.clearCols.length) >= 2;
      ctx.save();
      for (const r of preview.clearRows) {
        const ry = boardRect.y + r * cellSize;
        // 3 层柔和外扩霓虹光晕（还原原版 60fps 荧光包裹感，摒弃生硬硬框）
        ctx.strokeStyle = multiPreview ? '#FFE47A' : glowColor;
        ctx.globalAlpha = 0.14 + 0.10 * pulse;
        ctx.lineWidth = 13;
        drawRoundedRect(ctx, boardRect.x - 2, ry - 2, boardRect.w + 4, cellSize + 4, 7);
        ctx.stroke();

        ctx.strokeStyle = glowColor;
        ctx.globalAlpha = 0.30 + 0.18 * pulse;
        ctx.lineWidth = 6.5;
        drawRoundedRect(ctx, boardRect.x - 1, ry - 1, boardRect.w + 2, cellSize + 2, 6);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = 0.65 + 0.30 * pulse;
        ctx.lineWidth = 2.0;
        drawRoundedRect(ctx, boardRect.x + 0.5, ry + 0.5, boardRect.w - 1, cellSize - 1, 5);
        ctx.stroke();

        // 横向流光扫过
        const sweepFrac = (this.time * 1.35 + r * 0.17) % 1;
        const sweepX = boardRect.x + sweepFrac * boardRect.w;
        ctx.globalAlpha = Math.sin(sweepFrac * Math.PI) * 0.34;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(Math.max(boardRect.x, sweepX - 24), ry + 2, Math.min(48, boardRect.x + boardRect.w - Math.max(boardRect.x, sweepX - 24)), cellSize - 4);

        for (let s = 0; s < 5; s++) {
          const frac = ((this.time * 0.9 + s * 0.21 + r * 0.13) % 1);
          const sx = boardRect.x + ((s + 0.5) / 5) * boardRect.w + Math.sin(this.time * 4 + s) * 6;
          const sy = ry + cellSize * (1 - frac) - frac * 8;
          ctx.globalAlpha = Math.sin(frac * Math.PI) * 0.85;
          drawStar4(ctx, sx, sy, 3.4 + (s % 2), '#FFFFFF');
        }
      }
      for (const c of preview.clearCols) {
        const cx = boardRect.x + c * cellSize;
        ctx.strokeStyle = multiPreview ? '#FFE47A' : glowColor;
        ctx.globalAlpha = 0.14 + 0.10 * pulse;
        ctx.lineWidth = 13;
        drawRoundedRect(ctx, cx - 2, boardRect.y - 2, cellSize + 4, boardRect.h + 4, 7);
        ctx.stroke();

        ctx.strokeStyle = glowColor;
        ctx.globalAlpha = 0.30 + 0.18 * pulse;
        ctx.lineWidth = 6.5;
        drawRoundedRect(ctx, cx - 1, boardRect.y - 1, cellSize + 2, boardRect.h + 2, 6);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = 0.65 + 0.30 * pulse;
        ctx.lineWidth = 2.0;
        drawRoundedRect(ctx, cx + 0.5, boardRect.y + 0.5, cellSize - 1, boardRect.h - 1, 5);
        ctx.stroke();

        const sweepFrac = (this.time * 1.35 + c * 0.19) % 1;
        const sweepY = boardRect.y + sweepFrac * boardRect.h;
        ctx.globalAlpha = Math.sin(sweepFrac * Math.PI) * 0.34;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx + 2, Math.max(boardRect.y, sweepY - 24), cellSize - 4, Math.min(48, boardRect.y + boardRect.h - Math.max(boardRect.y, sweepY - 24)));

        for (let s = 0; s < 5; s++) {
          const frac = ((this.time * 0.9 + s * 0.19 + c * 0.17) % 1);
          const sx = cx + cellSize * (0.2 + 0.6 * ((s * 37) % 10) / 10);
          const sy = boardRect.y + ((s + 0.5) / 5) * boardRect.h - frac * 14;
          ctx.globalAlpha = Math.sin(frac * Math.PI) * 0.85;
          drawStar4(ctx, sx, sy, 3.4 + (s % 2), '#FFFFFF');
        }
      }
      // A05 行+列十字交叉格爆出耀眼白金十字星芒
      for (const r of preview.clearRows) {
        for (const c of preview.clearCols) {
          const ix = boardRect.x + (c + 0.5) * cellSize;
          const iy = boardRect.y + (r + 0.5) * cellSize;
          ctx.globalAlpha = 0.45 + 0.35 * pulse;
          drawStar4(ctx, ix, iy, cellSize * 0.66, '#FFE88A');
          ctx.globalAlpha = 0.82 + 0.18 * pulse;
          drawStar4(ctx, ix, iy, cellSize * 0.46, '#FFFFFF');
        }
      }
      ctx.restore();
    }

    // A12 全清/复活瞬时炫彩白金高光闪耀
    if (state.fx && state.fx.boardAllClearFlash > 0) {
      const fAlpha = Math.min(1, state.fx.boardAllClearFlash / 0.42) * 0.45;
      ctx.fillStyle = `rgba(255, 250, 210, ${fAlpha})`;
      drawRoundedRect(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 8);
      ctx.fill();
    }

    // 实时落点阴影预览（命中可消位时叠加磁吸锁定瞬态亮框，手感干脆确认！）
    if (preview && preview.valid && state.drag.piece) {
      const gemMap = state.drag.piece.cellGems || {};
      const lockPulse = state.drag.snapLockPulse || 0;
      for (let i = 0; i < preview.cells.length; i++) {
        const pos = preview.cells[i];
        const px = boardRect.x + pos.c * cellSize;
        const py = boardRect.y + pos.r * cellSize;
        drawTileCell(
          ctx,
          px,
          py,
          cellSize,
          { color: dragColor, gem: gemMap[i] || null },
          {
            alpha: preview.willClear ? (0.72 + lockPulse * 0.20) : 0.48,
            glow: preview.willClear,
            flashAlpha: preview.willClear ? lockPulse * 0.42 : 0,
          }
        );
      }
    }

    ctx.restore();
  }

  /**
   * 绘制 30ms 激光顿帧光带 + 能量光柱渐散（对标原版逐帧拼图 #06-#09）
   */
  _renderBeams(ctx, beams, crossFlares) {
    for (const beam of beams) {
      const u = Math.min(1, beam.life / beam.maxLife);
      const inten = beam.intensity || 1;
      ctx.save();

      if (beam.life < beam.laserDuration) {
        // A07 阶段 1（0–40ms 顿帧闪白）：耀眼白芯 + 炫彩外晕横贯整行/整列
        const midX = beam.x + beam.w / 2;
        const midY = beam.y + beam.h / 2;
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = beam.color;
        if (beam.axis === 'row') {
          ctx.fillRect(beam.x - 6, midY - beam.h * 0.36 * inten, beam.w + 12, beam.h * 0.72 * inten);
          ctx.globalAlpha = 0.98;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(beam.x - 4, midY - 4.5 * inten, beam.w + 8, 9 * inten);
        } else {
          ctx.fillRect(midX - beam.w * 0.36 * inten, beam.y - 6, beam.w * 0.72 * inten, beam.h + 12);
          ctx.globalAlpha = 0.98;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(midX - 4.5 * inten, beam.y - 4, 9 * inten, beam.h + 8);
        }
      } else {
        // R4 阶段 2：沿行/列方向 12ms/格同步推进的白金流光波前 + 耀眼扫光核心 + 沿途星芒
        const fade = Math.pow(1 - u, 1.22);
        const postT = Math.max(0, beam.life - beam.laserDuration);
        const cellSpan = beam.axis === 'row' ? beam.h : beam.w;
        const waveStep = beam.waveStepSec || 0.012;
        const reachPx = Math.max(cellSpan * 0.85, (postT / waveStep + 1.2) * cellSpan);

        ctx.save();
        // 裁剪至已波及的波浪扫光区间，呈现方向性白金流束逐格掠过
        if (beam.axis === 'row') {
          const orig = beam.originCoord !== undefined ? beam.originCoord : (beam.x + beam.w / 2);
          const left = Math.max(beam.x - 4, orig - reachPx);
          const right = Math.min(beam.x + beam.w + 4, orig + reachPx);
          ctx.beginPath();
          ctx.rect(left, beam.y - 6, Math.max(2, right - left), beam.h + 12);
          ctx.clip();

          ctx.globalAlpha = fade * 0.42;
          ctx.fillStyle = beam.color;
          ctx.fillRect(left, beam.y - 3, Math.max(2, right - left), beam.h + 6);

          ctx.globalAlpha = fade * 0.82;
          const coreH = beam.h * (0.28 + 0.44 * fade);
          ctx.fillStyle = '#FFFCE6';
          ctx.fillRect(left, beam.y + (beam.h - coreH) / 2, Math.max(2, right - left), coreH);

          // 波前白金耀斑（左右推进端点）
          if (postT < 0.14) {
            ctx.globalAlpha = fade * 0.96;
            if (left > beam.x) drawStar4(ctx, left + 4, beam.y + beam.h / 2, cellSpan * 0.56, '#FFFFFF');
            if (right < beam.x + beam.w) drawStar4(ctx, right - 4, beam.y + beam.h / 2, cellSpan * 0.56, '#FFFFFF');
          }
        } else {
          const orig = beam.originCoord !== undefined ? beam.originCoord : (beam.y + beam.h / 2);
          const top = Math.max(beam.y - 4, orig - reachPx);
          const bot = Math.min(beam.y + beam.h + 4, orig + reachPx);
          ctx.beginPath();
          ctx.rect(beam.x - 6, top, beam.w + 12, Math.max(2, bot - top));
          ctx.clip();

          ctx.globalAlpha = fade * 0.42;
          ctx.fillStyle = beam.color;
          ctx.fillRect(beam.x - 3, top, beam.w + 6, Math.max(2, bot - top));

          ctx.globalAlpha = fade * 0.82;
          const coreW = beam.w * (0.28 + 0.44 * fade);
          ctx.fillStyle = '#FFFCE6';
          ctx.fillRect(beam.x + (beam.w - coreW) / 2, top, coreW, Math.max(2, bot - top));

          if (postT < 0.14) {
            ctx.globalAlpha = fade * 0.96;
            if (top > beam.y) drawStar4(ctx, beam.x + beam.w / 2, top + 4, cellSpan * 0.56, '#FFFFFF');
            if (bot < beam.y + beam.h) drawStar4(ctx, beam.x + beam.w / 2, bot - 4, cellSpan * 0.56, '#FFFFFF');
          }
        }

        ctx.globalAlpha = fade * 0.9;
        for (let m = 0; m < 7; m++) {
          const frac = (m + 0.5) / 7;
          const jitter = Math.sin(m * 2.5 + u * 10) * 7;
          const sz = 4.5 + (m % 2) * 3;
          if (beam.axis === 'row') {
            drawStar4(ctx, beam.x + frac * beam.w, beam.y + beam.h / 2 + jitter, sz, m % 2 === 0 ? '#FFFFFF' : beam.color);
          } else {
            drawStar4(ctx, beam.x + beam.w / 2 + jitter, beam.y + frac * beam.h, sz, m % 2 === 0 ? '#FFFFFF' : beam.color);
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // A08 十字交叉格瞬间白金爆裂星芒
    if (crossFlares && crossFlares.length > 0) {
      for (const fl of crossFlares) {
        const u = Math.min(1, fl.life / fl.maxLife);
        const fade = Math.pow(1 - u, 1.3);
        const rad = fl.radius * (0.55 + u * 0.75);
        ctx.save();
        ctx.translate(fl.x, fl.y);
        ctx.globalAlpha = fade * 0.55;
        ctx.fillStyle = fl.color;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = fade;
        drawStar4(ctx, 0, 0, rad, '#FFFCE0');
        ctx.rotate(Math.PI / 4);
        drawStar4(ctx, 0, 0, rad * 0.65, '#FFFFFF');
        ctx.restore();
      }
    }
  }

  _renderTray(ctx, state, layout) {
    // 拾起瞬间的青白方框涟漪
    if (state.fx && state.fx.slotRipples.length > 0) {
      for (const rip of state.fx.slotRipples) {
        const u = Math.min(1, rip.life / rip.maxLife);
        const ease = 1 - Math.pow(1 - u, 3);
        const sz = 16 + ease * 40;
        const alpha = (1 - u) * 0.92;
        ctx.save();
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = '#4AE868';
        ctx.lineWidth = 6 * (1 - u * 0.5);
        ctx.strokeRect(rip.x - sz / 2, rip.y - sz / 2, sz, sz);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#E8FCFF';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(rip.x - sz / 2, rip.y - sz / 2, sz, sz);
        ctx.restore();
      }
    }

    const miniCell = Math.max(15, Math.floor(layout.cellSize * 0.50));
    for (let i = 0; i < 3; i++) {
      const slot = layout.traySlots[i];
      const piece = state.tray[i];
      if (!piece) continue;
      if (state.drag.active && state.drag.slotIndex === i) continue;
      if (state.fx && state.fx.isSlotReturning(i)) continue;

      const anim = state.fx ? state.fx.getTraySlotAnim(i) : { scale: 1, offsetY: 0, alpha: 1 };
      if (anim.alpha <= 0.01) continue;

      const canFit = state.board.findAllPlacements(piece.shape).length > 0;
      const pw = piece.shape.cols * miniCell;
      const ph = piece.shape.rows * miniCell;
      const gemMap = piece.cellGems || {};

      ctx.save();
      ctx.translate(slot.cx, slot.cy + anim.offsetY);
      ctx.scale(anim.scale, anim.scale);
      const ox = -pw / 2;
      const oy = -ph / 2;

      for (let k = 0; k < piece.shape.cells.length; k++) {
        const [dr, dc] = piece.shape.cells[k];
        drawTileCell(
          ctx,
          ox + dc * miniCell,
          oy + dr * miniCell,
          miniCell,
          { color: piece.color, gem: gemMap[k] || null },
          { alpha: (canFit ? 1 : 0.38) * anim.alpha, pad: 0.8 }
        );
      }
      ctx.restore();
    }
  }

  _renderDraggedPiece(ctx, state, layout) {
    const piece = state.drag.piece;
    const cellSize = layout.cellSize;
    const pw = piece.shape.cols * cellSize;
    const ph = piece.shape.rows * cellSize;
    const cx = state.drag.visualX || state.drag.pointerX;
    const cy = state.drag.visualY || (state.drag.pointerY - state.drag.liftY);
    const scale = state.drag.scale || 1.0;
    const elev = state.drag.elevation !== undefined ? state.drag.elevation : 1;
    const gemMap = piece.cellGems || {};

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    const ox = -pw / 2;
    const oy = -ph / 2;

    // R6 柔和动态悬浮双层圆角投影（随抓起高度平滑舒展，一眼看清悬空高度与落点，零 shadowBlur）
    const outerDx = 7.5 * elev;
    const outerDy = 15.5 * elev;
    const innerDx = 3.8 * elev;
    const innerDy = 8.5 * elev;
    ctx.fillStyle = `rgba(6, 12, 34, ${(0.17 * elev).toFixed(3)})`;
    for (let k = 0; k < piece.shape.cells.length; k++) {
      const [dr, dc] = piece.shape.cells[k];
      drawRoundedRect(ctx, ox + dc * cellSize + outerDx, oy + dr * cellSize + outerDy, cellSize + 2, cellSize + 2, 7);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(6, 12, 34, ${(0.25 * elev).toFixed(3)})`;
    for (let k = 0; k < piece.shape.cells.length; k++) {
      const [dr, dc] = piece.shape.cells[k];
      drawRoundedRect(ctx, ox + dc * cellSize + innerDx, oy + dr * cellSize + innerDy, cellSize - 1, cellSize - 1, 6);
      ctx.fill();
    }

    for (let k = 0; k < piece.shape.cells.length; k++) {
      const [dr, dc] = piece.shape.cells[k];
      drawTileCell(
        ctx,
        ox + dc * cellSize,
        oy + dr * cellSize,
        cellSize,
        { color: piece.color, gem: gemMap[k] || null }
      );
    }
    ctx.restore();
  }

  _renderFx(ctx, fx, layout) {
    // 1. 拖拽放偏弹性回弹归位中的方块
    if (fx.returnAnim) {
      const ra = fx.returnAnim;
      const u = Math.min(1, ra.life / ra.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      const cx = ra.fromX + (ra.toX - ra.fromX) * ease;
      const cy = ra.fromY + (ra.toY - ra.fromY) * ease - Math.sin(u * Math.PI) * 16;
      const cellSz = ra.fromCellSize + (ra.toCellSize - ra.fromCellSize) * ease;
      const pw = ra.piece.shape.cols * cellSz;
      const ph = ra.piece.shape.rows * cellSz;
      const gemMap = ra.piece.cellGems || {};

      ctx.save();
      ctx.translate(cx - pw / 2, cy - ph / 2);
      for (let k = 0; k < ra.piece.shape.cells.length; k++) {
        const [dr, dc] = ra.piece.shape.cells[k];
        drawTileCell(
          ctx,
          dc * cellSz,
          dr * cellSz,
          cellSz,
          { color: ra.piece.color, gem: gemMap[k] || null },
          { pad: 0.9 }
        );
      }
      ctx.restore();
    }

    // 2. 原作级紧致能量星爆光晕（摒弃全屏细白几何大圆环，改为径向柔光+金白光芒放射！）
    for (const sw of fx.shockwaves) {
      if (sw.life < 0) continue;
      const u = Math.min(1, sw.life / sw.maxLife);
      const ease = 1 - Math.pow(1 - u, 3);
      const rad = 18 + ease * sw.maxRadius;
      const alpha = Math.pow(1 - u, 1.35);
      ctx.save();
      ctx.translate(sw.x, sw.y);

      // 柔和径向爆光核心
      const bloomGrad = ctx.createRadialGradient(0, 0, rad * 0.08, 0, 0, rad);
      bloomGrad.addColorStop(0, 'rgba(255, 250, 210, 0.55)');
      bloomGrad.addColorStop(0.45, 'rgba(255, 198, 72, 0.22)');
      bloomGrad.addColorStop(1, 'rgba(255, 198, 72, 0)');
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = bloomGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      // 紧致能量星芒射线（对标原版 Perfect! 背后金红爆炸光束）
      if (sw.burstStyle === 'starburst') {
        const rayCount = 12;
        ctx.globalAlpha = alpha * 0.78;
        for (let ri = 0; ri < rayCount; ri++) {
          const ang = (Math.PI * 2 * ri) / rayCount + u * 0.28;
          const r0 = rad * 0.24;
          const r1 = rad * (ri % 2 === 0 ? 1.05 : 0.74);
          ctx.strokeStyle = ri % 2 === 0 ? '#FFF7B8' : sw.color;
          ctx.lineWidth = (ri % 2 === 0 ? 3.2 : 2.0) * (1 - u * 0.55);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.stroke();
        }
      } else {
        // 柔和短程霓虹色光晕环（绝不横跨全屏）
        ctx.globalAlpha = alpha * 0.42;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 8 * (1 - u * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.82, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. 粒子（立体高光彩色碎块 / 亮白四角星芒 / 宝石箱木金碎屑 / 彩带）
    for (const p of fx.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'star4') {
        drawStar4(ctx, 0, 0, p.size * 0.85, p.color);
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.65, -p.size * 0.35, p.size * 1.3, p.size * 0.7);
      } else if (p.kind === 'mist') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.7 + (p.life / p.maxLife) * 0.7), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'splinter') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.75, -p.size * 0.28, p.size * 1.5, p.size * 0.56);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(-p.size * 0.75, -p.size * 0.28, p.size * 1.5, p.size * 0.18);
      } else {
        // A07 体积感 3D 翻滚斜切高光彩色方块碎块（真实透视翻转 + 亮顶面 + 主面 + 暗底边）
        if (p.tumble !== undefined) {
          const flipY = 0.42 + 0.58 * Math.abs(Math.cos(p.tumble));
          ctx.scale(1, flipY);
        }
        const hs = p.size / 2;
        ctx.fillStyle = p.color;
        ctx.fillRect(-hs, -hs, p.size, p.size);
        ctx.fillStyle = p.topColor || 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.moveTo(-hs, -hs);
        ctx.lineTo(hs, -hs);
        ctx.lineTo(hs * 0.5, -hs * 0.28);
        ctx.lineTo(-hs * 0.28, -hs * 0.28);
        ctx.lineTo(-hs * 0.28, hs * 0.5);
        ctx.lineTo(-hs, hs);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = p.darkColor || 'rgba(0,0,0,0.28)';
        ctx.fillRect(-hs, hs * 0.42, p.size, hs * 0.58);
      }
      ctx.restore();
    }

    // 4. A09 超大 1.85× 立体多面体宝石微旋 + 三阶贝塞尔流光飞行
    for (const g of fx.flyingGems) {
      const pos = fx._evalGemPosition(g);
      if (!pos.visible) continue;
      const gemPal = PALETTE.gems[g.gem] || PALETTE.gems.diamond;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = gemPal.glow;
      ctx.beginPath();
      ctx.arc(0, 0, 19 * pos.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      drawStar4(ctx, -6 * pos.scale, -7 * pos.scale, 6 * pos.scale, '#FFFFFF');
      ctx.rotate(pos.rot || 0);
      ctx.globalAlpha = 1;
      drawGemIcon(ctx, 0, 0, 14 * pos.scale, g.gem);
      ctx.restore();
    }

    // 5. R4 复刻原版 t=28s 紫小怪里程碑丝带（左置弹跳皇冠紫方块小怪徽章 + 纯中文 进度 25%/50%/75%！）
    if (fx.ribbon) {
      const r = fx.ribbon;
      const enterU = Math.min(1, r.life / 0.22);
      const exitA = r.life > r.maxLife - 0.35 ? (r.maxLife - r.life) / 0.35 : 1;
      const alpha = Math.max(0, Math.min(1, Math.min(enterU * 2.4, exitA)));
      const slideX = (1 - (1 - Math.pow(1 - enterU, 3))) * 64;
      const popScale = enterU < 1 ? (0.86 + 0.14 * Math.sin(enterU * Math.PI * 0.5)) : (r.is80 ? (1 + 0.032 * Math.sin(this.time * 11)) : 1);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(r.x + slideX, r.y);
      ctx.scale(popScale, popScale);
      const rw = r.is80 ? 242 : 224;
      const rh = r.is80 ? 44 : 40;
      const rx = -rw / 2;
      const ry = -rh / 2;

      // 燕尾丝带尾翼（25%/50% 紫蓝霓虹丝带，75%+ 猩红鎏金冲刺丝带）
      ctx.fillStyle = r.is80 ? '#B81828' : '#4E22A8';
      ctx.beginPath();
      ctx.moveTo(rx - 15, ry + 5);
      ctx.lineTo(rx + 8, ry + 5);
      ctx.lineTo(rx + 8, ry + rh - 5);
      ctx.lineTo(rx - 15, ry + rh - 5);
      ctx.lineTo(rx - 5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rx + rw + 15, ry + 5);
      ctx.lineTo(rx + rw - 8, ry + 5);
      ctx.lineTo(rx + rw - 8, ry + rh - 5);
      ctx.lineTo(rx + rw + 15, ry + rh - 5);
      ctx.lineTo(rx + rw + 5, 0);
      ctx.closePath();
      ctx.fill();

      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      if (r.is80) {
        grad.addColorStop(0, '#D92234');
        grad.addColorStop(0.5, '#FF5232');
        grad.addColorStop(1, '#C91A2E');
      } else {
        grad.addColorStop(0, '#5F2BD6');
        grad.addColorStop(0.5, '#8345F6');
        grad.addColorStop(1, '#4C25B8');
      }
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, rx, ry, rw, rh, rh / 2);
      ctx.fill();
      ctx.strokeStyle = '#FFE875';
      ctx.lineWidth = r.is80 ? 3 : 2.4;
      ctx.stroke();

      // 左侧弹跳皇冠紫方块小怪圆徽章（原版标志性表情弹入！）
      const badgeCx = rx + 22;
      const mascotBounce = enterU < 1 ? (1 - enterU) * 8 : Math.sin(this.time * 9.5) * 2.2;
      ctx.fillStyle = '#261458';
      ctx.beginPath();
      ctx.arc(badgeCx, 0, rh * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFE875';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      drawMascot(ctx, badgeCx, 2 - mascotBounce, 0.58, false, {
        sway: Math.sin(this.time * 8) * 0.12,
        blink: (this.time % 2.4) < 0.12,
      });

      drawStar4(ctx, rx + rw - 16, -9, r.is80 ? 6.8 : 5.2, '#FFF8BA');
      drawStar4(ctx, rx + rw - 28, 10, 4.4, '#FFFFFF');

      ctx.font = `900 ${r.is80 ? 19 : 18}px ${FONT_FAMILY}`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = r.is80 ? '#6E1018' : '#25105A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText(r.text, 16, 1);
      ctx.fillStyle = '#FFF7BF';
      ctx.fillText(r.text, 16, 1);
      ctx.restore();
    }

    // 5B. R4 D5 关卡进场仪式横幅（非阻塞，进关自动滑入展示关名/难度徽章/目标）
    if (fx.entryBanner) {
      const eb = fx.entryBanner;
      const inU = Math.min(1, eb.life / 0.24);
      const outU = eb.life > eb.maxLife - 0.30 ? Math.max(0, (eb.maxLife - eb.life) / 0.30) : 1;
      const alpha = Math.max(0, Math.min(1, Math.min(inU * 2.4, outU)));
      const slideY = (1 - (1 - Math.pow(1 - inU, 3))) * -22;
      const bw = Math.min(280, layout.width - 52);
      const bh = 86;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(eb.x, eb.y + slideY);

      const bGrad = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
      bGrad.addColorStop(0, 'rgba(30, 56, 134, 0.94)');
      bGrad.addColorStop(1, 'rgba(16, 30, 78, 0.94)');
      ctx.fillStyle = bGrad;
      drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 18);
      ctx.fill();
      ctx.strokeStyle = '#FFE27A';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 顶部难度胶囊标签
      const tagW = 74;
      const tagH = 20;
      ctx.fillStyle = '#FF9C24';
      drawRoundedRect(ctx, -tagW / 2, -bh / 2 - 10, tagW, tagH, 10);
      ctx.fill();
      ctx.strokeStyle = '#FFF3B8';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = `800 11px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(eb.tierLabel, 0, -bh / 2 + 0.5);

      // 关卡标题
      ctx.font = `900 19px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(STRINGS.levelTitleWithName(eb.levelId, eb.name), 0, -10);

      // 目标分数或宝石图标行
      if (eb.mode === 'score') {
        ctx.font = `800 14px ${FONT_FAMILY}`;
        ctx.fillStyle = '#FFE478';
        ctx.fillText(`${STRINGS.LEVEL_ENTRY_GOAL_SCORE}  ${eb.targetScore}`, 0, 18);
      } else {
        const gKeys = Object.keys(eb.gems || {});
        const sp = 62;
        const sx = -((gKeys.length - 1) * sp) / 2;
        for (let i = 0; i < gKeys.length; i++) {
          const gk = gKeys[i];
          const gx = sx + i * sp;
          drawGemIcon(ctx, gx - 12, 18, 9.5, gk);
          ctx.font = `900 14px ${FONT_FAMILY}`;
          ctx.fillStyle = '#FFE999';
          ctx.textAlign = 'left';
          ctx.fillText(`×${eb.gems[gk]}`, gx + 1, 18.5);
        }
        ctx.textAlign = 'center';
      }
      ctx.restore();
    }

    // 6. A08 巨型 3D 过冲弹跳中文大赞美词（双层粗描边 + 微倾斜 + 能量光晕 + 闪光星芒）
    for (const f of fx.floatingTexts) {
      const progress = f.life / f.maxLife;
      const peakScale = f.hero ? 1.34 : 1.24;
      let scale;
      if (progress < 0.14) {
        const k = progress / 0.14;
        scale = 0.34 + (1 - Math.pow(1 - k, 3)) * (peakScale - 0.34);
      } else if (progress < 0.28) {
        const k = (progress - 0.14) / 0.14;
        scale = peakScale - Math.sin(k * Math.PI * 0.5) * (peakScale - 0.98);
      } else {
        scale = 0.98 + Math.sin((progress - 0.28) * Math.PI) * 0.05;
      }
      const alpha = progress > 0.66 ? 1 - (progress - 0.66) / 0.34 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(f.x, f.y);
      if (f.tilt) ctx.rotate(f.tilt);
      ctx.scale(scale, scale);

      if (f.fontSize >= 26) {
        // 对标原版 Perfect! 背后的炽金多芒星光晕（摒弃呆板半透明椭圆）
        ctx.save();
        const haloR = f.fontSize * (f.hero ? 2.15 : 1.55);
        const hGrad = ctx.createRadialGradient(0, 0, haloR * 0.08, 0, 0, haloR);
        hGrad.addColorStop(0, f.hero ? 'rgba(255, 236, 130, 0.62)' : 'rgba(255, 255, 255, 0.34)');
        hGrad.addColorStop(0.52, f.hero ? 'rgba(255, 132, 36, 0.28)' : 'rgba(92, 235, 255, 0.14)');
        hGrad.addColorStop(1, 'rgba(255, 132, 36, 0)');
        ctx.globalAlpha = Math.max(0, alpha) * (f.hero ? 0.92 : 0.72);
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.fill();
        if (f.hero) {
          ctx.globalAlpha = Math.max(0, alpha) * 0.55;
          for (let ri = 0; ri < 10; ri++) {
            const ang = (Math.PI * 2 * ri) / 10 + progress * 0.4;
            ctx.strokeStyle = ri % 2 === 0 ? '#FFF6B0' : f.color;
            ctx.lineWidth = ri % 2 === 0 ? 2.4 : 1.5;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ang) * f.fontSize * 0.72, Math.sin(ang) * f.fontSize * 0.42);
            ctx.lineTo(Math.cos(ang) * f.fontSize * 1.95, Math.sin(ang) * f.fontSize * 1.15);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      ctx.font = `900 ${f.fontSize}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = f.hero ? 11 : 7;
      ctx.strokeStyle = '#12183E';
      ctx.strokeText(f.text, 0, 3.5);
      ctx.lineWidth = f.hero ? 7 : 5;
      ctx.strokeStyle = f.hero ? '#5A2156' : '#243A82';
      ctx.strokeText(f.text, 0, 0);

      // 英雄级中文大赞美词升级垂直流金渐变填充（质感直追原版 Perfect!/Unbelievable!）
      if (f.hero) {
        const textGrad = ctx.createLinearGradient(0, -f.fontSize * 0.55, 0, f.fontSize * 0.55);
        textGrad.addColorStop(0, '#FFFFFF');
        textGrad.addColorStop(0.35, f.color);
        textGrad.addColorStop(1, '#FF8C1A');
        ctx.fillStyle = textGrad;
      } else {
        ctx.fillStyle = f.color;
      }
      ctx.fillText(f.text, 0, 0);

      // 英雄级赞美词前期斜向高亮白闪扫过与两翼星芒
      if (f.hero && progress < 0.36) {
        const gAlpha = Math.sin((progress / 0.36) * Math.PI) * 0.52;
        ctx.globalAlpha = gAlpha;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(f.text, 0, -1);
        drawStar4(ctx, -f.fontSize * 1.45, -f.fontSize * 0.35, 8, '#FFFFFF');
        drawStar4(ctx, f.fontSize * 1.45, f.fontSize * 0.25, 7, '#FFF6A6');
      }
      ctx.restore();
    }
  }

  _renderDeadlockOverlay(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const pop = overshootScale(state.screenAnim);

    ctx.save();
    ctx.fillStyle = 'rgba(10, 15, 36, 0.78)';
    ctx.fillRect(0, 0, W, H);

    ctx.translate(W / 2, H / 2);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -H / 2);

    const cx = W / 2;
    const cy = layout.boardRect.y + layout.boardRect.h * 0.34;
    const radius = 44;
    const ratio = Math.max(0, Math.min(1, state.deadlockTimer / 5.0));

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#5CEBFF';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();

    ctx.font = `900 38px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.max(1, Math.ceil(state.deadlockTimer))}`, cx, cy + 2);

    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.fillText(STRINGS.DEADLOCK_TITLE, cx, cy - 72);

    ctx.font = `600 14px ${FONT_FAMILY}`;
    ctx.fillStyle = '#CFE0FF';
    ctx.fillText(STRINGS.DEADLOCK_HINT, cx, cy + 68);

    draw3DButton(ctx, layout.btnRevive, STRINGS.BTN_REVIVE_AD, {
      topColor: '#56E83E',
      bottomColor: '#22B51A',
      lipColor: '#13730E',
      fontSize: 20,
      pressed: state.pressedBtn === 'btnRevive',
      glossTime: this.time,
      glossPhase: 0.1,
    });

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    drawRoundedRect(ctx, layout.btnSkip.x, layout.btnSkip.y, layout.btnSkip.w, layout.btnSkip.h, 19);
    ctx.fill();
    ctx.font = `700 15px ${FONT_FAMILY}`;
    ctx.fillStyle = '#E0ECFF';
    ctx.fillText(STRINGS.BTN_SKIP, layout.btnSkip.x + layout.btnSkip.w / 2, layout.btnSkip.y + layout.btnSkip.h / 2);

    ctx.restore();
  }

  _renderFailScreen(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const pop = overshootScale(state.screenAnim);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.homeBgTop);
    bg.addColorStop(1, PALETTE.homeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackIcon(ctx, layout.btnBack);

    ctx.save();
    ctx.translate(W / 2, H * 0.45);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -H * 0.45);

    ctx.font = `900 36px ${FONT_FAMILY}`;
    ctx.fillStyle = '#6CE6FF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.FAIL_TITLE, W / 2, H * 0.30);

    if (state.playMode === 'adventure' && state.levelConfig.mode === 'gem') {
      ctx.font = `700 15px ${FONT_FAMILY}`;
      ctx.fillStyle = '#B8D4FF';
      ctx.fillText(STRINGS.COLLECTION_LABEL, W / 2, H * 0.40);

      const keys = Object.keys(state.targetGems);
      const sp = 74;
      const sx = W / 2 - ((keys.length - 1) * sp) / 2;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const rem = state.remainingGems[k] || 0;
        drawGemIcon(ctx, sx + i * sp, H * 0.46, 20, k);
        ctx.font = `900 18px ${FONT_FAMILY}`;
        ctx.fillStyle = rem <= 0 ? '#56F26D' : '#FFFFFF';
        ctx.fillText(rem <= 0 ? '✓' : `${rem}`, sx + i * sp, H * 0.46 + 34);
      }
    } else {
      ctx.font = `700 16px ${FONT_FAMILY}`;
      ctx.fillStyle = '#BFD8FF';
      ctx.fillText(STRINGS.FAIL_SCORE_LABEL, W / 2, H * 0.41);
      ctx.font = `900 44px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFE359';
      ctx.fillText(`${state.score}`, W / 2, H * 0.48);
    }

    draw3DButton(ctx, layout.btnRetry, STRINGS.BTN_RETRY, {
      topColor: '#56E83E',
      bottomColor: '#22B51A',
      lipColor: '#13730E',
      fontSize: 22,
      pressed: state.pressedBtn === 'btnRetry',
    });

    if (state.playMode === 'classic' && layout.btnClassicShare && layout.btnClassicHome) {
      draw3DButton(ctx, layout.btnClassicShare, STRINGS.BTN_SHARE_FRIEND, {
        topColor: '#2CE2D5',
        bottomColor: '#0EA5A4',
        lipColor: '#0A6A6E',
        fontSize: 16,
        radius: 14,
        pressed: state.pressedBtn === 'btnClassicShare',
      });
      draw3DButton(ctx, layout.btnClassicHome, STRINGS.BTN_HOME, {
        topColor: '#5780FC',
        bottomColor: '#2E54C8',
        lipColor: '#1B358C',
        fontSize: 16,
        radius: 14,
        pressed: state.pressedBtn === 'btnClassicHome',
      });
    } else {
      draw3DButton(ctx, layout.btnSecondary, STRINGS.BTN_HOME, {
        topColor: '#5780FC',
        bottomColor: '#2E54C8',
        lipColor: '#1B358C',
        fontSize: 16,
        radius: 14,
        pressed: state.pressedBtn === 'btnSecondary',
      });
    }

    ctx.restore();
  }

  _renderWinScreen(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const pop = overshootScale(state.screenAnim);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.homeBgTop);
    bg.addColorStop(1, PALETTE.homeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackIcon(ctx, layout.btnBack);

    ctx.save();
    ctx.translate(W / 2, H * 0.45);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -H * 0.45);

    const logoBreath = 0.86 * (1 + Math.sin(this.time * 2.4) * 0.02);
    drawChineseLogo(ctx, W / 2, H * 0.25, logoBreath);

    if (state.levelConfig.mode === 'gem') {
      ctx.font = `700 15px ${FONT_FAMILY}`;
      ctx.fillStyle = '#B8D4FF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(STRINGS.COLLECTION_LABEL, W / 2, H * 0.40);

      const keys = Object.keys(state.targetGems);
      const sp = 74;
      const sx = W / 2 - ((keys.length - 1) * sp) / 2;
      for (let i = 0; i < keys.length; i++) {
        const gBob = Math.sin(this.time * 3.2 + i) * 3;
        drawGemIcon(ctx, sx + i * sp, H * 0.47 + gBob, 22, keys[i]);
        ctx.font = `900 20px ${FONT_FAMILY}`;
        ctx.fillStyle = '#56F26D';
        ctx.fillText('✓', sx + i * sp, H * 0.47 + 34);
      }
    } else {
      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFE359';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(STRINGS.WIN_TITLE, W / 2, H * 0.42);
      ctx.font = `800 20px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${STRINGS.CURRENT_SCORE_LABEL} ${state.score}`, W / 2, H * 0.48);
    }

    // 通关莫奈 96 块光影拼图点亮徽章（位于按钮上方安全空隙，纯中文 0 重叠）
    const monetPieces = Math.min(MONET_PUZZLE_TOTAL, Math.max(8, Math.round((state.unlockedLevel / LEVELS.length) * MONET_PUZZLE_TOTAL)));
    const badgeW = Math.min(266, W - 56);
    const badgeH = 38;
    const badgeX = (W - badgeW) / 2;
    const badgeY = layout.btnRetry.y - badgeH - 14;
    ctx.fillStyle = 'rgba(18, 34, 82, 0.72)';
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 226, 122, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawMonetMosaicGrid(ctx, badgeX + 10, badgeY + 5, 20, 28, monetPieces, { gap: 0.4, showLockedTint: true, time: this.time });
    ctx.font = `800 12px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFE999';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.winMonetUnlockLabel(monetPieces, MONET_PUZZLE_TOTAL), badgeX + 38, badgeY + badgeH / 2);
    ctx.textAlign = 'center';

    draw3DButton(ctx, layout.btnRetry, STRINGS.BTN_NEXT_LEVEL, {
      topColor: '#FFB32C',
      bottomColor: '#E56D0E',
      lipColor: '#9E4104',
      fontSize: 22,
      pressed: state.pressedBtn === 'btnRetry',
    });

    if (layout.btnWinShare) {
      draw3DButton(ctx, layout.btnWinShare, STRINGS.BTN_SHARE_FRIEND, {
        topColor: '#2CE2D5',
        bottomColor: '#0EA5A4',
        lipColor: '#0A6A6E',
        fontSize: 17,
        radius: 14,
        pressed: state.pressedBtn === 'btnWinShare',
      });
    }

    const streakY = layout.btnWinShare
      ? layout.btnWinShare.y + layout.btnWinShare.h + 24
      : layout.btnRetry.y + layout.btnRetry.h + 34;
    ctx.font = `800 17px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFE88A';
    ctx.textAlign = 'center';
    ctx.fillText(STRINGS.streakLabel(state.winStreak), W / 2, streakY);

    ctx.restore();

    if (state.fx) {
      this._renderFx(ctx, state.fx, layout);
    }
  }

  _renderSettingsModal(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const p = layout.settingsPanel;
    const pop = overshootScale(state.settingsAnim || 1);

    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 34, 0.72)';
    ctx.fillRect(0, 0, W, H);

    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    ctx.translate(pcx, pcy);
    ctx.scale(pop, pop);
    ctx.translate(-pcx, -pcy);

    ctx.fillStyle = '#3B52A3';
    drawRoundedRect(ctx, p.x, p.y, p.w, p.h, 20);
    ctx.fill();
    ctx.strokeStyle = '#7AA0FF';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `900 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.SETTINGS_TITLE, pcx, p.y + 34);

    const rows = [
      { label: STRINGS.SETTINGS_BGM, rect: layout.settingsToggles.bgm, on: state.bgmEnabled },
      { label: STRINGS.SETTINGS_SFX, rect: layout.settingsToggles.sfx, on: state.sfxEnabled },
      { label: STRINGS.SETTINGS_VOICE, rect: layout.settingsToggles.voice, on: state.voiceEnabled },
      { label: STRINGS.SETTINGS_VIBRATE, rect: layout.settingsToggles.vibrate, on: state.vibrateEnabled },
    ];

    for (const row of rows) {
      ctx.font = `700 17px ${FONT_FAMILY}`;
      ctx.fillStyle = '#E8F0FF';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, p.x + 24, row.rect.y + row.rect.h / 2);

      ctx.fillStyle = row.on ? '#2FD158' : '#586796';
      drawRoundedRect(ctx, row.rect.x, row.rect.y, row.rect.w, row.rect.h, 17);
      ctx.fill();
      ctx.font = `800 14px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(row.on ? STRINGS.SETTINGS_ON : STRINGS.SETTINGS_OFF, row.rect.x + row.rect.w / 2, row.rect.y + row.rect.h / 2);
    }

    draw3DButton(ctx, layout.settingsActions.restart, STRINGS.BTN_RESTART_LEVEL, {
      topColor: '#FFB32C',
      bottomColor: '#E06810',
      lipColor: '#9E4206',
      fontSize: 16,
      radius: 12,
      pressed: state.pressedBtn === 'settingsRestart',
    });

    draw3DButton(ctx, layout.settingsActions.home, STRINGS.BTN_BACK_HOME, {
      topColor: '#5780FC',
      bottomColor: '#2E54C8',
      lipColor: '#1B358C',
      fontSize: 16,
      radius: 12,
      pressed: state.pressedBtn === 'settingsHome',
    });

    draw3DButton(ctx, layout.settingsActions.close, STRINGS.BTN_CLOSE, {
      topColor: '#4EE35A',
      bottomColor: '#1EA830',
      lipColor: '#116B1D',
      fontSize: 17,
      radius: 12,
      pressed: state.pressedBtn === 'settingsClose',
    });

    ctx.restore();
  }

  _renderToast(ctx, text, layout) {
    const W = layout.width;
    const tw = Math.min(W - 48, Math.max(180, text.length * 16 + 32));
    const th = 38;
    const tx = (W - tw) / 2;
    const ty = layout.boardRect.y - 44;

    ctx.save();
    ctx.fillStyle = 'rgba(12, 20, 48, 0.88)';
    drawRoundedRect(ctx, tx, ty, tw, th, 19);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, ty + th / 2);
    ctx.restore();
  }
}

module.exports = {
  Renderer,
};
