'use strict';

/**
 * v4 工作室级纯程序化 Buffer DSP 音频合成引擎（100% 净室原创数学 DSP，零 WAV/MP3 采样）
 * 严格对标 docs/V4_ORIGINAL_AUDIO_CATALOG.md（S01–S12）与 44.1kHz 真机零背景音隔离实测：
 * - 运行时在内存纯 JS 合成确定性 Float32Array PCM（零 Math.random()、零 NaN/Infinity、峰值 <= 0.92）
 * - 核心算法：
 *   1) Modal 物理建模非谐波木玉共振体（S02 拾起 / S03 落块，0% 刺耳白噪毛刺）
 *   2) 2-Op FM 马林巴 / 暖电钢 / 水晶钟琴合成器（指数衰减调制指数，起音清脆、余韵温润）
 *   3) 指数低频下潜 Punch + 温和 tanh 暖饱和
 *   4) 4-Comb + 2-Allpass Schroeder/Velvet 阻尼大厅混响（丝绒宽广尾韵，终结干瘪蜂鸣）
 * - 严格复刻原版 Combo 1→6 半音上行大三/大九和弦（C→C#→D→D#→Fmaj9→F#）并流畅延续至 Combo 15+
 * - 统一导出 renderSfxBuffer / renderBgmStepBuffer，SoundEngine 内部统一经 _playBufferEvent 调度，
 *   支持微信 wx.createWebAudioContext() 零延迟 Buffer 播放 + 轻量化 LRU 缓存 + 老版本振荡器优雅降级
 */

const MASTER_LPF_HZ = 10200;
const MASTER_LPF_Q = 0.65;
const DEFAULT_SAMPLE_RATE = 44100;
const C4_HZ = 261.6255653005986;

// 严格对齐原版实测 Combo 1–6（+0,+1,+2,+3,+5,+6 st）并平滑半音攀升至 Combo 15+
const COMBO_CHORD_SEMITONES = [
  0,  // 1: C Major
  1,  // 2: C# Major
  2,  // 3: D Major
  3,  // 4: D# Major
  5,  // 5: F Major9 (+5 st 华丽全音跃升!)
  6,  // 6: F# Major
  7,  // 7: G Major
  8,  // 8: G# Major
  9,  // 9: A Major
  10, // 10: A# Major
  11, // 11: B Major
  12, // 12: C5 Major9
  13, // 13: C#5 Major9
  14, // 14: D5 Major9
  15, // 15: D#5 Major9
];

// 兼容导出：15 级连击根音频率（严格递增，C4 -> D#5）
const COMBO_SCALE_HZ = COMBO_CHORD_SEMITONES.map((st) =>
  Number((C4_HZ * Math.pow(2, st / 12)).toFixed(2))
);

// 晶莹水晶钟琴宝石连珠入账音阶（C6 -> E7，严格递增）
const GEM_SCALE_HZ = [
  1046.50, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.00, // A6
  2093.00, // C7
  2349.32, // D7
  2637.02, // E7
];

// 104 BPM 柔和暖电钢/马林巴分解和弦进行（Cadd9 -> Am7 -> Fmaj7 -> G6，退居二线低于 SFX ~16dB）
const BGM_BPM = 104;
const BGM_STEP_MS = Math.round(60000 / BGM_BPM); // 577ms
const BGM_CHORDS = [
  { bass: 130.81, notes: [261.63, 293.66, 329.63, 392.00] }, // Cadd9
  { bass: 110.00, notes: [220.00, 261.63, 329.63, 392.00] }, // Am7
  { bass: 87.31,  notes: [174.61, 220.00, 261.63, 329.63] }, // Fmaj7
  { bass: 98.00,  notes: [196.00, 246.94, 293.66, 329.63] }, // G6
];

const TWO_PI = Math.PI * 2;
const MAX_CACHE_ENTRIES = 48;
const SIN_BITS = 13;
const SIN_SIZE = 1 << SIN_BITS; // 8192
const SIN_MASK = SIN_SIZE - 1;
const SIN_SCALE = SIN_SIZE / TWO_PI;
const SIN_TAB = new Float32Array(SIN_SIZE);
for (let i = 0; i < SIN_SIZE; i++) {
  SIN_TAB[i] = Math.sin((i * TWO_PI) / SIN_SIZE);
}

