const soundNames = ['button', 'place', 'clear', 'invalid', 'win', 'lose'];
const sounds = new Map();
let music = null;
let unlocked = false;
let musicEnabled = true;
let effectsEnabled = true;

function makePlayer(file, loop = false) {
  try {
    const player = wx.createInnerAudioContext();
    player.src = `assets/audio/${file}.wav`;
    player.loop = loop;
    player.volume = loop ? 0.16 : 0.68;
    return player;
  } catch (error) {
    console.warn?.(`[Block Crush] audio unavailable: ${file}`, error);
    return null;
  }
}

for (const name of soundNames) sounds.set(name, [makePlayer(name), makePlayer(name)]);
music = makePlayer('music', true);
let cursors = new Map();

export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  if (musicEnabled) music?.play?.();
}

export function playSound(name) {
  if (!unlocked || !effectsEnabled) return;
  const pool = sounds.get(name);
  if (!pool) return;
  const index = (cursors.get(name) ?? 0) % pool.length;
  cursors.set(name, index + 1);
  const player = pool[index];
  player?.stop?.();
  player?.play?.();
}

export function toggleMusic() {
  musicEnabled = !musicEnabled;
  if (unlocked) musicEnabled ? music?.play?.() : music?.pause?.();
  return musicEnabled;
}

export function toggleEffects() {
  effectsEnabled = !effectsEnabled;
  return effectsEnabled;
}

export function audioSettings() {
  return { musicEnabled, effectsEnabled };
}

wx.onHide?.(() => { if (unlocked) music?.pause?.(); });
wx.onShow?.(() => { if (unlocked && musicEnabled) music?.play?.(); });
