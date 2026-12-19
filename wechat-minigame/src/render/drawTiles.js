'use strict';

const { PALETTE } = require('../config/palette');
const STRINGS = require('../config/strings');

const FONT_FAMILY = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * 绘制视频原版 4 梯形斜切 3D 立体方块
 */
function drawBeveledTile(ctx, x, y, size, colorKey, opts) {
  const pal = PALETTE.tiles[colorKey] || PALETTE.tiles.green;
  const pad = (opts && opts.pad !== undefined) ? opts.pad : 1.2;
  const tx = x + pad;
  const ty = y + pad;
  const s = size - pad * 2;
  const b = Math.max(3, s * 0.16); // 斜切边宽

  ctx.save();
  if (opts && opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  // 外层主底色
  ctx.fillStyle = pal.base;
  ctx.fillRect(tx, ty, s, s);

  // 顶部亮斜切梯形
  ctx.fillStyle = pal.top;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + s, ty);
  ctx.lineTo(tx + s - b, ty + b);
  ctx.lineTo(tx + b, ty + b);
  ctx.closePath();
  ctx.fill();

  // 左侧次亮斜切梯形
  ctx.fillStyle = pal.left;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + b, ty + b);
  ctx.lineTo(tx + b, ty + s - b);
  ctx.lineTo(tx, ty + s);
  ctx.closePath();
  ctx.fill();

  // 右侧暗斜切梯形
  ctx.fillStyle = pal.right;
  ctx.beginPath();
  ctx.moveTo(tx + s, ty);
  ctx.lineTo(tx + s, ty + s);
  ctx.lineTo(tx + s - b, ty + s - b);
  ctx.lineTo(tx + s - b, ty + b);
  ctx.closePath();
  ctx.fill();

  // 底部深暗斜切梯形
  ctx.fillStyle = pal.bottom;
  ctx.beginPath();
  ctx.moveTo(tx, ty + s);
  ctx.lineTo(tx + b, ty + s - b);
  ctx.lineTo(tx + s - b, ty + s - b);
  ctx.lineTo(tx + s, ty + s);
  ctx.closePath();
  ctx.fill();

  // 内面柔和光泽
  const innerS = s - b * 2;
  const grad = ctx.createLinearGradient(tx + b, ty + b, tx + b, ty + b + innerS);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.03)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(tx + b, ty + b, innerS, innerS);

  // 可选高亮发光外框（预览即将消除整行/列时使用）
  if (opts && opts.glow) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 1, ty + 1, s - 2, s - 2);
  }

  ctx.restore();
}

/**
 * 绘制立体多面体宝石图标（蓝钻 / 琥珀五边形 / 翠星）
 */