function fastTanh(x) {
  if (x <= -3) return -1;
  if (x >= 3) return 1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/* ========================= 确定性数学 DSP 基础原语 ========================= */

function semiToHz(rootHz, semitones) {
  return rootHz * Math.pow(2, semitones / 12);
}

function createPrng(seed) {
  let s = (seed >>> 0) || 0x6d2b79f5;
  return function nextFloat() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

/**
 * 2-Op FM 马林巴 / 暖电钢 / 水晶钟琴声部
 * 调制指数按 exp(-t / modTau) 快速衰减：起音清脆抓耳，余韵回归纯美温润基音
 */
function addFmVoice(buf, sr, opts) {
  const len = buf.length;
  const startIdx = Math.max(0, Math.floor((opts.delay || 0) * sr));
  if (startIdx >= len) return;

  const fc = Math.max(30, opts.freq || 440);
  const amp = opts.amp !== undefined ? opts.amp : 0.25;
  const attack = Math.max(0.0008, opts.attack !== undefined ? opts.attack : 0.003);
  const decayTau = Math.max(0.004, opts.decayTau !== undefined ? opts.decayTau : 0.18);
  const modRatio = opts.modRatio !== undefined ? opts.modRatio : 2.0;
  const modIndex = opts.modIndex !== undefined ? opts.modIndex : 1.4;
  const modTau = Math.max(0.003, opts.modTau !== undefined ? opts.modTau : 0.025);
  const warm2 = opts.warm2 || 0; // 可选轻微二次谐波厚度
  const maxDur = opts.duration !== undefined ? opts.duration : Math.min(len / sr, decayTau * 6.5 + attack);

  const count = Math.min(len - startIdx, Math.ceil(maxDur * sr));
  const atkSamples = Math.max(1, Math.floor(attack * sr));
  const invAtk = 1 / atkSamples;
  const wc = (fc * SIN_SIZE) / sr;
  const wm = (fc * modRatio * SIN_SIZE) / sr;
  const ampMult = Math.exp(-1 / (decayTau * sr));
  const modMult = Math.exp(-1 / (modTau * sr));

  let cPhase = ((opts.phase || 0) * SIN_SCALE);
  let mPhase = 0;
  let env = 1.0;
  let mEnv = modIndex * SIN_SCALE;
  const mThresh = 0.002 * SIN_SCALE;

  const atkEnd = Math.min(count, atkSamples);
  let i = 0;
  // Phase 1: Attack (typically 1-8ms)
  for (; i < atkEnd; i++) {
    const mod = mEnv > mThresh ? SIN_TAB[(mPhase | 0) & SIN_MASK] * mEnv : 0;
    let sample = SIN_TAB[((cPhase + mod) | 0) & SIN_MASK];
    if (warm2 !== 0) sample += warm2 * SIN_TAB[((cPhase * 2) | 0) & SIN_MASK];
    buf[startIdx + i] += sample * (amp * i * invAtk);
    cPhase += wc;
    mPhase += wm;
    mEnv *= modMult;
  }
  // Phase 2: FM-active decay
  let curAmp = amp;
  const stopAmp = amp * 0.0012;
  for (; i < count && mEnv > mThresh && curAmp > stopAmp; i++) {
    const mod = SIN_TAB[(mPhase | 0) & SIN_MASK] * mEnv;
    let sample = SIN_TAB[((cPhase + mod) | 0) & SIN_MASK];
    if (warm2 !== 0) sample += warm2 * SIN_TAB[((cPhase * 2) | 0) & SIN_MASK];
    buf[startIdx + i] += sample * curAmp;
    cPhase += wc;
    mPhase += wm;
    curAmp *= ampMult;
    mEnv *= modMult;
  }
  // Phase 3: Pure-sine warm tail (branch-free)
  if (warm2 === 0) {
    for (; i < count && curAmp > stopAmp; i++) {
      buf[startIdx + i] += SIN_TAB[(cPhase | 0) & SIN_MASK] * curAmp;
      cPhase += wc;
      curAmp *= ampMult;
    }
  } else {
    for (; i < count && curAmp > stopAmp; i++) {
      buf[startIdx + i] += (SIN_TAB[(cPhase | 0) & SIN_MASK] + warm2 * SIN_TAB[((cPhase * 2) | 0) & SIN_MASK]) * curAmp;
      cPhase += wc;
      curAmp *= ampMult;
    }
  }
}

/**
 * 指数频率包络正弦体（低频弹性 Punch 或极速上扬气泡瞬态）
 */
function addPitchSweep(buf, sr, opts) {
  const len = buf.length;
  const startIdx = Math.max(0, Math.floor((opts.delay || 0) * sr));
  if (startIdx >= len) return;

  const fStart = Math.max(25, opts.fStart || 155);
  const fEnd = Math.max(25, opts.fEnd || 54);
  const fDelta = fStart - fEnd;
  const amp = opts.amp !== undefined ? opts.amp : 0.35;
  const attack = Math.max(0.0006, opts.attack !== undefined ? opts.attack : 0.002);
  const pitchTau = Math.max(0.002, opts.pitchTau !== undefined ? opts.pitchTau : 0.022);
  const ampTau = Math.max(0.003, opts.ampTau !== undefined ? opts.ampTau : 0.060);
  const drive = opts.drive || 0; // >0 启用温和 tanh 暖饱和
  const maxDur = opts.duration !== undefined ? opts.duration : Math.min(len / sr, ampTau * 6.5 + attack);

  const count = Math.min(len - startIdx, Math.ceil(maxDur * sr));
  const atkSamples = Math.max(1, Math.floor(attack * sr));
  const invAtk = 1 / atkSamples;
  const pitchMult = Math.exp(-1 / (pitchTau * sr));
  const ampMult = Math.exp(-1 / (ampTau * sr));
  const tabOverSr = SIN_SIZE / sr;
  const invTanhDrive = drive > 0 ? 1 / fastTanh(drive) : 1;

  let phase = 0;
  let pEnv = 1.0;
  let aEnv = 1.0;

  for (let i = 0; i < count; i++) {
    const atkGain = i < atkSamples ? i * invAtk : 1.0;
    const freq = fEnd + fDelta * pEnv;
    let s = SIN_TAB[(phase | 0) & SIN_MASK] * (atkGain * aEnv);
    if (drive > 0) {
      s = fastTanh(s * drive) * invTanhDrive;
    }
    buf[startIdx + i] += s * amp;

    phase += freq * tabOverSr;
    pEnv *= pitchMult;
    if (i >= atkSamples) {
      aEnv *= ampMult;
      if (aEnv < 0.0004) break;
    }
  }
}

/**
 * Modal 物理建模共振体（多阶非谐波木玉模态 + 柔和敲击瞬态，彻底零白噪毛刺）
 * modes: Array<[freqHz, amp, decayTauSec, pitchDropRatio?]>
 */
function addModalBank(buf, sr, opts) {
  const len = buf.length;
  const startIdx = Math.max(0, Math.floor((opts.delay || 0) * sr));
  if (startIdx >= len) return;

  const modes = opts.modes || [];
  const gain = opts.gain !== undefined ? opts.gain : 1.0;
  const attack = Math.max(0.0006, opts.attack !== undefined ? opts.attack : 0.0022);
  const atkSamples = Math.max(1, Math.floor(attack * sr));
  const invAtk = 1 / atkSamples;
  const tabOverSr = SIN_SIZE / sr;

  for (let m = 0; m < modes.length; m++) {
    const mode = modes[m];
    const baseFreq = mode[0];
    const mAmp = mode[1] * gain;
    const tau = Math.max(0.003, mode[2]);
    const drop = mode[3] || 0; // 起音微小瞬态音高回落（物理锤击弹性）

    const count = Math.min(len - startIdx, Math.ceil((tau * 6.5 + attack) * sr));
    const envMult = Math.exp(-1 / (tau * sr));
    const dropMult = Math.exp(-1 / (0.006 * sr));

    let phase = 0;
    let env = 1.0;
    let dEnv = drop;

    for (let i = 0; i < count; i++) {
      const atkGain = i < atkSamples ? i * invAtk : 1.0;
      buf[startIdx + i] += SIN_TAB[(phase | 0) & SIN_MASK] * (mAmp * atkGain * env);
      phase += baseFreq * (1 + dEnv) * tabOverSr;
      if (i >= atkSamples) {
        env *= envMult;
        if (env < 0.0004) break;
      }
      dEnv *= dropMult;
    }
  }
}

/**
 * 纯数学 4-Comb + 2-Allpass Schroeder/Velvet 阻尼大厅混响
 * 每路 Comb 反馈回路内置 1-pole 低通阻尼，让高频星光自然柔和、温暖根音+大三度丝滑悬浮
 */
function applyVelvetReverb(inputBuf, sr, opts) {
  const len = inputBuf.length;
  const o = opts || {};
  const wet = o.wet !== undefined ? o.wet : 0.42;
  const dry = o.dry !== undefined ? o.dry : 1.0;
  const feedback = Math.min(0.91, Math.max(0.35, o.feedback !== undefined ? o.feedback : 0.84));
  const damp = Math.min(0.85, Math.max(0.05, o.damp !== undefined ? o.damp : 0.36));
  const oneMinusDamp = 1 - damp;
  const preDelaySamples = Math.max(0, Math.floor((o.preDelay || 0.012) * sr));

  // 4 路互质延迟（毫秒基准，按采样率缩放）
  const combMs = [29.7, 37.1, 41.1, 43.7];
  const combs = combMs.map((ms, idx) => {
    const dLen = Math.max(32, Math.floor((ms * 0.001) * sr) + (idx * 2 + 1));
    return {
      buf: new Float32Array(dLen),
      len: dLen,
      idx: 0,
      lp: 0,
      fb: feedback - idx * 0.012,
    };
  });

  // 2 路 Allpass 扩散器
  const apMs = [5.1, 1.7];
  const allpasses = apMs.map((ms, idx) => {
    const dLen = Math.max(16, Math.floor((ms * 0.001) * sr) + idx);
    return {
      buf: new Float32Array(dLen),
      len: dLen,
      idx: 0,
      g: 0.52,
    };
  });

  const out = new Float32Array(len);
  const c0b = combs[0].buf, c0l = combs[0].len, c0fb = combs[0].fb;
  const c1b = combs[1].buf, c1l = combs[1].len, c1fb = combs[1].fb;
  const c2b = combs[2].buf, c2l = combs[2].len, c2fb = combs[2].fb;
  const c3b = combs[3].buf, c3l = combs[3].len, c3fb = combs[3].fb;
  const a0b = allpasses[0].buf, a0l = allpasses[0].len, a0g = allpasses[0].g;
  const a1b = allpasses[1].buf, a1l = allpasses[1].len, a1g = allpasses[1].g;

  let c0i = 0, c1i = 0, c2i = 0, c3i = 0, a0i = 0, a1i = 0;
  let c0lp = 0, c1lp = 0, c2lp = 0, c3lp = 0;

  for (let i = 0; i < len; i++) {
    const x = inputBuf[i];
    const send = i >= preDelaySamples ? inputBuf[i - preDelaySamples] : 0;

    const y0 = c0b[c0i];
    c0lp = y0 * oneMinusDamp + c0lp * damp;
    c0b[c0i] = send + c0lp * c0fb;
    if (++c0i === c0l) c0i = 0;

    const y1 = c1b[c1i];
    c1lp = y1 * oneMinusDamp + c1lp * damp;
    c1b[c1i] = send + c1lp * c1fb;
    if (++c1i === c1l) c1i = 0;

    const y2 = c2b[c2i];
    c2lp = y2 * oneMinusDamp + c2lp * damp;
    c2b[c2i] = send + c2lp * c2fb;
    if (++c2i === c2l) c2i = 0;

    const y3 = c3b[c3i];
    c3lp = y3 * oneMinusDamp + c3lp * damp;
    c3b[c3i] = send + c3lp * c3fb;
    if (++c3i === c3l) c3i = 0;

    let rev = (y0 + y1 + y2 + y3) * 0.25;

    const ap0d = a0b[a0i];
    const ap0v = rev + ap0d * a0g;
    a0b[a0i] = ap0v;
    rev = ap0d - ap0v * a0g;
    if (++a0i === a0l) a0i = 0;

    const ap1d = a1b[a1i];
    const ap1v = rev + ap1d * a1g;
    a1b[a1i] = ap1v;
    rev = ap1d - ap1v * a1g;
    if (++a1i === a1l) a1i = 0;

    out[i] = x * dry + rev * wet;
  }

  return out;
}

/**
 * 单极低通滤波（用于柔化 BGM 或控制母线亮度，避免高频刺耳）
 */
function applyOnePoleLowpass(buf, sr, cutoffHz) {
  if (!cutoffHz || cutoffHz >= sr * 0.45) return buf;
  const rc = 1 / (TWO_PI * cutoffHz);
  const dt = 1 / sr;
  const alpha = dt / (rc + dt);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += alpha * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

/**
 * 后处理：去直流偏置 + 温和暖饱和防削顶 + 精确峰值上限（<= 0.90）+ 尾端顺滑淡出
 */
function finalizeBuffer(buf, sr, opts) {
  const o = opts || {};
  const targetPeak = Math.min(0.92, o.targetPeak !== undefined ? o.targetPeak : 0.88);
  const maxLpf = o.lpfHz !== undefined ? o.lpfHz : MASTER_LPF_HZ;
  const fadeOutSec = o.fadeOutSec !== undefined ? o.fadeOutSec : 0.016;
  const drive = o.softDrive !== undefined ? o.softDrive : 1.18;

  // 单遍合并：单极低通 + 1-pole DC blocker + 温和暖饱和 + 峰值扫描
  const useLpf = maxLpf > 0 && maxLpf < sr * 0.45;
  const lpfAlpha = useLpf ? (1 / sr) / (1 / (TWO_PI * maxLpf) + 1 / sr) : 1;
  let lpY = 0;
  let prevX = 0;
  let prevY = 0;
  let peak = 0;
  const invTanh = drive > 0 ? 1 / fastTanh(drive) : 1;

  for (let i = 0; i < buf.length; i++) {
    let x = buf[i];
    if (!(x === x)) x = 0; // NaN guard
    if (useLpf) {
      lpY += lpfAlpha * (x - lpY);
      x = lpY;
    }
    const y = x - prevX + 0.995 * prevY;
    prevX = x;
    prevY = y;

    const shaped = drive > 0 ? fastTanh(y * drive) * invTanh : y;
    buf[i] = shaped;
    const a = shaped < 0 ? -shaped : shaped;
    if (a > peak) peak = a;
  }

  // 若峰值高于目标上限则按比例无损压回，若极低则保留自然动态（BGM 等轻量音色不被拉大）
  const scale = peak > targetPeak ? targetPeak / peak : (o.normalize && peak > 0.001 ? targetPeak / peak : 1.0);
  if (scale !== 1.0) {
    for (let i = 0; i < buf.length; i++) {
      buf[i] *= scale;
    }
  }

  // 尾端柔和淡出消除截断爆音
  const fadeSamples = Math.min(buf.length, Math.max(16, Math.floor(fadeOutSec * sr)));
  const fadeStart = buf.length - fadeSamples;
  for (let i = 0; i < fadeSamples; i++) {
    const t = 1 - i / fadeSamples;
    buf[fadeStart + i] *= t * t;
  }

  return buf;
}

/* ========================= S01–S12 工作室级音效合成配方 ========================= */

/** S01 UI 按钮点击：清脆温润马林巴木琴点按（A3+A4+E5 轻击 + 洁净触点） */
function synthTap(sr) {
  const buf = new Float32Array(Math.ceil(0.24 * sr));
  // 极洁净高亮触点（1801Hz / 1551Hz）
  addModalBank(buf, sr, {
    attack: 0.0015,
    gain: 0.22,
    modes: [
      [1801.4, 0.52, 0.008, 0.04],
      [1550.9, 0.38, 0.010, 0.03],
    ],
  });
  // 温暖马林巴木琴三音共振（A3 222Hz + A4 445Hz + E5 666Hz）
  addFmVoice(buf, sr, { freq: 221.7, amp: 0.34, attack: 0.003, decayTau: 0.058, modRatio: 2.0, modIndex: 0.85, modTau: 0.014 });
  addFmVoice(buf, sr, { freq: 444.7, amp: 0.32, attack: 0.0025, decayTau: 0.072, modRatio: 2.0, modIndex: 1.25, modTau: 0.016 });
  addFmVoice(buf, sr, { freq: 666.0, amp: 0.26, delay: 0.003, attack: 0.003, decayTau: 0.088, modRatio: 2.0, modIndex: 0.9, modTau: 0.018 });

  const wet = applyVelvetReverb(buf, sr, { wet: 0.16, dry: 0.95, feedback: 0.62, damp: 0.45, preDelay: 0.006 });
  return finalizeBuffer(wet, sr, { targetPeak: 0.68, normalize: true, lpfHz: 7800, fadeOutSec: 0.018 });
}

/** S02 拾起方块：Modal 物理建模木玉轻弹（25ms 紧致非谐波 1:0.72:0.91，大块微沉木体共鸣） */
function synthPickup(sr, params) {
  const cellCount = Math.max(1, Number(params && params.cellCount) || 4);
  const isBig = cellCount >= 6;
  const buf = new Float32Array(Math.ceil((isBig ? 0.13 : 0.105) * sr));

  // 2.5ms 极速上扬木玉气泡轻弹
  addPitchSweep(buf, sr, {
    fStart: isBig ? 760 : 869,
    fEnd: isBig ? 1480 : 1720,
    amp: 0.24,
    attack: 0.0012,
    pitchTau: 0.009,
    ampTau: 0.011,
  });

  // 紧致非谐波木玉三模态（1553.6 : 1119.2 : 1421.5 = 1 : 0.72 : 0.91）
  const scale = isBig ? 0.94 : 1.0;
  addModalBank(buf, sr, {
    attack: 0.0018,
    gain: 0.78,
    modes: [
      [1553.6 * scale, 0.42, 0.017, 0.05],
      [1119.2 * scale, 0.34, 0.021, 0.04],
      [1421.5 * scale, 0.28, 0.019, 0.03],
      [2533.9 * scale, 0.11, 0.007, 0.02],
    ],
  });

  // 大块（>=6格）叠入微沉木体共鸣
  if (isBig) {
    addModalBank(buf, sr, {
      attack: 0.0025,
      gain: 0.45,
      modes: [
        [218, 0.55, 0.028, 0.06],
        [966, 0.32, 0.015, 0.03],
      ],
    });
  }

  return finalizeBuffer(buf, sr, { targetPeak: 0.74, normalize: true, lpfHz: 6800, fadeOutSec: 0.012 });
}

/** S03 落块放置：Modal 实木块叩击（65ms 扎实温润木腔 + 指数低频 thock，0% 刺耳白噪；大块沉稳双叩） */
function synthPlace(sr, params) {
  const cellCount = Math.max(1, Number(params && params.cellCount) || 4);
  const isBig = cellCount >= 6;
  const buf = new Float32Array(Math.ceil((isBig ? 0.22 : 0.14) * sr));

  // 扎实温暖低中频指数 thock（185 -> 72Hz）
  addPitchSweep(buf, sr, {
    fStart: isBig ? 168 : 185,
    fEnd: isBig ? 62 : 72,
    amp: isBig ? 0.56 : 0.46,
    attack: 0.0025,
    pitchTau: 0.014,
    ampTau: isBig ? 0.042 : 0.032,
    drive: 1.35,
  });

  // 实木四模态共鸣（411 / 448 / 500 / 554Hz），高频柔和收敛无白噪毛刺
  addModalBank(buf, sr, {
    attack: 0.0045,
    gain: 0.65,
    modes: [
      [500.0, 0.36, 0.024, 0.04],
      [448.0, 0.34, 0.026, 0.03],
      [410.6, 0.32, 0.028, 0.03],
      [554.2, 0.28, 0.020, 0.04],
      [294.1, 0.22, 0.030, 0.02],
    ],
  });

  // 大块（>=6格）：叠入沉稳 183Hz 重木共鸣 + 110ms 轻微归位叩响
  if (isBig) {
    addModalBank(buf, sr, {
      attack: 0.004,
      gain: 0.55,
      modes: [
        [183.0, 0.62, 0.046, 0.05],
        [498.0, 0.30, 0.022, 0.03],
      ],
    });
    addModalBank(buf, sr, {
      delay: 0.110,
      attack: 0.003,
      gain: 0.30,
      modes: [
        [498.0, 0.52, 0.018, 0.03],
        [242.0, 0.42, 0.024, 0.04],
      ],
    });
  }

  return finalizeBuffer(buf, sr, { targetPeak: 0.82, normalize: true, lpfHz: 2400, fadeOutSec: 0.014 });
}

/** S04 放偏回弹：温润弹性木腔下弯双音，利落不刺耳 */
function synthInvalid(sr) {
  const buf = new Float32Array(Math.ceil(0.165 * sr));
  // 主弹性下潜
  addPitchSweep(buf, sr, {
    fStart: 312,
    fEnd: 192,
    amp: 0.44,
    attack: 0.0035,
    pitchTau: 0.024,
    ampTau: 0.044,
    drive: 1.15,
  });
  addModalBank(buf, sr, {
    attack: 0.0035,
    gain: 0.34,
    modes: [
      [460, 0.45, 0.024, -0.08],
      [328, 0.38, 0.028, -0.06],
    ],
  });
  // +55ms 轻弹性归位二次微弹
  addPitchSweep(buf, sr, {
    delay: 0.055,
    fStart: 242,
    fEnd: 162,
    amp: 0.28,
    attack: 0.0035,
    pitchTau: 0.022,
    ampTau: 0.036,
  });
  return finalizeBuffer(buf, sr, { targetPeak: 0.66, normalize: true, lpfHz: 2600, fadeOutSec: 0.014 });
}

/**
 * S05 / S06 / S07 核心爽点：消除（单行/多行/十字）与连击递增（Combo 1→15+）
 * 四层工作室级合成：
 *   L1: 0–18ms 爆珠脆响瞬态 + 极速上扬气泡扫频（零白噪沙沙声）
 *   L2: 0–95ms 扎实低频弹性 Punch（多行/十字加厚 + 温和 tanh 暖饱和）
 *   L3: 15–380ms 2-Op FM 马林巴/暖电钢/水晶钟多声部大三/大九和弦 + 18–24ms 错峰滚音
 *   L4: 80–950ms+ 4-Comb+2-Allpass 丝绒大厅混响 + 高频星光 Shimmer
 */
function synthClear(sr, params) {
  const p = params || {};
  const lines = Math.max(1, Math.min(6, Math.round(p.linesCleared || 1)));
  const combo = Math.max(1, Math.round(p.combo || 1));
  const isCross = !!p.isCross;

  const comboIdx = Math.min(COMBO_CHORD_SEMITONES.length - 1, combo - 1);
  const extraSteps = Math.max(0, Math.min(2, combo - COMBO_CHORD_SEMITONES.length));
  const semitone = COMBO_CHORD_SEMITONES[comboIdx] + extraSteps;
  const root = semiToHz(C4_HZ, semitone);

  const isMulti = lines >= 2 || isCross;
  const isGrand = lines >= 3 || isCross;
  const durSec = isGrand ? 1.18 : (isMulti ? 1.12 : 1.04);
  const totalSamples = Math.ceil(durSec * sr);

  const dryBus = new Float32Array(totalSamples);
  const chordBus = new Float32Array(totalSamples);

  // ---------- 第 1 层（0–18ms 爆珠脆响瞬态 + 极速气泡上扬，零白噪毛刺） ----------
  const popBase = Math.min(2400, root * 2.0);
  addPitchSweep(dryBus, sr, {
    fStart: popBase * 0.95,
    fEnd: Math.min(4600, popBase * 2.45),
    amp: 0.22 + (isMulti ? 0.06 : 0),
    attack: 0.0012,
    pitchTau: 0.007,
    ampTau: 0.011,
  });
  // 干净有音高的 FM 玻璃/木琴敲击瞬态（对齐原版 0–15ms G4+G5+D6 洁净起音）
  addFmVoice(dryBus, sr, {
    freq: semiToHz(root, 7), // 纯五度起音脆击（C1 = G4 392Hz）
    amp: 0.26 + (isMulti ? 0.05 : 0),
    attack: 0.0015,
    decayTau: 0.022,
    modRatio: 2.0,
    modIndex: 2.6 + Math.min(1.0, (combo - 1) * 0.08),
    modTau: 0.008,
  });
  addFmVoice(dryBus, sr, {
    freq: Math.min(3600, semiToHz(root, 19)), // 高八度五度（C1 = G5 / D6 脆点）
    amp: 0.14 + (isMulti ? 0.04 : 0),
    attack: 0.0012,
    decayTau: 0.016,
    modRatio: 1.5,
    modIndex: 2.2,
    modTau: 0.007,
  });

  // ---------- 第 2 层（0–95ms 扎实低频弹性 Punch + 多行/十字暖饱和加厚） ----------
  const punchAmp = isGrand ? 0.48 : (isMulti ? 0.40 : 0.28);
  addPitchSweep(dryBus, sr, {
    fStart: isMulti ? 155 : 148,
    fEnd: isGrand ? 49 : 54,
    amp: punchAmp,
    attack: 0.002,
    pitchTau: isMulti ? 0.024 : 0.019,
    ampTau: isGrand ? 0.072 : (isMulti ? 0.062 : 0.048),
    drive: isMulti ? 1.55 : 1.15,
  });
  if (isMulti) {
    // 胸腔低频肉感补强
    addPitchSweep(dryBus, sr, {
      delay: 0.006,
      fStart: 118,
      fEnd: 46,
      amp: isGrand ? 0.24 : 0.16,
      attack: 0.003,
      pitchTau: 0.030,
      ampTau: 0.078,
      drive: 1.65,
    });
  }

  // ---------- 第 3 层（15–380ms 2-Op FM 马林巴 / 暖电钢 / 水晶钟多声部和弦） ----------
  const brightness = Math.min(1.0, (combo - 1) / 11);
  const fmIdxBase = 1.45 + brightness * 1.05 + (isMulti ? 0.22 : 0);

  // 温暖根音 + 大三度电钢长托底（塑造 90–450ms 原版丝滑悬浮的 C4+E4 / C#4+F4 / D4+F#4）
  addFmVoice(chordBus, sr, {
    freq: root,
    amp: 0.30,
    delay: 0.004,
    attack: 0.005,
    decayTau: 0.34,
    modRatio: 2.0,
    modIndex: fmIdxBase * 0.65,
    modTau: 0.028,
    warm2: 0.10,
  });
  addFmVoice(chordBus, sr, {
    freq: semiToHz(root, 4), // 大三度
    amp: 0.26,
    delay: 0.008,
    attack: 0.005,
    decayTau: 0.32,
    modRatio: 2.0,
    modIndex: fmIdxBase * 0.72,
    modTau: 0.026,
    warm2: 0.08,
  });
  addFmVoice(chordBus, sr, {
    freq: semiToHz(root, 7), // 纯五度
    amp: 0.24,
    delay: 0.012,
    attack: 0.004,
    decayTau: 0.26,
    modRatio: 2.0,
    modIndex: fmIdxBase * 0.85,
    modTau: 0.024,
  });
  addFmVoice(chordBus, sr, {
    freq: semiToHz(root, 12), // 高八度主音
    amp: 0.22,
    delay: 0.018,
    attack: 0.0035,
    decayTau: 0.25,
    modRatio: 2.0,
    modIndex: fmIdxBase * 0.95,
    modTau: 0.022,
  });

  // 高声部：单行清脆大三，2行宽广四声部，3–4行/十字/Combo 5 展开华丽大九和弦 + 18–24ms 错峰滚音
  const rollStep = isGrand ? 0.020 : 0.022;
  const upperIntervals = [];
  if (isMulti || combo >= 2) upperIntervals.push(16); // 高八度大三度（E5 / F5 / F#5...）
  if (isMulti || combo >= 3) upperIntervals.push(19); // 高八度纯五度（G5 / A5...）
  if (isGrand || combo === 5 || combo >= 6) upperIntervals.push(14); // 华丽大九音（9th）
  if (combo === 5 || isGrand || combo >= 7) upperIntervals.push(23); // 晶亮大七/E6 星芒音
  if (combo >= 3 || isMulti) upperIntervals.push(24); // 双八度水晶主音（C6 / F#6...）

  for (let i = 0; i < upperIntervals.length; i++) {
    const f = semiToHz(root, upperIntervals[i]);
    if (f > 4600) continue;
    const stagger = 0.022 + i * rollStep;
    addFmVoice(chordBus, sr, {
      freq: f,
      amp: (isGrand ? 0.165 : 0.135) * Math.pow(0.92, i),
      delay: stagger,
      attack: 0.0028,
      decayTau: 0.22 + (isGrand ? 0.05 : 0),
      modRatio: i >= 3 ? 3.0 : 2.0,
      modIndex: fmIdxBase * (0.8 + i * 0.12),
      modTau: 0.020,
    });
  }

  // 多行/十字温润低八度托底
  if (isMulti) {
    addFmVoice(chordBus, sr, {
      freq: root * 0.5,
      amp: isGrand ? 0.20 : 0.14,
      delay: 0.006,
      attack: 0.008,
      decayTau: 0.30,
      modRatio: 2.0,
      modIndex: 0.45,
      modTau: 0.025,
    });
  }

  // 高连击（Combo 3+）或大消星光水晶钟 Shimmer 泛音（洁净晶莹，严控 <= 5400Hz 不刺耳）
  if (combo >= 3 || isMulti) {
    const shimmerNotes = [
      semiToHz(root, 28), // 双八度大三
      semiToHz(root, 31), // 双八度五度
      semiToHz(root, 36), // 三八度主音
    ];
    for (let i = 0; i < shimmerNotes.length; i++) {
      let sf = shimmerNotes[i];
      while (sf > 5200) sf *= 0.5;
      addFmVoice(chordBus, sr, {
        freq: sf,
        amp: (0.045 + brightness * 0.048 + (isGrand ? 0.028 : 0)) * (1 - i * 0.18),
        delay: 0.052 + i * 0.024,
        attack: 0.003,
        decayTau: 0.20 + i * 0.03,
        modRatio: 2.003,
        modIndex: 0.85,
        modTau: 0.018,
      });
    }
  }

  // ---------- 第 4 层（80–950ms+ 丝绒大厅混响） ----------
  const revFeedback = Math.min(0.89, 0.835 + (isMulti ? 0.02 : 0) + (isGrand ? 0.015 : 0) + brightness * 0.018);
  const revWet = 0.46 + (isMulti ? 0.06 : 0) + (isGrand ? 0.05 : 0);
  const revDamp = Math.max(0.24, 0.40 - brightness * 0.12);
  const lushChord = applyVelvetReverb(chordBus, sr, {
    wet: revWet,
    dry: 0.88,
    feedback: revFeedback,
    damp: revDamp,
    preDelay: 0.014,
  });

  for (let i = 0; i < totalSamples; i++) {
    lushChord[i] += dryBus[i];
  }

  const lpfCeiling = Math.min(MASTER_LPF_HZ, 7600 + combo * 190 + (isMulti ? 500 : 0));
  return finalizeBuffer(lushChord, sr, {
    targetPeak: isGrand ? 0.90 : (isMulti ? 0.87 : 0.83),
    normalize: true,
    lpfHz: lpfCeiling,
    softDrive: isMulti ? 1.24 : 1.12,
    fadeOutSec: 0.028,
  });
}

/** S08a 宝石破箱弹出：短脆木箱裂开 + 玻璃上弹 */
function synthGemCollect(sr, params) {
  const idx = Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, Math.round((params && params.orderIdx) || 0)));
  const f = GEM_SCALE_HZ[idx];
  const buf = new Float32Array(Math.ceil(0.16 * sr));

  // 短脆木裂模态（无白噪毛刺）
  addModalBank(buf, sr, {
    attack: 0.0012,
    gain: 0.56,
    modes: [
      [1420, 0.45, 0.012, 0.06],
      [2160, 0.36, 0.009, 0.05],
      [485, 0.38, 0.016, 0.04],
    ],
  });
  // 晶莹玻璃上弹
  addPitchSweep(buf, sr, {
    delay: 0.004,
    fStart: f * 0.46,
    fEnd: Math.min(3600, f * 0.88),
    amp: 0.34,
    attack: 0.002,
    pitchTau: 0.026,
    ampTau: 0.044,
  });
  return finalizeBuffer(buf, sr, { targetPeak: 0.72, normalize: true, lpfHz: 7800, fadeOutSec: 0.014 });
}

/** S08b 宝石连珠命中顶部：极晶莹通透 FM 水晶钟琴（E5+C6+G6 基调随 orderIdx 连珠上扬 + 丝绒星光余韵） */
function synthGemHit(sr, params) {
  const idx = Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, Math.round((params && params.orderIdx) || 0)));
  const ratio = GEM_SCALE_HZ[idx] / GEM_SCALE_HZ[0];
  const buf = new Float32Array(Math.ceil(0.46 * sr));

  // 严格对齐原版法医实测：E5(659.25) + C6(1046.50) + G6(1567.98) 随连珠上扬
  const fLow = Math.min(2600, 659.25 * ratio);
  const fMid = Math.min(3600, 1046.50 * ratio);
  const fHigh = Math.min(5400, 1567.98 * ratio);

  addFmVoice(buf, sr, { freq: fLow, amp: 0.28, attack: 0.002, decayTau: 0.16, modRatio: 2.0, modIndex: 1.1, modTau: 0.018 });
  addFmVoice(buf, sr, { freq: fMid, amp: 0.34, delay: 0.003, attack: 0.0018, decayTau: 0.18, modRatio: 2.004, modIndex: 1.55, modTau: 0.020 });
  addFmVoice(buf, sr, { freq: fHigh, amp: 0.26, delay: 0.007, attack: 0.0018, decayTau: 0.15, modRatio: 3.005, modIndex: 1.2, modTau: 0.016 });

  const wet = applyVelvetReverb(buf, sr, { wet: 0.38, dry: 0.90, feedback: 0.78, damp: 0.26, preDelay: 0.010 });
  return finalizeBuffer(wet, sr, { targetPeak: 0.78, normalize: true, lpfHz: 9400, fadeOutSec: 0.022 });
}

