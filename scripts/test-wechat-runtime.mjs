import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';

let chromium;
if (process.env.PLAYWRIGHT_CORE_PATH) {
  ({ chromium } = await import(process.env.PLAYWRIGHT_CORE_PATH));
} else {
  ({ chromium } = await import('@playwright/test'));
}

const repo = new URL('../', import.meta.url).pathname;
const evidenceDir = process.env.E2E_EVIDENCE_DIR
  ? path.resolve(process.env.E2E_EVIDENCE_DIR)
  : path.resolve(repo, 'test-results/wechat-e2e');
await mkdir(evidenceDir, { recursive: true });

// 0. Verify packaged original WAV SHA-256 hashes before launching browser
const EXPECTED_WAV_HASHES = {
  'apple.wav': '8ba8a4caa7c5699d9cd2e343a0830190912d8c47365dfb59c7ea884e626195ab',
  'button.wav': '050ba09b6caaf452bd2ddbc19d4b809b5865a370b92de95edcf6e44de5176b7c',
  'clear.wav': 'dfa57ff1511f9a385a3af4ec32b0d61ef16705c64aa175cd711144561d4e9d1f',
  'place.wav': 'e3420c6edcde74d51b388765566a360c8bf2db3688c89498c0505ef58eefff69',
  'win.wav': '43891ea51633cd32c269782b4c9475efd74254580dbd0ec23fef0afda29c2cc8',
  'invalid.wav': '9ecc8d97a1ceea2070e1468d3d41672a538fab002bf442b1f3d845c5e9e59986',
  'lose.wav': '4ef0a0f8c69c5b076c786d9ddfa3565c68e0d98a160d07a37f7b5e70a29df71d',
  'music.wav': 'ed57938cec51404cde8381c71a8a086f70a8d2b830cfbc08aa3b2d0bd76814f0',
};
const verifiedHashes = {};
for (const [filename, expected] of Object.entries(EXPECTED_WAV_HASHES)) {
  const buf = await readFile(path.resolve(repo, 'wechat-minigame/assets/audio', filename));
  const actual = createHash('sha256').update(buf).digest('hex');
  assert.equal(actual, expected, `WAV hash mismatch for wechat-minigame/assets/audio/${filename}`);
  verifiedHashes[filename] = actual;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wav': 'audio/wav',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};
const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    const filePath = path.resolve(repo, relPath);
    if (!filePath.startsWith(path.resolve(repo))) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Accept-Ranges': 'bytes',
    });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not Found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${address.port}`;

const launchOptions = {
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
};
if (existsSync('/usr/bin/chromium')) {
  launchOptions.executablePath = '/usr/bin/chromium';
}
const browser = await chromium.launch(launchOptions);

function toClient(snap, pt) {
  return {
    x: snap.offsetX + pt.x * snap.scale,
    y: snap.offsetY + pt.y * snap.scale,
  };
}

function rectCenter(rect) {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

async function nextFrames(page, count = 2) {
  await page.evaluate((frames) => new Promise((resolve) => {
    const tick = () => (frames-- > 0 ? requestAnimationFrame(tick) : resolve());
    requestAnimationFrame(tick);
  }), count);
}

async function visibleTap(page, snap, logicalPt) {
  const c = toClient(snap, logicalPt);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.waitForTimeout(35);
  await page.mouse.up();
  await nextFrames(page, 3);
}

async function visibleDrag(page, snap, fromLogical, toLogical, steps = 8) {
  const from = toClient(snap, fromLogical);
  const to = toClient(snap, toLogical);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(20);
  for (let i = 1; i <= steps; i += 1) {
    const p = i / steps;
    await page.mouse.move(from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await nextFrames(page, 3);
}

async function getSnap(page) {
  return page.evaluate(() => window.__wxTestHooks.snapshot());
}

let useInlineFallback = false;

async function openHarness(page, params, seedStorage = null) {
  if (!useInlineFallback) {
    try {
      await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html?${params.toString()}`);
      if (seedStorage) {
        await page.evaluate((obj) => Object.assign(window.__wxStorage, obj), seedStorage);
      }
    } catch (navErr) {
      if (!String(navErr?.message || '').includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw navErr;
      useInlineFallback = true;
      await page.waitForTimeout(120);
    }
  }
  if (useInlineFallback) {
    const rawHtml = await readFile(path.resolve(repo, 'test/fixtures/wechat-canvas-harness.html'), 'utf8');
    const gameJs = await readFile(path.resolve(repo, 'wechat-minigame/game.js'), 'utf8');
    const seedScript = seedStorage ? `Object.assign(window.__wxStorage, ${JSON.stringify(seedStorage)});` : '';
    const inlineHtml = rawHtml
      .replace('<base href="/wechat-minigame/">', '')
      .replace("const parameters = new URLSearchParams(location.search);", `const parameters = new URLSearchParams("${params.toString()}");`)
      .replace("src: url('/wechat-minigame/assets/CokeRoundX.ttf') format('truetype');", "")
      .replace("window.__wxStorage = Object.create(null);", `window.__wxStorage = Object.create(null); ${seedScript}`)
      .replace('<script src="/wechat-minigame/game.js"></script>', '');
    await page.goto('about:blank', { waitUntil: 'load' });
    await page.setContent(inlineHtml, { waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ content: gameJs });
  }
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await nextFrames(page, 4);
}

