// Single-sequencer WebAudio synthesizer (GameCity #01 fidelity) with InnerAudioContext WAV fallback.
// Guarantees zero overlapping BGM tracks across mute, pause, modal, ad, and background hide/show.

const STORAGE_PREFIX = 'block-crush.';
const CHORDS = [
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 349.23],
];
const BASS_LINE = [
  130.81, 0, 130.81, 146.83, 164.81, 0, 130.81, 0,
  110.0, 0, 110.0, 130.81, 146.83, 0, 110.0, 0,
  87.31, 0, 87.31, 98.0, 110.0, 0, 130.81, 0,
  98.0, 0, 123.47, 0, 146.83, 0, 123.47, 110.0,
];
const LEAD_MELODY = [
  523.25, 0, 659.25, 783.99, 0, 659.25, 587.33, 523.25,
  659.25, 0, 783.99, 880.0, 0, 783.99, 659.25, 0,
  698.46, 0, 880.0, 1046.5, 0, 880.0, 783.99, 659.25,
  587.33, 0, 659.25, 783.99, 987.77, 0, 783.99, 0,
];
const COMBO_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

function readSetting(key) {
  try {
    const value = wx.getStorageSync?.(`${STORAGE_PREFIX}${key}`);
    return value === false || value === 'false' ? false : true;
  } catch {
    return true;
  }
}

function writeSetting(key, value) {
  try {
    wx.setStorageSync?.(`${STORAGE_PREFIX}${key}`, Boolean(value));
  } catch {}
}

let musicEnabled = readSetting('musicEnabled');
let effectsEnabled = readSetting('effectsEnabled');
let unlocked = false;
let paused = false;
let hidden = false;
let adPaused = false;

let webAudio = null;
let masterGain = null;
let bgmGain = null;
let noiseBuf = null;
let bgmTimer = null;
let bgmStep = 0;

// InnerAudioContext fallback (for WeChat runtimes or harnesses without WebAudio)
const wavNames = ['button', 'place', 'clear', 'invalid', 'win', 'lose'];
const wavPools = new Map(wavNames.map((n) => [n, [null, null]]));
const wavCursors = new Map();
const startedWav = new WeakSet();
let fallbackMusic = null;

const audit = {
  bgmTicks: 0,
  sfxTotal: 0,
  byType: Object.create(null),
  hideCount: 0,
  showCount: 0,
};

function isSilenced() {
  return paused || hidden || adPaused;
}

function ensureWebAudio() {
  if (!unlocked || isSilenced()) return null;
  if (!webAudio) {
    try {
      if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
        webAudio = wx.createWebAudioContext();
      } else if (typeof AudioContext !== 'undefined') {
        webAudio = new AudioContext();
      }
    } catch {
      webAudio = null;
    }
    if (!webAudio) return null;
    try {
      masterGain = webAudio.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(webAudio.destination);

      bgmGain = webAudio.createGain();
      bgmGain.gain.value = 0.36;
      bgmGain.connect(masterGain);

      const sr = webAudio.sampleRate || 44100;
      noiseBuf = webAudio.createBuffer(1, Math.floor(sr * 0.25), sr);
      const data = noiseBuf.getChannelData(0);
      let seed = 1337;
      for (let i = 0; i < data.length; i += 1) {
        seed = (seed * 16807) % 2147483647;
        data[i] = (seed / 2147483647) * 2 - 1;
      }
    } catch {}
  }
  if (webAudio && webAudio.state === 'suspended' && typeof webAudio.resume === 'function') {
    try {
      const p = webAudio.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }
  return webAudio;
}