/** S09 进度 80% 冲刺：昂扬清亮 F5→A5→C6→F6 激励光铃 + 轻丝绒混响 */
function synthMilestone(sr) {
  const buf = new Float32Array(Math.ceil(0.74 * sr));
  const notes = [698.46, 880.00, 1046.50, 1396.91]; // F5 -> A5 -> C6 -> F6

  // 温暖 F4 托底
  addFmVoice(buf, sr, { freq: 349.23, amp: 0.22, attack: 0.006, decayTau: 0.28, modRatio: 2.0, modIndex: 0.7, modTau: 0.025 });

  notes.forEach((f, i) => {
    const d = i * 0.046;
    addFmVoice(buf, sr, {
      freq: f,
      amp: 0.26 + i * 0.02,
      delay: d,
      attack: 0.0025,
      decayTau: 0.18 + i * 0.035,
      modRatio: 2.002,
      modIndex: 1.45 + i * 0.15,
      modTau: 0.020,
    });
  });
  // 尾音清亮 C7 星光点缀
  addFmVoice(buf, sr, { freq: 2093.00, amp: 0.13, delay: 0.155, attack: 0.002, decayTau: 0.20, modRatio: 2.0, modIndex: 0.9, modTau: 0.015 });

  const wet = applyVelvetReverb(buf, sr, { wet: 0.42, dry: 0.88, feedback: 0.81, damp: 0.30, preDelay: 0.012 });
  return finalizeBuffer(wet, sr, { targetPeak: 0.82, normalize: true, lpfHz: 9400, fadeOutSec: 0.024 });
}

