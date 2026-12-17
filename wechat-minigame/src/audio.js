// Original WAV-only WeChat Mini Game audio module (restored from baseline 17c15a0 flow).
// Plays exact packaged WAV assets via wx.createInnerAudioContext() with zero procedural synthesis.
// Attempts automatic BGM playback on launch, unlocks seamlessly on first ordinary tap/drag if blocked,
// and respects explicit mute persistence, modal/ad pauses, and WeChat onHide/onShow lifecycle.

const STORAGE_PREFIX = 'block-crush.';
const AUDIO_DIR = 'assets/audio';
const SOUND_NAMES = ['button', 'place', 'clear', 'apple', 'invalid', 'win', 'lose'];
const MUSIC_VOLUME = 0.16;
const SFX_VOLUME = 0.68;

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

let musicPlayer = null;
let musicPlaying = false;
let autoStartAttempted = false;
let autoplayBlocked = false;
let lastWinPlayedAt = 0;

const soundPools = new Map(SOUND_NAMES.map((name) => [name, [null, null]]));
const soundCursors = new Map();
const startedPlayers = new WeakSet();

const audit = {
  musicPlayCalls: 0,
  musicPauseCalls: 0,
  sfxTotal: 0,
  byType: Object.create(null),
  playedFiles: Object.create(null),
  hideCount: 0,
  showCount: 0,
};

function isSilenced() {
  return paused || hidden || adPaused;
}

function assetPath(file) {
  return `${AUDIO_DIR}/${file}.wav`;
}

function recordPlayedFile(src) {
  audit.playedFiles[src] = (audit.playedFiles[src] || 0) + 1;
}

function makePlayer(file, loop = false) {
  try {
    if (typeof wx === 'undefined' || typeof wx.createInnerAudioContext !== 'function') return null;
    const player = wx.createInnerAudioContext();
    if (!player) return null;
    player.src = assetPath(file);
    player.loop = loop;
    player.volume = loop ? MUSIC_VOLUME : SFX_VOLUME;
    if (loop) {
      player.onPlay?.(() => {
        musicPlaying = true;
        autoplayBlocked = false;
      });
      player.onPause?.(() => {
        musicPlaying = false;
      });
      player.onStop?.(() => {
        musicPlaying = false;
      });
      player.onError?.(() => {
        musicPlaying = false;
        if (!unlocked) autoplayBlocked = true;
      });
    }
    return player;
  } catch (error) {
    console.warn?.(`[Block Crush] audio unavailable: ${file}`, error);
    return null;
  }
}

function stopMusic() {
  if (musicPlayer && (musicPlaying || startedPlayers.has(musicPlayer))) {
    try {
      musicPlayer.pause?.();
      audit.musicPauseCalls += 1;
    } catch {}
  }
  musicPlaying = false;
}

function startMusic({ fromAutoStart = false } = {}) {
  if (!musicEnabled || isSilenced()) return false;
  if (!musicPlayer) {
    musicPlayer = makePlayer('music', true);
  }
  if (!musicPlayer) return false;
  if (musicPlaying && !autoplayBlocked) return true;

  try {
    audit.musicPlayCalls += 1;
    const result = musicPlayer.play?.();
    startedPlayers.add(musicPlayer);
    recordPlayedFile(musicPlayer.src);

    if (result && typeof result.then === 'function') {
      // Browser/HTMLAudio-backed hosts return a Promise that rejects if autoplay is blocked.
      result.then(() => {
        if (musicEnabled && !isSilenced()) {
          musicPlaying = true;
          autoplayBlocked = false;
        }
      }).catch(() => {
        musicPlaying = false;
        autoplayBlocked = true;
      });
    } else if (musicPlayer.__autoplayBlocked) {
      // Explicit test harness flag for deterministic blocked-autoplay simulation.
      musicPlaying = false;
      autoplayBlocked = true;
    } else {
      musicPlaying = true;
      autoplayBlocked = false;
    }
    return !autoplayBlocked;
  } catch {
    musicPlaying = false;
    if (fromAutoStart) autoplayBlocked = true;
    return false;
  }
}

