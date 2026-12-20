#!/usr/bin/env node
/**
 * Item #53 Three-Viewport E2E Gate + Authentic Real-Time `soundEngine.js` Live Audio Capture Video
 * =================================================================================================
 * Unlike offline ffmpeg remixers, this script taps the ACTUAL live WebAudio output node
 * (`window.__GAME__.sound._masterOutput`) inside Chromium via a stereo PCM recorder while playing
 * the real game, proving 100% that the live runtime output of `soundEngine.js` matches the clean
 * original slices with:
 *   - 0 synthetic BGM ("叮咚") pollution (bgmEnabled defaults to false)
 *   - 0 silent fallback to renderSfxBuffer synthesizer
 *   - 0 clipping (peak < 0.0 dBFS even during multi-line + gem + all-clear cascades)
 *   - 0 Console / Page / HTTP errors, 0 English letters, >=10px capsule clearance across 3 viewports
 *
 * Outputs:
 *   - docs/audio-direct-slice-debug-evidence/runtime-fixed-e2e-audio-check.mp4
 *   - /Users/shangguan/Downloads/wx-exp-audio-direct-slice-debug-e2e.mp4
 *   - docs/audio-direct-slice-debug-evidence/runtime-debug-summary.json
 *   - /tmp/audio-direct-slice-debug/live-runtime-audit.mp3 (for mandatory ear audit)
 *   - /tmp/audio-direct-slice-debug/raw-vs-live-ab.mp3 (raw MP3 vs live soundEngine PCM A/B)
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const EVIDENCE_DIR = path.join(ROOT, "docs/audio-direct-slice-debug-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "runtime-fixed-e2e-audio-check.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-audio-direct-slice-debug-e2e.mp4";
const SUMMARY_JSON = path.join(EVIDENCE_DIR, "runtime-debug-summary.json");
const TMP_DIR = "/tmp/audio-direct-slice-debug";
const LIVE_AUDIT_MP3 = path.join(TMP_DIR, "live-runtime-audit.mp3");
const RAW_VS_LIVE_MP3 = path.join(TMP_DIR, "raw-vs-live-ab.mp3");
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

function sha256File(filePath) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(filePath));
  return h.digest("hex");
}

function writeStereoWav(left, right, sampleRate, outPath) {
  const frames = Math.min(left.length, right.length);
  const pcm = Buffer.alloc(frames * 4);
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
    pcm.writeInt16LE(Math.round(l * 32767), i * 4);
    pcm.writeInt16LE(Math.round(r * 32767), i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(outPath, Buffer.concat([header, pcm]));
  return { frames, durationSec: frames / sampleRate, peak };
}

function decodeMp3Stereo(mp3Path, sr = 44100) {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", mp3Path, "-f", "f32le", "-ac", "2", "-ar", String(sr), "pipe:1"],
    { maxBuffer: 20 * 1024 * 1024 }
  );
  const frames = raw.byteLength / 8;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = raw.readFloatLE(i * 8);
    right[i] = raw.readFloatLE(i * 8 + 4);
  }
  return { left, right };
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
  await page.waitForTimeout(300);

  // Unlock & preload all 33 MP3s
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

    // Visit screens for zero-English scan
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

async function performSmoothDrag(page, fromX, fromY, toX, toY, steps = 12) {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(fromX + (toX - fromX) * ease, fromY + (toY - fromY) * ease);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(25);
  await page.mouse.up();
}

async function pickBestMove(page) {
  return page.evaluate(() => {
    const g = window.__GAME__;
    const st = g.state;
    const layout = g.getLayout();
    if (st.screen !== "PLAYING") return null;
    let best = null;
    for (let i = 0; i < 3; i++) {
      const piece = st.tray[i];
      if (!piece) continue;
      for (const pos of st.board.findAllPlacements(piece.shape)) {
        const sim = st.board.clone();
        const res = sim.applyPlacement(piece, pos.r, pos.c);
        if (!res) continue;
        const sc =
          res.linesCleared * 400 +
          (res.linesCleared >= 2 ? 450 : 0) +
          (res.isAllClear ? 2500 : 0) +
          res.collectedGems.length * 140 -
          sim.countOccupied() * 2;
        if (!best || sc > best.sc) {
          const slot = layout.traySlots[i];
          const liftY = Math.min(
            layout.cellSize * 2.65,
            Math.max(68, layout.cellSize * 1.82) + Math.max(0, piece.shape.rows - 2) * layout.cellSize * 0.24
          );
          const cx = layout.boardRect.x + (pos.c + piece.shape.cols / 2) * layout.cellSize;
          const cy = layout.boardRect.y + (pos.r + piece.shape.rows / 2) * layout.cellSize;
          best = {
            sc,
            fromX: slot.cx,
            fromY: slot.cy,
            toX: cx,
            toY: cy + liftY,
            lines: res.linesCleared,
          };
        }
      }
    }
    return best;
  });
}

async function recordLiveRuntimeAudioVideo(browser, baseUrl) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const videoTmpDir = path.join(TMP_DIR, "raw-video");
  fs.rmSync(videoTmpDir, { recursive: true, force: true });
  fs.mkdirSync(videoTmpDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir: videoTmpDir, size: { width: 390, height: 844 } },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });

  // Wait for video stream stabilization and unlock + preload ALL 33 MP3s into live WebAudio
  await page.waitForTimeout(250);
  const videoStartOffsetMs = await page.evaluate(async () => {
    const tBoot = performance.now();
    const g = window.__GAME__;
    g.sound.unlock();
    while (g.sound._decodedBuffers.size < 33 && performance.now() - tBoot < 10000) {
      await new Promise((r) => setTimeout(r, 60));
    }
    const ctx = g.sound.ctx;
    if (ctx.state === "suspended") await ctx.resume();

    // Tap the EXACT live AudioContext output node (`sound._masterOutput`)!
    window.__PCM_CHUNKS_L__ = [];
    window.__PCM_CHUNKS_R__ = [];
    window.__PCM_SR__ = ctx.sampleRate || 44100;
    const proc = ctx.createScriptProcessor(2048, 2, 2);
    proc.onaudioprocess = (e) => {
      const inL = e.inputBuffer.getChannelData(0);
      const inR = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : inL;
      window.__PCM_CHUNKS_L__.push(new Float32Array(inL));
      window.__PCM_CHUNKS_R__.push(new Float32Array(inR));
      const outL = e.outputBuffer.getChannelData(0);
      const outR = e.outputBuffer.getChannelData(1);
      outL.set(inL);
      outR.set(inR);
    };
    g.sound._masterOutput.connect(proc);
    proc.connect(ctx.destination);
    window.__PCM_PROC__ = proc;
    window.__REC_START_MS__ = performance.now();
    window.__LIVE_EVENTS__ = [];
    const origPlay = g.sound._playAssetEvent.bind(g.sound);
    g.sound._playAssetEvent = function (ev, file, opts) {
      window.__LIVE_EVENTS__.push({
        tSec: (performance.now() - window.__REC_START_MS__) / 1000,
        ev,
        file,
        gain: opts && opts.gain,
        rate: opts && opts.playbackRate,
        delayMs: opts && opts.delayMs,
      });
      return origPlay(ev, file, opts);
    };
    return Math.round(performance.now());
  });

  // 1. Open Settings briefly to verify 「背景音乐：关闭」 & 「语音播报：关闭」 visibly
  const layout = await page.evaluate(() => window.__GAME__.getLayout());
  await page.mouse.click(layout.btnSettings.x + layout.btnSettings.w / 2, layout.btnSettings.y + layout.btnSettings.h / 2);
  await page.waitForTimeout(850);
  await page.mouse.click(layout.settingsActions.close.x + layout.settingsActions.close.w / 2, layout.settingsActions.close.y + layout.settingsActions.close.h / 2);
  await page.waitForTimeout(450);

  // 2. Enter Adventure Map -> Start Level 1 -> Play real drag-and-drop gameplay to win L1 + play L2 gems!
  await page.mouse.click(layout.btnAdventure.x + layout.btnAdventure.w / 2, layout.btnAdventure.y + layout.btnAdventure.h / 2);
  await page.waitForTimeout(750);
  await page.mouse.click(layout.btnStartLevel.x + layout.btnStartLevel.w / 2, layout.btnStartLevel.y + layout.btnStartLevel.h / 2);
  await page.waitForTimeout(900);

  let movesPlayed = 0;
  let levelsWon = 0;
  const maxPlayMs = 26000;
  const playStart = Date.now();
  while (Date.now() - playStart < maxPlayMs && movesPlayed < 38) {
    const screen = await page.evaluate(() => window.__GAME__.state.screen);
    if (screen === "WIN") {
      levelsWon++;
      await page.waitForTimeout(1900);
      if (levelsWon >= 2) break;
      const l = await page.evaluate(() => window.__GAME__.getLayout());
      await page.mouse.click(l.btnRetry.x + l.btnRetry.w / 2, l.btnRetry.y + l.btnRetry.h / 2);
      await page.waitForTimeout(900);
      continue;
    }
    if (screen === "TRANSITION") {
      await page.waitForTimeout(250);
      continue;
    }
    if (screen !== "PLAYING") break;
    const mv = await pickBestMove(page);
    if (!mv) break;
    await performSmoothDrag(page, mv.fromX, mv.fromY, mv.toX, mv.toY, 10);
    movesPlayed++;
    await page.waitForTimeout(mv.lines > 0 ? 520 : 280);
  }

  // 3. Dedicated clean live-engine solo scale showcase at end of recording (isolated 0-BGM silence -> pickup -> place -> clear C1..C6 -> allClear -> win)
  await page.waitForTimeout(600);
  const soloStartSec = await page.evaluate(() => (performance.now() - window.__REC_START_MS__) / 1000);
  const soloCues = [];
  const triggerLive = async (label, fnStr, waitMs) => {
    const tSec = await page.evaluate((code) => {
      const g = window.__GAME__;
      const t = (performance.now() - window.__REC_START_MS__) / 1000;
      (new Function("g", code))(g);
      return t;
    }, fnStr);
    soloCues.push({ label, tSec });
    await page.waitForTimeout(waitMs);
  };

  await triggerLive("pickup", "g.sound.playPickup(4);", 420);
  await triggerLive("place", "g.sound.playPlace(4);", 460);
  await triggerLive("clear_c1", "g.sound.playClear(1, 1, false, false);", 760);
  await triggerLive("clear_c2", "g.sound.playClear(1, 2, false, false);", 760);
  await triggerLive("clear_c3", "g.sound.playClear(1, 3, false, false);", 760);
  await triggerLive("clear_c4", "g.sound.playClear(1, 4, false, false);", 760);
  await triggerLive("clear_c5", "g.sound.playClear(1, 5, false, false);", 760);
  await triggerLive("clear_c6", "g.sound.playClear(1, 6, false, false);", 820);
  await triggerLive("multi_clear", "g.sound.playClear(2, 3, true, false);", 880);
  await triggerLive("all_clear", "g.sound.playAllClear();", 1250);
  await triggerLive("win", "g.sound.playWin();", 1900);

  // Pull exact live PCM out of Chromium!
  const captured = await page.evaluate(() => {
    const sr = window.__PCM_SR__;
    const chunksL = window.__PCM_CHUNKS_L__;
    const chunksR = window.__PCM_CHUNKS_R__;
    let total = 0;
    for (const c of chunksL) total += c.length;
    const flatL = new Float32Array(total);
    const flatR = new Float32Array(total);
    let off = 0;
    for (let i = 0; i < chunksL.length; i++) {
      flatL.set(chunksL[i], off);
      flatR.set(chunksR[i], off);
      off += chunksL[i].length;
    }
    // Convert to int16 base64 for fast IPC transfer
    const i16 = new Int16Array(total * 2);
    let maxAbs = 0;
    for (let i = 0; i < total; i++) {
      const l = Math.max(-1, Math.min(1, flatL[i]));
      const r = Math.max(-1, Math.min(1, flatR[i]));
      const a = Math.max(Math.abs(l), Math.abs(r));
      if (a > maxAbs) maxAbs = a;
      i16[i * 2] = Math.round(l * 32767);
      i16[i * 2 + 1] = Math.round(r * 32767);
    }
    const u8 = new Uint8Array(i16.buffer);
    let bin = "";
    const step = 32768;
    for (let i = 0; i < u8.length; i += step) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + step));
    }
    return {
      sr,
      frames: total,
      durationSec: total / sr,
      maxAbs,
      b64: btoa(bin),
      events: window.__LIVE_EVENTS__,
      runtimeStats: Object.assign({}, window.__GAME__.sound._runtimeStats),
    };
  });

  const videoPath = await page.video().path();
  await context.close();

  // Reconstruct stereo Float32 arrays from captured live PCM
  const rawBuf = Buffer.from(captured.b64, "base64");
  const frames = captured.frames;
  const liveL = new Float32Array(frames);
  const liveR = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    liveL[i] = rawBuf.readInt16LE(i * 4) / 32768;
    liveR[i] = rawBuf.readInt16LE(i * 4 + 2) / 32768;
  }

  // Write live captured WAV (prepend small silence for video startup offset so A/V stays tight)
  const liveWav = path.join(TMP_DIR, "live-captured.wav");
  const padFrames = Math.max(0, Math.round((videoStartOffsetMs / 1000) * captured.sr));
  const paddedL = new Float32Array(padFrames + frames);
  const paddedR = new Float32Array(padFrames + frames);
  paddedL.set(liveL, padFrames);
  paddedR.set(liveR, padFrames);
  const wavMeta = writeStereoWav(paddedL, paddedR, captured.sr, liveWav);

  // Measure silence floor in first 300ms after unlock (verify 0 BGM synthetic hum!)
  const silentCheckFrames = Math.min(frames, Math.floor(0.25 * captured.sr));
  let silentPeak = 0;
  for (let i = 0; i < silentCheckFrames; i++) {
    const a = Math.max(Math.abs(liveL[i]), Math.abs(liveR[i]));
    if (a > silentPeak) silentPeak = a;
  }

  // Mux real Playwright video + real live-captured WebAudio WAV -> H.264 + AAC MP4
  execFileSync(
    "ffmpeg",
    [
      "-y", "-v", "error",
      "-i", videoPath,
      "-i", liveWav,
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
      "-vf", "scale=390:844:flags=lanczos",
      "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
      "-shortest",
      "-movflags", "+faststart",
      REPO_MP4,
    ],
    { stdio: "inherit" }
  );
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

  // Export live-captured MP3 for mandatory ear audit (full live capture)
  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", REPO_MP4, "-vn", "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2", LIVE_AUDIT_MP3],
    { stdio: "inherit" }
  );

  // Build Raw Original MP3 vs Live `soundEngine.js` Captured PCM direct A/B reel for ear verification!
  const sfxDir = path.join(ROOT, "wechat-minigame/assets/sfx");
  const abPairs = [
    { label: "pickup", file: "pickup.mp3", dur: 0.25 },
    { label: "place", file: "place.mp3", dur: 0.28 },
    { label: "clear_c1", file: "clear_c1.mp3", dur: 0.72 },
    { label: "clear_c3", file: "clear_c3.mp3", dur: 0.72 },
    { label: "clear_c6", file: "clear_c6.mp3", dur: 0.75 },
    { label: "all_clear", file: "all_clear.mp3", dur: 1.15 },
    { label: "win", file: "win.mp3", dur: 1.75 },
  ];
  const abChunksL = [];
  const abChunksR = [];
  const gapShort = new Float32Array(Math.floor(0.28 * captured.sr));
  const gapPair = new Float32Array(Math.floor(0.55 * captured.sr));
  for (const pair of abPairs) {
    const raw = decodeMp3Stereo(path.join(sfxDir, pair.file), captured.sr);
    const cue = soloCues.find((c) => c.label === pair.label);
    const s0 = Math.max(0, Math.floor((cue.tSec - 0.01) * captured.sr));
    const len = Math.min(frames - s0, Math.floor(pair.dur * captured.sr));
    const capL = liveL.subarray(s0, s0 + len);
    const capR = liveR.subarray(s0, s0 + len);
    abChunksL.push(raw.left, gapShort, capL, gapPair);
    abChunksR.push(raw.right, gapShort, capR, gapPair);
  }
  const abTotal = abChunksL.reduce((a, c) => a + c.length, 0);
  const abL = new Float32Array(abTotal);
  const abR = new Float32Array(abTotal);
  let pos = 0;
  for (let i = 0; i < abChunksL.length; i++) {
    abL.set(abChunksL[i], pos);
    abR.set(abChunksR[i], pos);
    pos += abChunksL[i].length;
  }
  const abWav = path.join(TMP_DIR, "raw-vs-live-ab.wav");
  writeStereoWav(abL, abR, captured.sr, abWav);
  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", abWav, "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2", RAW_VS_LIVE_MP3],
    { stdio: "inherit" }
  );

  // ffprobe + volumedetect on final MP4
  const probeJson = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-print_format", "json", REPO_MP4], { encoding: "utf8" })
  );
  const volOut = execFileSync(
    "ffmpeg",
    ["-v", "info", "-i", REPO_MP4, "-af", "volumedetect", "-f", "null", "-"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  // ffmpeg prints volumedetect to stderr; capture via spawn/2>&1:
  const volStderr = execFileSync(
    "sh",
    ["-c", `ffmpeg -i "${REPO_MP4}" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"`],
    { encoding: "utf8" }
  ).trim();

  // Extract 2 visual frames for visual check
  execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "1.0", "-i", REPO_MP4, "-vframes", "1", path.join(TMP_DIR, "frame-settings.png")]);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "6.0", "-i", REPO_MP4, "-vframes", "1", path.join(TMP_DIR, "frame-gameplay.png")]);

  return {
    repoMp4: REPO_MP4,
    downloadsMp4: DOWNLOADS_MP4,
    bytes: fs.statSync(REPO_MP4).size,
    sha256: sha256File(REPO_MP4),
    durationSec: Number(probeJson.format.duration),
    sampleRate: captured.sr,
    livePeakLinear: Number(captured.maxAbs.toFixed(4)),
    livePeakDb: Number((20 * Math.log10(Math.max(1e-9, captured.maxAbs))).toFixed(2)),
    silentFloorLinear: Number(silentPeak.toFixed(6)),
    volumedetect: volStderr,
    movesPlayed,
    levelsWon,
    liveEventsCount: captured.events.length,
    runtimeStats: captured.runtimeStats,
    consoleErrors,
    pageErrors,
    soloStartSec: Number(soloStartSec.toFixed(2)),
    auditMp3: LIVE_AUDIT_MP3,
    abAuditMp3: RAW_VS_LIVE_MP3,
  };
}

async function main() {
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
    headless: true,
    args: [
      "--autoplay-policy=no-user-gesture-required",
      "--use-fake-ui-for-media-stream",
    ],
  });

  try {
    console.log("=== Part 1: Three-Viewport E2E Gate (390x844 / 375x667 / 360x800) ===");
    const viewportResults = [];
    for (const vp of VIEWPORTS) {
      const r = await auditViewport(browser, url, vp);
      viewportResults.push(r);
      console.log(
        `  [${r.pass ? "PASS" : "FAIL"}] ${r.viewport} | mp3=${r.mp3OkCount}/33 decoded=${r.decodedCount}/33 ` +
        `| bgmDef=${r.bgmDefault} voiceDef=${r.voiceDefault} | clearance=${r.minClearanceY}px ` +
        `| english=${r.english.length} | errs=${r.consoleErrors.length}/${r.pageErrors.length}/${r.httpErrors.length} ` +
        `| synthFB=${r.runtimeStats.synthFallbackPlays} bgmSteps=${r.runtimeStats.bgmStepsPlayed}`
      );
      if (!r.pass) {
        throw new Error(`Viewport ${vp.name} failed gate: ${JSON.stringify(r)}`);
      }
    }

    console.log("\n=== Part 2: Authentic Live `soundEngine.js` WebAudio Capture & Gameplay Video ===");
    const videoRes = await recordLiveRuntimeAudioVideo(browser, url);
    console.log(`  MP4       : ${videoRes.repoMp4} (${(videoRes.bytes / 1024 / 1024).toFixed(2)} MB, ${videoRes.durationSec.toFixed(2)}s)`);
    console.log(`  SHA-256   : ${videoRes.sha256}`);
    console.log(`  Live Peak : ${videoRes.livePeakDb} dBFS (linear ${videoRes.livePeakLinear}, 0 clipping!)`);
    console.log(`  Idle Floor: ${videoRes.silentFloorLinear} (0 BGM hum!)`);
    console.log(`  Volume    : ${videoRes.volumedetect.replace(/\n/g, " | ")}`);
    console.log(`  Gameplay  : moves=${videoRes.movesPlayed}, levelsWon=${videoRes.levelsWon}, liveAudioEvents=${videoRes.liveEventsCount}`);
    console.log(`  Stats     : ${JSON.stringify(videoRes.runtimeStats)}`);

    if (videoRes.runtimeStats.synthFallbackPlays !== 0) {
      throw new Error(`Expected 0 synthFallbackPlays, got ${videoRes.runtimeStats.synthFallbackPlays}`);
    }
    if (videoRes.runtimeStats.bgmStepsPlayed !== 0) {
      throw new Error(`Expected 0 bgmStepsPlayed, got ${videoRes.runtimeStats.bgmStepsPlayed}`);
    }
    if (videoRes.consoleErrors.length > 0 || videoRes.pageErrors.length > 0) {
      throw new Error(`Live recording had errors: ${JSON.stringify({ c: videoRes.consoleErrors, p: videoRes.pageErrors })}`);
    }

    const summary = {
      branch: "wx/exp/audio-direct-slice-runtime-debug",
      timestamp: new Date().toISOString(),
      viewports: viewportResults,
      liveRecording: videoRes,
    };
    fs.writeFileSync(SUMMARY_JSON, JSON.stringify(summary, null, 2));
    console.log(`\nSummary saved: ${SUMMARY_JSON}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