/** S10 全清棋盘：温暖礼炮低频 + 7 音高速水晶竖琴琶音直冲 C7 + 宏大饱满和弦 + 1.15s 厅堂混响 */
function synthAllClear(sr) {
  const totalSamples = Math.ceil(1.24 * sr);
  const dryBus = new Float32Array(totalSamples);
  const chordBus = new Float32Array(totalSamples);

  // 温暖礼炮低频 Punch（132 -> 46Hz）
  addPitchSweep(dryBus, sr, {
    fStart: 132,
    fEnd: 46,
    amp: 0.50,
    attack: 0.003,
    pitchTau: 0.036,
    ampTau: 0.135,
    drive: 1.5,
  });

  // 7 音高速璀璨水晶竖琴琶音直冲 C7（36ms/音）
  const arp = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093.00];
  arp.forEach((f, i) => {
    const d = 0.012 + i * 0.036;
    addFmVoice(chordBus, sr, {
      freq: f,
      amp: 0.20 + i * 0.012,
      delay: d,
      attack: 0.0025,
      decayTau: 0.26 + i * 0.025,
      modRatio: i >= 4 ? 3.0 : 2.0,
      modIndex: 1.65 + i * 0.12,
      modTau: 0.022,
    });
  });

  // 宏大饱满大九和弦涌现（C4 + G4 + E5 + B5 + D6）
  const swell = [261.63, 392.00, 659.25, 987.77, 1174.66];
  swell.forEach((f, i) => {
    addFmVoice(chordBus, sr, {
      freq: f,
      amp: 0.18 - i * 0.015,
      delay: 0.095 + i * 0.012,
      attack: 0.018,
      decayTau: 0.42,
      modRatio: 2.0,
      modIndex: 0.85,
      modTau: 0.035,
      warm2: 0.08,
    });
  });

  const lush = applyVelvetReverb(chordBus, sr, { wet: 0.48, dry: 0.85, feedback: 0.87, damp: 0.33, preDelay: 0.015 });
  for (let i = 0; i < totalSamples; i++) lush[i] += dryBus[i];
  return finalizeBuffer(lush, sr, { targetPeak: 0.90, normalize: true, lpfHz: 9600, softDrive: 1.22, fadeOutSec: 0.032 });
}

