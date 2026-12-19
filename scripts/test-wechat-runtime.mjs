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
      .replace('const parameters = new URLSearchParams(location.search);', `const parameters = new URLSearchParams("${params.toString()}");`)
      .replace("src: url('/wechat-minigame/assets/CokeRoundX.ttf') format('truetype');", '')
      .replace('window.__wxStorage = Object.create(null);', `window.__wxStorage = Object.create(null); ${seedScript}`)
      .replace('<script src="/wechat-minigame/game.js"></script>', '');
    await page.goto('about:blank', { waitUntil: 'load' });
    await page.setContent(inlineHtml, { waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ content: gameJs });
  }
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await nextFrames(page, 4);
}

// A. Blocked-autoplay unlock on first real drag (NO Settings visit) + explicit mute persistence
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
  await page.waitForTimeout(160);
  let snap = await getSnap(page);

  assert.equal(snap.audio.engine, 'gamecity-01-webaudio');
  assert.equal(snap.audio.referenceSha256, EXPECTED_GAMECITY_AUDIO_SHA256);
  assert.equal(snap.audio.wavUsed, false);
  assert.equal(snap.audio.bgmStepMs, 135);
  assert.equal(snap.audio.musicEnabled, true);
  assert.equal(snap.audio.autoStartAttempted, true);
  assert.equal(snap.audio.autoplayBlocked, true, 'blocked host must report autoplayBlocked=true before first gesture');
  assert.equal(snap.audio.bgmActive, false, 'BGM must not claim active while suspended');
  assert.equal(snap.audio.bgmTicks, 0);

  // First ordinary game drag (NO Settings visit!) must unlock WebAudio and start 135ms BGM ticks
  assert.ok(snap.interactiveHint, 'Move 1 hint must exist');
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(320);
  snap = await getSnap(page);
  assert.equal(snap.audio.unlocked, true, 'first ordinary drag must unlock WebAudio');
  assert.equal(snap.audio.autoplayBlocked, false, 'first ordinary drag must clear autoplayBlocked');
  assert.equal(snap.audio.bgmActive, true, 'GameCity #01 BGM must start on first ordinary drag without visiting Settings');
  assert.ok(snap.audio.bgmTicks >= 2, `expected >= 2 BGM ticks after unlock, got ${snap.audio.bgmTicks}`);
  assert.ok((snap.audio.byType.click || 0) >= 1, 'drag pickup must trigger playClick');
  assert.ok((snap.audio.byType.hover || 0) >= 1, 'drag snap preview must trigger playHover');
  assert.ok((snap.audio.byType.place || 0) >= 1, 'valid placement must trigger playPlace');

  // Explicit mute via Settings -> verify persistence across reload
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.toggleMusic));
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false, 'Settings toggle must mute music');
  assert.equal(snap.audio.bgmActive, false, 'muted music must stop BGM');

  const savedStorageSnapshot = await page.evaluate(() => ({ ...window.__wxStorage }));
  const reloadParams = new URLSearchParams({
    width: '390',
    height: '844',
    dpr: '2',
    safeTop: '24',
    storageScope,
  });
  await openHarness(page, reloadParams, savedStorageSnapshot);
  await page.waitForTimeout(160);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false, 'explicit mute must persist across reload');
  assert.equal(snap.audio.bgmActive, false, 'persisted mute must prevent auto-start');
  assert.equal(snap.audio.bgmTicks, 0);

  // First ordinary drag while muted must STILL respect explicit mute
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(200);
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false);
  assert.equal(snap.audio.bgmActive, false);
  assert.equal(snap.audio.bgmTicks, 0);

  assert.deepEqual(consoleErrors, [], 'audio suite: zero console errors');
  assert.deepEqual(pageErrors, [], 'audio suite: zero page errors');
  await context.close();
  return {
    engine: 'gamecity-01-webaudio',
    referenceSha256: EXPECTED_GAMECITY_AUDIO_SHA256,
    bgmStepMs: 135,
    wavUsed: false,
    blockedAutoplayAttemptedOnLaunch: true,
    unlockedOnFirstOrdinaryDragWithoutSettings: true,
    explicitMutePersistedAcrossReload: true,
  };
}

