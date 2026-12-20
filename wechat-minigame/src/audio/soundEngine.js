'use strict';

/**
 * v5 工作室级本地 MP3 预解码/并发播放池音频引擎（100% 净室原创离线精制 MP3 + 元气中文人声播报）
 * ==============================================================================================
 * 核心架构：
 * 1. 双端零 404 路径自动适配：
 *    - 微信小游戏环境（typeof wx !== 'undefined'）：加载 'assets/sfx/<file>'，
 *      优先使用 wx.createWebAudioContext() + wx.getFileSystemManager().readFile() + decodeAudioData() 预解码零延迟并发播放；
 *      若不支持 WebAudio 解码，则自动降级至 wx.createInnerAudioContext() 并发复用播放池（避免内存泄漏）。
 *    - 浏览器 HTTP/HTTPS 预览环境：加载 'wechat-minigame/assets/sfx/<file>' 经 fetch + AudioContext.decodeAudioData() 预解码播放
 *      （绝不先请求 'assets/sfx/' 触发 404）；离线/内联 HTML/单测环境优雅降级不抛任何错误。
 * 2. 统一可观测播放钩子：
 *    - 所有音效与中文人声播报统一经由 this._playAssetEvent(eventName, assetFile, opts) 调度，
 *      opts 包含 { gain, playbackRate, delayMs, category, params }，供本机 E2E 录屏精准捕获并按真实 MP3 混音。
 * 3. 元气中文人声播报智能防重叠调度：
 *    - 受 sfxEnabled 统一开关控制，独立冷却防撞（>= 900ms），高优先级事件（全清 / 过关）优先于普通消除人声，绝不叠音吵闹。
 * 4. 柔和退居二线 BGM（比 SFX 低 ~18 dB），受 bgmEnabled 开关控制。
 */

const MASTER_LPF_HZ = 10200;
const MASTER_LPF_Q = 0.65;
const DEFAULT_SAMPLE_RATE = 44100;
const C4_HZ = 261.6255653005986;
const TWO_PI = Math.PI * 2;
const VOICE_COOLDOWN_MS = 900;
const MAX_INNER_AUDIO_POOL = 10;

// 严格对齐原版连击阶梯（向后兼容导出）+ R5 8 级大调水晶顺阶音阶（C5->D5->E5->F5->G5->A5->B5->C6）
const COMBO_CHORD_SEMITONES = [
  0,  // 1: C
  1,  // 2: C#
  2,  // 3: D
  3,  // 4: D#
  5,  // 5: F
  6,  // 6: F#
  7,  // 7: G
  8,  // 8: G#
  9,  // 9: A
  10, // 10: A#
  11, // 11: B
  12, // 12: C5
  13, // 13: C#5
  14, // 14: D5
  15, // 15: D#5
];

// R5 8 级清亮水润大调水晶顺阶上扬音阶：C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6
const COMBO_MAJOR_SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12];
const COMBO_MAJOR_SCALE_HZ = COMBO_MAJOR_SCALE_SEMITONES.map((st) =>
  Number((C4_HZ * 2 * Math.pow(2, st / 12)).toFixed(2))
);

const COMBO_SCALE_HZ = COMBO_CHORD_SEMITONES.map((st) =>
  Number((C4_HZ * Math.pow(2, st / 12)).toFixed(2))
);

// 6+ 级宝石连珠上扬音阶（C6 -> E7）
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

// v5 全量器乐 SFX MP3 资产清单（位于 wechat-minigame/assets/sfx/）
const SFX_MANIFEST = Object.freeze({
  tap: 'tap.mp3',
  pickup: 'pickup.mp3',
  place: 'place.mp3',
  placeBig: 'place_big.mp3',
  invalid: 'invalid.mp3',
  clearC1: 'clear_c1.mp3',
  clearC2: 'clear_c2.mp3',
  clearC3: 'clear_c3.mp3',
  clearC4: 'clear_c4.mp3',
  clearC5: 'clear_c5.mp3',
  clearC6: 'clear_c6.mp3',
  clearC7: 'clear_c7.mp3',
  clearC8: 'clear_c8.mp3',
  clearMultiLayer: 'clear_multi_layer.mp3',
  gemBreak: 'gem_break.mp3',
  gemHit0: 'gem_hit_0.mp3',
  gemHit1: 'gem_hit_1.mp3',
  gemHit2: 'gem_hit_2.mp3',
  gemHit3: 'gem_hit_3.mp3',
  gemHit4: 'gem_hit_4.mp3',
  gemHit5: 'gem_hit_5.mp3',
  milestone80: 'milestone_80.mp3',
  allClear: 'all_clear.mp3',
  win: 'win.mp3',
  tick: 'tick.mp3',
  fail: 'fail.mp3',
  revive: 'revive.mp3',
});

// v8 6 条激昂激情中文游戏播音员人声播报资产清单（zh-CN-YunjianNeural 体育高潮语境激发 + 六级高亢梯度 + 爆发母带链）
const VOICE_MANIFEST = Object.freeze({
  good: { file: 'voice_good.mp3', text: '漂亮！', priority: 1 },
  great: { file: 'voice_great.mp3', text: '太棒啦！', priority: 2 },
  perfect: { file: 'voice_perfect.mp3', text: '完美！', priority: 3 },
  unbelievable: { file: 'voice_unbelievable.mp3', text: '不可思议！', priority: 4 },
  allclear: { file: 'voice_allclear.mp3', text: '全清啦！', priority: 10 },
  win: { file: 'voice_win.mp3', text: '过关啦！', priority: 20 },
});

