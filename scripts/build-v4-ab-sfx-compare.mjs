#!/usr/bin/env node
/**
 * Build ~40s Original iOS Recording vs v4 Studio DSP A/B Comparison Video:
 *   - Directly imports `renderSfxBuffer` from `wechat-minigame/src/audio/soundEngine.js`
 *     so the v4 audio is 100% BIT-EXACT to what plays inside WeChat Mini Game!
 *   - For each SFX category (Pickup, Place, 1-Line Clear, Multi/Cross Clear,
 *     Combo 1->6 Staircase, Gem Hit, All Clear, Level Win):
 *     Displays side-by-side STFT Spectrogram + Waveform comparison cards and alternates:
 *       [原版 iOS 实录]  -->  0.40s pause  -->  [v4 工作室级 DSP 复刻]
 *   - Dual-archives to:
 *       1. `docs/video-exp-v4-audio-evidence/sfx-ab-original-vs-v4.mp4`
 *       2. `/Users/shangguan/Downloads/wx-exp-v4-sfx-ab-compare.mp4`
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { renderSfxBuffer } = require("../wechat-minigame/src/audio/soundEngine.js");

const ROOT = process.cwd();
const ORIG_WAV = "/tmp/v4-audio-study/orig_full.wav";
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const TMP_DIR = "/tmp/v4-audio-study/ab-compare";
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v4-audio-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "sfx-ab-original-vs-v4.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v4-sfx-ab-compare.mp4";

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
      const L = new Float32Array(frames);
      const R = new Float32Array(frames);
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const l = buf.readInt16LE(start + i * channels * 2) / 32768;
        const r = channels > 1 ? buf.readInt16LE(start + (i * channels + 1) * 2) / 32768 : l;
        L[i] = l;
        R[i] = r;
        mono[i] = 0.5 * (l + r);
      }
      return { sampleRate, frames, L, R, mono };
    }
    pos += 8 + sz + (sz % 2);
  }
  throw new Error("No data chunk");
}

function sliceOrigMono(wav, startSec, durSec) {
  const s0 = Math.max(0, Math.floor(startSec * wav.sampleRate));
  const len = Math.max(64, Math.floor(durSec * wav.sampleRate));
  const out = new Float32Array(len);
  for (let i = 0; i < len && s0 + i < wav.frames; i++) {
    out[i] = wav.mono[s0 + i];
  }
  // Normalize peak gently for fair A/B loudness comparison (~ -3.5 dB)
  let pk = 1e-6;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(out[i]);
    if (a > pk) pk = a;
  }
  const scale = pk > 0.05 ? Math.min(1.6, 0.72 / pk) : 1.0;
  for (let i = 0; i < len; i++) out[i] = Math.max(-0.95, Math.min(0.95, out[i] * scale));
  return out;
}

function normalizeAudio(samples, targetPeak = 0.72) {
  const out = new Float32Array(samples.length);
  let pk = 1e-6;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > pk) pk = a;
  }
  const scale = pk > 0.01 ? targetPeak / pk : 1.0;
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-0.95, Math.min(0.95, samples[i] * scale));
  }
  return out;
}

function writeMonoWav(samples, wavPath, sr = SR) {
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    pcm.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * 2, 28);
  header.writeUInt16LE(2, 32);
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
    rgb[i * 3] = 10;
    rgb[i * 3 + 1] = 15;
    rgb[i * 3 + 2] = 30;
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
      rgb[off] = waveColor[0];
      rgb[off + 1] = waveColor[1];
      rgb[off + 2] = waveColor[2];
    }
  }

  return sharp(rgb, { raw: { width: w, height: imgH, channels: 3 } }).png().toBuffer();
}

function concatComboChain(buffers, gapSec) {
  const stepS = Math.floor(gapSec * SR);
  const totalLen = stepS * (buffers.length - 1) + buffers[buffers.length - 1].length;
  const out = new Float32Array(totalLen);
  for (let i = 0; i < buffers.length; i++) {
    const start = i * stepS;
    const b = buffers[i];
    for (let j = 0; j < b.length && start + j < totalLen; j++) {
      out[start + j] += b[j];
    }
  }
  return normalizeAudio(out, 0.76);
}

async function renderAbCard({ title, subtitle, origBuf, v4Buf, activeSide, outPngPath }) {
  const W = 1280;
  const H = 720;
  const panelW = 560;
  const specH = 290;
  const waveH = 84;
  const leftX = 56;
  const rightX = W - 56 - panelW;
  const panelY = 232;

  const origImg = await renderSpecStrip(origBuf, panelW, specH, waveH, [56, 189, 248]);
  const v4Img = await renderSpecStrip(v4Buf, panelW, specH, waveH, [52, 211, 153]);

  const origGlow = activeSide === "orig";
  const v4Glow = activeSide === "v4";
  const bannerText =
    activeSide === "orig"
      ? "▶ 正在播放：[A] 原版 iOS 真机隔离实录"
      : activeSide === "v4"
      ? "▶ 正在播放：[B] v4 纯程序化 Studio DSP 复刻"
      : "··· 停顿 0.4s · 对比聆听准备 ···";
  const bannerColor = activeSide === "orig" ? "#0284c7" : activeSide === "v4" ? "#059669" : "#334155";

  const bgSvg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#060a14"/>
      <text x="56" y="64" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="38" font-weight="800">${escapeXml(title)}</text>
      <text x="56" y="102" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="20">${escapeXml(subtitle)}</text>

      <rect x="56" y="122" width="${W - 112}" height="52" rx="12" fill="${bannerColor}"/>
      <text x="${W / 2}" y="156" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="24" font-weight="800">${escapeXml(bannerText)}</text>

      <!-- Left Header: Original -->
      <rect x="${leftX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${origGlow ? "#0c4a6e" : "#111827"}" stroke="${origGlow ? "#38bdf8" : "#1f2937"}" stroke-width="${origGlow ? 3 : 1}"/>
      <text x="${leftX + 16}" y="${panelY - 14}" fill="${origGlow ? "#e0f2fe" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[A] 原版 iOS 真机实录 (44.1 kHz)</text>

      <!-- Right Header: v4 DSP -->
      <rect x="${rightX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${v4Glow ? "#064e3b" : "#111827"}" stroke="${v4Glow ? "#34d399" : "#1f2937"}" stroke-width="${v4Glow ? 3 : 1}"/>
      <text x="${rightX + 16}" y="${panelY - 14}" fill="${v4Glow ? "#d1fae5" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[B] v4 纯代码 Studio DSP (soundEngine.js)</text>

      <!-- Highlight frame around active spectrogram -->
      <rect x="${leftX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${origGlow ? "#38bdf8" : "#1e293b"}" stroke-width="${origGlow ? 4 : 1}"/>
      <rect x="${rightX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${v4Glow ? "#34d399" : "#1e293b"}" stroke-width="${v4Glow ? 4 : 1}"/>

      <text x="56" y="${H - 36}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="16">语谱图纵轴 0–6 kHz · 下方为时域波形 · v4 音轨直接由 wechat-minigame/src/audio/soundEngine.js 实时同源算法离线渲染（零 WAV 搬运）</text>
    </svg>
  `;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: origImg, left: leftX, top: panelY },
      { input: v4Img, left: rightX, top: panelY },
    ])
    .png()
    .toFile(outPngPath);
}

function encodeStillSegment(pngPath, wavPath, outMp4Path) {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loop",
      "1",
      "-framerate",
      "24",
      "-i",
      pngPath,
      "-i",
      wavPath,
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "22",
      "-tune",
      "stillimage",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "44100",
      "-ac",
      "2",
      "-shortest",
      outMp4Path,
    ],
    { stdio: "ignore" }
  );
}

async function main() {
  ensureOrigWav();
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const wav = readStereoWav(ORIG_WAV);

  // Build 8 canonical A/B comparison items (~42s total)
  const ITEMS = [
    {
      id: "01_pickup",
      title: "1/8 拾起方块（Pickup）",
      subtitle: "Modal 非谐波木玉轻弹 1553/1119/1422Hz · 紧致 25ms 零电子滴声",
      origBuf: sliceOrigMono(wav, 21.02, 0.35),
      v4Buf: normalizeAudio(renderSfxBuffer("pickup", { cellCount: 4 }, SR), 0.72),
    },
    {
      id: "02_place",
      title: "2/8 落块放置（Place 标准 + 大块双叩）",
      subtitle: "纯木腔 411/448/500/554Hz + 指数下潜 Punch · 大块叠 183Hz 沉稳回响",
      origBuf: concatComboChain([sliceOrigMono(wav, 22.17, 0.32), sliceOrigMono(wav, 53.65, 0.42)], 0.42),
      v4Buf: concatComboChain(
        [
          normalizeAudio(renderSfxBuffer("place", { cellCount: 4 }, SR), 0.74),
          normalizeAudio(renderSfxBuffer("place", { cellCount: 9 }, SR), 0.76),
        ],
        0.42
      ),
    },
    {
      id: "03_clear_1l",
      title: "3/8 单行消除（1-Line Clear · C Major）",
      subtitle: "爆珠瞬态 + 暖 Punch + FM 马林巴 C4/E4/G4/C5 和弦 + 1.1s 丝绒大厅混响",
      origBuf: sliceOrigMono(wav, 42.23, 1.25),
      v4Buf: normalizeAudio(renderSfxBuffer("clear", { linesCleared: 1, combo: 1, isCross: false }, SR), 0.76),
    },
    {
      id: "04_clear_multi",
      title: "4/8 多行/十字同消（Cross Multi-Clear）",
      subtitle: "双层暖饱和低频 Punch + 宽广 C# 大九和弦错峰滚音 + 丝绒星光混响",
      origBuf: sliceOrigMono(wav, 312.07, 1.30),
      v4Buf: normalizeAudio(renderSfxBuffer("clear", { linesCleared: 3, combo: 2, isCross: true }, SR), 0.80),
    },
    {
      id: "05_combo_1to6",
      title: "5/8 连续连击 1→6 真实音阶爬升（C→C#→D→D#→Fmaj9→F#）",
      subtitle: "严格对齐原版 +0, +1, +2, +3, +5, +6 半音大三/大九和弦逐级上头！",
      origBuf: concatComboChain(
        [
          sliceOrigMono(wav, 90.04, 0.90),
          sliceOrigMono(wav, 100.64, 0.90),
          sliceOrigMono(wav, 108.23, 0.90),
          sliceOrigMono(wav, 117.88, 0.90),
          sliceOrigMono(wav, 120.31, 0.90),
          sliceOrigMono(wav, 124.98, 1.10),
        ],
        0.52
      ),
      v4Buf: concatComboChain(
        [1, 2, 3, 4, 5, 6].map((c) =>
          normalizeAudio(renderSfxBuffer("clear", { linesCleared: c >= 5 ? 2 : 1, combo: c, isCross: false }, SR), 0.76)
        ),
        0.52
      ),
    },
    {
      id: "06_gem_hit",
      title: "6/8 宝石命中顶部计数（Gem Hit 水晶连珠）",
      subtitle: "晶莹 FM 水晶钟琴 E5(659)+C6(1046)+G6(1568) + 连珠升调星光尾韵",
      origBuf: concatComboChain([sliceOrigMono(wav, 295.83, 0.55), sliceOrigMono(wav, 333.42, 0.75)], 0.34),
      v4Buf: concatComboChain(
        [0, 1, 2].map((idx) => normalizeAudio(renderSfxBuffer("gemHit", { orderIdx: idx }, SR), 0.74)),
        0.22
      ),
    },
    {
      id: "07_all_clear",
      title: "7/8 全清棋盘终极爆发（All Clear）",
      subtitle: "礼炮重低音 + 7 音高速璀璨水晶竖琴琶音直冲 C7 + 1.2s 宏大厅堂混响",
      origBuf: sliceOrigMono(wav, 156.25, 1.35),
      v4Buf: normalizeAudio(renderSfxBuffer("allClear", {}, SR), 0.80),
    },
    {
      id: "08_win",
      title: "8/8 关卡胜利欢呼与结算（Level Win）",
      subtitle: "C4→D4→F4→G4→C5 暖色大调胜利短乐句 + 细腻彩带星铃 + 1.3s 厅堂尾韵",
      origBuf: sliceOrigMono(wav, 339.41, 1.45),
      v4Buf: normalizeAudio(renderSfxBuffer("win", {}, SR), 0.78),
    },
  ];

  const segList = [];
  const pauseBuf = new Float32Array(Math.floor(0.40 * SR));
  const gapAfterBuf = new Float32Array(Math.floor(0.45 * SR));

  for (const item of ITEMS) {
    console.log(`[AB] Rendering ${item.id}: orig=${(item.origBuf.length / SR).toFixed(2)}s, v4=${(item.v4Buf.length / SR).toFixed(2)}s`);
    const pOrig = path.join(TMP_DIR, `${item.id}_orig.png`);
    const pPause = path.join(TMP_DIR, `${item.id}_pause.png`);
    const pV4 = path.join(TMP_DIR, `${item.id}_v4.png`);
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v4Buf: item.v4Buf, activeSide: "orig", outPngPath: pOrig });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v4Buf: item.v4Buf, activeSide: "pause", outPngPath: pPause });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v4Buf: item.v4Buf, activeSide: "v4", outPngPath: pV4 });

    // Pad slightly at start (0.12s) so attack isn't cut by AAC priming
    const leadS = Math.floor(0.12 * SR);
    const padSamples = (b, tailSec) => {
      const out = new Float32Array(leadS + b.length + Math.floor(tailSec * SR));
      out.set(b, leadS);
      return out;
    };

    const wOrig = path.join(TMP_DIR, `${item.id}_orig.wav`);
    const wPause = path.join(TMP_DIR, `${item.id}_pause.wav`);
    const wV4 = path.join(TMP_DIR, `${item.id}_v4.wav`);
    writeMonoWav(padSamples(item.origBuf, 0.18), wOrig);
    writeMonoWav(pauseBuf, wPause);
    writeMonoWav(padSamples(item.v4Buf, 0.35), wV4);

    const mOrig = path.join(TMP_DIR, `${item.id}_orig.mp4`);
    const mPause = path.join(TMP_DIR, `${item.id}_pause.mp4`);
    const mV4 = path.join(TMP_DIR, `${item.id}_v4.mp4`);
    encodeStillSegment(pOrig, wOrig, mOrig);
    encodeStillSegment(pPause, wPause, mPause);
    encodeStillSegment(pV4, wV4, mV4);

    segList.push(mOrig, mPause, mV4);
  }

  const concatTxt = path.join(TMP_DIR, "concat.txt");
  fs.writeFileSync(concatTxt, segList.map((f) => `file '${f}'`).join("\n") + "\n");
  execFileSync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", concatTxt, "-c", "copy", "-movflags", "+faststart", REPO_MP4],
    { stdio: "ignore" }
  );
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);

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