// B. Full visible gameplay, gem-collection L2/L3, varied piece histogram, hide/show, video capture
async function runDeviceSuite(device, captureMedia) {
  const consoleErrors = [];
  const pageErrors = [];
  const contextOptions = {
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: 1,
  };
  if (captureMedia) {
    contextOptions.recordVideo = {
      dir: evidenceDir,
      size: { width: device.width, height: device.height },
    };
  }
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const params = new URLSearchParams({
    width: String(device.width),
    height: String(device.height),
    dpr: String(device.dpr),
    safeTop: String(device.safeTop),
  });
  await openHarness(page, params);
  await page.waitForTimeout(220);

  const initial = await getSnap(page);
  assert.equal(initial.level, 1);
  assert.equal(initial.goalType, 'score');
  assert.equal(initial.levelTarget, 128);
  assert.equal(initial.evidenceStatus, 'observed_exact');
  // Verify pinned 2026 L1 red smiley face (8 red blocks at rows 2/4/6)
  const expectedL1Red = [[2,2],[2,5],[4,1],[4,6],[6,2],[6,3],[6,4],[6,5]];
  let l1Filled = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (initial.board[r][c] >= 0) l1Filled += 1;
    }
  }
  assert.equal(l1Filled, 8, `${device.name}: 2026 L1 must have 8 red smiley blocks`);
  for (const [r, c] of expectedL1Red) {
    assert.equal(initial.board[r][c], 0, `${device.name}: 2026 L1 (${r},${c}) must be red block (0)`);
  }
  assert.equal(initial.status, 'playing');
  assert.equal(initial.modal, null);
  assert.equal(initial.adConfigured, false);
  assert.equal(initial.interstitialConfigured, false);
  assert.equal(initial.bannerConfigured, false);
  assert.equal(initial.hudOverlapsCapsule, false, `${device.name}: HUD must NOT overlap WeChat capsule`);
  assert.equal(initial.gameClubOverlapsCapsule, false, `${device.name}: Game Club button must NOT overlap WeChat capsule`);
  assert.equal(initial.gameClubOverlapsHud, false, `${device.name}: Game Club button must NOT overlap HUD`);
  assert.equal(initial.gameClub.supported, true, `${device.name}: harness must expose Game Club support`);
  assert.equal(initial.gameClub.visible, true, `${device.name}: Game Club button must be visible on main gameplay screen`);
  assert.equal(initial.restartOverlapsBanner, false, `${device.name}: restartBtn must NOT overlap Banner Ad`);
  for (const [hudKey, hudRect] of Object.entries(initial.hudRectsClient)) {
    assert.ok(
      hudRect.top >= initial.menuRectClient.bottom + 8 - 0.5,
      `${device.name}: HUD ${hudKey} top (${hudRect.top}) must be >= capsule bottom + 8 (${initial.menuRectClient.bottom + 8})`,
    );
  }
  assert.equal(initial.pixelRatio, Math.min(device.dpr, 2));
  assert.ok(initial.tray.every((p) => p && p.placeable));
  assert.equal(initial.audio.engine, 'gamecity-01-webaudio');
  assert.equal(initial.audio.wavUsed, false);
  assert.equal(initial.audio.bgmActive, true);
  assert.ok(initial.audio.bgmTicks >= 1);

  const openingText = await page.evaluate(() => window.__miniDrawnText.join(' '));
  assert.ok(openingText.includes('第 1 关'));
  assert.doesNotMatch(openingText, /大厅|投币|彩券|钱包|机台|村庄/);

  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '01-launch-l1-390x844.png') });
  } else {
    await page.screenshot({ path: path.join(evidenceDir, `08-${device.name}.png`) });
  }

  // Play Level 1 (score 128) cleanly via visible drags
  let snap = initial;
  let l1Moves = 0;
  while (snap.status === 'playing' && l1Moves < 45) {
    assert.ok(snap.interactiveHint, `${device.name}: Level 1 must stay playable`);
    await visibleDrag(
      page,
      snap,
      { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
      { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      6,
    );
    snap = await getSnap(page);
    l1Moves += 1;
    if (captureMedia && l1Moves === 2) {
      await page.screenshot({ path: path.join(evidenceDir, '02-l1-gameplay.png') });
    }
  }
  assert.equal(snap.status, 'won', `${device.name}: Level 1 must complete cleanly`);
  assert.ok((snap.audio.byType.reward || 0) >= 1, `${device.name}: L1 win must play GameCity reward fanfare`);
  await page.waitForTimeout(800);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'won');
  assert.equal(snap.gameClub.visible, false, `${device.name}: Game Club button must hide when won modal is open`);
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '03-l1-won.png') });
  }

  // Advance to Level 2 (Collect 6 Blue Diamonds)
  await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
  await page.waitForTimeout(160);
  snap = await getSnap(page);
  assert.equal(snap.level, 2);
  assert.equal(snap.gameClub.visible, true, `${device.name}: Game Club button must restore after closing won modal`);
  assert.equal(snap.goalType, 'collect');
  assert.equal(snap.collectProgress.totalTarget, 6);
  assert.equal(snap.evidenceStatus, 'observed_exact');
  // Verify pinned 2026 L2 (4 blue diamonds at rows 4 & 7)
  for (const [r, c] of [[4,1],[4,6],[7,3],[7,4]]) {
    assert.equal(snap.board[r][c], 2, `${device.name}: 2026 L2 (${r},${c}) must be gem host block`);
  }
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '04-l2-collect-gems.png') });
  }

  // Play Level 2 (up to 45 moves)
  let l2Guard = 0;
  const combinedHistogram = { ...initial.traySizeHistogram };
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
  }
  for (const [k, v] of Object.entries(snap.traySizeHistogram)) {
    combinedHistogram[k] = (combinedHistogram[k] || 0) + v;
  }
  const l2Status = snap.status;
  const l2Collected = snap.collectProgress.totalCollected;

  // If Level 2 won, advance to Level 3 (4 Diamonds + 4 Pentagons) and play 6 moves
  let l3Entered = false;
  if (snap.status === 'won') {
    await page.waitForTimeout(750);
    snap = await getSnap(page);
    assert.equal(snap.modal, 'won');
    await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
    await page.waitForTimeout(140);
    snap = await getSnap(page);
    assert.equal(snap.level, 3);
    assert.equal(snap.goalType, 'collect');
    assert.equal(snap.collectProgress.totalTarget, 8);
    l3Entered = true;
    for (let i = 0; i < 6 && snap.status === 'playing' && snap.interactiveHint; i += 1) {
      await visibleDrag(
        page,
        snap,
        { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
        { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
        5,
      );
      snap = await getSnap(page);
    }
    for (const [k, v] of Object.entries(snap.traySizeHistogram)) {
      combinedHistogram[k] = (combinedHistogram[k] || 0) + v;
    }
  }

  // Settings pause/resume + onHide/onShow + single WebAudio context
  if (snap.modal) {
    if (snap.buttonRects.replayLevel) {
      await visibleTap(page, snap, rectCenter(snap.buttonRects.replayLevel));
    } else if (snap.buttonRects.retryLevel) {
      await visibleTap(page, snap, rectCenter(snap.buttonRects.retryLevel));
    }
    await page.waitForTimeout(120);
    snap = await getSnap(page);
  }
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(100);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'settings');
  assert.equal(snap.gameClub.visible, false, `${device.name}: Game Club button must hide when settings modal is open`);
  assert.equal(snap.audio.paused, true);
  assert.equal(snap.audio.bgmActive, false);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.modalClose));
  await page.waitForTimeout(180);
  snap = await getSnap(page);
  assert.equal(snap.modal, null);
  assert.equal(snap.gameClub.visible, true, `${device.name}: Game Club button must restore after closing settings modal`);
  assert.equal(snap.audio.bgmActive, true);

  await page.evaluate(() => { for (const cb of window.__wxEvents.hide) cb(); });
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, true);
  assert.equal(snap.gameClub.visible, false, `${device.name}: Game Club button must hide on app hide`);
  assert.equal(snap.audio.bgmActive, false);
  await page.evaluate(() => { for (const cb of window.__wxEvents.show) cb(); });
  await page.waitForTimeout(180);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, false);
  assert.equal(snap.gameClub.visible, true, `${device.name}: Game Club button must restore on app show`);
  assert.equal(snap.audio.bgmActive, true);

  const webAudioCtxCount = await page.evaluate(() => window.__webAudioContexts.length);
  assert.equal(webAudioCtxCount, 1, `${device.name}: must maintain exactly 1 WebAudio context`);

  // Clean restart
  const bestBeforeRestart = snap.bestScore;
  await visibleTap(page, snap, rectCenter(snap.buttonRects.restart));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.levelScore, 0);
  assert.equal(snap.bestScore, bestBeforeRestart);

  // Export audio log from primary recorded run for offline WAV synthesis & video muxing
  let recordedVideoPath = null;
  if (captureMedia) {
    await writeFile(
      path.join(evidenceDir, 'e2e-audio-log.json'),
      `${JSON.stringify({ viewport: '390x844', events: snap.audioLog }, null, 2)}\n`,
    );
    const v = page.video();
    if (v) recordedVideoPath = await v.path();
  }

  assert.deepEqual(consoleErrors, [], `${device.name}: zero console errors`);
  assert.deepEqual(pageErrors, [], `${device.name}: zero page errors`);

  const finalAudio = snap.audio;
  await context.close();

  return {
    device: device.name,
    viewport: `${device.width}x${device.height}`,
    requestedDpr: device.dpr,
    renderedDpr: initial.pixelRatio,
    webAudioCtxCount,
    level1MovesToWin: l1Moves,
    level2Status: l2Status,
    level2Collected: l2Collected,
    level3Entered: l3Entered,
    traySizeHistogram: combinedHistogram,
    audioSummary: {
      engine: finalAudio.engine,
      bgmTicks: finalAudio.bgmTicks,
      sfxTotal: finalAudio.sfxTotal,
      byType: finalAudio.byType,
    },
    recordedVideoPath,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
  };
}