const CLEAR_COMBO_FILES = [
  SFX_MANIFEST.clearC1,
  SFX_MANIFEST.clearC2,
  SFX_MANIFEST.clearC3,
  SFX_MANIFEST.clearC4,
  SFX_MANIFEST.clearC5,
  SFX_MANIFEST.clearC6,
  SFX_MANIFEST.clearC7,
  SFX_MANIFEST.clearC8,
];

const GEM_HIT_FILES = [
  SFX_MANIFEST.gemHit0,
  SFX_MANIFEST.gemHit1,
  SFX_MANIFEST.gemHit2,
  SFX_MANIFEST.gemHit3,
  SFX_MANIFEST.gemHit4,
  SFX_MANIFEST.gemHit5,
];

// R8 极轻柔丝绒呼吸氛围垫 BGM（超慢起音 >= 240ms、低通 < 1100 Hz、-27 dB 退居二线，彻底告别离散叮咚音符）
const BGM_BPM = 108;
const BGM_STEP_MS = 1400; // 1.4s 舒缓呼吸步进，配合 1.90s 缓冲自然交叉淡化
const BGM_LPF_HZ = 960;
const BGM_ATTACK_SEC = 0.26;
const GEM_STAGGER_MIN_MS = 44; // >= 40ms 错峰节流，连吃宝石呈丝滑「刷刷刷」流水感
const BGM_CHORDS = [
  { bass: 196.00, notes: [261.63, 329.63, 392.00] }, // C warm pad (G3-C4-E4-G4)
  { bass: 220.00, notes: [261.63, 329.63, 440.00] }, // Am warm pad
  { bass: 174.61, notes: [261.63, 349.23, 440.00] }, // F warm pad
  { bass: 196.00, notes: [246.94, 293.66, 392.00] }, // G warm pad
];

/* ========================= 轻量向后兼容 DSP 导出（用于 BGM 与极端降级） ========================= */

function _addSimpleChirp(buf, sr, f0, f1, delay, dur, tauAmp, tauPitch, amp) {
  const start = Math.max(0, Math.floor(delay * sr));
  const count = Math.min(buf.length - start, Math.ceil(dur * sr));
  if (count <= 0) return;
  let phase = 0;
  const invSr = 1 / sr;
  for (let i = 0; i < count; i++) {
    const t = i * invSr;
    const freq = f1 + (f0 - f1) * Math.exp(-t / Math.max(0.001, tauPitch));
    const atk = Math.min(1, t / 0.0015);
    const env = atk * Math.exp(-t / Math.max(0.002, tauAmp));
    buf[start + i] += Math.sin(phase) * env * amp;
    phase += TWO_PI * freq * invSr;
  }
}

function _addSimpleCelesta(buf, sr, freq, delay, dur, tau, amp) {
  const start = Math.max(0, Math.floor(delay * sr));
  const count = Math.min(buf.length - start, Math.ceil(dur * sr));
  if (count <= 0) return;
  const invSr = 1 / sr;
  for (let i = 0; i < count; i++) {
    const t = i * invSr;
    // R7: 5.5ms soft felt-mallet cosine attack & gentle 2x warm integer harmonic (zero metallic ping)
    const u = Math.min(1, t / 0.0055);
    const atk = 0.5 * (1 - Math.cos(Math.PI * u));
    const s =
      Math.sin(TWO_PI * freq * t) * Math.exp(-t / tau) +
      0.16 * Math.sin(TWO_PI * freq * 2 * t) * Math.exp(-t / (tau * 0.36));
    buf[start + i] += atk * s * amp;
  }
}

function _normalizeCompact(buf, targetPeak) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak;
    for (let i = 0; i < buf.length; i++) buf[i] *= scale;
  }
  const fade = Math.min(buf.length, 320);
  for (let i = 0; i < fade; i++) {
    buf[buf.length - fade + i] *= (1 - i / fade);
  }
  return buf;
}

/**
 * 轻量向后兼容 SFX 缓冲导出（紧凑水润气泡/玻璃木琴配方，供极端降级与旧单测兼容）
 */