function drawGemIcon(ctx, cx, cy, r, gemType) {
  const pal = PALETTE.gems[gemType] || PALETTE.gems.diamond;
  ctx.save();
  ctx.translate(cx, cy);

  if (gemType === 'amber') {
    // 琥珀五边形晶体（视频 L3）
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 5;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 5; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = pal.mid;
    ctx.fill();
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.stroke();

    // 上半亮切面
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(0, 0);
    ctx.lineTo(pts[4][0], pts[4][1]);
    ctx.closePath();
    ctx.fillStyle = pal.light;
    ctx.fill();

    // 下半暗切面
    ctx.beginPath();
    ctx.moveTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = pal.dark;
    ctx.fill();
  } else if (gemType === 'emerald') {
    // 翠星六角晶石（视频 L4+ 三宝石）
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = pal.mid;
    ctx.fill();
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(0, 0);
    ctx.lineTo(pts[5][0], pts[5][1]);
    ctx.closePath();
    ctx.fillStyle = pal.light;
    ctx.fill();
  } else {
    // 蓝钻菱形晶体（视频 L2 / L3）
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.92, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.92, 0);
    ctx.closePath();
    ctx.fillStyle = pal.mid;
    ctx.fill();
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.stroke();

    // 左上高光切面
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.92);
    ctx.lineTo(0, 0);
    ctx.lineTo(-r * 0.84, 0);
    ctx.closePath();
    ctx.fillStyle = pal.light;
    ctx.fill();

    // 右下深蓝切面
    ctx.beginPath();
    ctx.moveTo(r * 0.84, 0);
    ctx.lineTo(0, r * 0.92);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = pal.dark;
    ctx.fill();
  }

  // 中心星点高光
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(-r * 0.22, -r * 0.25, Math.max(1.5, r * 0.14), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 绘制内嵌宝石的古铜金金属框立体方块（视频 L2–L4 原版材质）
 */
function drawEmbeddedGemTile(ctx, x, y, size, colorKey, gemType, opts) {
  const gf = PALETTE.gemFrame;
  const pad = (opts && opts.pad !== undefined) ? opts.pad : 1.2;
  const tx = x + pad;
  const ty = y + pad;
  const s = size - pad * 2;
  const b = Math.max(3, s * 0.17);

  ctx.save();
  if (opts && opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  ctx.fillStyle = gf.base;
  ctx.fillRect(tx, ty, s, s);

  ctx.fillStyle = gf.top;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + s, ty);
  ctx.lineTo(tx + s - b, ty + b);
  ctx.lineTo(tx + b, ty + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = gf.left;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + b, ty + b);
  ctx.lineTo(tx + b, ty + s - b);
  ctx.lineTo(tx, ty + s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = gf.right;
  ctx.beginPath();
  ctx.moveTo(tx + s, ty);
  ctx.lineTo(tx + s, ty + s);
  ctx.lineTo(tx + s - b, ty + s - b);
  ctx.lineTo(tx + s - b, ty + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = gf.bottom;
  ctx.beginPath();
  ctx.moveTo(tx, ty + s);
  ctx.lineTo(tx + b, ty + s - b);
  ctx.lineTo(tx + s - b, ty + s - b);
  ctx.lineTo(tx + s, ty + s);
  ctx.closePath();
  ctx.fill();

  // 内槽深底 + 宝石
  ctx.fillStyle = '#4A3110';
  ctx.fillRect(tx + b, ty + b, s - b * 2, s - b * 2);
  drawGemIcon(ctx, tx + s / 2, ty + s / 2, s * 0.34, gemType);

  if (opts && opts.glow) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 1, ty + 1, s - 2, s - 2);
  }

  ctx.restore();
}

function drawTileCell(ctx, x, y, size, cell, opts) {
  if (!cell) return;
  if (cell.gem) {
    drawEmbeddedGemTile(ctx, x, y, size, cell.color, cell.gem, opts);
  } else {
    drawBeveledTile(ctx, x, y, size, cell.color, opts);
  }
}

/**
 * 绘制 3D 质感圆角按钮（带底部厚边、顶部高光与可选倒计时徽章）
 */
function draw3DButton(ctx, rect, label, opts) {
  const o = opts || {};
  const topColor = o.topColor || '#FFA826';
  const bottomColor = o.bottomColor || '#E06810';
  const lipColor = o.lipColor || '#9E4206';
  const textColor = o.textColor || '#FFFFFF';
  const radius = o.radius || 16;
  const fontSize = o.fontSize || 22;

  ctx.save();
  // 底部投影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  drawRoundedRect(ctx, rect.x, rect.y + 6, rect.w, rect.h, radius);
  ctx.fill();

  // 底部 3D 厚度边
  ctx.fillStyle = lipColor;
  drawRoundedRect(ctx, rect.x, rect.y + 4, rect.w, rect.h, radius);
  ctx.fill();

  // 主渐变面
  const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();

  // 顶部柔和高光
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  drawRoundedRect(ctx, rect.x + 6, rect.y + 4, rect.w - 12, rect.h * 0.36, radius * 0.6);
  ctx.fill();

  // 边框微描边
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, radius);
  ctx.stroke();

  // 文本
  ctx.font = `900 ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 2);
  ctx.fillStyle = textColor;
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);

  // 可选右上角活动倒计时徽章（如 6天19时）
  if (o.badge) {
    const bw = 64;
    const bh = 22;
    const bx = rect.x + rect.w - bw + 6;
    const by = rect.y - 10;
    ctx.fillStyle = '#FF3B4D';
    drawRoundedRect(ctx, bx, by, bw, bh, 11);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = `700 11px ${FONT_FAMILY}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(o.badge, bx + bw / 2, by + bh / 2 + 0.5);
  }

  ctx.restore();
}

/**
 * 绘制 100% 纯简体中文 3D 彩色主标题「方块爆破」+ 皇冠 +「益智消除」副标
 */
