#!/usr/bin/env node
/**
 * v1.2.0 Three-Viewport Chromium E2E Gate + High-Res v9 vs v1.2.0 Comparison Board Builder.
 *
 * Audits 390x844, 375x667, and 360x800 viewports for:
 *  - 0 Console Error, 0 PageError, 0 HTTP >=400 Error (incl. monet-bust.png & 33 MP3 assets)
 *  - 0 English letters /[A-Za-z]/ across ALL Canvas fillText/strokeText calls on every screen
 *  - WeChat top-right capsule clearance >= 10px & 0 overlap (incl. btnGameClub)
 *  - Voiceover default OFF in Settings, toggles ON cleanly
 *
 * Outputs:
 *  - docs/release-v120-evidence/v9-vs-v120-monet-settings-compare.png
 *  - docs/release-v120-evidence/verify-v120-summary.json
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs/release-v120-evidence");
const V9_SHOTS = "/tmp/v120-compare/v9";
const V120_SHOTS = "/tmp/v120-compare/v120";
const COMPARE_PNG = path.join(OUT_DIR, "v9-vs-v120-monet-settings-compare.png");
const SUMMARY_JSON = path.join(OUT_DIR, "verify-v120-summary.json");

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "375x667", width: 375, height: 667 },
  { name: "360x800", width: 360, height: 800 },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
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

function rectsOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

async function auditViewport(browser, baseUrl, vp, captureShots) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("response", (res) => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
  });

  await page.addInitScript(() => {
    window.__PAINTED_TEXTS__ = new Set();
    const origFill = CanvasRenderingContext2D.prototype.fillText;
    const origStroke = CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (text !== undefined && text !== null) window.__PAINTED_TEXTS__.add(String(text));
      return origFill.call(this, text, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function (text, ...rest) {
      if (text !== undefined && text !== null) window.__PAINTED_TEXTS__.add(String(text));
      return origStroke.call(this, text, ...rest);
    };
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });
  await page.waitForTimeout(350);

  const layoutAudit = await page.evaluate(() => {
    const g = window.__GAME__;
    const m = g.getMetrics();
    const l = g.getLayout();
    const cap = { x: m.menuButton.left, y: m.menuButton.top, w: m.menuButton.width, h: m.menuButton.height };
    return {
      cap,
      voiceDefault: g.state.voiceEnabled,
      adIds: g.ads.adUnitIds,
      checks: {
        btnBack: l.btnBack,
        btnSettings: l.btnSettings,
        btnGameClub: l.btnGameClub,
        btnAdventure: l.btnAdventure,
        btnClassic: l.btnClassic,
        btnStartLevel: l.btnStartLevel,
        boardRect: l.boardRect,
      },
    };
  });

  const overlaps = [];
  for (const [key, rect] of Object.entries(layoutAudit.checks)) {
    if (rect && rectsOverlap(rect, layoutAudit.cap)) {
      overlaps.push({ key, rect, cap: layoutAudit.cap });
    }
  }
  const minClearanceY = Math.min(
    layoutAudit.checks.btnBack.y - (layoutAudit.cap.y + layoutAudit.cap.h),
    layoutAudit.checks.btnSettings.y - (layoutAudit.cap.y + layoutAudit.cap.h)
  );

  // 1. Home
  if (captureShots) {
    await page.screenshot({ path: path.join(V120_SHOTS, "home.png") });
  }

  // 2. Settings (verify voiceEnabled defaults false, capture, toggle ON, toggle back OFF)
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.openSettings();
    g.state.settingsAnim = 1;
    g.renderOnce();
  });
  await page.waitForTimeout(160);
  if (captureShots) {
    await page.screenshot({ path: path.join(V120_SHOTS, "settings.png") });
  }
  const voiceToggleCheck = await page.evaluate(() => {
    const g = window.__GAME__;
    const l = g.getLayout();
    const before = g.state.voiceEnabled;
    const vRect = l.settingsToggles.voice;
    g.clickAt(vRect.x + vRect.w / 2, vRect.y + vRect.h / 2);
    const afterOn = g.state.voiceEnabled;
    g.clickAt(vRect.x + vRect.w / 2, vRect.y + vRect.h / 2);
    const afterOff = g.state.voiceEnabled;
    g.state.closeSettings();
    g.renderOnce();
    return { before, afterOn, afterOff };
  });

  // 3. Adventure Map (Monet 2D vector portrait + 96-piece Monet mosaic puzzle)
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.openAdventureMap();
    g.state.unlockedLevel = 6;
    g.state.currentLevelNum = 6;
    g.renderOnce();
  });
  await page.waitForTimeout(300);
  if (captureShots) {
    await page.screenshot({ path: path.join(V120_SHOTS, "adventure-map.png") });
  }

  // 4. Walk gameplay & modals to capture ALL painted text strings for zero-English gate
  await page.evaluate(() => {
    const g = window.__GAME__;
    const l = g.getLayout();
    g.state.startAdventureLevel(1, true);
    g.renderOnce();
    g.state.startAdventureLevel(2, true);
    g.state.combo = 4;
    g.state.feverBlend = 1.0;
    g.fx.spawnMilestoneRibbon("进度 80%！", l, 80);
    g.fx.spawnPraise("完美！", l.boardRect.x + l.boardRect.w / 2, l.boardRect.y + l.boardRect.h * 0.44, "#FFB833", 32);
    g.renderOnce();
    g.state.startAdventureLevel(3, true);
    g.renderOnce();
    g.state.startClassicMode(true);
    g.renderOnce();
    g.state.screen = "DEADLOCK_COUNTDOWN";
    g.state.deadlockTimer = 4.2;
    g.state.showToast("看完完整视频即可复活清盘");
    g.renderOnce();
    g.state.showToast("广告加载中，请稍后重试");
    g.renderOnce();
    g.state.screen = "FAIL";
    g.renderOnce();
    g.state.screen = "WIN";
    g.renderOnce();
  });
  await page.waitForTimeout(140);

  const paintedTexts = await page.evaluate(() => Array.from(window.__PAINTED_TEXTS__));
  const englishViolations = paintedTexts.filter((t) => /[A-Za-z]/.test(t));

  await context.close();

  return {
    viewport: vp.name,
    consoleErrors,
    pageErrors,
    httpErrors,
    overlaps,
    minClearanceY: Number(minClearanceY.toFixed(1)),
    voiceDefault: layoutAudit.voiceDefault,
    voiceToggleCheck,
    adIds: layoutAudit.adIds,
    paintedTextCount: paintedTexts.length,
    englishViolations,
  };
}

async function composeCompareBoard() {
  const rows = [
    {
      title: "1. 冒险章节页：旧版梵高 vs v1.2.0 莫奈 2D 矢量半身像 + 96 块拼图",
      left: path.join(V9_SHOTS, "adventure-map.png"),
      right: path.join(V120_SHOTS, "adventure-map.png"),
      leftTag: "v9 改前 · 梵高主题",
      rightTag: "v1.2.0 改后 · 莫奈矢量像 + 96 块拼图",
    },
    {
      title: "2. 设置弹窗：旧版 3 行开关 vs v1.2.0「语音播报：关闭（默认）」",
      left: path.join(V9_SHOTS, "settings.png"),
      right: path.join(V120_SHOTS, "settings.png"),
      leftTag: "v9 改前 · 无独立语音开关",
      rightTag: "v1.2.0 改后 · 语音播报默认关",
    },
    {
      title: "3. 正式首页：旧版标题 vs v1.2.0「方块爆破大师」+ 游戏圈安全区入口",
      left: path.join(V9_SHOTS, "home.png"),
      right: path.join(V120_SHOTS, "home.png"),
      leftTag: "v9 改前 · 旧首页",
      rightTag: "v1.2.0 改后 · 方块爆破大师 + 游戏圈",
    },
  ];

  const imgW = 330;
  const imgH = 715;
  const innerGap = 20;
  const rowTitleH = 40;
  const subLabelH = 28;
  const rowGap = 28;
  const pad = 28;
  const bannerH = 74;
  const rowW = imgW * 2 + innerGap;
  const rowH = rowTitleH + imgH + subLabelH;

  const canvasW = pad * 2 + rowW;
  const canvasH = pad * 2 + bannerH + rows.length * rowH + (rows.length - 1) * rowGap;

  const composites = [
    {
      input: Buffer.from(
        `<svg width="${canvasW}" height="${bannerH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${canvasW}" height="${bannerH}" fill="#0f172a"/>
          <text x="${pad}" y="30" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="19" font-weight="700">方块爆破大师 v1.2.0 正式商业化版：改前 (v9) vs 改后 (v1.2.0) 对比展板</text>
          <text x="${pad}" y="55" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="12.5">莫奈矢量像 &amp; 96 块拼图 · 语音播报默认关 · 真实流量主广告位 · 官方游戏圈 · 正式 AppID wxc7fd8fd8b4292315</text>
        </svg>`
      ),
      left: 0,
      top: pad / 2,
    },
  ];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const y0 = pad + bannerH + i * (rowH + rowGap);

    composites.push({
      input: Buffer.from(
        `<svg width="${rowW}" height="${rowTitleH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${rowW}" height="${rowTitleH}" rx="8" fill="#1e293b"/>
          <text x="14" y="26" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14" font-weight="700">${r.title}</text>
        </svg>`
      ),
      left: pad,
      top: y0,
    });

    const leftBuf = await sharp(r.left).resize(imgW, imgH, { fit: "cover" }).png().toBuffer();
    const rightBuf = await sharp(r.right).resize(imgW, imgH, { fit: "cover" }).png().toBuffer();
    composites.push({ input: leftBuf, left: pad, top: y0 + rowTitleH });
    composites.push({ input: rightBuf, left: pad + imgW + innerGap, top: y0 + rowTitleH });

    composites.push({
      input: Buffer.from(
        `<svg width="${rowW}" height="${subLabelH}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${imgW}" height="${subLabelH}" fill="#475569"/>
          <text x="${imgW / 2}" y="19" text-anchor="middle" fill="#f1f5f9" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">${r.leftTag}</text>
          <rect x="${imgW + innerGap}" y="0" width="${imgW}" height="${subLabelH}" fill="#0f766e"/>
          <text x="${imgW + innerGap + imgW / 2}" y="19" text-anchor="middle" fill="#f0fdfa" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="700">${r.rightTag}</text>
        </svg>`
      ),
      left: pad,
      top: y0 + rowTitleH + imgH,
    });
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  await sharp({
    create: { width: canvasW, height: canvasH, channels: 3, background: { r: 15, g: 23, b: 42 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(COMPARE_PNG);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(V120_SHOTS, { recursive: true });

  const { server, url } = await startStaticServer();
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(chromePath) ? { executablePath: chromePath } : {}),
  });

  try {
    const results = [];
    for (const vp of VIEWPORTS) {
      const r = await auditViewport(browser, url, vp, vp.name === "390x844");
      results.push(r);
    }

    await composeCompareBoard();

    const summary = {
      verifiedAt: new Date().toISOString(),
      compareBoardPath: COMPARE_PNG,
      compareBoardBytes: fs.statSync(COMPARE_PNG).size,
      viewports: results,
    };
    fs.writeFileSync(SUMMARY_JSON, JSON.stringify(summary, null, 2) + "\n");
    console.log(JSON.stringify(summary, null, 2));

    for (const r of results) {
      if (r.consoleErrors.length || r.pageErrors.length || r.httpErrors.length) {
        throw new Error(`Runtime errors on ${r.viewport}: ${JSON.stringify(r)}`);
      }
      if (r.overlaps.length || r.minClearanceY < 10) {
        throw new Error(`Capsule clearance violation (<10px) on ${r.viewport}: ${JSON.stringify(r)}`);
      }
      if (r.englishViolations.length) {
        throw new Error(`English text leaked on ${r.viewport}: ${JSON.stringify(r.englishViolations)}`);
      }
      if (r.voiceDefault !== false || r.voiceToggleCheck.before !== false || r.voiceToggleCheck.afterOn !== true || r.voiceToggleCheck.afterOff !== false) {
        throw new Error(`Voice toggle check failed on ${r.viewport}: ${JSON.stringify(r.voiceToggleCheck)}`);
      }
    }
    console.log("\nALL v1.2.0 THREE-VIEWPORT GATES PASSED (0 errors, >=10px capsule clearance, 0 English, voice default OFF)!");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[VERIFY v1.2.0 FAILED]", err);
  process.exit(1);
});
