import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { build } from 'vite';

const repo = resolve(dirname(new URL(import.meta.url).pathname), '..');
const mini = resolve(repo, 'wechat-minigame');
const buildOutput = resolve(repo, 'node_modules/.cache/block-crush-wechat-build');
const assets = resolve(mini, 'assets');
const localReference = resolve(mini, 'local-reference');
const audioDir = resolve(assets, 'audio');
await mkdir(assets, { recursive: true });
await mkdir(audioDir, { recursive: true });

// Keep extracted study art in an ignored sidecar directory. It can improve a
// local WeChat preview without replacing tracked fallback assets or entering Git.
const referenceSprites = {
  apple: 'apple.png', 'cat-avatar': 'cat.png', chest: 'chest.png',
  hammer: 'hammer.png', rewind: 'rewind.png', shuffle: 'shuffle.png',
  switcher: 'switcher.png', lighting: 'lighting.png', lock: 'lock.png',
  'power-up-frame': 'power-up-frame.png',
};
await rm(localReference, { recursive: true, force: true });
await mkdir(localReference, { recursive: true });
let hasCompleteReferenceSprites = true;
for (const [name, filename] of Object.entries(referenceSprites)) {
  const destination = resolve(localReference, filename);
  const reference = resolve(repo, 'public/local-reference', filename);
  try {
    await access(reference);
    await cp(reference, destination);
  } catch {
    hasCompleteReferenceSprites = false;
  }
}
// The web booster art has CSS saturate(1.25) before its drop shadow. Bake the
// same color treatment into dedicated sprites because Mini Game Canvas filter
// support varies across WeChat runtime versions.
if (hasCompleteReferenceSprites) {
  for (const name of ['hammer', 'rewind', 'shuffle', 'switcher', 'lighting']) {
    const filename = referenceSprites[name];
    await sharp(resolve(localReference, filename))
      .modulate({ saturation: 1.25 })
      .png()
      .toFile(resolve(localReference, `${name}-saturated.png`));
  }
}
const localReferenceAudio = resolve(localReference, 'audio');
await mkdir(localReferenceAudio, { recursive: true });
for (const name of ['button', 'place', 'clear', 'apple', 'win']) {
  const reference = resolve(repo, 'public/local-reference', 'audio', `${name}.wav`);
  try {
    await access(reference);
    await cp(reference, resolve(localReferenceAudio, `${name}.wav`));
  } catch {}
}
if (!hasCompleteReferenceSprites) await rm(localReference, { recursive: true, force: true });

// Mini Game's wx.loadFont is unreliable with family names containing spaces.
// Produce an otherwise byte-identical font with a distinct OFL-compliant
// family name for the WeChat target; web keeps the original Lilita One file.
function fontChecksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    const word = ((bytes[i] ?? 0) << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    sum = (sum + (word >>> 0)) >>> 0;
  }
  return sum;
}

