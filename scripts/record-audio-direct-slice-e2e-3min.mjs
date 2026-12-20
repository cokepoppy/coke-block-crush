#!/usr/bin/env node
/**
 * 3-minute (175-195s) audible real-click & smooth-drag Playwright E2E acceptance video recorder
 * for Item #51 Direct-Slice Exp (`wx/exp/audio-direct-slice-exp`).
 *
 * Full Choreographed Showcase:
 *  1. Home (`方块爆破大师` + safe-area Game Club button) -> Settings confirming 「语音播报：关闭」 default -> Close
 *  2. Adventure Map (Monet 2D vector portrait + 96-piece Monet mosaic gallery + 12 pills + level title CTA) -> Start L1
 *  3. Play L1 -> L2 -> opening moves of L3 with 「语音播报」 OFF (0 voice events, full R3 liquid-crystal SFX + harp-celesta BGM)
 *     - Showcases multi-line/cross clears, starburst VFX, All-Clear, Win Monet 96-piece unlock badge & L2 interstitial
 *  4. Mid-L3: Open Settings -> toggle 「语音播报」 ON -> finish L3 showcasing optional voiceover
 *  5. L4 genuine spatial deadlock:
 *     - Ad cancel -> board 100% unchanged
 *     - Ad error -> board 100% unchanged (zero free revive)
 *     - Ad complete -> central 4x4 rescue blast & continue playing
 *     - Interstitial >= 90s cooldown guard check
 *  6. Classic Mode finale until ~183s
 *
 * Dual-archives final H.264 + AAC 44.1kHz Stereo MP4 to:
 *   1. `docs/audio-direct-slice-exp-evidence/e2e-direct-slice-390x844-3min.mp4`
 *   2. `/Users/shangguan/Downloads/wx-exp-audio-direct-slice-e2e-3min.mp4`
 * Also exports a 30s stereo MP3 audit clip + 3 video frames for mandatory ear & visual audits.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const { renderBgmStepBuffer } = require("../wechat-minigame/src/audio/soundEngine.js");

const ROOT = process.cwd();
const EVIDENCE_DIR = path.join(ROOT, "docs/audio-direct-slice-exp-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "e2e-direct-slice-390x844-3min.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-audio-direct-slice-e2e-3min.mp4";
const SUMMARY_JSON = path.join(EVIDENCE_DIR, "e2e-direct-slice-summary.json");
const TMP_DIR = "/tmp/audio-direct-slice-exp/e2e-3min";
const AUDIT_MP3 = "/tmp/audio-direct-slice-exp/e2e-direct-slice-audit-30s.mp3";

const TARGET_TOTAL_SEC = 183;
const MIN_DURATION_SEC = 175;
const MAX_DURATION_SEC = 195;
const MAX_SIZE_BYTES = 15 * 1024 * 1024;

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

function sha256File(filePath) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(filePath));
  return h.digest("hex");
}

const SFX_DIR = path.join(ROOT, "wechat-minigame/assets/sfx");

function decodeMp3Stereo(fileName, sr = 44100) {
  const mp3Path = path.join(SFX_DIR, fileName);
  if (!fs.existsSync(mp3Path)) throw new Error(`Missing MP3 asset: ${mp3Path}`);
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

function resampleLinear(src, rate) {
  if (!rate || Math.abs(rate - 1.0) < 0.001) return src;
  const outLen = Math.max(16, Math.floor(src.length / rate));
  const out = new Float32Array(outLen);
  const maxIdx = src.length - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * rate;
    const i0 = Math.floor(pos);
    const i1 = Math.min(maxIdx, i0 + 1);
    const frac = pos - i0;
    out[i] = src[i0] * (1 - frac) + src[i1] * frac;
  }
  return out;
}

function synthesizeRealMp3Wav(events, durationSec, wavPath) {
  const sr = 44100;
  const totalSamples = Math.ceil((durationSec + 1.8) * sr);
  const mixL = new Float32Array(totalSamples);
  const mixR = new Float32Array(totalSamples);
  const rawCache = new Map();
  const rateCache = new Map();

  // Gentle R2/R3 harp-celesta BGM bed (-21 dB so crystal SFX always pop cleanly)
  const bgmStepSec = 60 / 108;
  for (let step = 0, t = 0.6; t < durationSec - 0.5; step++, t += bgmStepSec) {
    const bgmBuf = renderBgmStepBuffer(step % 16, sr);
    const startIdx = Math.floor(t * sr);
    const endIdx = Math.min(totalSamples, startIdx + bgmBuf.length);
    for (let i = startIdx, j = 0; i < endIdx; i++, j++) {
      const v = bgmBuf[j] * 0.48;
      mixL[i] += v;
      mixR[i] += v;
    }
  }

  for (const ev of events) {
    if (!ev.assetFile) continue;
    const delaySec = Math.max(0, Number(ev.delayMs) || 0) / 1000;
    const startIdx = Math.max(0, Math.floor(((ev.tSec || 0) + delaySec) * sr));
    if (startIdx >= totalSamples) continue;

    let baseBuf = rawCache.get(ev.assetFile);
    if (!baseBuf) {
      baseBuf = decodeMp3Stereo(ev.assetFile, sr);
      rawCache.set(ev.assetFile, baseBuf);
    }

    const rate = Number(ev.playbackRate) || 1.0;
    const rKey = `${ev.assetFile}@${rate.toFixed(4)}`;
    let buf = rateCache.get(rKey);
    if (!buf) {
      buf = {
        left: resampleLinear(baseBuf.left, rate),
        right: resampleLinear(baseBuf.right, rate),
      };
      rateCache.set(rKey, buf);
    }

    const gain = ev.gain !== undefined ? Number(ev.gain) : 1.0;
    const endIdx = Math.min(totalSamples, startIdx + buf.left.length);
    for (let i = startIdx, j = 0; i < endIdx; i++, j++) {
      mixL[i] += buf.left[j] * gain;
      mixR[i] += buf.right[j] * gain;
    }
  }

  let peak = 0;
  const tanhNorm = Math.tanh(1.16);
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.tanh(Math.max(-1.8, Math.min(1.8, mixL[i])) * 1.16) / tanhNorm;
    const r = Math.tanh(Math.max(-1.8, Math.min(1.8, mixR[i])) * 1.16) / tanhNorm;
    mixL[i] = l;
    mixR[i] = r;
    const av = Math.max(Math.abs(l), Math.abs(r));
    if (av > peak) peak = av;
  }

  const targetPeak = 0.64;
  const gainScale = peak > 0.01 ? Math.min(1.25, targetPeak / peak) : 1.0;

  const pcm = Buffer.alloc(totalSamples * 4);
  for (let i = 0; i < totalSamples; i++) {
    const outL = Math.max(-0.88, Math.min(0.88, mixL[i] * gainScale));
    const outR = Math.max(-0.88, Math.min(0.88, mixR[i] * gainScale));
    pcm.writeInt16LE(Math.round(outL * 32767), i * 4);
    pcm.writeInt16LE(Math.round(outR * 32767), i * 4 + 2);
  }

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(wavPath, Buffer.concat([header, pcm]));
}

async function injectHooks(page) {
  await page.evaluate(() => {
    window.__E2E_START_MS__ = performance.now();
    window.__E2E_AUDIO_EVENTS__ = [];
    window.__E2E_INTERSTITIAL_LOG__ = [];
    window.__E2E_DEALER_STATS__ = {
      racksDealt: 0,
      totalPieces: 0,
      totalCells: 0,
      dot1Count: 0,
      size2Count: 0,
      shapeHistogram: {},
      multiLineClears: 0,
      crossClears: 0,
      maxLinesSingleMove: 0,
      totalClears: 0,
    };

    const sound = window.__GAME__.sound;
    const origPlayAsset = sound._playAssetEvent.bind(sound);
    sound._playAssetEvent = function (eventName, assetFile, opts) {
      const o = opts || {};
      window.__E2E_AUDIO_EVENTS__.push({
        tSec: (performance.now() - window.__E2E_START_MS__) / 1000,
        eventName,
        assetFile,
        gain: o.gain !== undefined ? o.gain : 1.0,
        playbackRate: o.playbackRate !== undefined ? o.playbackRate : 1.0,
        delayMs: o.delayMs || 0,
        category: o.category || "sfx",
        voiceEnabledAtEvent: sound.voiceEnabled,
      });
      return origPlayAsset(eventName, assetFile, opts);
    };

    const ads = window.__GAME__.ads;
    const origInterstitial = ads.showInterstitial.bind(ads);
    ads.showInterstitial = async function (opts) {
      const res = await origInterstitial(opts);
      window.__E2E_INTERSTITIAL_LOG__.push({
        tSec: Number(((performance.now() - window.__E2E_START_MS__) / 1000).toFixed(2)),
        result: res,
      });
      return res;
    };

    const st = window.__GAME__.state;
    const recordRack = (rack) => {
      if (!Array.isArray(rack)) return;
      const ds = window.__E2E_DEALER_STATS__;
      ds.racksDealt++;
      for (const p of rack) {
        if (!p || !p.shape) continue;
        const cells = p.shape.cells ? p.shape.cells.length : 0;
        ds.totalPieces++;
        ds.totalCells += cells;
        if (cells === 1 || p.shape.id === "dot1") ds.dot1Count++;
        if (cells === 2) ds.size2Count++;
        ds.shapeHistogram[p.shape.id] = (ds.shapeHistogram[p.shape.id] || 0) + 1;
      }
    };
    const origDeal = st._dealNextRack.bind(st);
    st._dealNextRack = function (isRescue) {
      const res = origDeal(isRescue);
      recordRack(this.tray);
      return res;
    };
    const origPlace = st.placePiece.bind(st);
    st.placePiece = function (slotIndex, row, col, layout) {
      const res = origPlace(slotIndex, row, col, layout);
      if (res && res.linesCleared > 0) {
        const ds = window.__E2E_DEALER_STATS__;
        ds.totalClears++;
        if (res.linesCleared >= 2) ds.multiLineClears++;
        if (res.clearedRows && res.clearedRows.length > 0 && res.clearedCols && res.clearedCols.length > 0) {
          ds.crossClears++;
        }
        if (res.linesCleared > ds.maxLinesSingleMove) ds.maxLinesSingleMove = res.linesCleared;
      }
      return res;
    };

    const cursor = document.createElement("div");
    cursor.id = "__e2e_cursor";
    Object.assign(cursor.style, {
      position: "fixed",
      left: "-50px",
      top: "-50px",
      width: "26px",
      height: "26px",
      marginLeft: "-13px",
      marginTop: "-13px",
      borderRadius: "50%",
      background:
        "radial-gradient(circle, rgba(255,245,157,0.95) 0%, rgba(255,193,7,0.75) 55%, rgba(255,152,0,0.0) 100%)",
      border: "2.5px solid #FFFDE7",
      boxShadow: "0 0 12px rgba(255,213,79,0.95), 0 0 22px rgba(255,160,0,0.6)",
      pointerEvents: "none",
      zIndex: "99999",
      transition: "transform 0.08s ease",
      opacity: "0",
    });
    document.body.appendChild(cursor);

    const trailContainer = document.createElement("div");
    trailContainer.id = "__e2e_trails";
    Object.assign(trailContainer.style, {
      position: "fixed",
      inset: "0",
      pointerEvents: "none",
      zIndex: "99998",
      overflow: "hidden",
    });
    document.body.appendChild(trailContainer);

    window.__E2E_CURSOR__ = {
      move(x, y, pressed) {
        cursor.style.left = `${x}px`;
        cursor.style.top = `${y}px`;
        cursor.style.opacity = "1";
        cursor.style.transform = pressed ? "scale(0.84)" : "scale(1)";
        if (pressed) {
          const dot = document.createElement("div");
          Object.assign(dot.style, {
            position: "fixed",
            left: `${x - 5}px`,
            top: `${y - 5}px`,
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "rgba(255,224,102,0.72)",
            boxShadow: "0 0 6px rgba(255,193,7,0.8)",
            pointerEvents: "none",
            transition: "opacity 0.35s ease, transform 0.35s ease",
          });
          trailContainer.appendChild(dot);
          requestAnimationFrame(() => {
            dot.style.opacity = "0";
            dot.style.transform = "scale(0.3)";
          });
          setTimeout(() => dot.remove(), 380);
        }
      },
      pulse(x, y) {
        this.move(x, y, true);
        const ring = document.createElement("div");
        Object.assign(ring.style, {
          position: "fixed",
          left: `${x - 16}px`,
          top: `${y - 16}px`,
          width: "32px",
          height: "32px",
          borderRadius: "50%",
          border: "2.5px solid rgba(255,238,88,0.95)",
          pointerEvents: "none",
          transition: "opacity 0.35s ease, transform 0.35s ease",
        });
        trailContainer.appendChild(ring);
        requestAnimationFrame(() => {
          ring.style.opacity = "0";
          ring.style.transform = "scale(1.9)";
        });
        setTimeout(() => ring.remove(), 380);
      },
      hide() {
        cursor.style.opacity = "0";
      },
    };
  });
}

async function smoothClick(page, x, y, pauseAfterMs = 450) {
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x, y });
  await page.mouse.move(x, y, { steps: 6 });
  await page.waitForTimeout(90);
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.pulse(x, y), { x, y });
  await page.mouse.down();
  await page.waitForTimeout(85);
  await page.mouse.up();
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x, y });
  if (pauseAfterMs > 0) await page.waitForTimeout(pauseAfterMs);
}

async function smoothDragPiece(page, slotIndex, targetR, targetC, stepDelayMs = 22, isClear = false) {
  const coords = await page.evaluate(
    ({ slotIndex, targetR, targetC }) => {
      const g = window.__GAME__;
      const l = g.getLayout();
      const piece = g.state.tray[slotIndex];
      if (!piece) return null;
      const slot = l.traySlots[slotIndex];
      const startX = slot.x + slot.w / 2;
      const startY = slot.y + slot.h / 2;
      // Exact R1-R3 computeDragLiftY formula
      const rows = (piece.shape && piece.shape.rows) || 2;
      const baseLift = Math.max(68, l.cellSize * 1.82);
      const tallBonus = Math.max(0, rows - 2) * l.cellSize * 0.24;
      const liftY = Math.min(l.cellSize * 2.65, baseLift + tallBonus);
      const pieceCenterX = l.boardRect.x + (targetC + piece.shape.cols / 2) * l.cellSize;
      const pieceCenterY = l.boardRect.y + (targetR + piece.shape.rows / 2) * l.cellSize;
      return { startX, startY, endX: pieceCenterX, endY: pieceCenterY + liftY };
    },
    { slotIndex, targetR, targetC }
  );
  if (!coords) return false;
  const { startX, startY, endX, endY } = coords;

  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x: startX, y: startY });
  await page.mouse.move(startX, startY, { steps: 5 });
  await page.waitForTimeout(45);
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.pulse(x, y), { x: startX, y: startY });
  await page.mouse.down();
  await page.waitForTimeout(65);

  const steps = 14;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const cx = startX + (endX - startX) * ease;
    const cy = startY + (endY - startY) * ease;
    await page.mouse.move(cx, cy);
    await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, true), { x: cx, y: cy });
    await page.waitForTimeout(stepDelayMs);
  }

  await page.waitForTimeout(isClear ? 190 : 90);
  await page.mouse.up();
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x: endX, y: endY });
  await page.waitForTimeout(isClear ? 340 : 170);
  return true;
}

async function chooseNextMove(page, strategy = "smart") {
  return page.evaluate((strategy) => {
    const g = window.__GAME__;
    const st = g.state;
    if (st.screen !== "PLAYING") return { screen: st.screen, move: null };

    const board = st.board;
    const candidates = [];
    const remainingGems = st.remainingGems || {};

    for (let s = 0; s < 3; s++) {
      const piece = st.tray[s];
      if (!piece) continue;
      const placements = board.findAllPlacements(piece.shape);
      for (const pos of placements) {
        const sim = board.clone();
        const res = sim.applyPlacement(piece, pos.r, pos.c);
        if (!res) continue;

        let sc = 0;
        if (strategy === "smart") {
          sc += res.linesCleared * 260;
          if (res.linesCleared >= 2) sc += res.linesCleared * 260;
          if (res.clearedRows.length > 0 && res.clearedCols.length > 0) sc += 240;
          if (res.isAllClear) sc += 2200;
          for (const gm of res.collectedGems) {
            if ((remainingGems[gm.gem] || 0) > 0) sc += 140;
          }
          sc -= sim.countOccupied() * 2.4;
          for (let r = 0; r < 8; r++) {
            let cnt = 0;
            for (let c = 0; c < 8; c++) if (sim.grid[r][c]) cnt++;
            if (cnt >= 6) sc += cnt * 10;
          }
          for (let c = 0; c < 8; c++) {
            let cnt = 0;
            for (let r = 0; r < 8; r++) if (sim.grid[r][c]) cnt++;
            if (cnt >= 6) sc += cnt * 10;
          }
        } else {
          sc -= res.linesCleared * 600;
          sc += sim.countOccupied() * 14;
          let holes = 0;
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              if (!sim.grid[r][c]) {
                let adj = 0;
                if (r > 0 && sim.grid[r - 1][c]) adj++;
                if (r < 7 && sim.grid[r + 1][c]) adj++;
                if (c > 0 && sim.grid[r][c - 1]) adj++;
                if (c < 7 && sim.grid[r][c + 1]) adj++;
                if (adj >= 2) holes += adj;
              }
            }
          }
          sc += holes * 18;
        }
        candidates.push({
          slotIndex: s,
          r: pos.r,
          c: pos.c,
          score: sc,
          lines: res.linesCleared,
          allClear: res.isAllClear,
        });
      }
    }

    if (candidates.length === 0) return { screen: st.screen, move: null };
    candidates.sort((a, b) => b.score - a.score);
    return { screen: st.screen, move: candidates[0] };
  }, strategy);
}

async function getButtonCenter(page, pathStr) {
  return page.evaluate((pathStr) => {
    const l = window.__GAME__.getLayout();
    const parts = pathStr.split(".");
    let cur = l;
    for (const p of parts) cur = cur && cur[p];
    if (!cur) return null;
    return { x: cur.x + cur.w / 2, y: cur.y + cur.h / 2 };
  }, pathStr);
}

async function getSnapshot(page) {
  return page.evaluate(() => {
    const s = window.__GAME__.state;
    return {
      screen: s.screen,
      playMode: s.playMode,
      level: s.currentLevelNum,
      score: s.score,
      combo: s.combo,
      maxCombo: s.maxCombo,
      voiceEnabled: s.voiceEnabled,
      toastText: s.toastText,
      feverBlend: Number((s.feverBlend || 0).toFixed(2)),
      occupied: s.board.countOccupied(),
      remainingGems: Object.assign({}, s.remainingGems),
      boardSig: s.board.grid
        .map((row) => row.map((c) => (c ? `${c.color[0]}${c.gem ? c.gem[0] : ""}` : ".")).join(""))
        .join("/"),
    };
  });
}

function runFfprobe(mp4Path) {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_format", "-show_streams", "-of", "json", mp4Path],
    { encoding: "utf8" }
  );
  return JSON.parse(out);
}

function runVolumedetect(mp4Path) {
  const out = execFileSync(
    "sh",
    ["-c", `ffmpeg -i "${mp4Path}" -af volumedetect -f null /dev/null 2>&1 || true`],
    { encoding: "utf8" }
  );
  const meanMatch = out.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = out.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

function muxFinalMp4(rawWebmPath, wavPath, outPath, crf) {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      rawWebmPath,
      "-i",
      wavPath,
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      String(crf),
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "44100",
      "-shortest",
      "-movflags",
      "+faststart",
      outPath,
    ],
    { stdio: "pipe" }
  );
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const { server, url } = await startStaticServer();
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(chromePath) ? { executablePath: chromePath } : {}),
  });

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  const stats = {
    voiceDefaultOffConfirmed: false,
    voiceToggledOnAtSec: null,
    voicesTriggeredWhileOff: 0,
    voicesTriggeredAfterOn: 0,
    instrumentalSfxWhileOff: 0,
    levelsCleared: [],
    allClearsTriggered: 0,
    maxComboObserved: 0,
    feverTriggered: false,
    deadlockVerified: false,
    adCancelBoardUnchanged: false,
    adErrorBoardUnchanged: false,
    adCompleteRescued: false,
    rescuedCellsCleared: 0,
    interstitialTriggered: false,
    interstitialCooldownVerified: false,
    interstitialLog: [],
    classicMovesPlayed: 0,
    classicBestScore: 0,
    totalDrags: 0,
    englishViolations: [],
    dealerStats: null,
  };

  let rawWebmPath = null;
  let audioEvents = [];
  let recordedDurationSec = 0;

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      recordVideo: {
        dir: TMP_DIR,
        size: { width: 390, height: 844 },
      },
    });

    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("response", (res) => {
      if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.addInitScript(() => {
      window.__E2E_ENGLISH_LEAKS__ = new Set();
      const origFill = CanvasRenderingContext2D.prototype.fillText;
      const origStroke = CanvasRenderingContext2D.prototype.strokeText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
        if (text !== undefined && text !== null && /[A-Za-z]/.test(String(text))) {
          window.__E2E_ENGLISH_LEAKS__.add(String(text));
        }
        return origFill.call(this, text, ...rest);
      };
      CanvasRenderingContext2D.prototype.strokeText = function (text, ...rest) {
        if (text !== undefined && text !== null && /[A-Za-z]/.test(String(text))) {
          window.__E2E_ENGLISH_LEAKS__.add(String(text));
        }
        return origStroke.call(this, text, ...rest);
      };
    });

    const startWallMs = Date.now();
    const elapsedSec = () => (Date.now() - startWallMs) / 1000;

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME__), { timeout: 10000 });
    await injectHooks(page);

    // STAGE 1: Home (`方块爆破大师` + Game Club icon) -> Settings confirming 「语音播报：关闭」 default
    console.log("[e2e-r7] Stage 1: Home & Settings (confirm voice default OFF)");
    await page.waitForTimeout(1500);
    const btnSettings = await getButtonCenter(page, "btnSettings");
    await smoothClick(page, btnSettings.x, btnSettings.y, 1200);
    const initSnap = await getSnapshot(page);
    stats.voiceDefaultOffConfirmed = initSnap.voiceEnabled === false;
    const btnCloseSettings = await getButtonCenter(page, "settingsActions.close");
    await smoothClick(page, btnCloseSettings.x, btnCloseSettings.y, 600);

    // STAGE 2: Adventure Map (Monet 2D vector portrait + 96-piece mosaic + 12 level pills) -> Start L1
    console.log("[e2e-r7] Stage 2: Monet Adventure Map");
    const btnAdv = await getButtonCenter(page, "btnAdventure");
    await smoothClick(page, btnAdv.x, btnAdv.y, 1400);
    // Showcase R4-R6 one-tap toggle between Hero Monet Portrait and 96-Piece Bust Contour Puzzle!
    const btnMapToggle = await getButtonCenter(page, "btnMapToggle");
    if (btnMapToggle) {
      await smoothClick(page, btnMapToggle.x, btnMapToggle.y, 1500);
    }
    const btnStartLvl = await getButtonCenter(page, "btnStartLevel");
    await smoothClick(page, btnStartLvl.x, btnStartLvl.y, 1000);

    async function playLevelToWin(levelNum, maxBudgetSec, dragStepDelayMs = 19, toggleVoiceAfterMoves = -1) {
      console.log(`[e2e-r7] Playing Level ${levelNum} (t=${elapsedSec().toFixed(1)}s)...`);
      let movesInLvl = 0;
      let toggledVoiceHere = false;
      while (elapsedSec() < maxBudgetSec) {
        const snap = await getSnapshot(page);
        if (snap.maxCombo > stats.maxComboObserved) stats.maxComboObserved = snap.maxCombo;
        if (snap.combo >= 3 || snap.feverBlend >= 0.4) stats.feverTriggered = true;

        if (snap.screen === "TRANSITION") {
          await page.waitForTimeout(200);
          continue;
        }
        if (snap.screen === "WIN") {
          console.log(
            `[e2e-r7] Level ${levelNum} WON at t=${elapsedSec().toFixed(1)}s! score=${snap.score}, maxCombo=${snap.maxCombo}`
          );
          stats.levelsCleared.push(levelNum);
          await page.waitForTimeout(900);
          if (levelNum === 1) {
            const btnWinShare = await getButtonCenter(page, "btnWinShare");
            if (btnWinShare) await smoothClick(page, btnWinShare.x, btnWinShare.y, 900);
          } else {
            await page.waitForTimeout(700);
          }
          const btnNext = await getButtonCenter(page, "btnRetry");
          await smoothClick(page, btnNext.x, btnNext.y, 900);
          return true;
        }
        if (snap.screen === "DEADLOCK_COUNTDOWN") {
          await page.evaluate(() => window.__GAME__.ads.setMockBehavior("complete"));
          const btnRevive = await getButtonCenter(page, "btnRevive");
          await smoothClick(page, btnRevive.x, btnRevive.y, 650);
          continue;
        }
        if (snap.screen === "FAIL") {
          const btnRetry = await getButtonCenter(page, "btnRetry");
          await smoothClick(page, btnRetry.x, btnRetry.y, 600);
          continue;
        }

        if (toggleVoiceAfterMoves >= 0 && !toggledVoiceHere && movesInLvl >= toggleVoiceAfterMoves) {
          toggledVoiceHere = true;
          console.log(`[e2e-r7] Mid-L${levelNum}: Opening Settings to enable 语音播报 at t=${elapsedSec().toFixed(1)}s`);
          const setBtn = await getButtonCenter(page, "btnSettings");
          await smoothClick(page, setBtn.x, setBtn.y, 850);
          const voiceBtn = await getButtonCenter(page, "settingsToggles.voice");
          await smoothClick(page, voiceBtn.x, voiceBtn.y, 1000);
          stats.voiceToggledOnAtSec = Number(elapsedSec().toFixed(2));
          const closeBtn = await getButtonCenter(page, "settingsActions.close");
          await smoothClick(page, closeBtn.x, closeBtn.y, 550);
          continue;
        }

        const pick = await chooseNextMove(page, "smart");
        if (!pick.move) {
          await page.waitForTimeout(180);
          continue;
        }
        if (pick.move.allClear) stats.allClearsTriggered++;
        await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, dragStepDelayMs, pick.move.lines > 0);
        stats.totalDrags++;
        movesInLvl++;
      }
      return false;
    }

    // STAGE 3: L1 & L2 with voice OFF (pure R3 liquid-crystal SFX; L2 win triggers interstitial)
    await playLevelToWin(1, 46, 19, -1);
    await playLevelToWin(2, 92, 18, -1);

    // STAGE 4: L3 starts with voice OFF for 3 moves -> toggle 「语音播报」 ON -> finish L3
    await playLevelToWin(3, 138, 17, 3);

    if (stats.voiceToggledOnAtSec === null) {
      const setBtn = await getButtonCenter(page, "btnSettings");
      await smoothClick(page, setBtn.x, setBtn.y, 800);
      const voiceBtn = await getButtonCenter(page, "settingsToggles.voice");
      await smoothClick(page, voiceBtn.x, voiceBtn.y, 900);
      stats.voiceToggledOnAtSec = Number(elapsedSec().toFixed(2));
      const closeBtn = await getButtonCenter(page, "settingsActions.close");
      await smoothClick(page, closeBtn.x, closeBtn.y, 550);
    }

    // STAGE 5: L4 genuine spatial deadlock -> cancel -> error (no free revive) -> complete 4x4 rescue
    console.log(`[e2e-r7] Stage 5: L4 Deadlock + Ad Cancel / Error / Complete (t=${elapsedSec().toFixed(1)}s)...`);
    await page.waitForTimeout(550);

    // Verify interstitial >= 90s cooldown guard
    await page.evaluate(async () => {
      await window.__GAME__.ads.showInterstitial({ isDragging: false });
    });

    while (!stats.deadlockVerified && elapsedSec() < 166) {
      const s = await getSnapshot(page);
      if (s.screen === "TRANSITION") {
        await page.waitForTimeout(180);
        continue;
      }
      if (s.screen === "WIN") {
        const btnNext = await getButtonCenter(page, "btnRetry");
        await smoothClick(page, btnNext.x, btnNext.y, 700);
        continue;
      }
      if (s.screen === "DEADLOCK_COUNTDOWN") {
        stats.deadlockVerified = true;
        console.log(`[e2e-r7] Genuine spatial deadlock triggered at t=${elapsedSec().toFixed(1)}s! occupied=${s.occupied}`);
        await page.waitForTimeout(550);

        const beforeCancel = await getSnapshot(page);
        const btnRevive = await getButtonCenter(page, "btnRevive");

        // 1) Ad cancel -> board untouched
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("cancel"));
        await smoothClick(page, btnRevive.x, btnRevive.y, 800);
        const afterCancel = await getSnapshot(page);
        stats.adCancelBoardUnchanged =
          beforeCancel.boardSig === afterCancel.boardSig && afterCancel.screen === "DEADLOCK_COUNTDOWN";

        // 2) Ad error -> board untouched
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("error"));
        await smoothClick(page, btnRevive.x, btnRevive.y, 800);
        const afterError = await getSnapshot(page);
        stats.adErrorBoardUnchanged =
          beforeCancel.boardSig === afterError.boardSig && afterError.screen === "DEADLOCK_COUNTDOWN";

        // 3) Ad complete -> 4x4 central rescue blast
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("complete"));
        await smoothClick(page, btnRevive.x, btnRevive.y, 1050);
        const afterRescue = await getSnapshot(page);
        stats.adCompleteRescued = afterRescue.screen === "PLAYING" && afterRescue.occupied < beforeCancel.occupied;
        stats.rescuedCellsCleared = beforeCancel.occupied - afterRescue.occupied;
        console.log(
          `[e2e-r7] Revive 3-path verified: cancelUnchanged=${stats.adCancelBoardUnchanged}, errorUnchanged=${stats.adErrorBoardUnchanged}, rescued=${stats.adCompleteRescued} (${stats.rescuedCellsCleared} cells)`
        );

        for (let m = 0; m < 3 && elapsedSec() < 171; m++) {
          const pick = await chooseNextMove(page, "smart");
          if (pick.move) {
            await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 18, pick.move.lines > 0);
            stats.totalDrags++;
          }
        }
        break;
      }

      const pick = await chooseNextMove(page, "deadlock");
      if (!pick.move) {
        await page.waitForTimeout(180);
        continue;
      }
      await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 12, false);
      stats.totalDrags++;
    }

    // STAGE 6: Classic Mode showcase until ~183s
    console.log(`[e2e-r7] Stage 6: Classic Mode showcase until t=${TARGET_TOTAL_SEC}s (now ${elapsedSec().toFixed(1)}s)...`);
    const curSnap = await getSnapshot(page);
    if (curSnap.playMode !== "classic") {
      const btnBack = await getButtonCenter(page, "btnBack");
      await smoothClick(page, btnBack.x, btnBack.y, 450);
      const afterBack = await getSnapshot(page);
      if (afterBack.screen === "ADVENTURE_MAP") {
        const btnBack2 = await getButtonCenter(page, "btnBack");
        await smoothClick(page, btnBack2.x, btnBack2.y, 450);
      }
      const btnClassic = await getButtonCenter(page, "btnClassic");
      await smoothClick(page, btnClassic.x, btnClassic.y, 850);
    }

    while (elapsedSec() < TARGET_TOTAL_SEC - 1.2) {
      const s = await getSnapshot(page);
      if (s.score > stats.classicBestScore) stats.classicBestScore = s.score;
      if (s.maxCombo > stats.maxComboObserved) stats.maxComboObserved = s.maxCombo;
      if (s.screen === "TRANSITION") {
        await page.waitForTimeout(180);
        continue;
      }
      if (s.screen === "DEADLOCK_COUNTDOWN") {
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("complete"));
        const btnRevive = await getButtonCenter(page, "btnRevive");
        await smoothClick(page, btnRevive.x, btnRevive.y, 650);
        continue;
      }
      if (s.screen === "FAIL") {
        const btnRetry = await getButtonCenter(page, "btnRetry");
        await smoothClick(page, btnRetry.x, btnRetry.y, 600);
        continue;
      }
      const pick = await chooseNextMove(page, "smart");
      if (!pick.move) {
        await page.waitForTimeout(180);
        continue;
      }
      if (pick.move.allClear) stats.allClearsTriggered++;
      await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 19, pick.move.lines > 0);
      stats.classicMovesPlayed++;
      stats.totalDrags++;
    }

    const remMs = (TARGET_TOTAL_SEC - elapsedSec()) * 1000;
    if (remMs > 0) await page.waitForTimeout(remMs);

    audioEvents = await page.evaluate(() => window.__E2E_AUDIO_EVENTS__ || []);
    stats.interstitialLog = await page.evaluate(() => window.__E2E_INTERSTITIAL_LOG__ || []);
    stats.interstitialTriggered = stats.interstitialLog.some((x) => x.result && x.result.shown === true);
    stats.interstitialCooldownVerified = stats.interstitialLog.some((x) => x.result && x.result.reason === "cooldown");
    stats.englishViolations = await page.evaluate(() => Array.from(window.__E2E_ENGLISH_LEAKS__ || []));
    const ds = await page.evaluate(() => window.__E2E_DEALER_STATS__);
    stats.dealerStats = {
      ...ds,
      dot1Pct: ds.totalPieces > 0 ? Number(((ds.dot1Count / ds.totalPieces) * 100).toFixed(2)) : 0,
      size2Pct: ds.totalPieces > 0 ? Number(((ds.size2Count / ds.totalPieces) * 100).toFixed(2)) : 0,
      avgPieceCells: ds.totalPieces > 0 ? Number((ds.totalCells / ds.totalPieces).toFixed(2)) : 0,
    };
    recordedDurationSec = elapsedSec();

    const video = page.video();
    await context.close();
    rawWebmPath = await video.path();
  } finally {
    await browser.close();
    server.close();
  }

  for (const ev of audioEvents) {
    if (ev.category === "voice") {
      if (ev.voiceEnabledAtEvent === false) stats.voicesTriggeredWhileOff++;
      else stats.voicesTriggeredAfterOn++;
    } else if (ev.voiceEnabledAtEvent === false) {
      stats.instrumentalSfxWhileOff++;
    }
  }

  const eventBreakdown = {};
  for (const ev of audioEvents) {
    eventBreakdown[ev.eventName] = (eventBreakdown[ev.eventName] || 0) + 1;
  }
  console.log(
    `[e2e-r7] Captured ${audioEvents.length} real MP3 events (voicesWhileOff=${stats.voicesTriggeredWhileOff}, sfxWhileOff=${stats.instrumentalSfxWhileOff}, voicesAfterOn=${stats.voicesTriggeredAfterOn})`
  );

  const wavPath = path.join(TMP_DIR, "e2e-r3-audio.wav");
  synthesizeRealMp3Wav(audioEvents, recordedDurationSec, wavPath);

  let crf = 25;
  muxFinalMp4(rawWebmPath, wavPath, REPO_MP4, crf);
  while (fs.statSync(REPO_MP4).size > MAX_SIZE_BYTES && crf < 30) {
    crf += 1;
    muxFinalMp4(rawWebmPath, wavPath, REPO_MP4, crf);
  }
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

  // Extract 30s stereo MP3 audit clip spanning instrumental clears & voice toggle
  const clipStart = Math.max(8, (stats.voiceToggledOnAtSec || 70) - 16);
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      clipStart.toFixed(2),
      "-t",
      "30",
      "-i",
      REPO_MP4,
      "-vn",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      "-ar",
      "44100",
      AUDIT_MP3,
    ],
    { stdio: "pipe" }
  );

  // Extract 3 spot-check frames from the final MP4 (Monet map, mid-game clear, classic finale)
  for (const [tag, sec] of [
    ["map", "6.0"],
    ["play", "36.0"],
    ["classic", "174.0"],
  ]) {
    execFileSync(
      "ffmpeg",
      ["-y", "-ss", sec, "-i", REPO_MP4, "-frames:v", "1", `/tmp/r7-audit/e2e-frame-${tag}.png`],
      { stdio: "pipe" }
    );
  }

  const probe = runFfprobe(REPO_MP4);
  const vStream = (probe.streams || []).find((s) => s.codec_type === "video");
  const aStream = (probe.streams || []).find((s) => s.codec_type === "audio");
  const finalDuration = Number(probe.format?.duration || 0);
  const finalBytes = fs.statSync(REPO_MP4).size;
  const vol = runVolumedetect(REPO_MP4);

  const summary = {
    recordedAt: new Date().toISOString(),
    repoMp4: REPO_MP4,
    downloadsMp4: DOWNLOADS_MP4,
    auditClipMp3: AUDIT_MP3,
    auditClipStartSec: Number(clipStart.toFixed(2)),
    sha256: sha256File(REPO_MP4),
    sizeBytes: finalBytes,
    sizeMb: Number((finalBytes / 1024 / 1024).toFixed(2)),
    crfUsed: crf,
    durationSec: Number(finalDuration.toFixed(2)),
    videoStream: vStream,
    audioStream: aStream,
    volumedetect: vol,
    audioEventsCaptured: audioEvents.length,
    audioEventBreakdown: eventBreakdown,
    consoleErrors,
    pageErrors,
    httpErrors,
    gameplay: stats,
  };

  fs.writeFileSync(SUMMARY_JSON, JSON.stringify(summary, null, 2) + "\n");
  console.log("\n=== AUTO-CRITIC R3 3-MINUTE AUDIBLE E2E SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));

  if (consoleErrors.length || pageErrors.length || httpErrors.length) {
    throw new Error(`Runtime errors during E2E: ${JSON.stringify({ consoleErrors, pageErrors, httpErrors })}`);
  }
  if (stats.englishViolations.length) {
    throw new Error(`English text leaked during E2E: ${JSON.stringify(stats.englishViolations)}`);
  }
  if (!stats.voiceDefaultOffConfirmed || stats.voicesTriggeredWhileOff !== 0) {
    throw new Error(`Voice default OFF gate failed: ${JSON.stringify(stats)}`);
  }
  if (!vStream || vStream.codec_name !== "h264" || !aStream || aStream.codec_name !== "aac") {
    throw new Error(`Invalid codecs in final MP4`);
  }
  if (finalDuration < MIN_DURATION_SEC || finalDuration > MAX_DURATION_SEC) {
    throw new Error(`Duration ${finalDuration.toFixed(2)}s outside [${MIN_DURATION_SEC}, ${MAX_DURATION_SEC}]`);
  }
  if (finalBytes > MAX_SIZE_BYTES) {
    throw new Error(`Size ${(finalBytes / 1024 / 1024).toFixed(2)} MB exceeds 15 MB cap`);
  }
  if (vol.maxVolumeDb === null || vol.maxVolumeDb < -12.0 || vol.maxVolumeDb > -1.0) {
    throw new Error(`Audio max_volume ${vol.maxVolumeDb} dB outside [-12.0, -1.0] dB`);
  }
  if (!stats.deadlockVerified || !stats.adCancelBoardUnchanged || !stats.adErrorBoardUnchanged || !stats.adCompleteRescued) {
    throw new Error(`Deadlock/Revive 3-path gate failed: ${JSON.stringify(stats)}`);
  }
  if (!stats.interstitialTriggered || !stats.interstitialCooldownVerified) {
    throw new Error(`Interstitial trigger/cooldown gate failed: ${JSON.stringify(stats.interstitialLog)}`);
  }
  if (stats.dealerStats.dot1Count > 0) {
    throw new Error(`1x1 dot1 count ${stats.dealerStats.dot1Count} violated strict 0% gate!`);
  }

  console.log("\nALL AUTO-CRITIC R3 3-MINUTE AUDIBLE E2E GATES PASSED!");
}

main().catch((err) => {
  console.error("[E2E R3 RECORD FAILED]", err);
  process.exit(1);
});
