import { createHash } from 'node:crypto';
import { access, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePackage = path.join(repo, 'wechat-minigame');
const releasesRoot = path.join(repo, 'releases', 'wechat-mini-game');
const require = createRequire(import.meta.url);
const ciPackageVersion = '2.1.31';
const ciBootstrapFlag = 'BLOCK_CRUSH_WECHAT_CI_BOOTSTRAPPED';
const validVersion = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

function git(...args) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
}

function sourceState() {
  return {
    commit: git('rev-parse', 'HEAD'),
    branch: git('branch', '--show-current'),
    dirty: Boolean(git('status', '--porcelain')),
  };
}

function releasePath(version) {
  if (!validVersion.test(version) || version.includes('..')) {
    throw new Error(`Invalid release version: ${version}`);
  }
  return path.join(releasesRoot, version);
}

async function walkFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = path.join(prefix, entry.name);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walkFiles(absolute, relative));
    else if (entry.isFile()) files.push({ absolute, relative: relative.split(path.sep).join('/') });
  }
  return files.sort((a, b) => a.relative.localeCompare(b.relative));
}

async function hashFiles(directory) {
  // WeChat DevTools creates project.private.config.json beside the release
  // files. It contains local editor choices (such as the simulator base
  // library) and is excluded from uploads, so it must not invalidate a
  // checksummed release snapshot. node_modules is likewise excluded at upload.
  const files = (await walkFiles(directory)).filter(({ relative }) =>
    relative !== 'project.private.config.json' && !relative.startsWith('node_modules/'));
  return Object.fromEntries(await Promise.all(files.map(async ({ absolute, relative }) => {
    const bytes = await readFile(absolute);
    return [relative, createHash('sha256').update(bytes).digest('hex')];
  })));
}