async function writeWechatFont() {
  const source = await readFile(resolve(repo, 'public/assets/fonts/LilitaOne-Regular.ttf'));
  const font = Buffer.from(source);
  const tableCount = font.readUInt16BE(4);
  const tables = new Map();
  for (let index = 0; index < tableCount; index += 1) {
    const record = 12 + index * 16;
    const tag = font.toString('ascii', record, record + 4);
    tables.set(tag, {
      offset: font.readUInt32BE(record + 8),
      length: font.readUInt32BE(record + 12),
      checksumOffset: record + 4,
    });
  }
  const nameTable = tables.get('name');
  const headTable = tables.get('head');
  if (!nameTable || !headTable) throw new Error('The reference font is missing its name or head table.');

  const nameOffset = nameTable.offset;
  const count = font.readUInt16BE(nameOffset + 2);
  const stringsOffset = font.readUInt16BE(nameOffset + 4);
  let changed = 0;
  for (let index = 0; index < count; index += 1) {
    const record = nameOffset + 6 + index * 12;
    const platform = font.readUInt16BE(record);
    const nameId = font.readUInt16BE(record + 6);
    if (![1, 4, 6].includes(nameId)) continue;
    const length = font.readUInt16BE(record + 8);
    const stringOffset = font.readUInt16BE(record + 10);
    const value = nameId === 6 ? 'CokeRound' : 'CokeRoundX';
    const unicode = platform === 0 || platform === 3;
    const encoded = unicode ? Buffer.alloc(value.length * 2) : Buffer.from(value, 'ascii');
    if (unicode) [...value].forEach((character, characterIndex) => encoded.writeUInt16BE(character.charCodeAt(0), characterIndex * 2));
    if (encoded.length !== length) throw new Error(`Unexpected reserved family name length for name ID ${nameId}.`);
    encoded.copy(font, nameOffset + stringsOffset + stringOffset);
    changed += 1;
  }
  if (changed < 3) throw new Error('The reference font family names could not be rewritten.');

  // Recompute SFNT table checksums and the whole-font adjustment after the
  // equal-length name substitutions, so the generated TTF remains valid.
  font.writeUInt32BE(0, headTable.offset + 8);
  for (const [tag, table] of tables) {
    const bytes = Buffer.from(font.subarray(table.offset, table.offset + table.length));
    if (tag === 'head') bytes.writeUInt32BE(0, 8);
    font.writeUInt32BE(fontChecksum(bytes), table.checksumOffset);
  }
  font.writeUInt32BE((0xb1b0afba - fontChecksum(font)) >>> 0, headTable.offset + 8);
  if (fontChecksum(font) !== 0xb1b0afba) throw new Error('The generated WeChat font checksum is invalid.');
  await writeFile(resolve(assets, 'CokeRoundX.ttf'), font);
  await cp(resolve(repo, 'public/assets/fonts/OFL.txt'), resolve(assets, 'CokeRoundX-OFL.txt'));
}
await writeWechatFont();

for (const name of ['apple', 'pear', 'avocado', 'plum', 'cat-avatar', 'chest']) {
  await sharp(resolve(repo, 'public/assets', `${name}.svg`))
    .resize(name === 'cat-avatar' ? 128 : 96, name === 'cat-avatar' ? 128 : 112, { fit: 'contain' })
    .png()
    .toFile(resolve(assets, `${name}.png`));
}

const sampleRate = 22050;
async function writeWave(name, seconds, sampleAt) {
  const count = Math.floor(sampleRate * seconds);
  const data = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i += 1) {
    const value = Math.max(-1, Math.min(1, sampleAt(i / sampleRate, i / count)));
    data.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  await writeFile(resolve(audioDir, `${name}.wav`), Buffer.concat([header, data]));
}

function blip(startHz, endHz, seconds, volume = 0.35, harmonic = 0) {
  return (time) => {
    if (time > seconds) return 0;
    const progress = time / seconds;
    const envelope = Math.min(1, time * 100) * (1 - progress) ** 2.2;
    const hz = startHz + (endHz - startHz) * progress;
    return volume * envelope * (Math.sin(2 * Math.PI * hz * time) + harmonic * Math.sin(4 * Math.PI * hz * time));
  };
}

for (const [name, start, end, length, volume] of [
  ['button', 660, 940, 0.12, 0.22],
  ['place', 360, 590, 0.2, 0.3],
  ['clear', 480, 1080, 0.42, 0.28],
  ['apple', 880, 1760, 0.32, 0.2],
  ['invalid', 310, 180, 0.2, 0.27],
  ['win', 520, 1040, 0.7, 0.3],
  ['lose', 460, 170, 0.6, 0.27],
]) await writeWave(name, length, blip(start, end, length, volume, 0.22));