/** S11 通关胜利：温暖辉煌大调胜利短乐句 + 细腻彩带星光闪烁 + 1.25s 厅堂混响 */
function synthWin(sr) {
  const totalSamples = Math.ceil(1.32 * sr);
  const chordBus = new Float32Array(totalSamples);
  const prng = createPrng(hashSeed('v4_win_confetti'));

  // 暖色和声底盘：C4 -> D4 -> F4 -> G4 -> C5（对齐原版 752–830Hz 温暖质心）
  const bassLine = [
    { f: 261.63, d: 0.000, tau: 0.30 }, // C4
    { f: 293.66, d: 0.095, tau: 0.28 }, // D4
    { f: 349.23, d: 0.190, tau: 0.30 }, // F4
    { f: 392.00, d: 0.285, tau: 0.32 }, // G4
    { f: 523.25, d: 0.380, tau: 0.48 }, // C5
  ];
  bassLine.forEach((n) => {
    addFmVoice(chordBus, sr, {
      freq: n.f,
      amp: 0.23,
      delay: n.d,
      attack: 0.008,
      decayTau: n.tau,
      modRatio: 2.0,
      modIndex: 0.75,
      modTau: 0.030,
      warm2: 0.10,
    });
  });

  // 明亮欢快主旋律：C5 -> E5 -> G5 -> A5 -> C6
  const melody = [
    { f: 523.25, d: 0.005, tau: 0.24 },
    { f: 659.25, d: 0.095, tau: 0.24 },
    { f: 783.99, d: 0.190, tau: 0.26 },
    { f: 880.00, d: 0.285, tau: 0.28 },
    { f: 1046.50, d: 0.380, tau: 0.46 },
  ];
  melody.forEach((n, i) => {
    addFmVoice(chordBus, sr, {
      freq: n.f,
      amp: 0.24 + (i === 4 ? 0.05 : 0),
      delay: n.d,
      attack: 0.003,
      decayTau: n.tau,
      modRatio: 2.0,
      modIndex: 1.45,
      modTau: 0.022,
    });
  });

  // 终音大三和弦绽放（C5 + E5 + G5 + C6 + E6）
  [659.25, 783.99, 1318.51].forEach((f, i) => {
    addFmVoice(chordBus, sr, {
      freq: f,
      amp: 0.14 - i * 0.02,
      delay: 0.395 + i * 0.016,
      attack: 0.006,
      decayTau: 0.45,
      modRatio: 2.0,
      modIndex: 1.0,
      modTau: 0.025,
    });
  });

  // 细腻彩带晶莹闪烁（确定性微铃，零刺耳白噪）
  for (let k = 0; k < 8; k++) {
    const sf = 2200 + prng() * 2400;
    const sd = 0.20 + prng() * 0.52;
    addFmVoice(chordBus, sr, {
      freq: sf,
      amp: 0.032 + prng() * 0.02,
      delay: sd,
      attack: 0.002,
      decayTau: 0.055,
      modRatio: 2.0,
      modIndex: 0.5,
      modTau: 0.012,
    });
  }

  const lush = applyVelvetReverb(chordBus, sr, { wet: 0.46, dry: 0.88, feedback: 0.87, damp: 0.35, preDelay: 0.014 });
  return finalizeBuffer(lush, sr, { targetPeak: 0.88, normalize: true, lpfHz: 9200, fadeOutSec: 0.035 });
}

