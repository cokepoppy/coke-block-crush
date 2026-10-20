const soundNames = ['button', 'place', 'clear', 'apple', 'invalid', 'win', 'lose'];
const USE_LOCAL_REFERENCE = __WECHAT_REFERENCE_ASSETS__;
const REFERENCE_SOUNDS = new Set(['button', 'place', 'clear', 'apple', 'win']);
const sounds = new Map(soundNames.map((name) => [name, [null, null]]));
const startedPlayers = new WeakSet();
let music = null;
let unlocked = false;

function readSetting(key) {
  try {
    const value = wx.getStorageSync?.(`block-crush.${key}`);
    return value === false || value === 'false' ? false : true;
  } catch {
    return true;
  }
}

function writeSetting(key, value) {
  try { wx.setStorageSync?.(`block-crush.${key}`, Boolean(value)); } catch {}
}

let musicEnabled = readSetting('musicEnabled');
let effectsEnabled = readSetting('effectsEnabled');

function makePlayer(file, loop = false) {
  try {
    const player = wx.createInnerAudioContext();
    const audioDirectory = USE_LOCAL_REFERENCE && REFERENCE_SOUNDS.has(file) ? 'local-reference/audio' : 'assets/audio';
    player.src = `${audioDirectory}/${file}.wav`;
    player.loop = loop;
    player.volume = loop ? 0.16 : 0.68;
    return player;
  } catch (error) {
    console.warn?.(`[Block Crush] audio unavailable: ${file}`, error);
    return null;
  }
}

let cursors = new Map();

function startMusic() {
  if (!music && musicEnabled) music = makePlayer('music', true);
  music?.play?.();
}

export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  if (musicEnabled) startMusic();
}

export function playSound(name) {
  if (!unlocked || !effectsEnabled) return;
  const pool = sounds.get(name);
  if (!pool) return;
  const index = (cursors.get(name) ?? 0) % pool.length;
  cursors.set(name, index + 1);
  const player = pool[index] ?? (pool[index] = makePlayer(name));
  if (player && startedPlayers.has(player)) player.stop?.();
  player?.play?.();
  if (player) startedPlayers.add(player);
}

export function toggleMusic() {
  musicEnabled = !musicEnabled;
  writeSetting('musicEnabled', musicEnabled);
  if (unlocked) musicEnabled ? startMusic() : music?.pause?.();
  return musicEnabled;
}

export function toggleEffects() {
  effectsEnabled = !effectsEnabled;
  writeSetting('effectsEnabled', effectsEnabled);
  return effectsEnabled;
}

export function audioSettings() {
  return { musicEnabled, effectsEnabled };
}

wx.onHide?.(() => { if (unlocked) music?.pause?.(); });
wx.onShow?.(() => { if (unlocked && musicEnabled) startMusic(); });
