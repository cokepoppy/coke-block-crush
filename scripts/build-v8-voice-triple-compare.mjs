#!/usr/bin/env node
/**
 * Build ~26s 《原版 iOS vs v7 旧人声 vs v8 激昂人声》专项人声三联对比短片：
 *   - 逐条播放 [原版英文原声] -> [v7 稳重旧版] -> [v8 激昂激情新版]（共 6 组完整覆盖全部 6 条中文播报）
 *   - 三列实时 STFT 语谱图 + 时域波形 + 高亮播放横幅
 *   - 双份归档：
 *       1. docs/video-exp-v8-voice-evidence/voice-triple-compare-orig-v7-v8.mp4
 *       2. /Users/shangguan/Downloads/wx-exp-v8-voice-triple-compare.mp4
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
const V7_BK_DIR = "/tmp/v8-voice-study/v7_voices_backup";
const ORIG_WAV = "/tmp/v4-audio-study/orig_full.wav";
const TMP_DIR = "/tmp/v8-voice-study/triple-compare";
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v8-voice-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "voice-triple-compare-orig-v7-v8.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v8-voice-triple-compare.mp4";
const SR = 44100;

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

function decodeMp3Stereo(fullPath) {
  if (!fs.existsSync(fullPath)) throw new Error(`Missing MP3: ${fullPath}`);
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", fullPath, "-f", "f32le", "-ac", "2", "-ar", String(SR), "pipe:1"],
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

function normalizeStereo(st, targetPeak = 0.80) {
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
  return normalizeStereo({ left, right }, 0.80);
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

async function renderSpecStrip(mono, width, specH, waveH, waveColor) {
  const totalH = specH + waveH;
  const rgba = Buffer.alloc(width * totalH * 4);
  for (let i = 0; i < width * totalH; i++) {
    rgba[i * 4] = 10; rgba[i * 4 + 1] = 15; rgba[i * 4 + 2] = 28; rgba[i * 4 + 3] = 255;
  }
  const fftN = 1024;
  const maxBin = Math.min(fftN / 2 - 1, Math.floor((6000 / SR) * fftN));
  const hann = new Float32Array(fftN);
  for (let i = 0; i < fftN; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftN - 1)));
  const re = new Float32Array(fftN);
  const im = new Float32Array(fftN);
  const cols = [];
  let maxDb = -120;
  for (let x = 0; x < width; x++) {
    const center = Math.floor((x / Math.max(1, width - 1)) * Math.max(0, mono.length - 1));
    re.fill(0); im.fill(0);
    const s0 = center - fftN / 2;
    for (let k = 0; k < fftN; k++) {
      const idx = s0 + k;
      re[k] = idx >= 0 && idx < mono.length ? mono[idx] * hann[k] : 0;
    }
    fftRadix2(re, im);
    const col = new Float32Array(specH);
    for (let y = 0; y < specH; y++) {
      const bin = Math.max(1, Math.min(maxBin, Math.round(((specH - 1 - y) / Math.max(1, specH - 1)) * maxBin)));
      const db = 10 * Math.log10(re[bin] * re[bin] + im[bin] * im[bin] + 1e-12);
      col[y] = db;
      if (db > maxDb) maxDb = db;
    }
    cols.push(col);
  }
  const floorDb = maxDb - 62;
  for (let x = 0; x < width; x++) {
    const col = cols[x];
    for (let y = 0; y < specH; y++) {
      const [r, g, b] = infernoRgb((col[y] - floorDb) / 62);
      const off = (y * width + x) * 4;
      rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = b; rgba[off + 3] = 255;
    }
  }
  const midY = specH + Math.floor(waveH / 2);
  for (let x = 0; x < width; x++) {
    const s0 = Math.floor((x / width) * mono.length);
    const s1 = Math.max(s0 + 1, Math.floor(((x + 1) / width) * mono.length));
    let mn = 0, mx = 0;
    for (let i = s0; i < s1 && i < mono.length; i++) {
      if (mono[i] < mn) mn = mono[i];
      if (mono[i] > mx) mx = mono[i];
    }
    const yTop = Math.max(specH, Math.min(totalH - 1, Math.round(midY - mx * (waveH * 0.44))));
    const yBot = Math.max(specH, Math.min(totalH - 1, Math.round(midY - mn * (waveH * 0.44))));
    for (let y = yTop; y <= yBot; y++) {
      const off = (y * width + x) * 4;
      rgba[off] = waveColor[0]; rgba[off + 1] = waveColor[1]; rgba[off + 2] = waveColor[2]; rgba[off + 3] = 255;
    }
  }
  return sharp(rgba, { raw: { width, height: totalH, channels: 4 } }).png().toBuffer();
}

function escapeXml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function renderTripleCard({ title, subtitle, labels, bufs, activeIdx, outPng }) {
  const W = 1280, H = 720;
  const panelW = 376, specH = 265, waveH = 115;
  const xs = [46, 452, 858];
  const panelY = 236;
  const colors = [[56, 189, 248], [251, 146, 60], [244, 63, 94]];
  const imgs = await Promise.all([
    renderSpecStrip(toMono(bufs[0]), panelW, specH, waveH, colors[0]),
    renderSpecStrip(toMono(bufs[1]), panelW, specH, waveH, colors[1]),
    renderSpecStrip(toMono(bufs[2]), panelW, specH, waveH, colors[2]),
  ]);

  const banners = [
    ["▶ 正在播放：[1] 原版 iOS 英文游戏播音标杆", "#0284c7"],
    ["▶ 正在播放：[2] v7 稳重旧版中文人声（-7~-8Hz 偏克制低沉）", "#c2410c"],
    ["▶ 正在播放：[3] v8 激昂热血播音员新版（+13~+17Hz 体育高潮爆发 ★升级★）", "#e11d48"],
  ];
  const [bTxt, bCol] = activeIdx >= 0 ? banners[activeIdx] : ["··· 停顿 0.24s · 三联对比聆听准备 ···", "#334155"];

  const colFill = ["#0c4a6e", "#7c2d12", "#881337"];
  const colStroke = ["#38bdf8", "#fb923c", "#fb7185"];
  const colText = ["#e0f2fe", "#ffedd5", "#ffe4e6"];

  const headers = [0, 1, 2].map((i) => {
    const on = activeIdx === i;
    return `
      <rect x="${xs[i]}" y="${panelY - 42}" width="${panelW}" height="38" rx="8" fill="${on ? colFill[i] : "#111827"}" stroke="${on ? colStroke[i] : "#1f2937"}" stroke-width="${on ? 3 : 1}"/>
      <text x="${xs[i] + 14}" y="${panelY - 16}" fill="${on ? colText[i] : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="18" font-weight="800">${escapeXml(labels[i])}</text>
      <rect x="${xs[i] - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${on ? colStroke[i] : "#1e293b"}" stroke-width="${on ? 4 : 1}"/>
    `;
  }).join("\n");

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="#060a14"/>
    <text x="46" y="60" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="34" font-weight="800">${escapeXml(title)}</text>
    <text x="46" y="98" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="18">${escapeXml(subtitle)}</text>
    <rect x="46" y="118" width="${W - 92}" height="50" rx="12" fill="${bCol}"/>
    <text x="${W / 2}" y="151" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="22" font-weight="800">${escapeXml(bTxt)}</text>
    ${headers}
    <text x="46" y="${H - 32}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="15">v8 激昂升级：仅精修 6 条中文播音人声（体育高潮语境激发 + 六级高亢梯度 + 爆发母带链），v3 11核心与 v6 27条器乐音效 0 字节改动</text>
  </svg>`;

  await sharp(Buffer.from(svg))
    .composite([
      { input: imgs[0], left: xs[0], top: panelY },
      { input: imgs[1], left: xs[1], top: panelY },
      { input: imgs[2], left: xs[2], top: panelY },
    ])
    .png()
    .toFile(outPng);
}

function encodeSeg(png, wav, mp4) {
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loop", "1", "-framerate", "24", "-i", png, "-i", wav,
      "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-tune", "stillimage", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2", "-shortest", mp4,
    ],
    { stdio: "ignore" }
  );
}

function padStereo(st, leadSec = 0.08, tailSec = 0.16) {
  const lead = Math.floor(leadSec * SR);
  const len = lead + st.left.length + Math.floor(tailSec * SR);
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  left.set(st.left, lead);
  right.set(st.right, lead);
  return { left, right };
}

async function main() {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const wav = readStereoWav(ORIG_WAV);

  const ITEMS = [
    {
      id: "01_good",
      title: "1/6 消除夸奖「漂亮！」三联对比（原版 Good! → v7 → v8 激昂）",
      subtitle: "体育绝杀连呼语境（+12% / +13Hz）+ 3.5kHz 咬字穿透，起音如电竞解说瞬间点爆爽感",
      labels: ["[1] 原版 Good! (42.2s)", "[2] v7 稳重「漂亮！」", "[3] v8 激昂「漂亮！」★"],
      orig: sliceOrigStereo(wav, 42.23, 0.95),
      v7: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c1.mp3")), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Stereo(path.join(V7_BK_DIR, "voice_good.mp3")), delaySec: 0.040, gain: 0.96 },
      ]),
      v8: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c1.mp3")), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "voice_good.mp3")), delaySec: 0.040, gain: 0.98 },
      ]),
    },
    {
      id: "02_great",
      title: "2/6 多行夸奖「太棒啦！」三联对比（原版 Great! → v7 → v8 激昂）",
      subtitle: "高能欢呼中段无降调切片（+11% / +15Hz），热情喷薄、嘴角上扬，完美穿透多行消除和弦",
      labels: ["[1] 原版 Great! (59.3s)", "[2] v7 稳重「太棒啦！」", "[3] v8 激昂「太棒啦！」★"],
      orig: sliceOrigStereo(wav, 59.32, 1.05),
      v7: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c2.mp3")), delaySec: 0, gain: 0.90 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_multi_layer.mp3")), delaySec: 0.012, gain: 0.74 },
        { samples: decodeMp3Stereo(path.join(V7_BK_DIR, "voice_great.mp3")), delaySec: 0.042, gain: 0.97 },
      ]),
      v8: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c2.mp3")), delaySec: 0, gain: 0.90 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_multi_layer.mp3")), delaySec: 0.012, gain: 0.74 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "voice_great.mp3")), delaySec: 0.042, gain: 0.99 },
      ]),
    },
    {
      id: "03_perfect",
      title: "3/6 高连击/十字夸奖「完美！」三联对比（原版 Great! → v7 → v8 激昂）",
      subtitle: "告别 v7 -4%/-8Hz 偏闷沉，升级 +11% / +15Hz 铿锵昂扬爆棚，一听就想再消一波",
      labels: ["[1] 原版 Great! (150.9s)", "[2] v7 稳重「完美！」", "[3] v8 激昂「完美！」★"],
      orig: sliceOrigStereo(wav, 150.92, 1.05),
      v7: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c6.mp3")), delaySec: 0, gain: 0.94 },
        { samples: decodeMp3Stereo(path.join(V7_BK_DIR, "voice_perfect.mp3")), delaySec: 0.045, gain: 0.97 },
      ]),
      v8: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "clear_c6.mp3")), delaySec: 0, gain: 0.94 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "voice_perfect.mp3")), delaySec: 0.045, gain: 0.99 },
      ]),
    },
    {
      id: "04_unbelievable",
      title: "4/6 极高连击「不可思议！」三联对比（原版 Unbelievable! → v7 → v8 激昂）",
      subtitle: "「天呐！不可思议！全场炸裂！」(+13% / +16Hz) 惊呼拉满 + 0.44s 华丽大厅光晕，张力炸裂",
      labels: ["[1] 原版 Unbelievable! (156.2s)", "[2] v7 稳重「不可思议！」", "[3] v8 激昂「不可思议！」★"],
      orig: sliceOrigStereo(wav, 156.24, 1.25),
      v7: normalizeStereo(decodeMp3Stereo(path.join(V7_BK_DIR, "voice_unbelievable.mp3")), 0.80),
      v8: normalizeStereo(decodeMp3Stereo(path.join(SFX_DIR, "voice_unbelievable.mp3")), 0.82),
    },
    {
      id: "05_allclear",
      title: "5/6 全清棋盘「全清啦！」三联对比（原版高潮 → v7 → v8 激昂）",
      subtitle: "「哇哈哈！全清啦！太牛了！」(+13% / +17Hz) 炸场狂喜 + 精准去齿音 + 宽立体声爆发",
      labels: ["[1] 原版 Unbelievable! (156.2s)", "[2] v7 稳重「全清啦！」", "[3] v8 激昂「全清啦！」★"],
      orig: sliceOrigStereo(wav, 156.24, 1.25),
      v7: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "all_clear.mp3")), delaySec: 0, gain: 0.90 },
        { samples: decodeMp3Stereo(path.join(V7_BK_DIR, "voice_allclear.mp3")), delaySec: 0.065, gain: 1.00 },
      ]),
      v8: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "all_clear.mp3")), delaySec: 0, gain: 0.90 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "voice_allclear.mp3")), delaySec: 0.065, gain: 1.00 },
      ]),
    },
    {
      id: "06_win",
      title: "6/6 关卡胜利「过关啦！」三联对比（原版通关 → v7 → v8 激昂）",
      subtitle: "「耶！过关啦！冠军诞生！」(+12% / +17Hz) 欢呼雀跃 + 0.48s 璀璨庆典光晕，情绪彻底拉满",
      labels: ["[1] 原版通关瀑布 (339.4s)", "[2] v7 稳重「过关啦！」", "[3] v8 激昂「过关啦！」★"],
      orig: sliceOrigStereo(wav, 339.40, 1.38),
      v7: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "win.mp3")), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Stereo(path.join(V7_BK_DIR, "voice_win.mp3")), delaySec: 0.240, gain: 1.00 },
      ]),
      v8: mixEventsStereo([
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "win.mp3")), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Stereo(path.join(SFX_DIR, "voice_win.mp3")), delaySec: 0.240, gain: 1.00 },
      ]),
    },
  ];

  const pauseBuf = { left: new Float32Array(Math.floor(0.24 * SR)), right: new Float32Array(Math.floor(0.24 * SR)) };
  const segList = [];

  for (const item of ITEMS) {
    const bufs = [item.orig, item.v7, item.v8];
    const pPause = path.join(TMP_DIR, `${item.id}_pause.png`);
    const wPause = path.join(TMP_DIR, `${item.id}_pause.wav`);
    const mPause = path.join(TMP_DIR, `${item.id}_pause.mp4`);
    await renderTripleCard({ title: item.title, subtitle: item.subtitle, labels: item.labels, bufs, activeIdx: -1, outPng: pPause });
    writeStereoWav(pauseBuf, wPause);
    encodeSeg(pPause, wPause, mPause);

    for (let idx = 0; idx < 3; idx++) {
      const png = path.join(TMP_DIR, `${item.id}_s${idx}.png`);
      const wv = path.join(TMP_DIR, `${item.id}_s${idx}.wav`);
      const mp4 = path.join(TMP_DIR, `${item.id}_s${idx}.mp4`);
      await renderTripleCard({ title: item.title, subtitle: item.subtitle, labels: item.labels, bufs, activeIdx: idx, outPng: png });
      writeStereoWav(padStereo(bufs[idx], 0.08, idx === 2 ? 0.24 : 0.14), wv);
      encodeSeg(png, wv, mp4);
      segList.push(mp4);
      if (idx < 2) segList.push(mPause);
    }
  }

  const concatTxt = path.join(TMP_DIR, "concat.txt");
  fs.writeFileSync(concatTxt, segList.map((f) => `file '${f}'`).join("\n") + "\n");
  execFileSync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", concatTxt, "-c", "copy", "-movflags", "+faststart", REPO_MP4],
    { stdio: "ignore" }
  );
  fs.copyFileSync(REPO_MP4, DOWNLOADS_MP4);
  // Extract MP3 for direct ear verification
  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", REPO_MP4, "-vn", "-c:a", "libmp3lame", "-b:a", "128k", path.join(TMP_DIR, "triple_check.mp3")],
    { stdio: "ignore" }
  );

  const probe = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", REPO_MP4], { encoding: "utf8" })
  );
  const volOut = execFileSync("sh", ["-c", `ffmpeg -i "${REPO_MP4}" -af volumedetect -f null /dev/null 2>&1 || true`], { encoding: "utf8" });
  const meanDb = volOut.match(/mean_volume:\s*([-\d.]+)\s*dB/)?.[1];
  const maxDb = volOut.match(/max_volume:\s*([-\d.]+)\s*dB/)?.[1];
  const sha = crypto.createHash("sha256").update(fs.readFileSync(REPO_MP4)).digest("hex");

  console.log(JSON.stringify({
    repoMp4: REPO_MP4,
    downloadsMp4: DOWNLOADS_MP4,
    durationSec: Number(Number(probe.format.duration).toFixed(2)),
    bytes: fs.statSync(REPO_MP4).size,
    mb: Number((fs.statSync(REPO_MP4).size / (1024 * 1024)).toFixed(2)),
    sha256: sha,
    meanVolumeDb: Number(meanDb),
    maxVolumeDb: Number(maxDb),
  }, null, 2));
}

main().catch((err) => { console.error(err); process.exit(1); });
