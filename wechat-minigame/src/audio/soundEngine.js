'use strict';

/**
 * v2 纯程序化 WebAudio / 微信 wx.createWebAudioContext() 丝滑音色合成引擎
 * 严格对标 reference-v2/audio-timbre-analysis.md 44.1kHz 真机音轨频谱实测：
 * - 零外部 MP3/WAV 文件，纯节点 + 内存短白噪缓冲区合成
 * - 统一暖音母线（Lowpass 5200Hz），自动兼容无 createBiquadFilter 的低版本环境
 * - 大调五声音阶 12 级连击升调（C4 -> D6），随连击打开滤波器并叠入晶石泛音
 * - 统一通过 _playTone / _playNoise 调度发声，便于单测与有声视频 1:1 采集还原
 */
const COMBO_SCALE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.00, // A5
  1046.50, // C6
  1174.66, // D6
];

// 水晶钟琴宝石入账音阶（C6 -> C7 大调五声音阶）
const GEM_SCALE_HZ = [
  1046.50, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.00, // A6
  2093.00, // C7
];

// 106 BPM 柔和暖电钢琴 / 马林巴分解和弦进行（Cadd9 -> Am7 -> Fmaj7 -> G6）
const BGM_CHORDS = [
  { bass: 130.81, notes: [261.63, 293.66, 329.63, 392.00] }, // Cadd9
  { bass: 110.00, notes: [220.00, 261.63, 329.63, 392.00] }, // Am7
  { bass: 87.31,  notes: [174.61, 220.00, 261.63, 329.63] }, // Fmaj7
  { bass: 98.00,  notes: [196.00, 246.94, 293.66, 329.63] }, // G6
];

class SoundEngine {
  constructor() {
    this.ctx = null;
    this._masterInput = null;
    this._noiseBuffer = null;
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

  _initMasterBus(ctx) {
    try {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.88, ctx.currentTime || 0);
      if (typeof ctx.createBiquadFilter === 'function') {
        const warmFilter = ctx.createBiquadFilter();
        warmFilter.type = 'lowpass';
        warmFilter.frequency.setValueAtTime(5200, ctx.currentTime || 0);
        if (warmFilter.Q && typeof warmFilter.Q.setValueAtTime === 'function') {
          warmFilter.Q.setValueAtTime(0.7, ctx.currentTime || 0);
        }
        warmFilter.connect(masterGain);
        masterGain.connect(ctx.destination);
        this._masterInput = warmFilter;
      } else {
        masterGain.connect(ctx.destination);
        this._masterInput = masterGain;
      }
    } catch (_) {
      this._masterInput = ctx.destination;
    }
  }

