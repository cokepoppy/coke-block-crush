'use strict';

/**
 * v3 纯程序化 WebAudio / 微信 wx.createWebAudioContext() 爽脆爆裂音色合成引擎
 * 严格对标 docs/V3_ORIGINAL_FX_AUDIO_CATALOG.md（S01–S10）与 44.1kHz 真机频谱实测：
 * - 零外部 MP3/WAV 文件，纯节点 + 内存双噪声缓冲（crisp 原始清脆白噪 + soft 柔化粉噪）合成
 * - 打破 v2 5200Hz 闷壳：母线低通上限提升至透亮不刺耳的 10200Hz（Q=0.65）+ 温和软削波保护
 * - 2–5ms 爽脆瞬态（crisp crack/pop）+ 扎实低频 punch + 透亮水晶/马林巴和弦 + 高频 shimmer
 * - 15 级悦耳连击升调音阶（C4 -> A6），每级连击同步抬高 LPF 亮度至 9800Hz 并叠加水晶铃音
 * - 统一经 _playTone / _playNoise 调度发声，便于单测与有声视频离线 DSP 1:1 精确复现
 */
const MASTER_LPF_HZ = 10200;
const MASTER_LPF_Q = 0.65;

// 15 级悦耳大调五声音阶连击升调（C4 -> A6）
const COMBO_SCALE_HZ = [
  261.63, // 1: C4
  293.66, // 2: D4
  329.63, // 3: E4
  392.00, // 4: G4
  440.00, // 5: A4
  523.25, // 6: C5
  587.33, // 7: D5
  659.25, // 8: E5
  783.99, // 9: G5
  880.00, // 10: A5
  1046.50, // 11: C6
  1174.66, // 12: D6
  1318.51, // 13: E6
  1567.98, // 14: G6
  1760.00, // 15: A6
];

// 晶莹水晶钟琴宝石连珠入账音阶（C6 -> E7）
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

