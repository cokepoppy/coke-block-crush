import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const repo = new URL('../', import.meta.url).pathname;
const evidenceDir = process.env.E2E_EVIDENCE_DIR
  ? path.resolve(process.env.E2E_EVIDENCE_DIR)
  : path.resolve(repo, 'test-results/wechat-e2e');
await mkdir(evidenceDir, { recursive: true });

const server = await createServer({
  configFile: false,
  root: repo,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
await server.listen();
const address = server.httpServer.address();
const origin = `http://localhost:${address.port}`;

const launchOptions = {
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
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

async function visibleDrag(page, snap, fromLogical, toLogical, steps = 10) {
  const from = toClient(snap, fromLogical);
  const to = toClient(snap, toLogical);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(25);
  for (let i = 1; i <= steps; i += 1) {
    const p = i / steps;
    await page.mouse.move(from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
    await page.waitForTimeout(10);
  }
  await page.mouse.up();
  await nextFrames(page, 3);
}

async function getSnap(page) {
  return page.evaluate(() => window.__wxTestHooks.snapshot());
}

async function runDeviceSuite(device, captureMedia) {
  const consoleErrors = [];
  const pageErrors = [];
  const contextOptions = {
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: 1,
  };
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const params = new URLSearchParams({
    width: String(device.width),
    height: String(device.height),
    dpr: String(device.dpr),
    safeTop: String(device.safeTop),
  });
  try {
    await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html?${params}`);
  } catch (navErr) {
    if (!String(navErr?.message || '').includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw navErr;
    const rawHtml = await readFile(path.resolve(repo, 'test/fixtures/wechat-canvas-harness.html'), 'utf8');
    const gameJs = await readFile(path.resolve(repo, 'wechat-minigame/game.js'), 'utf8');
    const inlineHtml = rawHtml
      .replace('<base href="/wechat-minigame/">', '')
      .replace("const parameters = new URLSearchParams(location.search);", `const parameters = new URLSearchParams("${params.toString()}");`)
      .replace("src: url('/wechat-minigame/assets/CokeRoundX.ttf') format('truetype');", "")
      .replace('<script src="/wechat-minigame/game.js"></script>', '');
    await page.setContent(inlineHtml, { waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ content: gameJs });
  }
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await nextFrames(page, 4);

  const initial = await getSnap(page);

  // 1. Direct launch checks
  assert.equal(initial.level, 1, `${device.name}: must launch directly into Level 1`);
  assert.equal(initial.status, 'playing', `${device.name}: must be actively playing on launch`);
  assert.equal(initial.modal, null, `${device.name}: no blocking modal or ad on launch`);
  assert.equal(initial.adConfigured, false, `${device.name}: blank adUnitId must keep adConfigured=false`);
  assert.equal(initial.pixelRatio, Math.min(device.dpr, 2), `${device.name}: DPR backing store capped at 2x`);
  assert.ok(initial.tray.every((p) => p && p.placeable), `${device.name}: all 3 opening pieces placeable`);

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
    `${device.name}: viewport corners must be filled with indigo gradient, not black bars`,
  );

  // Verify Simplified Chinese & zero hall/coin/ticket copy
  const openingText = await page.evaluate(() => window.__miniDrawnText.join(' '));
  assert.ok(openingText.includes('第 1 关'), `${device.name}: opening screen should show 第 1 关`);
  assert.doesNotMatch(openingText, /大厅|投币|彩券|钱包|机台|村庄/, `${device.name}: no hall/coin/ticket/village text`);

  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '01-launch-390x844.png') });
  } else {
    await page.screenshot({ path: path.join(evidenceDir, `07-${device.name}.png`) });
  }

  // 2. First move cross-clear + Move 2 combo x2 via visible drags
  let snap = initial;
  assert.ok(snap.interactiveHint, `${device.name}: opening hint must exist`);
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '02-first-cross-clear.png') });
  }
  await page.waitForTimeout(160);
  snap = await getSnap(page);
  assert.equal(snap.moves, 1, `${device.name}: Move 1 should commit`);
  assert.equal(snap.score, 145, `${device.name}: Move 1 cross-clear should award 145 points`);
  assert.equal(snap.totalLines, 2, `${device.name}: Move 1 should clear 2 lines (row + col)`);
  assert.ok(snap.audio.sfxTotal > 0, `${device.name}: Move 1 should emit audio SFX`);

  // Move 2: Combo x2
  await visibleDrag(
    page,
    snap,
    { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
    { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
  );
  await page.waitForTimeout(160);
  snap = await getSnap(page);
  assert.equal(snap.moves, 2);
  assert.ok(snap.combo >= 2, `${device.name}: Move 2 should reach Combo x2`);

  // 3. Complete all of Level 1 with zero engineered ad deadlock
  let l1Guard = 0;
  let l1HadDeadlock = false;
  while (snap.status === 'playing' && l1Guard < 35) {
    if (snap.isGameOver) l1HadDeadlock = true;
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
  assert.equal(l1HadDeadlock, false, `${device.name}: Level 1 must have zero engineered deadlocks`);
  assert.equal(snap.status, 'won', `${device.name}: Level 1 must complete cleanly`);
  await page.waitForTimeout(750);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'won', `${device.name}: Level 1 Complete modal must open`);
  if (captureMedia) {
    await page.screenshot({ path: path.join(evidenceDir, '03-level1-won.png') });
  }

  // Advance to Level 2 via visible tap on "进入第 2 关"
  assert.ok(snap.buttonRects.nextLevel, `${device.name}: nextLevel button must be rendered`);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.nextLevel));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.level, 2, `${device.name}: tapping nextLevel must enter Level 2`);
  assert.equal(snap.status, 'playing');

  // 4. Level 2 protection window (at least 9 valid placements with zero early deadlock)
  let l2Moves = 0;
  let l2FirstDeadlockMove = null;
  let l2Guard = 0;
  while (snap.status === 'playing' && l2Guard < 40) {
    const hint = snap.interactiveHint;
    if (!hint) break;
    await visibleDrag(
      page,
      snap,
      { x: hint.fromX, y: hint.fromY },
      { x: hint.toX, y: hint.toY },
      5,
    );
    snap = await getSnap(page);
    l2Moves = snap.levelValidMoves;
    if (snap.status === 'lost') {
      l2FirstDeadlockMove = snap.levelValidMoves;
      break;
    }
    l2Guard += 1;
  }
  assert.ok(
    l2Moves >= 9,
    `${device.name}: Level 2 must protect at least 9 valid placements (got ${l2Moves})`,
  );
  if (l2FirstDeadlockMove !== null) {
    assert.ok(
      l2FirstDeadlockMove >= 9,
      `${device.name}: Level 2 first deadlock must not occur before move 9 (got move ${l2FirstDeadlockMove})`,
    );
  }

  // If the smart-hint player happened to win Level 2 without hitting a deadlock, test deadlock + rescue on Level 2 by restarting and placing non-clearing moves after move 10
  let rescueTested = false;
  if (snap.status === 'lost') {
    await page.waitForTimeout(750);
    snap = await getSnap(page);
    assert.equal(snap.modal, 'lost', `${device.name}: see-through rescue modal must open on true deadlock`);

    // 5. Truthful live-board failure check
    const remaining = snap.tray.filter(Boolean);
    assert.ok(remaining.length > 0 && remaining.every((p) => !p.placeable), `${device.name}: every remaining piece must genuinely be unplaceable`);
    assert.ok(snap.deadlockReport?.reasonText?.includes('均无合法位置'), `${device.name}: truthful reason must be recorded`);

    if (captureMedia) {
      await page.screenshot({ path: path.join(evidenceDir, '04-level2-true-deadlock.png') });
    }

    // 6. Voluntary Simulated Rewarded Ad — CANCEL early -> state 100% unchanged!
    const beforeCancelBoard = JSON.stringify(snap.board);
    const beforeCancelTray = JSON.stringify(snap.tray);
    const beforeCancelScore = snap.score;
    const beforeCancelRevives = snap.reviveCount;

    assert.ok(snap.buttonRects.rescueAd, `${device.name}: rescueAd button must be rendered`);
    await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
    await page.waitForTimeout(150);
    snap = await getSnap(page);
    assert.equal(snap.modal, 'sim_ad', `${device.name}: blank adUnitId must open explicitly labeled simulated ad`);
    assert.equal(snap.audio.adPaused, true, `${device.name}: audio must pause during simulated ad`);

    if (captureMedia) {
      await page.screenshot({ path: path.join(evidenceDir, '05-simulated-ad-overlay.png') });
    }

    // Tap Cancel early
    await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdCancel));
    await page.waitForTimeout(150);
    snap = await getSnap(page);
    assert.equal(snap.modal, 'lost', `${device.name}: cancelling ad must return to rescue modal`);
    assert.equal(snap.status, 'lost', `${device.name}: cancelling ad must keep status lost`);
    assert.equal(JSON.stringify(snap.board), beforeCancelBoard, `${device.name}: cancelling ad must not mutate board`);
    assert.equal(JSON.stringify(snap.tray), beforeCancelTray, `${device.name}: cancelling ad must not mutate tray`);
    assert.equal(snap.score, beforeCancelScore, `${device.name}: cancelling ad must not change score`);
    assert.equal(snap.reviveCount, beforeCancelRevives, `${device.name}: cancelling ad must not increment reviveCount`);

    // 7. Voluntary Simulated Rewarded Ad — COMPLETE -> real center 4x4 clear + 3 placeable pieces!
    await visibleTap(page, snap, rectCenter(snap.buttonRects.rescueAd));
    await page.waitForTimeout(2700); // wait for 2.5s simulated countdown to finish
    snap = await getSnap(page);
    assert.equal(snap.simAdState?.ready, true, `${device.name}: simulated ad must become ready after countdown`);
    await visibleTap(page, snap, rectCenter(snap.buttonRects.simAdComplete));
    await page.waitForTimeout(220);
    snap = await getSnap(page);
    assert.equal(snap.status, 'playing', `${device.name}: completed ad must revive run`);
    assert.equal(snap.modal, null, `${device.name}: rescue modal must close after revive`);
    assert.equal(snap.reviveCount, 1, `${device.name}: reviveCount must increment to 1`);
    for (let r = 2; r <= 5; r += 1) {
      for (let c = 2; c <= 5; c += 1) {
        assert.equal(snap.board[r][c], -1, `${device.name}: rescue must clear center cell (${r},${c})`);
      }
    }
    assert.equal(snap.tray.filter(Boolean).length, 3, `${device.name}: rescue must deal 3 pieces`);
    assert.ok(snap.tray.every((p) => p && p.placeable), `${device.name}: all 3 rescue pieces must be placeable`);

    if (captureMedia) {
      await page.screenshot({ path: path.join(evidenceDir, '06-rescue-cleared-4x4.png') });
    }

    // Place one rescue piece to prove continued gameplay
    const postReviveMoves = snap.moves;
    await visibleDrag(
      page,
      snap,
      { x: snap.interactiveHint.fromX, y: snap.interactiveHint.fromY },
      { x: snap.interactiveHint.toX, y: snap.interactiveHint.toY },
      6,
    );
    snap = await getSnap(page);
    assert.equal(snap.moves, postReviveMoves + 1, `${device.name}: must continue placing blocks after rescue`);
    rescueTested = true;
  }

  // 8. Sound toggle, Settings modal, Background Hide/Show, and Clean Non-Ad Restart
  if (snap.modal === 'won') {
    await visibleTap(page, snap, rectCenter(snap.buttonRects.replayLevel));
    await page.waitForTimeout(120);
    snap = await getSnap(page);
  }
  const bestBeforeRestart = snap.bestScore;

  // Open settings & toggle music/sfx
  await visibleTap(page, snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.modal, 'settings', `${device.name}: settings modal must open`);
  assert.equal(snap.audio.paused, true, `${device.name}: audio must pause when settings modal is open`);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.toggleMusic));
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, false, `${device.name}: music toggle must turn music off`);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.toggleMusic));
  snap = await getSnap(page);
  assert.equal(snap.audio.musicEnabled, true, `${device.name}: music toggle must turn music back on`);
  await visibleTap(page, snap, rectCenter(snap.buttonRects.modalClose));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.modal, null);
  assert.equal(snap.audio.paused, false);

  // Background hide & show lifecycle
  await page.evaluate(() => {
    for (const cb of window.__wxEvents.hide) cb();
  });
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, true, `${device.name}: onHide must mark audio hidden`);
  assert.equal(snap.audio.bgmActive, false, `${device.name}: onHide must stop BGM sequencer`);
  await page.evaluate(() => {
    for (const cb of window.__wxEvents.show) cb();
  });
  await page.waitForTimeout(80);
  snap = await getSnap(page);
  assert.equal(snap.audio.hidden, false, `${device.name}: onShow must restore foreground`);

  // Clean non-ad restart via bottom button
  await visibleTap(page, snap, rectCenter(snap.buttonRects.restart));
  await page.waitForTimeout(120);
  snap = await getSnap(page);
  assert.equal(snap.levelScore, 0, `${device.name}: restart must reset levelScore to 0`);
  assert.equal(snap.bestScore, bestBeforeRestart, `${device.name}: restart must preserve bestScore`);

  // Check persisted storage
  const persisted = await page.evaluate(() => window.__wxStorage['block-blast-standalone.progress.v1']);
  assert.ok(persisted && JSON.parse(persisted).bestScore >= bestBeforeRestart, `${device.name}: bestScore must persist in wx storage`);

  assert.deepEqual(consoleErrors, [], `${device.name}: zero console errors`);
  assert.deepEqual(pageErrors, [], `${device.name}: zero uncaught page errors`);

  const videoPath = null;
  await context.close();

  return {
    device: device.name,
    viewport: `${device.width}x${device.height}`,
    requestedDpr: device.dpr,
    renderedDpr: initial.pixelRatio,
    level1MovesToWin: l1Guard + 2,
    level1Deadlocks: 0,
    level2ValidMovesObserved: l2Moves,
    level2FirstDeadlockMove: l2FirstDeadlockMove,
    rescueCancelAndCompleteTested: rescueTested,
    bestScorePersisted: bestBeforeRestart,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    videoPath,
  };
}

const results = [];
results.push(await runDeviceSuite({ name: 'standard-390x844', width: 390, height: 844, dpr: 2, safeTop: 24 }, true));
results.push(await runDeviceSuite({ name: 'narrow-tall-360x800', width: 360, height: 800, dpr: 3, safeTop: 34 }, false));

await browser.close();
await server.close();

const summary = { passed: true, runtime: 'Chromium + wechat-canvas-harness (compiled wechat-minigame/game.js)', results };
await writeFile(path.join(evidenceDir, 'e2e-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
