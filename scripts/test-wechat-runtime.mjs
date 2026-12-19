import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';

let chromium;
if (process.env.PLAYWRIGHT_CORE_PATH) {
  ({ chromium } = await import(process.env.PLAYWRIGHT_CORE_PATH));
} else {
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    ({ chromium } = await import('@playwright/test'));
  }
}

const repo = new URL('../', import.meta.url).pathname;
const evidenceDir = process.env.E2E_EVIDENCE_DIR
  ? path.resolve(process.env.E2E_EVIDENCE_DIR)
  : path.resolve(repo, 'test-results/wechat-e2e');
await mkdir(evidenceDir, { recursive: true });

const EXPECTED_GAMECITY_AUDIO_SHA256 =
  '12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f';

// 0. Verify legacy v2 WAV directories are removed
assert.equal(existsSync(path.resolve(repo, 'wechat-minigame/assets/audio')), false, 'legacy v2 wechat WAV dir must not exist');
assert.equal(existsSync(path.resolve(repo, 'public/assets/audio')), false, 'legacy v2 public WAV dir must not exist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};
const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    if (relPath === 'favicon.ico') {
      res.writeHead(204); res.end(); return;
    }
    const filePath = path.resolve(repo, relPath);
    if (!filePath.startsWith(path.resolve(repo))) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': data.length,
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
} else if (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) {
  launchOptions.executablePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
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
  return page.evaluate(() => window.__GAME_DEBUG__.getState());
}

let useInlineFallback = false;
const fontB64 = (await readFile(path.resolve(repo, 'wechat-minigame/assets/CokeRoundX.ttf'))).toString('base64');

