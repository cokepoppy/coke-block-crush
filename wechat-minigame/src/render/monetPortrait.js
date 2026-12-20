'use strict';

/**
 * 莫奈 2D 矢量半身像资源加载器 + 96 块（8×12）光影色块拼图矩阵
 * - 微信小游戏使用 wx.createImage() 加载 'assets/monet-bust.png'
 * - 浏览器/E2E 预览使用 new Image() 加载 'wechat-minigame/assets/monet-bust.png'
 * - 资源加载完成前以 96 块莫奈色块轮廓作为零闪烁占位，严禁残留任何梵高橙发/橙胡子硬编码像素
 */

const { drawRoundedRect, drawStar4, drawGemIcon } = require('./drawTiles');
const STRINGS = require('../config/strings');

const FONT_FAMILY = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// 莫奈 2D 矢量半身像 8 列 × 12 行 = 96 块精准色块采样矩阵
// 采样自定稿 monet-bust.png：金黄草帽 + 深蓝帽带 + 暖桃肤色 + 银白胡须 + 翡翠青外套 + 睡莲天光背景
const MONET_PUZZLE_ROWS = 12;
const MONET_PUZZLE_COLS = 8;
const MONET_PUZZLE_TOTAL = MONET_PUZZLE_ROWS * MONET_PUZZLE_COLS; // 96

const MONET_PUZZLE_96 = Object.freeze([
  // Row 0: 睡莲天光与草帽顶缘
  ['#3B6CA8', '#467BB8', '#E5B43C', '#F2C94C', '#EBB93E', '#CFA034', '#467BB8', '#3B6CA8'],
  // Row 1: 金黄草帽冠部
  ['#467BB8', '#C99C36', '#F4CA4D', '#E8B63B', '#E5B138', '#C99834', '#3E71AE', '#3868A2'],
  // Row 2: 深蓝丝绒帽带 + 帽檐过渡
  ['#3E71AE', '#223A78', '#1F3670', '#233D7E', '#2A4485', '#D6A43A', '#BD8D32', '#3B6BA4'],
  // Row 3: 宽大金黄草帽檐
  ['#CE9B38', '#E8B542', '#F0BE4C', '#E4AE43', '#CC983C', '#A67E3A', '#D9A73E', '#487CB4'],
  // Row 4: 银白浓眉与额头暖桃肤色
  ['#4C82B6', '#DCE0E3', '#EAB588', '#D7DADF', '#EBB282', '#D8DCE0', '#D9A446', '#B98C36'],
  // Row 5: 温和双眸与鼻梁高光
  ['#4A81B2', '#DFB086', '#EBB685', '#E2AE80', '#F1BA87', '#DFB594', '#D7A06A', '#4379AA'],
  // Row 6: 双颊、耳朵与银白鬓角
  ['#4279A8', '#D8B392', '#ECBA8E', '#EEBC90', '#E8B68A', '#D9DCDF', '#C9966E', '#3D72A2'],
  // Row 7: 蓬松银白上髭与胡须中段
  ['#3A739C', '#CFD4D8', '#E4E7EA', '#E9ECEE', '#E3E6E8', '#CBD0D4', '#39779B', '#346E94'],
  // Row 8: 饱满银白胡须与衣领转折
  ['#357496', '#BCC2C7', '#E6E8EA', '#E2E4E6', '#CFD3D6', '#1F9182', '#337591', '#2E6C8A'],
  // Row 9: 象牙白衬衫领与翡翠青外套上肩
  ['#2F728E', '#19877C', '#89B8AE', '#EBE3D0', '#7AB7A8', '#168C7E', '#1D9288', '#2A6D88'],
  // Row 10: 翡翠青印象派外套主身
  ['#1B7F78', '#178F80', '#2B998B', '#D5DEC9', '#198E80', '#168C7D', '#189182', '#1C827B'],
  // Row 11: 外套底缘与睡莲池光映衬
  ['#166F6A', '#147D72', '#1F8B7E', '#249486', '#158174', '#147E71', '#168276', '#19756E'],
]);

// 模块级单实例缓存，避免重复加载纹理
let _cachedImg = null;
let _imgLoaded = false;
let _imgFailed = false;

