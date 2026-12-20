'use strict';

/**
 * v5+ 微信真机零失真本地 MP3 并发播放引擎（Item #53 运行时排障彻底加固版）
 * ==============================================================================================
 * 核心架构（彻底修复真机对比视频一致但小游戏里听感异常的全部运行时根因）：
 * 1. 微信真机优先采用「按资源文件隔离的 InnerAudioContext({ useWebAudioImplement: true }) 专槽池」：
 *    - 绝不对同一个 InnerAudioContext 跨文件覆写 .src（彻底根除 iOS AVPlayer 切歌延迟、截断起音、
 *      slot.busy 卡死抢占 slot[0] 爆音与 33 路并发 fs.readFile+decodeAudioData 解码失败）；
 *    - 兼容不支持 useWebAudioImplement 的老基础库或 iOS 高性能模式：自动优雅降级至标准
 *      InnerAudioContext 专槽池（仍严格禁止跨文件改写 .src，超上限 LRU destroy）；
 *    - 首次解锁自动调用 wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true })
 *      并挂载 wx.onAudioInterruptionEnd / wx.onShow 恢复监听；
 *    - 微信与浏览器 HTTP/HTTPS 环境下**严禁静默回退到旧程序化振荡器合成（renderSfxBuffer）**！
 * 2. 默认关闭程序化 BGM（bgmEnabled = false，还原原版 Block Blast 无 BGM 清脆纯净空间）：
 *    - 彻底杜绝 108 BPM 合成马林巴/正弦“叮咚”音持续污染原版音效（玩家仍可在设置面板手动开启）。
 * 3. 零二次变调 + 防多音并发削波破音：
 *    - pickup / place / clear_c1..c8 / clearMultiLayer / gemBreak / gemHit_0..5 均保持原汁原味
 *      playbackRate = 1.0（仅 Combo 9+ 延续升调）；
 *    - 限制单次消除最多触发 2 声克制 gem_break、宝石顶栏命中 >=55ms 错峰防堆叠、里程碑/过关
 *      错峰避让消除主瞬态，微信端施加 0.78 硬件安全余量、WebAudio 总线挂载透明 DynamicsCompressor
 *      防削波限幅器（移除会闷化原声的 BiquadFilter 染色）。
 * 4. 统一可观测播放钩子 _playAssetEvent(eventName, assetFile, opts) + 运行时统计 _runtimeStats。
 */

const MASTER_LPF_HZ = 10200;
const MASTER_LPF_Q = 0.65;
const DEFAULT_SAMPLE_RATE = 44100;
const C4_HZ = 261.6255653005986;
const TWO_PI = Math.PI * 2;
const VOICE_COOLDOWN_MS = 900;
const MAX_INNER_AUDIO_POOL = 10;
const MAX_WX_SLOTS_WEBAUDIO = 32;
const MAX_WX_SLOTS_LEGACY = 10;
const WX_HEADROOM_GAIN = 0.78;
const SLOT_BUSY_SAFETY_MS = 2200;
const GEM_HIT_MIN_GAP_MS = 55;
const GEM_BREAK_MAX_PER_CLEAR = 2;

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

// 高频可能重叠的短音效允许按资源文件最多保留 2 个专槽，避免二次触发截断尾音
const OVERLAPPABLE_SFX = new Set([
  SFX_MANIFEST.tap,
  SFX_MANIFEST.pickup,
  SFX_MANIFEST.place,
  SFX_MANIFEST.placeBig,
  SFX_MANIFEST.gemBreak,
  ...CLEAR_COMBO_FILES,
  ...GEM_HIT_FILES,
]);

// 微信端首次解锁时温和预热的 8 条最高频核心音效
const WX_PREWARM_FILES = [
  SFX_MANIFEST.tap,
  SFX_MANIFEST.pickup,
  SFX_MANIFEST.place,
  SFX_MANIFEST.placeBig,
  SFX_MANIFEST.invalid,
  SFX_MANIFEST.clearC1,
  SFX_MANIFEST.clearC2,
  SFX_MANIFEST.clearC3,
];

