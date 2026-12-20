#!/usr/bin/env node
/**
 * Item #51 Internal Comparison Experiment:
 * Build Original iOS vs R7 (Clean-Room Organic) vs Direct-Slice (Original Sliced Exp)
 * Triple Stereo Audio Comparison Video & Dual-Device Audit Tracks.
 *
 * Outputs:
 *   1. docs/audio-direct-slice-exp-evidence/orig-vs-r7-vs-slice-compare.mp4
 *   2. /Users/shangguan/Downloads/wx-exp-audio-direct-slice-compare.mp4
 *   3. /tmp/audio-direct-slice-exp/compare-fullband.mp3
 *   4. /tmp/audio-direct-slice-exp/compare-phone-speaker.mp3
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const SLICE_SFX_DIR = path.join(ROOT, "wechat-minigame/assets/sfx");
const R7_SFX_DIR = "/tmp/audio-direct-slice-exp/r7-sfx";
const ORIG_WAV = "/tmp/audio-direct-slice-exp/orig_full.wav";
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";

const TMP_DIR = "/tmp/audio-direct-slice-exp/triple-compare";
const EVIDENCE_DIR = path.join(ROOT, "docs/audio-direct-slice-exp-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "orig-vs-r7-vs-slice-compare.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-audio-direct-slice-compare.mp4";
const AUDIT_FULLBAND_MP3 = "/tmp/audio-direct-slice-exp/compare-fullband.mp3";
const AUDIT_PHONE_MP3 = "/tmp/audio-direct-slice-exp/compare-phone-speaker.mp3";

const SR = 44100;

function ensureOrigWav() {
  if (!fs.existsSync(ORIG_WAV)) {
    fs.mkdirSync(path.dirname(ORIG_WAV), { recursive: true });
    execFileSync(
      "ffmpeg",
      ["-y", "-i", SOURCE_MP4, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2", ORIG_WAV],
      { stdio: "ignore" }
    );
  }
}

function readStereoWav(wavPath) {
  const buf = fs.readFileSync(wavPath);
  const sampleRate = buf.readUInt32LE(24);
  const channels = buf.readUInt16LE(22);
  let pos = 12;
  while (pos < buf.length - 8) {
    const id = buf.toString("ascii", pos, pos + 4);
    const sz = buf.readUInt32LE(pos + 4);
    if (id === "data") {
      const start = pos + 8;
      const frames = Math.floor(sz / (2 * channels));
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const l = buf.readInt16LE(start + i * channels * 2) / 32768;
        const r = channels > 1 ? buf.readInt16LE(start + (i * channels + 1) * 2) / 32768 : l;
        left[i] = l;
        right[i] = r;
      }
      return { sampleRate, frames, left, right };
    }
    pos += 8 + sz + (sz % 2);
  }
  throw new Error("No data chunk");
}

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

function mixEventsStereo(events, targetPeak = 0.78) {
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
    const srcL = ev.samples.left;
    const srcR = ev.samples.right;
    for (let i = 0; i < srcL.length && s0 + i < totalLen; i++) {
      left[s0 + i] += srcL[i] * gain;
      right[s0 + i] += srcR[i] * gain;
    }
  }
  return normalizeStereo({ left, right }, targetPeak);
}

function sliceOrigStereo(wav, startSec, durSec) {
  const s0 = Math.max(0, Math.floor(startSec * wav.sampleRate));
  const len = Math.max(64, Math.floor(durSec * wav.sampleRate));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  for (let i = 0; i < len && s0 + i < wav.frames; i++) {
    left[i] = wav.left[s0 + i];
    right[i] = wav.right[s0 + i];
  }
  const f = Math.min(Math.floor(0.005 * SR), Math.floor(len / 4));
  for (let i = 0; i < f; i++) {
    const g = i / f;
    left[i] *= g; right[i] *= g;
    left[len - 1 - i] *= g; right[len - 1 - i] *= g;
  }
  return normalizeStereo({ left, right }, 0.76);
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
  const maxFreq = 6500;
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

async function renderTripleCard({ title, subtitle, origBuf, r7Buf, sliceBuf, activeSide, outPngPath }) {
  const W = 1280;
  const H = 720;
  const panelW = 376;
  const gapX = 24;
  const x0 = 52;
  const x1 = x0 + panelW + gapX;
  const x2 = x1 + panelW + gapX;
  const specH = 290;
  const waveH = 84;
  const panelY = 232;

  const origImg = await renderSpecStrip(toMono(origBuf), panelW, specH, waveH, [56, 189, 248]);
  const r7Img = await renderSpecStrip(toMono(r7Buf), panelW, specH, waveH, [52, 211, 153]);
  const sliceImg = await renderSpecStrip(toMono(sliceBuf), panelW, specH, waveH, [251, 191, 36]);

  const gOrig = activeSide === "orig";
  const gR7 = activeSide === "r7";
  const gSlice = activeSide === "slice";

  const bannerText =
    activeSide === "orig"
      ? "▶ [A] 原版 iOS 60fps 真机录屏原声（标定基准）"
      : activeSide === "r7"
      ? "▶ [B] R7 100% 净室合成版（正式可商用温润原版风）"
      : activeSide === "slice"
      ? "▶ [C] Direct-Slice 实切实验版（纯器乐 0 英文串音 · 仅内部对比）"
      : "··· 切换停顿 0.28s · 原版 vs R7 净室 vs Direct-Slice 实切三方对比 ···";
  const bannerColor = gOrig ? "#0284c7" : gR7 ? "#059669" : gSlice ? "#d97706" : "#334155";

  const bgSvg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#060a14"/>
      <text x="52" y="62" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="33" font-weight="800">${escapeXml(title)}</text>
      <text x="52" y="98" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="18">${escapeXml(subtitle)}</text>

      <rect x="52" y="118" width="${W - 104}" height="52" rx="12" fill="${bannerColor}"/>
      <text x="${W / 2}" y="152" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="22" font-weight="800">${escapeXml(bannerText)}</text>

      <rect x="${x0}" y="${panelY - 40}" width="${panelW}" height="36" rx="8" fill="${gOrig ? "#0c4a6e" : "#111827"}" stroke="${gOrig ? "#38bdf8" : "#1f2937"}" stroke-width="${gOrig ? 3 : 1}"/>
      <text x="${x0 + 12}" y="${panelY - 15}" fill="${gOrig ? "#e0f2fe" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="16" font-weight="800">[A] 原版 iOS 真机立体声</text>

      <rect x="${x1}" y="${panelY - 40}" width="${panelW}" height="36" rx="8" fill="${gR7 ? "#064e3b" : "#111827"}" stroke="${gR7 ? "#34d399" : "#1f2937"}" stroke-width="${gR7 ? 3 : 1}"/>
      <text x="${x1 + 12}" y="${panelY - 15}" fill="${gR7 ? "#d1fae5" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="16" font-weight="800">[B] R7 净室合成（商用基线）</text>

      <rect x="${x2}" y="${panelY - 40}" width="${panelW}" height="36" rx="8" fill="${gSlice ? "#78350f" : "#111827"}" stroke="${gSlice ? "#fbbf24" : "#1f2937"}" stroke-width="${gSlice ? 3 : 1}"/>
      <text x="${x2 + 12}" y="${panelY - 15}" fill="${gSlice ? "#fef3c7" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="16" font-weight="800">[C] Direct-Slice 实切（仅测试）</text>

      <rect x="${x0 - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${gOrig ? "#38bdf8" : "#1e293b"}" stroke-width="${gOrig ? 4 : 1}"/>
      <rect x="${x1 - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${gR7 ? "#34d399" : "#1e293b"}" stroke-width="${gR7 ? 4 : 1}"/>
      <rect x="${x2 - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${gSlice ? "#fbbf24" : "#1e293b"}" stroke-width="${gSlice ? 4 : 1}"/>

      <text x="52" y="${H - 34}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="15">语谱纵轴 0–6.5 kHz · Item #51 内部听感标定实验（仅限测试号 wx91b93b31d0145e09，严禁用于正式商用发布）</text>
    </svg>
  `;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: origImg, left: x0, top: panelY },
      { input: r7Img, left: x1, top: panelY },
      { input: sliceImg, left: x2, top: panelY },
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

function buildVersionTrack(dir, kind) {
  const dec = (f) => decodeMp3StereoFrom(dir, f);
  if (kind === "pickup") return normalizeStereo(dec("pickup.mp3"), 0.76);
  if (kind === "place") return concatChainStereo([dec("place.mp3"), dec("place_big.mp3")], 0.36);
  if (kind === "clear1") return normalizeStereo(dec("clear_c1.mp3"), 0.78);
  if (kind === "clear_multi") {
    return mixEventsStereo([
      { samples: dec("clear_c2.mp3"), delaySec: 0, gain: 0.92 },
      { samples: dec("clear_multi_layer.mp3"), delaySec: 0.014, gain: 0.84 },
    ]);
  }
  if (kind === "combo8") {
    return mixEventsStereo([
      { samples: dec("clear_c1.mp3"), delaySec: 0.00, gain: 0.88 },
      { samples: dec("clear_c2.mp3"), delaySec: 0.42, gain: 0.89 },
      { samples: dec("clear_c3.mp3"), delaySec: 0.84, gain: 0.90 },
      { samples: dec("clear_c4.mp3"), delaySec: 1.26, gain: 0.92 },
      { samples: dec("clear_c5.mp3"), delaySec: 1.68, gain: 0.94 },
      { samples: dec("clear_c6.mp3"), delaySec: 2.10, gain: 0.95 },
      { samples: dec("clear_c7.mp3"), delaySec: 2.52, gain: 0.96 },
      { samples: dec("clear_c8.mp3"), delaySec: 2.94, gain: 0.99 },
      { samples: dec("clear_multi_layer.mp3"), delaySec: 2.954, gain: 0.80 },
    ]);
  }
  if (kind === "gem") {
    return mixEventsStereo([
      { samples: dec("gem_break.mp3"), delaySec: 0.00, gain: 0.82 },
      { samples: dec("gem_hit_0.mp3"), delaySec: 0.11, gain: 0.86 },
      { samples: dec("gem_hit_1.mp3"), delaySec: 0.23, gain: 0.88 },
      { samples: dec("gem_hit_2.mp3"), delaySec: 0.35, gain: 0.90 },
      { samples: dec("gem_hit_3.mp3"), delaySec: 0.47, gain: 0.92 },
    ]);
  }
  if (kind === "all_clear") {
    return mixEventsStereo([
      { samples: dec("clear_c4.mp3"), delaySec: 0.00, gain: 0.84 },
      { samples: dec("all_clear.mp3"), delaySec: 0.038, gain: 0.96 },
    ]);
  }
  if (kind === "win") return normalizeStereo(dec("win.mp3"), 0.80);
  throw new Error(`Unknown kind: ${kind}`);
}

async function main() {
  ensureOrigWav();
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const wav = readStereoWav(ORIG_WAV);

  // Use clean original reference excerpts for [A] Original panel
  const ITEMS = [
    {
      id: "01_pickup",
      kind: "pickup",
      title: "1/8 拾起方块（Pickup）",
      subtitle: "[A] 原版实录 23.28s vs [B] R7 净室木泡 vs [C] Direct-Slice 原声实切",
      origBuf: sliceOrigStereo(wav, 21.02, 0.20),
    },
    {
      id: "02_place",
      kind: "place",
      title: "2/8 落块放置（Place 标准 + 大块）",
      subtitle: "[A] 原版实录 C#5+B4 vs [B] R7 净室花梨木 vs [C] Direct-Slice 原声实切",
      origBuf: concatChainStereo([sliceOrigStereo(wav, 22.17, 0.22), sliceOrigStereo(wav, 17.28, 0.22)], 0.36),
    },
    {
      id: "03_clear1",
      kind: "clear1",
      title: "3/8 单行消除（1-Line Clear C1 纯器乐）",
      subtitle: "[A] 原版纯器乐 90.05s vs [B] R7 净室马林巴 vs [C] Direct-Slice 242.04s（0 英文）",
      origBuf: sliceOrigStereo(wav, 90.04, 0.66),
    },
    {
      id: "04_clear_multi",
      kind: "clear_multi",
      title: "4/8 多行/十字同消（Multi / Cross Clear）",
      subtitle: "[A] 原版纯多消 310.48s vs [B] R7 净室叠层 vs [C] Direct-Slice C2+星光叠层（0 英文）",
      origBuf: sliceOrigStereo(wav, 310.48, 0.72),
    },
    {
      id: "05_combo8",
      kind: "combo8",
      title: "5/8 连击阶梯（Combo Staircase 1→8）",
      subtitle: "[A] 原版 C1→C6 实录 vs [B] R7 C5→C6 大调 vs [C] Direct-Slice C1→C6实切+C7/C8移调",
      origBuf: concatChainStereo(
        [
          sliceOrigStereo(wav, 29.39, 0.62),
          sliceOrigStereo(wav, 31.24, 0.62),
          sliceOrigStereo(wav, 33.54, 0.62),
          sliceOrigStereo(wav, 36.64, 0.62),
          sliceOrigStereo(wav, 63.95, 0.62),
          sliceOrigStereo(wav, 124.98, 0.72),
        ],
        0.42
      ),
    },
    {
      id: "06_gem",
      kind: "gem",
      title: "6/8 宝石破箱与飞入顶栏（Gem Cascade）",
      subtitle: "[A] 原版实录 295.84s+333.42s vs [B] R7 水滴竖琴 vs [C] Direct-Slice 实切+阶梯移调",
      origBuf: concatChainStereo([sliceOrigStereo(wav, 295.84, 0.42), sliceOrigStereo(wav, 333.42, 0.48)], 0.28),
    },
    {
      id: "07_all_clear",
      kind: "all_clear",
      title: "7/8 全清棋盘（All-Clear Fanfare · 剔除英文串音对比）",
      subtitle: "[A] 原版 156.25s（含英文Unbelievable）vs [B] R7 净室竖琴 vs [C] Direct-Slice 纯器乐8.97s+167.89s",
      origBuf: sliceOrigStereo(wav, 156.25, 1.15),
    },
    {
      id: "08_win",
      kind: "win",
      title: "8/8 过关庆祝（Level Win Celebration）",
      subtitle: "[A] 原版 339.42s 瀑布 vs [B] R7 净室 Cmaj9 瀑布 vs [C] Direct-Slice 339.44s 纯净实切",
      origBuf: sliceOrigStereo(wav, 339.42, 1.56),
    },
  ];

  const segList = [];
  const pauseBuf = { left: new Float32Array(Math.floor(0.26 * SR)), right: new Float32Array(Math.floor(0.26 * SR)) };
  const leadS = Math.floor(0.08 * SR);
  const padStereo = (st, tailSec) => {
    const len = leadS + st.left.length + Math.floor(tailSec * SR);
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    left.set(st.left, leadS);
    right.set(st.right, leadS);
    return { left, right };
  };

  for (const item of ITEMS) {
    const r7Buf = buildVersionTrack(R7_SFX_DIR, item.kind);
    const sliceBuf = buildVersionTrack(SLICE_SFX_DIR, item.kind);
    console.log(
      `[COMPARE-51] ${item.id}: orig=${(item.origBuf.left.length / SR).toFixed(2)}s ` +
        `r7=${(r7Buf.left.length / SR).toFixed(2)}s slice=${(sliceBuf.left.length / SR).toFixed(2)}s`
    );

    const pOrig = path.join(TMP_DIR, `${item.id}_orig.png`);
    const pR7 = path.join(TMP_DIR, `${item.id}_r7.png`);
    const pSlice = path.join(TMP_DIR, `${item.id}_slice.png`);
    const pPause = path.join(TMP_DIR, `${item.id}_pause.png`);

    await renderTripleCard({ ...item, r7Buf, sliceBuf, activeSide: "orig", outPngPath: pOrig });
    await renderTripleCard({ ...item, r7Buf, sliceBuf, activeSide: "r7", outPngPath: pR7 });
    await renderTripleCard({ ...item, r7Buf, sliceBuf, activeSide: "slice", outPngPath: pSlice });
    await renderTripleCard({ ...item, r7Buf, sliceBuf, activeSide: "pause", outPngPath: pPause });

    const wOrig = path.join(TMP_DIR, `${item.id}_orig.wav`);
    const wR7 = path.join(TMP_DIR, `${item.id}_r7.wav`);
    const wSlice = path.join(TMP_DIR, `${item.id}_slice.wav`);
    const wPause = path.join(TMP_DIR, `${item.id}_pause.wav`);
    writeStereoWav(padStereo(item.origBuf, 0.14), wOrig);
    writeStereoWav(padStereo(r7Buf, 0.14), wR7);
    writeStereoWav(padStereo(sliceBuf, 0.22), wSlice);
    writeStereoWav(pauseBuf, wPause);

    const mOrig = path.join(TMP_DIR, `${item.id}_orig.mp4`);
    const mR7 = path.join(TMP_DIR, `${item.id}_r7.mp4`);
    const mSlice = path.join(TMP_DIR, `${item.id}_slice.mp4`);
    const mPause = path.join(TMP_DIR, `${item.id}_pause.mp4`);
    encodeStillSegment(pOrig, wOrig, mOrig);
    encodeStillSegment(pR7, wR7, mR7);
    encodeStillSegment(pSlice, wSlice, mSlice);
    encodeStillSegment(pPause, wPause, mPause);

    segList.push(mOrig, mPause, mR7, mPause, mSlice, mPause);
  }

  const concatTxt = path.join(TMP_DIR, "concat.txt");
  fs.writeFileSync(concatTxt, segList.map((f) => `file '${f}'`).join("\n") + "\n");
  execFileSync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", concatTxt, "-c", "copy", "-movflags", "+faststart", REPO_MP4],
    { stdio: "ignore" }
  );
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

  execFileSync(
    "ffmpeg",
    ["-y", "-i", REPO_MP4, "-vn", "-c:a", "libmp3lame", "-b:a", "160k", "-ar", "44100", AUDIT_FULLBAND_MP3],
    { stdio: "ignore" }
  );
  execFileSync(
    "ffmpeg",
    [
      "-y", "-i", REPO_MP4, "-vn",
      "-af", "highpass=f=320,equalizer=f=2900:width_type=q:width=1.4:g=4.5,lowpass=f=6500",
      "-c:a", "libmp3lame", "-b:a", "160k", "-ar", "44100", AUDIT_PHONE_MP3,
    ],
    { stdio: "ignore" }
  );

  const probe = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", REPO_MP4], { encoding: "utf8" })
  );
  const volOut = execFileSync(
    "sh",
    ["-c", `ffmpeg -i "${REPO_MP4}" -af volumedetect -f null /dev/null 2>&1 || true`],
    { encoding: "utf8" }
  );
  const meanDb = volOut.match(/mean_volume:\s*([-\d.]+)\s*dB/)?.[1];
  const maxDb = volOut.match(/max_volume:\s*([-\d.]+)\s*dB/)?.[1];
  const sha = crypto.createHash("sha256").update(fs.readFileSync(REPO_MP4)).digest("hex");

  console.log(
    JSON.stringify(
      {
        repoMp4: REPO_MP4,
        downloadsMp4: DOWNLOADS_MP4,
        auditFullbandMp3: AUDIT_FULLBAND_MP3,
        auditPhoneMp3: AUDIT_PHONE_MP3,
        durationSec: Number(Number(probe.format.duration).toFixed(2)),
        bytes: fs.statSync(REPO_MP4).size,
        mb: Number((fs.statSync(REPO_MP4).size / (1024 * 1024)).toFixed(2)),
        sha256: sha,
        meanVolumeDb: Number(meanDb),
        maxVolumeDb: Number(maxDb),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