function renderSfxBuffer(eventName, params, sampleRate) {
  const sr = Math.max(8000, Math.round(sampleRate || DEFAULT_SAMPLE_RATE));
  const p = params || {};
  if (eventName === 'tap') {
    const buf = new Float32Array(Math.ceil(0.045 * sr));
    _addSimpleChirp(buf, sr, 620, 1200, 0, 0.045, 0.010, 0.008, 0.7);
    return _normalizeCompact(buf, 0.62);
  }
  if (eventName === 'pickup') {
    const buf = new Float32Array(Math.ceil(0.042 * sr));
    _addSimpleChirp(buf, sr, 460, 750, 0, 0.042, 0.009, 0.008, 0.75);
    return _normalizeCompact(buf, 0.68);
  }
  if (eventName === 'place') {
    const big = (Number(p.cellCount) || 4) >= 6;
    const buf = new Float32Array(Math.ceil((big ? 0.065 : 0.052) * sr));
    _addSimpleChirp(buf, sr, big ? 335 : 365, big ? 160 : 178, 0, buf.length / sr, 0.013, 0.008, 0.8);
    return _normalizeCompact(buf, 0.72);
  }
  if (eventName === 'invalid') {
    const buf = new Float32Array(Math.ceil(0.11 * sr));
    _addSimpleChirp(buf, sr, 420, 275, 0, 0.055, 0.015, 0.014, 0.7);
    _addSimpleChirp(buf, sr, 310, 205, 0.045, 0.058, 0.015, 0.014, 0.55);
    return _normalizeCompact(buf, 0.65);
  }
  if (eventName === 'clear') {
    const combo = Math.max(1, Math.round(p.combo || 1));
    const idx = Math.min(COMBO_CHORD_SEMITONES.length - 1, combo - 1);
    const root = C4_HZ * 2 * Math.pow(2, COMBO_CHORD_SEMITONES[idx] / 12);
    const buf = new Float32Array(Math.ceil(0.42 * sr));
    _addSimpleChirp(buf, sr, root * 0.7, root * 2.1, 0, 0.055, 0.012, 0.010, 0.45);
    _addSimpleCelesta(buf, sr, root, 0.008, 0.38, 0.070, 0.45);
    _addSimpleCelesta(buf, sr, root * Math.pow(2, 4 / 12), 0.026, 0.36, 0.072, 0.36);
    _addSimpleCelesta(buf, sr, root * Math.pow(2, 7 / 12), 0.044, 0.34, 0.075, 0.32);
    _addSimpleCelesta(buf, sr, root * 2, 0.062, 0.32, 0.082, 0.28);
    return _normalizeCompact(buf, 0.80);
  }
  if (eventName === 'gemHit' || eventName === 'gemCollect') {
    const idx = Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, Math.round(p.orderIdx || 0)));
    const f = GEM_SCALE_HZ[idx];
    const buf = new Float32Array(Math.ceil(0.22 * sr));
    _addSimpleCelesta(buf, sr, f * 1.5, 0, 0.06, 0.016, 0.30);
    _addSimpleCelesta(buf, sr, f, 0.032, 0.18, 0.052, 0.55);
    return _normalizeCompact(buf, 0.74);
  }
  const durMap = {
    milestone: 0.42,
    allClear: 0.85,
    win: 1.15,
    tick: 0.045,
    fail: 0.50,
    reviveBlast: 0.62,
  };
  const dur = durMap[eventName] || 0.25;
  const buf = new Float32Array(Math.ceil(dur * sr));
  _addSimpleCelesta(buf, sr, eventName === 'fail' ? 523.25 : 880, 0, dur, Math.min(0.12, dur * 0.35), 0.55);
  return _normalizeCompact(buf, 0.75);
}

function _applyLowpass2Pole(buf, sr, cutoffHz) {
  const fc = Math.max(80, Math.min(sr * 0.45, cutoffHz));
  const w0 = TWO_PI * fc / sr;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / Math.SQRT2; // Butterworth Q = 0.7071
  const b0 = (1 - cosW0) * 0.5;
  const b1 = 1 - cosW0;
  const b2 = (1 - cosW0) * 0.5;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;
  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
  const na1 = a1 / a0, na2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    buf[i] = y0;
  }
  return buf;
}

/**
 * R8 极轻柔温暖丝绒呼吸氛围垫 BGM（超慢起音 260ms >= 120ms、2-pole 低通 960Hz < 1100Hz、峰值 ~ -27.5 dB）
 * 彻底消灭离散叮咚弹拨音符，让前景温润「刷刷刷」交互音效成为绝对主角。
 */
function renderBgmStepBuffer(stepIndex, sampleRate) {
  const sr = Math.max(8000, Math.round(sampleRate || DEFAULT_SAMPLE_RATE));
  const step = ((Math.floor(stepIndex || 0) % 16) + 16) % 16;
  const chordIdx = Math.floor(step / 4) % BGM_CHORDS.length;
  const subStep = step % 4;
  const chord = BGM_CHORDS[chordIdx];

  const dur = 1.90;
  const len = Math.ceil(dur * sr);
  const buf = new Float32Array(len);
  const invSr = 1 / sr;
  const atkSec = BGM_ATTACK_SEC; // 260ms ultra-slow cosine breath-in
  const relSec = 0.62;
  const relStart = dur - relSec;

  // Gently shift voicing emphasis across 4 sub-steps for seamless breathing motion (zero pluck)
  const f1 = chord.notes[0];
  const f2 = chord.notes[1];
  const f3 = chord.notes[2];
  const fAir = subStep % 2 === 0 ? f2 * 1.5 : f1 * 2.0; // capped <= 523..660 Hz

  for (let i = 0; i < len; i++) {
    const t = i * invSr;
    let env = 1.0;
    if (t < atkSec) {
      env = 0.5 * (1 - Math.cos(Math.PI * (t / atkSec)));
    } else if (t > relStart) {
      const u = Math.min(1, (t - relStart) / relSec);
      env = 0.5 * (1 + Math.cos(Math.PI * u));
    }
    // Gentle slow breathing modulation
    const breath = 0.88 + 0.12 * Math.sin(TWO_PI * 0.45 * t);
    const s =
      0.34 * Math.sin(TWO_PI * chord.bass * t + 0.2) +
      0.38 * Math.sin(TWO_PI * f1 * t) +
      0.32 * Math.sin(TWO_PI * f2 * t + 0.7) +
      0.24 * Math.sin(TWO_PI * f3 * t + 1.3) +
      0.12 * Math.sin(TWO_PI * Math.min(660, fAir) * t + 2.1);
    buf[i] = s * env * breath * 0.032; // ~ -27.5 dB peak, -32 dB RMS
  }

  return _applyLowpass2Pole(buf, sr, BGM_LPF_HZ);
}

