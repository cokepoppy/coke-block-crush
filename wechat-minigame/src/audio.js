// Exact port of GameCity #01 wechat-minigame/js/wx-audio.js
// Reference SHA-256: 12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f
// Uses WebAudio synthesis exclusively (wx.createWebAudioContext / AudioContext); zero WAV files.

const STORAGE_PREFIX = 'block-crush.';
const BGM_STEP_MS = 135;

export const GAMECITY_AUDIO_SOURCE_SHA256 =
  '12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f';

export const CHORDS = Object.freeze([
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 349.23],
]);

export const BASS_LINE = Object.freeze([
  130.81, 0, 130.81, 146.83, 164.81, 0, 130.81, 0,
  110.0, 0, 110.0, 130.81, 146.83, 0, 110.0, 0,
  87.31, 0, 87.31, 98.0, 110.0, 0, 130.81, 0,
  98.0, 0, 123.47, 0, 146.83, 0, 123.47, 110.0,
]);

export const LEAD_MELODY = Object.freeze([
  523.25, 0, 659.25, 783.99, 0, 659.25, 587.33, 523.25,
  659.25, 0, 783.99, 880.0, 0, 783.99, 659.25, 0,
  698.46, 0, 880.0, 1046.5, 0, 880.0, 783.99, 659.25,
  587.33, 0, 659.25, 783.99, 987.77, 0, 783.99, 0,
]);

export const COMBO_SCALE = Object.freeze([
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98,
]);

function readSetting(key) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
      const value = wx.getStorageSync(`${STORAGE_PREFIX}${key}`);
      return value === false || value === 'false' ? false : true;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(`${STORAGE_PREFIX}${key}`) !== 'false';
    }
    return true;
  } catch {
    return true;
  }
}

function writeSetting(key, value) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(`${STORAGE_PREFIX}${key}`, Boolean(value));
      return;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(`${STORAGE_PREFIX}${key}`, String(Boolean(value)));
    }
  } catch {}
}

let ctx = null;
let masterGain = null;
let bgmGain = null;
let noiseBuf = null;

let musicEnabled = readSetting('musicEnabled');
let effectsEnabled = readSetting('effectsEnabled');
let unlocked = false;
let paused = false;
let hidden = false;
let adPaused = false;
let ducked = false;

let bgmTimer = null;
let bgmStep = 0;
let autoStartAttempted = false;
let autoplayBlocked = false;
let lastWinPlayedAt = 0;

const bootTs = Date.now();
const audioLog = [];
const auditCounts = {
  bgmTicks: 0,
  sfxTotal: 0,
  byType: Object.create(null),
  hideCount: 0,
  showCount: 0,
  musicStartCalls: 0,
  musicStopCalls: 0,
};

function isSilenced() {
  return paused || hidden || adPaused;
}

function isAllMuted() {
  return !musicEnabled && !effectsEnabled;
}

function recordAudioEvent(kind, name, extra) {
  if (kind === 'bgm') {
    auditCounts.bgmTicks += 1;
  } else {
    auditCounts.sfxTotal += 1;
    auditCounts.byType[name] = (auditCounts.byType[name] || 0) + 1;
  }
  audioLog.push({
    tMs: Date.now() - bootTs,
    ts: Date.now(),
    kind,
    name,
    ...(extra || {}),
  });
  if (audioLog.length > 2000) audioLog.shift();
}

function createAudioContext() {
  try {
    if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
      return wx.createWebAudioContext();
    }
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctor === 'function') {
      return new Ctor();
    }
  } catch {}
  return null;
}

function ensureCtx({ allowResume = true } = {}) {
  if (isSilenced() || isAllMuted()) return null;
  if (!ctx) {
    ctx = createAudioContext();
    if (!ctx) return null;
    try {
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.88;
      masterGain.connect(ctx.destination);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = ducked ? 0.1 : 0.42;
      bgmGain.connect(masterGain);

      const sr = ctx.sampleRate || 44100;
      noiseBuf = ctx.createBuffer(1, Math.floor(sr * 0.25), sr);
      const data = noiseBuf.getChannelData(0);
      // Exact deterministic PRNG noise from GameCity wx-audio.js
      let seed = 1337;
      for (let i = 0; i < data.length; i += 1) {
        seed = (seed * 16807) % 2147483647;
        data[i] = (seed / 2147483647) * 2 - 1;
      }
    } catch {}
  }
  if (ctx && ctx.state === 'suspended' && allowResume && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (ctx && ctx.state === 'running') {
            autoplayBlocked = false;
            if (musicEnabled && !isSilenced() && !bgmTimer && unlocked) {
              startBgm();
            }
          }
        }).catch(() => {
          if (!unlocked) autoplayBlocked = true;
        });
      }
    } catch {}
  }
  if (ctx && ctx.state === 'running') {
    autoplayBlocked = false;
  } else if (ctx && ctx.state === 'suspended' && !unlocked) {
    autoplayBlocked = true;
  }
  return ctx;
}

