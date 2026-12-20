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

// 96 块莫奈半身像雕塑轮廓矩阵（12 行 × 10 列，严格合计 96 个有效轮廓格，编号 1..96 由底向左至顶排列）
// 行宽分布：4 + 6 + 8 + 10 + 8 + 8 + 8 + 8 + 8 + 8 + 10 + 10 = 96 块（金黄草帽顶→宽檐→眉眼→银白胡须→翡翠青双肩）
const MONET_CONTOUR_COLS = 10;
const MONET_CONTOUR_ROWS = 12;
const MONET_CONTOUR_MASK = Object.freeze([
  [0, 0, 0, 1, 1, 1, 1, 0, 0, 0], // Row 0: 草帽顶 (4)
  [0, 0, 1, 1, 1, 1, 1, 1, 0, 0], // Row 1: 草帽冠 (6)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 2: 深蓝帽带 (8)
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // Row 3: 宽大草帽檐 (10)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 4: 银眉额头 (8)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 5: 双眸鼻梁 (8)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 6: 暖颊双耳 (8)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 7: 银白上髭 (8)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 8: 银白长须 (8)
  [0, 1, 1, 1, 1, 1, 1, 1, 1, 0], // Row 9: 象牙衣领 (8)
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // Row 10: 翡翠青上肩 (10)
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // Row 11: 翡翠青外套底 (10)
]);

const MONET_CONTOUR_COLORS = Object.freeze([
  ['', '', '', '#E6B63D', '#F5CC4F', '#EEBC41', '#D09F34', '', '', ''],
  ['', '', '#C99C36', '#F4CA4D', '#F2C144', '#E6B23A', '#D1A036', '#BC8D30', '', ''],
  ['', '#263E7D', '#213772', '#1D336B', '#203875', '#284384', '#D7A53B', '#BF8F33', '#A87C2A', ''],
  ['#C89534', '#E2AE3F', '#F0BE4C', '#F4C858', '#E9B444', '#D5A03A', '#BD8D34', '#D9A73E', '#E3B247', '#C08F32'],
  ['', '#D5D9DD', '#EBB588', '#DCE0E3', '#EDB686', '#E8AF7E', '#D8DCE0', '#D9A446', '#C29238', ''],
  ['', '#D9A87E', '#ECBA8B', '#3E658C', '#F1BA87', '#E6B080', '#3E658C', '#DFB086', '#C79468', ''],
  ['', '#D6A47C', '#ECBA8E', '#F0BE92', '#EBB78A', '#E6B284', '#D8DCDF', '#CE9B72', '#BE8C64', ''],
  ['', '#CFD4D8', '#E5E8EB', '#EEF1F3', '#E9ECEE', '#E2E5E8', '#D3D8DC', '#C2C8CD', '#ADB5BC', ''],
  ['', '#BDC3C8', '#DCE0E4', '#E7EAEC', '#E2E5E8', '#D5D9DD', '#C4C9CE', '#1F9182', '#1A8478', ''],
  ['', '#188479', '#259688', '#96C2B7', '#EFE7D6', '#89BEB0', '#188E80', '#1D9488', '#167F74', ''],
  ['#16756E', '#19887B', '#1C9486', '#2C9D8F', '#D8E1CC', '#219485', '#178E7F', '#199384', '#168578', '#147169'],
  ['#136862', '#167B71', '#1B897C', '#229284', '#26988A', '#1B8A7D', '#168376', '#17877A', '#157B70', '#12655F'],
]);

// 预构建 96 个轮廓拼块清单（序号 1..96 从底行左端逐行向上递增，严格对齐原版大地图编号顺序）
const MONET_CONTOUR_CELLS = (() => {
  const list = [];
  let seq = 1;
  for (let r = MONET_CONTOUR_ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < MONET_CONTOUR_COLS; c++) {
      if (MONET_CONTOUR_MASK[r][c] === 1) {
        list.push({
          seq,
          r,
          c,
          color: MONET_CONTOUR_COLORS[r][c] || '#3B6CA8',
        });
        seq++;
      }
    }
  }
  return Object.freeze(list);
})();

