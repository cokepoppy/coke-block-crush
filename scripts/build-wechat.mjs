import { access, cp, mkdir, rm, writeFile } from 'node:fs/promises';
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

for (const name of ['apple', 'pear', 'avocado', 'plum', 'cat-avatar', 'chest']) {
  await sharp(resolve(repo, 'public/assets', `${name}.svg`))
    .resize(name === 'cat-avatar' ? 128 : 96, name === 'cat-avatar' ? 128 : 112, { fit: 'contain' })
    .png()
    .toFile(resolve(assets, `${name}.png`));
}

await cp(resolve(repo, 'public/assets/fonts/LilitaOne-Regular.ttf'), resolve(assets, 'LilitaOne-Regular.ttf'));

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

const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880, 698.46, 493.88, 587.33, 739.99, 587.33, 440, 523.25, 659.25, 523.25];
await writeWave('music', 8, (time, progress) => {
  const beat = Math.floor(time / 0.5) % melody.length;
  const local = (time % 0.5) / 0.5;
  const envelope = Math.min(1, local * 12, (1 - local) * 8) * Math.min(1, progress * 35, (1 - progress) * 35);
  const freq = melody[beat];
  const lead = Math.sin(2 * Math.PI * freq * time) * 0.11;
  const harmony = Math.sin(2 * Math.PI * (freq / 2) * time) * 0.055;
  const bass = Math.sin(2 * Math.PI * ([130.81, 146.83, 123.47, 110][Math.floor(beat / 4)] || 130.81) * time) * 0.065;
  return (lead + harmony + bass) * envelope;
});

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
