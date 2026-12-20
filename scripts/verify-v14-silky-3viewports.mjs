#!/usr/bin/env node
/**
 * 3-Viewport Playwright E2E Gate for Item #52 (R8 Silky-Swoosh Audio):
 *   Audits 390x844, 375x667, and 360x800:
 *     - 0 Console Error, 0 PageError, 0 HTTP >= 400 Error
 *     - 33/33 MP3 files load with HTTP 200 & valid WebAudio decodeAudioData
 *     - 0 English letters /[A-Za-z]/ across all Canvas text
 *     - WeChat capsule safe-area clearance >= 10px
 *     - Settings "语音播报" default OFF (voiceEnabled: false)
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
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

async function auditViewport(browser, url, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  const mp3Loaded = new Set();

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("response", (resp) => {
    if (resp.status() >= 400) httpErrors.push(`${resp.status()} ${resp.url()}`);
    if (resp.status() === 200 && resp.url().endsWith(".mp3")) {
      mp3Loaded.add(path.basename(new URL(resp.url()).pathname));
    }
  });

  await page.addInitScript(() => {
    window.__CANVAS_TEXTS__ = [];
    const origFill = CanvasRenderingContext2D.prototype.fillText;
    const origStroke = CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (typeof text === "string" && text.trim()) window.__CANVAS_TEXTS__.push(text);
      return origFill.call(this, text, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function (text, ...rest) {
      if (typeof text === "string" && text.trim()) window.__CANVAS_TEXTS__.push(text);
      return origStroke.call(this, text, ...rest);
    };
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });
  await page.waitForTimeout(350);

  // Trigger unlock + preloadAll via tap on settings & back
  const info = await page.evaluate(() => {
    const g = window.__GAME__;
    const m = g.getMetrics();
    const l = g.getLayout();
    const capBottom = m.menuButton.top + m.menuButton.height;
    return {
      voiceDefault: g.state.voiceEnabled,
      soundVoiceDefault: g.sound.voiceEnabled,
      capsuleClearance: Math.min(l.btnBack.y - capBottom, l.btnSettings.y - capBottom),
      settingsBtn: l.btnSettings,
      adventureBtn: l.btnAdventure,
      startBtn: l.btnStartLevel,
    };
  });

  // Tap Settings to unlock audio & verify screen
  await page.mouse.click(info.settingsBtn.x + info.settingsBtn.w / 2, info.settingsBtn.y + info.settingsBtn.h / 2);
  await page.waitForTimeout(380);

  // Close settings via game state & click Adventure
  await page.evaluate(() => {
    window.__GAME__.state.closeSettings();
    window.__GAME__.renderOnce();
  });
  await page.waitForTimeout(200);

  await page.mouse.click(info.adventureBtn.x + info.adventureBtn.w / 2, info.adventureBtn.y + info.adventureBtn.h / 2);
  await page.waitForTimeout(420);

  await page.mouse.click(info.startBtn.x + info.startBtn.w / 2, info.startBtn.y + info.startBtn.h / 2);
  await page.waitForTimeout(650);

  // Ensure all 33 MP3 preloads finish & decode via WebAudio
  const decodeSummary = await page.evaluate(async () => {
    const sound = window.__GAME__.sound;
    sound.unlock();
    sound.preloadAll();
    const waitStart = Date.now();
    while (sound._decodedBuffers.size < 33 && Date.now() - waitStart < 4000) {
      await new Promise((r) => setTimeout(r, 80));
    }
    const texts = Array.from(new Set(window.__CANVAS_TEXTS__ || []));
    const englishTexts = texts.filter((t) => /[A-Za-z]/.test(t));
    return {
      decodedCount: sound._decodedBuffers.size,
      totalUniqueTexts: texts.length,
      englishTexts,
    };
  });

  await ctx.close();

  const ok =
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    httpErrors.length === 0 &&
    mp3Loaded.size === 33 &&
    decodeSummary.decodedCount === 33 &&
    decodeSummary.englishTexts.length === 0 &&
    info.voiceDefault === false &&
    info.soundVoiceDefault === false &&
    info.capsuleClearance >= 10;

  console.log(
    `  [${ok ? "PASS" : "FAIL"}] ${vp.name}: consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}, httpErr=${httpErrors.length}, mp3=${mp3Loaded.size}/33, decoded=${decodeSummary.decodedCount}/33, texts=${decodeSummary.totalUniqueTexts}, english=${decodeSummary.englishTexts.length}, capsuleGap=${info.capsuleClearance.toFixed(1)}px, voiceDefault=${info.voiceDefault}`
  );
  if (!ok) {
    if (consoleErrors.length) console.error("    consoleErrors:", consoleErrors);
    if (pageErrors.length) console.error("    pageErrors:", pageErrors);
    if (httpErrors.length) console.error("    httpErrors:", httpErrors);
    if (decodeSummary.englishTexts.length) console.error("    englishTexts:", decodeSummary.englishTexts);
    process.exitCode = 1;
  }
}

async function main() {
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  try {
    console.log("=== R8 Silky-Swoosh 3-Viewport Playwright E2E Gate ===");
    for (const vp of VIEWPORTS) {
      await auditViewport(browser, url, vp);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