function drawChineseLogo(ctx, cx, cy, scale) {
  const s = scale || 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  const chars = STRINGS.GAME_TITLE.split('');
  const colors = ['#FF8B1F', '#39A7FF', '#FF4557', '#FFD026'];
  const tilts = [-0.09, -0.03, 0.04, 0.08];
  const spacing = 58;
  const startX = -((chars.length - 1) * spacing) / 2;

  ctx.font = `900 54px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < chars.length; i++) {
    ctx.save();
    ctx.translate(startX + i * spacing, Math.abs(i - 1.5) * 3 - 4);
    ctx.rotate(tilts[i]);
    // 3D 深蓝厚描边阴影
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#132466';
    ctx.strokeText(chars[i], 0, 5);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1E348C';
    ctx.strokeText(chars[i], 0, 0);
    // 主色填充
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }

  // 顶部金色小皇冠（与视频主界面同款）
  ctx.save();
  ctx.translate(22, -46);
  ctx.rotate(0.12);
  ctx.fillStyle = '#FFD22E';
  ctx.strokeStyle = '#8F5700';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-18, 12);
  ctx.lineTo(-22, -8);
  ctx.lineTo(-8, 2);
  ctx.lineTo(0, -14);
  ctx.lineTo(8, 2);
  ctx.lineTo(22, -8);
  ctx.lineTo(18, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 副标题「益智消除」
  ctx.font = `900 22px ${FONT_FAMILY}`;
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#102A66';
  ctx.strokeText(STRINGS.GAME_SUBTITLE, 0, 46);
  ctx.fillStyle = '#5CEBFF';
  ctx.fillText(STRINGS.GAME_SUBTITLE, 0, 46);

  ctx.restore();
}

/**
 * 绘制戴皇冠的紫色小方块吉祥物（过场动画与里程碑飘带，零英文字母）
 */
function drawMascot(ctx, cx, cy, scale, withBalloons) {
  const s = scale || 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  if (withBalloons) {
    const bColors = ['#FF5C77', '#FFD23F', '#4AE576', '#4EC8FF'];
    const bPos = [[28, -44], [42, -32], [18, -32], [35, -18]];
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < bPos.length; i++) {
      ctx.beginPath();
      ctx.moveTo(14, 2);
      ctx.lineTo(bPos[i][0], bPos[i][1] + 9);
      ctx.stroke();
      ctx.fillStyle = bColors[i];
      ctx.beginPath();
      ctx.ellipse(bPos[i][0], bPos[i][1], 9, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 紫色圆角方块身体
  ctx.fillStyle = '#6D3CE0';
  ctx.strokeStyle = '#1E1142';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -20, -24, 40, 44, 10);
  ctx.fill();
  ctx.stroke();

  // 绿色 T 恤（印一颗金色五角星，零英文）
  ctx.fillStyle = '#2FD158';
  drawRoundedRect(ctx, -18, 2, 36, 18, 4);
  ctx.fill();
  ctx.fillStyle = '#FFE359';
  ctx.beginPath();
  ctx.arc(0, 11, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // 大眼睛
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-7, -8, 6.5, 0, Math.PI * 2);
  ctx.arc(7, -8, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1A1A2E';
  ctx.beginPath();
  ctx.arc(-6, -8, 3, 0, Math.PI * 2);
  ctx.arc(8, -8, 3, 0, Math.PI * 2);
  ctx.fill();

  // 笑脸
  ctx.strokeStyle = '#1A1A2E';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -1, 4, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // 小皇冠
  ctx.fillStyle = '#FFD22E';
  ctx.beginPath();
  ctx.moveTo(-10, -24);
  ctx.lineTo(-12, -34);
  ctx.lineTo(-4, -29);
  ctx.lineTo(0, -37);
  ctx.lineTo(4, -29);
  ctx.lineTo(12, -34);
  ctx.lineTo(10, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * 绘制冒险模式章节画作（参考视频中的艺术肖像/画框风格，纯矢量零外链）
 */
function drawChapterArtwork(ctx, cx, cy, r, unlockedRatio) {
  ctx.save();
  ctx.translate(cx, cy);

  // 外环光晕
  const ringGrad = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.18);
  ringGrad.addColorStop(0, 'rgba(92, 235, 255, 0.35)');
  ringGrad.addColorStop(1, 'rgba(92, 235, 255, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
  ctx.fill();

  // 圆形画框背景（星夜风格漩涡）
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(0, -r, 0, r);
  bgGrad.addColorStop(0, '#1B358C');
  bgGrad.addColorStop(1, '#2B6EC2');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  // 星夜微光圆环
  ctx.strokeStyle = 'rgba(255, 224, 122, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-r * 0.45, -r * 0.38, r * 0.22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#FFE07A';
  ctx.beginPath();
  ctx.arc(r * 0.48, -r * 0.42, r * 0.14, 0, Math.PI * 2);
  ctx.fill();

  // 画家衣领
  ctx.fillStyle = '#2BB5D9';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.88, r * 0.62, r * 0.42, 0, Math.PI, 0);
  ctx.fill();

  // 脸庞
  ctx.fillStyle = '#EBB986';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.08, r * 0.42, r * 0.50, 0, 0, Math.PI * 2);
  ctx.fill();

  // 标志性橘红头发与胡须
  ctx.fillStyle = '#DF5A18';
  ctx.beginPath();
  ctx.arc(0, -r * 0.12, r * 0.44, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, r * 0.26, r * 0.40, 0.08 * Math.PI, 0.92 * Math.PI);
  ctx.fill();

  // 眼睛
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(-r * 0.15, r * 0.02, r * 0.09, r * 0.055, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.15, r * 0.02, r * 0.09, r * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2B5EE6';
  ctx.beginPath();
  ctx.arc(-r * 0.14, r * 0.02, r * 0.045, 0, Math.PI * 2);
  ctx.arc(r * 0.14, r * 0.02, r * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // 温和微笑
  ctx.strokeStyle = '#9E4014';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, r * 0.28, r * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.restore();

  // 金色进度环描边
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#FFD22E';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, unlockedRatio || 0.1));
  ctx.stroke();

  ctx.restore();
}

module.exports = {
  FONT_FAMILY,
  drawRoundedRect,
  drawBeveledTile,
  drawGemIcon,
  drawEmbeddedGemTile,
  drawTileCell,
  draw3DButton,
  drawChineseLogo,
  drawMascot,
  drawChapterArtwork,
};
