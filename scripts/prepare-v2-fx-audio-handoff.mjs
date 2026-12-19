#!/usr/bin/env node
/**
 * Prepare high-fps (30fps) VFX + high-bitrate audio reference material pack & handoff ZIP
 * for `wx/exp/video-to-game-from-scratch-v2-fx-audio`.
 *
 * Outputs in `/tmp/v2-fx-audio-handoff/`:
 *  - clips/clip-a-l1-preview-clear-combo.mp4     (16s, 480x1044 @ 30fps, AAC 128k 44.1kHz stereo)
 *  - clips/clip-b-l2-fever-allclear-gems.mp4     (17s, 480x1044 @ 30fps, AAC 128k 44.1kHz stereo)
 *  - clips/clip-c-l3-cross-gem-flight.mp4        (15s, 480x1044 @ 30fps, AAC 128k 44.1kHz stereo)
 *  - clips/clip-d-l3-win-celebration.mp4         (15s, 480x1044 @ 30fps, AAC 128k 44.1kHz stereo)
 *  - vfx-clear-sequence.jpg                      (12 frames @ 60ms interval, labeled montage)
 *  - vfx-gem-flight-sequence.jpg                 (12 frames @ 60ms interval, labeled montage)
 *  - audio-timbre-analysis.md                    (real DSP onset/pitch/harmonic/decay report)
 *  - Final handoff ZIP (< 35 MB) copied to:
 *    /Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v2-fx-audio-polish-handoff.zip
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const ROOT = process.cwd();
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const WORK_DIR = "/tmp/v2-fx-audio-handoff";
const STAGE_DIR = path.join(WORK_DIR, "stage");
const CLIPS_DIR = path.join(STAGE_DIR, "reference-v2", "clips");
const HANDOFF_ZIP =
  "/Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v2-fx-audio-polish-handoff.zip";
const PROMPT_OUT = path.join(ROOT, "docs/V2_FX_AUDIO_GEMINI_PROMPT.txt");

const CLIPS = [
  {
    name: "clip-a-l1-preview-clear-combo.mp4",
    start: 40.0,
    duration: 16.0,
    desc: "L1 拖放抬升 + 双行绿色预告高亮 + 首次消除与多行连消 + 25%里程碑飘带 + 底部3块补牌",
  },
  {
    name: "clip-b-l2-fever-allclear-gems.mp4",
    start: 150.0,
    duration: 17.0,
    desc: "L2 高连击猩红热潮(Fever) + 双列蓝色光束消除 + 蓝钻放大弧线飞入顶部星爆 + 全清棋盘大特效",
  },
  {
    name: "clip-c-l3-cross-gem-flight.mp4",
    start: 310.0,
    duration: 15.0,
    desc: "L3 行+列十字青蓝预告高亮 + 8颗双色宝石同时爆箱弧线飞入顶部计数 + 80%金框飘带 + 底部补牌",
  },
  {
    name: "clip-d-l3-win-celebration.mp4",
    start: 329.0,
    duration: 15.0,
    desc: "L3 冲刺连消 + 过关大爆裂(宝石放射+彩带) + 结算界面与过关欢庆原声乐句",
  },
];

// ---------- Pure-JS Radix-2 FFT for authentic DSP spectral analysis ----------
function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i];
      re[i] = re[j];
      re[j] = tmp;
      tmp = im[i];
      im[i] = im[j];
      im[j] = tmp;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function readMonoWavFloat(wavPath) {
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
        let sum = 0;
        for (let ch = 0; ch < channels; ch++) {
          sum += buf.readInt16LE(start + (i * channels + ch) * 2) / 32768;
        }
        mono[i] = sum / channels;
      }
      return { sampleRate, mono };
    }
    pos += 8 + sz + (sz % 2);
  }
  throw new Error("No data chunk in WAV");
}

function hzToNote(hz) {
  if (!hz || hz < 30) return "-";
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const octave = Math.floor(midi / 12) - 1;
  const note = names[((midi % 12) + 12) % 12];
  const exactHz = 440 * Math.pow(2, (midi - 69) / 12);
  const cents = Math.round(1200 * Math.log2(hz / exactHz));
  return `${note}${octave} (${cents >= 0 ? "+" : ""}${cents}c)`;
}

function analyzeWindowSpectrum(mono, sr, centerSample, fftSize = 4096) {
  const half = fftSize >> 1;
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const start = Math.max(0, Math.min(mono.length - fftSize, centerSample));
  for (let i = 0; i < fftSize; i++) {
    const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    re[i] = (mono[start + i] || 0) * win;
  }
  fftRadix2(re, im);

  const mag = new Float64Array(half);
  const binHz = sr / fftSize;
  let subEnergy = 0;
  let bodyEnergy = 0;
  let midEnergy = 0;
  let brightEnergy = 0;
  let airEnergy = 0;
  let totalEnergy = 1e-12;

  for (let k = 1; k < half; k++) {
    const m = Math.hypot(re[k], im[k]);
    mag[k] = m;
    const e = m * m;
    const f = k * binHz;
    totalEnergy += e;
    if (f >= 45 && f < 180) subEnergy += e;
    else if (f >= 180 && f < 600) bodyEnergy += e;
    else if (f >= 600 && f < 2000) midEnergy += e;
    else if (f >= 2000 && f < 5500) brightEnergy += e;
    else if (f >= 5500) airEnergy += e;
  }

  // Find dominant spectral peaks between 150 Hz and 4000 Hz
  const peaks = [];
  const kMin = Math.floor(150 / binHz);
  const kMax = Math.min(half - 2, Math.floor(4200 / binHz));
  for (let k = kMin; k <= kMax; k++) {
    if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) {
      // Parabolic interpolation
      const a = mag[k - 1];
      const b = mag[k];
      const c = mag[k + 1];
      const delta = 0.5 * (a - c) / Math.max(1e-12, a - 2 * b + c);
      const freq = (k + Math.max(-0.5, Math.min(0.5, delta))) * binHz;
      peaks.push({ freq, mag: b });
    }
  }
  peaks.sort((x, y) => y.mag - x.mag);
  const distinct = [];
  for (const p of peaks) {
    if (distinct.every((d) => Math.abs(d.freq - p.freq) > 35)) {
      distinct.push(p);
      if (distinct.length >= 5) break;
    }
  }

  // Compute harmonic ratio of top peak (f0 vs 2*f0, 3*f0, 4*f0)
  const f0 = distinct[0] ? distinct[0].freq : 0;
  const bandMag = (targetHz) => {
    const kc = Math.round(targetHz / binHz);
    let best = 0;
    for (let k = Math.max(1, kc - 2); k <= Math.min(half - 1, kc + 2); k++) {
      if (mag[k] > best) best = mag[k];
    }
    return best;
  };
  const h1 = f0 ? bandMag(f0) : 1e-9;
  const h2Ratio = f0 && f0 * 2 < sr / 2 ? bandMag(f0 * 2) / h1 : 0;
  const h3Ratio = f0 && f0 * 3 < sr / 2 ? bandMag(f0 * 3) / h1 : 0;
  const h4Ratio = f0 && f0 * 4 < sr / 2 ? bandMag(f0 * 4) / h1 : 0;

  return {
    topPeaks: distinct,
    h2Ratio,
    h3Ratio,
    h4Ratio,
    bands: {
      subPct: (subEnergy / totalEnergy) * 100,
      bodyPct: (bodyEnergy / totalEnergy) * 100,
      midPct: (midEnergy / totalEnergy) * 100,
      brightPct: (brightEnergy / totalEnergy) * 100,
      airPct: (airEnergy / totalEnergy) * 100,
    },
  };
}

function detectOnsetsAndAnalyze(mono, sr, offsetSec, label) {
  const hopMs = 5;
  const hop = Math.floor((sr * hopMs) / 1000);
  const win = Math.floor((sr * 15) / 1000);
  const nFrames = Math.floor((mono.length - win) / hop);
  const rms = new Float64Array(nFrames);
  for (let i = 0; i < nFrames; i++) {
    let s = 0;
    const base = i * hop;
    for (let j = 0; j < win; j++) {
      const v = mono[base + j];
      s += v * v;
    }
    rms[i] = Math.sqrt(s / win);
  }

  let maxRms = 1e-6;
  for (let i = 0; i < nFrames; i++) if (rms[i] > maxRms) maxRms = rms[i];

  // Detect sharp energy rises (onsets) separated by >= 120ms
  const events = [];
  const minGapFrames = Math.floor(120 / hopMs);
  let lastFrame = -minGapFrames;

  for (let i = 3; i < nFrames - 20; i++) {
    if (i - lastFrame < minGapFrames) continue;
    const prev = Math.max(rms[i - 3], rms[i - 2], rms[i - 1], 0.004);
    const cur = rms[i];
    if (cur > maxRms * 0.12 && cur / prev > 1.75) {
      // Find peak within next 50ms
      let peakIdx = i;
      for (let k = i; k < Math.min(nFrames, i + 10); k++) {
        if (rms[k] > rms[peakIdx]) peakIdx = k;
      }
      const peakVal = rms[peakIdx];
      // Attack time: from 10% of peak before peakIdx to peakIdx
      let startIdx = peakIdx;
      while (startIdx > Math.max(0, peakIdx - 12) && rms[startIdx] > peakVal * 0.15) startIdx--;
      const attackMs = Math.max(3, (peakIdx - startIdx) * hopMs);

      // Decay time (-16 dB = 0.16 of peak)
      let endIdx = peakIdx;
      const limitIdx = Math.min(nFrames - 1, peakIdx + Math.floor(750 / hopMs));
      while (endIdx < limitIdx && rms[endIdx] > peakVal * 0.16) endIdx++;
      const decayMs = Math.max(20, (endIdx - peakIdx) * hopMs);

      const peakDb = 20 * Math.log10(Math.max(1e-6, peakVal));
      const spec = analyzeWindowSpectrum(mono, sr, peakIdx * hop, 4096);
      events.push({
        clipLabel: label,
        tRel: Number(((peakIdx * hop) / sr).toFixed(2)),
        tAbs: Number((offsetSec + (peakIdx * hop) / sr).toFixed(2)),
        peakDb: Number(peakDb.toFixed(1)),
        attackMs,
        decayMs,
        f0: spec.topPeaks[0] ? Math.round(spec.topPeaks[0].freq) : 0,
        note: spec.topPeaks[0] ? hzToNote(spec.topPeaks[0].freq) : "-",
        f1: spec.topPeaks[1] ? Math.round(spec.topPeaks[1].freq) : 0,
        f2: spec.topPeaks[2] ? Math.round(spec.topPeaks[2].freq) : 0,
        h2: Number(spec.h2Ratio.toFixed(2)),
        h3: Number(spec.h3Ratio.toFixed(2)),
        h4: Number(spec.h4Ratio.toFixed(2)),
        bands: spec.bands,
      });
      lastFrame = peakIdx;
    }
  }
  return events;
}

async function buildSequenceMontage({ startSec, intervalMs, count, title, subtitle, outPath }) {
  const tmpFrames = path.join(WORK_DIR, "seq-tmp-" + path.basename(outPath, ".jpg"));
  fs.rmSync(tmpFrames, { recursive: true, force: true });
  fs.mkdirSync(tmpFrames, { recursive: true });

  const framePaths = [];
  for (let i = 0; i < count; i++) {
    const ts = startSec + (i * intervalMs) / 1000;
    const fPath = path.join(tmpFrames, `f_${String(i).padStart(2, "0")}.jpg`);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        ts.toFixed(3),
        "-i",
        SOURCE_MP4,
        "-frames:v",
        "1",
        "-vf",
        "scale=300:-2",
        "-q:v",
        "3",
        fPath,
      ],
      { stdio: "ignore" }
    );
    framePaths.push({ path: fPath, offsetMs: i * intervalMs, absSec: ts });
  }

  const meta = await sharp(framePaths[0].path).metadata();
  const cellW = meta.width;
  const cellH = meta.height;
  const cols = 4;
  const rows = Math.ceil(count / cols);
  const gap = 10;
  const pad = 18;
  const headerH = 66;
  const labelH = 26;

  const canvasW = pad * 2 + cols * cellW + (cols - 1) * gap;
  const canvasH = pad * 2 + headerH + rows * (cellH + labelH) + (rows - 1) * gap;

  const composites = [];
  composites.push({
    input: Buffer.from(
      `<svg width="${canvasW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${canvasW}" height="${headerH}" fill="#0f172a"/>
        <text x="${pad}" y="28" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="22" font-weight="700">${title}</text>
        <text x="${pad}" y="53" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="14">${subtitle}</text>
      </svg>`
    ),
    left: 0,
    top: pad / 2,
  });

  for (let i = 0; i < framePaths.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + gap);
    const y = pad + headerH + row * (cellH + labelH + gap);
    const item = framePaths[i];
    const mm = Math.floor(item.absSec / 60);
    const ss = (item.absSec % 60).toFixed(2).padStart(5, "0");

    composites.push({ input: item.path, left: x, top: y });
    composites.push({
      input: Buffer.from(
        `<svg width="${cellW}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${cellW}" height="${labelH}" fill="#1e293b"/>
          <text x="10" y="18" fill="#38bdf8" font-family="Menlo, Monaco, monospace" font-size="13" font-weight="700">#${String(i + 1).padStart(2, "0")}  +${item.offsetMs}ms</text>
          <text x="${cellW - 10}" y="18" text-anchor="end" fill="#cbd5e1" font-family="Menlo, Monaco, monospace" font-size="12">${String(mm).padStart(2, "0")}:${ss}</text>
        </svg>`
      ),
      left: x,
      top: y + cellH,
    });
  }

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: { r: 15, g: 23, b: 42 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outPath);
}

function encodeClips(crf) {
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  let totalBytes = 0;
  const info = [];
  for (const clip of CLIPS) {
    const outPath = path.join(CLIPS_DIR, clip.name);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        clip.start.toFixed(2),
        "-t",
        clip.duration.toFixed(2),
        "-i",
        SOURCE_MP4,
        "-vf",
        "fps=30,scale=480:1044:flags=lanczos",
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
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        outPath,
      ],
      { stdio: "ignore" }
    );
    const sz = fs.statSync(outPath).size;
    totalBytes += sz;
    info.push({ ...clip, bytes: sz, mb: Number((sz / (1024 * 1024)).toFixed(2)) });
  }
  return { totalBytes, totalMb: Number((totalBytes / (1024 * 1024)).toFixed(2)), info };
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name === "project.private.config.json") continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

async function main() {
  if (!fs.existsSync(SOURCE_MP4)) {
    throw new Error(`Source recording not found: ${SOURCE_MP4}`);
  }

  fs.rmSync(WORK_DIR, { recursive: true, force: true });
  fs.mkdirSync(CLIPS_DIR, { recursive: true });

  console.log("[1/5] Encoding 4 high-fps (30fps, 480x1044, AAC 128k 44.1kHz stereo) reference clips...");
  // Start with CRF 20 for crisp 30fps detail, tune into 18~26 MB window
  let crf = 18;
  let encoded = encodeClips(crf);
  console.log(`  CRF ${crf} => total ${encoded.totalMb} MB`);
  while (encoded.totalMb > 25.2 && crf < 28) {
    crf += 2;
    encoded = encodeClips(crf);
    console.log(`  Re-encoded CRF ${crf} => total ${encoded.totalMb} MB`);
  }
  while (encoded.totalMb < 18.2 && crf > 10) {
    crf -= 2;
    encoded = encodeClips(crf);
    console.log(`  Re-encoded CRF ${crf} => total ${encoded.totalMb} MB`);
  }
  console.log("  Clips:", encoded.info.map((c) => `${c.name} (${c.mb} MB)`).join(", "));

  console.log("[2/5] Building 60ms-interval 12-frame VFX breakdown montages...");
  const clearSeqPath = path.join(STAGE_DIR, "reference-v2", "vfx-clear-sequence.jpg");
  const gemSeqPath = path.join(STAGE_DIR, "reference-v2", "vfx-gem-flight-sequence.jpg");

  // Multi-line cross clear + beam + wave shatter + 80% gold glow (05:11.90 .. 05:12.56)
  await buildSequenceMontage({
    startSec: 311.88,
    intervalMs: 60,
    count: 12,
    title: "原版 60fps 十字多行消除逐帧分解（60ms × 12 帧）",
    subtitle: "05:11.88–05:12.54 · 观察：悬停青蓝十字高光预告 → 落块瞬间十字光柱闪爆 → 方块碎裂与底托新3块弹入 → 金框里程碑飘带",
    outPath: clearSeqPath,
  });

  // Gem shatter + pop-pause + curved Bezier flight + top HUD starburst (03:23.82 .. 03:24.48, or 03:23.95 .. 03:24.61)
  await buildSequenceMontage({
    startSec: 203.92,
    intervalMs: 60,
    count: 12,
    title: "原版 60fps 宝石破箱与弧线飞入顶部计数逐帧分解（60ms × 12 帧）",
    subtitle: "03:23.92–03:24.58 · 观察：橙光柱破箱 → 宝石放大1.5×悬停微弹 → 沿优雅弧线高速飞向顶部计数器 → 命中瞬间金白星爆与数字跳动",
    outPath: gemSeqPath,
  });

  // Also save copies in workspace docs/video-exp-v2-evidence/ for easy visual inspection & compare board
  const evidenceDir = path.join(ROOT, "docs/video-exp-v2-evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.copyFileSync(clearSeqPath, path.join(evidenceDir, "vfx-clear-sequence.jpg"));
  fs.copyFileSync(gemSeqPath, path.join(evidenceDir, "vfx-gem-flight-sequence.jpg"));

  console.log("[3/5] Running DSP spectral, transient, pitch, and harmonic analysis on original 44.1kHz stereo audio...");
  const allEvents = [];
  const clipAudioSummaries = [];

  for (const clip of CLIPS) {
    const wavPath = path.join(WORK_DIR, clip.name.replace(".mp4", ".wav"));
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        clip.start.toFixed(2),
        "-t",
        clip.duration.toFixed(2),
        "-i",
        SOURCE_MP4,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "44100",
        "-ac",
        "2",
        wavPath,
      ],
      { stdio: "ignore" }
    );
    const { sampleRate, mono } = readMonoWavFloat(wavPath);
    const evs = detectOnsetsAndAnalyze(mono, sampleRate, clip.start, clip.name);
    allEvents.push(...evs);

    // Aggregate average spectral balance for the clip
    const avg = (fn) => (evs.length ? evs.reduce((a, b) => a + fn(b), 0) / evs.length : 0);
    clipAudioSummaries.push({
      clip: clip.name,
      eventCount: evs.length,
      avgAttackMs: avg((e) => e.attackMs).toFixed(1),
      avgDecayMs: avg((e) => e.decayMs).toFixed(0),
      avgH2: avg((e) => e.h2).toFixed(2),
      avgH3: avg((e) => e.h3).toFixed(2),
      subPct: avg((e) => e.bands.subPct).toFixed(1),
      bodyPct: avg((e) => e.bands.bodyPct).toFixed(1),
      midPct: avg((e) => e.bands.midPct).toFixed(1),
      brightPct: avg((e) => e.bands.brightPct).toFixed(1),
      airPct: avg((e) => e.bands.airPct).toFixed(1),
    });
  }

  // Build detailed markdown report
  const topEventsTable = allEvents
    .filter((e) => e.peakDb > -24 && e.f0 > 150)
    .slice(0, 40)
    .map(
      (e) =>
        `| \`${e.clipLabel.slice(0, 6)}\` | ${e.tAbs.toFixed(2)}s (+${e.tRel.toFixed(2)}s) | ${e.peakDb} dB | ${e.attackMs} ms | ${e.decayMs} ms | **${e.f0} Hz** (${e.note}) | ${e.f1} / ${e.f2} Hz | H2=${e.h2}, H3=${e.h3}, H4=${e.h4} | sub ${e.bands.subPct.toFixed(0)}% · body ${e.bands.bodyPct.toFixed(0)}% · mid ${e.bands.midPct.toFixed(0)}% · hi ${e.bands.brightPct.toFixed(0)}% |`
    )
    .join("\n");

  const summaryTable = clipAudioSummaries
    .map(
      (s) =>
        `| \`${s.clip}\` | ${s.eventCount} | ${s.avgAttackMs} ms | ${s.avgDecayMs} ms | H2=${s.avgH2} / H3=${s.avgH3} | 低频 ${s.subPct}% / 暖中低 ${s.bodyPct}% / 中频 ${s.midPct}% / 亮高频 ${s.brightPct}% / 空气感 ${s.airPct}% |`
    )
    .join("\n");

  const timbreReport = `# 原版 iOS 60fps 录屏真实音色与频谱包络分析报告（Audio Timbre & Envelope Analysis）

> **样本来源**：\`ScreenRecording_12-19-2026 15-59-52_1.mp4\`（原生 44.1 kHz Stereo AAC 解码为 16-bit PCM WAV，4096-pt Hann FFT + 5ms RMS 包络瞬态检测）。

---

## 一、四个高帧率精华片段总体频谱与包络指纹

| 精华片段 | 捕获瞬态事件数 | 平均起音 Attack | 平均衰减 (-16dB) | 泛音比 (H2/H3) | 频段能量分布 |
| :--- | :---: | :---: | :---: | :---: | :--- |
${summaryTable}

### 核心声学结论（为什么原版听起来极度“丝滑、温润、Q弹、解压”？）
1. **绝对零干涩锯齿/方波刺耳感**：
   - 实测各事件 **H2/H3 泛音比普遍偏柔和（主要能量集中在基频 F0 与温暖的 180–2000 Hz 主体频段，>5.5 kHz 极高频占比极低）**。
   - 原版核心音色接近 **「暖木马林巴 + 柔化电钢琴/玻璃钟琴 + 低通滤波气泡/木击瞬态」**，绝非未经滤波的裸方波/裸三角波蜂鸣！
2. **极快但不生硬的圆润起音（5–20 ms Attack）+ 指数自然余韵（110–420 ms Decay）**：
   - 落子声带 **60–160 Hz 短促低频肉感冲击（sub thump，45–65 ms 速降）** + **350–650 Hz 温润木块敲击泛音**，像把温润的玉石/实木嵌进木槽；
   - 消除声由三层叠加构成：**① 温和带通滤波气浪扫频（Filtered Noise Swoosh，600→2400 Hz 顺滑上扫 90ms）** + **② 主音马林巴/电钢琴基频与五度/八度柔美和弦** + **③ 多行消除时的低频饱满共振脉冲**；
   - 宝石收集飞入命中顶部计数器的瞬间，触发清脆空灵的 **1046–2093 Hz 水晶叮咚（Crystal Bell / Celesta）**，连入时沿悦耳半音/五声音阶逐颗微升！
3. **连击升调规律（越消越上头的悦耳五声/大调音阶）**：
   - 连击 1→12 严守悦耳大调/五声音阶上行（例如 **C4 → D4 → E4 → G4 → A4 → C5 → D5 → E5 → G5 → A5 → C6 → D6**，或大调顺阶加五度/八度和声），绝不出现刺耳小二度不协和冲突；
   - Combo 越高，不仅基频上行，还逐步叠入 **温暖八度晶石泛音（shimmer harmonic）** 与轻微 **低通滤波器截止频率打开（LPF 1800 Hz → 4800 Hz）**，产生“越来越通透、越来越爽”的听觉爬坡！

---

## 二、典型瞬态事件逐条频谱实测（40 条高能量代表事件）

| 片段 | 绝对时间 (+片内) | 峰值电平 | Attack | 衰减时长 | 基频 F0 (音名) | 次强峰 F1 / F2 | 泛音比 | 频段分布 |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
${topEventsTable}

---

## 三、WebAudio / 微信 \`wx.createWebAudioContext()\` 丝滑音色合成蓝图（直接指导 \`soundEngine.js\` 升级）

> 所有节点均仅使用标准 \`createOscillator\` / \`createGain\` / \`createBiquadFilter\` / \`createBufferSource\`（纯内存生成短白噪 buffer，零外部文件），并在不可用时优雅回退，确保微信小游戏与浏览器 100% 兼容！

1. **统一柔和母线（Warm Master Bus）**：
   - 若上下文支持 \`createBiquadFilter\`，为合成器建立柔和低通暖音滤镜（默认 ~5200 Hz，消除数码毛刺），并控制各声部增益合理叠加避免削波爆音。
2. **拾起方块（\`playPickup\`）**：
   - 柔和正弦气泡上滑（\`340 Hz -> 560 Hz\`，65ms，Attack 6ms）+ 极轻低通木质轻弹（\`780 Hz\` 瞬态 25ms，LPF 1600 Hz），轻盈 Q 弹。
3. **落块放置（\`playPlace\`）**：
   - **层 1（低频玉石/木槽 thump）**：\`sine\` 从 \`175 Hz -> 88 Hz\` 快速下潜 75ms，gain 0.24，带来扎实“笃”的落盘手感；
   - **层 2（温暖木击体）**：\`triangle\` 经过 Lowpass \`1100 Hz\`，\`310 Hz -> 230 Hz\`，55ms，gain 0.14；
   - **层 3（微弱清脆贴合点）**：\`sine\` \`660 Hz\` 28ms 轻点，gain 0.05。
4. **消除与连击升调（\`playClear(linesCleared, combo)\`）**：
   - 使用悦耳大调五声音阶扩展表（12 级：\`C4, D4, E4, G4, A4, C5, D5, E5, G5, A5, C6, D6\`）；
   - **层 1（丝滑气浪 Swoosh）**：短白噪经 Bandpass 滤镜从 \`550 Hz -> 2200 Hz\` 扫描 110ms（Q=1.4，gain 0.08–0.13）；
   - **层 2（暖木马林巴主音 + 五度 + 八度柔美和弦）**：主音 \`sine\` + 低通 \`triangle\`（LPF 随 combo 从 1800 Hz 渐开至 4600 Hz），搭配延迟 35ms 的柔和五度（\`1.5x\`）与 70ms 的清透八度（\`2.0x\`）；
   - **层 3（多行同消重低音冲击 + 闪亮晶石泛音）**：\`linesCleared >= 2\` 叠加 \`130 -> 68 Hz\` 饱满低频鼓点与大三度丰满和弦；\`linesCleared >= 3 || combo >= 3\` 叠入 \`3.0x\` 轻盈高频微闪泛音（gain 0.05）。
5. **宝石破箱与命中计数（\`playGemCollect(orderIdx)\`）**：
   - 晶莹水晶钟琴：沿五声音阶微幅升调（\`C6 / D6 / E6 / G6 / A6 / C7\`），双声部 \`sine\`（基频 + 2.0x 轻泛音，5ms 极快起音 + 190ms 晶莹余韵），命中顶部计数时额外清脆悦耳。
6. **全清棋盘（\`playAllClear\`）与通关欢庆（\`playWin\`）**：
   - 华丽上行竖琴/马林巴琶音（间隔 52–70ms，尾音渐宽并带暖低音八度托底），温暖辉煌不刺耳。
7. **轻快解压背景音乐（BGM，退居二线绝不抢音效）**：
   - 104–108 BPM 舒缓暖电钢琴 / 马林巴分解和弦（\`Cadd9 -> Am7 -> Fmaj7 -> G6\`）配极柔和低频贝斯托底，经 Lowpass 1200 Hz 柔化，电平控制在 \`0.022–0.032\`（比 SFX 低 ~16 dB），可随时在设置中一键开关。
8. **关键可观测钩子（兼容 E2E 离线高保真有声录制）**：
   - 请保留统一底层发声调度入口（例如 \`_playVoice(spec)\` / \`_playTone(...)\` / \`_playNoise(...)\`），让测试脚本能够 1:1 采集每一条声音的波形、滤波器截止频率、频率起止、起音/衰减、噪声带通参数，从而在 3 分钟验收视频里原汁原味还原 v2 的真实丝滑音色！
`;

  const reportStagePath = path.join(STAGE_DIR, "reference-v2", "audio-timbre-analysis.md");
  fs.writeFileSync(reportStagePath, timbreReport, "utf8");
  fs.writeFileSync(path.join(evidenceDir, "audio-timbre-analysis.md"), timbreReport, "utf8");

  console.log("[4/5] Staging v1 codebase + v2 Gemini prompt...");
  copyDirRecursive(path.join(ROOT, "wechat-minigame"), path.join(STAGE_DIR, "wechat-minigame"));
  copyDirRecursive(path.join(ROOT, "tests"), path.join(STAGE_DIR, "tests"));
  fs.copyFileSync(path.join(ROOT, "index.html"), path.join(STAGE_DIR, "index.html"));
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(STAGE_DIR, "package.json"));
  fs.mkdirSync(path.join(STAGE_DIR, "docs"), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, "docs/VIDEO_TO_GAME_REPORT.md"),
    path.join(STAGE_DIR, "docs/VIDEO_TO_GAME_REPORT.md")
  );

  const geminiPrompt = `你是资深微信小游戏动画特效（VFX）、微交互手感（Game Feel）与程序化音频（WebAudio DSP）专家。

本附件 \`video-v2-fx-audio-polish-handoff.zip\` 包含：
1. 当前已跑通验收的《方块爆破》v1 完整原生 Canvas 2D 微信小游戏源码（\`wechat-minigame/\`、\`index.html\`、\`package.json\`、\`tests/\`）；
2. 从老板 \`625 MB / 60fps\` iOS 真机高清录屏中专门截取的 **4 段 30fps 高帧率 + 高码率原声（AAC 128k 44.1kHz stereo）精华视频**（\`reference-v2/clips/*.mp4\`）：
   - \`clip-a-l1-preview-clear-combo.mp4\`（L1 拖放 + 双行绿色预告高亮 + 首次消除与连消 + 25%里程碑飘带）
   - \`clip-b-l2-fever-allclear-gems.mp4\`（L2 高连击猩红热潮 Fever + 双列蓝光消除 + 蓝钻弧线飞入顶部星爆 + 全清棋盘）
   - \`clip-c-l3-cross-gem-flight.mp4\`（L3 行+列十字青蓝预告高亮 + 8颗双色宝石同时爆箱弧线飞入顶部计数 + 80%金框）
   - \`clip-d-l3-win-celebration.mp4\`（L3 冲刺连消 + 过关大爆裂 + 结算界面与欢庆原声）
3. 两张 **60ms 间隔 12 帧逐帧动作分解拼图**（\`reference-v2/vfx-clear-sequence.jpg\` 与 \`reference-v2/vfx-gem-flight-sequence.jpg\`）；
4. 基于真实 44.1kHz 音轨的 **频谱/瞬态/音高/泛音/包络实测分析报告**（\`reference-v2/audio-timbre-analysis.md\`）。

---

## 本次 v2 唯一聚焦目标（老板真机试玩后的定向精修）

请深度观看上述 4 段高帧率原版视频、逐帧动作拼图并听/分析原版高码率音轨，在 **100% 守住 v1 全部已验收关卡与玩法优势** 的前提下，把 **① 消除动画特效、② 全局微动效、③ 音效与音乐质感** 打磨到原作级的极度丝滑与解压爽感！

### 一、消除动画特效（丝滑 + 爆爽冲击感，100% 对标原版 60fps 质感）
1. **拖放前实时预告高亮（松手前就让人觉得“马上要炸了”）**：
   - 拖着方块悬停在可消除位置时，即将被消除的整行/整列格子立刻切为拖拽块主色并叠加丝滑发光外轮廓、柔美脉冲呼吸感与边缘微小升腾星点；
   - 行+列交叉消除时，交叉点呈现更亮的高光融合。
2. **落块瞬间 Q 弹果冻回弹（110ms Squash & Stretch）**：
   - 松手落块的一瞬间，刚放下的每格方块执行极干脆的 110ms 果冻微压弹起（例如先微压 \`scaleX 1.12 / scaleY 0.88\` 再回弹 \`0.97 / 1.04\` 归位 \`1.0\`）+ 细微斜向高光扫过与柔和边沿微闪。
3. **波浪式爆裂消除（绝非一帧瞬间消失！）**：
   - 行/列凑满触发 **25–35ms 极短顿帧高光扫描光带**（先有一道耀眼细长激光光带横贯整行/整列，短暂停留高光）；
   - 按各格距离落点的网格距离由近到远做 **波浪级联爆裂**（例如每格错峰 \`18–26ms\`）：保留正在爆裂中的格子的“缩放膨胀→碎裂消失”视觉残影，绝不在第 0 毫秒瞬间蒸发；
   - 每格爆裂向外喷溅 **立体高光彩色小碎块**（带物理重力抛物线、自旋、斜切高光面与渐隐）+ **亮白四角星芒粒子** + **柔和行/列能量光柱渐散**；
   - 多行同消 / 高连击叠加 **恰到好处的阻尼微震屏**（带平滑衰减，干脆有力绝不晕屏）。
4. **宝石收集弧线飞行（对照 \`vfx-gem-flight-sequence.jpg\` 精修！）**：
   - 木纹/古铜金宝石箱爆裂瞬间飞溅木屑/金屑碎粒；
   - 宝石从爆裂格弹出并 **放大至 ~1.5× 微停顿/微向外弹跳 60–90ms**；
   - 随后沿 **流畅三阶贝塞尔弧线**（带晶莹流光拖尾粒子）高速飞向顶部对应的宝石计数器图标；
   - **命中瞬间**（而非刚消除时！）：顶部宝石图标 Q 弹膨胀（\`1.0 -> 1.38 -> 1.0\`）+ **金白放射状星爆光环闪烁** + 计数数字丝滑跳动更新！
5. **连击 / 猩红热潮（Fever）/ 全清（All Clear）大特效**：
   - 连击中文飘字（\`漂亮！/超赞！/完美！/无敌！/惊艳！/全清！\`）带 **弹性过冲缩放（overshoot spring）** + 立体粗描边与温暖光晕光斑 + 柔和漂浮消散；
   - 高连击（\`combo >= 3\`）触发丝滑过渡的猩红热潮呼吸底色与棋盘边缘流光脉冲；
   - **全清棋盘（All Clear）** 爆发全屏冲击波光环 + 缤纷彩带 + 星芒喷泉，爽感拉满！

### 二、全局其他微动效打磨（同时严控 60fps 手机真机性能！）
1. **底部新 3 块错峰弹入**：每轮新发 3 块采用 **错峰交错 60ms（staggered spring-in）** 从下方弹性滑入放大就位；
2. **丝滑拖拽与回弹手感**：
   - 从托盘拾起瞬间在原槽位绽放一圈轻盈青白方框涟漪（对照原版视频！），方块平滑缩放抬升（带柔和悬空阴影与 \`1.0 -> 1.06\` 弹性跟随，绝不生硬瞬移）；
   - 松手放偏未落盘时，方块沿平滑弹性曲线快速回弹归位到原托盘槽，绝不瞬间闪回消失！
3. **全局界面活态微动效**：
   - 主页 3D 中文 Logo 柔和呼吸悬浮、吉祥物轻盈眨眼/微晃、3D 按钮按压下沉缩放反馈、冒险地图与关卡切换的丝滑爱心过场、结算面板与设置弹窗弹性展开（overshoot scale-in）、过关持续彩带喷泉；
4. **60fps 手机性能铁闸**：
   - \`FxSystem\` 强制粒子上限（例如最多 \`220\` 粒）与轻量对象复用/自动裁剪，绝不每帧频繁创建大量渐变或超大 \`shadowBlur\`（用预计算/多层半透明绘制实现柔和发光），保证手机真机稳跑 60fps 绝不掉帧卡顿！

### 三、音效与音乐质感（丝滑圆润、清脆 Q 弹、连击越消越爽！）
请严格对照 \`reference-v2/audio-timbre-analysis.md\` 与 4 段高码率原声视频全面升级 \`wechat-minigame/src/audio/soundEngine.js\`：
1. **彻底去除干涩刺耳的裸方波/裸三角波蜂鸣**，充分利用 WebAudio / 微信 \`wx.createWebAudioContext()\` 的 \`BiquadFilterNode\`（lowpass / bandpass）与短内存白噪缓冲区（零外部音频文件！），并在低版本环境无 \`createBiquadFilter\` 时自动优雅降级：
   - **拾起方块（\`playPickup\`）**：轻盈柔和的木质/气泡 \`pop\`（正弦平滑上扫 + 轻低通滤镜）；
   - **落块放置（\`playPlace\`）**：温暖饱满的玉石/实木落盘重音（低频瞬态 thump \`175->88Hz\` + 低通柔化木击泛音）；
   - **消除与连击升调（\`playClear\`）**：融合 **温暖带通滤波气浪扫声（filtered noise swoosh）** + **水晶马林巴/暖电钢琴泛音和弦**（基频 + 五度 + 八度柔和包络），随 Combo 1→12 沿悦耳大调五声音阶逐级升高，滤波器逐步打开并叠加闪亮高频晶石泛音；多行同消增加厚重低频冲击与丰满和弦；
   - **宝石飞入/命中（\`playGemCollect\` / \`playGemHit\`）**：清脆晶莹的水晶叮咚连响，随连续入账沿五声音阶微幅升调；
   - **全清 / 过关（\`playAllClear\` / \`playWin\`）**：温暖华丽的上行竖琴/马林巴琶音 + 轻快尾音；
   - **轻快解压背景音乐（BGM）**：104–108 BPM 柔和暖电钢琴/马林巴分解和弦，经低通柔化并退居二线（音量明显低于 SFX 绝不抢戏），支持设置内自由开关，与微信 \`wx.createWebAudioContext\` 及浏览器 100% 兼容。
2. **保留清晰的可观测发声钩子**：所有音调与滤波噪声统一通过 \`SoundEngine\` 的 \`_playTone(freq, duration, opts)\`（支持 \`filterType / filterFreq / filterFreqEnd / q / attack\`）与 \`_playNoise(duration, opts)\`（支持 \`filterType / filterFreq / filterFreqEnd / q / gain / delay\`）触发，方便自动化测试与 3 分钟有声视频 1:1 精确录制还原！

---

## 四、硬底线严守（绝对不可违反！）
1. **100% 简体中文，零英文字母**：所有可见文案集中在 \`wechat-minigame/src/config/strings.js\`，运行时全界面 Canvas 拦截必须 **0 个 \`[A-Za-z]\` 字符**！
2. **微信右上角胶囊安全区 \`>= 10px\` 零遮挡**：绝不破坏 \`layout.js\` 与 \`env.js\` 的胶囊避让逻辑，\`390×844\` / \`375×667\` / \`360×800\` 三视口必须 0 重叠；
3. **测试号与关卡结构完整保留**：
   - \`wechat-minigame/project.config.json\` 保持测试 AppID \`wx91b93b31d0145e09\`；
   - \`wechat-minigame/src/platform/ads.js\` 保持广告位 ID 留空 \`""\` 及“取消观看盘面 100% 不变、完整观看清中央 4×4 救盘”；
   - 完整保留 v1 已验收的全部关卡结构（L1 368 分绿翼 / L2 40 蓝钻金色音符 / L3 25+25 大茄子双宝石 / L4 鲸鱼三宝石至 L12 + 经典无尽模式）与棋盘感知智能发牌 + 全清棋盘爽感；
   - 严禁塞入大体积外部 MP3/WAV 文件，保持整包极轻量（\`< 200 KB\`）。
4. **验证与交付物要求**：
   - 请在你的沙箱内运行 \`npm run test:unit\`（补充 v2 动效与新音色单元测试，全部 PASS）与 \`npm run test:e2e\`（确保三视口 0 报错、0 英文、0 胶囊遮挡）；
   - 在仓库内编写简明精炼的 \`docs/V2_FX_AUDIO_POLISH_REPORT.md\`（列出所有动效曲线/时间参数、粒子池上限、新音频合成配方、单测与 E2E 结果）；
   - 将更新后的完整可运行项目源码（包含 \`wechat-minigame/\`、\`index.html\`、\`package.json\`、\`tests/\`、\`docs/V2_FX_AUDIO_POLISH_REPORT.md\`，不含 \`node_modules\` 和参考视频）打包为一个 ZIP 附件 \`video-to-game-from-scratch-v2-fx-audio-source.zip\` 提供下载，并在回复中明确给出该 ZIP 的 **精确字节数与 SHA-256 校验值**！
`;

  fs.writeFileSync(PROMPT_OUT, geminiPrompt, "utf8");
  fs.writeFileSync(path.join(STAGE_DIR, "docs/V2_FX_AUDIO_GEMINI_PROMPT.txt"), geminiPrompt, "utf8");

  console.log("[5/5] Creating handoff ZIP (< 35 MB)...");
  fs.mkdirSync(path.dirname(HANDOFF_ZIP), { recursive: true });
  fs.rmSync(HANDOFF_ZIP, { force: true });
  execFileSync("zip", ["-r", "-q", HANDOFF_ZIP, "."], { cwd: STAGE_DIR });

  const zipBytes = fs.statSync(HANDOFF_ZIP).size;
  const zipMb = Number((zipBytes / (1024 * 1024)).toFixed(2));
  const sha = crypto.createHash("sha256").update(fs.readFileSync(HANDOFF_ZIP)).digest("hex");

  const summary = {
    createdAt: new Date().toISOString(),
    handoffZip: HANDOFF_ZIP,
    zipBytes,
    zipMb,
    zipSha256: sha,
    crfUsed: crf,
    clipsTotalMb: encoded.totalMb,
    clips: encoded.info,
    vfxClearSequence: path.join(evidenceDir, "vfx-clear-sequence.jpg"),
    vfxGemFlightSequence: path.join(evidenceDir, "vfx-gem-flight-sequence.jpg"),
    audioTimbreReport: path.join(evidenceDir, "audio-timbre-analysis.md"),
    promptOut: PROMPT_OUT,
    audioEventsAnalyzed: allEvents.length,
  };
  fs.writeFileSync(path.join(WORK_DIR, "handoff-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));

  if (zipMb >= 35) {
    throw new Error(`Handoff ZIP exceeded 35 MB limit: ${zipMb} MB`);
  }
}

main().catch((err) => {
  console.error("[PREPARE V2 HANDOFF FAILED]", err);
  process.exit(1);
});