async function openHarness(page, params, seedStorage = null) {
  if (!useInlineFallback && !seedStorage) {
    try {
      await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html?${params.toString()}`);
    } catch (navErr) {
      if (!String(navErr?.message || '').includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw navErr;
      useInlineFallback = true; await page.waitForTimeout(180);
    }
  }
  if (useInlineFallback || seedStorage) {
    const rawHtml = await readFile(path.resolve(repo, 'test/fixtures/wechat-canvas-harness.html'), 'utf8');
    const gameJs = await readFile(path.resolve(repo, 'wechat-minigame/game.js'), 'utf8');
    const seedScript = seedStorage ? `Object.assign(window.__wxStorage, ${JSON.stringify(seedStorage)});` : '';
    const inlineHtml = rawHtml
      .replace('<base href="/wechat-minigame/">', '')
      .replace('const parameters = new URLSearchParams(location.search);', `const parameters = new URLSearchParams("${params.toString()}");`)
      .replace("src: url('/wechat-minigame/assets/CokeRoundX.ttf') format('truetype');", `src: url("data:font/ttf;base64,${fontB64}") format("truetype");`)
      .replace('window.__wxStorage = Object.create(null);', `window.__wxStorage = Object.create(null); ${seedScript}`)
      .replace('<script src="/wechat-minigame/game.js"></script>', '');
    await page.goto('about:blank', { waitUntil: 'load' });
    await page.setContent(inlineHtml, { waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ content: gameJs });
  }
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await nextFrames(page, 4);
}

// A. Blocked-autoplay unlock on first gesture + explicit mute persistence
async function runAudioAutoUnlockAndMuteSuite() {
  const consoleErrors = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const storageScope = `mute_ios_${Date.now()}`;
  const params = new URLSearchParams({
    width: '390',
    height: '844',
    dpr: '2',
    safeTop: '24',
    autoplay: 'blocked',
    storageScope,
  });
  await openHarness(page, params);
  await page.waitForTimeout(120);
  let snap = await getSnap(page);

  assert.equal(snap.audio.engine, 'gamecity-01-webaudio');
  assert.equal(snap.audio.referenceSha256, EXPECTED_GAMECITY_AUDIO_SHA256);
  assert.equal(snap.audio.wavUsed, false);
  assert.equal(snap.audio.bgmStepMs, 135);
  assert.equal(snap.audio.musicEnabled, true);
  assert.equal(snap.audio.autoplayBlocked, true);
  assert.equal(snap.audio.bgmActive, false);

  // Tap to skip loading -> enters Home Hall and unlocks WebAudio BGM
  await visibleTap(page, snap, { x: 195, y: 420 });
  await page.waitForTimeout(320);
  snap = await getSnap(page);
  assert.equal(snap.screen, 'home');
  assert.equal(snap.audio.unlocked, true);
  assert.equal(snap.audio.bgmActive, true);
  assert.ok(snap.audio.bgmTicks >= 2, `expected >=2 BGM ticks, got ${snap.audio.bgmTicks}`);

  // Enter Classic -> open Settings -> mute music -> verify persistence
  await visibleTap(page, snap, rectCenter(snap.buttonRects.homeClassic));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.screen, 'classic');
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.toggleMusic));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false);
  assert.equal(snap.audio.bgmActive, false);

  const savedStorageSnapshot = await page.evaluate(() => ({ ...window.__wxStorage }));
  await openHarness(page, new URLSearchParams({ width: '390', height: '844', dpr: '2', safeTop: '24', storageScope }), savedStorageSnapshot);
  await page.waitForTimeout(160);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false);
  assert.equal(snap.audio.bgmActive, false);

  assert.deepEqual(consoleErrors, [], 'audio suite: zero console errors');
  assert.deepEqual(pageErrors, [], 'audio suite: zero page errors');
  await context.close();
  return { engine: 'gamecity-01-webaudio', referenceSha256: EXPECTED_GAMECITY_AUDIO_SHA256, passed: true };
}

// B. Full 5-Screen Flow + Capsule Safety + Game Club Visibility across 3 viewports
async function runViewportFlow({ name, width, height, safeTop, captureLiveScreens = false }) {
  const consoleErrors = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const seedStorage = {
    'block-blast-ios-store.progress.v1': JSON.stringify({
      bestScore: 1200,
      classicBestScore: 8358,
      highestLevel: 3,
      currentLevel: 3,
      classicThemeIdx: 0,
    }),
  };
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    dpr: '2',
    safeTop: String(safeTop),
  });

  await openHarness(page, params, seedStorage);
  let snap = await getSnap(page);

  // Screen 0: Loading
  assert.equal(snap.screen, 'loading', `${name}: starts on loading screen`);
  assert.equal(snap.gameClub.visible, false, `${name}: Game Club hidden on loading`);
  if (captureLiveScreens) {
    await page.screenshot({ path: path.resolve(evidenceDir, 'live-00-loading.png') });
  }

  // Wait ~850ms to verify automatic transition to Home Hall
  await page.waitForTimeout(900);
  await nextFrames(page, 3);
  snap = await getSnap(page);

  // Screen 1: Dual-Mode Home Hall
  assert.equal(snap.screen, 'home', `${name}: auto-transitions to home`);
  assert.equal(snap.gameClub.visible, true, `${name}: Game Club visible on Home`);
  assert.equal(snap.gameClubOverlapsCapsule, false, `${name}: Game Club 0 overlap with capsule`);
  assert.equal(snap.activeTopOverlapsCapsule, false, `${name}: Home top UI 0 overlap with capsule`);
  assert.ok(snap.buttonRects.homeAdventure && snap.buttonRects.homeClassic, `${name}: Home buttons present`);
  if (captureLiveScreens) {
    await page.screenshot({ path: path.resolve(evidenceDir, 'live-01-home.png') });
  }

  // Tap Adventure -> Screen 2: 96-Level Map
  await visibleTap(page, snap, rectCenter(snap.buttonRects.homeAdventure));
  snap = await getSnap(page);
  assert.equal(snap.screen, 'map', `${name}: enters 96-level map`);
  assert.equal(snap.gameClub.visible, false, `${name}: Game Club hidden on map`);
  assert.equal(snap.activeTopOverlapsCapsule, false, `${name}: Map top bar 0 overlap with capsule`);
  assert.equal(snap.mapTotalLevels, 96);
  assert.equal(snap.mapRowCount, 13);
  assert.equal(snap.selectedMapLevel, 3);
  assert.ok(snap.buttonRects.mapTiles['1'] && snap.buttonRects.mapTiles['96'], `${name}: 96 map tiles rendered`);
  if (captureLiveScreens) {
    await page.screenshot({ path: path.resolve(evidenceDir, 'live-02-map-96.png') });
  }

  // Tap Start ('第 3 关') -> Screen 3: Adventure L3 Giant Eggplant
  await visibleTap(page, snap, rectCenter(snap.buttonRects.mapStart));
  snap = await getSnap(page);
  assert.equal(snap.screen, 'adventure', `${name}: enters Adventure L3`);
  assert.equal(snap.level, 3);
  assert.equal(snap.evidenceStatus, 'screenshot_exact');
  assert.equal(snap.gameClub.visible, false, `${name}: Game Club hidden in Adventure`);
  assert.equal(snap.activeTopOverlapsCapsule, false, `${name}: Adventure top bar 0 overlap with capsule`);
  assert.equal(snap.buttonRects.restart, undefined, `${name}: bottom restart button removed`);
  assert.equal(snap.collectProgress.totalTarget, 50);
  if (captureLiveScreens) {
    await page.screenshot({ path: path.resolve(evidenceDir, 'live-03-level3-eggplant.png') });
  }

  // Real drag-and-drop placement of mixed-material piece on L3
  assert.ok(snap.interactiveHint, `${name}: L3 has valid opening placement`);
  const beforeMoves = snap.moves;
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  snap = await getSnap(page);
  assert.equal(snap.moves, beforeMoves + 1, `${name}: L3 drag-and-drop placement succeeded`);

  // Open Settings modal -> verify Game Club stays hidden -> return Home
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  snap = await getSnap(page);
  assert.equal(snap.modal, 'settings');
  assert.equal(snap.gameClub.visible, false);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settingsHome));
  snap = await getSnap(page);
  assert.equal(snap.screen, 'home');
  assert.equal(snap.gameClub.visible, true, `${name}: Game Club restores on Home`);

  // Tap Classic -> Screen 4: Classic Endless Mode
  await visibleTap(page, snap, rectCenter(snap.buttonRects.homeClassic));
  snap = await getSnap(page);
  assert.equal(snap.screen, 'classic', `${name}: enters Classic mode`);
  assert.equal(snap.mode, 'classic');
  assert.equal(snap.gameClub.visible, false, `${name}: Game Club hidden in Classic`);
  assert.equal(snap.activeTopOverlapsCapsule, false, `${name}: Classic top bar 0 overlap with capsule`);
  assert.equal(snap.buttonRects.restart, undefined, `${name}: bottom restart button removed in Classic`);
  assert.equal(snap.classicBestScore, 8358);

  // Place 2 pieces in Classic so the screenshot shows colorful glossy blocks like Screenshot 6!
  for (let m = 0; m < 2; m += 1) {
    snap = await getSnap(page);
    if (snap.interactiveHint) {
      await visibleDrag(
        page,
        snap,
        { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
        { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      );
    }
  }
  await page.waitForTimeout(320);
  snap = await getSnap(page);
  assert.ok(snap.score > 0, `${name}: Classic score incremented after placements`);
  if (captureLiveScreens) {
    await page.screenshot({ path: path.resolve(evidenceDir, 'live-04-classic-mode.png') });
  }

  // Test Theme Switcher toggle in Classic
  const prevTheme = snap.classicThemeIdx;
  await visibleTap(page, snap, rectCenter(snap.buttonRects.themeToggle));
  snap = await getSnap(page);
  assert.equal(snap.classicThemeIdx, (prevTheme + 1) % 3, `${name}: Classic theme switcher cycles cleanly`);

  // Drive Classic to genuine spatial deadlock by playing until status === 'lost' (only on primary 390x844)
  let rescueVerified = false;
  if (captureLiveScreens) {
    // Play greedy non-clearing moves or normal hints up to 80 moves; if not deadlocked yet, check Rescue via L1
    for (let step = 0; step < 90; step += 1) {
      snap = await getSnap(page);
      if (snap.status === 'lost') break;
      if (!snap.interactiveHint) break;
      await visibleDrag(
        page,
        snap,
        { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
        { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
        4,
      );
    }
    snap = await getSnap(page);
    if (snap.status === 'lost') {
      await page.waitForTimeout(750);
      snap = await getSnap(page);
      assert.equal(snap.modal, 'lost');
      const preAdBoard = JSON.stringify(snap.board);

      // Click rescue -> simulated ad -> cancel -> board 100% unchanged
      await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
      snap = await getSnap(page);
      assert.equal(snap.modal, 'sim_ad');
      await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdCancel));
      snap = await getSnap(page);
      assert.equal(snap.modal, 'lost');
      assert.equal(JSON.stringify(snap.board), preAdBoard, 'cancelled ad must leave board 100% unchanged');

      // Click rescue -> wait 2.6s -> complete -> center 4x4 cleared & playing resumed
      await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
      await page.waitForTimeout(2650);
      await nextFrames(page, 3);
      snap = await getSnap(page);
      await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdComplete));
      snap = await getSnap(page);
      assert.equal(snap.status, 'playing', 'completed rescue must resume playing');
      assert.equal(snap.reviveCount, 1);
      for (let r = 2; r <= 5; r += 1) {
        for (let c = 2; c <= 5; c += 1) {
          assert.equal(snap.board[r][c], -1, `center 4x4 (${r},${c}) must be cleared after rescue`);
        }
      }
      rescueVerified = true;
    }
  }

  assert.deepEqual(consoleErrors, [], `${name}: zero console errors`);
  assert.deepEqual(pageErrors, [], `${name}: zero page errors`);
  await context.close();
  return {
    name,
    viewport: `${width}x${height}`,
    capsuleOverlap: false,
    gameClubVerified: true,
    rescueVerified,
    consoleErrors: 0,
    pageErrors: 0,
  };
}

try {
  const audioReport = await runAudioAutoUnlockAndMuteSuite();
  const v1 = await runViewportFlow({ name: 'iPhone14_390x844', width: 390, height: 844, safeTop: 47, captureLiveScreens: true });
  const v2 = await runViewportFlow({ name: 'iPhoneSE_375x667', width: 375, height: 667, safeTop: 20 });
  const v3 = await runViewportFlow({ name: 'Android_360x800', width: 360, height: 800, safeTop: 28 });

  const summary = { audioReport, viewports: [v1, v2, v3], passed: true };
  await writeFile(path.resolve(evidenceDir, 'runtime-e2e-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
  server.close();
}