function syncMusicState() {
  if (isSilenced() || !musicEnabled) {
    stopMusic();
  } else if (unlocked || autoStartAttempted) {
    startMusic({ fromAutoStart: !unlocked });
  }
}

export function attemptAutoStartMusic() {
  autoStartAttempted = true;
  if (!musicEnabled || isSilenced()) return false;
  return startMusic({ fromAutoStart: true });
}

export function unlockAudio() {
  const wasUnlocked = unlocked;
  unlocked = true;
  if (musicEnabled && !isSilenced()) {
    if (!wasUnlocked || !musicPlaying || autoplayBlocked) {
      startMusic({ fromAutoStart: false });
    }
  }
}

export function playSound(name) {
  if (!effectsEnabled || isSilenced()) return false;
  const pool = soundPools.get(name);
  if (!pool) return false;
  if (!unlocked) unlocked = true;

  const index = (soundCursors.get(name) ?? 0) % pool.length;
  soundCursors.set(name, index + 1);
  const player = pool[index] ?? (pool[index] = makePlayer(name, false));
  if (!player) return false;

  try {
    if (startedPlayers.has(player)) player.stop?.();
    const res = player.play?.();
    if (res && typeof res.catch === 'function') res.catch(() => {});
    startedPlayers.add(player);
    audit.sfxTotal += 1;
    audit.byType[name] = (audit.byType[name] || 0) + 1;
    recordPlayedFile(player.src);
    return true;
  } catch {
    return false;
  }
}

export function playClick() {
  return playSound('button');
}

export function playHover() {
  // Original game does not play synthesized hover beeps.
  return false;
}

export function playPlace() {
  return playSound('place');
}

export function playClear() {
  return playSound('clear');
}

export function playBlast() {
  return playSound('clear');
}

export function playWin() {
  const now = Date.now();
  if (now - lastWinPlayedAt < 600) return false;
  lastWinPlayedAt = now;
  return playSound('win');
}

export function playFail() {
  return playSound('lose');
}

export function playRevive() {
  // Use original apple.wav chime for rescue revive; reserve win.wav strictly for level clear.
  return playSound('apple');
}

export function playWarn() {
  return playSound('invalid');
}

export function toggleMusic() {
  musicEnabled = !musicEnabled;
  writeSetting('musicEnabled', musicEnabled);
  syncMusicState();
  return musicEnabled;
}

export function toggleEffects() {
  effectsEnabled = !effectsEnabled;
  writeSetting('effectsEnabled', effectsEnabled);
  return effectsEnabled;
}

export function setAudioPaused(value) {
  paused = Boolean(value);
  syncMusicState();
}

export function setAdAudioPaused(value) {
  adPaused = Boolean(value);
  syncMusicState();
}

export function audioSettings() {
  return {
    musicEnabled,
    effectsEnabled,
    unlocked,
    paused,
    hidden,
    adPaused,
    autoStartAttempted,
    autoplayBlocked,
    musicPlaying,
    bgmActive: Boolean(musicPlaying && musicEnabled && !isSilenced()),
    musicSrc: musicPlayer ? musicPlayer.src : assetPath('music'),
    synthUsed: false,
  };
}

export function getAudioAudit() {
  return {
    ...audioSettings(),
    musicPlayCalls: audit.musicPlayCalls,
    musicPauseCalls: audit.musicPauseCalls,
    sfxTotal: audit.sfxTotal,
    byType: { ...audit.byType },
    playedFiles: { ...audit.playedFiles },
    hideCount: audit.hideCount,
    showCount: audit.showCount,
  };
}

if (typeof wx !== 'undefined') {
  wx.onHide?.(() => {
    hidden = true;
    audit.hideCount += 1;
    syncMusicState();
  });
  wx.onShow?.(() => {
    hidden = false;
    audit.showCount += 1;
    syncMusicState();
  });
}
