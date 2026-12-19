#!/usr/bin/env node
/**
 * 3-minute (175-195s) audible real-click & smooth-drag Playwright E2E acceptance video recorder
 * for `wx/exp/video-to-game-from-scratch-v2-fx-audio` (v2 FX & Audio Polish).
 *
 * Upgraded 1:1 v2 Offline DSP Audio Engine:
 *  - Hooks BOTH `SoundEngine._playTone(freq, duration, opts)` AND `SoundEngine._playNoise(duration, opts)`
 *    non-destructively in the test page ONLY.
 *  - Reproduces exact v2 sound recipes offline at 44.1 kHz 16-bit PCM:
 *      • Sine & triangle oscillators with exact `attack` & exponential `freq -> freqEnd` ramps
 *      • Pinkish white-noise buffer (`prev = prev * 0.32 + white * 0.68`)
 *      • Real RBJ 2nd-order BiquadFilter (`lowpass` / `bandpass`) with time-varying swept cutoff
 *        `filterFreq -> filterFreqEnd` and exact `Q`
 *      • Exact 5200 Hz (Q=0.7) Warm Master Bus Lowpass filter + soft-limiting mastering
 *  - Archives dual copies to:
 *      1. `docs/video-exp-v2-evidence/e2e-v2-fx-audio-390x844-3min-with-audio.mp4`
 *      2. `/Users/shangguan/Downloads/wx-exp-video-from-scratch-v2-fx-audio-e2e-3min.mp4`
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v2-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "e2e-v2-fx-audio-390x844-3min-with-audio.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-video-from-scratch-v2-fx-audio-e2e-3min.mp4";
const SUMMARY_JSON = path.join(EVIDENCE_DIR, "e2e-v2-3min-summary.json");
const TMP_DIR = "/tmp/video-exp-v2-e2e-3min";

const TARGET_TOTAL_SEC = 183; // Comfortably inside 175-195s window
const MIN_DURATION_SEC = 175;
const MAX_DURATION_SEC = 195;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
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

// ---------- RBJ 2nd-Order Biquad Filter (matches WebAudio BiquadFilterNode) ----------
function computeBiquadCoeffs(type, fc, q, sr) {
  const clampedFc = Math.max(40, Math.min(sr * 0.45, fc));
  const clampedQ = Math.max(0.1, Math.min(18, q || 0.707));
  const w0 = (2 * Math.PI * clampedFc) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * clampedQ);

  let b0, b1, b2, a0, a1, a2;
  if (type === "bandpass") {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else {
    // lowpass (default)
    b0 = (1 - cosW0) * 0.5;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  }
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function synthesizeV2Wav(events, durationSec, wavPath) {
  const sampleRate = 44100;
  const totalSamples = Math.ceil((durationSec + 0.6) * sampleRate);
  const mix = new Float32Array(totalSamples);

  // Deterministic LCG PRNG for exact pinkish white-noise buffer matching soundEngine.js
  let seed = 20261219;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const noiseLen = Math.floor(sampleRate * 0.35);
  const noiseBuf = new Float32Array(noiseLen);
  let prevN = 0;
  for (let i = 0; i < noiseLen; i++) {
    const white = nextRand() * 2 - 1;
    prevN = prevN * 0.32 + white * 0.68;
    noiseBuf[i] = prevN;
  }

  for (const ev of events) {
    const startSec = Math.max(0, (ev.tSec || 0) + (ev.delay || 0));
    const dur = Math.max(0.015, Math.min(1.6, ev.duration || 0.15));
    const gainPeak = Math.min(0.65, Math.max(0.002, (ev.gain ?? 0.14) * 2.2));
    const attackSec = Math.min(dur * 0.45, Math.max(0.002, ev.attack ?? (ev.kind === "noise" ? 0.015 : 0.009)));

    const startIdx = Math.floor(startSec * sampleRate);
    const lenSamples = Math.floor(dur * sampleRate);
    const endIdx = Math.min(totalSamples, startIdx + lenSamples);
    if (startIdx >= totalSamples || lenSamples <= 0) continue;

    const attackSamples = Math.max(1, Math.floor(attackSec * sampleRate));

    // Per-voice BiquadFilter state (if filterType set)
    const hasFilter = Boolean(ev.filterType);
    const fType = ev.filterType || (ev.kind === "noise" ? "bandpass" : "lowpass");
    const fltStart = Math.max(80, ev.filterFreq || (ev.kind === "noise" ? 650 : 2200));
    const fltEnd = Math.max(80, ev.filterFreqEnd || fltStart);
    const fltQ = ev.q !== undefined ? ev.q : (fType === "bandpass" ? 1.4 : 0.707);

    let c = hasFilter ? computeBiquadCoeffs(fType, fltStart, fltQ, sampleRate) : null;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

    if (ev.kind === "noise") {
      // Exact filtered pinkish white-noise swoosh
      for (let i = startIdx; i < endIdx; i++) {
        const local = i - startIdx;
        const u = local / lenSamples;
        if (hasFilter && fltEnd !== fltStart && (local & 31) === 0) {
          const fc = fltStart * Math.pow(fltEnd / fltStart, u);
          c = computeBiquadCoeffs(fType, fc, fltQ, sampleRate);
        }
        let s = noiseBuf[local % noiseLen];
        if (hasFilter) {
          const y = c.b0 * s + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
          x2 = x1; x1 = s; y2 = y1; y1 = y;
          s = y;
        }
        let env;
        if (local < attackSamples) {
          env = local / attackSamples;
        } else {
          const decayU = (local - attackSamples) / Math.max(1, lenSamples - attackSamples);
          env = Math.pow(0.0008, decayU);
        }
        mix[i] += s * gainPeak * env;
      }
    } else {
      // Tone oscillator (sine / triangle) + optional swept BiquadFilter
      const f0 = Math.max(30, ev.freq || 440);
      const f1 = Math.max(30, ev.freqEnd || f0);
      const type = ev.type || "sine";
      let phase = 0;

      for (let i = startIdx; i < endIdx; i++) {
        const local = i - startIdx;
        const u = local / lenSamples;
        const freq = f1 === f0 ? f0 : f0 * Math.pow(f1 / f0, u);
        phase += (2 * Math.PI * freq) / sampleRate;

        let s;
        if (type === "triangle") {
          const cyc = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
          s = cyc < 0.25 ? 4 * cyc : cyc < 0.75 ? 2 - 4 * cyc : 4 * cyc - 4;
        } else {
          s = Math.sin(phase);
        }

        if (hasFilter) {
          if (fltEnd !== fltStart && (local & 31) === 0) {
            const fc = fltStart * Math.pow(fltEnd / fltStart, u);
            c = computeBiquadCoeffs(fType, fc, fltQ, sampleRate);
          }
          const y = c.b0 * s + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
          x2 = x1; x1 = s; y2 = y1; y1 = y;
          s = y;
        }

        let env;
        if (local < attackSamples) {
          env = local / attackSamples;
        } else {
          const decayU = (local - attackSamples) / Math.max(1, lenSamples - attackSamples);
          env = Math.pow(0.0008, decayU);
        }
        mix[i] += s * gainPeak * env;
      }
    }
  }

  // Exact v2 Warm Master Bus: Lowpass 5200 Hz (Q=0.7) + gain 0.88
  const masterC = computeBiquadCoeffs("lowpass", 5200, 0.7, sampleRate);
  let mx1 = 0, mx2 = 0, my1 = 0, my2 = 0;
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const s = mix[i];
    const y = (masterC.b0 * s + masterC.b1 * mx1 + masterC.b2 * mx2 - masterC.a1 * my1 - masterC.a2 * my2) * 0.88;
    mx2 = mx1; mx1 = s; my2 = my1; my1 = y;
    mix[i] = y;
    const av = Math.abs(y);
    if (av > peak) peak = av;
  }

  // Soft-limiting tanh mastering normalized to ~-2.2 dB peak (0.78)
  const drive = peak > 0.01 ? Math.min(2.2, 0.95 / peak) : 1.0;
  const pcm = Buffer.alloc(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    const limited = Math.tanh(mix[i] * drive) * 0.78;
    const s16 = Math.max(-32767, Math.min(32767, Math.round(limited * 32767)));
    pcm.writeInt16LE(s16, i * 2);
  }

  // 44-byte RIFF WAVE header (16-bit PCM mono 44.1 kHz)
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  fs.writeFileSync(wavPath, Buffer.concat([header, pcm]));
}

async function injectVisualCursorAndAudioHook(page) {
  await page.evaluate(() => {
    window.__E2E_START_MS__ = performance.now();
    window.__E2E_AUDIO_EVENTS__ = [];

    // Hook BOTH SoundEngine._playTone AND SoundEngine._playNoise non-destructively in test page ONLY
    const sound = window.__GAME__.sound;
    const origPlayTone = sound._playTone.bind(sound);
    sound._playTone = function (freq, duration, opts) {
      const o = opts || {};
      window.__E2E_AUDIO_EVENTS__.push({
        kind: "tone",
        tSec: (performance.now() - window.__E2E_START_MS__) / 1000,
        freq,
        duration,
        type: o.type || "sine",
        gain: o.gain !== undefined ? o.gain : 0.14,
        freqEnd: o.freqEnd !== undefined ? o.freqEnd : freq,
        attack: o.attack,
        delay: o.delay || 0,
        filterType: o.filterType || null,
        filterFreq: o.filterFreq || null,
        filterFreqEnd: o.filterFreqEnd || null,
        q: o.q,
      });
      return origPlayTone(freq, duration, opts);
    };

    if (typeof sound._playNoise === "function") {
      const origPlayNoise = sound._playNoise.bind(sound);
      sound._playNoise = function (duration, opts) {
        const o = opts || {};
        window.__E2E_AUDIO_EVENTS__.push({
          kind: "noise",
          tSec: (performance.now() - window.__E2E_START_MS__) / 1000,
          duration,
          gain: o.gain !== undefined ? o.gain : 0.09,
          attack: o.attack,
          delay: o.delay || 0,
          filterType: o.filterType || "bandpass",
          filterFreq: o.filterFreq || 650,
          filterFreqEnd: o.filterFreqEnd || o.filterFreq || 650,
          q: o.q !== undefined ? o.q : 1.4,
        });
        return origPlayNoise(duration, opts);
      };
    }

    // Inject high-contrast golden touch cursor & drag trail overlay (test DOM only)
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

async function smoothDragPiece(page, slotIndex, targetR, targetC, stepDelayMs = 26, isClear = false) {
  const coords = await page.evaluate(
    ({ slotIndex, targetR, targetC }) => {
      const g = window.__GAME__;
      const l = g.getLayout();
      const piece = g.state.tray[slotIndex];
      if (!piece) return null;
      const slot = l.traySlots[slotIndex];
      const startX = slot.x + slot.w / 2;
      const startY = slot.y + slot.h / 2;

      const liftY = Math.max(66, l.cellSize * 1.85);
      const pieceCenterX = l.boardRect.x + (targetC + piece.shape.cols / 2) * l.cellSize;
      const pieceCenterY = l.boardRect.y + (targetR + piece.shape.rows / 2) * l.cellSize;
      const endX = pieceCenterX;
      const endY = pieceCenterY + liftY;
      return { startX, startY, endX, endY };
    },
    { slotIndex, targetR, targetC }
  );

  if (!coords) return false;
  const { startX, startY, endX, endY } = coords;

  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x: startX, y: startY });
  await page.mouse.move(startX, startY, { steps: 5 });
  await page.waitForTimeout(60);
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.pulse(x, y), { x: startX, y: startY });
  await page.mouse.down();
  await page.waitForTimeout(80);

  const steps = 16;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const cx = startX + (endX - startX) * ease;
    const cy = startY + (endY - startY) * ease;
    await page.mouse.move(cx, cy);
    await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, true), { x: cx, y: cy });
    await page.waitForTimeout(stepDelayMs);
  }

  // Showcase the glowing preview highlight before releasing!
  await page.waitForTimeout(isClear ? 190 : 110);
  await page.mouse.up();
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x: endX, y: endY });
  // Showcase wave cascade burst + gem flight + HUD starburst on clears!
  await page.waitForTimeout(isClear ? 340 : 200);
  return true;
}

async function showcaseMissDropSpringReturn(page) {
  const coords = await page.evaluate(() => {
    const g = window.__GAME__;
    const l = g.getLayout();
    for (let i = 0; i < 3; i++) {
      if (g.state.tray[i]) {
        const slot = l.traySlots[i];
        return { startX: slot.x + slot.w / 2, startY: slot.y + slot.h / 2, endX: 40, endY: l.boardRect.y - 10 };
      }
    }
    return null;
  });
  if (!coords) return;
  await page.mouse.move(coords.startX, coords.startY, { steps: 4 });
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.pulse(x, y), { x: coords.startX, y: coords.startY });
  await page.mouse.down();
  await page.waitForTimeout(60);
  for (let s = 1; s <= 10; s++) {
    const t = s / 10;
    const cx = coords.startX + (coords.endX - coords.startX) * t;
    const cy = coords.startY + (coords.endY - coords.startY) * t;
    await page.mouse.move(cx, cy);
    await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, true), { x: cx, y: cy });
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  await page.evaluate(({ x, y }) => window.__E2E_CURSOR__.move(x, y, false), { x: coords.endX, y: coords.endY });
  await page.waitForTimeout(340); // Let 190ms spring return settle cleanly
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
          if (res.linesCleared >= 2) sc += res.linesCleared * 160;
          if (res.isAllClear) sc += 2000;
          for (const gm of res.collectedGems) {
            if ((remainingGems[gm.gem] || 0) > 0) sc += 140;
          }
          sc -= sim.countOccupied() * 2.5;
          for (let r = 0; r < 8; r++) {
            let cnt = 0;
            for (let c = 0; c < 8; c++) if (sim.grid[r][c]) cnt++;
            if (cnt >= 6) sc += cnt * 8;
          }
          for (let c = 0; c < 8; c++) {
            let cnt = 0;
            for (let r = 0; r < 8; r++) if (sim.grid[r][c]) cnt++;
            if (cnt >= 6) sc += cnt * 8;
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
  let stderr = "";
  try {
    execFileSync("ffmpeg", ["-i", mp4Path, "-af", "volumedetect", "-f", "null", "/dev/null"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    stderr = e.stderr ? e.stderr.toString("utf8") : "";
  }
  const out = execFileSync(
    "sh",
    ["-c", `ffmpeg -i "${mp4Path}" -af volumedetect -f null /dev/null 2>&1 || true`],
    { encoding: "utf8" }
  );
  const text = stderr || out;
  const meanMatch = text.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = text.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
  };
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
    levelsCleared: [],
    allClearsTriggered: 0,
    maxComboObserved: 0,
    feverTriggered: false,
    springReturnShowcased: false,
    deadlockVerified: false,
    adCancelBoardUnchanged: false,
    adCompleteRescued: false,
    rescuedCellsCleared: 0,
    classicMovesPlayed: 0,
    classicBestScore: 0,
    totalDrags: 0,
    englishViolations: [],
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
    await injectVisualCursorAndAudioHook(page);

    // 1. HOME SCREEN + SETTINGS SHOWCASE (~0-8s)
    console.log("[e2e-v2] Stage 1: Home & Settings showcase");
    await page.waitForTimeout(1400);
    const btnSettings = await getButtonCenter(page, "btnSettings");
    await smoothClick(page, btnSettings.x, btnSettings.y, 1100);
    const btnCloseSettings = await getButtonCenter(page, "settingsActions.close");
    await smoothClick(page, btnCloseSettings.x, btnCloseSettings.y, 750);

    // 2. ADVENTURE MAP -> LEVEL 1 (~8-13s)
    console.log("[e2e-v2] Stage 2: Adventure Map");
    const btnAdv = await getButtonCenter(page, "btnAdventure");
    await smoothClick(page, btnAdv.x, btnAdv.y, 1600);
    const btnStartLvl = await getButtonCenter(page, "btnStartLevel");
    await smoothClick(page, btnStartLvl.x, btnStartLvl.y, 1100);

    // Showcase 190ms spring-return micro-animation once on Level 1 opening!
    await showcaseMissDropSpringReturn(page);
    stats.springReturnShowcased = true;

    async function playLevelToWin(levelNum, maxBudgetSec, dragStepDelayMs = 24) {
      console.log(`[e2e-v2] Playing Level ${levelNum} (t=${elapsedSec().toFixed(1)}s)...`);
      while (elapsedSec() < maxBudgetSec) {
        const snap = await getSnapshot(page);
        if (snap.maxCombo > stats.maxComboObserved) stats.maxComboObserved = snap.maxCombo;
        if (snap.combo >= 3 || snap.feverBlend >= 0.4) stats.feverTriggered = true;

        if (snap.screen === "TRANSITION") {
          await page.waitForTimeout(250);
          continue;
        }
        if (snap.screen === "WIN") {
          console.log(
            `[e2e-v2] Level ${levelNum} WON at t=${elapsedSec().toFixed(1)}s! score=${snap.score}, maxCombo=${snap.maxCombo}`
          );
          stats.levelsCleared.push(levelNum);
          await page.waitForTimeout(1800); // Enjoy v2 continuous confetti fountain & win arpeggio!
          const btnNext = await getButtonCenter(page, "btnRetry");
          await smoothClick(page, btnNext.x, btnNext.y, 1000);
          return true;
        }
        if (snap.screen === "DEADLOCK_COUNTDOWN") {
          const btnRevive = await getButtonCenter(page, "btnRevive");
          await smoothClick(page, btnRevive.x, btnRevive.y, 600);
          continue;
        }
        if (snap.screen === "FAIL") {
          const btnRetry = await getButtonCenter(page, "btnRetry");
          await smoothClick(page, btnRetry.x, btnRetry.y, 600);
          continue;
        }

        const pick = await chooseNextMove(page, "smart");
        if (!pick.move) {
          await page.waitForTimeout(250);
          continue;
        }
        if (pick.move.allClear) stats.allClearsTriggered++;
        await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, dragStepDelayMs, pick.move.lines > 0);
        stats.totalDrags++;
      }
      return false;
    }

    // 3. LEVEL 1 -> LEVEL 2 -> LEVEL 3
    await playLevelToWin(1, 52, 24);
    await playLevelToWin(2, 105, 20);
    await playLevelToWin(3, 142, 18);

    // 4. LEVEL 4 -> GENUINE SPATIAL DEADLOCK -> CANCEL AD -> COMPLETE AD RESCUE (~142-167s)
    console.log(`[e2e-v2] Stage 4: Level 4 & genuine deadlock/revive cycle (t=${elapsedSec().toFixed(1)}s)...`);
    await page.waitForTimeout(800);
    for (let k = 0; k < 2 && elapsedSec() < 150; k++) {
      const pick = await chooseNextMove(page, "smart");
      if (pick.move) {
        await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 20, pick.move.lines > 0);
        stats.totalDrags++;
      }
    }

    let snap4 = await getSnapshot(page);
    if (snap4.playMode === "adventure" && snap4.level <= 3) {
      const btnBack = await getButtonCenter(page, "btnBack");
      await smoothClick(page, btnBack.x, btnBack.y, 500);
      const btnBackHome = await getButtonCenter(page, "btnBack");
      await smoothClick(page, btnBackHome.x, btnBackHome.y, 500);
      const btnClassic = await getButtonCenter(page, "btnClassic");
      await smoothClick(page, btnClassic.x, btnClassic.y, 900);
    }

    while (!stats.deadlockVerified && elapsedSec() < 168) {
      const s = await getSnapshot(page);
      if (s.screen === "TRANSITION") {
        await page.waitForTimeout(200);
        continue;
      }
      if (s.screen === "WIN") {
        const btnNext = await getButtonCenter(page, "btnRetry");
        await smoothClick(page, btnNext.x, btnNext.y, 800);
        continue;
      }
      if (s.screen === "DEADLOCK_COUNTDOWN") {
        stats.deadlockVerified = true;
        console.log(`[e2e-v2] Genuine spatial deadlock triggered at t=${elapsedSec().toFixed(1)}s! occupied=${s.occupied}`);
        await page.waitForTimeout(650);

        const beforeCancel = await getSnapshot(page);
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("cancel"));
        const btnRevive = await getButtonCenter(page, "btnRevive");
        await smoothClick(page, btnRevive.x, btnRevive.y, 900);
        const afterCancel = await getSnapshot(page);
        stats.adCancelBoardUnchanged =
          beforeCancel.boardSig === afterCancel.boardSig && afterCancel.screen === "DEADLOCK_COUNTDOWN";
        console.log(`[e2e-v2] Ad cancel verified: boardUnchanged=${stats.adCancelBoardUnchanged}`);

        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("complete"));
        await smoothClick(page, btnRevive.x, btnRevive.y, 1100);
        const afterRescue = await getSnapshot(page);
        stats.adCompleteRescued = afterRescue.screen === "PLAYING" && afterRescue.occupied < beforeCancel.occupied;
        stats.rescuedCellsCleared = beforeCancel.occupied - afterRescue.occupied;
        console.log(
          `[e2e-v2] Ad rescue verified: rescued=${stats.adCompleteRescued}, cellsCleared=${stats.rescuedCellsCleared}`
        );

        for (let m = 0; m < 3 && elapsedSec() < 172; m++) {
          const pick = await chooseNextMove(page, "smart");
          if (pick.move) {
            await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 20, pick.move.lines > 0);
            stats.totalDrags++;
          }
        }
        break;
      }

      const pick = await chooseNextMove(page, "deadlock");
      if (!pick.move) {
        await page.waitForTimeout(250);
        continue;
      }
      await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 12, false);
      stats.totalDrags++;
    }

    // 5. CLASSIC ENDLESS MODE FINALE UNTIL ~183s
    console.log(`[e2e-v2] Stage 5: Classic Mode showcase until t=${TARGET_TOTAL_SEC}s (now ${elapsedSec().toFixed(1)}s)...`);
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
      await smoothClick(page, btnClassic.x, btnClassic.y, 900);
    }

    while (elapsedSec() < TARGET_TOTAL_SEC - 1.2) {
      const s = await getSnapshot(page);
      if (s.score > stats.classicBestScore) stats.classicBestScore = s.score;
      if (s.maxCombo > stats.maxComboObserved) stats.maxComboObserved = s.maxCombo;
      if (s.screen === "TRANSITION") {
        await page.waitForTimeout(200);
        continue;
      }
      if (s.screen === "DEADLOCK_COUNTDOWN") {
        await page.evaluate(() => window.__GAME__.ads.setMockBehavior("complete"));
        const btnRevive = await getButtonCenter(page, "btnRevive");
        await smoothClick(page, btnRevive.x, btnRevive.y, 600);
        continue;
      }
      if (s.screen === "FAIL") {
        const btnRetry = await getButtonCenter(page, "btnRetry");
        await smoothClick(page, btnRetry.x, btnRetry.y, 600);
        continue;
      }
      const pick = await chooseNextMove(page, "smart");
      if (!pick.move) {
        await page.waitForTimeout(250);
        continue;
      }
      if (pick.move.allClear) stats.allClearsTriggered++;
      await smoothDragPiece(page, pick.move.slotIndex, pick.move.r, pick.move.c, 20, pick.move.lines > 0);
      stats.classicMovesPlayed++;
      stats.totalDrags++;
    }

    const remMs = (TARGET_TOTAL_SEC - elapsedSec()) * 1000;
    if (remMs > 0) await page.waitForTimeout(remMs);

    audioEvents = await page.evaluate(() => window.__E2E_AUDIO_EVENTS__ || []);
    stats.englishViolations = await page.evaluate(() => Array.from(window.__E2E_ENGLISH_LEAKS__ || []));
    recordedDurationSec = elapsedSec();

    const video = page.video();
    await context.close();
    rawWebmPath = await video.path();
  } finally {
    await browser.close();
    server.close();
  }

  const toneEvents = audioEvents.filter((e) => e.kind === "tone").length;
  const noiseEvents = audioEvents.filter((e) => e.kind === "noise").length;
  console.log(
    `[e2e-v2] Raw video captured: ${rawWebmPath} (~${recordedDurationSec.toFixed(1)}s, ${audioEvents.length} DSP events: ${toneEvents} tones + ${noiseEvents} filtered noise swooshes)`
  );

  // Synthesize exact 1:1 v2 DSP 44.1 kHz WAV (with RBJ BiquadFilters + 5200Hz Warm Master Bus)
  const wavPath = path.join(TMP_DIR, "e2e-v2-audio.wav");
  synthesizeV2Wav(audioEvents, recordedDurationSec, wavPath);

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
      "24",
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
      REPO_MP4,
    ],
    { stdio: "pipe" }
  );

  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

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
    sha256: sha256File(REPO_MP4),
    sizeBytes: finalBytes,
    sizeMb: Number((finalBytes / 1024 / 1024).toFixed(2)),
    durationSec: Number(finalDuration.toFixed(2)),
    videoStream: vStream,
    audioStream: aStream,
    volumedetect: vol,
    audioEventsCaptured: audioEvents.length,
    toneEventsCaptured: toneEvents,
    noiseEventsCaptured: noiseEvents,
    consoleErrors,
    pageErrors,
    httpErrors,
    gameplay: stats,
  };

  fs.writeFileSync(SUMMARY_JSON, JSON.stringify(summary, null, 2) + "\n");
  console.log("\n=== 3-MINUTE AUDIBLE V2 E2E SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));

  if (consoleErrors.length || pageErrors.length || httpErrors.length) {
    throw new Error(`Runtime errors during E2E: ${JSON.stringify({ consoleErrors, pageErrors, httpErrors })}`);
  }
  if (stats.englishViolations.length) {
    throw new Error(`English text leaked during E2E: ${JSON.stringify(stats.englishViolations)}`);
  }
  if (!vStream || vStream.codec_name !== "h264" || !aStream || aStream.codec_name !== "aac") {
    throw new Error(`Invalid codecs in final MP4: v=${vStream?.codec_name}, a=${aStream?.codec_name}`);
  }
  if (finalDuration < MIN_DURATION_SEC || finalDuration > MAX_DURATION_SEC) {
    throw new Error(`Final MP4 duration ${finalDuration.toFixed(2)}s outside [${MIN_DURATION_SEC}, ${MAX_DURATION_SEC}]`);
  }
  if (finalBytes > 15 * 1024 * 1024) {
    throw new Error(`Final MP4 size ${(finalBytes / 1024 / 1024).toFixed(2)} MB exceeds 15 MB cap`);
  }
  if (vol.maxVolumeDb === null || vol.maxVolumeDb <= -20) {
    throw new Error(`Audio max_volume ${vol.maxVolumeDb} dB failed > -20 dB gate`);
  }
  if (!stats.deadlockVerified || !stats.adCancelBoardUnchanged || !stats.adCompleteRescued) {
    throw new Error(`Deadlock/Revive gate incomplete: ${JSON.stringify(stats)}`);
  }

  console.log("\nALL 3-MINUTE AUDIBLE V2 E2E GATES PASSED!");
}

main().catch((err) => {
  console.error("[E2E V2 RECORD FAILED]", err);
  process.exit(1);
});
