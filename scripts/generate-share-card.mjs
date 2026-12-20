#!/usr/bin/env node
/**
 * 生成《方块爆破大师》微信 5:4 转发分享封面图 (500x400 JPEG, <= 40 KB)
 * - 纯中文零英文字母，直接复用游戏内 drawTiles.js 3D 斜切糖果方块、多面体宝石、4角星芒与中文3D标志
 * - 输出：wechat-minigame/assets/share-card.jpg
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const OUT_JPG = path.join(ROOT, "wechat-minigame/assets/share-card.jpg");
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

const RENDER_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #0d142c; width: 500px; height: 400px; overflow: hidden; }
  canvas { display: block; width: 500px; height: 400px; }
</style>
</head>
<body>
<canvas id="c" width="1000" height="800"></canvas>
<script>
(function () {
  const cache = {};
  function resolvePath(baseDir, req) {
    const parts = (baseDir + '/' + req).split('/');
    const stack = [];
    for (const p of parts) {
      if (!p || p === '.') continue;
      if (p === '..') stack.pop();
      else stack.push(p);
    }
    let full = stack.join('/');
    if (!full.endsWith('.js')) full += '.js';
    return full;
  }
  function loadModule(absPath) {
    if (cache[absPath]) return cache[absPath].exports;
    const xhr = new XMLHttpRequest();
    xhr.open('GET', '/' + absPath, false);
    xhr.send(null);
    if (xhr.status < 200 || xhr.status >= 300) throw new Error('Load failed: ' + absPath);
    const mod = { exports: {} };
    cache[absPath] = mod;
    const dir = absPath.substring(0, absPath.lastIndexOf('/'));
    const localRequire = (rel) => loadModule(resolvePath(dir, rel));
    const fn = new Function('require', 'module', 'exports', xhr.responseText);
    fn(localRequire, mod, mod.exports);
    return mod.exports;
  }

  const {
    drawBeveledTile,
    drawGemIcon,
    drawStar4,
    drawRoundedRect,
    drawChineseLogo,
    draw3DButton,
    FONT_FAMILY,
  } = loadModule('wechat-minigame/src/render/drawTiles.js');

  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2); // 2x retina -> 500x400 logical

  const W = 500;
  const H = 400;

  // 1. 深邃皇家靛蓝渐变底 + 中心耀眼金暖光晕
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2E49A6');
  bg.addColorStop(0.5, '#1D2F7A');
  bg.addColorStop(1, '#121D4F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(355, 200, 15, 355, 200, 210);
  glow.addColorStop(0, 'rgba(255, 215, 92, 0.34)');
  glow.addColorStop(0.52, 'rgba(92, 235, 255, 0.14)');
  glow.addColorStop(1, 'rgba(20, 32, 85, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const leftGlow = ctx.createRadialGradient(135, 135, 12, 135, 135, 190);
  leftGlow.addColorStop(0, 'rgba(255, 185, 64, 0.24)');
  leftGlow.addColorStop(1, 'rgba(255, 185, 64, 0)');
  ctx.fillStyle = leftGlow;
  ctx.fillRect(0, 0, W, H);

  // 装饰性柔光射线背景（右上角聚光氛围）
  ctx.save();
  ctx.translate(355, 195);
  for (let i = 0; i < 16; i++) {
    const a0 = (Math.PI * 2 * i) / 16;
    const a1 = a0 + Math.PI / 26;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(255,224,112,0.04)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 280, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 2. 右侧微倾斜 6x6 立体棋盘特写（展示真实十字连爆预消流光 + 宝石 + 12射线星芒）
  ctx.save();
  ctx.translate(356, 206);
  ctx.rotate(0.055);
  const gridN = 6;
  const cell = 33;
  const bw = gridN * cell;
  const bx = -bw / 2;
  const by = -bw / 2;

  // 棋盘底投影 + 立体外框
  ctx.fillStyle = 'rgba(5, 10, 30, 0.48)';
  drawRoundedRect(ctx, bx - 10, by - 4, bw + 20, bw + 20, 16);
  ctx.fill();
  ctx.fillStyle = '#25397E';
  drawRoundedRect(ctx, bx - 9, by - 9, bw + 18, bw + 18, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 122, 0.65)';
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, bx - 8, by - 8, bw + 16, bw + 16, 14);
  ctx.stroke();

  ctx.fillStyle = '#121D47';
  drawRoundedRect(ctx, bx, by, bw, bw, 9);
  ctx.fill();

  for (let r = 0; r < gridN; r++) {
    for (let c = 0; c < gridN; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#182659' : '#1E2E68';
      ctx.fillRect(bx + c * cell + 1, by + r * cell + 1, cell - 2, cell - 2);
    }
  }

  // 棋盘上的彩色糖果方块（第 2 行与第 3 列呈黄金十字连爆流光！）
  const sampleGrid = [
    ['cyan',   null,     null,     'orange', null,     'purple'],
    ['blue',   'green',  null,     'orange', 'red',    'purple'],
    ['orange', 'orange', 'orange', 'orange', 'orange', 'orange'],
    [null,     'yellow', 'green',  'orange', null,     'cyan'],
    ['red',    'red',    null,     'orange', 'blue',   'blue'],
    ['purple', null,     'green',  'orange', 'yellow', null],
  ];
  const gemMap = {
    '2,1': 'diamond',
    '2,4': 'amber',
    '4,3': 'emerald',
    '1,3': 'diamond',
  };

  for (let r = 0; r < gridN; r++) {
    for (let c = 0; c < gridN; c++) {
      const col = sampleGrid[r][c];
      if (!col) continue;
      const inRow = r === 2;
      const inCol = c === 3;
      const isCross = inRow && inCol;
      const willClear = inRow || inCol;
      drawBeveledTile(ctx, bx + c * cell, by + r * cell, cell, col, {
        glow: willClear,
        glowPulse: 0.9,
        crossGlow: isCross,
        glossProgress: isCross ? 0.45 : undefined,
      });
      const gk = gemMap[r + ',' + c];
      if (gk) {
        drawGemIcon(ctx, bx + (c + 0.5) * cell, by + (r + 0.5) * cell, cell * 0.34, gk);
      }
    }
  }

  // 十字预消霓虹外晕
  const ry = by + 2 * cell;
  ctx.strokeStyle = 'rgba(255, 228, 122, 0.32)';
  ctx.lineWidth = 10;
  drawRoundedRect(ctx, bx - 2, ry - 2, bw + 4, cell + 4, 7);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, bx + 0.5, ry + 0.5, bw - 1, cell - 1, 5);
  ctx.stroke();

  const cxCol = bx + 3 * cell;
  ctx.strokeStyle = 'rgba(255, 228, 122, 0.32)';
  ctx.lineWidth = 10;
  drawRoundedRect(ctx, cxCol - 2, by - 2, cell + 4, bw + 4, 7);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, cxCol + 0.5, by + 0.5, cell - 1, bw - 1, 5);
  ctx.stroke();

  // 十字中心 12 射线金色大星芒
  const ix = bx + 3.5 * cell;
  const iy = by + 2.5 * cell;
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    ctx.strokeStyle = i % 2 === 0 ? '#FFFFFF' : '#FFE46B';
    ctx.lineWidth = i % 2 === 0 ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.moveTo(ix + Math.cos(a) * 10, iy + Math.sin(a) * 10);
    ctx.lineTo(ix + Math.cos(a) * (i % 2 === 0 ? 46 : 32), iy + Math.sin(a) * (i % 2 === 0 ? 46 : 32));
    ctx.stroke();
  }
  drawStar4(ctx, ix, iy, 28, '#FFE88A');
  drawStar4(ctx, ix, iy, 18, '#FFFFFF');

  // 棋盘右上角浮现大号连爆夸奖贴纸（纯中文）
  ctx.save();
  ctx.translate(bx + bw - 26, by + 16);
  ctx.rotate(-0.12);
  ctx.font = '900 22px ' + FONT_FAMILY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#4B1D52';
  ctx.strokeText('连爆全清！', 0, 0);
  const tGrad = ctx.createLinearGradient(0, -14, 0, 14);
  tGrad.addColorStop(0, '#FFFFFF');
  tGrad.addColorStop(0.45, '#FFE866');
  tGrad.addColorStop(1, '#FF8C1A');
  ctx.fillStyle = tGrad;
  ctx.fillText('连爆全清！', 0, 0);
  ctx.restore();

  ctx.restore();

  // 3. 左侧英雄主标题 + 卖点胶囊 + 立即开玩 3D 按钮（全部纯中文、居中利落、0 英文）
  // 顶部精致徽章
  ctx.save();
  ctx.fillStyle = 'rgba(255, 224, 112, 0.18)';
  drawRoundedRect(ctx, 28, 30, 178, 30, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 112, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.font = '800 13px ' + FONT_FAMILY;
  ctx.fillStyle = '#FFE88A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('超解压益智 · 莫奈画廊版', 28 + 89, 45);
  ctx.restore();

  // 复用游戏 3D 中文主副标志（方块爆破 / 大师）
  drawChineseLogo(ctx, 134, 134, 0.76);

  // 两行清爽卖点标语
  ctx.save();
  ctx.font = '800 16px ' + FONT_FAMILY;
  ctx.fillStyle = '#E8F2FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('一放就消 · 多行连爆超爽！', 134, 240);

  ctx.font = '700 13px ' + FONT_FAMILY;
  ctx.fillStyle = '#99C4FF';
  ctx.fillText('单手丝滑磁吸 · 敢来挑战高分吗？', 134, 266);
  ctx.restore();

  // 底部 3D 亮绿主行动按钮
  draw3DButton(ctx, { x: 42, y: 298, w: 184, h: 52 }, '立即开玩', {
    topColor: '#56E83E',
    bottomColor: '#22B51A',
    lipColor: '#13730E',
    fontSize: 21,
    radius: 16,
  });

  // 4. 点缀几颗零散星芒与漂浮小方块，拉满商业质感
  drawStar4(ctx, 24, 108, 9, '#FFF6A8');
  drawStar4(ctx, 232, 72, 7, '#FFFFFF');
  drawStar4(ctx, 238, 336, 8, '#7CEEFF');
  drawStar4(ctx, 474, 62, 10, '#FFE46B');
  drawStar4(ctx, 466, 354, 8, '#FFFFFF');

  // 底部微金边装饰线
  ctx.strokeStyle = 'rgba(255, 228, 128, 0.35)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 7, 7, W - 14, H - 14, 14);
  ctx.stroke();

  window.__SHARE_CARD_READY__ = true;
})();
</script>
</body>
</html>`;

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      if (cleanUrl === "/__render__.html") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(RENDER_HTML);
        return;
      }
      const rel = cleanUrl.replace(/^\/+/, "");
      const filePath = path.resolve(ROOT, rel);
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/__render__.html` });
    });
  });
}

async function main() {
  const { server, url } = await startServer();
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(CHROME_PATH) ? { executablePath: CHROME_PATH } : {}),
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 500, height: 400 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__SHARE_CARD_READY__ === true, { timeout: 10000 });
    const pngBuf = await page.screenshot({ type: "png" });
    await context.close();

    // 精准缩放到 500x400 并控制 JPEG 体积 <= 40 KB（优先高质量 86 -> 82 -> 78）
    let finalBuf = null;
    let chosenQ = 86;
    for (const q of [86, 82, 78, 74, 70]) {
      const buf = await sharp(pngBuf)
        .resize(500, 400, { kernel: sharp.kernel.lanczos3 })
        .jpeg({ quality: q, mozjpeg: true, chromaSubsampling: "4:2:0" })
        .toBuffer();
      if (buf.length <= 40 * 1024) {
        finalBuf = buf;
        chosenQ = q;
        break;
      }
      finalBuf = buf;
      chosenQ = q;
    }

    fs.mkdirSync(path.dirname(OUT_JPG), { recursive: true });
    fs.writeFileSync(OUT_JPG, finalBuf);
    const meta = await sharp(finalBuf).metadata();
    console.log(
      JSON.stringify({
        path: OUT_JPG,
        width: meta.width,
        height: meta.height,
        bytes: finalBuf.length,
        kb: Number((finalBuf.length / 1024).toFixed(2)),
        quality: chosenQ,
      }, null, 2)
    );
    if (meta.width !== 500 || meta.height !== 400) {
      throw new Error(`Unexpected dimensions: ${meta.width}x${meta.height}`);
    }
    if (finalBuf.length > 40 * 1024) {
      throw new Error(`Share card exceeds 40 KB: ${finalBuf.length} bytes`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[generate-share-card FAILED]", err);
  process.exit(1);
});