/** S12a 死局警告：清脆玻璃钟警示 + 紧迫下行和弦 */
function synthFail(sr) {
  const buf = new Float32Array(Math.ceil(0.78 * sr));

  // 清脆玻璃钟警示（对齐原版 C4+G5+E6+G6+C7 晶透钟琴）
  [523.25, 783.99, 1318.51, 2093.00].forEach((f, i) => {
    addFmVoice(buf, sr, {
      freq: f,
      amp: 0.18 - i * 0.025,
      delay: 0.002 * i,
      attack: 0.0018,
      decayTau: 0.14,
      modRatio: 2.0,
      modIndex: 1.2,
      modTau: 0.015,
    });
  });

  // 紧迫下行柔弦（D5 -> C5 -> A4 -> F4，配暖低音）
  const desc = [
    { f: 587.33, b: 293.66, d: 0.065 },
    { f: 523.25, b: 261.63, d: 0.165 },
    { f: 440.00, b: 220.00, d: 0.265 },
    { f: 349.23, b: 174.61, d: 0.365 },
  ];
  desc.forEach((n, i) => {
    addFmVoice(buf, sr, {
      freq: n.f,
      amp: 0.22,
      delay: n.d,
      attack: 0.005,
      decayTau: i === 3 ? 0.26 : 0.15,
      modRatio: 2.0,
      modIndex: 0.85,
      modTau: 0.022,
    });
    addFmVoice(buf, sr, {
      freq: n.b,
      amp: 0.15,
      delay: n.d,
      attack: 0.006,
      decayTau: i === 3 ? 0.28 : 0.16,
      modRatio: 2.0,
      modIndex: 0.45,
      modTau: 0.025,
    });
  });

  const wet = applyVelvetReverb(buf, sr, { wet: 0.34, dry: 0.90, feedback: 0.78, damp: 0.42, preDelay: 0.010 });
  return finalizeBuffer(wet, sr, { targetPeak: 0.80, normalize: true, lpfHz: 6800, fadeOutSec: 0.024 });
}