function getMonetAssetUrl() {
  if (typeof wx !== 'undefined' && typeof wx.createImage === 'function') {
    return 'assets/monet-bust.png';
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const proto = window.location && window.location.protocol;
    if (proto === 'http:' || proto === 'https:') {
      return 'wechat-minigame/assets/monet-bust.png';
    }
  }
  return null;
}

function ensureMonetImage() {
  if (_cachedImg || _imgFailed) return _cachedImg;
  const url = getMonetAssetUrl();
  if (!url) return null;

  try {
    let img = null;
    if (typeof wx !== 'undefined' && typeof wx.createImage === 'function') {
      img = wx.createImage();
    } else if (typeof Image !== 'undefined') {
      img = new Image();
    }
    if (!img) return null;

    img.onload = () => {
      _imgLoaded = true;
      _imgFailed = false;
    };
    img.onerror = () => {
      _imgFailed = true;
    };
    img.src = url;
    _cachedImg = img;
    if (img.complete && img.width > 0) {
      _imgLoaded = true;
    }
    return _cachedImg;
  } catch (_) {
    _imgFailed = true;
    return null;
  }
}

function isMonetImageReady() {
  const img = ensureMonetImage();
  return !!(img && (_imgLoaded || (img.complete && img.width > 0)));
}

/**
 * 绘制 96 块（8×12）莫奈光影像素拼图矩阵（支持当前待解锁拼块金色呼吸高光 + 轻柔扫光）
 */
function drawMonetMosaicGrid(ctx, x, y, w, h, unlockedPieces, opts) {
  const o = opts || {};
  const total = MONET_PUZZLE_TOTAL;
  const unlocked = Math.max(0, Math.min(total, Math.round(unlockedPieces)));
  const cellW = w / MONET_PUZZLE_COLS;
  const cellH = h / MONET_PUZZLE_ROWS;
  const gap = o.gap !== undefined ? o.gap : 0.8;
  const showLockedTint = o.showLockedTint !== false;
  const time = o.time || 0;
  const nextBatchEnd = Math.min(total, unlocked + 8);

  ctx.save();
  let idx = 0;
  for (let r = 0; r < MONET_PUZZLE_ROWS; r++) {
    for (let c = 0; c < MONET_PUZZLE_COLS; c++) {
      const color = MONET_PUZZLE_96[r][c];
      const cx = x + c * cellW;
      const cy = y + r * cellH;
      const cw = Math.max(1, cellW - gap);
      const ch = Math.max(1, cellH - gap);

      if (idx < unlocked || !showLockedTint) {
        ctx.fillStyle = color;
        ctx.fillRect(cx, cy, cw, ch);
        // 顶部细微高光 + 周期性斜向轻光扫过
        const wave = Math.sin(time * 2.4 - (r + c) * 0.45);
        ctx.fillStyle = wave > 0.72 ? 'rgba(255,255,235,0.42)' : 'rgba(255,255,255,0.22)';
        ctx.fillRect(cx, cy, cw, Math.max(1, ch * 0.28));
      } else if (idx < nextBatchEnd && showLockedTint) {
        // 下一关即将解锁的 8 块拼图：暖金微脉冲提示（呼应原版大地图金色当前拼块！）
        const pulse = 0.45 + 0.55 * Math.sin(time * 4.2 + idx * 0.6);
        ctx.fillStyle = 'rgba(34, 52, 108, 0.85)';
        ctx.fillRect(cx, cy, cw, ch);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.34 + 0.16 * pulse;
        ctx.fillRect(cx + 0.5, cy + 0.5, Math.max(0.5, cw - 1), Math.max(0.5, ch - 1));
        ctx.globalAlpha = 0.45 + 0.40 * pulse;
        ctx.strokeStyle = '#FFE066';
        ctx.lineWidth = 0.85;
        ctx.strokeRect(cx + 0.3, cy + 0.3, Math.max(0.5, cw - 0.6), Math.max(0.5, ch - 0.6));
        ctx.globalAlpha = 1;
      } else {
        // 未解锁拼块：柔和莫奈剪影底色，清晰呈现 96 块待拼轮廓
        ctx.fillStyle = 'rgba(24, 38, 82, 0.80)';
        ctx.fillRect(cx, cy, cw, ch);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.20;
        ctx.fillRect(cx + 0.5, cy + 0.5, Math.max(0.5, cw - 1), Math.max(0.5, ch - 1));
        ctx.globalAlpha = 1;
      }
      idx++;
    }
  }
  ctx.restore();
}