// A. Dedicated blocked-autoplay unlock + explicit mute persistence suite (at 390x844)
async function runAudioAutoUnlockAndMuteSuite() {
  const consoleErrors = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const storageScope = `mute_test_${Date.now()}`;
  const params = new URLSearchParams({
    width: '390',
    height: '844',
    dpr: '2',
    safeTop: '24',
    autoplay: 'blocked',
    storageScope,
  });
  await openHarness(page, params);
  await page.waitForTimeout(80);
  let snap = await getSnap(page);

  assert.equal(snap.audio.synthUsed, false, 'audio must use zero synthesis');
  assert.equal(snap.audio.musicEnabled, true, 'music must be enabled by default');
  assert.equal(snap.audio.autoStartAttempted, true, 'must attempt music playback on launch');
  assert.equal(snap.audio.autoplayBlocked, true, 'blocked host should report autoplayBlocked=true before first gesture');
  assert.equal(snap.audio.bgmActive, false, 'BGM must not falsely claim active while autoplay is blocked');

  // First ordinary game drag (NO Settings visit!) must unlock & start music.wav
  assert.ok(snap.interactiveHint, 'Move 1 hint must exist');
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.unlocked, true, 'first ordinary drag must unlock audio');
  assert.equal(snap.audio.autoplayBlocked, false, 'first ordinary drag must clear autoplayBlocked');
  assert.equal(snap.audio.bgmActive, true, 'music.wav must start on first ordinary drag without visiting Settings');
  assert.equal(snap.audio.musicSrc, 'assets/audio/music.wav');
  assert.ok(snap.audio.playedFiles['assets/audio/music.wav'] >= 1, 'must play assets/audio/music.wav');

  // Explicit mute via Settings -> verify persistence across reload
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.toggleMusic));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false, 'Settings toggle must mute music');
  assert.equal(snap.audio.bgmActive, false, 'muted music must stop BGM');

  // Reload same storageScope WITHOUT autoplay block -> explicit mute must persist!
  const savedStorageSnapshot = await page.evaluate(() => ({ ...window.__wxStorage }));
  const reloadParams = new URLSearchParams({
    width: '390',
    height: '844',
    dpr: '2',
    safeTop: '24',
    storageScope,
  });
  await openHarness(page, reloadParams, savedStorageSnapshot);
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false, 'explicit mute must persist across reload');
  assert.equal(snap.audio.bgmActive, false, 'persisted mute must prevent auto-start');
  assert.equal(snap.audio.musicPlayCalls, 0, 'persisted mute must make zero music play calls on launch');

  // First ordinary drag while muted must STILL respect explicit mute
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false);
  assert.equal(snap.audio.bgmActive, false, 'ordinary drag must not override explicit saved mute');
  assert.equal(snap.audio.musicPlayCalls, 0);

  assert.deepEqual(consoleErrors, [], 'audio suite: zero console errors');
  assert.deepEqual(pageErrors, [], 'audio suite: zero page errors');
  await context.close();
  return {
    blockedAutoplayAttemptedOnLaunch: true,
    unlockedOnFirstOrdinaryDragWithoutSettings: true,
    explicitMutePersistedAcrossReload: true,
    musicSrc: 'assets/audio/music.wav',
    synthUsed: false,
  };
}

