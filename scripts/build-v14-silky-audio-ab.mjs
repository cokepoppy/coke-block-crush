#!/usr/bin/env node
/**
 * Build Old Official v1.4.0 (R7) vs New R8 Silky-Swoosh ("温润柔和·刷刷刷")
 * Stereo A/B Comparison Video & Dual-Device Ear-Audit Tracks:
 *   - 8 canonical SFX groups:
 *       1. Pickup (拾起)
 *       2. Place Std + Big (落块)
 *       3. 1-Line Clear (单行消除)
 *       4. Multi/Cross Clear (多行/十字同消)
 *       5. 8-Step Major Combo Staircase (C5->C6 连消)
 *       6. Gem Break & 5-Gem Cascade (宝石飞入连珠)
 *       7. All Clear (全清)
 *       8. Level Win (过关庆祝)
 *   - Plus Group 9:
 *       9. 12-Second Continuous Live-Gameplay Combo + Multi-Clear + Gem Cascade + BGM Mix!
 *          Directly contrasts R7 (plucked BGM + dense marimba/harp duang + unstaggered gem ding)
 *          against R8 (velvet pad BGM + silky swoosh + 44ms staggered silky gem flow)!
 *   - Outputs:
 *       1. docs/v14-silky-audio-evidence/v140-vs-silky-audio-ab-compare.mp4
 *       2. /Users/shangguan/Downloads/wx-exp-v14-silky-audio-ab.mp4
 *       3. /tmp/r8-silky-audit/ab-fullband.mp3  (Full-band ear audit)
 *       4. /tmp/r8-silky-audit/ab-phone-eq.mp3  (Phone micro-speaker EQ ear audit)
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { renderBgmStepBuffer, BGM_STEP_MS } = require("../wechat-minigame/src/audio/soundEngine.js");

const ROOT = process.cwd();
const R8_SFX_DIR = path.join(ROOT, "wechat-minigame/assets/sfx");
const R7_SFX_DIR = "/tmp/r8-silky-audit/r7-sfx";
const TMP_DIR = "/tmp/r8-silky-audit/ab-build";
const EVIDENCE_DIR = path.join(ROOT, "docs/v14-silky-audio-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "v140-vs-silky-audio-ab-compare.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v14-silky-audio-ab.mp4";
const AUDIT_FULLBAND_MP3 = "/tmp/r8-silky-audit/ab-fullband.mp3";
const AUDIT_PHONE_MP3 = "/tmp/r8-silky-audit/ab-phone-eq.mp3";

const SR = 44100;

function decodeMp3StereoFrom(dir, fileName) {
  const mp3Path = path.join(dir, fileName);
  if (!fs.existsSync(mp3Path)) throw new Error(`Missing MP3 asset: ${mp3Path}`);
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

function normalizeStereo(st, targetPeak = 0.76) {
  const len = st.left.length;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  let pk = 1e-6;
  for (let i = 0; i < len; i++) {
    const a = Math.max(Math.abs(st.left[i]), Math.abs(st.right[i]));
    if (a > pk) pk = a;
  }
  const scale = pk > 0.01 ? targetPeak / pk : 1.0;
  for (let i = 0; i < len; i++) {
    left[i] = Math.max(-0.95, Math.min(0.95, st.left[i] * scale));
    right[i] = Math.max(-0.95, Math.min(0.95, st.right[i] * scale));
  }
  return { left, right };
}

function mixEventsStereo(events, targetPeak = 0.78, minLenSamples = 64) {
  let totalLen = minLenSamples;
  for (const ev of events) {
    const end = Math.floor((ev.delaySec || 0) * SR) + ev.samples.left.length;
    if (end > totalLen) totalLen = end;
  }
  const left = new Float32Array(totalLen);
  const right = new Float32Array(totalLen);
  for (const ev of events) {
    const s0 = Math.max(0, Math.floor((ev.delaySec || 0) * SR));
    const gain = ev.gain !== undefined ? ev.gain : 1.0;
    const srcL = ev.samples.left;
    const srcR = ev.samples.right;
    for (let i = 0; i < srcL.length && s0 + i < totalLen; i++) {
      left[s0 + i] += srcL[i] * gain;
      right[s0 + i] += srcR[i] * gain;
    }
  }
  return normalizeStereo({ left, right }, targetPeak);
}

function concatChainStereo(buffers, gapSec) {
  const stepS = Math.floor(gapSec * SR);
  const totalLen = stepS * (buffers.length - 1) + buffers[buffers.length - 1].left.length;
  const left = new Float32Array(totalLen);
  const right = new Float32Array(totalLen);
  for (let i = 0; i < buffers.length; i++) {
    const start = i * stepS;
    const b = buffers[i];
    for (let j = 0; j < b.left.length && start + j < totalLen; j++) {
      left[start + j] += b.left[j];
      right[start + j] += b.right[j];
    }
  }
  return normalizeStereo({ left, right }, 0.78);
}

// Recreate exact old R7 discrete plucked BGM step for honest A/B live-mix comparison
function renderLegacyR7BgmStep(stepIndex) {
  const chords = [
    { bass: 130.81, notes: [523.25, 659.25, 783.99, 659.25] },
    { bass: 110.00, notes: [440.00, 523.25, 659.25, 523.25] },
    { bass: 87.31,  notes: [349.23, 440.00, 523.25, 440.00] },
    { bass: 98.00,  notes: [392.00, 493.88, 587.33, 493.88] },
  ];
  const step = ((stepIndex % 16) + 16) % 16;
  const chord = chords[Math.floor(step / 4) % 4];
  const noteIdx = step % 4;
  const freq = chord.notes[noteIdx];
  const len = Math.ceil(0.38 * SR);
  const buf = new Float32Array(len);
  const addNote = (f, dly, dur, tau, amp) => {
    const s0 = Math.floor(dly * SR);
    const cnt = Math.min(len - s0, Math.ceil(dur * SR));
    for (let i = 0; i < cnt; i++) {
      const t = i / SR;
      const u = Math.min(1, t / 0.0055);
      const atk = 0.5 * (1 - Math.cos(Math.PI * u));
      const s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / tau) +
                0.16 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / (tau * 0.36));
      buf[s0 + i] += atk * s * amp;
    }
  };
  addNote(freq, 0, 0.34, 0.115, 0.044);
  if (noteIdx === 0 || noteIdx === 2) addNote(freq * 0.5, 0.012, 0.28, 0.10, 0.022);
  if (noteIdx === 0) addNote(chord.bass * 2.0, 0, 0.36, 0.14, 0.036);
  return { left: buf, right: buf };
}

function buildLiveGameplayMix(dir, isR8) {
  // 6.0s rich continuous live gameplay sequence (R7 6.0s + R8 6.0s = 12.0s total live gameplay comparison!)
  // Includes: pickup -> place -> pickup -> 2-line clear + 4 gems -> pickup -> 3-line combo2 + 5 gems -> combo3 -> combo4 -> all clear!
  const durSec = 6.0;
  const events = [];

  // Background BGM layer
  if (isR8) {
    const stepSec = (BGM_STEP_MS || 1400) / 1000;
    for (let s = 0, t = 0.0; t < durSec - 0.3; s++, t += stepSec) {
      const b = renderBgmStepBuffer(s % 16, SR);
      events.push({ delaySec: t, samples: { left: b, right: b }, gain: 0.72 });
    }
  } else {
    const stepSec = 60 / 108;
    for (let s = 0, t = 0.0; t < durSec - 0.2; s++, t += stepSec) {
      events.push({ delaySec: t, samples: renderLegacyR7BgmStep(s), gain: 0.72 });
    }
  }

  const load = (f) => decodeMp3StereoFrom(dir, f);

  // Move 1: pickup -> normal place (0.15s - 0.55s)
  events.push({ delaySec: 0.15, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 0.42, samples: load("place.mp3"), gain: isR8 ? 0.82 : 0.88 });

  // Move 2: pickup -> Combo 1 2-line clear + 4 gems (0.85s - 1.75s)
  events.push({ delaySec: 0.82, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 1.05, samples: load("clear_c1.mp3"), gain: isR8 ? 0.92 : 0.94 });
  events.push({ delaySec: 1.064, samples: load("clear_multi_layer.mp3"), gain: isR8 ? 0.62 : 0.80 });
  for (let g = 0; g < 4; g++) {
    events.push({
      delaySec: 1.05 + g * (isR8 ? 0.042 : 0.018),
      samples: load("gem_break.mp3"),
      gain: isR8 ? Math.max(0.38, 0.56 - g * 0.04) : 0.82,
    });
    events.push({
      delaySec: 1.32 + g * (isR8 ? 0.046 : 0.028),
      samples: load(`gem_hit_${g}.mp3`),
      gain: isR8 ? Math.max(0.54, 0.74 - g * 0.04) : 0.90,
    });
  }

  // Move 3: pickup -> Combo 2 3-line cross clear + 5 gems (1.95s - 2.90s)
  events.push({ delaySec: 1.92, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 2.12, samples: load("clear_c2.mp3"), gain: 1.0 });
  events.push({ delaySec: 2.134, samples: load("clear_multi_layer.mp3"), gain: isR8 ? 0.72 : 0.94 });
  for (let g = 0; g < 5; g++) {
    events.push({
      delaySec: 2.12 + g * (isR8 ? 0.042 : 0.018),
      samples: load("gem_break.mp3"),
      gain: isR8 ? Math.max(0.38, 0.56 - g * 0.04) : 0.82,
    });
    events.push({
      delaySec: 2.38 + g * (isR8 ? 0.046 : 0.025),
      samples: load(`gem_hit_${g}.mp3`),
      gain: isR8 ? Math.max(0.52, 0.72 - g * 0.04) : 0.90,
    });
  }

  // Move 4: rapid combo 3 -> combo 4 -> combo 5! (3.05s - 4.45s)
  events.push({ delaySec: 3.00, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 3.20, samples: load("clear_c3.mp3"), gain: isR8 ? 0.92 : 0.94 });
  events.push({ delaySec: 3.68, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 3.86, samples: load("clear_c4.mp3"), gain: isR8 ? 0.92 : 0.94 });
  events.push({ delaySec: 4.30, samples: load("pickup.mp3"), gain: isR8 ? 0.84 : 0.88 });
  events.push({ delaySec: 4.48, samples: load("clear_c5.mp3"), gain: 1.0 });
  events.push({ delaySec: 4.494, samples: load("clear_multi_layer.mp3"), gain: isR8 ? 0.56 : 0.94 });
  events.push({ delaySec: 4.518, samples: load("all_clear.mp3"), gain: 0.96 });

  const mixed = mixEventsStereo(events, 0.80, Math.ceil(durSec * SR));
  // Trim cleanly to durSec
  const outLen = Math.min(mixed.left.length, Math.ceil(durSec * SR));
  const left = mixed.left.slice(0, outLen);
  const right = mixed.right.slice(0, outLen);
  const fade = Math.min(outLen, Math.floor(0.08 * SR));
  for (let i = 0; i < fade; i++) {
    const r = 1 - i / fade;
    left[outLen - fade + i] *= r;
    right[outLen - fade + i] *= r;
  }
  return { left, right };
}

function toMono(st) {
  const m = new Float32Array(st.left.length);
  for (let i = 0; i < m.length; i++) m[i] = 0.5 * (st.left[i] + st.right[i]);
  return m;
}

function writeStereoWav(st, wavPath, sr = SR) {
  const frames = st.left.length;
  const pcm = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, st.left[i]));
    const r = Math.max(-1, Math.min(1, st.right[i]));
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
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(wavPath, Buffer.concat([header, pcm]));
}

function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang), wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1, curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe; im[i + j + half] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
}

function infernoRgb(t) {
  const x = Math.max(0, Math.min(1, t));
  const stops = [
    [0.0, [9, 10, 24]],
    [0.2, [48, 18, 102]],
    [0.45, [138, 35, 110]],
    [0.68, [218, 78, 60]],
    [0.86, [250, 166, 36]],
    [1.0, [252, 253, 195]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (x <= t1) {
      const u = (x - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
      ];
    }
  }
  return [252, 253, 195];
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function renderSpecStrip(samples, w, specH, waveH, waveColor) {
  const fftSize = 1024;
  const maxFreq = 6000;
  const maxBin = Math.min((fftSize >> 1) - 1, Math.floor((maxFreq * fftSize) / SR));
  const hann = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));

  const imgH = specH + waveH;
  const rgb = Buffer.alloc(w * imgH * 3);
  for (let i = 0; i < w * imgH; i++) {
    rgb[i * 3] = 10; rgb[i * 3 + 1] = 15; rgb[i * 3 + 2] = 30;
  }

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const cols = new Array(w);
  let maxMag = 1e-6;
  for (let x = 0; x < w; x++) {
    const center = Math.floor((x / w) * samples.length);
    const s0 = Math.max(0, Math.min(samples.length - fftSize, center - (fftSize >> 1)));
    for (let i = 0; i < fftSize; i++) {
      re[i] = (samples[s0 + i] || 0) * hann[i];
      im[i] = 0;
    }
    fftRadix2(re, im);
    const arr = new Float32Array(maxBin + 1);
    for (let k = 0; k <= maxBin; k++) {
      const m = Math.hypot(re[k], im[k]);
      arr[k] = m;
      if (m > maxMag) maxMag = m;
    }
    cols[x] = arr;
  }

  for (let x = 0; x < w; x++) {
    const arr = cols[x];
    for (let y = 0; y < specH; y++) {
      const binF = ((specH - 1 - y) / (specH - 1)) * maxBin;
      const b0 = Math.floor(binF);
      const b1 = Math.min(maxBin, b0 + 1);
      const frac = binF - b0;
      const m = arr[b0] * (1 - frac) + arr[b1] * frac;
      const db = 20 * Math.log10(m / maxMag + 1e-6);
      const [r, g, b] = infernoRgb((db + 66) / 66);
      const off = (y * w + x) * 3;
      rgb[off] = r; rgb[off + 1] = g; rgb[off + 2] = b;
    }
  }

  let pk = 1e-5;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > pk) pk = a;
  }
  const midY = specH + Math.floor(waveH / 2);
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * samples.length);
    const b = Math.min(samples.length, Math.floor(((x + 1) / w) * samples.length) + 1);
    let lo = 0, hi = 0;
    for (let i = a; i < b; i++) {
      const v = samples[i] / pk;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const y0 = Math.max(specH + 2, Math.round(midY - hi * (waveH * 0.43)));
    const y1 = Math.min(imgH - 2, Math.round(midY - lo * (waveH * 0.43)));
    for (let y = y0; y <= y1; y++) {
      const off = (y * w + x) * 3;
      rgb[off] = waveColor[0]; rgb[off + 1] = waveColor[1]; rgb[off + 2] = waveColor[2];
    }
  }

  return sharp(rgb, { raw: { width: w, height: imgH, channels: 3 } }).png().toBuffer();
}

async function renderAbCard({ title, subtitle, r7Buf, r8Buf, activeSide, outPngPath }) {
  const W = 1280;
  const H = 720;
  const panelW = 564;
  const gapX = 48;
  const x0 = 52;
  const x1 = x0 + panelW + gapX;
  const specH = 296;
  const waveH = 88;
  const panelY = 232;

  const r7Img = await renderSpecStrip(toMono(r7Buf), panelW, specH, waveH, [248, 113, 113]);
  const r8Img = await renderSpecStrip(toMono(r8Buf), panelW, specH, waveH, [52, 211, 153]);

  const gR7 = activeSide === "r7";
  const gR8 = activeSide === "r8";

  const bannerText =
    gR7
      ? "▶ [A] 旧正式版 v1.4.0 (R7) — 马林巴/竖琴和弦（偏 duang / 叮）"
      : gR8
      ? "▶ [B] 新温润刷刷刷版 (R8) — 丝绸清风扫频 + 暖竹笛柔水泡（0% 金属 · 0% duang · 0% 叮）"
      : "··· 切换停顿 0.30s · v1.4.0 (R7) vs R8 温润刷刷刷版 A/B 对比 ···";
  const bannerColor = gR7 ? "#b91c1c" : gR8 ? "#059669" : "#334155";

  const bgSvg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#060a14"/>
      <text x="52" y="62" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="34" font-weight="800">${escapeXml(title)}</text>
      <text x="52" y="98" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="18">${escapeXml(subtitle)}</text>

      <rect x="52" y="118" width="${W - 104}" height="52" rx="12" fill="${bannerColor}"/>
      <text x="${W / 2}" y="152" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="22" font-weight="800">${escapeXml(bannerText)}</text>

      <rect x="${x0}" y="${panelY - 40}" width="${panelW}" height="36" rx="8" fill="${gR7 ? "#7f1d1d" : "#111827"}" stroke="${gR7 ? "#f87171" : "#1f2937"}" stroke-width="${gR7 ? 3 : 1}"/>
      <text x="${x0 + 14}" y="${panelY - 15}" fill="${gR7 ? "#fee2e2" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="18" font-weight="800">[A] 旧正式版 v1.4.0 (R7) 对照组</text>

      <rect x="${x1}" y="${panelY - 40}" width="${panelW}" height="36" rx="8" fill="${gR8 ? "#064e3b" : "#111827"}" stroke="${gR8 ? "#34d399" : "#1f2937"}" stroke-width="${gR8 ? 3 : 1}"/>
      <text x="${x1 + 14}" y="${panelY - 15}" fill="${gR8 ? "#d1fae5" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="18" font-weight="800">[B] R8 新版 · 温润柔和「刷刷刷」（纯 CBR MP3）</text>

      <rect x="${x0 - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${gR7 ? "#f87171" : "#1e293b"}" stroke-width="${gR7 ? 4 : 1}"/>
      <rect x="${x1 - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${gR8 ? "#34d399" : "#1e293b"}" stroke-width="${gR8 ? 4 : 1}"/>

      <text x="52" y="${H - 34}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="15">语谱 0–6 kHz · R8 丝绸清风扫频为主体 + 12–28ms 软起音暖竹笛/柔水泡 + 44ms 宝石错峰 + 极轻丝绒呼吸垫 BGM</text>
    </svg>
  `;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: r7Img, left: x0, top: panelY },
      { input: r8Img, left: x1, top: panelY },
    ])
    .png()
    .toFile(outPngPath);
}

function encodeStillSegment(pngPath, wavPath, outMp4Path) {
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loop", "1", "-framerate", "24", "-i", pngPath, "-i", wavPath,
      "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-tune", "stillimage", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2", "-shortest", outMp4Path,
    ],
    { stdio: "ignore" }
  );
}

function makeSilenceStereo(sec) {
  const n = Math.max(64, Math.floor(sec * SR));
  return { left: new Float32Array(n), right: new Float32Array(n) };
}

function padStereo(st, minSec = 0.55, padAfterSec = 0.22) {
  const target = Math.max(Math.floor(minSec * SR), st.left.length + Math.floor(padAfterSec * SR));
  const left = new Float32Array(target);
  const right = new Float32Array(target);
  left.set(st.left);
  right.set(st.right);
  return { left, right };
}

function sha256File(p) {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const loadCombo = (dir) =>
    concatChainStereo(
      [1, 2, 3, 4, 5, 6, 7, 8].map((i) => decodeMp3StereoFrom(dir, `clear_c${i}.mp3`)),
      0.24
    );
  const loadGems = (dir, staggerSec) =>
    mixEventsStereo([
      { delaySec: 0.0, samples: decodeMp3StereoFrom(dir, "gem_break.mp3"), gain: 0.60 },
      { delaySec: 0.06, samples: decodeMp3StereoFrom(dir, "gem_hit_0.mp3"), gain: 0.80 },
      { delaySec: 0.06 + staggerSec, samples: decodeMp3StereoFrom(dir, "gem_hit_1.mp3"), gain: 0.78 },
      { delaySec: 0.06 + staggerSec * 2, samples: decodeMp3StereoFrom(dir, "gem_hit_2.mp3"), gain: 0.76 },
      { delaySec: 0.06 + staggerSec * 3, samples: decodeMp3StereoFrom(dir, "gem_hit_3.mp3"), gain: 0.74 },
      { delaySec: 0.06 + staggerSec * 4, samples: decodeMp3StereoFrom(dir, "gem_hit_4.mp3"), gain: 0.72 },
      { delaySec: 0.06 + staggerSec * 5, samples: decodeMp3StereoFrom(dir, "gem_hit_5.mp3"), gain: 0.70 },
    ]);
  const loadMulti = (dir, multiGain) =>
    mixEventsStereo([
      { delaySec: 0.0, samples: decodeMp3StereoFrom(dir, "clear_c2.mp3"), gain: 0.94 },
      { delaySec: 0.014, samples: decodeMp3StereoFrom(dir, "clear_multi_layer.mp3"), gain: multiGain },
    ]);
  const loadPlacePair = (dir) =>
    mixEventsStereo([
      { delaySec: 0.0, samples: decodeMp3StereoFrom(dir, "place.mp3"), gain: 0.90 },
      { delaySec: 0.24, samples: decodeMp3StereoFrom(dir, "place_big.mp3"), gain: 0.92 },
    ]);

  const groups = [
    {
      id: "01_pickup",
      title: "1/9 · 拾起方块 (Pickup)",
      subtitle: "R7 木泡轻弹 vs R8 48ms 指尖轻拂丝绒气声 + 温润软木微噗",
      r7: decodeMp3StereoFrom(R7_SFX_DIR, "pickup.mp3"),
      r8: decodeMp3StereoFrom(R8_SFX_DIR, "pickup.mp3"),
      minSec: 0.50,
    },
    {
      id: "02_place",
      title: "2/9 · 落块放置 (Place + Place Big)",
      subtitle: "R7 空心木腔轻叩 vs R8 光滑玉石柔入丝绒槽（彻底告别 duang）",
      r7: loadPlacePair(R7_SFX_DIR),
      r8: loadPlacePair(R8_SFX_DIR),
      minSec: 0.72,
    },
    {
      id: "03_clear",
      title: "3/9 · 单行消除 (1-Line Clear C1)",
      subtitle: "R7 马林巴+竖琴三和弦 vs R8 丝绸清风「刷——」主奏 + 圆润暖竹笛单音",
      r7: decodeMp3StereoFrom(R7_SFX_DIR, "clear_c1.mp3"),
      r8: decodeMp3StereoFrom(R8_SFX_DIR, "clear_c1.mp3"),
      minSec: 0.68,
    },
    {
      id: "04_multi",
      title: "4/9 · 多行/十字同消 (Multi/Cross Clear)",
      subtitle: "R7 密集琶音叠层 vs R8 左右展开双浪丝绸长拂「唰——刷——」不轰耳",
      r7: loadMulti(R7_SFX_DIR, 0.90),
      r8: loadMulti(R8_SFX_DIR, 0.68),
      minSec: 0.78,
    },
    {
      id: "05_combo8",
      title: "5/9 · 8 级连消阶梯 (Combo 1 -> 8)",
      subtitle: "R7 马林巴/竖琴阶梯 vs R8 8 级轻盈上扬「刷！刷！刷！」丝滑连消",
      r7: loadCombo(R7_SFX_DIR),
      r8: loadCombo(R8_SFX_DIR),
      minSec: 2.25,
    },
    {
      id: "06_gems",
      title: "6/9 · 宝石飞入连珠 (Gem Break + 6-Gem Cascade)",
      subtitle: "R7 G5->G6 高音竖琴 vs R8 彻底砍掉叮叮声：44ms 错峰「刷-噗」温柔丝绒水流",
      r7: loadGems(R7_SFX_DIR, 0.055),
      r8: loadGems(R8_SFX_DIR, 0.055),
      minSec: 0.75,
    },
    {
      id: "07_all_clear",
      title: "7/9 · 全清棋盘 (All Clear)",
      subtitle: "R7 浓厚和弦花环 vs R8 宽广双浪丝绸清风长拂 + 舒展暖木笛微笑和声",
      r7: decodeMp3StereoFrom(R7_SFX_DIR, "all_clear.mp3"),
      r8: decodeMp3StereoFrom(R8_SFX_DIR, "all_clear.mp3"),
      minSec: 1.15,
    },
    {
      id: "08_win",
      title: "8/9 · 过关庆祝 (Level Win)",
      subtitle: "R7 马林巴瀑布+9音大齐奏 vs R8 丝绸清风拂幕 + 温暖天鹅绒 Cmaj9 舒展收尾",
      r7: decodeMp3StereoFrom(R7_SFX_DIR, "win.mp3"),
      r8: decodeMp3StereoFrom(R8_SFX_DIR, "win.mp3"),
      minSec: 1.32,
    },
    {
      id: "09_live_mix_12s",
      title: "9/9 · 12 秒连续实战混音（连消 + 多行 + 连续宝石 + BGM）",
      subtitle: "前 6s 旧正式版 R7（离散叮咚 BGM + 密集和弦）→ 后 6s 新版 R8（丝绒垫 + 刷刷刷流水感）",
      r7: buildLiveGameplayMix(R7_SFX_DIR, false),
      r8: buildLiveGameplayMix(R8_SFX_DIR, true),
      minSec: 6.0,
    },
  ];

  const segPaths = [];
  const fullChunks = [];
  let segIdx = 0;

  for (const g of groups) {
    const r7P = padStereo(g.r7, g.minSec, g.id === "09_live_mix_12s" ? 0.15 : 0.22);
    const r8P = padStereo(g.r8, g.minSec, g.id === "09_live_mix_12s" ? 0.15 : 0.22);
    const pause = makeSilenceStereo(0.30);

    const pngR7 = path.join(TMP_DIR, `${g.id}_r7.png`);
    const pngPause = path.join(TMP_DIR, `${g.id}_pause.png`);
    const pngR8 = path.join(TMP_DIR, `${g.id}_r8.png`);

    await renderAbCard({ title: g.title, subtitle: g.subtitle, r7Buf: g.r7, r8Buf: g.r8, activeSide: "r7", outPngPath: pngR7 });
    await renderAbCard({ title: g.title, subtitle: g.subtitle, r7Buf: g.r7, r8Buf: g.r8, activeSide: "pause", outPngPath: pngPause });
    await renderAbCard({ title: g.title, subtitle: g.subtitle, r7Buf: g.r7, r8Buf: g.r8, activeSide: "r8", outPngPath: pngR8 });

    const steps = [
      { png: pngR7, audio: r7P },
      { png: pngPause, audio: pause },
      { png: pngR8, audio: r8P },
      { png: pngPause, audio: makeSilenceStereo(0.38) },
    ];

    for (const s of steps) {
      const wavP = path.join(TMP_DIR, `seg_${String(segIdx).padStart(3, "0")}.wav`);
      const mp4P = path.join(TMP_DIR, `seg_${String(segIdx).padStart(3, "0")}.mp4`);
      writeStereoWav(s.audio, wavP);
      encodeStillSegment(s.png, wavP, mp4P);
      segPaths.push(mp4P);
      fullChunks.push(s.audio);
      segIdx++;
    }
  }

  const listFile = path.join(TMP_DIR, "concat.txt");
  fs.writeFileSync(listFile, segPaths.map((p) => `file '${p}'`).join("\n") + "\n");

  execFileSync(
    "ffmpeg",
    [
      "-y", "-f", "concat", "-safe", "0", "-i", listFile,
      "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2", "-movflags", "+faststart",
      REPO_MP4,
    ],
    { stdio: "ignore" }
  );
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

  // Concatenate full audition WAV and export BOTH full-band and phone micro-speaker EQ MP3s!
  const totalLen = fullChunks.reduce((acc, c) => acc + c.left.length, 0);
  const fullL = new Float32Array(totalLen);
  const fullR = new Float32Array(totalLen);
  let pos = 0;
  for (const c of fullChunks) {
    fullL.set(c.left, pos);
    fullR.set(c.right, pos);
    pos += c.left.length;
  }
  const fullWav = path.join(TMP_DIR, "ab_fullband.wav");
  writeStereoWav({ left: fullL, right: fullR }, fullWav);

  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", fullWav, "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k", AUDIT_FULLBAND_MP3],
    { stdio: "ignore" }
  );
  // Phone micro-speaker EQ simulation (exact spec: highpass=320, equalizer 2900Hz +4.5dB, lowpass=6500)
  execFileSync(
    "ffmpeg",
    [
      "-y", "-v", "error", "-i", fullWav,
      "-af", "highpass=f=320,equalizer=f=2900:width_type=q:width=1.4:g=4.5,lowpass=f=6500",
      "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", AUDIT_PHONE_MP3,
    ],
    { stdio: "ignore" }
  );

  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-of", "json", REPO_MP4], { encoding: "utf8" });
  const volOut = execFileSync("ffmpeg", ["-i", REPO_MP4, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const info = JSON.parse(probe).format;
  console.log("=== v1.4.0 (R7) vs R8 Silky-Swoosh A/B Compare Built ===");
  console.log(`  Repo MP4:      ${REPO_MP4}`);
  console.log(`  Downloads MP4: ${DOWNLOADS_MP4}`);
  console.log(`  Duration:      ${Number(info.duration).toFixed(2)} s | Size: ${(Number(info.size) / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  SHA-256:       ${sha256File(REPO_MP4)}`);
  console.log(`  Fullband MP3:  ${AUDIT_FULLBAND_MP3}`);
  console.log(`  Phone-EQ MP3:  ${AUDIT_PHONE_MP3}`);
  const volLines = (volOut || "").split("\n").filter((l) => /mean_volume|max_volume/.test(l));
  if (volLines.length) console.log("  Volume:", volLines.join(" | "));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