/**
 * 绘制冒险模式莫奈章节圆形光影肖像徽章（加载前自动展示 96 块莫奈色块占位，零闪烁）
 */
function drawMonetChapterArtwork(ctx, cx, cy, r, unlockedRatio, time) {
  const img = ensureMonetImage();
  const ready = isMonetImageReady();
  const t = time || 0;

  ctx.save();
  ctx.translate(cx, cy);

  // 印象派睡莲池柔和多层外光晕
  const ringGrad = ctx.createRadialGradient(0, 0, r * 0.48, 0, 0, r * 1.30);
  ringGrad.addColorStop(0, 'rgba(116, 232, 224, 0.40)');
  ringGrad.addColorStop(0.55, 'rgba(255, 214, 102, 0.22)');
  ringGrad.addColorStop(1, 'rgba(92, 235, 255, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.30, 0, Math.PI * 2);
  ctx.fill();

  // 环绕徽章的印象派光斑星点
  for (let i = 0; i < 4; i++) {
    const ang = t * 0.45 + (Math.PI * 2 * i) / 4;
    const dist = r + 13 + Math.sin(t * 2.2 + i * 1.5) * 3;
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 3.1 + i * 2.0);
    drawStar4(ctx, Math.cos(ang) * dist, Math.sin(ang) * dist, i % 2 === 0 ? 5.2 : 3.8, i % 2 === 0 ? '#FFE98A' : '#8CF5EC');
  }
  ctx.globalAlpha = 1;

  // 圆形裁剪画框
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  // 莫奈花园睡莲光影背景渐变（青碧湖水 + 晨曦暖金）
  const bgGrad = ctx.createLinearGradient(0, -r, 0, r);
  bgGrad.addColorStop(0, '#27539E');
  bgGrad.addColorStop(0.58, '#2C7B9C');
  bgGrad.addColorStop(1, '#1E6D76');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  // 印象派柔光笔触（晨光与睡莲倒影）
  ctx.fillStyle = 'rgba(255, 232, 148, 0.26)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.48, -r * 0.46, r * 0.28, r * 0.14, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(130, 235, 215, 0.24)';
  ctx.beginPath();
  ctx.ellipse(r * 0.46, -r * 0.34, r * 0.24, r * 0.11, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 184, 206, 0.20)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.54, r * 0.34, r * 0.22, r * 0.09, -0.1, 0, Math.PI * 2);
  ctx.fill();

  if (ready && img) {
    // 将 360×480 透明莫奈 2D 矢量半身像完整居中契合进圆形徽章，帽檐与双肩无裁切
    const iw = img.width || 360;
    const ih = img.height || 480;
    const drawH = r * 1.94;
    const drawW = drawH * (iw / ih);
    const drawX = -drawW / 2;
    const drawY = -r * 0.88;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    // 加载前零闪烁 96 块莫奈色块轮廓占位
    const gw = r * 1.44;
    const gh = r * 1.92;
    drawMonetMosaicGrid(ctx, -gw / 2, -gh * 0.47, gw, gh, MONET_PUZZLE_TOTAL, {
      gap: 0.6,
      showLockedTint: false,
      time: t,
    });
  }

  ctx.restore();

  // 内圈高光细边
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
  ctx.stroke();

  // 外圈底轨 + 鎏金解锁进度环 + 末端闪耀金星
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
  ctx.stroke();

  const arcEnd = -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, unlockedRatio || 0.1);
  ctx.strokeStyle = '#FFD22E';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r + 4.5, -Math.PI / 2, arcEnd);
  ctx.stroke();
  drawStar4(ctx, Math.cos(arcEnd) * (r + 4.5), Math.sin(arcEnd) * (r + 4.5), 6.2, '#FFF9C4');

  ctx.restore();
}

/**
 * 绘制冒险地图 96 块莫奈拼图画廊卡片（展示 8×12 莫奈色块矩阵 + 下一块金脉冲 + 当前关目标预告）
 */