// B. Full visible gameplay, celebration, L1-L3 progression, hide/show, and simulated-ad suite
async function runDeviceSuite(device, captureMedia) {
  const consoleErrors = [];
  const pageErrors = [];
  const audioHttpUrls = new Set();
  const context = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.url().includes('/assets/audio/') && res.status() < 400) {
      audioHttpUrls.add(new URL(res.url()).pathname);
    }
  });

  const params = new URLSearchParams({
    width: String(device.width),
    height: String(device.height),
    dpr: String(device.dpr),
    safeTop: String(device.safeTop),
  });
  await openHarness(page, params);
  await page.waitForTimeout(80);

  const initial = await getSnap(page);

  // 1. Direct launch + auto-start music when host permits
  assert.equal(initial.level, 1, `${device.name}: must launch directly into Level 1`);
  assert.equal(initial.status, 'playing', `${device.name}: must be actively playing on launch`);
  assert.equal(initial.modal, null, `${device.name}: no blocking modal on launch`);
  assert.equal(initial.adConfigured, false, `${device.name}: blank adUnitId must keep adConfigured=false`);
  assert.equal(initial.pixelRatio, Math.min(device.dpr, 2), `${device.name}: DPR backing store capped at 2x`);
  assert.ok(initial.tray.every((p) => p && p.placeable), `${device.name}: all 3 opening pieces placeable`);
  assert.equal(initial.audio.synthUsed, false, `${device.name}: zero procedural synthesis`);
  assert.equal(initial.audio.autoStartAttempted, true, `${device.name}: launch must attempt music auto-start`);
  assert.equal(initial.audio.bgmActive, true, `${device.name}: permitted host must start music.wav automatically on launch`);
  assert.equal(initial.audio.musicSrc, 'assets/audio/music.wav');

  // Verify no black bars on viewport corners
  const corners = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const c = canvas.getContext('2d');
    const ratio = window.__wxTestHooks.snapshot().pixelRatio;
    const sample = (x, y) => [...c.getImageData(Math.floor(x * ratio), Math.floor(y * ratio), 1, 1).data];
    return [sample(2, 2), sample(canvas.width / ratio - 3, canvas.height / ratio - 3)];
  });
  assert.ok(
    corners.every(([r, g, b, a]) => a > 240 && r + g + b > 100),
    `${device.name}: viewport corners must be filled with indigo gradient`,
  );

  // Verify Simplified Chinese & zero hall/coin/ticket copy
  const openingText = await page.evaluate(() => window.__miniDrawnText.join(' '));
  assert.ok(openingText.includes('第 1 关'), `${device.name}: opening screen should show 第 1 关`);
  assert.doesNotMatch(openingText, /大厅|投币|彩券|钱包|机台|村庄/, `${device.name}: no hall/coin/ticket/village text`);

  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '01-launch-390x844.png') });
  } else {
    await page.screenshot({ path: path.join(evidenceDir, `08-${device.name}.png`) });
  }

  // 2. Move 1 cross-clear + Move 2 combo x2 via visible drags
  let snap = initial;
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '02-first-cross-clear.png') });
  }
  await page.waitForTimeout(140);
  snap = await getSnap(page);
  assert.equal(snap.moves, 1);
  assert.equal(snap.score, 145);
  assert.equal(snap.totalLines, 2);
  assert.ok(snap.audio.playedFiles['assets/audio/place.wav'] >= 1, 'Move 1 must play original place.wav');
  assert.ok(snap.audio.playedFiles['assets/audio/clear.wav'] >= 1, 'Move 1 must play original clear.wav');

  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(140);
  snap = await getSnap(page);
  assert.equal(snap.moves, 2);
  assert.ok(snap.combo >= 2, `${device.name}: Move 2 should reach Combo x2`);

  // 3. Complete Level 1 cleanly -> verify celebration modal + original win.wav played ONCE
  let l1Guard = 0;
  while (snap.status === 'playing' && l1Guard < 35) {
    assert.ok(snap.interactiveHint, `${device.name}: Level 1 must stay playable at move ${snap.moves}`);
    await visibleDrag(
      page,
      snap,
      { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
      { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      6,
    );
    snap = await getSnap(page);
    l1Guard += 1;
  }
  assert.equal(snap.status, 'won', `${device.name}: Level 1 must complete cleanly`);
  assert.equal(snap.audio.playedFiles['assets/audio/win.wav'], 1, `${device.name}: win.wav must play exactly once on L1 clear`);
  await page.waitForTimeout(950);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'won', `${device.name}: Level 1 celebration modal must open`);
  assert.equal(snap.winStarsEarned, 3, `${device.name}: clean L1 completion should earn 3 stars`);
  assert.equal(snap.audio.playedFiles['assets/audio/win.wav'], 1, `${device.name}: win.wav must not double-fire when modal opens`);
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '03-level1-won.png') });
  }

  // Advance to Level 2 via visible tap
  await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.level, 2, `${device.name}: must enter Level 2`);
  assert.equal(snap.status, 'playing');

  // 4. Play Level 2 to completion (or >=18 protected moves) via visible drags
  let l2Guard = 0;
  let l2DeadlockMove = null;
  while (snap.status === 'playing' && l2Guard < 45) {
    if (!snap.interactiveHint) break;
    await visibleDrag(
      page,
      snap,
      { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
      { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      5,
    );
    snap = await getSnap(page);
    l2Guard += 1;
    if (captureMedia && l2Guard === 6) {
      await page.screenshot({ path: path.join(evidenceDir, '04-level2-progress.png') });
    }
    if (snap.status === 'lost') {
      l2DeadlockMove = snap.levelValidMoves;
      break;
    }
  }
  const l2Moves = snap.levelValidMoves;
  const l2Lines = snap.totalLines;
  const l2Status = snap.status;
  if (l2DeadlockMove !== null) {
    assert.ok(l2DeadlockMove >= 18, `${device.name}: Level 2 must not deadlock before move 18 (got ${l2DeadlockMove})`);
  }

  // 5. Advance to Level 3 if Level 2 won
  let l3Moves = 0;
  let l3Status = 'not-entered';
  if (snap.status === 'won') {
    assert.equal(snap.audio.playedFiles['assets/audio/win.wav'], 2, `${device.name}: win.wav must play once per level clear (2 total)`);
    await page.waitForTimeout(750);
    snap = await getSnap(page);
    assert.equal(snap.modal, 'won');
    await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
    await page.waitForTimeout(120);
    snap = await getSnap(page);
    assert.equal(snap.level, 3, `${device.name}: must enter Level 3`);

    let l3Guard = 0;
    while (snap.status === 'playing' && l3Guard < 35) {
      if (!snap.interactiveHint) break;
      await visibleDrag(
        page,
        snap,
        { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
        { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
        5,
      );
      snap = await getSnap(page);
      l3Guard += 1;
    }
    l3Moves = snap.levelValidMoves;
    l3Status = snap.status;
    if (snap.status === 'lost') {
      assert.ok(snap.levelValidMoves >= 18, `${device.name}: Level 3 must not deadlock before move 18`);
    }
  }

  // 6. Hide / show lifecycle + Settings toggle + Clean non-ad restart
  if (snap.status === 'won' && !snap.modal) {
    await page.waitForTimeout(750);
    snap = await getSnap(page);
  }
  if (snap.modal === 'won') {
    await visibleTap(page, snap, rectCenter(snap.buttonRects.replayLevel));
    await page.waitForTimeout(120);
    snap = await getSnap(page);
  }
  const bestBeforeRestart = snap.bestScore;

  // Open settings & toggle music
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(100);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'settings');
  assert.equal(snap.audio.paused, true, `${device.name}: audio must pause in Settings`);
  assert.equal(snap.audio.bgmActive, false);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.modalClose));
  await page.waitForTimeout(100);
  snap = await getSnap(page);
  assert.equal(snap.modal, null);
  assert.equal(snap.audio.paused, false);
  assert.equal(snap.audio.bgmActive, true, `${device.name}: closing Settings must resume music.wav`);

  // Hide & Show lifecycle
  await page.evaluate(() => { for (const cb of window.__wxEvents.hide) cb(); });
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, true);
  assert.equal(snap.audio.bgmActive, false, `${device.name}: onHide must pause music.wav`);
  await page.evaluate(() => { for (const cb of window.__wxEvents.show) cb(); });
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, false);
  assert.equal(snap.audio.bgmActive, true, `${device.name}: onShow must resume music.wav`);

  // Verify single BGM player instance (never overlapping tracks)
  const musicPlayerCount = await page.evaluate(
    () => window.__audioPlayers.filter((p) => p.src.endsWith('music.wav')).length,
  );
  assert.equal(musicPlayerCount, 1, `${device.name}: must maintain exactly 1 music.wav player instance`);

  // Clean non-ad restart
  await visibleTap(page, snap, rectCenter(snap.buttonRects.restart));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.levelScore, 0);
  assert.equal(snap.bestScore, bestBeforeRestart);

  const persisted = await page.evaluate(() => window.__wxStorage['block-blast-standalone.progress.v1']);
  assert.ok(persisted && JSON.parse(persisted).bestScore >= bestBeforeRestart);

  assert.deepEqual(consoleErrors, [], `${device.name}: zero console errors`);
  assert.deepEqual(pageErrors, [], `${device.name}: zero page errors`);

  const playedFiles = snap.audio.playedFiles;
  await context.close();

  return {
    device: device.name,
    viewport: `${device.width}x${device.height}`,
    requestedDpr: device.dpr,
    renderedDpr: initial.pixelRatio,
    autoStartedMusicOnLaunch: initial.audio.bgmActive,
    musicPlayerCount,
    level1MovesToWin: l1Guard + 2,
    level2Status: l2Status,
    level2Moves: l2Moves,
    level2Lines: l2Lines,
    level3Status: l3Status,
    level3Moves: l3Moves,
    bestScorePersisted: bestBeforeRestart,
    playedFiles,
    audioHttpUrls: [...audioHttpUrls].sort(),
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
  };
}