/** S12b 复活清 4×4 震撼爆破：重低音震撼下潜 + 爽脆爆散 + 希望大调续命和弦 + 厅堂混响 */
function synthReviveBlast(sr) {
  const totalSamples = Math.ceil(1.04 * sr);
  const dryBus = new Float32Array(totalSamples);
  const chordBus = new Float32Array(totalSamples);
  const prng = createPrng(hashSeed('v4_revive_blast'));

  // 重低音震撼爆破（148 -> 42Hz + 暖饱和）
  addPitchSweep(dryBus, sr, {
    fStart: 148,
    fEnd: 42,
    amp: 0.54,
    attack: 0.0025,
    pitchTau: 0.038,
    ampTau: 0.155,
    drive: 1.65,
  });

  // 爽脆 4×4 碎裂爆散（确定性多模态木玉碎裂，零刺耳白噪）
  for (let i = 0; i < 8; i++) {
    const f = 920 + prng() * 2400;
    const d = 0.004 + i * 0.011 + prng() * 0.005;
    addModalBank(dryBus, sr, {
      delay: d,
      attack: 0.0012,
      gain: 0.20 * (1 - i * 0.06),
      modes: [
        [f, 0.55, 0.014, 0.06],
        [f * 1.48, 0.35, 0.010, 0.04],
      ],
    });
  }

  // 希望大调续命和弦（C4 托底 + C5 -> E5 -> G5 -> C6 上扬）
  addFmVoice(chordBus, sr, { freq: 261.63, amp: 0.26, delay: 0.070, attack: 0.008, decayTau: 0.38, modRatio: 2.0, modIndex: 0.7, modTau: 0.028 });
  const rescue = [523.25, 659.25, 783.99, 1046.50, 1567.98];
  rescue.forEach((f, i) => {
    addFmVoice(chordBus, sr, {
      freq: f,
      amp: 0.22 - i * 0.015,
      delay: 0.075 + i * 0.040,
      attack: 0.003,
      decayTau: 0.30 + i * 0.025,
      modRatio: 2.0,
      modIndex: 1.5,
      modTau: 0.022,
    });
  });

  const lush = applyVelvetReverb(chordBus, sr, { wet: 0.44, dry: 0.86, feedback: 0.85, damp: 0.34, preDelay: 0.012 });
  for (let i = 0; i < totalSamples; i++) lush[i] += dryBus[i];
  return finalizeBuffer(lush, sr, { targetPeak: 0.90, normalize: true, lpfHz: 9400, softDrive: 1.24, fadeOutSec: 0.028 });
}

/* ========================= 统一离线确定性 DSP 导出接口 ========================= */

/**
 * 100% 确定性离线/实时统一 SFX Buffer 渲染入口
 * @param {string} eventName 'tap'|'pickup'|'place'|'invalid'|'clear'|'gemCollect'|'gemHit'|'milestone'|'allClear'|'win'|'fail'|'reviveBlast'
 * @param {object} [params] { cellCount, linesCleared, combo, isCross, orderIdx }
 * @param {number} [sampleRate=44100]
 * @returns {Float32Array}
 */
function renderSfxBuffer(eventName, params, sampleRate) {
  const sr = Math.max(8000, Math.round(sampleRate || DEFAULT_SAMPLE_RATE));
  const p = params || {};
  switch (eventName) {
    case 'tap':
      return synthTap(sr);
    case 'pickup':
      return synthPickup(sr, p);
    case 'place':
      return synthPlace(sr, p);
    case 'invalid':
      return synthInvalid(sr);
    case 'clear':
      return synthClear(sr, p);
    case 'gemCollect':
      return synthGemCollect(sr, p);
    case 'gemHit':
      return synthGemHit(sr, p);
    case 'milestone':
      return synthMilestone(sr);
    case 'allClear':
      return synthAllClear(sr);
    case 'win':
      return synthWin(sr);
    case 'fail':
      return synthFail(sr);
    case 'reviveBlast':
      return synthReviveBlast(sr);
    default:
      return synthTap(sr);
  }
}

/**
 * 100% 确定性 104 BPM 柔和暖电钢/马林巴分解和弦 BGM 单步缓冲（退居二线，低于 SFX ~16dB）
 * @param {number} stepIndex
 * @param {number} [sampleRate=44100]
 * @returns {Float32Array}
 */
function renderBgmStepBuffer(stepIndex, sampleRate) {
  const sr = Math.max(8000, Math.round(sampleRate || DEFAULT_SAMPLE_RATE));
  const step = ((Math.floor(stepIndex || 0) % 16) + 16) % 16;
  const chordIdx = Math.floor(step / 4) % BGM_CHORDS.length;
  const noteIdx = step % 4;
  const chord = BGM_CHORDS[chordIdx];
  const freq = chord.notes[noteIdx];

  const buf = new Float32Array(Math.ceil(0.66 * sr));
  // 极温润暖电钢/马林巴分解音
  addFmVoice(buf, sr, {
    freq,
    amp: 0.088,
    attack: 0.016,
    decayTau: 0.24,
    modRatio: 2.0,
    modIndex: 0.45,
    modTau: 0.026,
  });
  // 每小节首拍叠入柔和暖低音
  if (noteIdx === 0) {
    addFmVoice(buf, sr, {
      freq: chord.bass,
      amp: 0.072,
      attack: 0.022,
      decayTau: 0.34,
      modRatio: 2.0,
      modIndex: 0.25,
      modTau: 0.030,
    });
  }

  const wet = applyVelvetReverb(buf, sr, { wet: 0.22, dry: 0.92, feedback: 0.70, damp: 0.54, preDelay: 0.012 });
  return finalizeBuffer(wet, sr, { targetPeak: 0.13, normalize: false, lpfHz: 1450, softDrive: 0, fadeOutSec: 0.030 });
}

/* ========================= SoundEngine 运行时播放引擎 ========================= */