// 轻快柔和 BGM（108 BPM 马林巴/拨弦点缀；默认关闭，仅当玩家在设置面板手动开启时才播放）
const BGM_BPM = 108;
const BGM_STEP_MS = Math.round(60000 / BGM_BPM); // ~556ms
const BGM_CHORDS = [
  { bass: 130.81, notes: [523.25, 659.25, 783.99, 659.25] }, // C
  { bass: 110.00, notes: [440.00, 523.25, 659.25, 523.25] }, // Am
  { bass: 87.31,  notes: [349.23, 440.00, 523.25, 440.00] }, // F
  { bass: 98.00,  notes: [392.00, 493.88, 587.33, 493.88] }, // G
];

/* ========================= 轻量向后兼容 DSP 导出（仅供显式开启 BGM 与旧单测兼容） ========================= */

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
 * 轻量向后兼容 SFX 缓冲导出（仅供离线无头单测兼容，微信与浏览器运行时严禁静默回退至此合成器）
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

/**
 * 极轻柔退居二线的温润花梨木马林巴/尼龙竖琴氛围 BGM 单步缓冲（仅当玩家显式开启 bgmEnabled 时使用）
 */
function renderBgmStepBuffer(stepIndex, sampleRate) {
  const sr = Math.max(8000, Math.round(sampleRate || DEFAULT_SAMPLE_RATE));
  const step = ((Math.floor(stepIndex || 0) % 16) + 16) % 16;
  const chordIdx = Math.floor(step / 4) % BGM_CHORDS.length;
  const noteIdx = step % 4;
  const chord = BGM_CHORDS[chordIdx];
  const freq = chord.notes[noteIdx];

  const buf = new Float32Array(Math.ceil(0.38 * sr));
  _addSimpleCelesta(buf, sr, freq, 0, 0.34, 0.115, 0.044);
  if (noteIdx === 0 || noteIdx === 2) {
    _addSimpleCelesta(buf, sr, freq * 0.5, 0.012, 0.28, 0.10, 0.022);
  }
  if (noteIdx === 0) {
    _addSimpleCelesta(buf, sr, chord.bass * 2.0, 0, 0.36, 0.14, 0.036);
  }
  const fade = Math.min(buf.length, 640);
  for (let i = 0; i < fade; i++) {
    buf[buf.length - fade + i] *= (1 - i / fade);
  }
  return buf;
}

/* ========================= SoundEngine 运行时播放引擎 ========================= */