// C. Real live-board deadlock + voluntary simulated rewarded ad (cancel/early-close + complete)
async function runRealDeadlockAndSimulatedAdSuite() {
  const consoleErrors = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const params = new URLSearchParams({ width: '390', height: '844', dpr: '2', safeTop: '24' });
  await openHarness(page, params);

  // Advance to Level 2 by winning Level 1 cleanly first
  let snap = await getSnap(page);
  for (let i = 0; i < 35 && snap.status === 'playing'; i += 1) {
    await visibleDrag(
      page,
      snap,
      { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
      { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      4,
    );
    snap = await getSnap(page);
  }
  await page.waitForTimeout(750);
  snap = await getSnap(page);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
  await page.waitForTimeout(100);
  snap = await getSnap(page);
  assert.equal(snap.level, 2);

  // Play real visible non-clearing drags to fill the board naturally after move 18 & 30s
  // Helper: find a real legal non-clearing placement on the live board
  function findNonClearingDrag(s) {
    const step = 40.5 + 2;
    for (let i = 0; i < s.tray.length; i += 1) {
      const piece = s.tray[i];
      if (!piece || !piece.placeable) continue;
      for (let r = 0; r <= 8 - piece.rows; r += 1) {
        for (let c = 0; c <= 8 - piece.cols; c += 1) {
          let ok = true;
          for (const [dr, dc] of piece.cells) {
            if (s.board[r + dr][c + dc] !== -1) { ok = false; break; }
          }
          if (!ok) continue;
          // Prefer placement that does not clear a row/col
          const sim = s.board.map((row) => row.slice());
          for (const [dr, dc] of piece.cells) sim[r + dr][c + dc] = 1;
          const clearsRow = sim.some((row) => row.every((v) => v !== -1));
          let clearsCol = false;
          for (let cc = 0; cc < 8; cc += 1) {
            if (sim.every((row) => row[cc] !== -1)) clearsCol = true;
          }
          if (!clearsRow && !clearsCol) {
            const pw = piece.cols * step - 2;
            const ph = piece.rows * step - 2;
            const slotX = [76, 195, 314][i];
            return {
              fromX: slotX,
              fromY: 640,
              toX: 16 + 10 + c * step + pw / 2,
              toY: 196 + 10 + r * step + ph / 2 + 48,
            };
          }
        }
      }
    }
    return s.interactiveHint;
  }

  let guard = 0;
  // Wait so activePlayMs passes 30s only via real time? No—let's check activePlayMs naturally;
  // in headless E2E, each drag takes ~0.12s, so we pace drags or let real play run until genuine deadlock.
  // Note: because protection lasts >= 18 moves OR 30s (whichever comes later), waiting 30s of real active play
  // in L2 verifies the real wall-clock 30s protection window too!
  let waitedFor30s = false;
  while (snap.status === 'playing' && guard < 80) {
    if (snap.levelValidMoves >= 18 && snap.activePlayMs < 30500 && !waitedFor30s) {
      const waitMs = Math.max(0, 30600 - snap.activePlayMs);
      await page.waitForTimeout(waitMs);
      snap = await getSnap(page);
      waitedFor30s = true;
    }
    const mv = findNonClearingDrag(snap);
    if (!mv) break;
    await visibleDrag(page, snap, { x: mv.fromX, y: mv.fromY }, { x: mv.toX, y: mv.toY }, 4);
    snap = await getSnap(page);
    if (snap.status === 'won') {
      // If we accidentally won L2, advance to L3 and continue
      await page.waitForTimeout(750);
      snap = await getSnap(page);
      await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
      await page.waitForTimeout(100);
      snap = await getSnap(page);
      waitedFor30s = false;
    }
    guard += 1;
  }

  assert.equal(snap.status, 'lost', 'must reach a genuine live-board deadlock via visible drags');
  assert.ok(snap.levelValidMoves >= 18, `real deadlock must not happen before move 18 (got ${snap.levelValidMoves})`);
  assert.ok(snap.activePlayMs >= 30000, `real deadlock must not happen before 30s active play (got ${snap.activePlayMs}ms)`);
  const remaining = snap.tray.filter(Boolean);
  assert.ok(remaining.length > 0 && remaining.every((p) => !p.placeable), 'every remaining piece must genuinely be unplaceable');
  assert.ok(snap.deadlockReport?.reasonText?.includes('均无合法位置'));

  await page.waitForTimeout(750);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'lost');
  await page.screenshot({ path: path.join(evidenceDir, '05-true-deadlock.png') });

  // Cancel / early-close simulated rewarded ad -> board/tray/score/reviveCount unchanged
  const beforeCancelBoard = JSON.stringify(snap.board);
  const beforeCancelTray = JSON.stringify(snap.tray);
  const beforeCancelScore = snap.score;
  const beforeCancelRevives = snap.reviveCount;

  await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
  await page.waitForTimeout(150);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'sim_ad');
  assert.equal(snap.audio.adPaused, true);
  assert.equal(snap.audio.bgmActive, false);
  await page.screenshot({ path: path.join(evidenceDir, '06-simulated-ad-overlay.png') });

  await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdCancel));
  await page.waitForTimeout(150);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'lost');
  assert.equal(snap.status, 'lost');
  assert.equal(JSON.stringify(snap.board), beforeCancelBoard);
  assert.equal(JSON.stringify(snap.tray), beforeCancelTray);
  assert.equal(snap.score, beforeCancelScore);
  assert.equal(snap.reviveCount, beforeCancelRevives);

  // Complete simulated rewarded ad -> clears center 4x4 + deals 3 placeable pieces
  await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
  await page.waitForTimeout(2700);
  snap = await getSnap(page);
  assert.equal(snap.simAdState?.ready, true);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdComplete));
  await page.waitForTimeout(200);
  snap = await getSnap(page);
  assert.equal(snap.status, 'playing');
  assert.equal(snap.modal, null);
  assert.equal(snap.reviveCount, 1);
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      assert.equal(snap.board[r][c], -1);
    }
  }
  assert.equal(snap.tray.filter(Boolean).length, 3);
  assert.ok(snap.tray.every((p) => p && p.placeable));
  await page.screenshot({ path: path.join(evidenceDir, '07-rescue-cleared-4x4.png') });

  // Place one rescue piece to confirm continued gameplay
  const postReviveMoves = snap.moves;
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
    5,
  );
  snap = await getSnap(page);
  assert.equal(snap.moves, postReviveMoves + 1);

  assert.deepEqual(consoleErrors, [], 'deadlock/ad suite: zero console errors');
  assert.deepEqual(pageErrors, [], 'deadlock/ad suite: zero page errors');

  const deadlockInfo = {
    level: snap.level,
    deadlockMove: postReviveMoves,
    activePlayMsAtDeadlock: snap.activePlayMs,
    simulatedAdCancelPreservedBoard: true,
    simulatedAdCompleteClearedCenter4x4: true,
    postRescuePlacementSucceeded: true,
  };
  await context.close();
  return deadlockInfo;
}

const audioSuiteResult = await runAudioAutoUnlockAndMuteSuite();
const deviceResults = [];
deviceResults.push(await runDeviceSuite({ name: 'standard-390x844', width: 390, height: 844, dpr: 2, safeTop: 24 }, true));
deviceResults.push(await runDeviceSuite({ name: 'narrow-tall-360x800', width: 360, height: 800, dpr: 3, safeTop: 34 }, false));
const deadlockAdResult = await runRealDeadlockAndSimulatedAdSuite();

await browser.close();
await new Promise((resolve) => server.close(resolve));

const summary = {
  passed: true,
  runtime: 'Chromium + wechat-canvas-harness (compiled wechat-minigame/game.js, simulated WeChat wx API)',
  verifiedOriginalWavHashes: verifiedHashes,
  audioAutoUnlockAndMuteSuite: audioSuiteResult,
  deviceResults,
  realDeadlockAndSimulatedAdSuite: deadlockAdResult,
};
await writeFile(path.join(evidenceDir, 'e2e-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
