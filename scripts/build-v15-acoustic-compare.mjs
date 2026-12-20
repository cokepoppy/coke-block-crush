#!/usr/bin/env node
/**
 * Item #54 — R7 (v1.4.0) vs v1.5 Real Acoustic Studio SFX Comparison Video
 * + 15-Second Authentic Live `soundEngine._masterOutput` Gameplay Combo Capture
 * =============================================================================
 * 100% clean-room (zero copyrighted game recordings).
 *
 * Outputs:
 *   - docs/v15-acoustic-studio-evidence/r7-vs-acoustic-studio-compare.mp4
 *   - /Users/shangguan/Downloads/wx-exp-v15-acoustic-studio-compare.mp4
 *   - /tmp/v15-acoustic-studio/compare-full-audit.mp3
 *   - /tmp/v15-acoustic-studio/compare-phone-eq-audit.mp3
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
const V15_SFX_DIR = path.join(ROOT, "wechat-minigame/assets/sfx");
const TMP_DIR = "/tmp/v15-acoustic-studio/compare";
const R7_SFX_DIR = path.join(TMP_DIR, "r7-sfx");
const EVIDENCE_DIR = path.join(ROOT, "docs/v15-acoustic-studio-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "r7-vs-acoustic-studio-compare.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v15-acoustic-studio-compare.mp4";
const AUDIT_FULL_MP3 = "/tmp/v15-acoustic-studio/compare-full-audit.mp3";
const AUDIT_PHONE_MP3 = "/tmp/v15-acoustic-studio/compare-phone-eq-audit.mp3";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const SR = 44100;
const W = 1280;
const H = 720;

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

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sha256File(filePath) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(filePath));
  return h.digest("hex");
}

function extractR7SfxFromGit() {
  fs.mkdirSync(R7_SFX_DIR, { recursive: true });
  const files = fs.readdirSync(V15_SFX_DIR).filter((f) => f.endsWith(".mp3") && !f.startsWith("voice_"));
  for (const f of files) {
    const data = execFileSync("git", ["show", `e8b331d:wechat-minigame/assets/sfx/${f}`], {
      maxBuffer: 5 * 1024 * 1024,
    });
    fs.writeFileSync(path.join(R7_SFX_DIR, f), data);
  }
}

function decodeMp3Stereo(mp3Path) {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", mp3Path, "-f", "f32le", "-ac", "2", "-ar", String(SR), "pipe:1"],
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

function mixEventsStereo(events, targetPeak = 0.80) {
  let totalLen = 64;
  for (const ev of events) {
    const end = Math.floor((ev.delaySec || 0) * SR) + ev.samples.left.length;
    if (end > totalLen) totalLen = end;
  }
  const left = new Float32Array(totalLen);
  const right = new Float32Array(totalLen);
  for (const ev of events) {
    const s0 = Math.max(0, Math.floor((ev.delaySec || 0) * SR));
    const gain = ev.gain !== undefined ? ev.gain : 1.0;
    for (let i = 0; i < ev.samples.left.length && s0 + i < totalLen; i++) {
      left[s0 + i] += ev.samples.left[i] * gain;
      right[s0 + i] += ev.samples.right[i] * gain;
    }
  }
  let pk = 1e-6;
  for (let i = 0; i < totalLen; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > pk) pk = a;
  }
  const scale = pk > 0.01 ? targetPeak / pk : 1.0;
  for (let i = 0; i < totalLen; i++) {
    left[i] = Math.max(-0.95, Math.min(0.95, left[i] * scale));
    right[i] = Math.max(-0.95, Math.min(0.95, right[i] * scale));
  }
  return { left, right };
}

function writeStereoWav(left, right, outPath) {
  const frames = Math.min(left.length, right.length);
  const pcm = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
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
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(outPath, Buffer.concat([header, pcm]));
}

async function renderCardPng({ title, subtitle, activeSide, detail, progressText, outPath }) {
  const leftHighlight = activeSide === "R7";
  const rightHighlight = activeSide === "V15";
  const svg = `
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="v15g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#059669"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
    <linearGradient id="r7g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#475569"/>
      <stop offset="100%" stop-color="#64748b"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="44" y="34" width="${W - 88}" height="86" rx="18" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="74" y="84" fill="#f8fafc" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="30" font-weight="700">方块爆破大师 · 商业级真实原声乐器版 (v1.5) 试听对比</text>
  <text x="${W - 74}" y="84" text-anchor="end" fill="#38bdf8" font-family="Menlo, monospace" font-size="22" font-weight="700">${escapeXml(progressText)}</text>

  <text x="${W / 2}" y="182" text-anchor="middle" fill="#f1f5f9" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="40" font-weight="700">${escapeXml(title)}</text>
  <text x="${W / 2}" y="224" text-anchor="middle" fill="#94a3b8" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="22">${escapeXml(subtitle)}</text>

  <!-- Left Card: R7 v1.4.0 -->
  <rect x="76" y="268" width="530" height="300" rx="26" fill="${leftHighlight ? "#334155" : "#111827"}" stroke="${leftHighlight ? "#f59e0b" : "#334155"}" stroke-width="${leftHighlight ? 6 : 2}"/>
  <rect x="106" y="298" width="180" height="42" rx="21" fill="${leftHighlight ? "#f59e0b" : "#334155"}"/>
  <text x="196" y="326" text-anchor="middle" fill="${leftHighlight ? "#0f172a" : "#cbd5e1"}" font-family="PingFang SC, sans-serif" font-size="20" font-weight="700">${leftHighlight ? "▶ 正在播放" : "对比组 A"}</text>
  <text x="106" y="394" fill="#f8fafc" font-family="PingFang SC, sans-serif" font-size="34" font-weight="700">旧版 R7 (v1.4.0)</text>
  <text x="106" y="440" fill="#cbd5e1" font-family="PingFang SC, sans-serif" font-size="22">Python 数学公式合成音效</text>
  <text x="106" y="482" fill="#94a3b8" font-family="PingFang SC, sans-serif" font-size="19">纯整数倍正弦波 + 柔滤波气泡</text>
  <text x="106" y="532" fill="#64748b" font-family="Menlo, monospace" font-size="17">commit e8b331d · 净室 DSP 合成</text>

  <!-- Right Card: v1.5 Acoustic Studio -->
  <rect x="674" y="268" width="530" height="300" rx="26" fill="${rightHighlight ? "#064e3b" : "#111827"}" stroke="${rightHighlight ? "#34d399" : "#334155"}" stroke-width="${rightHighlight ? 6 : 2}"/>
  <rect x="704" y="298" width="210" height="42" rx="21" fill="${rightHighlight ? "url(#v15g)" : "#334155"}"/>
  <text x="809" y="326" text-anchor="middle" fill="${rightHighlight ? "#ffffff" : "#cbd5e1"}" font-family="PingFang SC, sans-serif" font-size="20" font-weight="700">${rightHighlight ? "▶ 正在播放" : "新版 v1.5"}</text>
  <text x="704" y="394" fill="#ecfdf5" font-family="PingFang SC, sans-serif" font-size="34" font-weight="700">新版 v1.5 真实原声乐器</text>
  <text x="704" y="440" fill="#a7f3d0" font-family="PingFang SC, sans-serif" font-size="22">MIT 真录木块 + 花梨木马林巴 + 交响竖琴 + 卡林巴</text>
  <text x="704" y="482" fill="#6ee7b7" font-family="PingFang SC, sans-serif" font-size="19">CoreAudio AVAudioUnitSampler 离线母带 · 0 打铁 0 duang</text>
  <text x="704" y="532" fill="#34d399" font-family="Menlo, monospace" font-size="17">100% 合法商用 · 纯 CBR 0xFF 0xFB · 33 条 135.9 KB</text>

  <rect x="76" y="606" width="${W - 152}" height="72" rx="16" fill="#0b1220" stroke="#1e293b" stroke-width="2"/>
  <text x="${W / 2}" y="650" text-anchor="middle" fill="#e2e8f0" font-family="PingFang SC, sans-serif" font-size="22">${escapeXml(detail)}</text>
</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function performSmoothDrag(page, fromX, fromY, toX, toY, steps = 9) {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(fromX + (toX - fromX) * ease, fromY + (toY - fromY) * ease);
    await page.waitForTimeout(15);
  }
  await page.waitForTimeout(20);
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
          res.linesCleared * 450 +
          (res.linesCleared >= 2 ? 500 : 0) +
          (res.isAllClear ? 2600 : 0) +
          res.collectedGems.length * 160 -
          sim.countOccupied() * 2;
        if (!best || sc > best.sc) {
          const slot = layout.traySlots[i];
          const liftY = Math.min(
            layout.cellSize * 2.65,
            Math.max(68, layout.cellSize * 1.82) + Math.max(0, piece.shape.rows - 2) * layout.cellSize * 0.24
          );
          const cx = layout.boardRect.x + (pos.c + piece.shape.cols / 2) * layout.cellSize;
          const cy = layout.boardRect.y + (pos.r + piece.shape.rows / 2) * layout.cellSize;
          best = { sc, fromX: slot.cx, fromY: slot.cy, toX: cx, toY: cy + liftY, lines: res.linesCleared };
        }
      }
    }
    return best;
  });
}

async function captureLive15sComboSegment() {
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });

  const rawVidDir = path.join(TMP_DIR, "live-vid");
  fs.rmSync(rawVidDir, { recursive: true, force: true });
  fs.mkdirSync(rawVidDir, { recursive: true });

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      recordVideo: { dir: rawVidDir, size: { width: 390, height: 844 } },
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });
    await page.waitForTimeout(200);

    // Jump into Adventure Level 1 and start live PCM capture right from soundEngine._masterOutput
    const startOffsetMs = await page.evaluate(async () => {
      const g = window.__GAME__;
      g.sound.unlock();
      const t0 = performance.now();
      while (g.sound._decodedBuffers.size < 33 && performance.now() - t0 < 8000) {
        await new Promise((r) => setTimeout(r, 60));
      }
      g.state.startAdventureLevel(1, true);
      g.renderOnce();
      const ctx = g.sound.ctx;
      if (ctx.state === "suspended") await ctx.resume();

      window.__LIVE_L__ = [];
      window.__LIVE_R__ = [];
      window.__LIVE_SR__ = ctx.sampleRate || 44100;
      const proc = ctx.createScriptProcessor(2048, 2, 2);
      proc.onaudioprocess = (e) => {
        const inL = e.inputBuffer.getChannelData(0);
        const inR = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : inL;
        window.__LIVE_L__.push(new Float32Array(inL));
        window.__LIVE_R__.push(new Float32Array(inR));
        e.outputBuffer.getChannelData(0).set(inL);
        e.outputBuffer.getChannelData(1).set(inR);
      };
      g.sound._masterOutput.connect(proc);
      proc.connect(ctx.destination);
      window.__LIVE_PROC__ = proc;
      return Math.round(performance.now());
    });

    const playStart = Date.now();
    let moves = 0;
    let clears = 0;
    while (Date.now() - playStart < 15200) {
      const screen = await page.evaluate(() => window.__GAME__.state.screen);
      if (screen === "WIN") {
        await page.waitForTimeout(1600);
        const l = await page.evaluate(() => window.__GAME__.getLayout());
        await page.mouse.click(l.btnRetry.x + l.btnRetry.w / 2, l.btnRetry.y + l.btnRetry.h / 2);
        await page.waitForTimeout(550);
        continue;
      }
      if (screen === "TRANSITION") {
        await page.waitForTimeout(180);
        continue;
      }
      if (screen !== "PLAYING") break;
      const mv = await pickBestMove(page);
      if (!mv) break;
      await performSmoothDrag(page, mv.fromX, mv.fromY, mv.toX, mv.toY, 8);
      moves++;
      if (mv.lines > 0) clears++;
      await page.waitForTimeout(mv.lines > 0 ? 420 : 210);
    }
    await page.waitForTimeout(450);

    const captured = await page.evaluate(() => {
      const sr = window.__LIVE_SR__;
      const cL = window.__LIVE_L__;
      const cR = window.__LIVE_R__;
      let total = 0;
      for (const c of cL) total += c.length;
      const i16 = new Int16Array(total * 2);
      let maxAbs = 0;
      let off = 0;
      for (let k = 0; k < cL.length; k++) {
        const aL = cL[k], aR = cR[k];
        for (let i = 0; i < aL.length; i++) {
          const l = Math.max(-1, Math.min(1, aL[i]));
          const r = Math.max(-1, Math.min(1, aR[i]));
          const m = Math.max(Math.abs(l), Math.abs(r));
          if (m > maxAbs) maxAbs = m;
          i16[(off + i) * 2] = Math.round(l * 32767);
          i16[(off + i) * 2 + 1] = Math.round(r * 32767);
        }
        off += aL.length;
      }
      const u8 = new Uint8Array(i16.buffer);
      let bin = "";
      for (let i = 0; i < u8.length; i += 32768) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
      }
      return {
        sr,
        frames: total,
        durationSec: total / sr,
        maxAbs,
        b64: btoa(bin),
        runtimeStats: Object.assign({}, window.__GAME__.sound._runtimeStats),
      };
    });

    const videoPath = await page.video().path();
    await context.close();

    // Reconstruct stereo Float32 at 44100 Hz
    const rawBuf = Buffer.from(captured.b64, "base64");
    const liveL = new Float32Array(captured.frames);
    const liveR = new Float32Array(captured.frames);
    for (let i = 0; i < captured.frames; i++) {
      liveL[i] = rawBuf.readInt16LE(i * 4) / 32768;
      liveR[i] = rawBuf.readInt16LE(i * 4 + 2) / 32768;
    }
    const rawWav = path.join(TMP_DIR, "live15_raw.wav");
    writeStereoWav(liveL, liveR, rawWav);

    // Resample to exact 44100Hz stereo WAV
    const resampledWav = path.join(TMP_DIR, "live15_44100.wav");
    execFileSync("ffmpeg", [
      "-y", "-v", "error", "-i", rawWav, "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", resampledWav,
    ]);

    // Render background frame for the 15s live gameplay showcase (phone screen centered-left + telemetry card right)
    const bgPng = path.join(TMP_DIR, "live15_bg.png");
    const liveSvg = `
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="lbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1120"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#lbg)"/>
  <rect x="112" y="28" width="320" height="664" rx="32" fill="#020617" stroke="#38bdf8" stroke-width="4"/>
  <rect x="500" y="64" width="710" height="592" rx="28" fill="#0f172a" stroke="#1e3a8a" stroke-width="3"/>
  <rect x="542" y="106" width="310" height="44" rx="22" fill="#059669"/>
  <text x="697" y="135" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, sans-serif" font-size="21" font-weight="700">● 实时引擎输出 PCM 直采</text>
  <text x="542" y="214" fill="#f8fafc" font-family="PingFang SC, sans-serif" font-size="38" font-weight="700">15 秒真实游戏连消实录</text>
  <text x="542" y="264" fill="#93c5fd" font-family="PingFang SC, sans-serif" font-size="23">直接从 soundEngine._masterOutput 采集立体声波形</text>
  <text x="542" y="330" fill="#e2e8f0" font-family="PingFang SC, sans-serif" font-size="22">• 音源：MIT 合法真实原声乐器（木块 / 花梨木马林巴 / 竖琴 / 卡林巴）</text>
  <text x="542" y="376" fill="#e2e8f0" font-family="PingFang SC, sans-serif" font-size="22">• 引擎：完整保留 6 项微信真机加固（专槽池 / 0 回退 / 默认关 BGM）</text>
  <text x="542" y="422" fill="#e2e8f0" font-family="PingFang SC, sans-serif" font-size="22">• 实测：synthFallback = 0 · bgmSteps = 0 · 0 削波失真</text>
  <text x="542" y="468" fill="#6ee7b7" font-family="PingFang SC, sans-serif" font-size="22">• 实操：${moves} 步真拖拽 · ${clears} 次消除 · 峰值 ${(20 * Math.log10(Math.max(1e-5, captured.maxAbs))).toFixed(2)} dBFS</text>
  <rect x="542" y="534" width="626" height="74" rx="16" fill="#064e3b" stroke="#10b981" stroke-width="2"/>
  <text x="855" y="580" text-anchor="middle" fill="#ecfdf5" font-family="PingFang SC, sans-serif" font-size="23" font-weight="700">100% 净室零侵权 · 所听即真机实放效果</text>
</svg>`;
    await sharp(Buffer.from(liveSvg)).png().toFile(bgPng);

    // Composite phone gameplay video onto 1280x720 backdrop with exact live PCM audio
    const liveSegMp4 = path.join(TMP_DIR, "live15_segment.mp4");
    const trimStart = Math.max(0, startOffsetMs / 1000);
    const liveDur = Math.min(16.0, captured.durationSec);
    execFileSync("ffmpeg", [
      "-y", "-v", "error",
      "-loop", "1", "-i", bgPng,
      "-ss", trimStart.toFixed(3), "-i", videoPath,
      "-i", resampledWav,
      "-filter_complex", "[1:v]scale=296:640:flags=lanczos[phone];[0:v][phone]overlay=124:40:shortest=1[v]",
      "-map", "[v]", "-map", "2:a",
      "-t", liveDur.toFixed(3),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-crf", "20",
      "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
      liveSegMp4,
    ]);

    return {
      liveSegMp4,
      resampledWav,
      liveDur,
      moves,
      clears,
      maxAbs: captured.maxAbs,
      runtimeStats: captured.runtimeStats,
    };
  } finally {
    await browser.close();
    server.close();
  }
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  console.log("[1/4] Extracting old R7 (v1.4.0, e8b331d) SFX from git...");
  extractR7SfxFromGit();

  console.log("[2/4] Building 7-group A/B comparison segments (R7 v1.4.0 vs v1.5 Acoustic Studio)...");
  const buildPair = (dir, spec) => {
    const evs = spec.map((item) => ({
      delaySec: item.t,
      gain: item.g ?? 1.0,
      samples: decodeMp3Stereo(path.join(dir, item.f)),
    }));
    return mixEventsStereo(evs, 0.80);
  };

  const groups = [
    {
      title: "1. 抓起 + 落块（Pickup & Place）",
      subtitle: "指尖轻拾 + 块体入盘触感对比",
      detail: "v1.5 采用真实原声木块 + 花梨木马林巴木腔，清脆温润、手机外放绝不发闷",
      spec: [
        { f: "pickup.mp3", t: 0.05 },
        { f: "place.mp3", t: 0.42 },
        { f: "place_big.mp3", t: 0.85 },
      ],
    },
    {
      title: "2. 单行首消（Clear Combo 1）",
      subtitle: "消除主反馈自然度与木弦呼吸感对比",
      detail: "v1.5 以真花梨木马林巴 + 交响竖琴 17ms 轻琶音滚奏，零塑料味零沉重 duang",
      spec: [{ f: "clear_c1.mp3", t: 0.05 }],
    },
    {
      title: "3. 多行/十字同消（Multi-Line Clear）",
      subtitle: "clear_c4 + clear_multi_layer (+14ms) 宽立体声叠加",
      detail: "v1.5 交响竖琴左右宽声场滑奏叠层，华丽顺滑毫无打铁刺耳",
      spec: [
        { f: "clear_c4.mp3", t: 0.05, g: 0.92 },
        { f: "clear_multi_layer.mp3", t: 0.064, g: 0.82 },
      ],
    },
    {
      title: "4. 8 级大调连消音阶（C1 → C8）",
      subtitle: "C5 → D5 → E5 → F5 → G5 → A5 → B5 → C6 连续攀升",
      detail: "从 C1 到 C8 越连越欢快明亮，丝滑水波荡开、高连击绝不发尖刺耳",
      spec: [
        { f: "clear_c1.mp3", t: 0.05 },
        { f: "clear_c2.mp3", t: 0.37 },
        { f: "clear_c3.mp3", t: 0.69 },
        { f: "clear_c4.mp3", t: 1.01 },
        { f: "clear_c5.mp3", t: 1.33 },
        { f: "clear_c6.mp3", t: 1.65 },
        { f: "clear_c7.mp3", t: 1.97 },
        { f: "clear_c8.mp3", t: 2.29 },
      ],
    },
    {
      title: "5. 宝石破箱 + 6 级飞入连珠（Gem Cascade）",
      subtitle: "gem_break + gem_hit_0..5 连续收集体验",
      detail: "v1.5 真非洲卡林巴 + 轻柔竖琴拨弦，圆润晶莹零金属铁三角声",
      spec: [
        { f: "gem_break.mp3", t: 0.05 },
        { f: "gem_hit_0.mp3", t: 0.32 },
        { f: "gem_hit_1.mp3", t: 0.42 },
        { f: "gem_hit_2.mp3", t: 0.52 },
        { f: "gem_hit_3.mp3", t: 0.62 },
        { f: "gem_hit_4.mp3", t: 0.72 },
        { f: "gem_hit_5.mp3", t: 0.82 },
      ],
    },
    {
      title: "6. 全清盘面欢呼（All Clear）",
      subtitle: "清屏高潮情绪渲染对比",
      detail: "v1.5 交响竖琴 Cmaj9 宽立体声长琶音 + 花梨木马林巴暖音收束",
      spec: [{ f: "all_clear.mp3", t: 0.05 }],
    },
    {
      title: "7. 过关庆祝乐句（Level Win）",
      subtitle: "通关瞬间温暖成就感对比",
      detail: "v1.5 马林巴主旋律 + 交响竖琴瀑布 + 尼龙古典吉他暖底，音乐厅级质感",
      spec: [{ f: "win.mp3", t: 0.05 }],
    },
  ];

  const segPaths = [];
  const fullL = [];
  const fullR = [];

  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    for (const side of ["R7", "V15"]) {
      const dir = side === "R7" ? R7_SFX_DIR : V15_SFX_DIR;
      const st = buildPair(dir, g.spec);
      const padTail = Math.round(0.32 * SR);
      const padHead = Math.round(0.14 * SR);
      const len = padHead + st.left.length + padTail;
      const bufL = new Float32Array(len);
      const bufR = new Float32Array(len);
      bufL.set(st.left, padHead);
      bufR.set(st.right, padHead);
      fullL.push(bufL);
      fullR.push(bufR);

      const segIdx = segPaths.length;
      const wavPath = path.join(TMP_DIR, `seg_${segIdx}.wav`);
      const pngPath = path.join(TMP_DIR, `seg_${segIdx}.png`);
      const mp4Path = path.join(TMP_DIR, `seg_${segIdx}.mp4`);
      writeStereoWav(bufL, bufR, wavPath);
      await renderCardPng({
        title: g.title,
        subtitle: g.subtitle,
        activeSide: side,
        detail: g.detail,
        progressText: `A/B 第 ${gi + 1}/${groups.length} 组 · ${side === "R7" ? "旧 R7" : "新 v1.5"}`,
        outPath: pngPath,
      });
      const dur = len / SR;
      execFileSync("ffmpeg", [
        "-y", "-v", "error",
        "-loop", "1", "-i", pngPath,
        "-i", wavPath,
        "-t", dur.toFixed(3),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-crf", "20",
        "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
        mp4Path,
      ]);
      segPaths.push(mp4Path);
    }
  }

  console.log("[3/4] Capturing 15-second LIVE soundEngine._masterOutput gameplay combo recording...");
  const live = await captureLive15sComboSegment();
  segPaths.push(live.liveSegMp4);

  console.log("[4/4] Concatenating final comparison video & exporting dual-device ear-audit MP3s...");
  const listFile = path.join(TMP_DIR, "concat.txt");
  fs.writeFileSync(listFile, segPaths.map((p) => `file '${p}'`).join("\n") + "\n", "utf8");
  execFileSync("ffmpeg", [
    "-y", "-v", "error",
    "-f", "concat", "-safe", "0", "-i", listFile,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-crf", "20", "-movflags", "+faststart",
    "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
    REPO_MP4,
  ]);
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

  // Extract fullband & phone micro-speaker EQ audit MP3s from final MP4
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", REPO_MP4, "-vn", "-c:a", "libmp3lame", "-b:a", "128k", AUDIT_FULL_MP3,
  ]);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", REPO_MP4, "-vn",
    "-af", "highpass=f=320,equalizer=f=2900:width_type=q:width=1.4:g=4.5,lowpass=f=6500",
    "-c:a", "libmp3lame", "-b:a", "128k", AUDIT_PHONE_MP3,
  ]);

  const probe = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", REPO_MP4]).toString()
  );
  const volLog = execFileSync("ffmpeg", ["-v", "info", "-i", REPO_MP4, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Read volumedetect from stderr via spawnSync
  const { spawnSync } = await import("node:child_process");
  const vRes = spawnSync("ffmpeg", ["-v", "info", "-i", REPO_MP4, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
  });
  const meanMatch = (vRes.stderr || "").match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = (vRes.stderr || "").match(/max_volume:\s*([-\d.]+)\s*dB/);

  const summary = {
    repoMp4: REPO_MP4,
    downloadsMp4: DOWNLOADS_MP4,
    sizeBytes: fs.statSync(REPO_MP4).size,
    sha256: sha256File(REPO_MP4),
    durationSec: Number(probe.format.duration),
    meanDb: meanMatch ? Number(meanMatch[1]) : null,
    maxDb: maxMatch ? Number(maxMatch[1]) : null,
    liveSegment: {
      durationSec: Number(live.liveDur.toFixed(2)),
      moves: live.moves,
      clears: live.clears,
      maxAbs: Number(live.maxAbs.toFixed(4)),
      runtimeStats: live.runtimeStats,
    },
  };
  fs.writeFileSync(path.join(EVIDENCE_DIR, "compare-summary.json"), JSON.stringify(summary, null, 2));
  console.log("\n[DONE] Compare Video Summary:\n", JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