// C. Genuine live-board deadlock + voluntary simulated rewarded ad (cancel + complete)
async function runRealDeadlockAndSimulatedAdSuite() {
  const consoleErrors = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const params = new URLSearchParams({ width: '390', height: '844', dpr: '2', safeTop: '24' });
  await openHarness(page, params);

  // Advance to Level 2 by winning Level 1 cleanly
  let snap = await getSnap(page);
  for (let i = 0; i < 45 && snap.status === 'playing'; i += 1) {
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

  // Pick genuine legal placements that avoid clearing lines so board naturally fills up to a real deadlock
  function findNonClearingDrag(s) {
    const lay = s.layout || {
      boardX: 16,
      boardY: 196,
      boardPad: 10,
      cellSize: 40.5,
      cellGap: 2,
      slotCenters: [{ x: 76, y: 640 }, { x: 195, y: 640 }, { x: 314, y: 640 }],
    };
    const step = lay.cellSize + lay.cellGap;
    let fallback = null;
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
          const sim = s.board.map((row) => row.slice());
          for (const [dr, dc] of piece.cells) sim[r + dr][c + dc] = 1;
          const clearsRow = sim.some((row) => row.every((v) => v !== -1));
          let clearsCol = false;
          for (let cc = 0; cc < 8; cc += 1) {
            if (sim.every((row) => row[cc] !== -1)) clearsCol = true;
          }
          const pw = piece.cols * step - lay.cellGap;
          const ph = piece.rows * step - lay.cellGap;
          const sc = lay.slotCenters[i];
          const move = {
            fromX: sc.x,
            fromY: sc.y,
            toX: lay.boardX + lay.boardPad + c * step + pw / 2,
            toY: lay.boardY + lay.boardPad + r * step + ph / 2 + 48,
          };
          if (!clearsRow && !clearsCol) return move;
          if (!fallback) fallback = move;
        }
      }
    }
    return fallback || s.interactiveHint;
  }

  let guard = 0;
  while (snap.status === 'playing' && guard < 120) {
    const mv = findNonClearingDrag(snap);
    if (!mv) break;
    await visibleDrag(page, snap, { x: mv.fromX, y: mv.fromY }, { x: mv.toX, y: mv.toY }, 3);
    snap = await getSnap(page);
    if (snap.status === 'won') {
      await page.waitForTimeout(750);
      snap = await getSnap(page);
      await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
      await page.waitForTimeout(100);
      snap = await getSnap(page);
    }
    guard += 1;
  }

  assert.equal(snap.status, 'lost', 'must reach a genuine live-board deadlock via visible drags');
  const remaining = snap.tray.filter(Boolean);
  assert.ok(remaining.length > 0 && remaining.every((p) => !p.placeable), 'every remaining piece must genuinely be unplaceable');
  assert.ok((snap.audio.byType.fail || 0) >= 1, 'deadlock must play GameCity playFail');

  await page.waitForTimeout(750);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'lost');
  assert.equal(snap.gameClub.visible, false, 'Game Club button must hide when deadlock rescue modal is open');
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
  assert.ok((snap.audio.byType.warn || 0) >= 1, 'cancel must play GameCity playWarn');

  // Complete simulated rewarded ad -> clears center 4x4 + deals 3 placeable pieces + plays blast & revive
  await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
  await page.waitForTimeout(2700);
  snap = await getSnap(page);
  assert.equal(snap.simAdState?.ready, true);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdComplete));
  await page.waitForTimeout(200);
  snap = await getSnap(page);
  assert.equal(snap.status, 'playing');
  assert.equal(snap.modal, null);
  assert.equal(snap.gameClub.visible, true, 'Game Club button must restore after successful ad rescue');
  assert.equal(snap.reviveCount, 1);
  assert.ok((snap.audio.byType.blast || 0) >= 1, 'rescue must play GameCity playBlast');
  assert.ok((snap.audio.byType.revive || 0) >= 1, 'rescue must play GameCity playRevive');
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      assert.equal(snap.board[r][c], -1);
    }
  }
  assert.equal(snap.tray.filter(Boolean).length, 3);
  assert.ok(snap.tray.every((p) => p && p.placeable));
  await page.screenshot({ path: path.join(evidenceDir, '07-rescue-cleared-4x4.png') });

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
    simulatedAdCancelPreservedBoard: true,
    simulatedAdCompleteClearedCenter4x4: true,
    postRescuePlacementSucceeded: true,
    sfxVerified: snap.audio.byType,
  };
  await context.close();
  return deadlockInfo;
}

const audioSuiteResult = await runAudioAutoUnlockAndMuteSuite();
const deviceResults = [];
deviceResults.push(await runDeviceSuite({ name: 'standard-390x844', width: 390, height: 844, dpr: 2, safeTop: 47 }, true));
deviceResults.push(await runDeviceSuite({ name: 'iphone-se-375x667', width: 375, height: 667, dpr: 2, safeTop: 20 }, false));
deviceResults.push(await runDeviceSuite({ name: 'narrow-tall-360x800', width: 360, height: 800, dpr: 3, safeTop: 34 }, false));
const deadlockAdResult = await runRealDeadlockAndSimulatedAdSuite();

await browser.close();
await new Promise((resolve) => server.close(resolve));

const summary = {
  passed: true,
  runtime: 'Chromium + wechat-canvas-harness (compiled wechat-minigame/game.js, simulated WeChat wx API + WebAudio)',
  audioAutoUnlockAndMuteSuite: audioSuiteResult,
  deviceResults,
  realDeadlockAndSimulatedAdSuite: deadlockAdResult,
};
await writeFile(path.join(evidenceDir, 'e2e-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
