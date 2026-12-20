#!/usr/bin/env node
/**
 * Item #54 v1.5 Acoustic Studio — Three-Viewport Playwright E2E Gate
 * Audits 390x844, 375x667, and 360x800 for:
 *  - 0 Console / Page / HTTP errors
 *  - All 33 MP3 assets HTTP 200 & 33/33 decodeAudioData success
 *  - 0 English letters across all rendered Canvas texts
 *  - WeChat capsule >= 10px clearance & 0 overlap
 *  - bgmEnabled === false, voiceEnabled === false, synthFallbackPlays === 0, bgmStepsPlayed === 0
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const OUT_JSON = path.join(ROOT, "docs/v15-acoustic-studio-evidence/three-viewport-audit.json");
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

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

async function auditViewport(browser, baseUrl, vp) {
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
  const mp3Statuses = new Map();

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("response", (res) => {
    const u = res.url();
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${u}`);
    if (u.includes("/assets/sfx/") && u.endsWith(".mp3")) {
      mp3Statuses.set(path.basename(u.split("?")[0]), res.status());
    }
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
  await page.waitForTimeout(250);

  await page.evaluate(async () => {
    const g = window.__GAME__;
    g.sound.unlock();
    const t0 = performance.now();
    while (g.sound._decodedBuffers.size < 33 && performance.now() - t0 < 8000) {
      await new Promise((r) => setTimeout(r, 80));
    }
  });

  const audit = await page.evaluate(() => {
    const g = window.__GAME__;
    const m = g.getMetrics();
    const l = g.getLayout();
    const cap = { x: m.menuButton.left, y: m.menuButton.top, w: m.menuButton.width, h: m.menuButton.height };
    const defaults = {
      bgmEnabled: g.state.bgmEnabled,
      voiceEnabled: g.state.voiceEnabled,
      sfxEnabled: g.state.sfxEnabled,
      decodedCount: g.sound._decodedBuffers.size,
      runtimeStats: Object.assign({}, g.sound._runtimeStats),
    };

    g.state.openSettings();
    g.state.settingsAnim = 1;
    g.renderOnce();
    g.state.closeSettings();
    g.state.openAdventureMap();
    g.renderOnce();
    g.state.startAdventureLevel(1, true);
    g.renderOnce();
    g.state.startClassicMode(true);
    g.renderOnce();
    g.state._triggerDeadlock();
    g.renderOnce();
    g.state.skipDeadlockCountdown();
    g.renderOnce();
    g.state.startAdventureLevel(1, true);
    g.state._triggerWin(l);
    g.renderOnce();

    const texts = Array.from(window.__PAINTED_TEXTS__);
    const english = texts.filter((t) => /[A-Za-z]/.test(t));

    return {
      defaults,
      cap,
      checks: {
        btnBack: l.btnBack,
        btnSettings: l.btnSettings,
        btnGameClub: l.btnGameClub,
        btnMapToggle: l.btnMapToggle,
      },
      textsCount: texts.length,
      english,
      runtimeStatsAfter: Object.assign({}, g.sound._runtimeStats),
    };
  });

  const overlaps = [];
  for (const [k, rect] of Object.entries(audit.checks)) {
    if (rect && rectsOverlap(rect, audit.cap)) overlaps.push(k);
  }
  const minClearanceY = Math.min(
    audit.checks.btnBack.y - (audit.cap.y + audit.cap.h),
    audit.checks.btnSettings.y - (audit.cap.y + audit.cap.h),
    audit.checks.btnMapToggle.y - (audit.cap.y + audit.cap.h)
  );

  await context.close();

  const mp3OkCount = Array.from(mp3Statuses.values()).filter((s) => s === 200).length;
  const pass =
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    httpErrors.length === 0 &&
    audit.english.length === 0 &&
    overlaps.length === 0 &&
    minClearanceY >= 10 &&
    audit.defaults.bgmEnabled === false &&
    audit.defaults.voiceEnabled === false &&
    audit.defaults.decodedCount === 33 &&
    mp3OkCount === 33 &&
    audit.runtimeStatsAfter.synthFallbackPlays === 0 &&
    audit.runtimeStatsAfter.bgmStepsPlayed === 0;

  return {
    viewport: vp.name,
    pass,
    consoleErrors,
    pageErrors,
    httpErrors,
    mp3OkCount,
    decodedCount: audit.defaults.decodedCount,
    bgmDefault: audit.defaults.bgmEnabled,
    voiceDefault: audit.defaults.voiceEnabled,
    minClearanceY,
    overlaps,
    textsCount: audit.textsCount,
    english: audit.english,
    runtimeStats: audit.runtimeStatsAfter,
  };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  try {
    const results = [];
    for (const vp of VIEWPORTS) {
      const r = await auditViewport(browser, url, vp);
      results.push(r);
      console.log(
        `  [${r.pass ? "PASS" : "FAIL"}] ${r.viewport} | mp3=${r.mp3OkCount}/33 decoded=${r.decodedCount}/33 | err=${r.consoleErrors.length + r.pageErrors.length + r.httpErrors.length} | eng=${r.english.length} | clearY=${r.minClearanceY}px | bgm=${r.bgmDefault} voice=${r.voiceDefault} | synthFB=${r.runtimeStats.synthFallbackPlays} bgmSteps=${r.runtimeStats.bgmStepsPlayed}`
      );
    }
    fs.writeFileSync(OUT_JSON, JSON.stringify({ auditedAt: new Date().toISOString(), results }, null, 2) + "\n");
    if (!results.every((r) => r.pass)) {
      throw new Error("One or more viewport E2E audits failed!");
    }
    console.log("\nALL 3 VIEWPORT E2E GATES PASSED!");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