/* ========================= SoundEngine v5 运行时播放引擎 ========================= */

class SoundEngine {
  constructor(opts) {
    const o = opts || {};
    this.ctx = null;
    this._masterInput = null;
    this.masterLpfHz = MASTER_LPF_HZ;
    this.bgmEnabled = true;
    this.sfxEnabled = true;
    this.voiceEnabled = o.voiceEnabled === true; // 默认关闭，需在设置面板手动开启
    this.vibrateEnabled = true;
    this._adSuspended = false;
    this._bgmWasRunningBeforeAd = false;
    this._bgmTimer = null;
    this._bgmStep = 0;
    this._bgmBufCache = new Map();

    // v5 本地 MP3 预解码缓存与并发播放池
    this._decodedBuffers = new Map();
    this._loadingPromises = new Map();
    this._innerAudioPool = [];
    this._preloaded = false;

    // 中文人声防重叠调度状态
    this._voiceCooldownMs = o.voiceCooldownMs !== undefined ? o.voiceCooldownMs : VOICE_COOLDOWN_MS;
    this._lastVoiceAt = -Infinity;
    this._lastVoicePriority = 0;
    this._nowFn = typeof o.nowFn === 'function' ? o.nowFn : () => Date.now();

    // R8 并发防轰鸣与 >=40ms 错峰节流状态（让连消+多宝石化作丝滑「刷刷刷」流水）
    this._lastGemHitScheduledAt = -Infinity;
    this._gemHitBurstCount = 0;
    this._lastClearAt = -Infinity;
    this._wxAudioConfigured = false;
    this._decodeStats = { ok: 0, fail: 0 };
  }

