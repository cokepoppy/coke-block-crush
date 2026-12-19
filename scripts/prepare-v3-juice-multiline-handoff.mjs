#!/usr/bin/env node
/**
 * Prepare v3 high-fps (60fps) VFX + raw 44.1kHz WAV spectral analysis pack,
 * `docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md`, `docs/V3_JUICE_MULTILINE_GEMINI_PROMPT.txt`,
 * and `< 35 MB` handoff ZIP for Gemini Pro single-round v3 upgrade:
 *   /Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v3-juice-multiline-handoff.zip
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const ROOT = process.cwd();
const SOURCE_MP4 =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const WORK_DIR = "/tmp/v3-juice-multiline-handoff";
const STAGE_DIR = path.join(WORK_DIR, "stage");
const REF_DIR = path.join(STAGE_DIR, "reference-v3");
const CLIPS_DIR = path.join(REF_DIR, "clips-60fps");
const AUDIO_DIR = path.join(REF_DIR, "audio-samples");
const EVIDENCE_DIR = path.join(ROOT, "docs/video-exp-v3-evidence");
const CATALOG_PATH = path.join(ROOT, "docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md");
const PROMPT_PATH = path.join(ROOT, "docs/V3_JUICE_MULTILINE_GEMINI_PROMPT.txt");
const HANDOFF_ZIP =
  "/Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v3-juice-multiline-handoff.zip";

// 3 TRUE 60fps short (6-8s) high-energy close-up clips
const CLIPS_60FPS = [
  {
    name: "clip1-cross-takeover-80pct-60fps.mp4",
    start: 309.8,
    duration: 7.2,
    desc: "L3 十字颜色接管预告 + 十字爆裂光柱与3D碎块四溅 + 超大双色宝石连珠飞入 + 进度80%飘带与金框脉冲",
  },
  {
    name: "clip2-fever-allclear-praise-60fps.mp4",
    start: 150.5,
    duration: 7.5,
    desc: "L2 猩红热潮(Fever)连续多行爆消 + 巨型3D弹跳赞美词 + 全清棋盘炫彩冲击波 + 超大蓝钻星爆飞入",
  },
  {
    name: "clip3-gem-break-flight-60fps.mp4",
    start: 202.2,
    duration: 6.8,
    desc: "木纹宝石箱破箱木屑飞溅 + 1.8x超大立体宝石微停顿旋转弹出 + 贝塞尔弧线流光飞向顶部剧烈Q弹星爆",
  },
];

// 5 focused 2-4s 44.1kHz stereo WAV samples for raw waveform/timbre reference
const AUDIO_SLICES = [
  {
    name: "01-pickup-place-clear-L1.wav",
    start: 40.5,
    duration: 3.5,
    desc: "拾起(00:40.76) -> 落块(00:44.48同类) -> 单行清脆爆消(00:42.26)",
  },
  {
    name: "02-place-thock-combo-L1.wav",
    start: 47.2,
    duration: 3.2,
    desc: "扎实Q弹落块(00:47.49/00:48.69) + 拾起(00:48.37) + 连消升调(00:49.40)",
  },
  {
    name: "03-fever-multiline-allclear-L2.wav",
    start: 153.5,
    duration: 3.8,
    desc: "猩红热潮多行同消连击爬坡(02:33.79 -> 02:35.68) + 全清爆发(02:36.30)",
  },
  {
    name: "04-cross-clear-gems-80pct-L3.wav",
    start: 310.2,
    duration: 3.6,
    desc: "十字多行重击爆裂(05:10.50 / 05:12.10) + 宝石叮咚连弹 + 80%冲刺提示音(05:12.30)",
  },
  {
    name: "05-win-finale-L3.wav",
    start: 334.0,
    duration: 4.0,
    desc: "通关冲刺终结爆裂与明亮大调欢呼乐句(05:34.25 -> 05:36.67)",
  },
];

// ---------- Pure-JS Radix-2 FFT ----------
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
  throw new Error(`No data chunk in ${wavPath}`);
}

function spectralMetrics(mono, sr, startIdx, fftSize) {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const s0 = Math.max(0, Math.min(mono.length - fftSize, startIdx));
  for (let i = 0; i < fftSize; i++) {
    const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    re[i] = (mono[s0 + i] || 0) * win;
  }
  fftRadix2(re, im);
  const half = fftSize >> 1;
  const binHz = sr / fftSize;

  let totalE = 1e-12;
  let centNum = 0;
  let hfE = 1e-12;
  let hfCentNum = 0;
  let peakK = 1;
  let peakM = 0;
  const kLo = Math.max(1, Math.floor(120 / binHz));
  const kHi = Math.min(half - 1, Math.floor(5000 / binHz));
  const kHf = Math.floor(1500 / binHz);

  for (let k = 1; k < half; k++) {
    const m = Math.hypot(re[k], im[k]);
    const e = m * m;
    const f = k * binHz;
    totalE += e;
    centNum += f * e;
    if (k >= kHf) {
      hfE += e;
      hfCentNum += f * e;
    }
    if (k >= kLo && k <= kHi && m > peakM) {
      peakM = m;
      peakK = k;
    }
  }

  return {
    f0Hz: Math.round(peakK * binHz),
    centroidHz: Math.round(centNum / totalE),
    hfCentroidHz: Math.round(hfCentNum / hfE),
  };
}

function measureExactEvent(mono, sr, targetSec) {
  const iLo = Math.max(0, Math.floor((targetSec - 0.12) * sr));
  const iHi = Math.min(mono.length, Math.floor((targetSec + 0.12) * sr));
  const win = Math.floor(sr * 0.002); // 2ms RMS
  const hop = Math.floor(sr * 0.0005); // 0.5ms step
  let bestI = iLo;
  let bestR = 0;
  const env = [];
  for (let i = iLo; i < iHi - win; i += hop) {
    let s = 0;
    for (let j = 0; j < win; j++) s += mono[i + j] * mono[i + j];
    const r = Math.sqrt(s / win);
    env.push({ i, r });
    if (r > bestR) {
      bestR = r;
      bestI = i;
    }
  }
  const pkPos = env.findIndex((e) => e.i === bestI);
  let stPos = pkPos;
  while (stPos > 0 && env[stPos].r > bestR * 0.14) stPos--;
  const attackMs = Number(Math.max(1.0, (pkPos - stPos) * 0.5).toFixed(1));

  // Decay to -18dB (0.125 * peak)
  let decayMs = 20;
  for (let ms = 4; ms <= 880; ms += 4) {
    const idx = bestI + Math.floor((ms * sr) / 1000);
    if (idx + win >= mono.length) break;
    let s = 0;
    for (let j = 0; j < win; j++) s += mono[idx + j] * mono[idx + j];
    const r = Math.sqrt(s / win);
    if (r >= bestR * 0.125) decayMs = ms;
  }

  const onset = spectralMetrics(mono, sr, env[stPos].i, 512);
  const body = spectralMetrics(mono, sr, bestI, 2048);
  const tAbs = bestI / sr;
  const mm = Math.floor(tAbs / 60);
  const ss = (tAbs % 60).toFixed(2).padStart(5, "0");

  return {
    timestamp: `${String(mm).padStart(2, "0")}:${ss}`,
    tAbs: Number(tAbs.toFixed(2)),
    peakDb: Number((20 * Math.log10(Math.max(1e-6, bestR))).toFixed(1)),
    attackMs,
    decayMs,
    f0Hz: body.f0Hz,
    bodyCentroidHz: body.centroidHz,
    onsetCentroidHz: onset.centroidHz,
    hfCentroidHz: onset.hfCentroidHz,
  };
}

function encode60fpsClips(crf) {
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  let totalBytes = 0;
  const info = [];
  for (const clip of CLIPS_60FPS) {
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
        "fps=60,scale=480:1044:flags=lanczos",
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

async function buildMicroMontage({ startSec, intervalMs, count, title, subtitle, outPath }) {
  const tmpFrames = path.join(WORK_DIR, "micro-" + path.basename(outPath, ".jpg"));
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
        "scale=280:-2",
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
  const gap = 8;
  const pad = 16;
  const headerH = 64;
  const labelH = 24;
  const canvasW = pad * 2 + cols * cellW + (cols - 1) * gap;
  const canvasH = pad * 2 + headerH + rows * (cellH + labelH) + (rows - 1) * gap;

  const composites = [
    {
      input: Buffer.from(
        `<svg width="${canvasW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${canvasW}" height="${headerH}" fill="#0f172a"/>
          <text x="${pad}" y="27" fill="#f8fafc" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="20" font-weight="700">${title}</text>
          <text x="${pad}" y="50" fill="#94a3b8" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="13">${subtitle}</text>
        </svg>`
      ),
      left: 0,
      top: pad / 2,
    },
  ];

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
          <text x="8" y="17" fill="#38bdf8" font-family="Menlo, Monaco, monospace" font-size="12" font-weight="700">#${String(i + 1).padStart(2, "0")} +${item.offsetMs}ms</text>
          <text x="${cellW - 8}" y="17" text-anchor="end" fill="#cbd5e1" font-family="Menlo, Monaco, monospace" font-size="11">${String(mm).padStart(2, "0")}:${ss}</text>
        </svg>`
      ),
      left: x,
      top: y + cellH,
    });
  }

  await sharp({
    create: { width: canvasW, height: canvasH, channels: 3, background: { r: 15, g: 23, b: 42 } },
  })
    .composite(composites)
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outPath);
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
    throw new Error(`Original 60fps recording missing: ${SOURCE_MP4}`);
  }

  fs.rmSync(WORK_DIR, { recursive: true, force: true });
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  console.log("[1/6] Encoding 3 TRUE 60fps (480x1044, AAC 128k 44.1kHz stereo) close-up clips...");
  let crf = 20;
  let encoded = encode60fpsClips(crf);
  console.log(`  CRF ${crf} => ${encoded.totalMb} MB`);
  while (encoded.totalMb > 18.0 && crf < 28) {
    crf += 2;
    encoded = encode60fpsClips(crf);
    console.log(`  Re-encoded CRF ${crf} => ${encoded.totalMb} MB`);
  }
  console.log("  60fps clips:", encoded.info.map((c) => `${c.name} (${c.mb} MB)`).join(", "));

  console.log("[2/6] Extracting 5 raw 44.1kHz stereo WAV audio slices + full-track DSP measurement...");
  const sliceInfo = [];
  for (const sl of AUDIO_SLICES) {
    const wavOut = path.join(AUDIO_DIR, sl.name);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        sl.start.toFixed(2),
        "-t",
        sl.duration.toFixed(2),
        "-i",
        SOURCE_MP4,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "44100",
        "-ac",
        "2",
        wavOut,
      ],
      { stdio: "ignore" }
    );
    const sz = fs.statSync(wavOut).size;
    sliceInfo.push({ ...sl, bytes: sz, kb: Math.round(sz / 1024) });
  }

  // Decode full audio mono 44.1kHz for exact 10-category DSP measurements
  const fullWav = path.join(WORK_DIR, "full_44k_mono.wav");
  execFileSync(
    "ffmpeg",
    ["-y", "-i", SOURCE_MP4, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "1", fullWav],
    { stdio: "ignore" }
  );
  const { sampleRate, mono } = readMonoWavFloat(fullWav);

  const sfxMeasurements = {
    pickup: measureExactEvent(mono, sampleRate, 40.76),
    place: measureExactEvent(mono, sampleRate, 44.48),
    singleClear: measureExactEvent(mono, sampleRate, 42.26),
    comboClear: measureExactEvent(mono, sampleRate, 49.40),
    multiLineClear: measureExactEvent(mono, sampleRate, 310.50),
    feverCombo1: measureExactEvent(mono, sampleRate, 153.79),
    feverCombo2: measureExactEvent(mono, sampleRate, 155.68),
    allClear: measureExactEvent(mono, sampleRate, 156.30),
    gemBreakCascade: measureExactEvent(mono, sampleRate, 204.01),
    milestone80: measureExactEvent(mono, sampleRate, 312.30),
    winFinale: measureExactEvent(mono, sampleRate, 336.67),
    deadlockFail: measureExactEvent(mono, sampleRate, 266.45),
  };

  fs.writeFileSync(
    path.join(REF_DIR, "audio-spectral-data.json"),
    JSON.stringify({ sampleRate, source: path.basename(SOURCE_MP4), measurements: sfxMeasurements }, null, 2) + "\n"
  );

  console.log("[3/6] Building 33ms × 12-frame high-speed micro-timeline VFX montage...");
  const microMontage = path.join(REF_DIR, "vfx-v3-shatter-60fps-frames.jpg");
  await buildMicroMontage({
    startSec: 311.92,
    intervalMs: 40,
    count: 12,
    title: "原版 60fps 十字变色接管 → 顿帧光柱爆裂 → 超大宝石与 80% 冲刺（40ms × 12 帧）",
    subtitle: "05:11.92–05:12.36 · 逐帧观察：颜色接管高亮 → 40ms顿帧闪白 → 十字能量扫光 + 立体斜切碎块四溅 + 顶部星爆 + 进度80%飘带",
    outPath: microMontage,
  });
  fs.copyFileSync(microMontage, path.join(EVIDENCE_DIR, "vfx-v3-shatter-60fps-frames.jpg"));

  console.log("[4/6] Generating docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md (14 Animations + 10 SFX)...");
  const m = sfxMeasurements;
  const catalogMd = `# 《方块爆破》v3 原作全量动画与音效对照清单表（Original FX & Audio Catalog）

> **唯一事实来源**：老板 iOS 60fps 真机高清录屏 \`ScreenRecording_12-19-2026 15-59-52_1.mp4\`（\`1206×2622\`, \`60fps\`, \`AAC 44.1kHz stereo\`, \`346.49s\`）。
> **使用说明**：本清单先由本机 \`ffmpeg\` + 44.1kHz FFT 实测提取原版 14 项核心动画与 10 项核心音效指纹；请 Gemini 在 v3 代码升级完成后**逐条回填「v3 实现文件」「关键参数/配方」与「自检状态」**并随源码 ZIP 一并交付！

---

## 一、原作全量动画特效清单（14 项核心动效）

| # | 动画特效项 | 原视频时间戳 | 原版 60fps 视觉行为与质感特征 | v3 升级硬目标 | v3 实现文件 | 关键参数 / 配方（待回填） | 自检状态 |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| A01 | **主页 Logo 弹性呼吸 + 按钮光泽微动效** | \`00:01\`–\`00:03\` | 主标立体彩块轻微呼吸上下悬浮，橙金冒险/翠绿经典 3D 按钮带周期性斜向高光扫过与按压 Q 弹下沉 | 保持优雅 60fps 呼吸曲线 + 按钮高光扫掠 + 吉祥物灵动微表情 | \`待回填\` | \`待回填\` | ⬜ |
| A02 | **冒险章节页插画/解锁进场与爱心转场** | \`00:04\`–\`00:13\` | 肖像画框与进度环弹性入场、绿色「第 N 关」按钮光泽呼吸、蓝色大爱心缩放遮罩转场 | 丝滑进场过冲曲线 + 爱心无缝遮罩，零英文字母 | \`待回填\` | \`待回填\` | ⬜ |
| A03 | **底部 3 块发牌弹入动效（中大块主力）** | \`00:18\` / \`00:40\` / \`05:12\` | 每次补发 3 块为中大主力块（\`2×2/2×3/3×3/1×4/1×5/L/T\`，全视频 **0 块 \`1×1\`**），错峰 50–65ms 弹性滑入放大就位 | 配合 v3 无 \`1×1\` 大块发牌池，更利落的错峰过冲弹入 | \`待回填\` | \`待回填\` | ⬜ |
| A04 | **拾起方块缩放浮起 + 投影 + 幽灵预览** | \`00:40.7\` / \`04:40.0\` | 按下瞬间槽位绽放青白方框涟漪，方块平滑放大至 1:1 格宽并上浮防手指遮挡、下方软阴影 + 棋盘落点半透明幽灵预览；放偏 190ms 弹簧回弹 | 跟手零卡顿、青白涟漪更 crisp、回弹利落 | \`待回填\` | \`待回填\` | ⬜ |
| A05 | **消除预告整行/整列颜色接管（Color Takeover）** | \`05:11.92\`–\`05:12.00\` | 悬停可消位置时，整行/整列**所有既有方块瞬间切换为拖拽块主色**并整体高亮呼吸脉动，外缘发光丝带包裹，行+列交叉格白金爆亮 | 做透整行/整列完整变色接管 + 交叉格白金十字爆亮，松手前就爽感拉满 | \`待回填\` | \`待回填\` | ⬜ |
| A06 | **落块瞬间果冻挤压回弹 + 落块闪光** | \`00:44.5\` / \`00:48.7\` | 刚落下格子执行干脆 100–120ms 果冻挤压→回弹→归位 + 斜向亮白高光扫过与轻边沿尘光 | 增强果冻Q弹辨识度与瞬间高亮贴合闪光 | \`待回填\` | \`待回填\` | ⬜ |
| A07 | **核心消除爆裂动画（最关键！）** | \`00:42.2\` / \`05:12.10\`–\`05:12.32\` | **35–45ms 干脆顿帧闪白** → 耀眼横/竖能量冲击光柱扫过 → **每格炸裂成 4~6 块带体积感斜切高光的立体彩色方块碎片（高初速度 180–420px/s 向外炸飞 + 抛物线重力坠落 + 高速自旋渐隐）+ 强四角星芒火花 + 彩雾微光** | 彻底告别软绵绵缩成小圆点！必须做出高初速、带体积感斜切高光的立体碎块炸飞四溅（同时严控粒子上限 <= 260 与零 \`shadowBlur\` 稳 60fps） | \`待回填\` | \`待回填\` | ⬜ |
| A08 | **多行/十字同消超级爆发（2/3/4 行+）** | \`02:35.7\` / \`02:36.4\` / \`05:12.20\` | 横竖交叉超级能量冲击波 + 多层扩散光环 + **立体弹跳中文大赞美词**（\`漂亮！/太棒了！/完美！/不可思议！/无敌！/超神！\` 强过冲弹跳、双层厚描边、微倾斜与斜向高光扫过）+ 大号 \`+分数\` 弹出 + 利落阻尼震屏 | 2/3/4 行同消分级递增爆发力，大赞美词与 \`+分数\` 冲击力拉满 | \`待回填\` | \`待回填\` | ⬜ |
| A09 | **大号立体宝石破箱喷涌与飞入星爆** | \`03:24.0\`–\`03:24.5\` / \`05:12.2\`–\`05:12.8\` | 破箱木屑/古铜金屑爆散 → 宝石弹出放大至 **1.7×~1.9× 超大晶莹多面体立体态** 微停顿带闪光微旋（80–110ms）→ 成串三阶贝塞尔流光弧线高速飞向顶部 → 命中瞬间顶部图标剧烈 Q 弹（\`1.0→1.45→1.0\`）+ 金白 8~12 射线星芒炸开 + 数字跳动 | 宝石视觉尺寸从 v2 的 1.5× 升级到 **1.75×~1.9× 超大晶莹切面态**，多颗连珠入账视觉极度过瘾 | \`待回填\` | \`待回填\` | ⬜ |
| A10 | **进度冲刺横幅动效（纯中文 \`进度 80%！\`）** | \`05:12.20\`–\`05:12.85\` | 原版 80% 时弹出红金丝带徽章 \`80%Done\` + 棋盘外框持续耀眼金光脉冲（我方**严禁英文**，100% 改为纯中文 **\`进度 80%！\`** 冲刺飘带 + 金色星尘流光框） | 达 25%/50%/80% 触发纯中文冲刺丝带（80% 特别强化为红金华丽冲刺带 + 棋盘金框脉动，0 英文） | \`待回填\` | \`待回填\` | ⬜ |
| A11 | **高连击猩红热潮（Fever）沉浸氛围** | \`02:30.9\`–\`02:46.5\` | 连击 \`>= 3\` 背景丝滑切入深红/绯红热焰渐变呼吸 + 棋盘外框红金流光脉冲 + 棋盘格子热潮微光 + 底部边缘上升热浪星尘 | 增强热潮背景氛围层次、棋盘热光呼吸与底部热浪微粒 | \`待回填\` | \`待回填\` | ⬜ |
| A12 | **全清棋盘（All Clear）终极爽感爆发** | \`02:36.3\`–\`02:36.8\` | 全屏双层金青扩散光环冲击波 + 棋盘瞬时炫彩高光闪耀 + 缤纷礼花彩带喷泉 + 超级大字 \`全清！\` + 额外巨额加分弹跳（\`+300\`） | 做到一眼炸裂的终极全清高潮体验 | \`待回填\` | \`待回填\` | ⬜ |
| A13 | **通关庆祝动效** | \`01:17\`–\`01:21\` / \`02:48\` / \`05:36.8\`–\`05:38.0\` | 最后一步通关爆发巨型宝石/彩带礼花雨 + 进度条丝滑冲满 + 结算卡片、得分环、连胜徽章与「下一关」按钮弹性展开 | 持续彩带雨 + 结算元素错峰弹性展开 | \`待回填\` | \`待回填\` | ⬜ |
| A14 | **死局倒计时 & 激励救盘清中央 4×4 爆破** | \`04:21\`–\`04:24\` / \`04:28\` | 5 秒翠绿圆环平滑倒计时 + 「看视频复活」脉动呼吸按钮；取消观看盘面 100% 不变；完整观看后中央 4×4（16 格）触发震屏爆破清理并派发高爽多消救盘三块 | 死局倒计时圆环丝滑 + 复活瞬间中央 4×4 强爆破冲击特效 | \`待回填\` | \`待回填\` | ⬜ |

---

## 二、原作全量音效清单与 44.1kHz 实测频谱指纹（10 大类音效）

> **核心诊断（为什么 v2 仍“偏闷、偏软”）**：v2 全局母线使用了 \`Lowpass 5200 Hz\` 且白噪被二次粉化柔化、起音 \`8–15 ms\`，导致清脆的高频爆裂瞬态（\`2–5 ms\` crisp crack/pop 与 \`6.5–10 kHz\` 晶莹空气泛音）被严重削平！
> **v3 声学升级方针**：将母线低通上限提升至透亮不刺耳的 **\`9500–11000 Hz\`**（配合温和软削波保护防破音），为每次操作注入 **2–5ms 爽脆瞬态（crisp transient crack/pop）+ 扎实 Q 弹低频 punch + 透亮饱满的水晶/马林巴多声部和弦 + 高频 shimmer 泛音**！

| # | 音效类别 | 原视频时间戳 | 实测起音 Attack | 实测主频 F0 | 实测高频亮度质心 (HF >1.5k) | 实测衰减包络 (-18dB) | v3 透亮爽脆合成配方目标 | v3 实现方法 / 参数（待回填） | 自检状态 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- | :---: |
| S01 | **拾起方块（\`playPickup\`）** | \`${m.pickup.timestamp}\` | \`${m.pickup.attackMs} ms\` (目标 \`< 3 ms\`) | \`${m.pickup.f0Hz} Hz\` | \`${m.pickup.hfCentroidHz} Hz\` | 极短脆弹（主体 ~35–70 ms） | 清脆明亮木质/气泡 click-pop：\`< 3ms\` 起音 + 极短高通脆响瞬态（\`3200→5800 Hz\`, 12ms）+ 明亮上滑 \`420→780 Hz\` | \`待回填\` | ⬜ |
| S02 | **落块放置（\`playPlace\`）** | \`${m.place.timestamp}\` | \`2–4 ms\` 触击 + \`${m.place.attackMs} ms\` 共振峰 | \`${m.place.f0Hz} Hz\` (低频 body \`502 Hz\`) | \`${m.place.hfCentroidHz} Hz\` | 扎实 Q 弹（75–120 ms） | 扎实低中频 thock（\`190→78 Hz\` punch）+ 脆木击（\`540→360 Hz\`）+ 极短 \`2.5ms\` 贴合脆点（\`2400 Hz\` click） | \`待回填\` | ⬜ |
| S03 | **单行消除（\`playClear(1, c)\`）** | \`${m.singleClear.timestamp}\` | \`${m.singleClear.attackMs} ms\` | \`${m.singleClear.f0Hz} Hz\` (G4) | \`${m.singleClear.hfCentroidHz} Hz\` | 饱满明亮（240–420 ms） | **爽脆爆裂核心！**① 2–4ms 高频“咔嚓/爆珠”瞬态（HPF/BPF \`2800→7800 Hz\` 脆噪 + 极短高频 ping）；② 明亮气浪扫声（BPF \`900→4800 Hz\`）；③ 饱满水晶/马林巴主和弦（亮度开至 \`6500–9000 Hz\`，绝不发闷） | \`待回填\` | ⬜ |
| S04 | **多行同消（\`playClear(2~4+, c)\`）** | \`${m.multiLineClear.timestamp}\` | \`${m.multiLineClear.attackMs} ms\` | \`${m.multiLineClear.f0Hz} Hz\` → \`${m.comboClear.f0Hz} Hz\` | \`${m.multiLineClear.hfCentroidHz} Hz\` | 宽广震撼（350–650 ms） | 叠加扎实低频重击 punch（\`150→58 Hz\`）+ 更宽更亮的大三/大九和弦爆开（1.0× / 1.25× / 1.5× / 2.0× / 2.25×）+ 闪亮高频晶石碎裂 shimmer（\`4500–9200 Hz\`） | \`待回填\` | ⬜ |
| S05 | **连击递增音阶（Combo 1→15+）** | \`${m.feverCombo1.timestamp}\` → \`${m.feverCombo2.timestamp}\` | \`${m.feverCombo2.attackMs} ms\` | \`${m.feverCombo1.f0Hz} Hz\` → \`${m.feverCombo2.f0Hz} Hz\` → \`${m.allClear.f0Hz} Hz\` | \`${m.feverCombo1.hfCentroidHz} Hz\` | 随连击递增余韵与亮度 | 15+ 级极悦耳大调五声/自然大调升调阶梯（\`C4→A6\`），每级同步提升 LPF 亮度至 \`9800 Hz\` 并递增晶莹水晶铃音泛音层（越消越亮越上头！） | \`待回填\` | ⬜ |
| S06 | **宝石破箱与连珠命中（\`playGemCollect\` / \`playGemHit\`）** | \`${m.gemBreakCascade.timestamp}\` | \`${m.gemBreakCascade.attackMs} ms\` | \`${m.gemBreakCascade.f0Hz} Hz\` + 高频叮咚 \`1046–2637 Hz\` | \`${m.gemBreakCascade.hfCentroidHz} Hz\` | 晶莹连弹（180–360 ms） | 破箱瞬间清脆木裂脆响（BPF \`1600→4200 Hz\` 24ms）+ 命中顶部瞬间晶莹高频水晶叮咚（基频 + 2.0× + 3.0× 闪烁泛音，随连续入账沿音阶高速升调连弹） | \`待回填\` | ⬜ |
| S07 | **进度 80% 冲刺提示音（\`playMilestone\`）** | \`${m.milestone80.timestamp}\` | \`${m.milestone80.attackMs} ms\` | \`${m.milestone80.f0Hz} Hz\` → 高音上扬 | \`${m.milestone80.hfCentroidHz} Hz\` | 利落上扬（220–320 ms） | 短促上扬激励双音/三音亮铃（\`E5→G#5→B5\` 或 \`G5→C6\`），清亮提气 | \`待回填\` | ⬜ |
| S08 | **全清棋盘终极爆爽音效（\`playAllClear\`）** | \`${m.allClear.timestamp}\` | \`${m.allClear.attackMs} ms\` | \`${m.allClear.f0Hz} Hz\` (C6 峰) | \`${m.allClear.hfCentroidHz} Hz\` | 辉煌扩散（650–900 ms） | 低频礼炮冲击 punch（\`135→48 Hz\`）+ 闪亮高速上行水晶琶音（间隔 38–48ms 直冲 \`C7\`）+ 欢呼空气高频泛音尾响 | \`待回填\` | ⬜ |
| S09 | **通关胜利欢呼旋律（\`playWin\`）** | \`${m.winFinale.timestamp}\` | \`${m.winFinale.attackMs} ms\` | \`${m.winFinale.f0Hz} Hz\` (F5→G5→C6 华丽上行) | \`${m.winFinale.hfCentroidHz} Hz\` | 华丽悠扬（750–1100 ms） | 明亮华丽大调胜利短乐句（\`F5→G5→A5→C6→F6\` 双声部水晶+马林巴和弦 + 轻脆彩带沙沙声） | \`待回填\` | ⬜ |
| S10 | **死局警告 / 复活爆破 + 轻快 BGM** | \`${m.deadlockFail.timestamp}\` | \`${m.deadlockFail.attackMs} ms\` | \`${m.deadlockFail.f0Hz} Hz\` 下行提醒 | \`${m.deadlockFail.hfCentroidHz} Hz\` | 紧迫清晰 + 复活爆发 | 死局下行提示 + 复活清中央 4×4 震撼爆破（\`playReviveBlast\`：重低音冲击 + 脆裂爆散 + 上扬续命和弦）+ 轻快柔和绝不抢戏的可开关 BGM（低于 SFX ~16dB） | \`待回填\` | ⬜ |

---

## 三、发牌池与「多行同消」智能爽感发牌升级契约（老板 v3 核心意见）

1. **禁绝泛滥 \`1×1\` 单格碎块**：
   - 从常规发牌池中**彻底移除 \`dot1\`（\`1×1\`）**！常规 L1–L12 与经典模式默认 **\`0%\` 出现 \`1×1\`**（仅允许在极端保底死局挽救分支以 \`< 2%\` 概率兜底，最好全程 \`0%\`）；
   - 同时大幅压低 \`1×2 / 2×1\`（\`h2 / v2\`）权重与配比（控制在 **\`<= 8%\`**），绝不用小碎点凑单行！
2. **中大块（3~9 格）成为绝对主力**：
   - 开放并提高主力中大块占比：**\`2×2\`、\`2×3\`、\`3×2\`、\`3×3\`、\`1×4\`、\`4×1\`、\`1×5\`、\`5×1\`、各类 \`L/J/T/Z/S\`（3~5 格）与大 \`L\`（5 格）**，在蜜月期与进阶期均能流畅放出饱满大气的块型（平均方块格数目标 **\`>= 3.8\` 格**）；
3. **升级「多行/多列同消」棋盘感知发牌引擎（Multi-Line Sweep Smart Dealer）**：
   - 实时扫描 8×8 棋盘残缺空洞、近满行/列（5~7 格）与横竖十字交汇位；
   - 优先通过 **3 步序贯前瞻搜索** 组合出一手能 **同时消掉 2 行、3 行、或横竖十字同消 2~4 条线** 的 3 块中大块组合（大幅提升 \`multiLineBonus\`、新增 \`crossClearBonus\` 与 2~3 步铺垫连爆加权）；
   - 玩家放下一个大块时频繁触发“刷刷刷”同时炸掉 2~4 条线甚至直接全清棋盘，同时中后期平滑过渡到真实策略博弈与真实空间死局 → 激励视频清 4×4 救盘闭环！
`;

  fs.writeFileSync(CATALOG_PATH, catalogMd, "utf8");
  fs.writeFileSync(path.join(EVIDENCE_DIR, "V3_ORIGINAL_FX_AUDIO_CATALOG.md"), catalogMd, "utf8");

  console.log("[5/6] Staging v2 codebase, catalog, and writing Gemini v3 prompt...");
  copyDirRecursive(path.join(ROOT, "wechat-minigame"), path.join(STAGE_DIR, "wechat-minigame"));
  copyDirRecursive(path.join(ROOT, "tests"), path.join(STAGE_DIR, "tests"));
  fs.copyFileSync(path.join(ROOT, "index.html"), path.join(STAGE_DIR, "index.html"));
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(STAGE_DIR, "package.json"));
  fs.mkdirSync(path.join(STAGE_DIR, "docs"), { recursive: true });
  fs.copyFileSync(CATALOG_PATH, path.join(STAGE_DIR, "docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md"));
  fs.copyFileSync(
    path.join(ROOT, "docs/V2_FX_AUDIO_POLISH_REPORT.md"),
    path.join(STAGE_DIR, "docs/V2_FX_AUDIO_POLISH_REPORT.md")
  );

  const geminiPrompt = `你是顶级微信小游戏打击感动画特效（Juice / VFX）、程序化音效（WebAudio DSP）与棋盘消除算法（Smart Multi-Line Dealer）专家。

本附件 \`video-v3-juice-multiline-handoff.zip\` 包含：
1. 当前已验收的《方块爆破》v2 完整可运行原生 Canvas 2D 微信小游戏源码（\`wechat-minigame/\`、\`index.html\`、\`package.json\`、\`tests/\`）；
2. **《原作全量动画与音效清单表》草稿 \`docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md\`**（基于原版 60fps iOS 真机录屏 \`1206×2622 @ 60fps, AAC 44.1kHz stereo\` 逐项提取的 **14 项核心动画特效 + 10 大类音效实测起音/主频/高频亮度质心/包络指纹**）；
3. **3 段真正 60fps 高能特写视频**（\`reference-v3/clips-60fps/*.mp4\`，每段 6.8–7.5s，\`480×1044 @ 60fps\` + \`AAC 128k 44.1kHz stereo\`）：
   - \`clip1-cross-takeover-80pct-60fps.mp4\`（十字颜色接管预告 + 十字爆裂光柱与3D碎块四溅 + 超大双色宝石连珠飞入 + 80% 冲刺飘带与金框脉冲）
   - \`clip2-fever-allclear-praise-60fps.mp4\`（猩红热潮多行爆消 + 巨型 3D 过冲赞美词 + 全清冲击波 + 超大蓝钻星爆）
   - \`clip3-gem-break-flight-60fps.mp4\`（破箱木屑 + 1.8× 超大立体宝石弹出微停顿旋转 + 弧线流光命中顶部剧烈星爆）
4. **40ms × 12 帧高速分解图**（\`reference-v3/vfx-v3-shatter-60fps-frames.jpg\`）+ **5 段 44.1kHz 原始无损 WAV 音效切片**（\`reference-v3/audio-samples/*.wav\`）与 **实测频谱 JSON**（\`reference-v3/audio-spectral-data.json\`）。

---

## 老板 v2 真机试玩后的第三轮核心痛点与 v3 两大硬核升级目标

老板试玩 v2 后给出非常精准的两条核心意见：
1. **“动画和音效还要继续往原作爽感拉齐，目前消除还偏闷偏软，不够爽脆爆裂！”**
2. **“发牌里 \`1×1\` 单格碎块太多了！要把单格块压下去甚至几乎去掉，多给中大块，并且智能配合棋盘让玩家经常一手放下大块就能同时消掉 2 行、3 行甚至十字多行！”**

请据此完成以下 **升级 A** 与 **升级 B**（100% 保留 v2 已验收的关卡、全中文、胶囊避让与测试号结构）：

### 升级 A：逐条拉齐《原作全量动画与音效清单表》（14 项动画 + 10 类音效，彻底治愈“偏闷偏软”！）

1. **视觉爽脆爆裂感全面进化（对照清单 A01–A14，重点攻克 A05 / A07 / A08 / A09 / A10 / A12）**：
   - **A05 整行/整列颜色接管预告（Color Takeover）**：拖块悬停到可消位置时，整行/整列**所有已有方块瞬间切换为拖拽块主色**并叠加高能发光脉冲边框，行+列交叉格爆出耀眼白金十字星芒；
   - **A07 核心消除爆裂动画（最关键！）**：干脆利落的 **35–45ms 顿帧闪白** → 整行/整列耀眼能量冲击扫光（白芯 + 炫彩外晕）→ **每一格炸裂成 4~6 块带体积感斜切高光的立体彩色方块碎片（高初速度 180–420 px/s 向外炸飞 + 重力抛物线坠落 + 高速自旋渐隐）+ 强四角星芒火花 + 彩雾微光**，绝不是软绵绵缩成小圆点！
   - **A08 多行/十字同消超级爆发（2/3/4 行+）**：横竖交叉冲击波 + 多层扩散光环 + **巨型立体过冲弹跳中文大赞美词**（\`漂亮！/太棒了！/完美！/不可思议！/无敌！/超神！\`，双层粗描边 + 微倾斜 + 斜向高光扫过）+ 大号 \`+分数\` 弹跳 + 干脆阻尼震屏；
   - **A09 超大晶莹立体宝石破箱喷涌与飞入星爆**：破箱木屑/古铜金屑爆散 → 宝石弹出放大至 **\`1.75×~1.9×\` 超大晶莹多面体立体态** 微停顿闪光微旋（85–110ms）→ 成串三阶贝塞尔流光弧线飞向顶部 → 命中瞬间顶部图标剧烈 Q 弹（\`1.0→1.45→1.0\`）+ 10 射线金白星芒炸开 + 数字跳动；
   - **A10 纯中文 \`进度 80%！\` 冲刺飘带**：对照原版 \`80%Done\` 红金丝带与棋盘金框脉冲，做成 **100% 简体中文 \`进度 80%！\`**（以及 \`进度 25%！\` / \`进度 50%！\`），绝不出现任何英文字母！
   - **A11–A14**：强化猩红热潮（Fever）背景红焰渐变与底部热浪星尘、全清棋盘（All Clear）双层冲击波+炫彩礼花喷泉+超级 \`全清！\`、通关持续礼花雨、死局倒计时与激励复活清中央 4×4 震撼爆破特效；
   - **60fps 手机性能铁闸**：严格控制 \`MAX_PARTICLES <= 260\`，**零 \`shadowBlur\`**，零每格每帧 \`createLinearGradient\` 分配，保证移动端丝滑 60fps！

2. **程序化音频彻底去闷变爽脆（对照清单 S01–S10 重构 \`wechat-minigame/src/audio/soundEngine.js\`）**：
   - **打破 5200Hz 闷壳**：母线低通上限提升至透亮不刺耳的 **\`9500–11000 Hz\`**（默认 \`10200 Hz\`, Q=0.65，并可选温和软削波防破音），内存中预生成 **双噪声缓冲**：① 原始清脆白噪（crisp white noise，专供 2–5ms 爆裂脆响与晶石碎裂）；② 柔化粉噪（专供气浪 swoosh）；
   - **S01 拾起（\`playPickup\`）**：起音 \`< 3ms\`，极短高频脆弹 click-pop + 清亮木质气泡上滑；
   - **S02 落块（\`playPlace\`）**：扎实饱满低中频 thock（\`190→78Hz\`）+ 脆木击 + \`2.5ms\` 清脆落槽贴合 click；
   - **S03 单行消除（\`playClear(1, combo)\`）**：**① 2–5ms 爽脆“咔嚓/爆珠”高频瞬态（HPF/BPF 2600→7800Hz 脆噪 + 极短高亮 ping）** + **② 明亮气浪扫声（BPF 900→4800Hz）** + **③ 饱满透亮水晶/马林巴主和弦（LPF 亮度直冲 6500–9000Hz，绝不发闷）**；
   - **S04 多行同消（\`playClear(2~4+, combo)\`）**：叠加扎实低频重击 punch（\`150→58Hz\`）+ 更宽更亮的大三/大九和弦爆开 + 高频晶石碎裂 shimmer 泛音（\`4500–9200Hz\`）；
   - **S05 连击递增音阶（Combo 1→15+）**：扩展至 **15 级**悦耳升调音阶（\`C4 → A6\`），每级连击不仅升调，还逐级抬高 LPF 亮度至 \`9800Hz\` 并叠入清脆高频水晶铃音，越消越爽越上头；
   - **S06 宝石破箱与连珠命中**：破箱木裂脆响 + 命中顶部瞬间高频晶莹水晶叮咚连响（随连续入账沿音阶高速升调连弹）；
   - **S07–S10**：进度 80% 冲刺上扬亮双音、全清终极礼炮低频 + 高速水晶琶音冲顶 + 欢呼空气尾响、通关华丽大调胜利短乐句、死局警告 + **复活清中央 4×4 震撼爆破音效 \`playReviveBlast()\`** + 轻快柔和绝不抢戏的可开关 BGM；
   - **保留完整可观测发声钩子**：继续统一经 \`_playTone(freq, duration, opts)\` 与 \`_playNoise(duration, opts)\`（支持 \`noiseKind: 'crisp' | 'soft'\`、\`filterType / filterFreq / filterFreqEnd / q / attack / gain / delay\`）调度，确保单元测试与 3 分钟有声 E2E 离线 DSP 合成器 1:1 精确复现 v3 透亮爽脆音色！

---

### 升级 B：彻底重做发牌池与「多行同消」智能爽感发牌引擎（\`shapes.js\` & \`dealer.js\`）

1. **禁绝泛滥 \`1×1\` 单格块，压低 \`1×2 / 2×1\`**：
   - 常规发牌池（L1–L12 与经典模式）**默认彻底排除 \`dot1\`（\`1×1\` 占比目标 \`0%\`，极端卡死兜底也不得超过 \`< 2%\`）**！
   - 绝不允许 \`tryPlanAllClearStep\` 或常规搜索动不动吐出 \`dot1\` 补洞！当残局只有 1 格空洞时，也优先考虑能通过其他整行/整列一起带走的中大块，实在无解才允许极低概率兜底；
   - 将 \`h2 / v2\`（\`1×2 / 2×1\`）控制在极低比例（**\`<= 8%\`**，大幅降权并在非必要时不选）；
2. **中大块（3~9 格）担纲绝对主力**：
   - 包括新手蜜月期（L1–L3）在内，全面开放并重仓中大块：**\`2×2\`、\`2×3\`、\`3×2\`、\`3×3\`、\`1×4\`、\`4×1\`、\`1×5\`、\`5×1\`、各类 3~5 格 \`L/J/T/Z/S\`、大 \`L\`（5 格）**，让玩家手里的 3 块饱满大气（平均单块格数目标 **\`>= 3.8\` 格**）；
3. **升级「多行/多列同消」棋盘感知发牌算法（Multi-Line Sweep Smart Dealer）**：
   - 实时扫描 8×8 棋盘残缺空洞、近满行/列（5~7 格）与横竖十字交汇位；
   - 3 步序贯模拟搜索优先构造 **“一手放下中大块就能同时消掉 2 行、3 行、或横竖十字同消 2~4 条线”** 的 3 块组合（甚至第 1 块先铺垫 2 条近满线，第 2/3 块用 \`2×3\` / \`3×3\` / \`1×4\` / \`L\` 大块一举十字双消/三消/全清！）；
   - 同时保留中后期与经典无尽模式平滑过渡到真实空间博弈与真实死局 → 观看激励视频清中央 4×4 爆破救盘闭环！

---

## 硬底线与交付物要求（缺一不可！）

1. **100% 简体中文，零英文字母**：所有可见文案集中在 \`wechat-minigame/src/config/strings.js\`（含 \`进度 80%！\`，绝无 \`80%Done\`），运行时全界面 Canvas \`fillText/strokeText\` 拦截必须 **0 个 \`[A-Za-z]\` 字符**！
2. **微信右上角胶囊安全区 \`>= 10px\` 零遮挡**：保持 \`layout.js\` 与 \`env.js\` 避让逻辑，\`390×844\` / \`375×667\` / \`360×800\` 三视口 0 重叠、0 报错；
3. **测试号与空置广告位严守**：
   - \`wechat-minigame/project.config.json\` 保持测试 AppID \`wx91b93b31d0145e09\`；
   - \`wechat-minigame/src/platform/ads.js\` 保持广告位 ID 留空 \`""\` 及“取消不变盘、完整观看清中央 4×4 救盘”；
   - 零外部 MP3/WAV 文件，整包保持轻量（\`< 200 KB\`）。
4. **必须更新并回填 \`docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md\`**：
   - 把 **14 项动画 + 10 大类音效** 的「v3 实现文件」「关键参数/配方」「自检状态（✅）」逐条填实，并在文末附上 v3 发牌统计自测数据（\`1×1\` 块占比、\`1×2\` 块占比、平均方块格数、多行同消次数与最大单手同消行数）！
5. **沙箱全量自测 & 源码 ZIP 回传**：
   - 扩充 \`tests/unit.test.js\`（新增：100+ 轮发牌统计断言 \`1×1\` 占比 \`<= 2%\`、平均格数 \`>= 3.6\`、多行同消高频触发、\`进度 80%！\` 零英文、v3 10kHz 透亮母线与 crisp transient 噪声钩子、\`playReviveBlast\`、3D 碎块粒子池上限 <= 260），运行 \`npm run test:unit\` 与 \`npm run test:e2e\` 全部 PASS；
   - 将更新后的完整可运行项目源码（包含 \`wechat-minigame/\`、\`index.html\`、\`package.json\`、\`tests/\`、\`docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md\`，不含 \`node_modules\` 和 \`reference-v3/\`）打包为一个 ZIP 附件 **\`video-to-game-from-scratch-v3-juice-multiline-source.zip\`** 提供下载，并在回复中明确给出该 ZIP 的 **精确字节数与 SHA-256 校验值**！
`;

  fs.writeFileSync(PROMPT_PATH, geminiPrompt, "utf8");
  fs.writeFileSync(path.join(STAGE_DIR, "docs/V3_JUICE_MULTILINE_GEMINI_PROMPT.txt"), geminiPrompt, "utf8");

  console.log("[6/6] Packing < 35 MB handoff ZIP...");
  fs.mkdirSync(path.dirname(HANDOFF_ZIP), { recursive: true });
  fs.rmSync(HANDOFF_ZIP, { force: true });
  execFileSync("zip", ["-r", "-q", HANDOFF_ZIP, "."], { cwd: STAGE_DIR });

  const zipBytes = fs.statSync(HANDOFF_ZIP).size;
  const zipMb = Number((zipBytes / (1024 * 1024)).toFixed(2));
  const zipSha256 = crypto.createHash("sha256").update(fs.readFileSync(HANDOFF_ZIP)).digest("hex");

  const summary = {
    createdAt: new Date().toISOString(),
    handoffZip: HANDOFF_ZIP,
    zipBytes,
    zipMb,
    zipSha256,
    crfUsed: crf,
    clips60fps: encoded.info,
    audioSlices: sliceInfo,
    catalogPath: CATALOG_PATH,
    promptPath: PROMPT_PATH,
    microMontage: path.join(EVIDENCE_DIR, "vfx-v3-shatter-60fps-frames.jpg"),
    sfxMeasurements,
  };
  fs.writeFileSync(path.join(WORK_DIR, "handoff-v3-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));

  if (zipMb >= 35) {
    throw new Error(`Handoff ZIP exceeded 35 MB: ${zipMb} MB`);
  }
}

main().catch((err) => {
  console.error("[PREPARE V3 HANDOFF FAILED]", err);
  process.exit(1);
});
