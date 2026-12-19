'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');
const { LEVELS } = require('../config/levels');
const { BOARD_SIZE } = require('../engine/board');
const { SCREENS } = require('../engine/gameState');
const {
  FONT_FAMILY,
  drawRoundedRect,
  drawTileCell,
  drawGemIcon,
  draw3DButton,
  drawChineseLogo,
  drawMascot,
  drawChapterArtwork,
} = require('./drawTiles');

function lerpHex(hexA, hexB, t) {
  const clamp = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - clamp) + ((b >> 16) & 255) * clamp);
  const g = Math.round(((a >> 8) & 255) * (1 - clamp) + ((b >> 8) & 255) * clamp);
  const bl = Math.round((a & 255) * (1 - clamp) + (b & 255) * clamp);
  return `rgb(${r}, ${g}, ${bl})`;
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

    // 顶部设置按钮（严格位于胶囊底部下方）
    this._drawSettingsIcon(ctx, layout.btnSettings);

    // 3D 中文主标题「方块爆破 · 益智消除」
    const logoBob = Math.sin(this.time * 2.2) * 4;
    drawChineseLogo(ctx, W / 2, layout.homeLogoY + logoBob, W < 370 ? 0.9 : 1.0);

    // 可爱吉祥物在主界面上方陪伴
    drawMascot(ctx, W / 2, layout.homeLogoY + 114 + Math.sin(this.time * 2.8) * 3, 0.88, false);

    // 双模式大按钮：冒险模式（带 6天19时 徽章）与经典模式
    draw3DButton(ctx, layout.btnAdventure, STRINGS.BTN_ADVENTURE, {
      topColor: '#FFB32C',
      bottomColor: '#E56D0E',
      lipColor: '#9E4104',
      badge: STRINGS.EVENT_COUNTDOWN,
      fontSize: 23,
    });

    draw3DButton(ctx, layout.btnClassic, STRINGS.BTN_CLASSIC, {
      topColor: '#37D87B',
      bottomColor: '#199E55',
      lipColor: '#0E6B38',
      fontSize: 23,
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

    // 顶部栏（严格避开胶囊）
    this._drawBackIcon(ctx, layout.btnBack);
    ctx.font = `900 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.ADVENTURE_TITLE, W / 2, layout.hudCenterY);

    // 章节小标题
    const chapterIdx = Math.min(2, Math.floor((state.currentLevelNum - 1) / 4));
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.fillStyle = '#A8C5FF';
    ctx.fillText(STRINGS.CHAPTER_NAMES[chapterIdx], W / 2, layout.hudCenterY + 28);

    // 中央艺术肖像画作
    drawChapterArtwork(
      ctx,
      W / 2,
      layout.mapPortraitCenterY,
      layout.mapPortraitRadius,
      state.unlockedLevel / LEVELS.length
    );

    // 对话气泡「一块一块，帮我找回色彩吧！」
    const bubbleW = Math.min(310, W - 44);
    const bubbleH = 54;
    const bubbleX = (W - bubbleW) / 2;
    const bubbleY = layout.mapPortraitCenterY + layout.mapPortraitRadius + 20;
    ctx.fillStyle = '#E9F0FF';
    drawRoundedRect(ctx, bubbleX, bubbleY, bubbleW, bubbleH, 14);
    ctx.fill();
    ctx.font = `700 15px ${FONT_FAMILY}`;
    ctx.fillStyle = '#25356B';
    ctx.fillText(STRINGS.ADVENTURE_GREETING, W / 2, bubbleY + bubbleH / 2);

    // 进度文本
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillStyle = '#BFD4FF';
    ctx.fillText(
      STRINGS.progressLabel(state.unlockedLevel, LEVELS.length),
      W / 2,
      layout.levelPills[0].y - 16
    );

    // 关卡快捷选择胶囊（1..6）
    for (const pill of layout.levelPills) {
      const unlocked = pill.level <= state.unlockedLevel;
      const selected = pill.level === state.currentLevelNum;
      ctx.fillStyle = selected ? '#FFB32C' : (unlocked ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.24)');
      drawRoundedRect(ctx, pill.x, pill.y, pill.w, pill.h, 10);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.font = `800 13px ${FONT_FAMILY}`;
      ctx.fillStyle = unlocked ? '#FFFFFF' : 'rgba(255,255,255,0.4)';
      ctx.fillText(`${pill.level}`, pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.5);
    }

    // 底部亮绿开始按钮「第 N 关」
    draw3DButton(ctx, layout.btnStartLevel, STRINGS.levelLabel(state.currentLevelNum), {
      topColor: '#56E83E',
      bottomColor: '#25B81C',
      lipColor: '#167A10',
      fontSize: 22,
    });
  }

  _renderHeartTransition(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const progress = Math.min(1, state.transitionTimer / state.transitionDuration);
    // 先放大遮盖，再快速收缩展开棋盘
    const scale = progress < 0.45
      ? 0.4 + (progress / 0.45) * 1.4
      : 1.8 * (1 - (progress - 0.45) / 0.55);

    ctx.save();
    ctx.fillStyle = `rgba(20, 40, 110, ${Math.max(0, 0.85 * (1 - progress))})`;
    ctx.fillRect(0, 0, W, H);

    ctx.translate(W / 2, H / 2);
    ctx.scale(Math.max(0.01, scale), Math.max(0.01, scale));
    ctx.fillStyle = '#1D62E0';
    const r = 135;
    ctx.beginPath();
    ctx.arc(-r * 0.42, -r * 0.15, r * 0.52, 0, Math.PI * 2);
    ctx.arc(r * 0.42, -r * 0.15, r * 0.52, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.88, 0);
    ctx.lineTo(0, r * 1.05);
    ctx.lineTo(r * 0.88, 0);
    ctx.fill();

    drawMascot(ctx, 0, 6, 1.05, true);
    ctx.restore();
  }

  _renderGameplay(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const fb = state.feverBlend || 0;

    // 常规深靛蓝 <-> 热潮猩红平滑融合背景
    const bgTop = lerpHex(PALETTE.gameBgTop, PALETTE.feverBgTop, fb);
    const bgBottom = lerpHex(PALETTE.gameBgBottom, PALETTE.feverBgBottom, fb);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, bgTop);
    bg.addColorStop(1, bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 热潮模式微弱脉动红光
    if (fb > 0.05) {
      const pulse = 0.08 + 0.05 * Math.sin(this.time * 6);
      ctx.fillStyle = `rgba(255, 110, 80, ${pulse * fb})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 顶部按钮（严格在微信胶囊下方）
    this._drawBackIcon(ctx, layout.btnBack);
    this._drawSettingsIcon(ctx, layout.btnSettings);

    // 顶部中央 HUD
    this._renderGameplayHud(ctx, state, layout);

    // 震屏偏移
    const shake = state.fx ? state.fx.getShakeOffset() : { x: 0, y: 0 };
    ctx.save();
    ctx.translate(shake.x, shake.y);

    // 8×8 棋盘容器
    this._renderBoard(ctx, state, layout, fb);

    // 消除光束
    if (state.fx) {
      for (const beam of state.fx.beams) {
        const a = 1 - beam.life / beam.maxLife;
        ctx.save();
        ctx.globalAlpha = a * 0.78;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(beam.x, beam.y, beam.w, beam.h);
        ctx.fillStyle = beam.color;
        ctx.globalAlpha = a * 0.45;
        ctx.fillRect(beam.x - 3, beam.y - 3, beam.w + 6, beam.h + 6);
        ctx.restore();
      }
    }

    ctx.restore();

    // 底部 3 块托盘
    this._renderTray(ctx, state, layout);

    // 当前拖拽抬升中的方块
    if (state.drag.active && state.drag.piece) {
      this._renderDraggedPiece(ctx, state, layout);
    }

    // 粒子、宝石飞行、里程碑飘带与夸赞飘字
    if (state.fx) {
      this._renderFx(ctx, state.fx, layout);
    }
  }

  _renderGameplayHud(ctx, state, layout) {
    const W = layout.width;
    const cy = layout.hudCenterY;

    if (state.playMode === 'classic') {
      // 经典模式：最高分 + 当前大分数
      ctx.font = `700 13px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFE07A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${STRINGS.BEST_SCORE_LABEL} ${state.bestClassicScore}`, W / 2, cy - 8);

      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.score}`, W / 2, cy + 20);
      return;
    }

    if (state.levelConfig.mode === 'score') {
      // L1 达标得分模式：当前分胶囊 + 进度条 + 目标分徽章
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

      // 进度槽
      ctx.fillStyle = 'rgba(15, 22, 52, 0.72)';
      drawRoundedRect(ctx, barX, barY, barW, barH, 7);
      ctx.fill();

      // 进度填充
      if (ratio > 0) {
        const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        grad.addColorStop(0, '#44C8FF');
        grad.addColorStop(1, '#5CF59C');
        ctx.fillStyle = grad;
        drawRoundedRect(ctx, barX, barY, Math.max(12, barW * ratio), barH, 7);
        ctx.fill();
      }

      // 左侧当前分胶囊
      ctx.fillStyle = '#2A9DF4';
      drawRoundedRect(ctx, barX - 24, barY - 6, 46, 26, 13);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `900 13px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.score}`, barX - 1, barY + 7);

      // 右侧目标分徽章
      ctx.fillStyle = '#F28B1D';
      drawRoundedRect(ctx, barX + barW - 22, barY - 6, 48, 26, 13);
      ctx.fill();
      ctx.strokeStyle = '#FFE8A3';
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${state.levelConfig.targetScore}`, barX + barW + 2, barY + 7);
      return;
    }

    // L2 / L3 / L4+ 宝石收集模式
    const gemKeys = Object.keys(state.targetGems);
    const spacing = 64;
    const totalW = (gemKeys.length - 1) * spacing;
    const startX = W / 2 - totalW / 2;

    for (let i = 0; i < gemKeys.length; i++) {
      const gKey = gemKeys[i];
      const rem = state.remainingGems[gKey] || 0;
      const gx = startX + i * spacing;
      drawGemIcon(ctx, gx, cy - 2, 15, gKey);

      ctx.font = `900 15px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (rem <= 0) {
        ctx.fillStyle = '#56F26D';
        ctx.fillText('✓', gx, cy + 22);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(`${rem}`, gx, cy + 22);
      }
    }
  }

  _renderBoard(ctx, state, layout, fb) {
    const { boardRect, cellSize } = layout;
    const frameColor = lerpHex(PALETTE.boardFrame, PALETTE.feverBoardFrame, fb);
    const bgColor = lerpHex(PALETTE.boardBg, PALETTE.feverBoardBg, fb);
    const cellDark = lerpHex(PALETTE.boardCellDark, PALETTE.feverBoardCellDark, fb);
    const cellLight = lerpHex(PALETTE.boardCellLight, PALETTE.feverBoardCellLight, fb);

    // 棋盘外框
    ctx.save();
    ctx.fillStyle = frameColor;
    drawRoundedRect(ctx, boardRect.x - 5, boardRect.y - 5, boardRect.w + 10, boardRect.h + 10, 12);
    ctx.fill();

    // 里程碑达成时的金色呼吸边框
    if (state.fx && state.fx.boardGoldGlow > 0) {
      ctx.strokeStyle = `rgba(255, 224, 96, ${Math.min(1, state.fx.boardGoldGlow)})`;
      ctx.lineWidth = 4;
      drawRoundedRect(ctx, boardRect.x - 6, boardRect.y - 6, boardRect.w + 12, boardRect.h + 12, 13);
      ctx.stroke();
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
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 12);

    // 绘制已落盘方块（若该行/列即将被消除，切换为拖拽块颜色并发光高亮，1:1 复刻视频 #08/#19/#54！）
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = state.board.grid[r][c];
        if (!cell) continue;
        const willClear = clearRowSet.has(r) || clearColSet.has(c);
        const drawCell = willClear ? { color: dragColor, gem: cell.gem } : cell;
        drawTileCell(
          ctx,
          boardRect.x + c * cellSize,
          boardRect.y + r * cellSize,
          cellSize,
          drawCell,
          { glow: willClear }
        );
      }
    }

    // 即将消除行/列的外发光高亮条
    if (preview && preview.valid && preview.willClear) {
      const glowColor = (PALETTE.tiles[dragColor] || PALETTE.tiles.green).glow;
      ctx.save();
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.65 + 0.35 * pulse;
      for (const r of preview.clearRows) {
        ctx.strokeRect(boardRect.x + 1, boardRect.y + r * cellSize + 1, boardRect.w - 2, cellSize - 2);
      }
      for (const c of preview.clearCols) {
        ctx.strokeRect(boardRect.x + c * cellSize + 1, boardRect.y + 1, cellSize - 2, boardRect.h - 2);
      }
      ctx.restore();
    }

    // 实时落点阴影预览
    if (preview && preview.valid && state.drag.piece) {
      const gemMap = state.drag.piece.cellGems || {};
      for (let i = 0; i < preview.cells.length; i++) {
        const pos = preview.cells[i];
        drawTileCell(
          ctx,
          boardRect.x + pos.c * cellSize,
          boardRect.y + pos.r * cellSize,
          cellSize,
          { color: dragColor, gem: gemMap[i] || null },
          { alpha: 0.45 }
        );
      }
    }

    ctx.restore();
  }

  _renderTray(ctx, state, layout) {
    const miniCell = Math.max(15, Math.floor(layout.cellSize * 0.50));
    for (let i = 0; i < 3; i++) {
      const slot = layout.traySlots[i];
      const piece = state.tray[i];
      if (!piece) continue;
      if (state.drag.active && state.drag.slotIndex === i) continue;

      const canFit = state.board.findAllPlacements(piece.shape).length > 0;
      const pw = piece.shape.cols * miniCell;
      const ph = piece.shape.rows * miniCell;
      const ox = slot.cx - pw / 2;
      const oy = slot.cy - ph / 2;
      const gemMap = piece.cellGems || {};

      for (let k = 0; k < piece.shape.cells.length; k++) {
        const [dr, dc] = piece.shape.cells[k];
        drawTileCell(
          ctx,
          ox + dc * miniCell,
          oy + dr * miniCell,
          miniCell,
          { color: piece.color, gem: gemMap[k] || null },
          { alpha: canFit ? 1 : 0.38, pad: 0.8 }
        );
      }
    }
  }

  _renderDraggedPiece(ctx, state, layout) {
    const piece = state.drag.piece;
    const cellSize = layout.cellSize;
    const pw = piece.shape.cols * cellSize;
    const ph = piece.shape.rows * cellSize;
    const ox = state.drag.pointerX - pw / 2;
    const oy = state.drag.pointerY - state.drag.liftY - ph / 2;
    const gemMap = piece.cellGems || {};

    ctx.save();
    // 抬升悬空投影
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (let k = 0; k < piece.shape.cells.length; k++) {
      const [dr, dc] = piece.shape.cells[k];
      ctx.fillRect(ox + dc * cellSize + 5, oy + dr * cellSize + 9, cellSize - 2, cellSize - 2);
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
    // 粒子与碎块
    for (const p of fx.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }

    // 贝塞尔飞行宝石
    for (const g of fx.flyingGems) {
      if (g.t < 0) continue;
      const u = Math.min(1, g.t / g.duration);
      const inv = 1 - u;
      const x = inv * inv * g.sx + 2 * inv * u * g.cx + u * u * g.tx;
      const y = inv * inv * g.sy + 2 * inv * u * g.cy + u * u * g.ty;
      const scale = 1 + Math.sin(u * Math.PI) * 0.45;
      drawGemIcon(ctx, x, y, 13 * scale, g.gem);
    }

    // 进度里程碑飘带（如 已完成 50% / 已完成 80%）
    if (fx.ribbon) {
      const r = fx.ribbon;
      const a = r.life < 0.2 ? r.life / 0.2 : (r.life > r.maxLife - 0.35 ? (r.maxLife - r.life) / 0.35 : 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      const rw = 216;
      const rh = 38;
      const rx = r.x - rw / 2;
      const ry = r.y - rh / 2;

      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      grad.addColorStop(0, '#D92938');
      grad.addColorStop(0.5, '#F24B38');
      grad.addColorStop(1, '#C92030');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, rx, ry, rw, rh, 19);
      ctx.fill();
      ctx.strokeStyle = '#FFE36E';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      drawMascot(ctx, rx + 12, r.y - 2, 0.52, false);

      ctx.font = `900 17px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFF5B8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.text, r.x + 12, r.y + 1);
      ctx.restore();
    }

    // 连击与夸赞飘字
    for (const f of fx.floatingTexts) {
      const progress = f.life / f.maxLife;
      const scale = progress < 0.16 ? 0.55 + (progress / 0.16) * 0.6 : 1.15 - (progress - 0.16) * 0.18;
      const alpha = progress > 0.65 ? 1 - (progress - 0.65) / 0.35 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(f.x, f.y);
      ctx.scale(scale, scale);
      ctx.font = `900 ${f.fontSize}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#182454';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  _renderDeadlockOverlay(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 15, 36, 0.78)';
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2;
    const cy = layout.boardRect.y + layout.boardRect.h * 0.34;
    const radius = 44;
    const ratio = Math.max(0, Math.min(1, state.deadlockTimer / 5.0));

    // 圆形 5 秒倒计时环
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

    // 激励视频复活按钮
    draw3DButton(ctx, layout.btnRevive, STRINGS.BTN_REVIVE_AD, {
      topColor: '#56E83E',
      bottomColor: '#22B51A',
      lipColor: '#13730E',
      fontSize: 20,
    });

    // 跳过按钮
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

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.homeBgTop);
    bg.addColorStop(1, PALETTE.homeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackIcon(ctx, layout.btnBack);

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
    });

    draw3DButton(ctx, layout.btnSecondary, STRINGS.BTN_HOME, {
      topColor: '#5780FC',
      bottomColor: '#2E54C8',
      lipColor: '#1B358C',
      fontSize: 16,
      radius: 14,
    });
  }

  _renderWinScreen(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, PALETTE.homeBgTop);
    bg.addColorStop(1, PALETTE.homeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this._drawBackIcon(ctx, layout.btnBack);

    drawChineseLogo(ctx, W / 2, H * 0.25, 0.86);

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
        drawGemIcon(ctx, sx + i * sp, H * 0.47, 22, keys[i]);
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

    draw3DButton(ctx, layout.btnRetry, STRINGS.BTN_NEXT_LEVEL, {
      topColor: '#FFB32C',
      bottomColor: '#E56D0E',
      lipColor: '#9E4104',
      fontSize: 22,
    });

    ctx.font = `800 17px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFE88A';
    ctx.textAlign = 'center';
    ctx.fillText(STRINGS.streakLabel(state.winStreak), W / 2, layout.btnRetry.y + layout.btnRetry.h + 34);

    if (state.fx) {
      this._renderFx(ctx, state.fx, layout);
    }
  }

  _renderSettingsModal(ctx, state, layout) {
    const W = layout.width;
    const H = layout.height;
    const p = layout.settingsPanel;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 34, 0.72)';
    ctx.fillRect(0, 0, W, H);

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
    ctx.fillText(STRINGS.SETTINGS_TITLE, p.x + p.w / 2, p.y + 34);

    const rows = [
      { label: STRINGS.SETTINGS_BGM, rect: layout.settingsToggles.bgm, on: state.bgmEnabled },
      { label: STRINGS.SETTINGS_SFX, rect: layout.settingsToggles.sfx, on: state.sfxEnabled },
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
    });

    draw3DButton(ctx, layout.settingsActions.home, STRINGS.BTN_BACK_HOME, {
      topColor: '#5780FC',
      bottomColor: '#2E54C8',
      lipColor: '#1B358C',
      fontSize: 16,
      radius: 12,
    });

    draw3DButton(ctx, layout.settingsActions.close, STRINGS.BTN_CLOSE, {
      topColor: '#4EE35A',
      bottomColor: '#1EA830',
      lipColor: '#116B1D',
      fontSize: 17,
      radius: 12,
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