async function writeManifest(version, packageDirectory, {
  description = '', rollbackOf = null, packageSource = null, source = null,
} = {}) {
  const capturedSource = source ?? sourceState();
  const manifest = {
    schemaVersion: 1,
    target: 'wechat-mini-game',
    version,
    description,
    createdAt: new Date().toISOString(),
    source: capturedSource,
    packageSource: packageSource ?? capturedSource,
    rollbackOf,
    packageSha256: await hashFiles(packageDirectory),
  };
  await writeFile(path.join(path.dirname(packageDirectory), 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function copyPackage(from, to) {
  await mkdir(to, { recursive: true });
  for (const name of ['game.js', 'game.json', 'project.config.json', 'README.md', 'assets']) {
    await access(path.join(from, name));
    await cp(path.join(from, name), path.join(to, name), { recursive: true, force: false, errorOnExist: true });
  }
  // The native bundle enables these assets when the local research pack is
  // installed. Keep the snapshot self-contained so it cannot silently fall
  // back to the less faithful tracked artwork/audio. The directory remains
  // git-ignored because its source and license are not recorded in this repo.
  try {
    await access(path.join(from, 'local-reference'));
    await cp(path.join(from, 'local-reference'), path.join(to, 'local-reference'), {
      recursive: true, force: false, errorOnExist: true,
    });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function prepare(version, description = '') {
  const target = releasePath(version);
  await access(target).then(() => { throw new Error(`Release folder already exists: releases/wechat-mini-game/${version}`); }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  execFileSync('npm', ['run', 'build:wechat'], { cwd: repo, stdio: 'inherit' });
  const source = sourceState();
  const packageDirectory = path.join(target, 'package');
  await mkdir(target, { recursive: true });
  try {
    await copyPackage(sourcePackage, packageDirectory);
    const manifest = await writeManifest(version, packageDirectory, { description, source });
    console.log(`Prepared immutable release folder: releases/wechat-mini-game/${version}`);
    console.log(`Source commit: ${manifest.source.commit}${manifest.source.dirty ? ' (working tree has uncommitted changes)' : ''}`);
    console.log(`Package files: ${Object.keys(manifest.packageSha256).length}`);
  } catch (error) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
}

async function readRelease(version) {
  const target = releasePath(version);
  const manifestPath = path.join(target, 'manifest.json');
  const packageDirectory = path.join(target, 'package');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const actual = await hashFiles(packageDirectory);
  if (JSON.stringify(actual) !== JSON.stringify(manifest.packageSha256)) {
    throw new Error(`Release package checksum mismatch: releases/wechat-mini-game/${version}`);
  }
  return { target, packageDirectory, manifest };
}

async function upload(version, descriptionOverride) {
  const { target, packageDirectory, manifest } = await readRelease(version);
  const appid = process.env.WECHAT_APPID
    || JSON.parse(await readFile(path.join(packageDirectory, 'project.config.json'), 'utf8')).appid;
  const privateKeyPath = process.env.WECHAT_UPLOAD_KEY_PATH;
  if (!privateKeyPath) {
    throw new Error('Set WECHAT_UPLOAD_KEY_PATH to the local WeChat code-upload private key file. The key itself must stay outside Git.');
  }
  await access(privateKeyPath);
  if (!/^wx[a-zA-Z0-9]{16,32}$/.test(appid)) throw new Error('WECHAT_APPID or package project.config.json must contain a valid WeChat AppID.');
  if (process.env.WECHAT_APPID && process.env.WECHAT_APPID !== JSON.parse(await readFile(path.join(packageDirectory, 'project.config.json'), 'utf8')).appid) {
    throw new Error('WECHAT_APPID does not match the AppID recorded in this release package.');
  }

  let ci = null;
  for (const binaryDirectory of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!binaryDirectory.endsWith(`${path.sep}node_modules${path.sep}.bin`)) continue;
    try {
      const npmExecRequire = createRequire(path.join(path.dirname(binaryDirectory), 'release-loader.cjs'));
      ci = npmExecRequire('miniprogram-ci');
      break;
    } catch {}
  }
  if (!ci) {
    try { ci = require('miniprogram-ci'); } catch {}
  }
  if (!ci) {
    if (process.env[ciBootstrapFlag] === '1') {
      throw new Error(`Could not load miniprogram-ci@${ciPackageVersion} from the npm exec environment.`);
    }
    console.log(`Downloading the pinned WeChat uploader miniprogram-ci@${ciPackageVersion} into npm's local cache...`);
    execFileSync('npm', [
      'exec', '--yes', `--package=miniprogram-ci@${ciPackageVersion}`, '--',
      'node', fileURLToPath(import.meta.url), 'upload', version,
      ...(descriptionOverride ? [descriptionOverride] : []),
    ], {
      cwd: repo,
      stdio: 'inherit',
      env: { ...process.env, [ciBootstrapFlag]: '1' },
    });
    return;
  }
  const project = new ci.Project({
    appid,
    type: 'miniGame',
    projectPath: packageDirectory,
    privateKeyPath,
    ignores: ['project.private.config.json', 'node_modules/**/*'],
  });
  const description = descriptionOverride ?? manifest.description ?? '';
  const result = await ci.upload({
    project,
    version: manifest.version,
    desc: description,
    setting: { useProjectConfig: true },
  });
  await writeFile(path.join(target, 'upload.json'), `${JSON.stringify({
    uploadedAt: new Date().toISOString(),
    version: manifest.version,
    appid,
    result: result === true ? 'uploaded' : 'completed',
    channel: 'development / experience build only',
  }, null, 2)}\n`);
  console.log(`Uploaded ${manifest.version} as a WeChat development/experience build.`);
  console.log('This does not submit platform review or release to production.');
}

async function rollback(sourceVersion, newVersion, description = '') {
  const source = await readRelease(sourceVersion);
  const rollbackSource = sourceState();
  const target = releasePath(newVersion);
  await access(target).then(() => { throw new Error(`Release folder already exists: releases/wechat-mini-game/${newVersion}`); }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  await mkdir(target, { recursive: true });
  const packageDirectory = path.join(target, 'package');
  try {
    await cp(source.packageDirectory, packageDirectory, { recursive: true, force: false, errorOnExist: true });
    await writeManifest(newVersion, packageDirectory, {
      description: description || `Rollback build from ${sourceVersion}`,
      rollbackOf: sourceVersion,
      packageSource: source.manifest.packageSource ?? source.manifest.source,
      source: rollbackSource,
    });
    console.log(`Prepared rollback snapshot from ${sourceVersion} as ${newVersion}.`);
    await upload(newVersion, description || `Rollback build from ${sourceVersion}`);
  } catch (error) {
    // Keep the snapshot after an upload error. It remains a useful, checksummed
    // recovery point and can be uploaded again after checking platform status.
    throw error;
  }
}

const [action, ...args] = process.argv.slice(2);
try {
  if (action === 'prepare') {
    const [version, ...description] = args;
    if (!version) throw new Error('Usage: npm run wechat:release -- prepare <version> [description]');
    await prepare(version, description.join(' '));
  } else if (action === 'upload') {
    const [version, ...description] = args;
    if (!version) throw new Error('Usage: npm run wechat:release -- upload <version> [description]');
    await upload(version, description.join(' ') || undefined);
  } else if (action === 'rollback') {
    const [sourceVersion, newVersion, ...description] = args;
    if (!sourceVersion || !newVersion) throw new Error('Usage: npm run wechat:release -- rollback <existing-version> <new-version> [description]');
    await rollback(sourceVersion, newVersion, description.join(' '));
  } else if (action === 'verify') {
    const [version] = args;
    if (!version) throw new Error('Usage: npm run wechat:release -- verify <version>');
    const release = await readRelease(version);
    console.log(JSON.stringify({
      version: release.manifest.version,
      commit: release.manifest.source.commit,
      rollbackOf: release.manifest.rollbackOf,
      files: Object.keys(release.manifest.packageSha256).length,
      checksum: 'ok',
    }, null, 2));
  } else {
    throw new Error('Actions: prepare, upload, rollback, verify');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