class SoundEngine {
  constructor(opts) {
    const o = opts || {};
    this.ctx = null;
    this._masterInput = null;
    this._masterOutput = null;
    this.masterLpfHz = MASTER_LPF_HZ;
    // 原版 Block Blast 无背景音乐：默认关闭程序化 BGM，杜绝“叮咚”合成音污染原版音效
    this.bgmEnabled = o.bgmEnabled === true;
    this.sfxEnabled = true;
    this.voiceEnabled = o.voiceEnabled === true; // 默认关闭，需在设置面板手动开启
    this.vibrateEnabled = true;
    this._adSuspended = false;
    this._bgmWasRunningBeforeAd = false;
    this._bgmTimer = null;
    this._bgmStep = 0;
    this._bgmBufCache = new Map();

    // 浏览器 WebAudio 预解码缓存
    this._decodedBuffers = new Map();
    this._loadingPromises = new Map();
    this._preloaded = false;

    // 微信端按资源文件隔离的 InnerAudioContext 专槽池（绝不跨文件覆写 .src！）
    this._wxAssetPools = new Map();
    this._innerAudioPool = []; // 扁平视图，便于 pauseForAd / 统计与测试检查
    this._wxUseWebAudioImpl = true;
    this._wxSessionInitialized = false;

    // 宝石防叠音调度状态
    this._lastGemHitScheduledAt = -Infinity;
    this._lastGemBreakAt = -Infinity;

    // 中文人声防重叠调度状态
    this._voiceCooldownMs = o.voiceCooldownMs !== undefined ? o.voiceCooldownMs : VOICE_COOLDOWN_MS;
    this._lastVoiceAt = -Infinity;
    this._lastVoicePriority = 0;
    this._nowFn = typeof o.nowFn === 'function' ? o.nowFn : () => Date.now();

    // 运行时可观测遥测计数（供自动化单测与排障验证：断言 0 次合成回退、100% 命中真 MP3）
    this._runtimeStats = {
      wxInnerPlays: 0,
      wxInnerWebAudioImplPlays: 0,
      wxInnerLegacyPlays: 0,
      wxWebAudioPlays: 0,
      browserWebAudioPlays: 0,
      synthFallbackPlays: 0,
      bgmStepsPlayed: 0,
    };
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

  _initWeChatAudioSession() {
    if (this._wxSessionInitialized || typeof wx === 'undefined') return;
    this._wxSessionInitialized = true;
    try {
      if (typeof wx.setInnerAudioOption === 'function') {
        wx.setInnerAudioOption({
          obeyMuteSwitch: false,
          mixWithOther: true,
        });
      }
    } catch (_) {}

    const resumeAudio = () => {
      if (this._adSuspended) return;
      if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        try {
          const p = this.ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
      }
    };
    try {
      if (typeof wx.onAudioInterruptionEnd === 'function') {
        wx.onAudioInterruptionEnd(resumeAudio);
      }
    } catch (_) {}
    try {
      if (typeof wx.onShow === 'function') {
        wx.onShow(resumeAudio);
      }
    } catch (_) {}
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

  /**
   * 透明母带总线：不加低通染色（保持原版 MP3 原汁原味频响），仅挂透明动态限幅器 + 0.88 安全余量防削波破音
   */
  _initMasterBus(ctx) {
    try {
      const masterGain = typeof ctx.createGain === 'function' ? ctx.createGain() : null;
      if (!masterGain) {
        this._masterInput = ctx.destination;
        this._masterOutput = ctx.destination;
        return;
      }
      if (masterGain.gain && typeof masterGain.gain.setValueAtTime === 'function') {
        masterGain.gain.setValueAtTime(0.88, ctx.currentTime || 0);
      } else if (masterGain.gain) {
        masterGain.gain.value = 0.88;
      }

      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        const t = ctx.currentTime || 0;
        if (comp.threshold && typeof comp.threshold.setValueAtTime === 'function') {
          comp.threshold.setValueAtTime(-3.0, t);
          comp.knee.setValueAtTime(6.0, t);
          comp.ratio.setValueAtTime(8.0, t);
          comp.attack.setValueAtTime(0.002, t);
          comp.release.setValueAtTime(0.08, t);
        }
        comp.connect(masterGain);
        masterGain.connect(ctx.destination);
        this._masterInput = comp;
        this._masterOutput = masterGain;
      } else {
        masterGain.connect(ctx.destination);
        this._masterInput = masterGain;
        this._masterOutput = masterGain;
      }
    } catch (_) {
      this._masterInput = ctx.destination;
      this._masterOutput = ctx.destination;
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

    // 1) 微信小游戏无 InnerAudioContext 时的 WebAudio 备选路径：wx.getFileSystemManager().readFile() + decodeAudioData()
    if (typeof wx !== 'undefined' && typeof wx.getFileSystemManager === 'function') {
      promise = new Promise((resolve) => {
        try {
          const fsm = wx.getFileSystemManager();
          fsm.readFile({
            filePath: url,
            success: (res) => {
              const ab = res && res.data;
              this._decodeArrayBuffer(ctx, ab).then((buf) => {
                if (buf) this._decodedBuffers.set(assetFile, buf);
                resolve(buf || null);
              });
            },
            fail: () => resolve(null),
          });
        } catch (_) {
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

    // 微信端若存在 createInnerAudioContext：仅温和预热 8 条最高频核心音效专槽，绝不 33 路并发撞死 iOS decodeAudioData
    if (typeof wx !== 'undefined') {
      this._initWeChatAudioSession();
      if (typeof wx.createInnerAudioContext === 'function') {
        for (const file of WX_PREWARM_FILES) {
          this._getOrCreateWxAssetSlot(file, true);
        }
        return;
      }
    }

    // 浏览器 HTTP/HTTPS（或仅有 WebAudio 的环境）：分批轻量预解码，避免首帧并发峰值
    const files = Object.values(SFX_MANIFEST).concat(Object.values(VOICE_MANIFEST).map((v) => v.file));
    const batchSize = 4;
    let cursor = 0;
    const loadNextBatch = () => {
      if (cursor >= files.length) return;
      const slice = files.slice(cursor, cursor + batchSize);
      cursor += batchSize;
      Promise.all(slice.map((f) => this._loadDecodedAsset(f))).then(() => {
        if (cursor < files.length) loadNextBatch();
      });
    };
    loadNextBatch();
  }

  _playDecodedBuffer(ctx, audioBuf, opts) {
    if (!ctx || !audioBuf || typeof ctx.createBufferSource !== 'function') return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      const rate = opts && opts.playbackRate ? opts.playbackRate : 1.0;
      if (Math.abs(rate - 1.0) > 0.001) {
        if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
          src.playbackRate.setValueAtTime(rate, ctx.currentTime || 0);
        } else if (src.playbackRate && typeof src.playbackRate.value === 'number') {
          src.playbackRate.value = rate;
        }
      }

      const rawGain = opts && opts.gain !== undefined ? opts.gain : 1.0;
      const gainVal = Math.max(0, Math.min(1.0, rawGain * 0.92));
      const outNode = this._getOutputNode(ctx);
      if (typeof ctx.createGain === 'function') {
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

  /* ========================= 微信专槽 InnerAudioContext 池（零跨文件 .src 覆写） ========================= */

  _evictOldestWxSlotIfNeeded() {
    const cap = this._wxUseWebAudioImpl ? MAX_WX_SLOTS_WEBAUDIO : MAX_WX_SLOTS_LEGACY;
    if (this._innerAudioPool.length < cap) return;

    const now = this._nowFn();
    let victim = null;
    for (const slot of this._innerAudioPool) {
      const isIdle = !slot.busy || now >= slot.busyUntil;
      if (!victim) {
        victim = slot;
      } else {
        const victimIdle = !victim.busy || now >= victim.busyUntil;
        if (isIdle && !victimIdle) {
          victim = slot;
        } else if (isIdle === victimIdle && slot.lastUsedAt < victim.lastUsedAt) {
          victim = slot;
        }
      }
    }
    if (!victim) return;
    this._destroyWxSlot(victim);
  }

  _destroyWxSlot(slot) {
    if (!slot) return;
    const pool = this._wxAssetPools.get(slot.assetFile);
    if (pool) {
      const idx = pool.indexOf(slot);
      if (idx >= 0) pool.splice(idx, 1);
      if (pool.length === 0) this._wxAssetPools.delete(slot.assetFile);
    }
    const flatIdx = this._innerAudioPool.indexOf(slot);
    if (flatIdx >= 0) this._innerAudioPool.splice(flatIdx, 1);
    if (slot.inner) {
      try { if (typeof slot.inner.stop === 'function') slot.inner.stop(); } catch (_) {}
      try { if (typeof slot.inner.destroy === 'function') slot.inner.destroy(); } catch (_) {}
    }
  }

  _createWxSlot(assetFile, url, preferWebAudioImpl) {
    if (typeof wx === 'undefined' || typeof wx.createInnerAudioContext !== 'function') return null;
    this._evictOldestWxSlotIfNeeded();

    let inner = null;
    let usedWebAudioImpl = false;
    if (preferWebAudioImpl && this._wxUseWebAudioImpl) {
      try {
        inner = wx.createInnerAudioContext({ useWebAudioImplement: true });
        usedWebAudioImpl = true;
      } catch (_) {
        this._wxUseWebAudioImpl = false;
        inner = null;
      }
    }
    if (!inner) {
      try {
        inner = wx.createInnerAudioContext();
        usedWebAudioImpl = false;
      } catch (_) {
        return null;
      }
    }

    const slot = {
      assetFile,
      url,
      inner,
      busy: false,
      busyUntil: 0,
      lastUsedAt: this._nowFn(),
      useWebAudioImpl: usedWebAudioImpl,
      _retriedLegacy: false,
      _lastOpts: null,
    };

    // 关键：.src 仅在专槽创建时赋值一次，终生绝不覆写为其他音频文件！
    inner.src = url;
    if ('obeyMuteSwitch' in inner) {
      try { inner.obeyMuteSwitch = false; } catch (_) {}
    }

    if (typeof inner.onEnded === 'function') {
      inner.onEnded(() => {
        slot.busy = false;
        slot.busyUntil = 0;
      });
    }
    if (typeof inner.onStop === 'function') {
      inner.onStop(() => {
        slot.busy = false;
        slot.busyUntil = 0;
      });
    }
    if (typeof inner.onError === 'function') {
      inner.onError(() => {
        slot.busy = false;
        slot.busyUntil = 0;
        // 若 useWebAudioImplement: true 在老基础库或 iOS 高性能模式触发报错，自动降级标准 InnerAudioContext 并重试一次
        if (slot.useWebAudioImpl && !slot._retriedLegacy) {
          this._wxUseWebAudioImpl = false;
          const retryOpts = slot._lastOpts;
          this._destroyWxSlot(slot);
          if (retryOpts && this.sfxEnabled && !this._adSuspended) {
            const legacySlot = this._createWxSlot(assetFile, url, false);
            if (legacySlot) {
              legacySlot._retriedLegacy = true;
              this._fireWxSlot(legacySlot, retryOpts);
            }
          }
        }
      });
    }

    let pool = this._wxAssetPools.get(assetFile);
    if (!pool) {
      pool = [];
      this._wxAssetPools.set(assetFile, pool);
    }
    pool.push(slot);
    this._innerAudioPool.push(slot);
    return slot;
  }

  _getOrCreateWxAssetSlot(assetFile, prewarmOnly) {
    const url = this._resolveAssetUrl(assetFile);
    if (!url) return null;
    const now = this._nowFn();
    const pool = this._wxAssetPools.get(assetFile) || [];

    // 释放超时未收到 onEnded 的防卡死槽位
    for (const s of pool) {
      if (s.busy && now >= s.busyUntil) {
        s.busy = false;
        s.busyUntil = 0;
      }
    }

    const idle = pool.find((s) => !s.busy);
    if (idle) return idle;
    if (prewarmOnly && pool.length >= 1) return pool[0];

    const maxPerAsset = (this._wxUseWebAudioImpl && OVERLAPPABLE_SFX.has(assetFile)) ? 2 : 1;
    if (pool.length < maxPerAsset) {
      return this._createWxSlot(assetFile, url, this._wxUseWebAudioImpl);
    }

    // 同文件两槽都在播：挑选最早启动的同文件专槽重新触发（仍不改 .src！）
    let oldest = pool[0];
    for (let i = 1; i < pool.length; i++) {
      if (pool[i].lastUsedAt < oldest.lastUsedAt) oldest = pool[i];
    }
    return oldest || null;
  }

  _fireWxSlot(slot, opts) {
    if (!slot || !slot.inner) return false;
    const inner = slot.inner;
    const now = this._nowFn();
    try {
      if (slot.busy && typeof inner.stop === 'function') {
        inner.stop();
      }
      const rawGain = opts && opts.gain !== undefined ? opts.gain : 1.0;
      inner.volume = Math.max(0, Math.min(1, Number((rawGain * WX_HEADROOM_GAIN).toFixed(4))));

      // 严禁对默认 1.0 倍速或 iOS useWebAudioImplement 槽写入 playbackRate（避免变调/报错）
      const rate = opts && opts.playbackRate !== undefined ? opts.playbackRate : 1.0;
      if (Math.abs(rate - 1.0) > 0.001 && !slot.useWebAudioImpl && 'playbackRate' in inner) {
        inner.playbackRate = Math.max(0.5, Math.min(2.0, rate));
      }

      slot.busy = true;
      slot.busyUntil = now + SLOT_BUSY_SAFETY_MS;
      slot.lastUsedAt = now;
      slot._lastOpts = opts;

      if (typeof inner.play === 'function') {
        inner.play();
      }
      this._runtimeStats.wxInnerPlays++;
      if (slot.useWebAudioImpl) this._runtimeStats.wxInnerWebAudioImplPlays++;
      else this._runtimeStats.wxInnerLegacyPlays++;
      return true;
    } catch (_) {
      slot.busy = false;
      slot.busyUntil = 0;
      return false;
    }
  }

  _playViaWxInnerAudioPool(assetFile, opts) {
    if (typeof wx === 'undefined' || typeof wx.createInnerAudioContext !== 'function') {
      return false;
    }
    const url = this._resolveAssetUrl(assetFile);
    if (!url) return false;

    const trigger = () => {
      if (!this.sfxEnabled || this._adSuspended) return false;
      const slot = this._getOrCreateWxAssetSlot(assetFile, false);
      if (!slot) return false;
      return this._fireWxSlot(slot, opts);
    };

    const delayMs = Math.max(0, (opts && opts.delayMs) || 0);
    if (delayMs > 0 && typeof setTimeout === 'function') {
      setTimeout(trigger, delayMs);
      return true;
    }
    return trigger();
  }

  /**
   * 统一可观测播放钩子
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

    // 1) 微信小游戏环境：优先专槽 InnerAudioContext({ useWebAudioImplement: true })，彻底绕开 iOS decodeAudioData 坑与合成兜底
    if (typeof wx !== 'undefined') {
      this._initWeChatAudioSession();

      if (typeof wx.createInnerAudioContext === 'function') {
        return this._playViaWxInnerAudioPool(assetFile, o);
      }

      // 仅当模拟/特殊微信环境未提供 createInnerAudioContext 时，使用 wx.createWebAudioContext + FileSystemManager
      const ctx = this._ensureContext();
      if (ctx && this._decodedBuffers.has(assetFile)) {
        const ok = this._playDecodedBuffer(ctx, this._decodedBuffers.get(assetFile), o);
        if (ok) this._runtimeStats.wxWebAudioPlays++;
        return ok;
      }
      if (ctx && typeof ctx.decodeAudioData === 'function' && typeof wx.getFileSystemManager === 'function') {
        this._loadDecodedAsset(assetFile).then((buf) => {
          if (buf && this.sfxEnabled && !this._adSuspended) {
            if (this._playDecodedBuffer(ctx, buf, o)) {
              this._runtimeStats.wxWebAudioPlays++;
            }
          }
        });
        return true;
      }
      // 微信端绝对禁止静默回退到旧程序化振荡器合成（renderSfxBuffer）！
      return false;
    }

    // 2) 浏览器 HTTP/HTTPS：100% 走真实 MP3 fetch + WebAudio decodeAudioData 预解码播放（同样禁止静默回退合成器）
    const url = this._resolveAssetUrl(assetFile);
    if (url) {
      const ctx = this._ensureContext();
      if (!ctx) return false;
      if (this._decodedBuffers.has(assetFile)) {
        const ok = this._playDecodedBuffer(ctx, this._decodedBuffers.get(assetFile), o);
        if (ok) this._runtimeStats.browserWebAudioPlays++;
        return ok;
      }
      if (typeof fetch === 'function' && typeof ctx.decodeAudioData === 'function') {
        this._loadDecodedAsset(assetFile).then((buf) => {
          if (buf && this.sfxEnabled && !this._adSuspended) {
            if (this._playDecodedBuffer(ctx, buf, o)) {
              this._runtimeStats.browserWebAudioPlays++;
            }
          }
        });
        return true;
      }
      return false;
    }

    // 3) 离线/Node 无头单测环境：优雅不抛错
    const ctx = this._ensureContext();
    if (ctx && typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function' && o.category !== 'voice') {
      try {
        const sr = ctx.sampleRate || DEFAULT_SAMPLE_RATE;
        const samples = renderSfxBuffer(eventName, o.params, sr);
        const ab = ctx.createBuffer(1, samples.length, sr);
        if (typeof ab.copyToChannel === 'function') ab.copyToChannel(samples, 0);
        else if (typeof ab.getChannelData === 'function') ab.getChannelData(0).set(samples);
        const ok = this._playDecodedBuffer(ctx, ab, o);
        if (ok) this._runtimeStats.synthFallbackPlays++;
        return ok;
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
    if (typeof wx !== 'undefined') {
      this._initWeChatAudioSession();
    } else {
      this._ensureContext();
    }
    this.preloadAll();
    // 仅当玩家显式手动开启 bgmEnabled 时才启动柔和背景音（默认 false，绝不自启）
    if (this.bgmEnabled && !this._bgmTimer) {
      this._ensureContext();
      this.startBgm();
    }
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = !!enabled;
    if (this.bgmEnabled) {
      this._ensureContext();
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
      if (!this.bgmEnabled || this._adSuspended) return;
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
        this._runtimeStats.bgmStepsPlayed++;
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
      gain: 0.82,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: {},
    });
  }

  playPickup(cellCount) {
    const count = Math.max(1, Number(cellCount) || 4);
    // 严格保持原版 1.0 音高，不再对大块做 0.94 二次变调
    this._playAssetEvent('pickup', SFX_MANIFEST.pickup, {
      gain: 0.86,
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
      gain: isBig ? 0.92 : 0.86,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'ops',
      params: { cellCount: count, isBig },
    });
  }

  playInvalid() {
    this._playAssetEvent('invalid', SFX_MANIFEST.invalid, {
      gain: 0.80,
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

    // Combo 1..8 严格 1.0 原声命中 clear_c1..c8.mp3；仅 Combo 9+ 延续半音上扬
    const fileIdx = Math.min(CLEAR_COMBO_FILES.length - 1, cmb - 1);
    const assetFile = CLEAR_COMBO_FILES[fileIdx];
    const extraSemitones = Math.max(0, Math.min(7, cmb - CLEAR_COMBO_FILES.length));
    const playbackRate = extraSemitones > 0 ? Number(Math.pow(2, extraSemitones / 12).toFixed(4)) : 1.0;

    this._playAssetEvent('clear', assetFile, {
      gain: lines >= 3 || cross || cmb >= 5 ? 1.0 : 0.90,
      playbackRate,
      delayMs: 0,
      category: 'clear',
      params: { linesCleared: lines, combo: cmb, isCross: cross, isAllClear: !!isAllClear },
    });

    // 多行 / 十字同消克制叠加星光层（+14ms，1.0 原声不二次变调，降增益至 0.42–0.52 防堆爆扬声器）
    if (lines >= 2 || cross) {
      this._playAssetEvent('clearMultiLayer', SFX_MANIFEST.clearMultiLayer, {
        gain: lines >= 3 || cross ? 0.52 : 0.42,
        playbackRate: 1.0,
        delayMs: 14,
        category: 'clear',
        params: { linesCleared: lines, combo: cmb, isCross: cross },
      });
    }

    // 中文人声播报（受 voiceEnabled === true 严格门控，默认关闭）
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
    // 单次消除最多触发 2 声克制宝石破箱清脆点缀，杜绝 5-8 颗宝石 0ms 同时叠爆手机扬声器
    if (idx >= GEM_BREAK_MAX_PER_CLEAR) return;
    const now = this._nowFn();
    if (idx === 0 && now - this._lastGemBreakAt < 45) return;
    this._lastGemBreakAt = now;

    this._playAssetEvent('gemCollect', SFX_MANIFEST.gemBreak, {
      gain: 0.48,
      playbackRate: 1.0,
      delayMs: idx === 0 ? 48 : 108,
      category: 'gem',
      params: { orderIdx: idx },
    });
  }

  playGemHit(orderIdx) {
    const idx = Math.max(0, Math.round(orderIdx || 0));
    const fileIdx = Math.min(GEM_HIT_FILES.length - 1, idx);
    const extraSteps = Math.max(0, Math.min(4, idx - (GEM_HIT_FILES.length - 1)));
    const playbackRate = extraSteps > 0 ? Number(Math.pow(2, extraSteps / 12).toFixed(4)) : 1.0;

    // 顶栏宝石到达防重叠错峰（相邻命中至少间隔 55ms，清脆连珠绝不叠爆）
    const now = this._nowFn();
    const earliestAt = this._lastGemHitScheduledAt + GEM_HIT_MIN_GAP_MS;
    const targetAt = Math.max(now, earliestAt);
    const delayMs = Math.min(180, Math.max(0, Math.round(targetAt - now)));
    this._lastGemHitScheduledAt = now + delayMs;

    this._playAssetEvent('gemHit', GEM_HIT_FILES[fileIdx], {
      gain: 0.72,
      playbackRate,
      delayMs,
      category: 'gem',
      params: { orderIdx: idx },
    });
  }

  playMilestone() {
    // 错峰 +180ms 避开消除主瞬态，清脆绽放不撞音
    this._playAssetEvent('milestone', SFX_MANIFEST.milestone80, {
      gain: 0.72,
      playbackRate: 1.0,
      delayMs: 180,
      category: 'event',
      params: {},
    });
  }

  playAllClear() {
    // 与 40ms 顿帧爆裂瞬间精准毫秒卡点（+38ms 绽放璀璨全清竖琴和弦）
    this._playAssetEvent('allClear', SFX_MANIFEST.allClear, {
      gain: 0.86,
      playbackRate: 1.0,
      delayMs: 38,
      category: 'event',
      params: {},
    });
    this._tryPlayVoice('allclear', { delayMs: 65, gain: 1.0 });
  }

  playWin() {
    // 错峰 +120ms 紧随最后一击消除绽放过关木琴瀑布，杜绝与 clear_c* 0ms 对撞削波
    this._playAssetEvent('win', SFX_MANIFEST.win, {
      gain: 0.92,
      playbackRate: 1.0,
      delayMs: 120,
      category: 'event',
      params: {},
    });
    this._tryPlayVoice('win', { delayMs: 240, gain: 1.0 });
  }

  playTick() {
    this._playAssetEvent('tick', SFX_MANIFEST.tick, {
      gain: 0.76,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }

  playFail() {
    this._playAssetEvent('fail', SFX_MANIFEST.fail, {
      gain: 0.84,
      playbackRate: 1.0,
      delayMs: 0,
      category: 'event',
      params: {},
    });
  }

  playReviveBlast() {
    this._playAssetEvent('reviveBlast', SFX_MANIFEST.revive, {
      gain: 0.90,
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
  WX_HEADROOM_GAIN,
  GEM_HIT_MIN_GAP_MS,
  GEM_BREAK_MAX_PER_CLEAR,
  renderSfxBuffer,
  renderBgmStepBuffer,
};
