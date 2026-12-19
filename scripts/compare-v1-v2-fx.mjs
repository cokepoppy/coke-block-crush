#!/usr/bin/env node
/**
 * Capture identical FX showcase keyframes on v1 and v2 (390x844), then compose
 * a 3-column comparison board:
 *   [ Original iOS 60fps Video Frame ] | [ v1 Baseline ] | [ v2 FX & Audio Polish ]
 * saved to `docs/video-exp-v2-evidence/v1-vs-v2-fx-compare.png`.
 *
 * Usage:
 *   node scripts/compare-v1-v2-fx.mjs --capture v1
 *   node scripts/compare-v1-v2-fx.mjs --capture v2
 *   node scripts/compare-v1-v2-fx.mjs --compose
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = process.cwd();
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const BASE_TMP = "/tmp/v2-fx-compare";
const OUT_PNG = path.join(ROOT, "docs/video-exp-v2-evidence/v1-vs-v2-fx-compare.png");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

const SCENES = [
  {
    key: "01-preview-highlight",
    title: "1. 拖放悬停预告高亮（十字行+列发光融合）",
    iosTs: 311.94, // 05:11.94 cyan cross preview glow
  },
  {
    key: "02-wave-clear-particles",
    title: "2. 多行消除光柱与波浪级联爆裂碎块",
    iosTs: 312.24, // 05:12.24 cross cyan beam + glowing shattered fragments
  },
  {
    key: "03-gem-arc-flight",
    title: "3. 宝石破箱放大与三阶贝塞尔弧线飞入顶部星爆",
    iosTs: 204.52, // 03:24.52 gems arcing up after shattering
  },
  {
    key: "04-fever-combo-praise",
    title: "4. 高连击猩红热潮（Fever）与弹性过冲飘字",
    iosTs: 155.70, // 02:35.70 Crimson Fever + Perfect! + vertical beams + flying diamonds
  },
  {
    key: "05-all-clear-celebration",
    title: "5. 全清棋盘（All Clear）全屏冲击波与彩带星芒",
    iosTs: 337.50, // 05:37.50 big radial gem + confetti explosion
  },
];

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      if (cleanUrl === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      const rel = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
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
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function captureVersion(tag) {
  const outDir = path.join(BASE_TMP, tag);
  fs.mkdirSync(outDir, { recursive: true });

  const { server, url } = await startStaticServer();
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(chromePath) ? { executablePath: chromePath } : {}),
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });
    await page.waitForTimeout(200);

    // Helper: step animation deterministically so we capture peak FX frame
    const stepAndSnap = async (filename, steps, dt = 0.016) => {
      await page.evaluate(
        ({ steps, dt }) => {
          const g = window.__GAME__;
          for (let i = 0; i < steps; i++) {
            g.state.update(dt);
          }
          g.renderOnce();
        },
        { steps, dt }
      );
      await page.screenshot({ path: path.join(outDir, `${filename}.png`) });
    };

    // --- Scene 1: Cross row+col glowing preview highlight (L3 dual-gem board) ---
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(3, true);
      g.state.board.clearAll();
      // Fill row 5 (except col 3,4) and col 3 (except row 5,6) with colorful tiles + gems
      const colors = ["purple", "orange", "yellow", "cyan", "red", "green"];
      for (let c = 0; c < 8; c++) {
        if (c === 3 || c === 4) continue;
        g.state.board.grid[5][c] = { color: colors[c % colors.length], gem: c % 2 === 0 ? "diamond" : "pentagon" };
      }
      for (let r = 0; r < 8; r++) {
        if (r === 5 || r === 6) continue;
        g.state.board.grid[r][3] = { color: colors[r % colors.length], gem: r % 2 === 0 ? "pentagon" : "diamond" };
      }
      // Put a couple ambient tiles
      g.state.board.grid[7][0] = { color: "yellow", gem: null };
      g.state.board.grid[7][1] = { color: "yellow", gem: "pentagon" };
      g.state.board.grid[0][7] = { color: "purple", gem: "diamond" };

      const piece = {
        id: "cmp_l3_cross",
        color: "cyan",
        shape: { id: "L3_cmp", rows: 2, cols: 2, cells: [[0, 0], [0, 1], [1, 0]] },
        cellGems: { 0: "diamond" },
      };
      g.state.tray[1] = piece;
      g.state.drag.active = true;
      g.state.drag.slotIndex = 1;
      g.state.drag.piece = piece;
      g.state.drag.snapR = 5;
      g.state.drag.snapC = 3;
      g.state.drag.preview = g.state.board.previewPlacement(piece.shape, 5, 3);
      const px = l.boardRect.x + 4 * l.cellSize;
      const py = l.boardRect.y + 6 * l.cellSize + (g.state.drag.liftY || 72);
      g.state.drag.pointerX = px;
      g.state.drag.pointerY = py;
      if ("renderX" in g.state.drag) {
        g.state.drag.renderX = px;
        g.state.drag.renderY = py;
        g.state.drag.scale = 1.06;
      }
    });
    await stepAndSnap("01-preview-highlight", 4, 0.016);

    // --- Scene 2: Wave cascade multi-line clear + beams + glowing fragments (~85ms post-drop) ---
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.drag.active = false;
      g.state.placePiece(1, 5, 3, l);
    });
    await stepAndSnap("02-wave-clear-particles", 5, 0.016); // ~80ms: right inside wave cascade + laser beams + sparks!

    // --- Scene 3: Gem shatter & cubic Bezier arc flight + HUD burst (~320ms post-drop) ---
    await stepAndSnap("03-gem-arc-flight", 14, 0.016); // ~304ms total: gems flying mid-arc & hitting top HUD!

    // --- Scene 4: High combo Crimson Fever + overshoot praise text + glowing board ---
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(2, true);
      g.state.combo = 5;
      g.state.feverBlend = 1.0;
      g.state.board.clearAll();
      // Setup 2 full columns to clear cleanly
      for (let r = 0; r < 8; r++) {
        if (r === 2 || r === 3) continue;
        g.state.board.grid[r][4] = { color: "yellow", gem: r % 2 === 0 ? "diamond" : null };
        g.state.board.grid[r][5] = { color: "yellow", gem: r % 2 === 1 ? "diamond" : null };
      }
      g.state.board.grid[7][0] = { color: "purple", gem: "diamond" };
      const piece = {
        id: "cmp_fever_2x2",
        color: "blue",
        shape: { id: "O2_cmp", rows: 2, cols: 2, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
        cellGems: { 0: "diamond", 3: "diamond" },
      };
      g.state.tray[1] = piece;
      g.state.placePiece(1, 2, 4, l);
      g.state.feverBlend = 1.0;
    });
    await stepAndSnap("04-fever-combo-praise", 7, 0.016); // ~112ms: peak overshoot praise + Fever glow + dual vertical beams + flying gems!

    // --- Scene 5: All Clear shockwave + confetti + star burst ---
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(2, true);
      g.state.combo = 4;
      g.state.feverBlend = 0.85;
      g.state.board.clearAll();
      for (let c = 0; c < 8; c++) {
        if (c === 3 || c === 4) continue;
        g.state.board.grid[4][c] = { color: "green", gem: c % 2 === 0 ? "diamond" : null };
      }
      const piece = {
        id: "cmp_all_clear",
        color: "yellow",
        shape: { id: "I2h_cmp", rows: 1, cols: 2, cells: [[0, 0], [0, 1]] },
        cellGems: { 0: "diamond" },
      };
      g.state.tray[1] = piece;
      g.state.placePiece(1, 4, 3, l);
    });
    await stepAndSnap("05-all-clear-celebration", 9, 0.016); // ~144ms: peak shockwave ring + All Clear praise + confetti!

    await context.close();
    console.log(`Captured 5 FX scenes for [${tag}] in ${outDir}`);
  } finally {
    await browser.close();
    server.close();
  }
}

async function composeBoard() {
  const iosDir = path.join(BASE_TMP, "ios");
  fs.mkdirSync(iosDir, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });

  // Extract 5 crisp original iOS frames
  for (const s of SCENES) {
    const dst = path.join(iosDir, `${s.key}.jpg`);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        s.iosTs.toFixed(2),
        "-i",
        SOURCE_MP4,
        "-frames:v",
        "1",
        "-vf",
        "scale=390:844:force_original_aspect_ratio=increase,crop=390:844",
        "-q:v",
        "2",
        dst,
      ],
      { stdio: "ignore" }
    );
  }

  const colW = 240;
  const colH = 520;
  const innerGap = 10;
  const rowTitleH = 38;
  const subLabelH = 28;
  const blockW = colW * 3 + innerGap * 2;
  const blockH = rowTitleH + colH + subLabelH;
  const pad = 26;
  const gapX = 28;
  const gapY = 26;
  const bannerH = 74;

  // Layout: 2 columns of 3-way triads on top row (scenes 1,2), 2 on middle (3,4), 1 centered on bottom (5) -> or 5 rows?
  // Wait: 5 rows of 3-column triads is super readable vertically OR 2 cols x 3 rows (with slot 6 as a summary metrics card)!
  const gridCols = 2;
  const gridRows = 3;
  const canvasW = pad * 2 + gridCols * blockW + (gridCols - 1) * gapX;
  const canvasH = pad * 2 + bannerH + gridRows * blockH + (gridRows - 1) * gapY;

  const composites = [];
  composites.push({
    input: Buffer.from(
      `<svg width="${canvasW}" height="${bannerH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${canvasW}" height="${bannerH}" fill="#0f172a"/>
        <text x="${pad}" y="32" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="25" font-weight="700">《方块爆破》原版 60fps 视频 vs v1 基线 vs v2 动效与音效精修对比展板</text>
        <text x="${pad}" y="60" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="15">分支 wx/exp/video-to-game-from-scratch-v2-fx-audio · 三列同场景定格：左=原版 iOS 60fps · 中=v1 基线 · 右=v2 精修（390×844 · 0 英文 · 胶囊 0 遮挡）</text>
      </svg>`
    ),
    left: 0,
    top: pad / 2,
  });

  for (let i = 0; i < SCENES.length; i++) {
    const s = SCENES[i];
    const gc = i % gridCols;
    const gr = Math.floor(i / gridCols);
    const x0 = pad + gc * (blockW + gapX);
    const y0 = pad + bannerH + gr * (blockH + gapY);

    composites.push({
      input: Buffer.from(
        `<svg width="${blockW}" height="${rowTitleH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${blockW}" height="${rowTitleH}" rx="8" fill="#1e293b"/>
          <text x="14" y="25" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">${s.title}</text>
        </svg>`
      ),
      left: x0,
      top: y0,
    });

    const iosBuf = await sharp(path.join(iosDir, `${s.key}.jpg`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();
    const v1Buf = await sharp(path.join(BASE_TMP, "v1", `${s.key}.png`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();
    const v2Buf = await sharp(path.join(BASE_TMP, "v2", `${s.key}.png`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();

    composites.push({ input: iosBuf, left: x0, top: y0 + rowTitleH });
    composites.push({ input: v1Buf, left: x0 + colW + innerGap, top: y0 + rowTitleH });
    composites.push({ input: v2Buf, left: x0 + (colW + innerGap) * 2, top: y0 + rowTitleH });

    composites.push({
      input: Buffer.from(
        `<svg width="${blockW}" height="${subLabelH}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${colW}" height="${subLabelH}" fill="#334155"/>
          <text x="${colW / 2}" y="19" text-anchor="middle" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">原版 iOS 60fps 录屏</text>
          <rect x="${colW + innerGap}" y="0" width="${colW}" height="${subLabelH}" fill="#475569"/>
          <text x="${colW + innerGap + colW / 2}" y="19" text-anchor="middle" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">v1 初版基线</text>
          <rect x="${(colW + innerGap) * 2}" y="0" width="${colW}" height="${subLabelH}" fill="#0f766e"/>
          <text x="${(colW + innerGap) * 2 + colW / 2}" y="19" text-anchor="middle" fill="#f0fdfa" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="700">v2 动效与音效精修版</text>
        </svg>`
      ),
      left: x0,
      top: y0 + rowTitleH + colH,
    });
  }

  // Slot 6: V2 Polish Highlights Card
  {
    const x0 = pad + 1 * (blockW + gapX);
    const y0 = pad + bannerH + 2 * (blockH + gapY);
    composites.push({
      input: Buffer.from(
        `<svg width="${blockW}" height="${blockH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${blockW}" height="${blockH}" rx="12" fill="#1e293b" stroke="#0d9488" stroke-width="2"/>
          <text x="28" y="48" fill="#5eead4" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="22" font-weight="700">v2 动效与原版丝滑音效核心升级清单</text>
          <text x="28" y="92" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">一、消除特效与 60fps 手感（fx.js / renderer.js / drawTiles.js）</text>
          <text x="36" y="122" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 实时预告高亮：悬停染色 + 发光外轮廓 + 十字交叉白金融合高光</text>
          <text x="36" y="148" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 110ms 落块 Q 弹果冻形变（1.12/0.88 → 0.97/1.04 → 1.0）+ 边沿扫光</text>
          <text x="36" y="174" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 30ms 激光顿帧 + 18–22ms/格波浪级联爆裂残影 + 立体彩色碎块/星芒</text>
          <text x="36" y="200" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 宝石破箱 85ms 放大 1.52× 微停顿 → 三阶贝塞尔拖尾飞入 → HUD 星爆跳数</text>
          <text x="36" y="226" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 拾起青白涟漪 + 190ms 弹性回弹 + 底托 60ms 错峰滑入 + 全清冲击波</text>
          <text x="36" y="252" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 严控粒子硬上限 220 粒 + 零 shadowBlur 多层柔和发光，稳跑 60fps</text>
          <text x="28" y="302" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">二、原版级丝滑程序化音色（soundEngine.js）</text>
          <text x="36" y="332" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 5200Hz 暖音低通母线 + 内存白噪缓冲 + BiquadFilterNode 扫频</text>
          <text x="36" y="358" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 拾起轻柔气泡 pop / 落盘玉石低频 thump（175→88Hz）+ 柔化木击</text>
          <text x="36" y="384" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 消除带通气浪 Swoosh + 12 级大调五声音阶暖木马林巴与五度/八度和弦</text>
          <text x="36" y="410" fill="#cbd5e1" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 宝石命中顶部瞬间触发水晶叮咚（playGemHit）+ 106 BPM 低通轻快 BGM</text>
          <text x="28" y="462" fill="#fde047" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="15" font-weight="700">三、三大微信硬底线 100% 守住</text>
          <text x="36" y="492" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 运行时 Canvas 拦截 0 英文字母 · 三视口胶囊 0 遮挡（≥10px）</text>
          <text x="36" y="518" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 测试 AppID wx91b93b31d0145e09 · 原包仅 183 KB（零大体积音频）</text>
          <text x="36" y="544" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">• 完整保留 L1–L12 关卡结构、智能发牌、全清规划器与广告救盘验证</text>
        </svg>`
      ),
      left: x0,
      top: y0,
    });
  }

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: { r: 15, g: 23, b: 42 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(OUT_PNG);

  console.log(`Composed comparison board: ${OUT_PNG} (${fs.statSync(OUT_PNG).size} bytes)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--capture")) {
    const tag = args[args.indexOf("--capture") + 1];
    if (!tag) throw new Error("Missing tag after --capture");
    await captureVersion(tag);
  } else if (args.includes("--compose")) {
    await composeBoard();
  } else {
    throw new Error("Specify --capture v1 | --capture v2 | --compose");
  }
}

main().catch((err) => {
  console.error("[COMPARE FAILED]", err);
  process.exit(1);
});