function tone(freq, dur, type = 'triangle', vol = 0.14, delay = 0, freqEnd = null, dest = null) {
  const c = ensureCtx();
  if (!c || !masterGain) return;
  try {
    const t0 = (c.currentTime || 0) + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(dest || masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.025);
  } catch {}
}

function noiseHit(dur = 0.05, vol = 0.05, hpFreq = 5000, delay = 0, dest = null) {
  const c = ensureCtx();
  if (!c || !noiseBuf || !masterGain) return;
  try {
    const t0 = (c.currentTime || 0) + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const filter = c.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(hpFreq, t0);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest || masterGain);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
  } catch {}
}

function bgmTick() {
  if (!musicEnabled || isSilenced()) return;
  const c = ensureCtx();
  if (!c) return;
  if (c.state && c.state !== 'running') {
    if (!unlocked) autoplayBlocked = true;
    return;
  }
  autoplayBlocked = false;

  const step = bgmStep % 32;
  const bar = Math.floor(step / 8);
  recordAudioEvent('bgm', 'tick', { step });

  if (step % 8 === 0) {
    CHORDS[bar].forEach((f) => tone(f, 0.72, 'sine', 0.032, 0, null, bgmGain));
  }
  const bassF = BASS_LINE[step];
  if (bassF > 0) tone(bassF, 0.14, 'triangle', 0.085, 0, bassF * 0.99, bgmGain);
  const leadF = LEAD_MELODY[step];
  if (leadF > 0) tone(leadF, 0.13, 'triangle', 0.045, 0, null, bgmGain);
  if (step % 4 === 0) tone(135, 0.09, 'sine', 0.11, 0, 44, bgmGain);
  if (step % 2 === 1) noiseHit(0.03, 0.022, 6800, 0, bgmGain);
  bgmStep += 1;
}

function startBgm() {
  if (bgmTimer || isSilenced() || !musicEnabled) return false;
  const c = ensureCtx();
  if (!c) return false;
  if (c.state && c.state !== 'running' && !unlocked) {
    autoplayBlocked = true;
    return false;
  }
  auditCounts.musicStartCalls += 1;
  bgmTimer = setInterval(bgmTick, BGM_STEP_MS);
  if (c.state === 'running' || !c.state) {
    bgmTick();
  }
  return true;
}

function stopBgm() {
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
    auditCounts.musicStopCalls += 1;
  }
}

function syncAudioState() {
  if (masterGain) {
    masterGain.gain.value = isSilenced() || isAllMuted() ? 0 : 0.88;
  }
  if (isSilenced() || !musicEnabled) {
    stopBgm();
  } else if (unlocked || (autoStartAttempted && ctx && ctx.state === 'running')) {
    startBgm();
  }
}

export function attemptAutoStartMusic() {
  autoStartAttempted = true;
  if (!musicEnabled || isSilenced()) return false;
  const c = ensureCtx({ allowResume: true });
  if (!c) return false;
  if (c.state === 'suspended') {
    autoplayBlocked = true;
    return false;
  }
  autoplayBlocked = false;
  return startBgm();
}

export function unlockAudio() {
  unlocked = true;
  if (!isSilenced() && !isAllMuted()) {
    const c = ensureCtx({ allowResume: true });
    if (c && c.state === 'running') {
      autoplayBlocked = false;
    }
    if (musicEnabled && !bgmTimer) {
      startBgm();
    }
  }
}

// ==================== Exact GameCity #01 SFX API ====================
export function playClick() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'click');
  tone(540, 0.048, 'triangle', 0.13, 0, 860);
  tone(1080, 0.028, 'sine', 0.05, 0.01);
  return true;
}

export function playHover() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'hover');
  tone(740, 0.025, 'sine', 0.04, 0, 880);
  return true;
}

export function playPlace() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'place');
  tone(230, 0.09, 'triangle', 0.18, 0, 145);
  tone(540, 0.055, 'sine', 0.08, 0, 410);
  return true;
}

export function playClear(lines = 1, combo = 1) {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'clear', { lines, combo });
  const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, combo - 1));
  const root = COMBO_SCALE[idx];
  tone(140, 0.16, 'triangle', 0.2, 0, 65);
  tone(root, 0.26, 'sine', 0.16, 0);
  tone(root * 1.25, 0.26, 'sine', 0.13, 0.05);
  tone(root * 1.5, 0.32, 'triangle', 0.12, 0.1);
  if (lines >= 2) tone(root * 2.0, 0.36, 'sine', 0.15, 0.15);
  return true;
}