// 106 BPM 轻快柔和分解和弦进行（Cadd9 -> Am7 -> Fmaj7 -> G6，低于 SFX 约 16dB）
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
    this._crispNoiseBuffer = null;
    this._softNoiseBuffer = null;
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
      // 温和软削波，保护多行爆消 + 高连击叠音不破音
      curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
    }
    return curve;
  }

  _initMasterBus(ctx) {
    try {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.90, ctx.currentTime || 0);

      let head = masterGain;
      // 可选温和软削波保护
      if (typeof ctx.createWaveShaper === 'function') {
        const shaper = ctx.createWaveShaper();
        shaper.curve = this._createSoftClipCurve();
        shaper.oversample = 'none';
        shaper.connect(masterGain);
        head = shaper;
      }

      // 透亮不刺耳母线低通（10200Hz, Q=0.65，彻底打破 v2 5200Hz 闷壳）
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

  /**
   * 内存双噪声缓冲：
   * - 'crisp': 原始清脆白噪（专供 2–5ms 爆裂咔嚓、木裂与晶石碎裂瞬态）
   * - 'soft':  柔化粉化噪声（专供气浪 Swoosh 扫频）
   */
  _getNoiseBuffer(ctx, noiseKind) {
    const kind = noiseKind === 'crisp' ? 'crisp' : 'soft';
    if (kind === 'crisp' && this._crispNoiseBuffer) return this._crispNoiseBuffer;
    if (kind === 'soft' && this._softNoiseBuffer) return this._softNoiseBuffer;
    if (typeof ctx.createBuffer !== 'function') return null;

    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 0.35);

      if (kind === 'crisp') {
        const buf = ctx.createBuffer(1, length, sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this._crispNoiseBuffer = buf;
        return buf;
      }

      const buf = ctx.createBuffer(1, length, sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.32 + white * 0.68;
        data[i] = prev;
      }
      this._softNoiseBuffer = buf;
      return buf;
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
   * 统一音调发声入口（支持滤波扫频与极速起音，兼容无 BiquadFilter 环境优雅降级）
   */
  _playTone(freq, duration, opts) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const o = opts || {};
    const now = (ctx.currentTime || 0) + (o.delay || 0);
    const type = o.type || 'sine';
    const gainPeak = o.gain !== undefined ? o.gain : 0.14;
    const freqEnd = o.freqEnd !== undefined ? o.freqEnd : freq;
    const attack = Math.min(duration * 0.4, o.attack !== undefined ? o.attack : 0.004);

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
        const fStart = Math.max(80, o.filterFreq || 4800);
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
   * 统一滤波噪声发声入口（支持 noiseKind: 'crisp' | 'soft'）
   */
  _playNoise(duration, opts) {
    const ctx = this._ensureContext();
    if (!ctx || typeof ctx.createBufferSource !== 'function') return;
    const o = opts || {};
    const noiseKind = o.noiseKind || 'soft';
    const buf = this._getNoiseBuffer(ctx, noiseKind);
    if (!buf) return;

    const now = (ctx.currentTime || 0) + (o.delay || 0);
    const gainPeak = o.gain !== undefined ? o.gain : 0.10;
    const attack = Math.min(duration * 0.45, o.attack !== undefined ? o.attack : 0.003);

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
        const fStart = Math.max(120, o.filterFreq || 1200);
        flt.frequency.setValueAtTime(fStart, now);
        if (o.filterFreqEnd && o.filterFreqEnd !== fStart) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(120, o.filterFreqEnd), now + duration);
        }
        if (flt.Q && typeof flt.Q.setValueAtTime === 'function') {
          flt.Q.setValueAtTime(o.q !== undefined ? o.q : 1.3, now);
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
    // 106 BPM 轻快柔和分解和弦（退居二线，低于 SFX 约 16dB）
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
        gain: 0.024,
        attack: 0.018,
        filterType: 'lowpass',
        filterFreq: 1350,
      });
      if (noteIdx === 0) {
        this._playTone(chord.bass, 0.72, {
          type: 'triangle',
          gain: 0.019,
          attack: 0.024,
          filterType: 'lowpass',
          filterFreq: 720,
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
    this._playTone(540, 0.048, {
      type: 'sine',
      freqEnd: 740,
      gain: 0.095,
      attack: 0.002,
      filterType: 'lowpass',
      filterFreq: 5200,
    });
  }

  /**
   * S01 拾起方块：起音 < 3ms，极短高频脆弹 click-pop + 清亮木质气泡上滑
   */
  playPickup() {
    if (!this.sfxEnabled) return;
    // 极短清脆高频 click-pop 瞬态（14ms, 3200->5800Hz）
    this._playNoise(0.014, {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 3200,
      filterFreqEnd: 5800,
      q: 1.5,
      gain: 0.085,
      attack: 0.0015,
    });
    // 清亮木质气泡上滑（420 -> 780Hz）
    this._playTone(420, 0.056, {
      type: 'sine',
      freqEnd: 780,
      gain: 0.145,
      attack: 0.0022,
      filterType: 'lowpass',
      filterFreq: 6200,
    });
    // 高亮脆点（对标原版 F0 ~861Hz）
    this._playTone(861, 0.026, {
      type: 'triangle',
      freqEnd: 1120,
      gain: 0.068,
      attack: 0.0018,
      filterType: 'lowpass',
      filterFreq: 7200,
    });
  }

  /**
   * S02 落块放置：扎实低中频 thock（190->78Hz）+ 脆木击（540->360Hz）+ 2.5ms 落槽贴合脆点
   */
  playPlace() {
    if (!this.sfxEnabled) return;
    // 扎实 Q 弹低中频 thock
    this._playTone(190, 0.082, {
      type: 'sine',
      freqEnd: 78,
      gain: 0.28,
      attack: 0.002,
    });
    // 脆木击共振体（540 -> 360Hz）
    this._playTone(540, 0.055, {
      type: 'triangle',
      freqEnd: 360,
      gain: 0.15,
      attack: 0.0025,
      filterType: 'lowpass',
      filterFreq: 3600,
    });
    // 2.5ms 落槽清脆贴合 click
    this._playTone(2400, 0.018, {
      type: 'sine',
      freqEnd: 1650,
      gain: 0.065,
      delay: 0.002,
      attack: 0.0018,
    });
    this._playNoise(0.014, {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 2400,
      filterFreqEnd: 3800,
      q: 1.6,
      gain: 0.075,
      attack: 0.0015,
    });
  }

  playInvalid() {
    if (!this.sfxEnabled) return;
    this._playTone(225, 0.09, {
      type: 'sine',
      freqEnd: 148,
      gain: 0.10,
      attack: 0.004,
      filterType: 'lowpass',
      filterFreq: 1400,
    });
  }

  /**
   * S03 / S04 / S05 消除与连击升调（Combo 1->15+）：
   * ① 2–5ms 爽脆咔嚓/爆珠高频瞬态（crisp 白噪 BPF 2800->7800Hz + 高亮 ping）
   * ② 明亮气浪扫声（soft 噪 BPF 900->4800Hz）
   * ③ 饱满透亮水晶/马林巴主和弦（LPF 6500->9800Hz 随连击递增）
   * ④ 多行同消（2~4+）低频重击 punch（150->58Hz）+ 大三大九和弦 + 晶石碎裂 shimmer（4500->9200Hz）
   */
  playClear(linesCleared, combo) {
    if (!this.sfxEnabled) return;
    const lines = Math.max(1, linesCleared || 1);
    const c = Math.max(1, combo || 1);
    const idx = Math.min(COMBO_SCALE_HZ.length - 1, c - 1);
    const root = COMBO_SCALE_HZ[idx];
    // 连击 1->15 亮度一路拉升至 9800Hz，绝不发闷！
    const lpfCutoff = Math.min(9800, 6500 + (c - 1) * 240);

    // 层 1：2–4ms 爽脆“咔嚓/爆珠”高频瞬态
    this._playNoise(0.032 + Math.min(0.018, (lines - 1) * 0.006), {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 2800,
      filterFreqEnd: 7800,
      q: 1.1,
      gain: Math.min(0.22, 0.145 + (lines - 1) * 0.025),
      attack: 0.002,
    });
    const pingFreq = Math.min(4800, Math.max(1800, root * 4.0));
    this._playTone(pingFreq, 0.030, {
      type: 'sine',
      freqEnd: Math.min(6200, pingFreq * 1.25),
      gain: Math.min(0.11, 0.075 + (lines - 1) * 0.012),
      attack: 0.0018,
    });

    // 层 2：明亮气浪扫声 Swoosh（BPF 900 -> 4800Hz）
    this._playNoise(0.13 + Math.min(0.06, (lines - 1) * 0.022), {
      noiseKind: 'soft',
      filterType: 'bandpass',
      filterFreq: 900,
      filterFreqEnd: Math.min(5600, 4600 + lines * 280),
      q: 1.25,
      gain: Math.min(0.16, 0.095 + (lines - 1) * 0.020),
      attack: 0.007,
    });

    // 层 3：透亮饱满水晶/马林巴主和弦
    this._playTone(root, 0.28, {
      type: 'sine',
      gain: 0.18,
      attack: 0.003,
    });
    this._playTone(root, 0.23, {
      type: 'triangle',
      gain: 0.115,
      attack: 0.003,
      filterType: 'lowpass',
      filterFreq: lpfCutoff,
    });
    this._playTone(root * 1.5, 0.25, {
      type: 'sine',
      gain: 0.12,
      delay: 0.026,
      attack: 0.003,
      filterType: 'lowpass',
      filterFreq: Math.min(9800, lpfCutoff + 400),
    });
    this._playTone(root * 2.0, 0.29, {
      type: 'sine',
      gain: 0.115,
      delay: 0.054,
      attack: 0.003,
    });

    // 层 4：多行同消（2~4+）重低音 punch + 宽广亮大三/大九和弦 + 晶石碎裂 shimmer
    if (lines >= 2) {
      this._playTone(150, 0.135, {
        type: 'sine',
        freqEnd: 58,
        gain: Math.min(0.30, 0.23 + (lines - 2) * 0.035),
        attack: 0.0025,
      });
      this._playTone(root * 1.25, 0.26, {
        type: 'sine',
        gain: 0.11,
        delay: 0.018,
        attack: 0.003,
      });
      this._playTone(root * 2.25, 0.28, {
        type: 'triangle',
        gain: 0.075,
        delay: 0.068,
        attack: 0.003,
        filterType: 'lowpass',
        filterFreq: 9400,
      });
      // 高频晶石碎裂 shimmer（4500 -> 9200Hz）
      this._playNoise(0.115, {
        noiseKind: 'crisp',
        filterType: 'highpass',
        filterFreq: 4500,
        filterFreqEnd: 9200,
        q: 0.9,
        gain: Math.min(0.12, 0.078 + (lines - 2) * 0.016),
        delay: 0.022,
        attack: 0.003,
      });
    }

    // 层 5：连击递增水晶铃音泛音（越消越亮越上头）
    if (c >= 2 || lines >= 3) {
      const bellFreq = Math.min(6400, root * 3.0);
      this._playTone(bellFreq, 0.24, {
        type: 'sine',
        gain: Math.min(0.095, 0.048 + Math.min(c, 12) * 0.004),
        delay: 0.072,
        attack: 0.0025,
        filterType: 'lowpass',
        filterFreq: 9800,
      });
    }
  }

  /**
   * S06 宝石破箱瞬间：木箱碎裂脆响 + 晶莹上弹出音
   */
  playGemCollect(orderIdx) {
    if (!this.sfxEnabled) return;
    const f = GEM_SCALE_HZ[Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, orderIdx || 0))];
    // 破箱木裂脆响（BPF 1600 -> 4200Hz, 24ms）
    this._playNoise(0.024, {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 1600,
      filterFreqEnd: 4200,
      q: 1.4,
      gain: 0.095,
      attack: 0.002,
    });
    this._playTone(f * 0.5, 0.11, {
      type: 'sine',
      freqEnd: f * 0.85,
      gain: 0.088,
      attack: 0.0025,
      filterType: 'lowpass',
      filterFreq: 7200,
    });
  }

  /**
   * S06 宝石命中顶部瞬间：高频晶莹水晶叮咚连响（基频 + 2.0x + 3.0x 闪烁泛音，随连珠沿音阶升调）
   */
  playGemHit(orderIdx) {
    if (!this.sfxEnabled) return;
    const f = GEM_SCALE_HZ[Math.min(GEM_SCALE_HZ.length - 1, Math.max(0, orderIdx || 0))];
    this._playTone(f, 0.21, {
      type: 'sine',
      gain: 0.14,
      attack: 0.0022,
    });
    this._playTone(Math.min(7200, f * 2.0), 0.15, {
      type: 'sine',
      gain: 0.068,
      delay: 0.009,
      attack: 0.002,
      filterType: 'lowpass',
      filterFreq: 9600,
    });
    this._playTone(Math.min(8400, f * 3.0), 0.11, {
      type: 'triangle',
      gain: 0.036,
      delay: 0.016,
      attack: 0.002,
      filterType: 'lowpass',
      filterFreq: 9600,
    });
  }

  /**
   * S07 进度冲刺提示音（进度 25%/50%/80%！）：上扬清亮激励三音铃
   */
  playMilestone() {
    if (!this.sfxEnabled) return;
    const notes = [659.25, 830.61, 987.77, 1318.51]; // E5 -> G#5 -> B5 -> E6
    notes.forEach((f, i) => {
      this._playTone(f, 0.24, {
        type: 'sine',
        gain: 0.13,
        delay: i * 0.052,
        attack: 0.003,
        filterType: 'lowpass',
        filterFreq: 9200,
      });
    });
    this._playNoise(0.06, {
      noiseKind: 'crisp',
      filterType: 'highpass',
      filterFreq: 4200,
      filterFreqEnd: 8200,
      gain: 0.055,
      delay: 0.04,
      attack: 0.003,
    });
  }

  /**
   * S08 全清棋盘终极爆爽音效：礼炮低频 punch + 高速上行水晶琶音冲顶 C7 + 欢呼空气尾响
   */
  playAllClear() {
    if (!this.sfxEnabled) return;
    // 低频礼炮冲击 punch（135 -> 48Hz）
    this._playTone(135, 0.22, {
      type: 'sine',
      freqEnd: 48,
      gain: 0.28,
      attack: 0.003,
    });
    // 脆裂礼花爆开
    this._playNoise(0.14, {
      noiseKind: 'crisp',
      filterType: 'highpass',
      filterFreq: 3200,
      filterFreqEnd: 8600,
      q: 0.85,
      gain: 0.11,
      attack: 0.003,
    });
    // 欢呼气浪尾响
    this._playNoise(0.26, {
      noiseKind: 'soft',
      filterType: 'bandpass',
      filterFreq: 1200,
      filterFreqEnd: 5200,
      q: 1.1,
      gain: 0.095,
      delay: 0.04,
      attack: 0.015,
    });
    // 高速上行水晶琶音直冲 C7（间隔 42ms）
    const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98, 2093.00];
    notes.forEach((f, i) => {
      this._playTone(f, 0.38 + i * 0.03, {
        type: 'sine',
        gain: 0.14,
        delay: i * 0.042,
        attack: 0.003,
      });
      this._playTone(f, 0.24, {
        type: 'triangle',
        gain: 0.075,
        delay: i * 0.042,
        attack: 0.003,
        filterType: 'lowpass',
        filterFreq: 9600,
      });
    });
  }

  /**
   * S09 通关胜利欢呼旋律：华丽大调胜利短乐句（F5->G5->A5->C6->F6）+ 彩带轻脆沙沙声
   */
  playWin() {
    if (!this.sfxEnabled) return;
    this._playTone(174.61, 0.72, {
      type: 'sine',
      gain: 0.16,
      attack: 0.008,
    });
    const notes = [698.46, 783.99, 880.00, 1046.50, 1396.91]; // F5->G5->A5->C6->F6
    notes.forEach((f, i) => {
      this._playTone(f, 0.42 + i * 0.05, {
        type: 'sine',
        gain: 0.145,
        delay: i * 0.068,
        attack: 0.003,
      });
      this._playTone(f * 0.5, 0.32, {
        type: 'triangle',
        gain: 0.068,
        delay: i * 0.068,
        attack: 0.005,
        filterType: 'lowpass',
        filterFreq: 5600,
      });
    });
    // 轻脆彩带礼花沙沙声
    this._playNoise(0.24, {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 3800,
      filterFreqEnd: 7600,
      q: 1.0,
      gain: 0.075,
      delay: 0.12,
      attack: 0.01,
    });
  }

  /**
   * S10 死局紧迫下行提醒
   */
  playFail() {
    if (!this.sfxEnabled) return;
    const notes = [624.00, 523.25, 440.00, 349.23];
    notes.forEach((f, i) => {
      this._playTone(f, 0.22, {
        type: 'triangle',
        gain: 0.125,
        delay: i * 0.095,
        attack: 0.005,
        filterType: 'lowpass',
        filterFreq: 3400,
      });
    });
  }

  /**
   * S10 激励复活清中央 4×4 震撼爆破音效：重低音爆破 + 高频脆裂爆散 + 上扬续命和弦
   */
  playReviveBlast() {
    if (!this.sfxEnabled) return;
    // 重低音爆破冲击（145 -> 44Hz）
    this._playTone(145, 0.26, {
      type: 'sine',
      freqEnd: 44,
      gain: 0.30,
      attack: 0.0025,
    });
    // 爽脆 4×4 碎裂爆散瞬态
    this._playNoise(0.18, {
      noiseKind: 'crisp',
      filterType: 'bandpass',
      filterFreq: 1800,
      filterFreqEnd: 6800,
      q: 1.0,
      gain: 0.18,
      attack: 0.002,
    });
    // 气浪扩散
    this._playNoise(0.22, {
      noiseKind: 'soft',
      filterType: 'bandpass',
      filterFreq: 750,
      filterFreqEnd: 3800,
      q: 1.2,
      gain: 0.12,
      delay: 0.02,
      attack: 0.008,
    });
    // 上扬续命大调和弦（C5->E5->G5->C6）
    const rescueNotes = [523.25, 659.25, 783.99, 1046.50];
    rescueNotes.forEach((f, i) => {
      this._playTone(f, 0.34, {
        type: 'sine',
        gain: 0.135,
        delay: 0.075 + i * 0.042,
        attack: 0.003,
      });
      this._playTone(f, 0.24, {
        type: 'triangle',
        gain: 0.065,
        delay: 0.075 + i * 0.042,
        attack: 0.003,
        filterType: 'lowpass',
        filterFreq: 8800,
      });
    });
  }
}

module.exports = {
  SoundEngine,
  COMBO_SCALE_HZ,
  GEM_SCALE_HZ,
  MASTER_LPF_HZ,
  MASTER_LPF_Q,
};
