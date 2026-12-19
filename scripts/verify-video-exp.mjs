#!/usr/bin/env node
/**
 * Independent verification & side-by-side comparison suite for the
 * from-scratch video-to-game WeChat Mini Game experiment.
 *
 * Checks:
 *  1. Zero-English scan: intercepts live Canvas fillText/strokeText across ALL screens
 *     (Home, Settings, Adventure Map, L1, L2, L2 Fever, L3, Deadlock, Fail, Win, Classic)
 *     and verifies 0 ASCII Latin letters /[A-Za-z]/ are ever painted.
 *  2. Three-viewport capsule zero-overlap & 0-error audit (390x844, 375x667, 360x800).
 *  3. Generates side-by-side comparison board:
 *     `docs/video-exp-evidence/video-vs-live-compare.png`
 *     pairing 6 real HD frames from the iOS recording against live Playwright renders.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs/video-exp-evidence");
const SHOTS_DIR = "/tmp/video-to-game-handoff/live-shots";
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

async function auditViewport(browser, baseUrl, vp, captureComparison) {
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

  // Intercept Canvas fillText / strokeText to collect EVERY visible text string painted on screen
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
  await page.waitForTimeout(250);

  // Verify layout & capsule clearance
  const layoutAudit = await page.evaluate(() => {
    const g = window.__GAME__;
    const m = g.getMetrics();
    const l = g.getLayout();
    const cap = { x: m.menuButton.left, y: m.menuButton.top, w: m.menuButton.width, h: m.menuButton.height };
    const checks = {
      btnBack: l.btnBack,
      btnSettings: l.btnSettings,
      btnAdventure: l.btnAdventure,
      btnClassic: l.btnClassic,
      btnStartLevel: l.btnStartLevel,
      boardRect: l.boardRect,
    };
    return { metrics: m, cap, checks, topSafeY: l.topSafeY };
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

  // Walk through all screens to exercise every UI text and optionally capture comparison screenshots
  const shots = {};
  const snap = async (key) => {
    await page.waitForTimeout(180);
    if (captureComparison) {
      const p = path.join(SHOTS_DIR, `${key}.png`);
      await page.screenshot({ path: p });
      shots[key] = p;
    }
  };

  // 1. Home
  await snap("home");

  // 2. Settings modal
  await page.evaluate(() => {
    const l = window.__GAME__.getLayout();
    window.__GAME__.clickAt(l.btnSettings.x + l.btnSettings.w / 2, l.btnSettings.y + l.btnSettings.h / 2);
  });
  await page.waitForTimeout(160);
  await page.evaluate(() => {
    const l = window.__GAME__.getLayout();
    window.__GAME__.clickAt(l.settingsActions.close.x + l.settingsActions.close.w / 2, l.settingsActions.close.y + l.settingsActions.close.h / 2);
  });

  // 3. Adventure Map
  await page.evaluate(() => {
    const l = window.__GAME__.getLayout();
    window.__GAME__.clickAt(l.btnAdventure.x + l.btnAdventure.w / 2, l.btnAdventure.y + l.btnAdventure.h / 2);
  });
  await snap("adventure-map");

  // 4. Level 1
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.startAdventureLevel(1, true);
    g.renderOnce();
  });
  await snap("level-1");

  // 5. Level 2
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.startAdventureLevel(2, true);
    g.renderOnce();
  });
  await snap("level-2");

  // 6. Level 2 Fever (combo >= 3, red background)
  await page.evaluate(() => {
    const g = window.__GAME__;
    const l = g.getLayout();
    g.state.combo = 4;
    g.state.feverBlend = 1.0;
    g.fx.spawnPraise("完美！", l.boardRect.x + l.boardRect.w / 2, l.boardRect.y + l.boardRect.h * 0.44, "#FFB833", 32);
    g.renderOnce();
  });
  await snap("level-2-fever");

  // 7. Level 3
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.startAdventureLevel(3, true);
    g.renderOnce();
  });
  await snap("level-3");

  // 8. Exercise Classic, Deadlock Countdown, Fail, and Win screens to capture ALL painted text strings
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.state.startClassicMode(true);
    g.renderOnce();
    g.state.screen = "DEADLOCK_COUNTDOWN";
    g.state.deadlockTimer = 4.2;
    g.renderOnce();
    g.state.screen = "FAIL";
    g.renderOnce();
    g.state.screen = "WIN";
    g.renderOnce();
  });
  await page.waitForTimeout(120);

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
    paintedTextCount: paintedTexts.length,
    englishViolations,
    paintedTextsSample: paintedTexts.slice(0, 30),
    shots,
  };
}

async function buildCompareBoard(liveShots, outPath) {
  const pairs = [
    {
      title: "1. 主大厅双模式入口",
      orig: "/tmp/video-to-game-handoff/clean-home/h-03.jpg",
      live: liveShots["home"],
    },
    {
      title: "2. 冒险模式章节页",
      orig: "/tmp/video-to-game-handoff/keyframes/kf-02-00m04s0.jpg",
      live: liveShots["adventure-map"],
    },
    {
      title: "3. 第 1 关（368 达标分）",
      orig: "/tmp/video-to-game-handoff/keyframes/kf-04-00m18s0.jpg",
      live: liveShots["level-1"],
    },
    {
      title: "4. 第 2 关（40 蓝钻音符阵）",
      orig: "/tmp/video-to-game-handoff/keyframes/kf-15-01m24s0.jpg",
      live: liveShots["level-2"],
    },
    {
      title: "5. 高连击红底热潮模式",
      orig: "/tmp/video-to-game-handoff/keyframes/kf-27-02m36s0.jpg",
      live: liveShots["level-2-fever"],
    },
    {
      title: "6. 第 3 关（双宝石斜阵）",
      orig: "/tmp/video-to-game-handoff/keyframes/kf-30-02m54s0.jpg",
      live: liveShots["level-3"],
    },
  ];

  // 2 rows x 3 pairs (each pair = left Original iOS + right Live WeChat Chinese)
  const cols = 3;
  const rows = 2;
  const imgW = 240;
  const imgH = 520;
  const innerGap = 8;
  const pairW = imgW * 2 + innerGap;
  const pairTitleH = 38;
  const subLabelH = 26;
  const pairH = pairTitleH + imgH + subLabelH;
  const outerGapX = 28;
  const outerGapY = 26;
  const pad = 28;
  const bannerH = 68;

  const canvasW = pad * 2 + cols * pairW + (cols - 1) * outerGapX;
  const canvasH = pad * 2 + bannerH + rows * pairH + (rows - 1) * outerGapY;

  const composites = [];
  const headerSvg = Buffer.from(
    `<svg width="${canvasW}" height="${bannerH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${canvasW}" height="${bannerH}" fill="#0f172a"/>
      <text x="${pad}" y="30" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="24" font-weight="700">原版 iOS 真机录屏 vs 从零复刻全中文微信小游戏（wx/exp/video-to-game-from-scratch-v1）</text>
      <text x="${pad}" y="55" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="15">左：iOS 实机录屏高清帧  |  右：Gemini 单轮从零复刻实时渲染（390×844 · 100% 简体中文 · 微信右上胶囊 0 遮挡）</text>
    </svg>`
  );
  composites.push({ input: headerSvg, left: 0, top: pad / 2 });

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = pad + col * (pairW + outerGapX);
    const y0 = pad + bannerH + row * (pairH + outerGapY);

    const titleSvg = Buffer.from(
      `<svg width="${pairW}" height="${pairTitleH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${pairW}" height="${pairTitleH}" rx="8" fill="#1e293b"/>
        <text x="14" y="25" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">${p.title}</text>
      </svg>`
    );
    composites.push({ input: titleSvg, left: x0, top: y0 });

    const origBuf = await sharp(p.orig).resize(imgW, imgH, { fit: "cover" }).png().toBuffer();
    const liveBuf = await sharp(p.live).resize(imgW, imgH, { fit: "cover" }).png().toBuffer();

    composites.push({ input: origBuf, left: x0, top: y0 + pairTitleH });
    composites.push({ input: liveBuf, left: x0 + imgW + innerGap, top: y0 + pairTitleH });

    const subSvg = Buffer.from(
      `<svg width="${pairW}" height="${subLabelH}" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="${imgW}" height="${subLabelH}" fill="#334155"/>
        <text x="${imgW / 2}" y="18" text-anchor="middle" fill="#e2e8f0" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">原版 iOS 真机视频</text>
        <rect x="${imgW + innerGap}" y="0" width="${imgW}" height="${subLabelH}" fill="#0f766e"/>
        <text x="${imgW + innerGap + imgW / 2}" y="18" text-anchor="middle" fill="#f0fdfa" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13" font-weight="600">从零复刻全中文微信版</text>
      </svg>`
    );
    composites.push({ input: subSvg, left: x0, top: y0 + pairTitleH + imgH });
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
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
    .toFile(outPath);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(SHOTS_DIR, { recursive: true });

  const { server, url } = await startStaticServer();
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(chromePath) ? { executablePath: chromePath } : {}),
  });

  try {
    const results = [];
    let liveShots = null;
    for (const vp of VIEWPORTS) {
      const r = await auditViewport(browser, url, vp, vp.name === "390x844");
      if (vp.name === "390x844") liveShots = r.shots;
      results.push({ ...r, shots: undefined });
    }

    const comparePath = path.join(OUT_DIR, "video-vs-live-compare.png");
    await buildCompareBoard(liveShots, comparePath);

    const summary = {
      verifiedAt: new Date().toISOString(),
      compareBoardPath: comparePath,
      compareBoardBytes: fs.statSync(comparePath).size,
      viewports: results,
    };
    fs.writeFileSync(path.join(OUT_DIR, "verify-summary.json"), JSON.stringify(summary, null, 2) + "\n");

    console.log(JSON.stringify(summary, null, 2));

    for (const r of results) {
      if (r.consoleErrors.length || r.pageErrors.length || r.httpErrors.length) {
        throw new Error(`Runtime errors on ${r.viewport}: ${JSON.stringify(r)}`);
      }
      if (r.overlaps.length || r.minClearanceY < 8) {
        throw new Error(`Capsule clearance violation on ${r.viewport}: ${JSON.stringify(r)}`);
      }
      if (r.englishViolations.length) {
        throw new Error(`English text leaked on ${r.viewport}: ${JSON.stringify(r.englishViolations)}`);
      }
    }
    console.log("\nALL INDEPENDENT GATES PASSED (0 errors, 0 capsule overlap, 0 English letters)!");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[VERIFY FAILED]", err);
  process.exit(1);
});