  _configureWxAudioOption() {
    if (this._wxAudioConfigured || typeof wx === 'undefined') return;
    this._wxAudioConfigured = true;
    if (typeof wx.setInnerAudioOption === 'function') {
      try {
        wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true });
      } catch (_) {}
    }
  }

  /**
   * 检测当前运行环境并返回零 404 的资产前缀路径
   * - 微信小游戏：'assets/sfx/'
   * - 浏览器 HTTP/HTTPS：'wechat-minigame/assets/sfx/'
   * - 离线/内联 HTML/单测：null（优雅降级，不发任何 fetch）
   */
  _getAssetBasePath() {
    if (typeof wx !== 'undefined') {
      return 'assets/sfx/';
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const proto = window.location && window.location.protocol;
      if (proto === 'http:' || proto === 'https:') {
        return 'wechat-minigame/assets/sfx/';
      }
    }
    return null;
  }

  _resolveAssetUrl(assetFile) {
    const base = this._getAssetBasePath();
    if (!base || !assetFile) return null;
    return base + assetFile;
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        try {
          const p = this.ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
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

  _initMasterBus(ctx) {
    try {
      const masterGain = typeof ctx.createGain === 'function' ? ctx.createGain() : null;
      if (!masterGain) {
        this._masterInput = ctx.destination;
        return;
      }
      if (masterGain.gain && typeof masterGain.gain.setValueAtTime === 'function') {
        masterGain.gain.setValueAtTime(0.90, ctx.currentTime || 0);
      }
      // R8 温和并发压限保护（防止多行消除 + 连续宝石叠加产生手机破音或 duang 轰鸣）
      let chainHead = masterGain;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        const t0 = ctx.currentTime || 0;
        if (comp.threshold && typeof comp.threshold.setValueAtTime === 'function') comp.threshold.setValueAtTime(-7, t0);
        if (comp.knee && typeof comp.knee.setValueAtTime === 'function') comp.knee.setValueAtTime(14, t0);
        if (comp.ratio && typeof comp.ratio.setValueAtTime === 'function') comp.ratio.setValueAtTime(3.5, t0);
        if (comp.attack && typeof comp.attack.setValueAtTime === 'function') comp.attack.setValueAtTime(0.010, t0);
        if (comp.release && typeof comp.release.setValueAtTime === 'function') comp.release.setValueAtTime(0.14, t0);
        comp.connect(masterGain);
        chainHead = comp;
      }
      if (typeof ctx.createBiquadFilter === 'function') {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        if (lpf.frequency && typeof lpf.frequency.setValueAtTime === 'function') {
          lpf.frequency.setValueAtTime(MASTER_LPF_HZ, ctx.currentTime || 0);
        }
        if (lpf.Q && typeof lpf.Q.setValueAtTime === 'function') {
          lpf.Q.setValueAtTime(MASTER_LPF_Q, ctx.currentTime || 0);
        }
        lpf.connect(chainHead);
        masterGain.connect(ctx.destination);
        this._masterInput = lpf;
      } else {
        masterGain.connect(ctx.destination);
        this._masterInput = chainHead;
      }
    } catch (_) {
      this._masterInput = ctx.destination;
    }
  }

  _getOutputNode(ctx) {
    return this._masterInput || ctx.destination;
  }

  _decodeArrayBuffer(ctx, arrayBuffer) {
    if (!ctx || typeof ctx.decodeAudioData !== 'function' || !arrayBuffer) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      try {
        let settled = false;
        const done = (buf) => {
          if (!settled) {
            settled = true;
            resolve(buf || null);
          }
        };
        const ret = ctx.decodeAudioData(arrayBuffer, done, () => done(null));
        if (ret && typeof ret.then === 'function') {
          ret.then(done, () => done(null));
        }
      } catch (_) {
        resolve(null);
      }
    });
  }

  _loadDecodedAsset(assetFile) {
    if (!assetFile) return Promise.resolve(null);
    if (this._decodedBuffers.has(assetFile)) {
      return Promise.resolve(this._decodedBuffers.get(assetFile));
    }
    if (this._loadingPromises.has(assetFile)) {
      return this._loadingPromises.get(assetFile);
    }

    const url = this._resolveAssetUrl(assetFile);
    const ctx = this._ensureContext();
    if (!url || !ctx || typeof ctx.decodeAudioData !== 'function') {
      return Promise.resolve(null);
    }

    let promise = null;

    // 1) 微信小游戏：wx.getFileSystemManager().readFile() + WebAudio decodeAudioData()（slice(0) 防 ArrayBuffer detach）
    if (typeof wx !== 'undefined' && typeof wx.getFileSystemManager === 'function') {
      promise = new Promise((resolve) => {
        try {
          const fsm = wx.getFileSystemManager();
          const tryRead = (filePath, allowLeadingSlashRetry) => {
            fsm.readFile({
              filePath,
              success: (res) => {
                const raw = res && res.data;
                const ab = raw && typeof raw.slice === 'function' ? raw.slice(0) : raw;
                this._decodeArrayBuffer(ctx, ab).then((buf) => {
                  if (buf) {
                    this._decodedBuffers.set(assetFile, buf);
                    this._decodeStats.ok += 1;
                  } else {
                    this._decodeStats.fail += 1;
                  }
                  resolve(buf || null);
                });
              },
              fail: () => {
                if (allowLeadingSlashRetry && !filePath.startsWith('/')) {
                  tryRead('/' + filePath, false);
                } else {
                  this._decodeStats.fail += 1;
                  resolve(null);
                }
              },
            });
          };
          tryRead(url, true);
        } catch (_) {
          this._decodeStats.fail += 1;
          resolve(null);
        }
      });
    } else if (typeof fetch === 'function') {
      // 2) 浏览器 HTTP/HTTPS：fetch('wechat-minigame/assets/sfx/<file>') + decodeAudioData()
      promise = fetch(url)
        .then((resp) => (resp && resp.ok ? resp.arrayBuffer() : null))
        .then((ab) => (ab ? this._decodeArrayBuffer(ctx, ab) : null))
        .then((buf) => {
          if (buf) this._decodedBuffers.set(assetFile, buf);
          return buf || null;
        })
        .catch(() => null);
    } else {
      return Promise.resolve(null);
    }

    const tracked = promise.finally(() => {
      this._loadingPromises.delete(assetFile);
    });
    this._loadingPromises.set(assetFile, tracked);
    return tracked;
  }

  preloadAll() {
    if (this._preloaded) return;
    const base = this._getAssetBasePath();
    if (!base) return;
    this._preloaded = true;
    const files = Object.values(SFX_MANIFEST).concat(Object.values(VOICE_MANIFEST).map((v) => v.file));
    for (const file of files) {
      this._loadDecodedAsset(file);
    }
  }

  _playDecodedBuffer(ctx, audioBuf, opts) {
    if (!ctx || !audioBuf || typeof ctx.createBufferSource !== 'function') return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      const rate = opts && opts.playbackRate ? opts.playbackRate : 1.0;
      if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
        src.playbackRate.setValueAtTime(rate, ctx.currentTime || 0);
      } else if (src.playbackRate && typeof src.playbackRate.value === 'number') {
        src.playbackRate.value = rate;
      }

      const gainVal = opts && opts.gain !== undefined ? opts.gain : 1.0;
      const outNode = this._getOutputNode(ctx);
      if (typeof ctx.createGain === 'function' && gainVal !== 1.0) {
        const g = ctx.createGain();
        if (g.gain && typeof g.gain.setValueAtTime === 'function') {
          g.gain.setValueAtTime(gainVal, ctx.currentTime || 0);
        } else if (g.gain) {
          g.gain.value = gainVal;
        }
        src.connect(g);
        g.connect(outNode);
      } else {
        src.connect(outNode);
      }

      const startAt = (ctx.currentTime || 0) + Math.max(0, (opts && opts.delayMs) || 0) / 1000;
      src.start(startAt);
      return true;
    } catch (_) {
      return false;
    }
  }

  _playViaWxInnerAudioPool(assetFile, opts) {
    if (typeof wx === 'undefined' || typeof wx.createInnerAudioContext !== 'function') {
      return false;
    }
    this._configureWxAudioOption();
    const url = this._resolveAssetUrl(assetFile);
    if (!url) return false;

    const releaseSlot = (slot) => {
      if (!slot) return;
      slot.busy = false;
      if (slot.busyTimer && typeof clearTimeout === 'function') {
        clearTimeout(slot.busyTimer);
        slot.busyTimer = null;
      }
    };

    const trigger = () => {
      try {
        let slot = this._innerAudioPool.find((item) => !item.busy);
        if (!slot && this._innerAudioPool.length < MAX_INNER_AUDIO_POOL) {
          let inner = null;
          try {
            inner = wx.createInnerAudioContext({ useWebAudioImplement: true });
          } catch (_) {
            inner = wx.createInnerAudioContext();
          }
          if (!inner) return false;
          try {
            if ('obeyMuteSwitch' in inner) inner.obeyMuteSwitch = false;
          } catch (_) {}
          slot = { inner, busy: false, busyTimer: null, lastSrc: '' };
          if (typeof inner.onEnded === 'function') {
            inner.onEnded(() => releaseSlot(slot));
          }
          if (typeof inner.onError === 'function') {
            inner.onError(() => releaseSlot(slot));
          }
          this._innerAudioPool.push(slot);
        }
        if (!slot) {
          slot = this._innerAudioPool[0];
          releaseSlot(slot);
          if (slot && slot.inner && typeof slot.inner.stop === 'function') {
            try { slot.inner.stop(); } catch (_) {}
          }
        }
        if (!slot || !slot.inner) return false;
        if (slot.lastSrc && slot.lastSrc !== url && typeof slot.inner.stop === 'function') {
          try { slot.inner.stop(); } catch (_) {}
        }
        slot.busy = true;
        slot.lastSrc = url;
        slot.inner.src = url;
        if (opts && opts.gain !== undefined) {
          slot.inner.volume = Math.max(0, Math.min(1, opts.gain));
        }
        // R8 真机反金属加固：InnerAudioContext 严禁对短音效施加非 1.0 变速，避免 iOS AVPlayer 时间拉伸产生金属电音
        if ('playbackRate' in slot.inner) {
          slot.inner.playbackRate = 1.0;
        }
        if (typeof slot.inner.play === 'function') {
          slot.inner.play();
        }
        // 安全释放兜底：部分 iOS 微信版本对 <150ms 短音效偶发漏回调 onEnded，防止复用池卡死
        if (slot.busy && typeof setTimeout === 'function') {
          if (slot.busyTimer && typeof clearTimeout === 'function') clearTimeout(slot.busyTimer);
          slot.busyTimer = setTimeout(() => releaseSlot(slot), 1200);
          if (slot.busyTimer && typeof slot.busyTimer.unref === 'function') {
            slot.busyTimer.unref();
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    };

    const delayMs = Math.max(0, (opts && opts.delayMs) || 0);
    if (delayMs > 0 && typeof setTimeout === 'function') {
      setTimeout(trigger, delayMs);
      return true;
    }
    return trigger();
  }

  /**
   * 统一可观测播放钩子（极其重要！）
   * 每次触发音效或中文播报均经过此方法，供本机 E2E 录屏按精确时间戳混音真实 MP3。
   * @param {string} eventName
   * @param {string} assetFile
   * @param {object} [opts] { gain, playbackRate, delayMs, category, params }
   */
  _playAssetEvent(eventName, assetFile, opts) {
    if (!this.sfxEnabled || this._adSuspended) return false;
    const o = Object.assign(
      { gain: 1.0, playbackRate: 1.0, delayMs: 0, category: 'sfx', params: {} },
      opts || {}
    );

    const ctx = this._ensureContext();

    // 1) 命中已预解码 WebAudio AudioBuffer：零延迟并发播放真实 CBR MP3
    if (ctx && this._decodedBuffers.has(assetFile)) {
      if (this._playDecodedBuffer(ctx, this._decodedBuffers.get(assetFile), o)) {
        return true;
      }
    }

    // 2) 微信真机环境：严格只播真实 MP3（后台触发 WebAudio 解码 + 即时走 useWebAudioImplement InnerAudio 池），
    //    绝不静默回退到旧电子合成器 renderSfxBuffer()！
    if (typeof wx !== 'undefined') {
      this._configureWxAudioOption();
      if (ctx && typeof ctx.decodeAudioData === 'function' && typeof wx.getFileSystemManager === 'function') {
        this._loadDecodedAsset(assetFile);
      }
      return this._playViaWxInnerAudioPool(assetFile, o);
    }

    // 3) 浏览器 HTTP/HTTPS：异步加载解码并播放真实 MP3
    const url = this._resolveAssetUrl(assetFile);
    if (ctx && url && typeof fetch === 'function' && typeof ctx.decodeAudioData === 'function') {
      this._loadDecodedAsset(assetFile).then((buf) => {
        if (buf && this.sfxEnabled) {
          this._playDecodedBuffer(ctx, buf, o);
        }
      });
      return true;
    }

    // 4) 仅离线/无 URL/单测极端降级环境才允许走轻量本地缓冲，绝不影响微信真机
    if (ctx && typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function' && o.category !== 'voice') {
      try {
        const sr = ctx.sampleRate || DEFAULT_SAMPLE_RATE;
        const samples = renderSfxBuffer(eventName, o.params, sr);
        const ab = ctx.createBuffer(1, samples.length, sr);
        if (typeof ab.copyToChannel === 'function') ab.copyToChannel(samples, 0);
        else if (typeof ab.getChannelData === 'function') ab.getChannelData(0).set(samples);
        return this._playDecodedBuffer(ctx, ab, o);
      } catch (_) {
        return false;
      }
    }
    return false;
  }

  /**
   * 中文人声播报智能防重叠调度（严格受 sfxEnabled && voiceEnabled === true 双重控制，独立 >=900ms 冷却，高优先级事件优先）
   */
  _tryPlayVoice(voiceKey, opts) {
    if (!this.sfxEnabled || this.voiceEnabled !== true || this._adSuspended) return false;
    const spec = VOICE_MANIFEST[voiceKey];
    if (!spec) return false;

    const now = this._nowFn();
    const elapsed = now - this._lastVoiceAt;
    const priority = spec.priority || 1;
    const isHighPriority = priority >= 10; // allclear / win

    if (elapsed < this._voiceCooldownMs && !(isHighPriority && priority > this._lastVoicePriority)) {
      return false;
    }

    this._lastVoiceAt = now;
    this._lastVoicePriority = priority;

    return this._playAssetEvent(`voice_${voiceKey}`, spec.file, {
      gain: (opts && opts.gain) !== undefined ? opts.gain : 0.96,
      playbackRate: 1.0,
      delayMs: (opts && opts.delayMs) !== undefined ? opts.delayMs : 44,
      category: 'voice',
      params: { voiceKey, text: spec.text, priority },
    });
  }

  unlock() {
    this._configureWxAudioOption();
    const ctx = this._ensureContext();
    this.preloadAll();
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

  setVoiceEnabled(enabled) {
    this.voiceEnabled = enabled === true;
  }

  setVibrateEnabled(enabled) {
    this.vibrateEnabled = !!enabled;
  }

  pauseForAd() {
    this._adSuspended = true;
    this._bgmWasRunningBeforeAd = !!this._bgmTimer;
    this.stopBgm();
    if (this.ctx && typeof this.ctx.suspend === 'function') {
      try {
        const p = this.ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
    for (const slot of this._innerAudioPool) {
      if (slot && slot.inner && typeof slot.inner.pause === 'function') {
        try { slot.inner.pause(); } catch (_) {}
      }
    }
  }

  resumeAfterAd() {
    this._adSuspended = false;
    if (this.ctx && typeof this.ctx.resume === 'function') {
      try {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
    if (this.bgmEnabled && this._bgmWasRunningBeforeAd) {
      this.startBgm();
    }
    this._bgmWasRunningBeforeAd = false;
  }

  startBgm() {
    if (!this.bgmEnabled || this._bgmTimer) return;
    if (typeof setInterval !== 'function') return;
    this._bgmTimer = setInterval(() => {
      if (!this.bgmEnabled) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state === 'suspended') return;
      if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
      try {
        const sr = ctx.sampleRate || DEFAULT_SAMPLE_RATE;
        const step = this._bgmStep;
        const key = `${step}:${sr}`;
        let audioBuf = this._bgmBufCache.get(key);
        if (!audioBuf) {
          const samples = renderBgmStepBuffer(step, sr);
          audioBuf = ctx.createBuffer(1, samples.length, sr);
          if (typeof audioBuf.copyToChannel === 'function') audioBuf.copyToChannel(samples, 0);
          else if (typeof audioBuf.getChannelData === 'function') audioBuf.getChannelData(0).set(samples);
          this._bgmBufCache.set(key, audioBuf);
        }
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(this._getOutputNode(ctx));
        src.start(ctx.currentTime || 0);
        this._bgmStep = (this._bgmStep + 1) % 16;
      } catch (_) {}
    }, BGM_STEP_MS);
  }

  stopBgm() {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  /* ========================= 对外游戏音效触发 API ========================= */

  playTap() {
    this._playAssetEvent('tap', SFX_MANIFEST.tap, {
      gain: 0.84,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: {},
    });
  }

  playPickup(cellCount) {
    const count = Math.max(1, Number(cellCount) || 4);
    this._playAssetEvent('pickup', SFX_MANIFEST.pickup, {
      gain: 0.84,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: { cellCount: count },
    });
  }

  playPlace(cellCount) {
    const count = Math.max(1, Number(cellCount) || 4);
    const isBig = count >= 6;
    this._playAssetEvent('place', isBig ? SFX_MANIFEST.placeBig : SFX_MANIFEST.place, {
      gain: isBig ? 0.86 : 0.82,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: { cellCount: count, isBig },
    });
  }

  playInvalid() {
    this._playAssetEvent('invalid', SFX_MANIFEST.invalid, {
      gain: 0.78,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: {},
    });
  }

  playClear(linesCleared, combo, isCross, isAllClear) {
    const lines = Math.max(1, Math.min(6, Math.round(linesCleared || 1)));
    const cmb = Math.max(1, Math.round(combo || 1));
    const cross = !!isCross;
    this._lastClearAt = this._nowFn();

    // Combo 1..8 对应 clear_c1..c8.mp3；Combo 9+ 继续沿 clear_c8.mp3 以温柔半音倍率上扬
    const fileIdx = Math.min(CLEAR_COMBO_FILES.length - 1, cmb - 1);
    const assetFile = CLEAR_COMBO_FILES[fileIdx];
    const extraSemitones = Math.max(0, Math.min(5, cmb - CLEAR_COMBO_FILES.length));
    const playbackRate = Number(Math.pow(2, extraSemitones / 12).toFixed(4));

    this._playAssetEvent('clear', assetFile, {
      gain: lines >= 3 || cross || cmb >= 5 ? 1.0 : 0.92,
      playbackRate,
      delayMs: 0,
      category: 'clear',
      params: { linesCleared: lines, combo: cmb, isCross: cross, isAllClear: !!isAllClear },
    });

    // 多行 / 十字同消叠加宽幅立体声丝绸长拂「唰——」（+14ms 卡点，温和控益、原速保真防变调）
    if (lines >= 2 || cross) {
      this._playAssetEvent('clearMultiLayer', SFX_MANIFEST.clearMultiLayer, {
        gain: isAllClear ? 0.56 : (lines >= 3 || cross ? 0.72 : 0.62),
        playbackRate: 1.0,
        delayMs: 14,
        category: 'clear',
        params: { linesCleared: lines, combo: cmb, isCross: cross },
      });
    }

    // v8 黄金卡点激昂游戏播音员人声播报（+40~48ms 与消除丝绸清风严丝合缝；全清时让位给高优先级 playAllClear）
    if (!isAllClear) {
      if (cmb >= 8) {
        this._tryPlayVoice('unbelievable', { delayMs: 48, gain: 1.0 });
      } else if (lines >= 4 || cross || cmb >= 6) {
        this._tryPlayVoice('perfect', { delayMs: 45, gain: 0.99 });
      } else if (lines === 3 || cmb >= 4) {
        this._tryPlayVoice('great', { delayMs: 42, gain: 0.99 });
      } else if (lines === 2 || cmb >= 2) {
        this._tryPlayVoice('good', { delayMs: 40, gain: 0.98 });
      }
    }
  }

  playGemCollect(orderIdx) {
    const idx = Math.max(0, Math.round(orderIdx || 0));
    // R8: 至少 42ms 节流错峰 + 原速保真 + 温和衰减增益，避免与 clear_c* 叠成轰鸣或叮叮声
    const delayMs = Math.min(252, idx * 42);
    const gain = Number(Math.max(0.38, 0.56 - idx * 0.04).toFixed(3));
    this._playAssetEvent('gemCollect', SFX_MANIFEST.gemBreak, {
      gain,
      playbackRate: 1.0,
      delayMs,
      category: 'gem',
      params: { orderIdx: idx },
    });
  }

  playGemHit(orderIdx) {
    const idx = Math.max(0, Math.round(orderIdx || 0));
    const fileIdx = Math.min(GEM_HIT_FILES.length - 1, idx);
    const extraSteps = Math.max(0, Math.min(3, idx - (GEM_HIT_FILES.length - 1)));
    const playbackRate = Number(Math.pow(2, extraSteps / 12).toFixed(4));

    // R8: >= 44ms 错峰节流，让多颗宝石连入汇成丝滑温柔的「刷刷刷刷刷」流水感
    const now = this._nowFn();
    const earliestAt = this._lastGemHitScheduledAt + GEM_STAGGER_MIN_MS;
    const scheduledAt = Math.max(now, earliestAt);
    const delayMs = Math.min(260, Math.max(0, Math.round(scheduledAt - now)));
    if (now - this._lastGemHitScheduledAt > 260) {
      this._gemHitBurstCount = 0;
    } else {
      this._gemHitBurstCount += 1;
    }
    this._lastGemHitScheduledAt = now + delayMs;

    // 若刚触发 clear_c*，对重叠宝石轻度让位控益，绝不叠成轰隆隆或刺耳连叮
    const nearClear = now - this._lastClearAt < 180;
    const baseGain = nearClear ? 0.68 : 0.76;
    const gain = Number(Math.max(0.50, baseGain - Math.min(4, this._gemHitBurstCount) * 0.04).toFixed(3));

    this._playAssetEvent('gemHit', GEM_HIT_FILES[fileIdx], {
      gain,
      playbackRate,
      delayMs,
      category: 'gem',
      params: { orderIdx: idx },
    });
  }

  playMilestone() {
    this._playAssetEvent('milestone', SFX_MANIFEST.milestone80, {
      gain: 0.92,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }

  playAllClear() {
    // 与 40ms 顿帧爆裂瞬间精准毫秒卡点（+38ms 绽放璀璨全清竖琴和弦！）
    this._playAssetEvent('allClear', SFX_MANIFEST.allClear, {
      gain: 1.0,
      playbackRate: 1.0,
      delayMs: 38,
      category: 'event',
      params: {},
    });
    this._tryPlayVoice('allclear', { delayMs: 65, gain: 1.0 });
  }

  playWin() {
    this._playAssetEvent('win', SFX_MANIFEST.win, {
      gain: 1.0,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
    this._tryPlayVoice('win', { delayMs: 240, gain: 1.0 });
  }

  playTick() {
    this._playAssetEvent('tick', SFX_MANIFEST.tick, {
      gain: 0.78,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }

  playFail() {
    this._playAssetEvent('fail', SFX_MANIFEST.fail, {
      gain: 0.88,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }

  playReviveBlast() {
    this._playAssetEvent('reviveBlast', SFX_MANIFEST.revive, {
      gain: 0.96,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }
}

module.exports = {
  SoundEngine,
  SFX_MANIFEST,
  VOICE_MANIFEST,
  COMBO_CHORD_SEMITONES,
  COMBO_MAJOR_SCALE_SEMITONES,
  COMBO_MAJOR_SCALE_HZ,
  COMBO_SCALE_HZ,
  GEM_SCALE_HZ,
  MASTER_LPF_HZ,
  MASTER_LPF_Q,
  BGM_STEP_MS,
  BGM_LPF_HZ,
  BGM_ATTACK_SEC,
  GEM_STAGGER_MIN_MS,
  renderSfxBuffer,
  renderBgmStepBuffer,
};