function buildCacheKey(eventName, params, sr) {
  const p = params || {};
  switch (eventName) {
    case 'pickup':
    case 'place': {
      const bucket = (Number(p.cellCount) || 4) >= 6 ? 'big' : 'std';
      return `${eventName}:${bucket}:${sr}`;
    }
    case 'clear': {
      const lines = Math.max(1, Math.min(6, Math.round(p.linesCleared || 1)));
      const combo = Math.max(1, Math.min(17, Math.round(p.combo || 1)));
      const cross = p.isCross ? 1 : 0;
      return `clear:${lines}:${combo}:${cross}:${sr}`;
    }
    case 'gemCollect':
    case 'gemHit': {
      const idx = Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, Math.round(p.orderIdx || 0)));
      return `${eventName}:${idx}:${sr}`;
    }
    case 'bgmStep': {
      const step = ((Math.floor(p.stepIndex || 0) % 16) + 16) % 16;
      return `bgm:${step}:${sr}`;
    }
    default:
      return `${eventName}:${sr}`;
  }
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this._masterInput = null;
    this._pcmCache = new Map();
    this._audioBufCache = new Map();
    this.masterLpfHz = MASTER_LPF_HZ;
    this.bgmEnabled = true;
    this.sfxEnabled = true;
    this.vibrateEnabled = true;
    this._bgmTimer = null;
    this._bgmStep = 0;
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    try {
      if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
        this.ctx = wx.createWebAudioContext();
      } else if (typeof window !== 'undefined') {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
    } catch (_) {
      this.ctx = null;
    }

    if (this.ctx) {
      this._initMasterBus(this.ctx);
    }
    return this.ctx;
  }

  _createSoftClipCurve() {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * 1.35) / Math.tanh(1.35);
    }
    return curve;
  }

  _initMasterBus(ctx) {
    try {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.92, ctx.currentTime || 0);

      let head = masterGain;
      if (typeof ctx.createWaveShaper === 'function') {
        const shaper = ctx.createWaveShaper();
        shaper.curve = this._createSoftClipCurve();
        shaper.oversample = 'none';
        shaper.connect(masterGain);
        head = shaper;
      }

      if (typeof ctx.createBiquadFilter === 'function') {
        const brightFilter = ctx.createBiquadFilter();
        brightFilter.type = 'lowpass';
        brightFilter.frequency.setValueAtTime(MASTER_LPF_HZ, ctx.currentTime || 0);
        if (brightFilter.Q && typeof brightFilter.Q.setValueAtTime === 'function') {
          brightFilter.Q.setValueAtTime(MASTER_LPF_Q, ctx.currentTime || 0);
        }
        brightFilter.connect(head);
        masterGain.connect(ctx.destination);
        this._masterInput = brightFilter;
      } else {
        masterGain.connect(ctx.destination);
        this._masterInput = head;
      }
    } catch (_) {
      this._masterInput = ctx.destination;
    }
  }

  _getOutputNode(ctx) {
    return this._masterInput || ctx.destination;
  }

  _lruGet(map, key) {
    if (!map.has(key)) return null;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  _lruSet(map, key, val) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    if (map.size > MAX_CACHE_ENTRIES) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  }

  _getOrRenderSamples(eventName, params, sr) {
    const key = buildCacheKey(eventName, params, sr);
    let samples = this._lruGet(this._pcmCache, key);
    if (!samples) {
      samples = eventName === 'bgmStep'
        ? renderBgmStepBuffer(params && params.stepIndex, sr)
        : renderSfxBuffer(eventName, params, sr);
      this._lruSet(this._pcmCache, key, samples);
    }
    return { key, samples };
  }

  /**
   * 单一可观测 Buffer 播放钩子：确保运行时播放与离线 E2E / A/B 盲听逐样本 100% 一致
   */
  _playBufferEvent(eventName, params, samples, sampleRate) {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    const sr = sampleRate || ctx.sampleRate || DEFAULT_SAMPLE_RATE;

    // 优先使用 WebAudio / wx.createWebAudioContext() BufferSource 零延迟播放
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      try {
        const key = buildCacheKey(eventName, params, sr);
        let audioBuf = this._lruGet(this._audioBufCache, key);
        if (!audioBuf || audioBuf.length !== samples.length || audioBuf.sampleRate !== sr) {
          audioBuf = ctx.createBuffer(1, samples.length, sr);
          if (typeof audioBuf.copyToChannel === 'function') {
            audioBuf.copyToChannel(samples, 0);
          } else if (typeof audioBuf.getChannelData === 'function') {
            audioBuf.getChannelData(0).set(samples);
          }
          this._lruSet(this._audioBufCache, key, audioBuf);
        }
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(this._getOutputNode(ctx));
        src.start(ctx.currentTime || 0);
        return true;
      } catch (_) {
        // 回退至基础振荡器
      }
    }

    // 极老版本无 createBuffer 时自动降级回基础振荡器不报错
    this._playLegacyOscFallback(ctx, eventName, params);
    return false;
  }

  _playLegacyOscFallback(ctx, eventName, params) {
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return;
    const p = params || {};
    const now = ctx.currentTime || 0;
    let freq = 440;
    let dur = 0.08;
    let gainPeak = 0.14;

    if (eventName === 'clear') {
      const idx = Math.min(COMBO_SCALE_HZ.length - 1, Math.max(0, (p.combo || 1) - 1));
      freq = COMBO_SCALE_HZ[idx];
      dur = 0.24;
      gainPeak = 0.18;
    } else if (eventName === 'pickup') {
      freq = 960;
      dur = 0.04;
    } else if (eventName === 'place') {
      freq = 220;
      dur = 0.07;
    } else if (eventName === 'gemHit' || eventName === 'gemCollect') {
      const idx = Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, p.orderIdx || 0));
      freq = GEM_SCALE_HZ[idx];
      dur = 0.14;
    } else if (eventName === 'bgmStep') {
      const step = ((Math.floor(p.stepIndex || 0) % 16) + 16) % 16;
      freq = BGM_CHORDS[Math.floor(step / 4) % BGM_CHORDS.length].notes[step % 4];
      dur = 0.35;
      gainPeak = 0.022;
    }

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this._getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {
      // ignore on restricted environments
    }
  }

  _dispatchSfx(eventName, params) {
    if (!this.sfxEnabled) return;
    const sr = (this.ctx && this.ctx.sampleRate) || DEFAULT_SAMPLE_RATE;
    const p = params || {};
    const { samples } = this._getOrRenderSamples(eventName, p, sr);
    this._playBufferEvent(eventName, p, samples, sr);
  }

  unlock() {
    const ctx = this._ensureContext();
    if (ctx && this.bgmEnabled && !this._bgmTimer) {
      this.startBgm();
    }
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = !!enabled;
    if (this.bgmEnabled) {
      this.startBgm();
    } else {
      this.stopBgm();
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = !!enabled;
  }

  setVibrateEnabled(enabled) {
    this.vibrateEnabled = !!enabled;
  }

  startBgm() {
    if (!this.bgmEnabled || this._bgmTimer) return;
    if (typeof setInterval !== 'function') return;
    this._bgmTimer = setInterval(() => {
      if (!this.bgmEnabled) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state === 'suspended') return;
      const sr = ctx.sampleRate || DEFAULT_SAMPLE_RATE;
      const stepIndex = this._bgmStep;
      const params = { stepIndex };
      const { samples } = this._getOrRenderSamples('bgmStep', params, sr);
      this._playBufferEvent('bgmStep', params, samples, sr);
      this._bgmStep = (this._bgmStep + 1) % 16;
    }, BGM_STEP_MS);
  }

  stopBgm() {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  playTap() {
    this._dispatchSfx('tap', {});
  }

  playPickup(cellCount) {
    this._dispatchSfx('pickup', { cellCount: cellCount || 4 });
  }

  playPlace(cellCount) {
    this._dispatchSfx('place', { cellCount: cellCount || 4 });
  }

  playInvalid() {
    this._dispatchSfx('invalid', {});
  }

  playClear(linesCleared, combo, isCross) {
    this._dispatchSfx('clear', {
      linesCleared: Math.max(1, linesCleared || 1),
      combo: Math.max(1, combo || 1),
      isCross: !!isCross,
    });
  }

  playGemCollect(orderIdx) {
    this._dispatchSfx('gemCollect', { orderIdx: Math.max(0, orderIdx || 0) });
  }

  playGemHit(orderIdx) {
    this._dispatchSfx('gemHit', { orderIdx: Math.max(0, orderIdx || 0) });
  }

  playMilestone() {
    this._dispatchSfx('milestone', {});
  }

  playAllClear() {
    this._dispatchSfx('allClear', {});
  }

  playWin() {
    this._dispatchSfx('win', {});
  }

  playFail() {
    this._dispatchSfx('fail', {});
  }

  playReviveBlast() {
    this._dispatchSfx('reviveBlast', {});
  }
}

module.exports = {
  SoundEngine,
  COMBO_CHORD_SEMITONES,
  COMBO_SCALE_HZ,
  GEM_SCALE_HZ,
  MASTER_LPF_HZ,
  MASTER_LPF_Q,
  renderSfxBuffer,
  renderBgmStepBuffer,
};
