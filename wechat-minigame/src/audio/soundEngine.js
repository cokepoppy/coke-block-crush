'use strict';

/**
 * 纯程序化 WebAudio / 微信小游戏 WebAudio 音频合成器
 * 音阶与音色参数源自 iOS 实机录屏频谱实测：
 * - 基调：C 大调 / F 大调明亮木琴与晶石钟琴质感
 * - 连击升调：C4(261.6) -> D4 -> E4 -> F4 -> G4 -> A4 -> C5 -> D5 -> E5 -> F5 -> G5 -> C6(1046.5)
 * - 零外部 MP3/WAV 资源，零 CDN，包体极轻快
 */
const COMBO_SCALE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  349.23, // F4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  698.46, // F5
  783.99, // G5
  1046.50, // C6
];

// 柔和循环背景音乐和弦进行（C -> Am -> F -> G，108 BPM 舒缓木琴律动）
const BGM_CHORDS = [
  [261.63, 329.63, 392.00, 523.25],
  [220.00, 261.63, 329.63, 440.00],
  [174.61, 261.63, 349.23, 440.00],
  [196.00, 293.66, 392.00, 493.88],
];

class SoundEngine {
  constructor() {
    this.ctx = null;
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
    return this.ctx;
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

  _playTone(freq, duration, opts) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + (opts && opts.delay ? opts.delay : 0);
    const type = (opts && opts.type) || 'sine';
    const gainPeak = (opts && opts.gain !== undefined) ? opts.gain : 0.16;
    const freqEnd = (opts && opts.freqEnd) || freq;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (_) {
      // ignore audio errors on headless/restricted contexts
    }
  }

  startBgm() {
    if (!this.bgmEnabled || this._bgmTimer) return;
    if (typeof setInterval !== 'function') return;
    const stepMs = 555; // ~108 BPM 八分/四分柔和律动
    this._bgmTimer = setInterval(() => {
      if (!this.bgmEnabled) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state === 'suspended') return;
      const chordIdx = Math.floor(this._bgmStep / 4) % BGM_CHORDS.length;
      const noteIdx = this._bgmStep % 4;
      const freq = BGM_CHORDS[chordIdx][noteIdx];
      this._playTone(freq, 0.36, { type: 'sine', gain: 0.032 });
      if (noteIdx === 0) {
        this._playTone(freq * 0.5, 0.5, { type: 'triangle', gain: 0.025 });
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
    this._playTone(523.25, 0.06, { type: 'triangle', gain: 0.10, freqEnd: 659.25 });
  }

  playPickup() {
    if (!this.sfxEnabled) return;
    this._playTone(392.0, 0.075, { type: 'triangle', gain: 0.13, freqEnd: 587.33 });
  }

  playPlace() {
    if (!this.sfxEnabled) return;
    // 扎实柔和的木块落子质感
    this._playTone(261.63, 0.09, { type: 'triangle', gain: 0.17, freqEnd: 185.0 });
    this._playTone(523.25, 0.045, { type: 'sine', gain: 0.07, delay: 0.01 });
  }

  playInvalid() {
    if (!this.sfxEnabled) return;
    this._playTone(220.0, 0.1, { type: 'sine', gain: 0.1, freqEnd: 165.0 });
  }

  playClear(linesCleared, combo) {
    if (!this.sfxEnabled) return;
    const idx = Math.min(COMBO_SCALE_HZ.length - 1, Math.max(0, (combo || 1) - 1));
    const root = COMBO_SCALE_HZ[idx];
    // 主音 + 三度/五度明亮泛音，连击越高越清脆华丽
    this._playTone(root, 0.24, { type: 'triangle', gain: 0.18 });
    this._playTone(root * 1.25, 0.22, { type: 'sine', gain: 0.13, delay: 0.045 });
    this._playTone(root * 1.5, 0.26, { type: 'sine', gain: 0.12, delay: 0.09 });
    if (linesCleared >= 2) {
      this._playTone(root * 2.0, 0.30, { type: 'sine', gain: 0.14, delay: 0.13 });
    }
    if (linesCleared >= 3 || combo >= 3) {
      this._playTone(1567.98, 0.28, { type: 'sine', gain: 0.11, delay: 0.16 });
    }
  }

  playGemCollect(orderIdx) {
    if (!this.sfxEnabled) return;
    const base = 1046.5 * Math.pow(1.06, Math.min(orderIdx || 0, 5));
    this._playTone(base, 0.14, { type: 'sine', gain: 0.11, freqEnd: base * 1.15 });
    this._playTone(base * 1.5, 0.16, { type: 'sine', gain: 0.08, delay: 0.04 });
  }

  playAllClear() {
    if (!this.sfxEnabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((f, i) => {
      this._playTone(f, 0.34, { type: 'triangle', gain: 0.16, delay: i * 0.06 });
    });
  }

  playMilestone() {
    if (!this.sfxEnabled) return;
    this._playTone(587.33, 0.14, { type: 'triangle', gain: 0.13 });
    this._playTone(783.99, 0.22, { type: 'sine', gain: 0.14, delay: 0.08 });
  }

  playWin() {
    if (!this.sfxEnabled) return;
    // 还原实机录屏 L3 通关音阶：F5 -> G5 -> C5 -> F5 -> G5 -> C6
    const notes = [698.46, 783.99, 523.25, 698.46, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._playTone(f, 0.32, { type: 'triangle', gain: 0.16, delay: i * 0.085 });
    });
  }

  playFail() {
    if (!this.sfxEnabled) return;
    const notes = [392.0, 349.23, 329.63, 261.63];
    notes.forEach((f, i) => {
      this._playTone(f, 0.24, { type: 'sine', gain: 0.12, delay: i * 0.11 });
    });
  }
}

module.exports = {
  SoundEngine,
  COMBO_SCALE_HZ,
};