const BPM = 112;
const stepSeconds = 60 / BPM / 2;
const chords = [
  { bass: 48, notes: [60, 64, 67], melody: [72, 74, 76, 79] },
  { bass: 45, notes: [57, 60, 64], melody: [69, 72, 76, 79] },
  { bass: 41, notes: [53, 57, 60], melody: [69, 72, 74, 77] },
  { bass: 43, notes: [55, 59, 62], melody: [67, 71, 74, 79] },
];
const melodySteps = [0, null, 1, null, 2, 1, null, 3, 2, null, 1, 0, null, 1, 2, null];
const midiFrequency = (note) => 440 * 2 ** ((note - 69) / 12);
const musicVoices = [];
function addMusicVoice(start, note, duration, volume, shape = 'sine') {
  musicVoices.push({ start, frequency: midiFrequency(note), duration, volume, shape });
}
for (let step = 0; step < 64; step += 1) {
  const chord = chords[Math.floor(step / 16) % chords.length];
  const withinBar = step % 16;
  const at = step * stepSeconds;
  if (withinBar === 0 || withinBar === 8) addMusicVoice(at, chord.bass, 0.48, 0.11);
  if (withinBar % 4 === 0) addMusicVoice(at, chord.notes[(withinBar / 4) % chord.notes.length], 0.30, 0.038, 'triangle');
  const melodyIndex = melodySteps[withinBar];
  if (melodyIndex !== null) addMusicVoice(at, chord.melody[melodyIndex], 0.18, 0.032);
}
const musicDuration = stepSeconds * 64;
const musicSampleCount = Math.floor(sampleRate * musicDuration);
const musicData = Buffer.alloc(musicSampleCount * 2);
let nextVoice = 0;
let activeVoices = [];
for (let sampleIndex = 0; sampleIndex < musicSampleCount; sampleIndex += 1) {
  const time = sampleIndex / sampleRate;
  while (musicVoices[nextVoice]?.start <= time) activeVoices.push(musicVoices[nextVoice++]);
  activeVoices = activeVoices.filter((voice) => time < voice.start + voice.duration);
  let sample = 0;
  for (const voice of activeVoices) {
    const localTime = time - voice.start;
    const attack = Math.min(0.012, voice.duration / 4);
    const envelope = localTime < attack
      ? 0.0001 * (voice.volume / 0.0001) ** (localTime / attack)
      : voice.volume * (0.0001 / voice.volume) ** ((localTime - attack) / (voice.duration - attack));
    const phase = (voice.frequency * localTime) % 1;
    const oscillator = voice.shape === 'triangle'
      ? 1 - 4 * Math.abs(phase - 0.5)
      : Math.sin(2 * Math.PI * phase);
    sample += oscillator * envelope;
  }
  musicData.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), sampleIndex * 2);
}
const musicHeader = Buffer.alloc(44);
musicHeader.write('RIFF', 0);
musicHeader.writeUInt32LE(36 + musicData.length, 4);
musicHeader.write('WAVE', 8);
musicHeader.write('fmt ', 12);
musicHeader.writeUInt32LE(16, 16);
musicHeader.writeUInt16LE(1, 20);
musicHeader.writeUInt16LE(1, 22);
musicHeader.writeUInt32LE(sampleRate, 24);
musicHeader.writeUInt32LE(sampleRate * 2, 28);
musicHeader.writeUInt16LE(2, 32);
musicHeader.writeUInt16LE(16, 34);
musicHeader.write('data', 36);
musicHeader.writeUInt32LE(musicData.length, 40);
await writeFile(resolve(audioDir, 'music.wav'), Buffer.concat([musicHeader, musicData]));

await build({
  configFile: false,
  root: mini,
  mode: 'production',
  logLevel: 'info',
  define: { __WECHAT_REFERENCE_ASSETS__: JSON.stringify(hasCompleteReferenceSprites) },
  build: {
    target: 'es2018',
    outDir: buildOutput,
    emptyOutDir: true,
    lib: {
      entry: resolve(mini, 'src/game.js'),
      name: 'BlockCrushMiniGame',
      formats: ['iife'],
      fileName: () => 'game.js',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

await cp(resolve(buildOutput, 'game.js'), resolve(mini, 'game.js'));

console.log('Built native WeChat Mini Game package at wechat-minigame/.');
