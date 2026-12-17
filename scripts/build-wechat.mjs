import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { build } from 'vite';

const repo = resolve(dirname(new URL(import.meta.url).pathname), '..');
const mini = resolve(repo, 'wechat-minigame');
const buildOutput = resolve(repo, 'node_modules/.cache/block-crush-wechat-build');
const assets = resolve(mini, 'assets');
const localReference = resolve(mini, 'local-reference');
const audioDir = resolve(assets, 'audio');
await mkdir(assets, { recursive: true });
await mkdir(audioDir, { recursive: true });

let sharp = null;
try {
  const mod = await import('sharp');
  sharp = mod.default ?? mod;
} catch {
  sharp = null;
}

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
if (hasCompleteReferenceSprites && sharp) {
  for (const name of ['hammer', 'rewind', 'shuffle', 'switcher', 'lighting']) {
    const filename = referenceSprites[name];
    await sharp(resolve(localReference, filename))
      .modulate({ saturation: 1.25 })
      .png()
      .toFile(resolve(localReference, `${name}-saturated.png`));
  }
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
  const outPng = resolve(assets, `${name}.png`);
  if (sharp) {
    await sharp(resolve(repo, 'public/assets', `${name}.svg`))
      .resize(name === 'cat-avatar' ? 128 : 96, name === 'cat-avatar' ? 128 : 112, { fit: 'contain' })
      .png()
      .toFile(outPng);
  } else {
    await access(outPng);
  }
}

// Preserve original tracked WAV assets byte-for-byte; never synthesize or overwrite them.
const requiredAudioFiles = [
  'apple.wav',
  'button.wav',
  'clear.wav',
  'invalid.wav',
  'lose.wav',
  'music.wav',
  'place.wav',
  'win.wav',
];
for (const filename of requiredAudioFiles) {
  await access(resolve(audioDir, filename));
}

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

console.log('Built native WeChat Mini Game package at wechat-minigame/ (original WAV assets preserved).');