export function playCombo(level = 1) {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'combo', { level });
  const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, level - 1));
  const f = COMBO_SCALE[idx];
  tone(f, 0.12, 'triangle', 0.14, 0, f * 1.04);
  tone(f * 1.5, 0.16, 'sine', 0.09, 0.04);
  return true;
}

export function playBlast() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'blast');
  tone(150, 0.28, 'sawtooth', 0.18, 0, 34);
  noiseHit(0.22, 0.16, 900, 0);
  [880, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.14, 'triangle', 0.08, 0.06 + i * 0.04));
  return true;
}

export function playReward() {
  if (!effectsEnabled || isSilenced()) return false;
  const now = Date.now();
  if (now - lastWinPlayedAt < 600) return false;
  lastWinPlayedAt = now;
  recordAudioEvent('sfx', 'reward');
  [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, i) =>
    tone(f, 0.15, 'triangle', 0.13, i * 0.055),
  );
  return true;
}

// Level win maps directly to GameCity #01's host.audio.reward()
export function playWin() {
  return playReward();
}

export function playWarn(doubleBeat = false) {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'warn', { doubleBeat: Boolean(doubleBeat) });
  tone(920, 0.065, 'sawtooth', 0.085, 0, 620);
  if (doubleBeat) tone(740, 0.09, 'triangle', 0.14, 0.18, 480);
  return true;
}

export function playFail() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'fail');
  [440, 392, 349.23, 261.63].forEach((f, i) => tone(f, 0.2, 'sawtooth', 0.095, i * 0.115, f * 0.92));
  tone(110, 0.26, 'sine', 0.12, 0.36, 48);
  return true;
}

export function playRevive() {
  if (!effectsEnabled || isSilenced()) return false;
  recordAudioEvent('sfx', 'revive');
  [392, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) =>
    tone(f, 0.16, 'triangle', 0.14, i * 0.052),
  );
  return true;
}

export function setDucked(d) {
  ducked = Boolean(d);
  if (bgmGain && ctx) {
    try {
      bgmGain.gain.setTargetAtTime(ducked ? 0.06 : 0.42, ctx.currentTime, 0.08);
    } catch {
      bgmGain.gain.value = ducked ? 0.06 : 0.42;
    }
  }
}

export function toggleMusic() {
  musicEnabled = !musicEnabled;
  writeSetting('musicEnabled', musicEnabled);
  syncAudioState();
  return musicEnabled;
}

export function toggleEffects() {
  effectsEnabled = !effectsEnabled;
  writeSetting('effectsEnabled', effectsEnabled);
  syncAudioState();
  return effectsEnabled;
}

export function setAudioPaused(value) {
  paused = Boolean(value);
  syncAudioState();
}

export function setAdAudioPaused(value) {
  adPaused = Boolean(value);
  syncAudioState();
}

export function audioSettings() {
  const running = Boolean(ctx && (!ctx.state || ctx.state === 'running'));
  return {
    engine: 'gamecity-01-webaudio',
    referenceSha256: GAMECITY_AUDIO_SOURCE_SHA256,
    bgmStepMs: BGM_STEP_MS,
    musicEnabled,
    effectsEnabled,
    unlocked,
    paused,
    hidden,
    adPaused,
    autoStartAttempted,
    autoplayBlocked,
    contextState: ctx ? (ctx.state || 'running') : 'not-created',
    bgmActive: Boolean(bgmTimer && running && musicEnabled && !isSilenced()),
    wavUsed: false,
    synthUsed: true,
  };
}

export function getAudioAudit() {
  return {
    ...audioSettings(),
    bgmTicks: auditCounts.bgmTicks,
    sfxTotal: auditCounts.sfxTotal,
    byType: { ...auditCounts.byType },
    musicStartCalls: auditCounts.musicStartCalls,
    musicStopCalls: auditCounts.musicStopCalls,
    hideCount: auditCounts.hideCount,
    showCount: auditCounts.showCount,
    logCount: audioLog.length,
    recentEvents: audioLog.slice(-60),
  };
}

export function getAudioLog() {
  return audioLog.slice();
}

if (typeof wx !== 'undefined') {
  wx.onHide?.(() => {
    hidden = true;
    auditCounts.hideCount += 1;
    syncAudioState();
  });
  wx.onShow?.(() => {
    hidden = false;
    auditCounts.showCount += 1;
    syncAudioState();
  });
}