function drawMonetPuzzleCard(ctx, rect, unlockedLevel, totalLevels, opts) {
  if (!rect) return;
  const o = opts || {};
  const ratio = Math.max(0, Math.min(1, (unlockedLevel || 1) / Math.max(1, totalLevels || 12)));
  const unlockedPieces = Math.max(8, Math.round(ratio * MONET_PUZZLE_TOTAL));
  const time = o.time || 0;
  const levelCfg = o.levelConfig || null;

  ctx.save();
  // 毛玻璃质感暗蓝画框卡片 + 顶部微高光边
  const cardGrad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
  cardGrad.addColorStop(0, 'rgba(28, 48, 108, 0.78)');
  cardGrad.addColorStop(1, 'rgba(15, 26, 66, 0.74)');
  ctx.fillStyle = cardGrad;
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(164, 208, 255, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 左侧 8×12 = 96 块莫奈像素拼图微缩画板
  const pad = 10;
  const gridH = rect.h - pad * 2;
  const gridW = Math.round((gridH * MONET_PUZZLE_COLS) / MONET_PUZZLE_ROWS);
  const gx = rect.x + 14;
  const gy = rect.y + pad;

  ctx.fillStyle = 'rgba(10, 18, 46, 0.80)';
  drawRoundedRect(ctx, gx - 3, gy - 3, gridW + 6, gridH + 6, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 218, 110, 0.40)';
  ctx.lineWidth = 1;
  ctx.stroke();
  drawMonetMosaicGrid(ctx, gx, gy, gridW, gridH, unlockedPieces, {
    gap: 0.7,
    showLockedTint: true,
    time,
  });

  // 右侧纯中文拼图进度 + 当前选中关卡主题与目标预览
  const tx = gx + gridW + 16;
  const tw = rect.x + rect.w - tx - 14;

  const compact = rect.h <= 102;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${compact ? 14 : 15}px ${FONT_FAMILY}`;
  ctx.fillStyle = '#FFE999';
  ctx.fillText(STRINGS.MONET_PUZZLE_TITLE, tx, rect.y + (compact ? 17 : 21));

  ctx.font = `700 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#E8F2FF';
  ctx.fillText(STRINGS.monetPuzzleProgress(unlockedPieces, MONET_PUZZLE_TOTAL), tx, rect.y + (compact ? 34 : 40));

  // 拼图进度条
  const barY = rect.y + (compact ? 45 : 53);
  const barH = compact ? 7 : 8;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  drawRoundedRect(ctx, tx, barY, tw, barH, 4);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(tx, barY, tx + tw, barY);
  barGrad.addColorStop(0, '#FFD23F');
  barGrad.addColorStop(1, '#36E2C4');
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, tx, barY, Math.max(10, tw * (unlockedPieces / MONET_PUZZLE_TOTAL)), barH, 4);
  ctx.fill();

  // 当前选中关卡主题 + 目标胶囊预告（纯简体中文 + 立体宝石小图标）
  if (levelCfg) {
    const infoY = rect.y + rect.h - (compact ? 22 : 24);
    ctx.font = `800 12px ${FONT_FAMILY}`;
    ctx.fillStyle = '#9BEBFF';
    const titleStr = STRINGS.levelTitleWithName(levelCfg.id, levelCfg.name);
    ctx.fillText(titleStr, tx, infoY - 7);

    if (levelCfg.mode === 'score') {
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.fillStyle = '#FFD978';
      ctx.fillText(STRINGS.scoreTargetLabel(levelCfg.targetScore), tx, infoY + 9);
    } else if (levelCfg.gems) {
      const gKeys = Object.keys(levelCfg.gems);
      let curX = tx + 8;
      for (let i = 0; i < gKeys.length; i++) {
        const gk = gKeys[i];
        drawGemIcon(ctx, curX, infoY + 9, 6.5, gk);
        ctx.font = `800 11px ${FONT_FAMILY}`;
        ctx.fillStyle = '#FFFFFF';
        const cntTxt = `${levelCfg.gems[gk]}`;
        ctx.fillText(cntTxt, curX + 10, infoY + 9.5);
        curX += 10 + cntTxt.length * 7 + 12;
      }
    }
  } else {
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillStyle = '#A8C5FF';
    ctx.fillText(STRINGS.MONET_PUZZLE_HINT, tx, rect.y + rect.h - 14);
  }

  ctx.restore();
}

module.exports = {
  MONET_PUZZLE_ROWS,
  MONET_PUZZLE_COLS,
  MONET_PUZZLE_TOTAL,
  MONET_PUZZLE_96,
  getMonetAssetUrl,
  ensureMonetImage,
  isMonetImageReady,
  drawMonetMosaicGrid,
  drawMonetChapterArtwork,
  drawMonetPuzzleCard,
};
