#!/usr/bin/env node
/**
 * Build ~36s Original iOS Recording vs v5 Real MP3 Craft + Neural Chinese Voiceover A/B Comparison Video:
 *   - Decodes the EXACT `wechat-minigame/assets/sfx/*.mp3` assets (100% bit-identical to WeChat Mini Game!)
 *   - Compares 8 canonical groups side-by-side (STFT Spectrogram + Waveform):
 *       1. Pickup (空心气泡/竹木轻弹)
 *       2. Place Standard + Big (轻快弹性空心木槽一扣)
 *       3. 1-Line Clear (水润气泡爆裂 + 玻璃木琴/钢片琴双连闪击，零电风琴长音!)
 *       4. Multi/Cross Clear + 中文「漂亮！」人声播报
 *       5. Combo 1->6 Staircase (C->C#->D->D#->F->F#) + 中文元气人声点缀
 *       6. Gem Collect & Rapid Crystal Cascade (精灵尘/水晶币连珠滚响)
 *       7. All Clear + 中文「全清！」人声播报
 *       8. Level Win Waterfall + 中文「过关啦！」人声播报
 *   - Dual-archives to:
 *       1. `docs/video-exp-v5-audio-evidence/sfx-ab-original-vs-v5.mp4`
 *       2. `/Users/shangguan/Downloads/wx-exp-v5-sfx-ab-compare.mp4`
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
const TMP_DIR = "/tmp/v5-audio-study/ab-compare";
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v5-audio-evidence");
const REPO_MP4 = path.join(EVIDENCE_DIR, "sfx-ab-original-vs-v5.mp4");
const DOWNLOADS_MP4 = "/Users/shangguan/Downloads/wx-exp-v5-sfx-ab-compare.mp4";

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
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const l = buf.readInt16LE(start + i * channels * 2) / 32768;
        const r = channels > 1 ? buf.readInt16LE(start + (i * channels + 1) * 2) / 32768 : l;
        mono[i] = 0.5 * (l + r);
      }
      return { sampleRate, frames, mono };
    }
    pos += 8 + sz + (sz % 2);
  }
  throw new Error("No data chunk");
}

function decodeMp3Mono(fileName) {
  const mp3Path = path.join(SFX_DIR, fileName);
  if (!fs.existsSync(mp3Path)) throw new Error(`Missing MP3 asset: ${mp3Path}`);
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", mp3Path, "-f", "f32le", "-ac", "1", "-ar", String(SR), "pipe:1"],
    { maxBuffer: 20 * 1024 * 1024 }
  );
  const out = new Float32Array(raw.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = raw.readFloatLE(i * 4);
  return out;
}

function mixEvents(events, targetPeak = 0.78) {
  let totalLen = 64;
  for (const ev of events) {
    const end = Math.floor((ev.delaySec || 0) * SR) + ev.samples.length;
    if (end > totalLen) totalLen = end;
  }
  const out = new Float32Array(totalLen);
  for (const ev of events) {
    const s0 = Math.max(0, Math.floor((ev.delaySec || 0) * SR));
    const gain = ev.gain !== undefined ? ev.gain : 1.0;
    const src = ev.samples;
    for (let i = 0; i < src.length && s0 + i < totalLen; i++) {
      out[s0 + i] += src[i] * gain;
    }
  }
  return normalizeAudio(out, targetPeak);
}

function sliceOrigMono(wav, startSec, durSec) {
  const s0 = Math.max(0, Math.floor(startSec * wav.sampleRate));
  const len = Math.max(64, Math.floor(durSec * wav.sampleRate));
  const out = new Float32Array(len);
  for (let i = 0; i < len && s0 + i < wav.frames; i++) {
    out[i] = wav.mono[s0 + i];
  }
  let pk = 1e-6;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(out[i]);
    if (a > pk) pk = a;
  }
  const scale = pk > 0.05 ? Math.min(1.6, 0.74 / pk) : 1.0;
  for (let i = 0; i < len; i++) out[i] = Math.max(-0.95, Math.min(0.95, out[i] * scale));
  return out;
}

function normalizeAudio(samples, targetPeak = 0.74) {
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

function concatChain(buffers, gapSec) {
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
  return normalizeAudio(out, 0.78);
}

async function renderAbCard({ title, subtitle, origBuf, v5Buf, activeSide, outPngPath }) {
  const W = 1280;
  const H = 720;
  const panelW = 560;
  const specH = 290;
  const waveH = 84;
  const leftX = 56;
  const rightX = W - 56 - panelW;
  const panelY = 232;

  const origImg = await renderSpecStrip(origBuf, panelW, specH, waveH, [56, 189, 248]);
  const v5Img = await renderSpecStrip(v5Buf, panelW, specH, waveH, [250, 204, 21]);

  const origGlow = activeSide === "orig";
  const v5Glow = activeSide === "v5";
  const bannerText =
    activeSide === "orig"
      ? "▶ 正在播放：[A] 原版 iOS 真机隔离实录"
      : activeSide === "v5"
      ? "▶ 正在播放：[B] v5 净室精制 MP3 气泡晶莹音效 + 元气中文播报"
      : "··· 停顿 0.35s · A/B 对比聆听准备 ···";
  const bannerColor = activeSide === "orig" ? "#0284c7" : activeSide === "v5" ? "#d97706" : "#334155";

  const bgSvg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#060a14"/>
      <text x="56" y="64" fill="#f8fafc" font-family="PingFang SC, Helvetica, sans-serif" font-size="36" font-weight="800">${escapeXml(title)}</text>
      <text x="56" y="102" fill="#94a3b8" font-family="PingFang SC, Menlo, monospace" font-size="19">${escapeXml(subtitle)}</text>

      <rect x="56" y="122" width="${W - 112}" height="52" rx="12" fill="${bannerColor}"/>
      <text x="${W / 2}" y="156" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, sans-serif" font-size="24" font-weight="800">${escapeXml(bannerText)}</text>

      <rect x="${leftX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${origGlow ? "#0c4a6e" : "#111827"}" stroke="${origGlow ? "#38bdf8" : "#1f2937"}" stroke-width="${origGlow ? 3 : 1}"/>
      <text x="${leftX + 16}" y="${panelY - 14}" fill="${origGlow ? "#e0f2fe" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[A] 原版 iOS 真机实录 (44.1 kHz)</text>

      <rect x="${rightX}" y="${panelY - 40}" width="${panelW}" height="38" rx="8" fill="${v5Glow ? "#78350f" : "#111827"}" stroke="${v5Glow ? "#facc15" : "#1f2937"}" stroke-width="${v5Glow ? 3 : 1}"/>
      <text x="${rightX + 16}" y="${panelY - 14}" fill="${v5Glow ? "#fef9c3" : "#94a3b8"}" font-family="PingFang SC, Helvetica, sans-serif" font-size="20" font-weight="800">[B] v5 精制 MP3 资产包 + 神经网络中文人声</text>

      <rect x="${leftX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${origGlow ? "#38bdf8" : "#1e293b"}" stroke-width="${origGlow ? 4 : 1}"/>
      <rect x="${rightX - 3}" y="${panelY - 3}" width="${panelW + 6}" height="${specH + waveH + 6}" rx="6" fill="none" stroke="${v5Glow ? "#facc15" : "#1e293b"}" stroke-width="${v5Glow ? 4 : 1}"/>

      <text x="56" y="${H - 36}" fill="#64748b" font-family="PingFang SC, Menlo, monospace" font-size="16">语谱图纵轴 0–6.5 kHz · 下方为时域波形 · v5 音轨直接解码 wechat-minigame/assets/sfx/*.mp3（100% 净室原创，零原音采样）</text>
    </svg>
  `;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: origImg, left: leftX, top: panelY },
      { input: v5Img, left: rightX, top: panelY },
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
      subtitle: "极短俏皮空心气泡/竹木轻弹 (~38ms) · 彻底告别 v4 尖锐金属叮！",
      origBuf: sliceOrigMono(wav, 21.02, 0.35),
      v5Buf: normalizeAudio(decodeMp3Mono("pickup.mp3"), 0.74),
    },
    {
      id: "02_place",
      title: "2/8 落块放置（Place 标准 + 大块）",
      subtitle: "轻快弹性空心木槽一扣 (HPF>115Hz) · 彻底告别 v4 轰头低音底鼓！",
      origBuf: concatChain([sliceOrigMono(wav, 22.17, 0.32), sliceOrigMono(wav, 53.65, 0.42)], 0.42),
      v5Buf: concatChain([decodeMp3Mono("place.mp3"), decodeMp3Mono("place_big.mp3")], 0.42),
    },
    {
      id: "03_clear_1l",
      title: "3/8 单行消除（1-Line Clear · C 调）",
      subtitle: "水润气泡爆裂 + 明亮玻璃木琴/钢片琴双连闪击 (0.42s) · 彻底消灭 v4 电风琴长和弦！",
      origBuf: sliceOrigMono(wav, 42.23, 1.05),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("clear_c1.mp3"), delaySec: 0, gain: 0.92 },
        { samples: decodeMp3Mono("voice_good.mp3"), delaySec: 0.14, gain: 0.88 },
      ]),
    },
    {
      id: "04_clear_multi",
      title: "4/8 多行/十字同消 + 元气中文人声「太棒了！」",
      subtitle: "clear_c2 + clear_multi_layer 双倍水花星铃叠加 + 神经网络中文人声播报",
      origBuf: sliceOrigMono(wav, 312.07, 1.15),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("clear_c2.mp3"), delaySec: 0, gain: 0.90 },
        { samples: decodeMp3Mono("clear_multi_layer.mp3"), delaySec: 0.015, gain: 0.78 },
        { samples: decodeMp3Mono("voice_great.mp3"), delaySec: 0.15, gain: 0.90 },
      ]),
    },
    {
      id: "05_combo_1to6",
      title: "5/8 连击 1→6 半音阶爬升（C→C#→D→D#→F→F#）+「完美！」",
      subtitle: "紧凑灵动逐级提亮爆裂，彻底甩掉 v4 沉闷 1.1s 教堂风琴！",
      origBuf: concatChain(
        [
          sliceOrigMono(wav, 90.04, 0.72),
          sliceOrigMono(wav, 100.64, 0.72),
          sliceOrigMono(wav, 108.23, 0.72),
          sliceOrigMono(wav, 117.88, 0.72),
          sliceOrigMono(wav, 120.31, 0.72),
          sliceOrigMono(wav, 124.98, 0.95),
        ],
        0.48
      ),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("clear_c1.mp3"), delaySec: 0.00, gain: 0.88 },
        { samples: decodeMp3Mono("clear_c2.mp3"), delaySec: 0.48, gain: 0.88 },
        { samples: decodeMp3Mono("clear_c3.mp3"), delaySec: 0.96, gain: 0.90 },
        { samples: decodeMp3Mono("clear_c4.mp3"), delaySec: 1.44, gain: 0.90 },
        { samples: decodeMp3Mono("clear_c5.mp3"), delaySec: 1.92, gain: 0.92 },
        { samples: decodeMp3Mono("clear_c6.mp3"), delaySec: 2.40, gain: 0.94 },
        { samples: decodeMp3Mono("clear_multi_layer.mp3"), delaySec: 2.42, gain: 0.72 },
        { samples: decodeMp3Mono("voice_perfect.mp3"), delaySec: 2.58, gain: 0.92 },
      ]),
    },
    {
      id: "06_gem_hit",
      title: "6/8 宝石破箱与精灵尘连珠收集（Gem Cascade）",
      subtitle: "超快闪亮精灵尘/水晶币连珠滚响 (tinkle-tinkle-DING!) · 告别 v4 慢吞吞三连敲！",
      origBuf: concatChain([sliceOrigMono(wav, 295.83, 0.55), sliceOrigMono(wav, 333.42, 0.75)], 0.34),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("gem_break.mp3"), delaySec: 0.00, gain: 0.82 },
        { samples: decodeMp3Mono("gem_hit_0.mp3"), delaySec: 0.12, gain: 0.85 },
        { samples: decodeMp3Mono("gem_hit_1.mp3"), delaySec: 0.25, gain: 0.88 },
        { samples: decodeMp3Mono("gem_hit_2.mp3"), delaySec: 0.38, gain: 0.90 },
        { samples: decodeMp3Mono("gem_hit_3.mp3"), delaySec: 0.51, gain: 0.92 },
      ]),
    },
    {
      id: "07_all_clear",
      title: "7/8 全清棋盘终极爆发 +「不可思议！/全清！」",
      subtitle: "10 音高速魔法竖琴/钢片琴上行华彩 + 星尘爆开 + 元气中文播报",
      origBuf: sliceOrigMono(wav, 156.25, 1.35),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("all_clear.mp3"), delaySec: 0.00, gain: 0.90 },
        { samples: decodeMp3Mono("voice_allclear.mp3"), delaySec: 0.14, gain: 0.92 },
        { samples: decodeMp3Mono("voice_unbelievable.mp3"), delaySec: 0.82, gain: 0.90 },
      ]),
    },
    {
      id: "08_win",
      title: "8/8 关卡胜利瀑布 +「过关啦！」",
      subtitle: "俏皮气泡卡林巴急速上行瀑布 + 欢快星光定音 · 彻底告别 v4 僵硬 MIDI 教堂钟！",
      origBuf: sliceOrigMono(wav, 339.41, 1.45),
      v5Buf: mixEvents([
        { samples: decodeMp3Mono("win.mp3"), delaySec: 0.00, gain: 0.90 },
        { samples: decodeMp3Mono("voice_win.mp3"), delaySec: 0.42, gain: 0.92 },
      ]),
    },
  ];

  const segList = [];
  const pauseBuf = new Float32Array(Math.floor(0.35 * SR));

  for (const item of ITEMS) {
    console.log(`[AB-v5] Rendering ${item.id}: orig=${(item.origBuf.length / SR).toFixed(2)}s, v5=${(item.v5Buf.length / SR).toFixed(2)}s`);
    const pOrig = path.join(TMP_DIR, `${item.id}_orig.png`);
    const pPause = path.join(TMP_DIR, `${item.id}_pause.png`);
    const pV5 = path.join(TMP_DIR, `${item.id}_v5.png`);
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v5Buf: item.v5Buf, activeSide: "orig", outPngPath: pOrig });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v5Buf: item.v5Buf, activeSide: "pause", outPngPath: pPause });
    await renderAbCard({ title: item.title, subtitle: item.subtitle, origBuf: item.origBuf, v5Buf: item.v5Buf, activeSide: "v5", outPngPath: pV5 });

    const leadS = Math.floor(0.10 * SR);
    const padSamples = (b, tailSec) => {
      const out = new Float32Array(leadS + b.length + Math.floor(tailSec * SR));
      out.set(b, leadS);
      return out;
    };

    const wOrig = path.join(TMP_DIR, `${item.id}_orig.wav`);
    const wPause = path.join(TMP_DIR, `${item.id}_pause.wav`);
    const wV5 = path.join(TMP_DIR, `${item.id}_v5.wav`);
    writeMonoWav(padSamples(item.origBuf, 0.16), wOrig);
    writeMonoWav(pauseBuf, wPause);
    writeMonoWav(padSamples(item.v5Buf, 0.30), wV5);

    const mOrig = path.join(TMP_DIR, `${item.id}_orig.mp4`);
    const mPause = path.join(TMP_DIR, `${item.id}_pause.mp4`);
    const mV5 = path.join(TMP_DIR, `${item.id}_v5.mp4`);
    encodeStillSegment(pOrig, wOrig, mOrig);
    encodeStillSegment(pPause, wPause, mPause);
    encodeStillSegment(pV5, wV5, mV5);

    segList.push(mOrig, mPause, mV5);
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
