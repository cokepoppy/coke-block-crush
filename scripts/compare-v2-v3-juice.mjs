#!/usr/bin/env node
/**
 * Capture identical v3 juice & multi-line showcase keyframes on v2 and v3 (390x844),
 * then compose a 3-column comparison board:
 *   [ Original iOS 60fps Video ] | [ v2 Baseline ] | [ v3 Juice + Multi-Line ]
 * saved to `docs/video-exp-v3-evidence/v2-vs-v3-juice-compare.png`.
 *
 * Usage:
 *   node scripts/compare-v2-v3-juice.mjs --capture v2
 *   node scripts/compare-v2-v3-juice.mjs --capture v3
 *   node scripts/compare-v2-v3-juice.mjs --compose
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
const BASE_TMP = "/tmp/v3-juice-compare";
const OUT_PNG = path.join(ROOT, "docs/video-exp-v3-evidence/v2-vs-v3-juice-compare.png");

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
    key: "01-color-takeover-preview",
    title: "1. 十字颜色接管预告高亮（整行+整列切为拖块主色与白金交叉爆亮）",
    iosTs: 311.94,
  },
  {
    key: "02-shatter-blast-3d-fragments",
    title: "2. 顿帧光柱扫光 + 3D 斜切彩色碎块四溅与星芒爆发",
    iosTs: 312.24,
  },
  {
    key: "03-giant-gems-80pct-sprint",
    title: "3. 超大 1.8x 晶莹宝石飞入星爆 + 纯中文「进度 80%！」冲刺金框",
    iosTs: 312.78,
  },
  {
    key: "04-fever-multiline-praise",
    title: "4. 猩红热潮（Fever）+ 巨型立体过冲赞美词与多行十字大消",
    iosTs: 155.70,
  },
  {
    key: "05-allclear-big-block-tray",
    title: "5. 全清棋盘（All Clear）终极光环彩带 + 中大块无单格发牌盘面",
    iosTs: 156.40,
  },
];

function startStaticServer(serveRoot = ROOT) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      if (cleanUrl === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      const rel = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.resolve(serveRoot, rel);
      if (!filePath.startsWith(serveRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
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

async function captureVersion(tag, serveRoot = ROOT) {
  const outDir = path.join(BASE_TMP, tag);
  fs.mkdirSync(outDir, { recursive: true });

  const { server, url } = await startStaticServer(serveRoot);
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

    const stepAndSnap = async (filename, steps, dt = 0.016) => {
      await page.evaluate(
        ({ steps, dt }) => {
          const g = window.__GAME__;
          for (let i = 0; i < steps; i++) g.state.update(dt);
          g.renderOnce();
        },
        { steps, dt }
      );
      await page.screenshot({ path: path.join(outDir, `${filename}.png`) });
    };

    // Scene 1: Cross row+col Color Takeover Preview
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(3, true);
      g.state.board.clearAll();
      const colors = ["purple", "orange", "yellow", "green", "red", "blue"];
      for (let c = 0; c < 8; c++) {
        if (c === 3 || c === 4) continue;
        g.state.board.grid[5][c] = { color: colors[c % colors.length], gem: c % 2 === 0 ? "diamond" : "pentagon" };
      }
      for (let r = 0; r < 8; r++) {
        if (r === 5 || r === 6) continue;
        g.state.board.grid[r][3] = { color: colors[r % colors.length], gem: r % 2 === 0 ? "pentagon" : "diamond" };
      }
      g.state.board.grid[7][0] = { color: "yellow", gem: null };
      g.state.board.grid[7][1] = { color: "orange", gem: "pentagon" };
      g.state.board.grid[0][7] = { color: "purple", gem: "diamond" };
      g.state.remainingGems = { diamond: 14, pentagon: 14 };

      const piece = {
        id: "cmp_l3_cross",
        color: "cyan",
        shape: { id: "L3_cmp", rows: 2, cols: 2, cells: [[0, 0], [0, 1], [1, 0]] },
        cellGems: { 0: "diamond", 1: "pentagon" },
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
      if ("visualX" in g.state.drag) {
        g.state.drag.visualX = px;
        g.state.drag.visualY = py;
      }
      if ("renderX" in g.state.drag) {
        g.state.drag.renderX = px;
        g.state.drag.renderY = py;
      }
      g.state.drag.scale = 1.06;
    });
    await stepAndSnap("01-color-takeover-preview", 4, 0.016);

    // Scene 2: Shatter blast + 3D beveled fragments (~85ms post-drop)
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.drag.active = false;
      g.state.placePiece(1, 5, 3, l);
    });
    await stepAndSnap("02-shatter-blast-3d-fragments", 5, 0.016);

    // Scene 3: Giant gems arcing + 80% Chinese sprint banner + gold frame (~240ms post-drop)
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      if (g.fx && typeof g.fx.spawnMilestoneRibbon === "function") {
        g.fx.spawnMilestoneRibbon("进度 80%！", l);
      }
      if (g.fx && "boardGoldGlow" in g.fx) g.fx.boardGoldGlow = 1.0;
    });
    await stepAndSnap("03-giant-gems-80pct-sprint", 10, 0.016);

    // Scene 4: Crimson Fever + Giant 3D overshoot praise + multi-line blast
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(2, true);
      g.state.combo = 6;
      g.state.feverBlend = 1.0;
      g.state.board.clearAll();
      for (let r = 0; r < 8; r++) {
        if (r === 2 || r === 3 || r === 4) continue;
        g.state.board.grid[r][3] = { color: "yellow", gem: r % 2 === 0 ? "diamond" : null };
        g.state.board.grid[r][4] = { color: "orange", gem: r % 2 === 1 ? "diamond" : null };
        g.state.board.grid[r][5] = { color: "purple", gem: r % 3 === 0 ? "diamond" : null };
      }
      const bigPiece = {
        id: "cmp_sq3",
        color: "red",
        shape: {
          id: "sq3",
          rows: 3,
          cols: 3,
          cells: [[0,0],[0,1],[0,2],[1,0],[1,1],[1,2],[2,0],[2,1],[2,2]],
        },
        cellGems: { 4: "diamond" },
      };
      g.state.tray[0] = bigPiece;
      g.state.placePiece(0, 2, 3, l);
    });
    await stepAndSnap("04-fever-multiline-praise", 7, 0.016);

    // Scene 5: All Clear shockwave + confetti + real dealt big/medium tray
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(2, true);
      g.state.remainingGems = { diamond: 30 };
      g.state.combo = 4;
      g.state.feverBlend = 0.85;
      g.state.board.clearAll();
      for (let c = 0; c < 5; c++) {
        g.state.board.grid[3][c] = { color: "green", gem: c % 2 === 0 ? "diamond" : null };
        g.state.board.grid[4][c] = { color: "blue", gem: c % 2 === 1 ? "diamond" : null };
      }
      const finisher = {
        id: "cmp_rect23",
        color: "orange",
        shape: {
          id: "rect23",
          rows: 2,
          cols: 3,
          cells: [[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]],
        },
        cellGems: { 1: "diamond" },
      };
      g.state.tray = [finisher, null, null];
      g.state.placePiece(0, 3, 5, l);
    });
    await stepAndSnap("05-allclear-big-block-tray", 10, 0.016);

    console.log(`Captured 5 scenes for [${tag}] -> ${outDir}`);
  } finally {
    await browser.close();
    server.close();
  }
}

async function composeBoard() {
  const iosDir = path.join(BASE_TMP, "ios");
  fs.mkdirSync(iosDir, { recursive: true });
  for (const sc of SCENES) {
    const outJpg = path.join(iosDir, `${sc.key}.jpg`);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        sc.iosTs.toFixed(2),
        "-i",
        SOURCE_MP4,
        "-frames:v",
        "1",
        "-vf",
        "scale=390:-2",
        "-q:v",
        "2",
        outJpg,
      ],
      { stdio: "ignore" }
    );
  }

  const colW = 240;
  const colH = 520;
  const innerGap = 12;
  const rowTitleH = 38;
  const subLabelH = 26;
  const rowGap = 24;
  const pad = 26;
  const bannerH = 74;
  const rowW = colW * 3 + innerGap * 2;
  const rowH = rowTitleH + colH + subLabelH;

  const canvasW = pad * 2 + rowW;
  const canvasH = pad * 2 + bannerH + SCENES.length * rowH + (SCENES.length - 1) * rowGap;

  const composites = [
    {
      input: Buffer.from(
        `<svg width="${canvasW}" height="${bannerH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${canvasW}" height="${bannerH}" fill="#0f172a"/>
          <text x="${pad}" y="30" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="22" font-weight="700">原版 60fps iOS vs v2 基线 vs v3 全量动效 &amp; 大块多行同消对比展板</text>
          <text x="${pad}" y="56" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">左：原版 iOS 60fps 真机帧  |  中：v2 基线（4f15c39）  |  右：v3 全量爽脆爆裂 &amp; 无单格多行同消（100% 简体中文 · 0 胶囊遮挡）</text>
        </svg>`
      ),
      left: 0,
      top: pad / 2,
    },
  ];

  for (let i = 0; i < SCENES.length; i++) {
    const sc = SCENES[i];
    const y0 = pad + bannerH + i * (rowH + rowGap);

    composites.push({
      input: Buffer.from(
        `<svg width="${rowW}" height="${rowTitleH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${rowW}" height="${rowTitleH}" rx="8" fill="#1e293b"/>
          <text x="14" y="25" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="15" font-weight="700">${sc.title}</text>
        </svg>`
      ),
      left: pad,
      top: y0,
    });

    const iosBuf = await sharp(path.join(iosDir, `${sc.key}.jpg`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();
    const v2Buf = await sharp(path.join(BASE_TMP, "v2", `${sc.key}.png`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();
    const v3Buf = await sharp(path.join(BASE_TMP, "v3", `${sc.key}.png`)).resize(colW, colH, { fit: "cover" }).png().toBuffer();

    composites.push({ input: iosBuf, left: pad, top: y0 + rowTitleH });
    composites.push({ input: v2Buf, left: pad + colW + innerGap, top: y0 + rowTitleH });
    composites.push({ input: v3Buf, left: pad + (colW + innerGap) * 2, top: y0 + rowTitleH });

    composites.push({
      input: Buffer.from(
        `<svg width="${rowW}" height="${subLabelH}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${colW}" height="${subLabelH}" fill="#334155"/>
          <text x="${colW / 2}" y="18" text-anchor="middle" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">原版 iOS 60fps</text>
          <rect x="${colW + innerGap}" y="0" width="${colW}" height="${subLabelH}" fill="#475569"/>
          <text x="${colW + innerGap + colW / 2}" y="18" text-anchor="middle" fill="#f1f5f9" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">v2 基线</text>
          <rect x="${(colW + innerGap) * 2}" y="0" width="${colW}" height="${subLabelH}" fill="#0f766e"/>
          <text x="${(colW + innerGap) * 2 + colW / 2}" y="18" text-anchor="middle" fill="#f0fdfa" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="700">v3 全量爽脆 &amp; 大块多消</text>
        </svg>`
      ),
      left: pad,
      top: y0 + rowTitleH + colH,
    });
  }

  fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });
  await sharp({
    create: { width: canvasW, height: canvasH, channels: 3, background: { r: 15, g: 23, b: 42 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(OUT_PNG);

  console.log(`Composed 3-column compare board -> ${OUT_PNG} (${fs.statSync(OUT_PNG).size} bytes)`);
}

async function main() {
  const args = process.argv.slice(2);
  const capIdx = args.indexOf("--capture");
  const rootIdx = args.indexOf("--root");
  const serveRoot = rootIdx !== -1 && args[rootIdx + 1] ? path.resolve(args[rootIdx + 1]) : ROOT;
  if (capIdx !== -1 && args[capIdx + 1]) {
    await captureVersion(args[capIdx + 1], serveRoot);
  }
  if (args.includes("--compose")) {
    await composeBoard();
  }
}

main().catch((err) => {
  console.error("[COMPARE V2/V3 FAILED]", err);
  process.exit(1);
});
