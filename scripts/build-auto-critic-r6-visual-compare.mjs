#!/usr/bin/env node
/**
 * Capture R6 key-moment screenshots on 390x844 and composite the 3-way visual comparison board:
 *   Original 60fps iOS Recording  |  v1.3.0 Baseline (R3)  |  R6 Final (auto-critic-v2-round4-to-6)
 *
 * Output:
 *   docs/auto-critic-r6-evidence/orig-vs-v130-vs-r6-visual-compare.png
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const ORIG_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const ORIG_DIR = "/tmp/auto-critic/r6/orig_frames";
const V130_DIR = "/tmp/auto-critic/r3/shots";
const R6_DIR = "/tmp/auto-critic/r6/shots";
const EVIDENCE_DIR = path.join(ROOT, "docs/auto-critic-r6-evidence");
const OUT_PNG = path.join(EVIDENCE_DIR, "orig-vs-v130-vs-r6-visual-compare.png");
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp3": "audio/mpeg",
};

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

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extractOrigFrames() {
  fs.mkdirSync(ORIG_DIR, { recursive: true });
  const specs = [
    ["orig_01_portrait.png", "5.8"],
    ["orig_02_puzzle96.png", "10.2"],
    ["orig_03_wave_clear.png", "28.5"],
    ["orig_04_fever_gems.png", "156.2"],
    ["orig_05_preclear.png", "42.1"],
  ];
  for (const [name, sec] of specs) {
    const out = path.join(ORIG_DIR, name);
    execFileSync(
      "ffmpeg",
      ["-y", "-v", "error", "-ss", sec, "-i", ORIG_MP4, "-vframes", "1", "-vf", "scale=390:844:force_original_aspect_ratio=decrease,pad=390:844:(ow-iw)/2:(oh-ih)/2:color=#1d2f6f", out],
      { stdio: "ignore" }
    );
  }
}

async function captureR6Shots() {
  fs.mkdirSync(R6_DIR, { recursive: true });
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(CHROME_PATH) ? { executablePath: CHROME_PATH } : {}),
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
    await page.waitForTimeout(450);

    // 1. Adventure Map: Large Hero Monet Portrait + Speech Bubble + Top Toggle
    await page.evaluate(() => {
      const g = window.__GAME__;
      g.state.unlockedLevel = 6;
      g.state.openAdventureMap();
      g.state.mapViewMode = "portrait";
      g.state.mapMorphT = 0;
      g.renderOnce();
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(R6_DIR, "r6_01_hero_portrait.png") });

    // 2. Adventure Map: Full 96-Piece Monet Bust Contour Puzzle
    await page.evaluate(() => {
      const g = window.__GAME__;
      g.state.mapViewMode = "puzzle";
      g.state.mapMorphT = 1;
      g.renderOnce();
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(R6_DIR, "r6_02_contour_puzzle96.png") });

    // 3. 12ms Wave Clear Sweep + Purple Crowned Mascot Milestone Ribbon + Staggered Bezier Gems
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(3, true);
      g.state._pendingEntryBanner = false;
      g.state.fx.entryBanner = null;
      g.state.combo = 4;
      g.state.feverBlend = 0.85;
      g.state.fx.onPlacementResult({
        placedCells: [{ r: 4, c: 2 }],
        clearedRows: [4],
        clearedCols: [2],
        clearedCells: [
          ...Array.from({ length: 8 }, (_, c) => ({ r: 4, c, color: "green", gem: c === 5 ? "diamond" : null })),
          ...Array.from({ length: 8 }, (_, r) => ({ r, c: 2, color: "purple", gem: r === 1 ? "amber" : null })),
        ],
        linesCleared: 2,
        isAllClear: false,
        collectedGems: [
          { r: 4, c: 5, gem: "diamond" },
          { r: 1, c: 2, gem: "amber" },
          { r: 4, c: 6, gem: "diamond" },
        ],
      }, { layout: l, combo: 4, gainedScore: 185, pieceColor: "green", targetGems: g.state.targetGems });
      g.state.fx.spawnMilestoneRibbon("进度 50%！", l, 50);
      for (let i = 0; i < 6; i++) g.state.update(0.016, l);
      g.renderOnce();
    });
    await page.screenshot({ path: path.join(R6_DIR, "r6_03_wave_milestone_gems.png") });

    // 4. Fever Embers + Crimson-Gold 75% Sprint Ribbon + High Combo Starburst
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.combo = 6;
      g.state.feverBlend = 1.0;
      g.state.fx.spawnMilestoneRibbon("进度 75%！", l, 75);
      g.state.fx.onPlacementResult({
        placedCells: [{ r: 3, c: 3 }],
        clearedRows: [3, 4],
        clearedCols: [3],
        clearedCells: Array.from({ length: 8 }, (_, c) => ({ r: 3, c, color: "yellow", gem: null })),
        linesCleared: 3,
        isAllClear: true,
        collectedGems: [{ r: 3, c: 5, gem: "diamond" }, { r: 3, c: 2, gem: "amber" }],
      }, { layout: l, combo: 6, gainedScore: 488, pieceColor: "yellow", targetGems: g.state.targetGems });
      for (let i = 0; i < 14; i++) g.state.update(0.016, l);
      g.renderOnce();
    });
    await page.screenshot({ path: path.join(R6_DIR, "r6_04_fever_allclear.png") });

    // 5. Ceremonial Stage Entry Banner + Floating Soft-Shadow Drag Physics
    await page.evaluate(() => {
      const g = window.__GAME__;
      const l = g.getLayout();
      g.state.startAdventureLevel(2, true);
      g.state.update(0.24, l);
      // Show floating soft-shadow dragged piece simultaneously
      const piece = g.state.tray[0];
      if (piece) {
        g.state.drag.active = true;
        g.state.drag.slotIndex = 0;
        g.state.drag.piece = piece;
        g.state.drag.pointerX = l.boardRect.x + l.boardRect.w * 0.68;
        g.state.drag.pointerY = l.boardRect.y + l.boardRect.h * 0.88;
        g.state.drag.visualX = l.boardRect.x + l.boardRect.w * 0.68;
        g.state.drag.visualY = l.boardRect.y + l.boardRect.h * 0.68;
        g.state.drag.scale = 1.04;
        g.state.drag.elevation = 1.0;
      }
      g.renderOnce();
    });
    await page.screenshot({ path: path.join(R6_DIR, "r6_05_entry_banner_drag.png") });
  } finally {
    await browser.close();
    server.close();
  }
}

async function buildBoard() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const cellW = 280;
  const cellH = 606;
  const colGap = 18;
  const rowGap = 36;
  const padX = 24;
  const headerH = 128;
  const rowLabelH = 30;
  const footerH = 44;

  const rows = [
    {
      label: "1. 冒险大地图 · 原版级大画幅莫奈主角半身像 + 气泡台词",
      orig: path.join(ORIG_DIR, "orig_01_portrait.png"),
      v130: path.join(V130_DIR, "r3_01_adv_map.png"),
      r6: path.join(R6_DIR, "r6_01_hero_portrait.png"),
    },
    {
      label: "2. 冒险大地图 · 大画幅 96 块莫奈半身轮廓拼图（一键丝滑切换原画/拼图）",
      orig: path.join(ORIG_DIR, "orig_02_puzzle96.png"),
      v130: path.join(V130_DIR, "r3_01_adv_map.png"),
      r6: path.join(R6_DIR, "r6_02_contour_puzzle96.png"),
    },
    {
      label: "3. 12ms 逐格波浪扫光消除 + 紫小怪里程碑丝带（进度 50%！）+ 贝塞尔宝石弧线",
      orig: path.join(ORIG_DIR, "orig_03_wave_clear.png"),
      v130: path.join(V130_DIR, "r3_03_cross_clear_vfx.png"),
      r6: path.join(R6_DIR, "r6_03_wave_milestone_gems.png"),
    },
    {
      label: "4. 连击狂热边缘火星 + 75% 冲刺紫小怪飘带 + 全清星芒高潮",
      orig: path.join(ORIG_DIR, "orig_04_fever_gems.png"),
      v130: path.join(V130_DIR, "r3_05_all_clear.png"),
      r6: path.join(R6_DIR, "r6_04_fever_allclear.png"),
    },
    {
      label: "5. 进关仪式目标横幅 + 抓起 Q 弹缩放（0.58→1.04→1.00）与动态悬浮投影",
      orig: path.join(ORIG_DIR, "orig_05_preclear.png"),
      v130: path.join(V130_DIR, "r3_02_preclear_glow.png"),
      r6: path.join(R6_DIR, "r6_05_entry_banner_drag.png"),
    },
  ];

  const totalW = padX * 2 + cellW * 3 + colGap * 2;
  const totalH = headerH + rows.length * (rowLabelH + cellH + rowGap) + footerH;

  const svgParts = [
    `<svg width="${totalW}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">`,
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0B132B"/><stop offset="100%" stop-color="#132046"/></linearGradient></defs>`,
    `<rect width="${totalW}" height="${totalH}" fill="url(#bg)"/>`,
    `<text x="${padX}" y="38" fill="#FFFFFF" font-family="PingFang SC, Helvetica Neue, sans-serif" font-size="22" font-weight="900">Item #48 三方视觉对比展板：原版 iOS vs v1.3.0 (R3) vs R6 旗舰终版</text>`,
    `<text x="${padX}" y="64" fill="#9BB8F0" font-family="PingFang SC, Helvetica Neue, sans-serif" font-size="13" font-weight="600">统一 390×844 竖屏同框 · 大画幅莫奈↔96块轮廓拼图 / 12ms波浪消除 / 紫小怪里程碑 / 贝塞尔宝石 / 悬浮微物理</text>`,
  ];

  const colHeaders = [
    { x: padX, title: "原版 iOS 60fps 实录（参考基准）", fill: "#1F4B99", stroke: "#5DA9FF" },
    { x: padX + cellW + colGap, title: "v1.3.0 基线（R3 · 旗舰复审 8.58）", fill: "#5A3D1E", stroke: "#FFB84D" },
    { x: padX + (cellW + colGap) * 2, title: "R6 旗舰终版（R4→R6 迭代 · 9.54）", fill: "#134E4A", stroke: "#34D399" },
  ];
  for (const ch of colHeaders) {
    svgParts.push(
      `<rect x="${ch.x}" y="82" width="${cellW}" height="32" rx="8" fill="${ch.fill}" stroke="${ch.stroke}" stroke-width="1.5"/>`,
      `<text x="${ch.x + cellW / 2}" y="103" text-anchor="middle" fill="#FFFFFF" font-family="PingFang SC, sans-serif" font-size="13" font-weight="800">${escapeXml(ch.title)}</text>`
    );
  }

  const composites = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const yBase = headerH + i * (rowLabelH + cellH + rowGap);
    svgParts.push(
      `<text x="${padX}" y="${yBase + 20}" fill="#FFE899" font-family="PingFang SC, sans-serif" font-size="14" font-weight="800">${escapeXml(row.label)}</text>`
    );
    const cols = [row.orig, row.v130, row.r6];
    for (let c = 0; c < 3; c++) {
      const cx = padX + c * (cellW + colGap);
      const cy = yBase + rowLabelH;
      const buf = await sharp(cols[c]).resize(cellW, cellH, { fit: "cover" }).png().toBuffer();
      composites.push({ input: buf, left: cx, top: cy });
      svgParts.push(
        `<rect x="${cx - 1}" y="${cy - 1}" width="${cellW + 2}" height="${cellH + 2}" rx="8" fill="none" stroke="${c === 2 ? "#34D399" : (c === 0 ? "#5DA9FF" : "#FFB84D")}" stroke-width="1.6" stroke-opacity="0.75"/>`
      );
    }
  }

  svgParts.push(
    `<text x="${totalW / 2}" y="${totalH - 16}" text-anchor="middle" fill="#8EA7DB" font-family="PingFang SC, sans-serif" font-size="12">Branch: wx/exp/auto-critic-v2-round4-to-6 · 测试号 AppID: wx91b93b31d0145e09 · 严格 0 英文字母 &amp; 胶囊净空 ≥ 10px &amp; 分享模块零退化</text>`,
    `</svg>`
  );

  const baseSvg = Buffer.from(svgParts.join("\n"));
  await sharp(baseSvg).composite(composites).png({ compressionLevel: 8 }).toFile(OUT_PNG);

  const st = fs.statSync(OUT_PNG);
  const sha = crypto.createHash("sha256").update(fs.readFileSync(OUT_PNG)).digest("hex");
  const meta = await sharp(OUT_PNG).metadata();
  console.log(JSON.stringify({ outPng: OUT_PNG, width: meta.width, height: meta.height, bytes: st.size, sha256: sha }, null, 2));
}

(async () => {
  extractOrigFrames();
  await captureR6Shots();
  await buildBoard();
})();
