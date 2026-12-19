#!/usr/bin/env node
/**
 * Build ~28s Original iOS Stereo vs v6 Audio Fidelity (Velvet Crystal Marimba + Stereo Plate Air Sheen + Cinema Chinese Voiceover) A/B Comparison Video:
 *   - Decodes the EXACT `wechat-minigame/assets/sfx/*.mp3` assets in TRUE STEREO (preserving L/R plate sheen!)
 *   - Compares 8 canonical groups side-by-side (STFT Spectrogram + Waveform):
 *       1. Pickup (柔润空心木泡轻弹)
 *       2. Place Standard + Big (软木槌实木落槽轻叩)
 *       3. 1-Line Clear + 影院融合中文「漂亮！」(+42ms 黄金卡点)
 *       4. Multi/Cross Clear + 影院融合中文「太棒啦！」
 *       5. Combo 1->6 Staircase (C->C#->D->D#->F->F#) +「完美！」
 *       6. Gem Collect & Fairy-Dust Crystal Sprinkle (丝滑精灵尘水晶铃，0 电子嘀嘀感)
 *       7. All Clear + 影院融合「全清啦！/不可思议！」
 *       8. Level Win Waterfall + 饱满大九和弦绽放 +「过关啦！」
 *   - Dual-archives to:
 *       1. `docs/video-exp-v7-voice-evidence/sfx-ab-original-vs-v7.mp4`
 *       2. `/Users/shangguan/Downloads/wx-exp-v7-sfx-ab-compare.mp4`
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const SFX_DIR = path.join(ROOT, "wechat-minigame/assets/sfx");
const ORIG_WAV = "/tmp/v4-audio-study/orig_full.wav";
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const TMP_DIR = "/tmp/v7-voice-study/ab-compare";
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v7-voice-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "sfx-ab-original-vs-v7.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v7-sfx-ab-compare.mp4";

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

function decodeMp3Stereo(fileName) {
  const mp3Path = path.join(SFX_DIR, fileName);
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
  let pk = 1e-6;
  for (let i = 0; i < len; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > pk) pk = a;
  }
  const scale = pk > 0.05 ? Math.min(1.6, 0.76 / pk) : 1.0;
  for (let i = 0; i < len; i++) {
    left[i] = Math.max(-0.95, Math.min(0.95, left[i] * scale));
    right[i] = Math.max(-0.95, Math.min(0.95, right[i] * scale));
  }
  return { left, right };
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

async function renderAbCard({ title, subtitle, origBuf, v6Buf, activeSide, outPngPath }) {
  const W = 1280;
  const H = 720;
  const panelW = 560;
  const specH = 290;
  const waveH = 84;
  const leftX = 56;
  const rightX = W - 56 - panelW;
  const panelY = 232;

  const origImg = await renderSpecStrip(toMono(origBuf), panelW, specH, waveH, [56, 189, 248]);
  const v6Img = await renderSpecStrip(toMono(v6Buf), panelW, specH, waveH, [52, 211, 153]);

  const origGlow = activeSide === "orig";
  const v6Glow = activeSide === "v6";
  const bannerText =
    activeSide === "orig"
      ? "▶ 正在播放：[A] 原版 iOS 真机立体声隔离实录"
      : activeSide === "v6"
      ? "▶ 正在播放：[B] v7 锁定 v6 柔润水晶器乐 + 全新磁性笑意中文游戏播音员"
      : "··· 停顿 0.35s · A/B 立体声对比聆听准备 ···";
  const bannerColor = activeSide === "orig" ? "#0284c7" : activeSide === "v6" ? "#059669" : "#334155";

  const bgSvg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#060a14"/>
      <text x="56" y="64" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="36" font-weight="800">${escapeXml(title)}</text>
      <text x="56" y="102" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="19">${escapeXml(subtitle)}</text>

      <rect x="56" y="122" width="${W - 112}" height="52" rx="12" fill="${bannerColor}"/>
      <text x="${W / 2}" y="156" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="24" font-weight="800">${escapeXml(bannerText)}</text>

      <rect x="${leftX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${origGlow ? "#0c4a6e" : "#111827"}" stroke="${origGlow ? "#38bdf8" : "#1f2937"}" stroke-width="${origGlow ? 3 : 1}"/>
      <text x="${leftX + 16}" y="${panelY - 14}" fill="${origGlow ? "#e0f2fe" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[A] 原版 iOS 真机立体声实录 (44.1 kHz)</text>

      <rect x="${rightX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${v6Glow ? "#064e3b" : "#111827"}" stroke="${v6Glow ? "#34d399" : "#1f2937"}" stroke-width="${v6Glow ? 3 : 1}"/>
      <text x="${rightX + 16}" y="${panelY - 14}" fill="${v6Glow ? "#d1fae5" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[B] v7 锁定器乐 MP3 + 全新磁性游戏播音员</text>

      <rect x="${leftX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${origGlow ? "#38bdf8" : "#1e293b"}" stroke-width="${origGlow ? 4 : 1}"/>
      <rect x="${rightX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${v6Glow ? "#34d399" : "#1e293b"}" stroke-width="${v6Glow ? 4 : 1}"/>

      <text x="56" y="${H - 36}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="16">语谱图纵轴 0–6.5 kHz · 下方为时域波形 · v7 真立体声直解 wechat-minigame/assets/sfx/*.mp3（100% 净室原创，零原音采样）</text>
    </svg>
  `;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: origImg, left: leftX, top: panelY },
      { input: v6Img, left: rightX, top: panelY },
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

async function main() {
  ensureOrigWav();
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const wav = readStereoWav(ORIG_WAV);

  const ITEMS = [
    {
      id: "01_pickup",
      title: "1/8 拾起方块（Pickup）",
      subtitle: "柔润圆滑空心木泡轻弹 (blup/tok) + 自然竹木轻触空气感，0 尖利点击",
      origBuf: sliceOrigStereo(wav, 21.02, 0.35),
      v6Buf: normalizeStereo(decodeMp3Stereo("pickup.mp3"), 0.76),
    },
    {
      id: "02_place",
      title: "2/8 落块放置（Place 标准 + 大块）",
      subtitle: "软木槌实木落槽轻叩，丰满空心木腔共振，极其温润解压",
      origBuf: concatChainStereo([sliceOrigStereo(wav, 22.17, 0.32), sliceOrigStereo(wav, 53.65, 0.42)], 0.42),
      v6Buf: concatChainStereo([decodeMp3Stereo("place.mp3"), decodeMp3Stereo("place_big.mp3")], 0.42),
    },
    {
      id: "03_clear_1l",
      title: "3/8 单行消除（1-Line Clear）+ 影院融合「漂亮！」",
      subtitle: "柔润毡槌水晶木琴 + 丝滑立体声板式光泽 (0.48s) + +42ms 黄金卡点融合播报",
      origBuf: sliceOrigStereo(wav, 42.23, 1.05),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("clear_c1.mp3"), delaySec: 0, gain: 0.94 },
        { samples: decodeMp3Stereo("voice_good.mp3"), delaySec: 0.040, gain: 0.94 },
      ]),
    },
    {
      id: "04_clear_multi",
      title: "4/8 多行/十字同消 + 影院融合「太棒啦！」",
      subtitle: "温润和弦绽放 + 丝滑水润光晕叠加 + 饱满胸腔同空间立体声播报",
      origBuf: sliceOrigStereo(wav, 312.07, 1.15),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("clear_c2.mp3"), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Stereo("clear_multi_layer.mp3"), delaySec: 0.014, gain: 0.76 },
        { samples: decodeMp3Stereo("voice_great.mp3"), delaySec: 0.042, gain: 0.94 },
      ]),
    },
    {
      id: "05_combo_1to6",
      title: "5/8 连击 1→6 半音阶爬升（C→C#→D→D#→F→F#）+「完美！」",
      subtitle: "抛光玻璃珠落入丝绒水波，温润逐级提亮 + 紧致立体声板式光泽，告别金属硬敲",
      origBuf: concatChainStereo(
        [
          sliceOrigStereo(wav, 90.04, 0.72),
          sliceOrigStereo(wav, 100.64, 0.72),
          sliceOrigStereo(wav, 108.23, 0.72),
          sliceOrigStereo(wav, 117.88, 0.72),
          sliceOrigStereo(wav, 120.31, 0.72),
          sliceOrigStereo(wav, 124.98, 0.95),
        ],
        0.48
      ),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("clear_c1.mp3"), delaySec: 0.00, gain: 0.88 },
        { samples: decodeMp3Stereo("clear_c2.mp3"), delaySec: 0.48, gain: 0.88 },
        { samples: decodeMp3Stereo("clear_c3.mp3"), delaySec: 0.96, gain: 0.90 },
        { samples: decodeMp3Stereo("clear_c4.mp3"), delaySec: 1.44, gain: 0.90 },
        { samples: decodeMp3Stereo("clear_c5.mp3"), delaySec: 1.92, gain: 0.92 },
        { samples: decodeMp3Stereo("clear_c6.mp3"), delaySec: 2.40, gain: 0.94 },
        { samples: decodeMp3Stereo("clear_multi_layer.mp3"), delaySec: 2.42, gain: 0.70 },
        { samples: decodeMp3Stereo("voice_perfect.mp3"), delaySec: 2.45, gain: 0.90 },
      ]),
    },
    {
      id: "06_gem_hit",
      title: "6/8 宝石破箱与精灵尘水晶铃轻洒（Gem Sprinkle）",
      subtitle: "纯净正弦 + 微失谐立体声水晶合唱 + 柔和空气光泽，彻底告别 8-bit 电子嘀嘀感",
      origBuf: concatChainStereo([sliceOrigStereo(wav, 295.83, 0.55), sliceOrigStereo(wav, 333.42, 0.75)], 0.34),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("gem_break.mp3"), delaySec: 0.00, gain: 0.80 },
        { samples: decodeMp3Stereo("gem_hit_0.mp3"), delaySec: 0.12, gain: 0.86 },
        { samples: decodeMp3Stereo("gem_hit_1.mp3"), delaySec: 0.25, gain: 0.88 },
        { samples: decodeMp3Stereo("gem_hit_2.mp3"), delaySec: 0.38, gain: 0.90 },
        { samples: decodeMp3Stereo("gem_hit_3.mp3"), delaySec: 0.51, gain: 0.92 },
      ]),
    },
    {
      id: "07_all_clear",
      title: "7/8 全清棋盘华丽绽放 + 影院融合「全清啦！/不可思议！」",
      subtitle: "温暖丝绒大调和弦托底 + 晶莹竖琴上行 + 柔和去齿音影院播报",
      origBuf: sliceOrigStereo(wav, 156.25, 1.35),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("all_clear.mp3"), delaySec: 0.00, gain: 0.92 },
        { samples: decodeMp3Stereo("voice_allclear.mp3"), delaySec: 0.065, gain: 0.96 },
        { samples: decodeMp3Stereo("voice_unbelievable.mp3"), delaySec: 1.05, gain: 0.92 },
      ]),
    },
    {
      id: "08_win",
      title: "8/8 关卡胜利瀑布 + 大九和弦丝绒星光收尾 +「过关啦！」",
      subtitle: "俏皮气泡卡林巴瀑布 + AAA 级饱满大九和弦立体声绽放 + 热情空间播报",
      origBuf: sliceOrigStereo(wav, 339.41, 1.45),
      v6Buf: mixEventsStereo([
        { samples: decodeMp3Stereo("win.mp3"), delaySec: 0.00, gain: 0.92 },
        { samples: decodeMp3Stereo("voice_win.mp3"), delaySec: 0.24, gain: 0.96 },
      ]),
    },
  ];

  const segList = [];
  const pauseBuf = { left: new Float32Array(Math.floor(0.35 * SR)), right: new Float32Array(Math.floor(0.35 * SR)) };

  for (const item of ITEMS) {
    console.log(`[AB-v7] Rendering ${item.id}: orig=${(item.origBuf.left.length / SR).toFixed(2)}s, v6=${(item.v6Buf.left.length / SR).toFixed(2)}s`);
    const pOrig = path.join(TMP_DIR, `${item.id}_orig.png`);
    const pPause = path.join(TMP_DIR, `${item.id}_pause.png`);
    const pV6 = path.join(TMP_DIR, `${item.id}_v6.png`);
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v6Buf: item.v6Buf, activeSide: "orig", outPngPath: pOrig });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v6Buf: item.v6Buf, activeSide: "pause", outPngPath: pPause });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v6Buf: item.v6Buf, activeSide: "v6", outPngPath: pV6 });

    const leadS = Math.floor(0.10 * SR);
    const padStereo = (st, tailSec) => {
      const len = leadS + st.left.length + Math.floor(tailSec * SR);
      const left = new Float32Array(len);
      const right = new Float32Array(len);
      left.set(st.left, leadS);
      right.set(st.right, leadS);
      return { left, right };
    };

    const wOrig = path.join(TMP_DIR, `${item.id}_orig.wav`);
    const wPause = path.join(TMP_DIR, `${item.id}_pause.wav`);
    const wV6 = path.join(TMP_DIR, `${item.id}_v6.wav`);
    writeStereoWav(padStereo(item.origBuf, 0.16), wOrig);
    writeStereoWav(pauseBuf, wPause);
    writeStereoWav(padStereo(item.v6Buf, 0.30), wV6);

    const mOrig = path.join(TMP_DIR, `${item.id}_orig.mp4`);
    const mPause = path.join(TMP_DIR, `${item.id}_pause.mp4`);
    const mV6 = path.join(TMP_DIR, `${item.id}_v6.mp4`);
    encodeStillSegment(pOrig, wOrig, mOrig);
    encodeStillSegment(pPause, wPause, mPause);
    encodeStillSegment(pV6, wV6, mV6);

    segList.push(mOrig, mPause, mV6);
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
