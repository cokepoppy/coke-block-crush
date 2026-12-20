#!/usr/bin/env node
/**
 * Capture R3 key-moment screenshots on 390x844 and composite the 3-way visual comparison board:
 *   Original 60fps iOS Recording  |  R0 Baseline (wx-official-v1.2.0)  |  R3 Final (auto-critic-v2-3rounds)
 *
 * Output:
 *   docs/auto-critic-r3-evidence/orig-vs-r0-vs-r3-visual-compare.png
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const ORIG_DIR = "/tmp/auto-critic/r0/orig_frames";
const R0_DIR = "/tmp/auto-critic/r0/shots";
const R3_DIR = "/tmp/auto-critic/r3/shots";
const EVIDENCE_DIR = path.join(ROOT, "docs/auto-critic-r3-evidence");
const OUT_PNG = path.join(EVIDENCE_DIR, "orig-vs-r0-vs-r3-visual-compare.png");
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

async function captureR3Shots() {
  fs.mkdirSync(R3_DIR, { recursive: true });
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

    // 1. Adventure Map (Monet 2D portrait + 96-piece mosaic + 12 level pills)
    await page.evaluate(() => {
      const g = window.__GAME__;
      g.state.unlockedLevel = 6;
      g.state.currentLevelNum = 6;
      g.state.screen = "ADVENTURE_MAP";
    });
    await page.waitForTimeout(420);
    await page.screenshot({ path: path.join(R3_DIR, "r3_01_adv_map.png") });

    // 2. Pre-Clear Luminous Glow & Glossy 3D Tiles + Snap-Lock Pulse (mid-drag over L1 cross-clear spot)
    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      st.startAdventureLevel(1, true);
      // Craft clean cross-clear setup on board
      st.board.clearAll();
      const colors = ["sky", "emerald", "amber", "violet", "coral", "teal"];
      for (let c = 0; c < 8; c++) {
        if (c === 3 || c === 4) continue;
        st.board.grid[3][c] = { color: colors[c % colors.length], gem: c === 1 ? "ruby" : null };
      }
      for (let r = 0; r < 8; r++) {
        if (r === 3) continue;
        st.board.grid[r][3] = { color: colors[(r + 2) % colors.length], gem: r === 5 ? "sapphire" : null };
      }
      // Add a couple extra glossy tiles for visual richness
      st.board.grid[6][0] = { color: "coral", gem: null };
      st.board.grid[6][1] = { color: "coral", gem: null };
      st.board.grid[7][0] = { color: "emerald", gem: null };
      st.board.grid[7][6] = { color: "violet", gem: null };
      st.board.grid[7][7] = { color: "amber", gem: null };

      st.tray[0] = {
        id: 901,
        color: "amber",
        shape: { id: "bar2h", rows: 1, cols: 2, cells: [[0, 0], [0, 1]] },
      };
      const l = g.getLayout();
      const piece = st.tray[0];
      const cx = l.boardRect.x + (3 + piece.shape.cols / 2) * l.cellSize;
      const cy = l.boardRect.y + (3 + piece.shape.rows / 2) * l.cellSize;
      const preview = st.board.previewPlacement(piece.shape, 3, 3);
      Object.assign(st.drag, {
        active: true,
        slotIndex: 0,
        piece,
        pointerX: cx,
        pointerY: cy + 84,
        renderX: cx,
        renderY: cy,
        valid: true,
        snapR: 3,
        snapC: 3,
        preview,
        snapLockPulse: 0.92,
      });
    });
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(R3_DIR, "r3_02_preclear_glow.png") });

    // 3. Cross-Clear Starburst + 12-Ray Sunburst + 3D Shards + Gold Praise Text
    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      const l = g.getLayout();
      st.drag.active = false;
      st.combo = 1;
      st.placePiece(0, 3, 3, l);
      // Step ~48ms so hitstop releases into crisp starburst + tumbling 3D shards
      for (let i = 0; i < 4; i++) g.fx.update(0.014);
    });
    await page.waitForTimeout(55);
    await page.screenshot({ path: path.join(R3_DIR, "r3_03_cross_clear_vfx.png") });

    // 4. Combo 4 Fever Rim Glow + Gem Flight + Radiant Board
    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      const l = g.getLayout();
      st.startAdventureLevel(2, true);
      st.combo = 4;
      st.maxCombo = 4;
      st.feverBlend = 1.0;
      st.board.clearAll();
      const colors = ["coral", "amber", "violet", "sky", "emerald", "teal"];
      for (let c = 0; c < 8; c++) {
        if (c >= 2 && c <= 4) continue;
        st.board.grid[4][c] = { color: colors[c % colors.length], gem: c === 0 ? "ruby" : c === 7 ? "emerald" : null };
      }
      for (let c = 0; c < 8; c++) {
        if (c >= 2 && c <= 4) continue;
        st.board.grid[5][c] = { color: colors[(c + 3) % colors.length], gem: c === 1 ? "sapphire" : null };
      }
      st.board.grid[1][1] = { color: "sky", gem: null };
      st.board.grid[1][2] = { color: "amber", gem: null };
      st.tray[0] = {
        id: 902,
        color: "coral",
        shape: { id: "rect23", rows: 2, cols: 3, cells: [[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]] },
      };
      st.placePiece(0, 4, 2, l);
      for (let i = 0; i < 9; i++) g.fx.update(0.016);
    });
    await page.waitForTimeout(45);
    await page.screenshot({ path: path.join(R3_DIR, "r3_04_fever_gem_flight.png") });

    // 5. All-Clear Golden Burst + Combo 5 Finale
    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      const l = g.getLayout();
      st.startAdventureLevel(3, true);
      st.combo = 5;
      st.maxCombo = 5;
      st.feverBlend = 1.0;
      st.board.clearAll();
      for (let c = 0; c < 8; c++) {
        if (c >= 2 && c <= 4) continue;
        st.board.grid[3][c] = { color: c % 2 === 0 ? "amber" : "sky", gem: null };
      }
      st.tray[0] = {
        id: 903,
        color: "amber",
        shape: { id: "bar3h", rows: 1, cols: 3, cells: [[0, 0], [0, 1], [0, 2]] },
      };
      st.placePiece(0, 3, 2, l);
      for (let i = 0; i < 5; i++) g.fx.update(0.016);
    });
    await page.waitForTimeout(45);
    await page.screenshot({ path: path.join(R3_DIR, "r3_05_all_clear.png") });

    // 6. Bonus check: Win Screen with Monet 96-Piece Unlock Badge & L5 Crown Pixel Art
    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      st.startAdventureLevel(5, true);
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(R3_DIR, "r3_06_l5_crown.png") });

    await page.evaluate(() => {
      const g = window.__GAME__;
      const st = g.state;
      st.currentLevelNum = 1;
      st.unlockedLevel = 2;
      st.score = 1680;
      st.maxCombo = 5;
      st.screen = "WIN";
    });
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(R3_DIR, "r3_07_win_monet.png") });

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
}

async function buildBoard() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const ROWS = [
    {
      label: "1. 冒险大地图 · 莫奈 96 块拼图与 12 关阶梯",
      orig: path.join(ORIG_DIR, "01_adv_map.png"),
      r0: path.join(R0_DIR, "r0_01_adv_map.png"),
      r3: path.join(R3_DIR, "r3_01_adv_map.png"),
    },
    {
      label: "2. 棋盘光泽与拖拽预消 · 磁吸锁定流光预览",
      orig: path.join(ORIG_DIR, "02_l1_start.png"),
      r0: path.join(R0_DIR, "r0_02_preclear_glow.png"),
      r3: path.join(R3_DIR, "r3_02_preclear_glow.png"),
    },
    {
      label: "3. 十字/多行同消 · 12 射线星芒与 3D 碎块飞散",
      orig: path.join(ORIG_DIR, "03_l1_clear.png"),
      r0: path.join(R0_DIR, "r0_03_cross_clear_vfx.png"),
      r3: path.join(R3_DIR, "r3_03_cross_clear_vfx.png"),
    },
    {
      label: "4. 连击狂热与宝石飞星 · Fever 辉光边框",
      orig: path.join(ORIG_DIR, "06_fever_clear.png"),
      r0: path.join(R0_DIR, "r0_04_fever_gem_flight.png"),
      r3: path.join(R3_DIR, "r3_04_fever_gem_flight.png"),
    },
    {
      label: "5. 全清高潮 / 过关演出 · 光波星爆与莫奈拼图解锁",
      orig: path.join(ORIG_DIR, "04_l1_win.png"),
      r0: path.join(R0_DIR, "r0_05_all_clear.png"),
      r3: path.join(R3_DIR, "r3_05_all_clear.png"),
    },
  ];

  const cellW = 260;
  const cellH = 562;
  const gapX = 28;
  const padX = 44;
  const headerH = 126;
  const rowLabelH = 38;
  const rowGapY = 24;
  const footerH = 44;

  const totalW = padX * 2 + cellW * 3 + gapX * 2;
  const totalH = headerH + ROWS.length * (rowLabelH + cellH + rowGapY) + footerH;

  const colX = [padX, padX + cellW + gapX, padX + (cellW + gapX) * 2];
  const colTitles = [
    { text: "原版 iOS 60fps 实录（参考基准）", color: "#38bdf8", bg: "#0c4a6e" },
    { text: "R0 基线（v1.2.0 · 均分 7.08）", color: "#fbbf24", bg: "#451a03" },
    { text: "R3 终版（3 轮自治迭代 · 均分 9.06）", color: "#34d399", bg: "#064e3b" },
  ];

  let svgParts = [
    `<svg width="${totalW}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">`,
    `<rect width="${totalW}" height="${totalH}" fill="#070d1c"/>`,
    `<text x="${totalW / 2}" y="44" text-anchor="middle" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="28" font-weight="800">Item #46 三方视觉对比展板：原版 iOS vs R0 基线 vs R3 终版</text>`,
    `<text x="${totalW / 2}" y="72" text-anchor="middle" fill="#94a3b8" font-family="PingFang SC, Helvetica, sans-serif" font-size="15">统一 390×844 竖屏同框 · 莫奈 96 块画廊 / 3D 光泽块 / 磁吸预消流光 / 12 射线星芒 / 狂热边框 / 全清星爆</text>`,
  ];

  for (let c = 0; c < 3; c++) {
    svgParts.push(
      `<rect x="${colX[c]}" y="88" width="${cellW}" height="30" rx="8" fill="${colTitles[c].bg}" stroke="${colTitles[c].color}" stroke-width="1.5"/>`,
      `<text x="${colX[c] + cellW / 2}" y="108" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="13" font-weight="700">${escapeXml(colTitles[c].text)}</text>`
    );
  }

  const composites = [];
  for (let r = 0; r < ROWS.length; r++) {
    const row = ROWS[r];
    const rowTop = headerH + r * (rowLabelH + cellH + rowGapY);
    const imgTop = rowTop + rowLabelH;

    svgParts.push(
      `<rect x="${padX}" y="${rowTop + 4}" width="${totalW - padX * 2}" height="28" rx="6" fill="#111c36"/>`,
      `<text x="${padX + 14}" y="${rowTop + 23}" fill="#e2e8f0" font-family="PingFang SC, Helvetica, sans-serif" font-size="15" font-weight="700">${escapeXml(row.label)}</text>`
    );

    const srcs = [row.orig, row.r0, row.r3];
    for (let c = 0; c < 3; c++) {
      const buf = await sharp(srcs[c])
        .resize(cellW, cellH, { fit: "cover", position: "center" })
        .png()
        .toBuffer();
      composites.push({ input: buf, left: colX[c], top: imgTop });
      svgParts.push(
        `<rect x="${colX[c] - 2}" y="${imgTop - 2}" width="${cellW + 4}" height="${cellH + 4}" rx="10" fill="none" stroke="${colTitles[c].color}" stroke-opacity="0.55" stroke-width="2"/>`
      );
    }
  }

  svgParts.push(
    `<text x="${totalW / 2}" y="${totalH - 16}" text-anchor="middle" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="13">Branch: wx/exp/auto-critic-v2-3rounds · 测试号 AppID: wx91b93b31d0145e09 · 严格 0 英文字母 &amp; 微信胶囊净空 ≥ 10px</text>`,
    `</svg>`
  );

  await sharp(Buffer.from(svgParts.join("\n")))
    .composite(composites)
    .png({ compressionLevel: 8 })
    .toFile(OUT_PNG);

  const sha = crypto.createHash("sha256").update(fs.readFileSync(OUT_PNG)).digest("hex");
  console.log(
    JSON.stringify(
      {
        outPng: OUT_PNG,
        width: totalW,
        height: totalH,
        bytes: fs.statSync(OUT_PNG).size,
        sha256: sha,
      },
      null,
      2
    )
  );
}

async function main() {
  await captureR3Shots();
  await buildBoard();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