function tone(freq, dur, type = 'triangle', vol = 0.14, delay = 0, freqEnd = null, dest = null) {
  const c = ensureWebAudio();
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
  const c = ensureWebAudio();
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

function makeWavPlayer(file, loop = false) {
  try {
    if (typeof wx === 'undefined' || typeof wx.createInnerAudioContext !== 'function') return null;
    const player = wx.createInnerAudioContext();
    player.src = `assets/audio/${file}.wav`;
    player.loop = loop;
    player.volume = loop ? 0.16 : 0.65;
    return player;
  } catch {
    return null;
  }
}

function playWavCue(name) {
  const pool = wavPools.get(name);
  if (!pool) return;
  const idx = (wavCursors.get(name) ?? 0) % pool.length;
  wavCursors.set(name, idx + 1);
  const player = pool[idx] ?? (pool[idx] = makeWavPlayer(name, false));
  if (player && startedWav.has(player)) player.stop?.();
  player?.play?.();
  if (player) startedWav.add(player);
}

function bgmTick() {
  if (!unlocked || !musicEnabled || isSilenced()) return;
  const c = ensureWebAudio();
  if (!c || (c.state && c.state !== 'running')) return;

  const step = bgmStep % 32;
  const bar = Math.floor(step / 8);
  audit.bgmTicks += 1;

  if (step % 8 === 0) {
    CHORDS[bar].forEach((f) => tone(f, 0.72, 'sine', 0.032, 0, null, bgmGain));
  }
  const bassF = BASS_LINE[step];
  if (bassF > 0) tone(bassF, 0.14, 'triangle', 0.082, 0, bassF * 0.99, bgmGain);
  const leadF = LEAD_MELODY[step];
  if (leadF > 0) tone(leadF, 0.13, 'triangle', 0.044, 0, null, bgmGain);
  if (step % 4 === 0) tone(135, 0.09, 'sine', 0.105, 0, 44, bgmGain);
  if (step % 2 === 1) noiseHit(0.03, 0.02, 6800, 0, bgmGain);
  bgmStep += 1;
}

function stopBgm() {
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
  fallbackMusic?.pause?.();
}

function startBgm() {
  if (!unlocked || !musicEnabled || isSilenced()) return;
  // Single sequencer guarantee: never create a second bgmTimer
  const c = ensureWebAudio();
  if (c) {
    if (!bgmTimer) {
      bgmTimer = setInterval(bgmTick, 135);
    }
  }
  if (!fallbackMusic) {
    fallbackMusic = makeWavPlayer('music', true);
  }
  if (!c && fallbackMusic) {
    fallbackMusic.play?.();
  }
}

function recordSfx(name) {
  audit.sfxTotal += 1;
  audit.byType[name] = (audit.byType[name] || 0) + 1;
}

function syncAudioState() {
  if (masterGain) {
    masterGain.gain.value = isSilenced() ? 0 : 0.85;
  }
  if (isSilenced() || !musicEnabled) {
    stopBgm();
  } else if (unlocked) {
    startBgm();
  }
}

export function unlockAudio() {
  if (!unlocked) {
    unlocked = true;
    ensureWebAudio();
    if (!fallbackMusic && musicEnabled) {
      fallbackMusic = makeWavPlayer('music', true);
    }
  }
  if (musicEnabled && !isSilenced()) startBgm();
}

export function playClick() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('click');
  if (ensureWebAudio()) {
    tone(540, 0.048, 'triangle', 0.13, 0, 860);
    tone(1080, 0.028, 'sine', 0.05, 0.01);
  }
  playWavCue('button');
}

export function playHover() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('hover');
  if (ensureWebAudio()) {
    tone(740, 0.025, 'sine', 0.04, 0, 880);
  }
}

export function playPlace() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('place');
  if (ensureWebAudio()) {
    tone(230, 0.09, 'triangle', 0.18, 0, 145);
    tone(540, 0.055, 'sine', 0.08, 0, 410);
  }
  playWavCue('place');
}

export function playClear(lines = 1, combo = 1) {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('clear');
  if (ensureWebAudio()) {
    const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, combo - 1));
    const root = COMBO_SCALE[idx];
    tone(140, 0.16, 'triangle', 0.2, 0, 65);
    tone(root, 0.26, 'sine', 0.16, 0);
    tone(root * 1.25, 0.26, 'sine', 0.13, 0.05);
    tone(root * 1.5, 0.32, 'triangle', 0.12, 0.1);
    if (lines >= 2) tone(root * 2.0, 0.36, 'sine', 0.15, 0.15);
  }
  playWavCue('clear');
}

export function playBlast() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('blast');
  if (ensureWebAudio()) {
    tone(150, 0.28, 'sawtooth', 0.18, 0, 34);
    noiseHit(0.22, 0.16, 900, 0);
    [880, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.14, 'triangle', 0.08, 0.06 + i * 0.04));
  }
  playWavCue('clear');
}

export function playWin() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('win');
  if (ensureWebAudio()) {
    [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, i) => tone(f, 0.15, 'triangle', 0.13, i * 0.055));
  }
  playWavCue('win');
}

export function playFail() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('fail');
  if (ensureWebAudio()) {
    [440, 392, 349.23, 261.63].forEach((f, i) => tone(f, 0.2, 'sawtooth', 0.095, i * 0.115, f * 0.92));
    tone(110, 0.26, 'sine', 0.12, 0.36, 48);
  }
  playWavCue('lose');
}

export function playRevive() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('revive');
  if (ensureWebAudio()) {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => tone(f, 0.16, 'triangle', 0.14, i * 0.052));
  }
  playWavCue('win');
}

export function playWarn() {
  if (!unlocked || !effectsEnabled || isSilenced()) return;
  recordSfx('warn');
  if (ensureWebAudio()) {
    tone(920, 0.065, 'sawtooth', 0.085, 0, 620);
  }
  playWavCue('invalid');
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
  return {
    musicEnabled,
    effectsEnabled,
    unlocked,
    paused,
    hidden,
    adPaused,
    bgmActive: Boolean(bgmTimer),
  };
}

export function getAudioAudit() {
  return {
    ...audioSettings(),
    bgmTicks: audit.bgmTicks,
    sfxTotal: audit.sfxTotal,
    byType: { ...audit.byType },
    hideCount: audit.hideCount,
    showCount: audit.showCount,
  };
}

if (typeof wx !== 'undefined') {
  wx.onHide?.(() => {
    hidden = true;
    audit.hideCount += 1;
    syncAudioState();
  });
  wx.onShow?.(() => {
    hidden = false;
    audit.showCount += 1;
    syncAudioState();
  });
}