/**
 * 绘制顶部极简奖杯剪影（对标原版大地图莫奈/拼图正上方的荣誉奖杯）
 */
function drawTrophyCrest(ctx, cx, cy, scale, unlockedRatio) {
  const s = scale || 1;
  const completed = (unlockedRatio || 0) >= 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  const bodyFill = completed ? '#FFD43B' : '#18244E';
  const strokeCol = completed ? '#FFF6B8' : 'rgba(130, 165, 240, 0.36)';

  // 双耳
  ctx.strokeStyle = completed ? '#F5B800' : '#18244E';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(-13, -4, 6.5, Math.PI * 0.45, Math.PI * 1.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(13, -4, 6.5, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.stroke();

  // 杯身
  ctx.fillStyle = bodyFill;
  ctx.beginPath();
  ctx.moveTo(-12, -13);
  ctx.lineTo(12, -13);
  ctx.quadraticCurveTo(12, 4, 0, 8);
  ctx.quadraticCurveTo(-12, 4, -12, -13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 底座与颈部
  ctx.fillStyle = bodyFill;
  ctx.fillRect(-3.2, 7, 6.4, 7);
  drawRoundedRect(ctx, -10, 13, 20, 5, 2.5);
  ctx.fill();

  // 中心微星
  drawStar4(ctx, 0, -3, 4.5, completed ? '#FFFFFF' : 'rgba(98, 132, 212, 0.45)');
  ctx.restore();
}

/**
 * 绘制原版级大画幅「莫奈英雄半身像 ↔ 96 块半身轮廓拼图」中央舞台演出
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x:number, y:number, w:number, h:number }} stageRect
 * @param {number} unlockedPieces 1..96
 * @param {number} morphT 0 = 纯莫奈大画幅原画 + 气泡台词, 1 = 大画幅 96 块轮廓拼图
 * @param {object} opts { time, unlockedRatio, levelConfig }
 */
function drawMonetHeroStage(ctx, stageRect, unlockedPieces, morphT, opts) {
  if (!stageRect) return;
  const o = opts || {};
  const t = o.time || 0;
  const m = Math.max(0, Math.min(1, morphT || 0));
  const unlocked = Math.max(1, Math.min(MONET_PUZZLE_TOTAL, Math.round(unlockedPieces || 8)));
  const img = ensureMonetImage();
  const ready = isMonetImageReady();

  const cx = stageRect.x + stageRect.w / 2;
  const trophyY = stageRect.y + 18;

  // 1. 顶部荣誉奖杯与副提示
  drawTrophyCrest(ctx, cx, trophyY, stageRect.h < 280 ? 0.88 : 1.02, o.unlockedRatio || (unlocked / MONET_PUZZLE_TOTAL));

  // 2. 舞台核心区域（奖杯之下，气泡/进度区之上）
  const gridTop = trophyY + (m > 0.35 ? 36 : 20);
  const bubbleH = stageRect.h < 280 ? 34 : 40;
  const artBottom = stageRect.y + stageRect.h - bubbleH - 8;
  const availH = Math.max(130, artBottom - gridTop);
  const availW = Math.min(stageRect.w - 12, availH * 0.90);

  // 2A. 96 块拼图轮廓网格几何参数
  const cellSize = Math.floor(Math.min(availW / MONET_CONTOUR_COLS, availH / MONET_CONTOUR_ROWS));
  const gridW = cellSize * MONET_CONTOUR_COLS;
  const gridH = cellSize * MONET_CONTOUR_ROWS;
  const gx = Math.floor(cx - gridW / 2);
  const gy = Math.floor(gridTop + (availH - gridH) / 2);

  // 柔和深海天光背景光晕（托起主角，绝不使用生硬圆框切碎画面）
  ctx.save();
  const glowR = Math.max(gridW, gridH) * 0.62;
  const halo = ctx.createRadialGradient(cx, gy + gridH * 0.48, glowR * 0.10, cx, gy + gridH * 0.48, glowR);
  halo.addColorStop(0, m < 0.5 ? 'rgba(116, 224, 240, 0.24)' : 'rgba(90, 152, 255, 0.16)');
  halo.addColorStop(0.6, 'rgba(56, 108, 214, 0.08)');
  halo.addColorStop(1, 'rgba(30, 52, 120, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, gy + gridH * 0.48, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2B. 拼图态顶部引导文案（淡入）
  if (m > 0.22) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (m - 0.22) / 0.55);
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.fillStyle = '#CFE0FF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.MONET_TROPHY_HINT, cx, trophyY + 23);
    ctx.restore();
  }

  // 3. 大画幅莫奈主角半身像（morphT 0 -> 1 顺滑缩放像素化淡出）
  const portraitAlpha = m < 0.88 ? Math.max(0, 1 - Math.pow(m / 0.88, 1.35)) : 0;
  if (portraitAlpha > 0.01) {
    const bob = Math.sin(t * 2.0) * 3.0 * portraitAlpha;
    const pScale = 1.0 - m * 0.05;
    ctx.save();
    ctx.globalAlpha = portraitAlpha;
    ctx.translate(cx, gy + gridH * 0.50 + bob);
    ctx.scale(pScale, pScale);

    if (ready && img) {
      const iw = img.width || 360;
      const ih = img.height || 480;
      const drawH = Math.min(availH * 1.04, gridH * 1.06);
      const drawW = drawH * (iw / ih);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      // 图片就绪前直接用满色 96 块轮廓零闪烁占位
      drawMonetContourGrid(ctx, -gridW / 2, -gridH / 2, cellSize, MONET_PUZZLE_TOTAL, {
        time: t,
        showNumbers: false,
        fullColor: true,
      });
    }

    // 主角周围 4 颗轻柔印象派星光
    for (let i = 0; i < 4; i++) {
      const ang = t * 0.55 + (Math.PI * 2 * i) / 4;
      const rx = gridW * 0.50 + Math.sin(t * 2.1 + i) * 4;
      const ry = gridH * 0.44 + Math.cos(t * 1.9 + i) * 4;
      ctx.globalAlpha = portraitAlpha * (0.45 + 0.40 * Math.sin(t * 3.0 + i * 1.7));
      drawStar4(ctx, Math.cos(ang) * rx, Math.sin(ang) * ry, i % 2 === 0 ? 5.2 : 3.8, i % 2 === 0 ? '#FFE98A' : '#8CF5EC');
    }
    ctx.restore();
  }

  // 4. 大画幅 96 块轮廓拼图（morphT 0.12 -> 1 顺滑逐块翻转浮现）
  const puzzleAlpha = m > 0.12 ? Math.min(1, (m - 0.12) / 0.72) : 0;
  if (puzzleAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = puzzleAlpha;
    drawMonetContourGrid(ctx, gx, gy, cellSize, unlocked, {
      time: t,
      morphFlip: m < 0.99 ? m : 1,
      showNumbers: cellSize >= 17,
      fullColor: false,
    });
    ctx.restore();
  }

  // 5. 底部信息栏：原画态展示原版同款圆角白色气泡台词；拼图态展示 96 块进度条与当前关目标
  const barY = stageRect.y + stageRect.h - bubbleH;
  const barW = Math.min(316, stageRect.w - 8);
  const barX = Math.floor(cx - barW / 2);

  if (m < 0.55) {
    const bAlpha = Math.max(0, 1 - m / 0.55);
    ctx.save();
    ctx.globalAlpha = bAlpha;
    // 气泡小三角指向莫奈
    ctx.fillStyle = '#EBF2FF';
    ctx.beginPath();
    ctx.moveTo(cx - 8, barY + 1);
    ctx.lineTo(cx, barY - 8);
    ctx.lineTo(cx + 8, barY + 1);
    ctx.closePath();
    ctx.fill();
    drawRoundedRect(ctx, barX, barY, barW, bubbleH, 13);
    ctx.fill();
    ctx.strokeStyle = '#1E2C5E';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `800 14px ${FONT_FAMILY}`;
    ctx.fillStyle = '#223163';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.ADVENTURE_GREETING, cx, barY + bubbleH / 2 + 0.5);
    ctx.restore();
  } else {
    const pAlpha = Math.min(1, (m - 0.55) / 0.35);
    ctx.save();
    ctx.globalAlpha = pAlpha;
    const cardGrad = ctx.createLinearGradient(barX, barY, barX, barY + bubbleH);
    cardGrad.addColorStop(0, 'rgba(26, 46, 104, 0.84)');
    cardGrad.addColorStop(1, 'rgba(15, 27, 68, 0.84)');
    ctx.fillStyle = cardGrad;
    drawRoundedRect(ctx, barX, barY, barW, bubbleH, 13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(164, 208, 255, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 左侧拼图块数
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFE999';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.monetPuzzleProgress(unlocked, MONET_PUZZLE_TOTAL), barX + 14, barY + bubbleH / 2);

    // 右侧当前选中关目标
    const lvl = o.levelConfig;
    if (lvl) {
      if (lvl.mode === 'score') {
        ctx.font = `800 12px ${FONT_FAMILY}`;
        ctx.fillStyle = '#9BEBFF';
        ctx.textAlign = 'right';
        ctx.fillText(STRINGS.scoreTargetLabel(lvl.targetScore), barX + barW - 14, barY + bubbleH / 2);
      } else if (lvl.gems) {
        const gKeys = Object.keys(lvl.gems);
        let rx = barX + barW - 14;
        ctx.font = `800 12px ${FONT_FAMILY}`;
        ctx.textAlign = 'right';
        for (let i = gKeys.length - 1; i >= 0; i--) {
          const gk = gKeys[i];
          const cntTxt = `${lvl.gems[gk]}`;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(cntTxt, rx, barY + bubbleH / 2 + 0.5);
          rx -= cntTxt.length * 7.5 + 10;
          drawGemIcon(ctx, rx, barY + bubbleH / 2, 6.2, gk);
          rx -= 13;
        }
      }
    }
    ctx.restore();
  }
}

/**
 * 绘制 96 块半身轮廓立体拼图网格（已解锁呈莫奈原色立体块，下一批暖金呼吸提示，未解锁呈带编号深蓝暗块）
 */
function drawMonetContourGrid(ctx, gx, gy, cellSize, unlockedPieces, opts) {
  const o = opts || {};
  const unlocked = Math.max(0, Math.min(MONET_PUZZLE_TOTAL, Math.round(unlockedPieces)));
  const nextBatchEnd = Math.min(MONET_PUZZLE_TOTAL, unlocked + 8);
  const time = o.time || 0;
  const fullColor = !!o.fullColor;
  const showNumbers = o.showNumbers !== false && cellSize >= 16;
  const flip = o.morphFlip !== undefined ? o.morphFlip : 1;
  const pad = Math.max(0.8, cellSize * 0.055);
  const sz = Math.max(2, cellSize - pad * 2);
  const bevel = Math.max(1.8, sz * 0.16);

  ctx.save();
  for (let i = 0; i < MONET_CONTOUR_CELLS.length; i++) {
    const cell = MONET_CONTOUR_CELLS[i];
    const x = gx + cell.c * cellSize + pad;
    const y = gy + cell.r * cellSize + pad;
    const isUnlocked = fullColor || cell.seq <= unlocked;
    const isNext = !fullColor && !isUnlocked && cell.seq <= nextBatchEnd;

    // 翻转过渡时按行列波纹错峰展开
    let scaleX = 1;
    if (flip < 0.99) {
      const waveDelay = ((MONET_CONTOUR_ROWS - 1 - cell.r) * 0.035 + cell.c * 0.018);
      const local = Math.max(0, Math.min(1, (flip - waveDelay) / 0.45));
      scaleX = 0.15 + 0.85 * local;
    }

    ctx.save();
    if (scaleX < 0.995) {
      ctx.translate(x + sz / 2, y + sz / 2);
      ctx.scale(scaleX, 1);
      ctx.translate(-(x + sz / 2), -(y + sz / 2));
    }

    if (isUnlocked) {
      // 立体倒角莫奈原色方块 + 斜向微光扫过
      ctx.fillStyle = cell.color;
      ctx.fillRect(x, y, sz, sz);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x, y, sz, bevel);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, y, bevel, sz);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + sz - bevel, sz, bevel);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(x + sz - bevel, y, bevel, sz);

      const wave = Math.sin(time * 2.2 - (cell.r + cell.c) * 0.42);
      if (wave > 0.78) {
        ctx.fillStyle = 'rgba(255,255,235,0.34)';
        ctx.fillRect(x + bevel, y + bevel, sz - bevel * 2, (sz - bevel * 2) * 0.45);
      }
    } else if (isNext) {
      // 下一关待点亮的 8 块拼图：金色呼吸提示框
      const pulse = 0.45 + 0.55 * Math.sin(time * 4.2 + cell.seq * 0.45);
      ctx.fillStyle = '#243A78';
      ctx.fillRect(x, y, sz, sz);
      ctx.fillStyle = cell.color;
      ctx.globalAlpha = 0.28 + 0.16 * pulse;
      ctx.fillRect(x + 1, y + 1, sz - 2, sz - 2);
      ctx.globalAlpha = 0.65 + 0.35 * pulse;
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(x + 0.6, y + 0.6, sz - 1.2, sz - 1.2);
      ctx.globalAlpha = 1;
      if (showNumbers) {
        ctx.font = `800 ${Math.max(8, Math.floor(cellSize * 0.38))}px ${FONT_FAMILY}`;
        ctx.fillStyle = '#FFF2A6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${cell.seq}`, x + sz / 2, y + sz / 2 + 0.5);
      }
    } else {
      // 未解锁深蓝立体暗块 + 淡雅编号（严格复刻原版深蓝 3D 编号拼图轮廓）
      ctx.fillStyle = '#233568';
      ctx.fillRect(x, y, sz, sz);
      ctx.fillStyle = 'rgba(130, 168, 240, 0.14)';
      ctx.fillRect(x, y, sz, bevel);
      ctx.fillStyle = 'rgba(10, 18, 46, 0.34)';
      ctx.fillRect(x, y + sz - bevel, sz, bevel);
      ctx.strokeStyle = 'rgba(16, 26, 62, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.4, y + 0.4, sz - 0.8, sz - 0.8);
      if (showNumbers) {
        ctx.font = `700 ${Math.max(8, Math.floor(cellSize * 0.38))}px ${FONT_FAMILY}`;
        ctx.fillStyle = 'rgba(138, 164, 224, 0.56)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${cell.seq}`, x + sz / 2, y + sz / 2 + 0.5);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

module.exports = {
  MONET_PUZZLE_ROWS,
  MONET_PUZZLE_COLS,
  MONET_PUZZLE_TOTAL,
  MONET_PUZZLE_96,
  MONET_CONTOUR_COLS,
  MONET_CONTOUR_ROWS,
  MONET_CONTOUR_MASK,
  MONET_CONTOUR_CELLS,
  getMonetAssetUrl,
  ensureMonetImage,
  isMonetImageReady,
  drawMonetMosaicGrid,
  drawMonetContourGrid,
  drawMonetHeroStage,
  drawTrophyCrest,
  drawMonetChapterArtwork,
  drawMonetPuzzleCard,
};