  _getOutputNode(ctx) {
    return this._masterInput || ctx.destination;
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer) return this._noiseBuffer;
    if (typeof ctx.createBuffer !== 'function') return null;
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      // 柔和粉化趋势白噪（避免刺耳极高频毛刺）
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.32 + white * 0.68;
        data[i] = prev;
      }
      this._noiseBuffer = buffer;
      return buffer;
    } catch (_) {
      return null;
    }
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

  /**
   * 统一音调发声入口（支持滤波扫频与可控起音，兼容无 BiquadFilter 环境优雅降级）
   */
  _playTone(freq, duration, opts) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const o = opts || {};
    const now = (ctx.currentTime || 0) + (o.delay || 0);
    const type = o.type || 'sine';
    const gainPeak = o.gain !== undefined ? o.gain : 0.14;
    const freqEnd = o.freqEnd !== undefined ? o.freqEnd : freq;
    const attack = Math.min(duration * 0.4, o.attack !== undefined ? o.attack : 0.009);

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freq), now);
      if (freqEnd !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      let tail = osc;
      if (o.filterType && typeof ctx.createBiquadFilter === 'function') {
        const flt = ctx.createBiquadFilter();
        flt.type = o.filterType;
        const fStart = Math.max(80, o.filterFreq || 2200);
        flt.frequency.setValueAtTime(fStart, now);
        if (o.filterFreqEnd && o.filterFreqEnd !== fStart) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(80, o.filterFreqEnd), now + duration);
        }
        if (o.q !== undefined && flt.Q && typeof flt.Q.setValueAtTime === 'function') {
          flt.Q.setValueAtTime(o.q, now);
        }
        tail.connect(flt);
        tail = flt;
      }

      tail.connect(gain);
      gain.connect(this._getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + duration + 0.025);
    } catch (_) {
      // ignore audio errors on headless/restricted contexts
    }
  }

  /**
   * 统一滤波噪声发声入口（气浪 Swoosh / 轻质空气瞬态，零外部音频文件）
   */
  _playNoise(duration, opts) {
    const ctx = this._ensureContext();
    if (!ctx || typeof ctx.createBufferSource !== 'function') return;
    const buf = this._getNoiseBuffer(ctx);
    if (!buf) return;

    const o = opts || {};
    const now = (ctx.currentTime || 0) + (o.delay || 0);
    const gainPeak = o.gain !== undefined ? o.gain : 0.09;
    const attack = Math.min(duration * 0.45, o.attack !== undefined ? o.attack : 0.015);

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      let tail = src;
      if (typeof ctx.createBiquadFilter === 'function') {
        const flt = ctx.createBiquadFilter();
        flt.type = o.filterType || 'bandpass';
        const fStart = Math.max(120, o.filterFreq || 650);
        flt.frequency.setValueAtTime(fStart, now);
        if (o.filterFreqEnd && o.filterFreqEnd !== fStart) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(120, o.filterFreqEnd), now + duration);
        }
        if (flt.Q && typeof flt.Q.setValueAtTime === 'function') {
          flt.Q.setValueAtTime(o.q !== undefined ? o.q : 1.4, now);
        }
        tail.connect(flt);
        tail = flt;
      }

      tail.connect(gain);
      gain.connect(this._getOutputNode(ctx));
      src.start(now);
      src.stop(now + duration + 0.02);
    } catch (_) {
      // graceful no-op
    }
  }

  startBgm() {
    if (!this.bgmEnabled || this._bgmTimer) return;
    if (typeof setInterval !== 'function') return;
    // 106 BPM 轻快柔和分解和弦（音量退居二线，比 SFX 低约 16dB）
    const stepMs = 566;
    this._bgmTimer = setInterval(() => {
      if (!this.bgmEnabled) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state === 'suspended') return;
      const chordIdx = Math.floor(this._bgmStep / 4) % BGM_CHORDS.length;
      const noteIdx = this._bgmStep % 4;
      const chord = BGM_CHORDS[chordIdx];
      const freq = chord.notes[noteIdx];

      this._playTone(freq, 0.42, {
        type: 'sine',
        gain: 0.026,
        attack: 0.018,
        filterType: 'lowpass',
        filterFreq: 1200,
      });
      if (noteIdx === 0) {
        this._playTone(chord.bass, 0.72, {
          type: 'triangle',
          gain: 0.020,
          attack: 0.025,
          filterType: 'lowpass',
          filterFreq: 680,
        });
      }
      this._bgmStep = (this._bgmStep + 1) % 16;
    }, stepMs);
  }

  stopBgm() {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  playTap() {
    if (!this.sfxEnabled) return;
    this._playTone(490, 0.055, {
      type: 'sine',
      freqEnd: 640,
      gain: 0.085,
      attack: 0.005,
      filterType: 'lowpass',
      filterFreq: 2200,
    });
  }

  /**
   * 拾起方块：轻盈柔和气泡上滑 + 轻低通木质轻弹
   */
  playPickup() {
    if (!this.sfxEnabled) return;
    this._playTone(340, 0.065, {
      type: 'sine',
      freqEnd: 560,
      gain: 0.13,
      attack: 0.006,
      filterType: 'lowpass',
      filterFreq: 2400,
    });
    this._playTone(780, 0.026, {
      type: 'triangle',
      freqEnd: 620,
      gain: 0.055,
      attack: 0.004,
      filterType: 'lowpass',
      filterFreq: 1600,
    });
  }

  /**
   * 落块放置：温暖饱满玉石/实木落盘重音（低频 thump + 低通木击体 + 轻贴合点）
   */
  playPlace() {
    if (!this.sfxEnabled) return;
    this._playTone(175, 0.075, {
      type: 'sine',
      freqEnd: 88,
      gain: 0.24,
      attack: 0.004,
    });
    this._playTone(310, 0.055, {
      type: 'triangle',
      freqEnd: 230,
      gain: 0.14,
      attack: 0.005,
      filterType: 'lowpass',
      filterFreq: 1100,
    });
    this._playTone(660, 0.028, {
      type: 'sine',
      freqEnd: 580,
      gain: 0.05,
      delay: 0.006,
      attack: 0.003,
    });
  }

  playInvalid() {
    if (!this.sfxEnabled) return;
    this._playTone(215, 0.095, {
      type: 'sine',
      freqEnd: 148,
      gain: 0.095,
      attack: 0.006,
      filterType: 'lowpass',
      filterFreq: 950,
    });
  }

  /**
   * 消除与连击升调：带通气浪 Swoosh + 暖木马林巴主音/五度/八度 + 连击滤镜渐开与晶石泛音
   */
  playClear(linesCleared, combo) {
    if (!this.sfxEnabled) return;
    const lines = Math.max(1, linesCleared || 1);
    const c = Math.max(1, combo || 1);
    const idx = Math.min(COMBO_SCALE_HZ.length - 1, c - 1);
    const root = COMBO_SCALE_HZ[idx];
    const lpfCutoff = Math.min(4600, 1800 + (c - 1) * 255);

    // 层 1：丝滑带通气浪扫频 Swoosh
    this._playNoise(0.115, {
      filterType: 'bandpass',
      filterFreq: 550,
      filterFreqEnd: Math.min(3000, 2000 + lines * 220),
      q: 1.4,
      gain: Math.min(0.13, 0.08 + (lines - 1) * 0.018),
      attack: 0.012,
    });

    // 层 2：暖木马林巴主音 + 五度 + 八度柔美和弦
    this._playTone(root, 0.27, {
      type: 'sine',
      gain: 0.17,
      attack: 0.008,
    });
    this._playTone(root, 0.22, {
      type: 'triangle',
      gain: 0.10,
      attack: 0.008,
      filterType: 'lowpass',
      filterFreq: lpfCutoff,
    });
    this._playTone(root * 1.5, 0.24, {
      type: 'sine',
      gain: 0.11,
      delay: 0.035,
      attack: 0.008,
      filterType: 'lowpass',
      filterFreq: lpfCutoff + 350,
    });
    this._playTone(root * 2.0, 0.28, {
      type: 'sine',
      gain: 0.10,
      delay: 0.070,
      attack: 0.008,
    });

    // 层 3：多行同消重低音冲击 + 丰满大三度 + 高连击闪亮晶石泛音
    if (lines >= 2) {
      this._playTone(130, 0.11, {
        type: 'sine',
        freqEnd: 68,
        gain: 0.20,
        attack: 0.005,
      });
      this._playTone(root * 1.25, 0.24, {
        type: 'sine',
        gain: 0.095,
        delay: 0.025,
        attack: 0.008,
      });
    }
    if (lines >= 3 || c >= 3) {
      this._playTone(root * 3.0, 0.24, {
        type: 'sine',
        gain: 0.055,
        delay: 0.095,
        attack: 0.007,
        filterType: 'lowpass',
        filterFreq: 4800,
      });
    }
  }

  /**
   * 宝石破箱起飞瞬间轻盈水晶弹出音
   */
  playGemCollect(orderIdx) {
    if (!this.sfxEnabled) return;
    const f = GEM_SCALE_HZ[Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, orderIdx || 0))];
    this._playTone(f * 0.5, 0.11, {
      type: 'sine',
      freqEnd: f * 0.75,
      gain: 0.075,
      attack: 0.005,
      filterType: 'lowpass',
      filterFreq: 3200,
    });
  }

  /**
   * 宝石命中顶部计数器瞬间：清脆晶莹水晶叮咚（沿五声音阶微升）
   */
  playGemHit(orderIdx) {
    if (!this.sfxEnabled) return;
    const f = GEM_SCALE_HZ[Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, orderIdx || 0))];
    this._playTone(f, 0.19, {
      type: 'sine',
      gain: 0.125,
      attack: 0.005,
    });
    this._playTone(f * 2.0, 0.14, {
      type: 'sine',
      gain: 0.048,
      delay: 0.012,
      attack: 0.004,
      filterType: 'lowpass',
      filterFreq: 4800,
    });
  }

  /**
   * 全清棋盘：温暖华丽上行竖琴/马林巴琶音 + 暖低音托底
   */
  playAllClear() {
    if (!this.sfxEnabled) return;
    this._playTone(261.63, 0.56, {
      type: 'sine',
      gain: 0.15,
      attack: 0.012,
    });
    this._playNoise(0.18, {
      filterType: 'bandpass',
      filterFreq: 900,
      filterFreqEnd: 3200,
      q: 1.2,
      gain: 0.08,
      attack: 0.02,
    });
    const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      this._playTone(f, 0.36 + i * 0.03, {
        type: 'sine',
        gain: 0.13,
        delay: i * 0.056,
        attack: 0.008,
      });
      this._playTone(f, 0.24, {
        type: 'triangle',
        gain: 0.065,
        delay: i * 0.056,
        attack: 0.008,
        filterType: 'lowpass',
        filterFreq: 3400,
      });
    });
  }

  playMilestone() {
    if (!this.sfxEnabled) return;
    const notes = [587.33, 783.99, 1046.50];
    notes.forEach((f, i) => {
      this._playTone(f, 0.24, {
        type: 'sine',
        gain: 0.12,
        delay: i * 0.065,
        attack: 0.008,
        filterType: 'lowpass',
        filterFreq: 3600,
      });
    });
  }

  /**
   * 通关欢庆：温暖华丽琶音 + 和弦收尾
   */
  playWin() {
    if (!this.sfxEnabled) return;
    this._playTone(261.63, 0.65, {
      type: 'sine',
      gain: 0.14,
      attack: 0.015,
    });
    const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      this._playTone(f, 0.38 + i * 0.04, {
        type: 'sine',
        gain: 0.135,
        delay: i * 0.068,
        attack: 0.009,
      });
      this._playTone(f * 0.5, 0.30, {
        type: 'triangle',
        gain: 0.055,
        delay: i * 0.068,
        attack: 0.01,
        filterType: 'lowpass',
        filterFreq: 2400,
      });
    });
  }

  playFail() {
    if (!this.sfxEnabled) return;
    const notes = [392.00, 349.23, 329.63, 261.63];
    notes.forEach((f, i) => {
      this._playTone(f, 0.26, {
        type: 'sine',
        gain: 0.11,
        delay: i * 0.11,
        attack: 0.012,
        filterType: 'lowpass',
        filterFreq: 1400,
      });
    });
  }
}

module.exports = {
  SoundEngine,
  COMBO_SCALE_HZ,
  GEM_SCALE_HZ,
};
