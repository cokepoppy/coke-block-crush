import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { BASS_LINE, CHORDS, COMBO_SCALE, LEAD_MELODY } from '../wechat-minigame/src/audio.js';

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
const workDir = path.resolve(repo, 'test-results/e2e-ios-store-3min');
const archiveDir = path.resolve(repo, 'docs/ios-store-evidence');
const archiveMp4 = path.join(archiveDir, 'e2e-ios-store-390x844-3min-with-audio.mp4');
const downloadsMp4 = '/Users/shangguan/Downloads/wx-standalone-block-blast-ios-store-v1-e2e-3min.mp4';

const TARGET_DURATION_SEC = 183;
const CLASSIC_START_SEC = 142;

await mkdir(workDir, { recursive: true });
await mkdir(archiveDir, { recursive: true });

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
      res.writeHead(204);
      res.end();
      return;
    }
    const filePath = path.resolve(repo, relPath);
    if (!filePath.startsWith(path.resolve(repo))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': data.length,
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const launchOptions = {
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
};
if (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) {
  launchOptions.executablePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
} else if (existsSync('/usr/bin/chromium')) {
  launchOptions.executablePath = '/usr/bin/chromium';
}

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  recordVideo: {
    dir: workDir,
    size: { width: 390, height: 844 },
  },
});
const page = await context.newPage();
const videoStartMs = Date.now();

const consoleErrors = [];
const pageErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(err.message));

const params = new URLSearchParams({
  width: '390',
  height: '844',
  dpr: '2',
  safeTop: '47',
  storageScope: `e2e_ios_store_3min_${Date.now()}`,
});
await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html?${params.toString()}`);
await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));

// Inject visible golden touch cursor + cyan drag trail purely in test harness DOM
await page.addScriptTag({
  content: `(() => {
    const dot = document.createElement('div');
    dot.id = '__e2e_cursor';
    Object.assign(dot.style, {
      position: 'fixed', left: '-40px', top: '-40px', width: '24px', height: '24px',
      marginLeft: '-12px', marginTop: '-12px', borderRadius: '50%',
      background: 'rgba(255, 232, 102, 0.88)', border: '3px solid #ffffff',
      boxShadow: '0 0 14px rgba(255, 196, 0, 0.95)', pointerEvents: 'none',
      zIndex: '99999', transition: 'transform 60ms ease', transform: 'scale(0.85)',
    });
    document.body.appendChild(dot);

    const trail = [];
    window.__e2eCursor = {
      move(x, y, down) {
        dot.style.left = x + 'px';
        dot.style.top = y + 'px';
        dot.style.transform = down ? 'scale(1.18)' : 'scale(0.82)';
        dot.style.background = down ? 'rgba(56, 226, 255, 0.92)' : 'rgba(255, 232, 102, 0.82)';
        if (down) {
          const p = document.createElement('div');
          Object.assign(p.style, {
            position: 'fixed', left: (x - 4) + 'px', top: (y - 4) + 'px',
            width: '8px', height: '8px', borderRadius: '50%',
            background: 'rgba(56, 226, 255, 0.68)', pointerEvents: 'none', zIndex: '99998',
          });
          document.body.appendChild(p);
          trail.push(p);
          if (trail.length > 14) {
            const old = trail.shift();
            old.remove();
          }
        }
      },
      clearTrail() {
        while (trail.length) trail.shift().remove();
      },
      ripple(x, y) {
        const r = document.createElement('div');
        Object.assign(r.style, {
          position: 'fixed', left: (x - 18) + 'px', top: (y - 18) + 'px',
          width: '36px', height: '36px', borderRadius: '50%',
          border: '3px solid rgba(255, 255, 255, 0.92)', pointerEvents: 'none',
          zIndex: '99998', opacity: '1', transition: 'all 260ms ease-out',
        });
        document.body.appendChild(r);
        requestAnimationFrame(() => {
          r.style.transform = 'scale(1.7)';
          r.style.opacity = '0';
        });
        setTimeout(() => r.remove(), 290);
      },
    };
  })();`,
});

const collectedAudio = new Map();

async function getSnap() {
  const s = await page.evaluate(() => window.__GAME_DEBUG__.getState());
  if (Array.isArray(s.audioLog)) {
    for (const ev of s.audioLog) {
      const key = `${ev.ts}|${ev.kind}|${ev.name}|${ev.step ?? ''}|${ev.lines ?? ''}|${ev.combo ?? ''}`;
      if (!collectedAudio.has(key)) collectedAudio.set(key, ev);
    }
  }
  return s;
}

function elapsedSec() {
  return (Date.now() - videoStartMs) / 1000;
}

function toClient(snap, pt) {
  return {
    x: snap.offsetX + pt.x * snap.scale,
    y: snap.offsetY + pt.y * snap.scale,
  };
}

function rectCenter(rect) {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

async function nextFrames(count = 2) {
  await page.evaluate(
    (frames) =>
      new Promise((resolve) => {
        const tick = () => (frames-- > 0 ? requestAnimationFrame(tick) : resolve());
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function visibleTap(snap, logicalPt) {
  const c = toClient(snap, logicalPt);
  await page.evaluate(({ x, y }) => window.__e2eCursor.move(x, y, false), c);
  await page.mouse.move(c.x, c.y);
  await page.waitForTimeout(45);
  await page.evaluate(({ x, y }) => {
    window.__e2eCursor.move(x, y, true);
    window.__e2eCursor.ripple(x, y);
  }, c);
  await page.mouse.down();
  await page.waitForTimeout(75);
  await page.mouse.up();
  await page.evaluate(({ x, y }) => {
    window.__e2eCursor.move(x, y, false);
    window.__e2eCursor.clearTrail();
  }, c);
  await nextFrames(3);
}

async function visibleDrag(snap, fromLogical, toLogical, steps = 11, stepDelayMs = 18) {
  const from = toClient(snap, fromLogical);
  const to = toClient(snap, toLogical);
  await page.evaluate(({ x, y }) => window.__e2eCursor.move(x, y, false), from);
  await page.mouse.move(from.x, from.y);
  await page.waitForTimeout(35);
  await page.evaluate(({ x, y }) => {
    window.__e2eCursor.move(x, y, true);
    window.__e2eCursor.ripple(x, y);
  }, from);
  await page.mouse.down();
  await page.waitForTimeout(35);
  for (let i = 1; i <= steps; i += 1) {
    const p = i / steps;
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const x = from.x + (to.x - from.x) * ease;
    const y = from.y + (to.y - from.y) * ease;
    await page.mouse.move(x, y);
    await page.evaluate(({ cx, cy }) => window.__e2eCursor.move(cx, cy, true), { cx: x, cy: y });
    await page.waitForTimeout(stepDelayMs);
  }
  await page.mouse.up();
  await page.evaluate(({ x, y }) => {
    window.__e2eCursor.move(x, y, false);
    window.__e2eCursor.clearTrail();
  }, to);
  await nextFrames(3);
}

// Smart move finder: maximizes gem-line clears when playing normally, or avoids clears to organically trigger deadlock
function findBestMove(s, { avoidClear = false } = {}) {
  const lay = s.layout;
  const step = lay.cellSize + lay.cellGap;
  let best = null;
  let bestScore = -1e9;
  for (let i = 0; i < s.tray.length; i += 1) {
    const piece = s.tray[i];
    if (!piece || !piece.placeable) continue;
    for (let r = 0; r <= 8 - piece.rows; r += 1) {
      for (let c = 0; c <= 8 - piece.cols; c += 1) {
        let ok = true;
        for (const [dr, dc] of piece.cells) {
          if (s.board[r + dr][c + dc] !== -1) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;

        const sim = s.board.map((row) => row.slice());
        const simGem = s.gemGrid.map((row) => row.slice());
        for (let k = 0; k < piece.cells.length; k += 1) {
          const [dr, dc] = piece.cells[k];
          sim[r + dr][c + dc] = 1;
          if (piece.cellGems?.[k]) simGem[r + dr][c + dc] = piece.cellGems[k];
        }

        const fullRows = [];
        const fullCols = [];
        for (let rr = 0; rr < 8; rr += 1) {
          if (sim[rr].every((v) => v !== -1)) fullRows.push(rr);
        }
        for (let cc = 0; cc < 8; cc += 1) {
          if (sim.every((row) => row[cc] !== -1)) fullCols.push(cc);
        }
        const totalLines = fullRows.length + fullCols.length;

        let gemsCleared = 0;
        if (totalLines > 0) {
          const clearedCells = new Set();
          for (const rr of fullRows) for (let cc = 0; cc < 8; cc += 1) clearedCells.add(rr * 8 + cc);
          for (const cc of fullCols) for (let rr = 0; rr < 8; rr += 1) clearedCells.add(rr * 8 + cc);
          for (const idx of clearedCells) {
            const rr = Math.floor(idx / 8);
            const cc = idx % 8;
            if (simGem[rr][cc]) gemsCleared += 1;
          }
        }

        let score = 0;
        if (avoidClear) {
          score = -totalLines * 10000;
          const centerDist = Math.abs(r + piece.rows / 2 - 4) + Math.abs(c + piece.cols / 2 - 4);
          score += (8 - centerDist) * 15 - piece.cells.length * 4;
          let adj = 0;
          for (const [dr, dc] of piece.cells) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr > 0 && s.board[rr - 1][cc] !== -1) adj += 1;
            if (rr < 7 && s.board[rr + 1][cc] !== -1) adj += 1;
            if (cc > 0 && s.board[rr][cc - 1] !== -1) adj += 1;
            if (cc < 7 && s.board[rr][cc + 1] !== -1) adj += 1;
          }
          score -= adj * 25;
        } else {
          score = totalLines * 2000 + gemsCleared * 900 + piece.cells.length * 14;
          // Reward filling rows/cols that are nearly full (especially rows/cols with gems)
          for (let rr = 0; rr < 8; rr += 1) {
            let cnt = 0;
            let hasGem = false;
            for (let cc = 0; cc < 8; cc += 1) {
              if (sim[rr][cc] !== -1) cnt += 1;
              if (simGem[rr][cc]) hasGem = true;
            }
            if (cnt >= 6) score += cnt * (hasGem ? 35 : 14);
          }
          for (let cc = 0; cc < 8; cc += 1) {
            let cnt = 0;
            let hasGem = false;
            for (let rr = 0; rr < 8; rr += 1) {
              if (sim[rr][cc] !== -1) cnt += 1;
              if (simGem[rr][cc]) hasGem = true;
            }
            if (cnt >= 6) score += cnt * (hasGem ? 35 : 14);
          }
          let adj = 0;
          for (const [dr, dc] of piece.cells) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr === 0 || rr === 7 || cc === 0 || cc === 7) adj += 1;
            if (rr > 0 && s.board[rr - 1][cc] !== -1) adj += 2;
            if (rr < 7 && s.board[rr + 1][cc] !== -1) adj += 2;
            if (cc > 0 && s.board[rr][cc - 1] !== -1) adj += 2;
            if (cc < 7 && s.board[rr][cc + 1] !== -1) adj += 2;
          }
          score += adj * 8;
        }

        if (score > bestScore) {
          bestScore = score;
          const pw = piece.cols * step - lay.cellGap;
          const ph = piece.rows * step - lay.cellGap;
          const sc = lay.slotCenters[i];
          best = {
            fromX: sc.x,
            fromY: sc.y,
            toX: lay.boardX + lay.boardPad + c * step + pw / 2,
            toY: lay.boardY + lay.boardPad + r * step + ph / 2 + 48,
            lines: totalLines,
            gemsCleared,
          };
        }
      }
    }
  }
  return best || s.interactiveHint;
}

const telemetry = {
  screensVisited: [],
  levelsEntered: [],
  levelsCleared: [],
  eggplantShownAtSec: null,
  eggplantGemsCollected: 0,
  totalMoves: 0,
  totalClears: 0,
  deadlockDemo: null,
  classicDemo: null,
  capsuleZeroOverlapVerified: true,
  gameClubHomeOnlyVerified: true,
};

function recordScreen(snap) {
  if (!telemetry.screensVisited.includes(snap.screen)) {
    telemetry.screensVisited.push(snap.screen);
  }
  if (snap.activeTopOverlapsCapsule || snap.gameClubOverlapsCapsule) {
    telemetry.capsuleZeroOverlapVerified = false;
  }
}

async function handleDeadlockDemo() {
  let s = await getSnap();
  assert.equal(s.status, 'lost');
  const rem = s.tray.filter(Boolean);
  assert.ok(rem.length > 0 && rem.every((p) => !p.placeable), 'remaining tray pieces must be genuinely unplaceable');
  await page.waitForTimeout(950);
  s = await getSnap();
  assert.equal(s.modal, 'lost');
  assert.equal(s.gameClub.visible, false, 'Game Club must stay hidden on deadlock modal');
  await page.waitForTimeout(1300);

  // 1. Tap rescue -> Cancel simulated ad -> assert 100% board/tray/score unchanged
  const beforeBoard = JSON.stringify(s.board);
  const beforeTray = JSON.stringify(s.tray);
  const beforeScore = s.score;
  const beforeRevives = s.reviveCount;

  await visibleTap(s, rectCenter(s.buttonRects.rescueAd));
  await page.waitForTimeout(1050);
  s = await getSnap();
  assert.equal(s.modal, 'sim_ad');
  assert.equal(s.audio.adPaused, true);
  assert.equal(s.audio.bgmActive, false);

  await visibleTap(s, rectCenter(s.buttonRects.simAdCancel));
  await page.waitForTimeout(1150);
  s = await getSnap();
  assert.equal(s.modal, 'lost');
  assert.equal(JSON.stringify(s.board), beforeBoard);
  assert.equal(JSON.stringify(s.tray), beforeTray);
  assert.equal(s.score, beforeScore);
  assert.equal(s.reviveCount, beforeRevives);

  // 2. Tap rescue again -> Watch full simulated countdown -> Clear center 4x4 + deal 3 placeable pieces
  await visibleTap(s, rectCenter(s.buttonRects.rescueAd));
  await page.waitForTimeout(2850);
  s = await getSnap();
  assert.equal(s.simAdState?.ready, true);
  await visibleTap(s, rectCenter(s.buttonRects.simAdComplete));
  await page.waitForTimeout(950);
  s = await getSnap();
  assert.equal(s.status, 'playing');
  assert.equal(s.modal, null);
  assert.equal(s.reviveCount, beforeRevives + 1);
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 2; c <= 5; c += 1) {
      assert.equal(s.board[r][c], -1, `center 4x4 (${r},${c}) must be cleared after rescue`);
    }
  }
  assert.equal(s.tray.filter(Boolean).length, 3);
  assert.ok(s.tray.every((p) => p && p.placeable));

  telemetry.deadlockDemo = {
    screen: s.screen,
    level: s.level,
    tSec: Number(elapsedSec().toFixed(2)),
    cancelPreservedBoard: true,
    completeClearedCenter4x4: true,
    reviveCountAfter: s.reviveCount,
  };

  // Place 3 enjoyable follow-up rescue moves so viewer sees continued play!
  for (let k = 0; k < 3; k += 1) {
    s = await getSnap();
    if (s.status !== 'playing') break;
    const mv = findBestMove(s, { avoidClear: false });
    if (!mv) break;
    await visibleDrag(s, { x: mv.fromX, y: mv.fromY }, { x: mv.toX, y: mv.toY }, 10, 16);
    telemetry.totalMoves += 1;
    await page.waitForTimeout(240);
  }
}

// =========================================================================
// ACT 1: Screen 0 Loading -> Auto-transition to Screen 1 Dual-Mode Home Hall
// =========================================================================
let snap = await getSnap();
assert.equal(snap.screen, 'loading');
assert.equal(snap.gameClub.visible, false);
recordScreen(snap);
await page.waitForTimeout(1050);
await nextFrames(4);

snap = await getSnap();
assert.equal(snap.screen, 'home');
assert.equal(snap.gameClub.visible, true);
assert.equal(snap.gameClubOverlapsCapsule, false);
assert.equal(snap.activeTopOverlapsCapsule, false);
recordScreen(snap);
// Let viewer admire Dual-Mode Home Hall (Adventure 6d19h & Classic Crown)
await page.waitForTimeout(2200);

// Tap Adventure button -> Screen 2: 96-Level Adventure Map
await visibleTap(snap, rectCenter(snap.buttonRects.homeAdventure));
await page.waitForTimeout(400);
snap = await getSnap();
assert.equal(snap.screen, 'map');
assert.equal(snap.gameClub.visible, false);
assert.equal(snap.activeTopOverlapsCapsule, false);
assert.equal(snap.mapTotalLevels, 96);
assert.equal(snap.mapRowCount, 13);
recordScreen(snap);
await page.waitForTimeout(2100);

// Tap green '第 1 关' button -> Screen 3: Adventure L1 (Red Apple)
await visibleTap(snap, rectCenter(snap.buttonRects.mapStart));
await page.waitForTimeout(900);
snap = await getSnap();
assert.equal(snap.screen, 'adventure');
assert.equal(snap.level, 1);
assert.equal(snap.gameClub.visible, false);
assert.equal(snap.activeTopOverlapsCapsule, false);
recordScreen(snap);
telemetry.levelsEntered.push({ level: 1, title: snap.levelTitle, tSec: Number(elapsedSec().toFixed(2)) });

// =========================================================================
// ACT 2 & 3: Play & Clear L1 & L2 -> Show 96-Map with 1,2 Cyan + 3 Gold -> Play L3 Giant Eggplant -> Deadlock + Rescue
// =========================================================================
let shownMapBeforeL3 = false;
let eggplantEntered = false;
let eggplantStartSec = 0;
let deadlockTriggerStarted = false;

while (elapsedSec() < CLASSIC_START_SEC) {
  snap = await getSnap();
  recordScreen(snap);

  if (snap.screen === 'adventure' && snap.level === 3 && !eggplantEntered) {
    // Briefly hop back to 96-Map first so viewer sees Screenshot 4 state: L1 & L2 icy-cyan, L3 golden + yellow diamond!
    if (!shownMapBeforeL3 && snap.buttonRects?.backToMap) {
      shownMapBeforeL3 = true;
      await visibleTap(snap, rectCenter(snap.buttonRects.backToMap));
      await page.waitForTimeout(2400);
      snap = await getSnap();
      assert.equal(snap.screen, 'map');
      assert.equal(snap.selectedMapLevel, 3);
      await visibleTap(snap, rectCenter(snap.buttonRects.mapStart));
      await page.waitForTimeout(2400); // Showcase exact Screenshot 5 Giant Eggplant opening board + mixed 3-piece tray!
      snap = await getSnap();
    }
    eggplantEntered = true;
    eggplantStartSec = elapsedSec();
    telemetry.eggplantShownAtSec = Number(eggplantStartSec.toFixed(2));
    assert.equal(snap.level, 3);
    assert.equal(snap.evidenceStatus, 'screenshot_exact');
    telemetry.levelsEntered.push({ level: 3, title: snap.levelTitle, tSec: Number(elapsedSec().toFixed(2)) });
  }

  if (snap.screen === 'adventure' && snap.level === 3 && snap.collectProgress) {
    telemetry.eggplantGemsCollected = Math.max(
      telemetry.eggplantGemsCollected,
      snap.collectProgress.totalCollected || 0,
    );
  }

  // Once we've showcased L3 Giant Eggplant for >= 24s (or reached 92s), organically trigger genuine deadlock + rescue!
  if (
    !telemetry.deadlockDemo
    && snap.status === 'playing'
    && ((eggplantEntered && elapsedSec() - eggplantStartSec >= 24) || elapsedSec() >= 96)
  ) {
    deadlockTriggerStarted = true;
  }

  if (snap.status === 'won') {
    const clearedLevel = snap.level;
    if (!telemetry.levelsCleared.some((x) => x.level === clearedLevel)) {
      telemetry.levelsCleared.push({
        level: clearedLevel,
        title: snap.levelTitle,
        tSec: Number(elapsedSec().toFixed(2)),
      });
    }
    await page.waitForTimeout(1600);
    snap = await getSnap();
    if (snap.modal === 'won' && snap.buttonRects?.nextLevel) {
      assert.equal(snap.gameClub.visible, false);
      await visibleTap(snap, rectCenter(snap.buttonRects.nextLevel));
      await page.waitForTimeout(1100);
      snap = await getSnap();
      if (snap.level !== 3) {
        telemetry.levelsEntered.push({ level: snap.level, title: snap.levelTitle, tSec: Number(elapsedSec().toFixed(2)) });
      }
    }
    continue;
  }

  if (snap.status === 'lost') {
    if (!telemetry.deadlockDemo) {
      await handleDeadlockDemo();
      deadlockTriggerStarted = false;
      // After deadlock + rescue + 3 follow-up moves in Adventure, move on to Classic Mode if we're past ~124s!
      if (elapsedSec() >= 120) break;
    } else {
      await page.waitForTimeout(800);
      snap = await getSnap();
      if (snap.buttonRects?.retryLevel) {
        await visibleTap(snap, rectCenter(snap.buttonRects.retryLevel));
        await page.waitForTimeout(600);
      }
    }
    continue;
  }

  // If we already completed deadlock demo AND showcased L3 Eggplant, break to Classic around 132s
  if (telemetry.deadlockDemo && eggplantEntered && elapsedSec() >= 132) {
    break;
  }

  const mv = findBestMove(snap, { avoidClear: deadlockTriggerStarted });
  if (!mv) {
    await page.waitForTimeout(250);
    continue;
  }

  const beforeClears = snap.audio?.byType?.clear || 0;
  const steps = deadlockTriggerStarted ? 7 : 11;
  const delayMs = deadlockTriggerStarted ? 11 : 17;
  await visibleDrag(snap, { x: mv.fromX, y: mv.fromY }, { x: mv.toX, y: mv.toY }, steps, delayMs);
  telemetry.totalMoves += 1;

  snap = await getSnap();
  const afterClears = snap.audio?.byType?.clear || 0;
  if (afterClears > beforeClears) {
    telemetry.totalClears += afterClears - beforeClears;
    await page.waitForTimeout(280);
  } else {
    await page.waitForTimeout(deadlockTriggerStarted ? 85 : 185);
  }
}

// =========================================================================
// ACT 4: Open Settings -> Return to Home Hall -> Enter Classic Endless Mode
//        Showcase Theme Switcher (3 themes) + Multi-line Clears & Score Climb
// =========================================================================
snap = await getSnap();
if (snap.modal === 'won' || snap.modal === 'lost') {
  const closeBtn = snap.buttonRects?.lostHome || snap.buttonRects?.wonMap || snap.buttonRects?.modalClose;
  if (closeBtn) {
    await visibleTap(snap, rectCenter(closeBtn));
    await page.waitForTimeout(500);
    snap = await getSnap();
  }
}
if (snap.screen === 'adventure' && snap.buttonRects?.settings) {
  await visibleTap(snap, rectCenter(snap.buttonRects.settings));
  await page.waitForTimeout(1000);
  snap = await getSnap();
  assert.equal(snap.modal, 'settings');
  assert.equal(snap.gameClub.visible, false);
  await visibleTap(snap, rectCenter(snap.buttonRects.settingsHome));
  await page.waitForTimeout(1200);
  snap = await getSnap();
} else if (snap.screen === 'map' && snap.buttonRects?.mapBack) {
  await visibleTap(snap, rectCenter(snap.buttonRects.mapBack));
  await page.waitForTimeout(1200);
  snap = await getSnap();
}

assert.equal(snap.screen, 'home', 'must return cleanly to Dual-Mode Home Hall');
assert.equal(snap.gameClub.visible, true, 'Game Club must restore on Home Hall');
recordScreen(snap);

// Enter Classic Endless Mode
await visibleTap(snap, rectCenter(snap.buttonRects.homeClassic));
await page.waitForTimeout(1100);
snap = await getSnap();
assert.equal(snap.screen, 'classic');
assert.equal(snap.mode, 'classic');
assert.equal(snap.gameClub.visible, false);
assert.equal(snap.activeTopOverlapsCapsule, false);
recordScreen(snap);

const classicThemesSeen = [snap.classicTheme];
let classicMoves = 0;
let classicThemesCycled = false;

while (elapsedSec() < TARGET_DURATION_SEC || (!telemetry.deadlockDemo && elapsedSec() < 192)) {
  snap = await getSnap();
  recordScreen(snap);

  // After 4 Classic placements, showcase cycling through all 3 Classic background themes!
  if (!classicThemesCycled && classicMoves >= 4 && snap.status === 'playing' && snap.buttonRects?.themeToggle) {
    classicThemesCycled = true;
    for (let t = 0; t < 3; t += 1) {
      await visibleTap(snap, rectCenter(snap.buttonRects.themeToggle));
      await page.waitForTimeout(1250);
      snap = await getSnap();
      if (!classicThemesSeen.includes(snap.classicTheme)) {
        classicThemesSeen.push(snap.classicTheme);
      }
    }
    continue;
  }

  if (snap.status === 'lost') {
    if (!telemetry.deadlockDemo) {
      await handleDeadlockDemo();
    } else {
      await page.waitForTimeout(700);
      snap = await getSnap();
      if (snap.buttonRects?.retryLevel) {
        await visibleTap(snap, rectCenter(snap.buttonRects.retryLevel));
        await page.waitForTimeout(600);
      }
    }
    continue;
  }

  const needDeadlockNow = !telemetry.deadlockDemo && elapsedSec() >= 152;
  const mv = findBestMove(snap, { avoidClear: needDeadlockNow });
  if (!mv) {
    await page.waitForTimeout(200);
    continue;
  }

  const beforeClears = snap.audio?.byType?.clear || 0;
  await visibleDrag(
    snap,
    { x: mv.fromX, y: mv.fromY },
    { x: mv.toX, y: mv.toY },
    needDeadlockNow ? 7 : 10,
    needDeadlockNow ? 11 : 17,
  );
  telemetry.totalMoves += 1;
  classicMoves += 1;

  snap = await getSnap();
  const afterClears = snap.audio?.byType?.clear || 0;
  if (afterClears > beforeClears) {
    telemetry.totalClears += afterClears - beforeClears;
    await page.waitForTimeout(280);
  } else {
    await page.waitForTimeout(needDeadlockNow ? 90 : 190);
  }
}

await page.waitForTimeout(550);
snap = await getSnap();
telemetry.classicDemo = {
  moves: classicMoves,
  finalScore: snap.score,
  classicBestScore: snap.classicBestScore,
  themesSeen: classicThemesSeen,
};

const actualEndSec = elapsedSec();

assert.deepEqual(consoleErrors, [], 'zero console errors during 3-min E2E');
assert.deepEqual(pageErrors, [], 'zero page errors during 3-min E2E');
assert.equal(telemetry.capsuleZeroOverlapVerified, true, 'zero capsule overlap across all 5 screens');
assert.ok(telemetry.deadlockDemo, 'must demonstrate real deadlock + cancel + complete ad rescue');
assert.ok(telemetry.eggplantShownAtSec !== null, 'must showcase L3 Giant Eggplant');
assert.ok(telemetry.levelsCleared.length >= 2, `expected >= 2 adventure levels cleared (L1 & L2), got ${telemetry.levelsCleared.length}`);
assert.ok(telemetry.classicDemo.finalScore > 0, 'must demonstrate Classic mode scoring');
assert.ok(classicThemesSeen.length >= 3, 'must demonstrate all 3 Classic themes');

const webmPath = await page.video().path();
await context.close();
await browser.close();
await new Promise((resolve) => server.close(resolve));

// Sort collected real audio events chronologically
const audioEvents = Array.from(collectedAudio.values()).sort((a, b) => a.ts - b.ts);
await writeFile(
  path.join(workDir, 'e2e-ios-store-3min-audio-log.json'),
  `${JSON.stringify({ videoStartMs, actualEndSec, eventCount: audioEvents.length, events: audioEvents }, null, 2)}\n`,
);

// Measure exact webm video duration with ffprobe
const webmDuration = Number(
  execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    webmPath,
  ], { encoding: 'utf8' }).trim(),
);

// Synthesize exact GameCity #01 PCM WAV from real recorded audioEvents
const SAMPLE_RATE = 44100;
const totalSamples = Math.ceil((webmDuration + 0.5) * SAMPLE_RATE);
const mix = new Float32Array(totalSamples);

const noiseLen = Math.floor(SAMPLE_RATE * 0.25);
const noiseArr = new Float32Array(noiseLen);
let seed = 1337;
for (let i = 0; i < noiseLen; i += 1) {
  seed = (seed * 16807) % 2147483647;
  noiseArr[i] = (seed / 2147483647) * 2 - 1;
}

function addTone(tSec, freq, dur, type = 'triangle', vol = 0.14, delay = 0, freqEnd = null, busGain = 0.88) {
  const startSec = tSec + delay;
  if (startSec < 0 || startSec >= webmDuration) return;
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.min(Math.floor(dur * SAMPLE_RATE), totalSamples - startIdx);
  if (len <= 0) return;
  const attackLen = Math.max(1, Math.floor(Math.min(0.012, dur * 0.25) * SAMPLE_RATE));
  const f0 = Math.max(20, freq);
  const f1 = freqEnd ? Math.max(20, freqEnd) : f0;
  let phase = 0;
  for (let i = 0; i < len; i += 1) {
    const u = i / len;
    const f = freqEnd ? f0 * Math.pow(f1 / f0, u) : f0;
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    let s = 0;
    if (type === 'sine') {
      s = Math.sin(phase);
    } else if (type === 'triangle') {
      const p = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
      s = 4 * Math.abs(p - 0.5) - 1;
    } else if (type === 'sawtooth') {
      const p = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
      s = 2 * p - 1;
    }
    let env;
    if (i < attackLen) {
      env = (i / attackLen) * vol;
    } else {
      const decayU = (i - attackLen) / Math.max(1, len - attackLen);
      env = vol * Math.pow(0.001, decayU);
    }
    mix[startIdx + i] += s * env * busGain;
  }
}

function addNoiseHit(tSec, dur = 0.05, vol = 0.05, delay = 0, busGain = 0.88) {
  const startSec = tSec + delay;
  if (startSec < 0 || startSec >= webmDuration) return;
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.min(Math.floor(dur * SAMPLE_RATE), totalSamples - startIdx);
  if (len <= 0) return;
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const raw = noiseArr[i % noiseLen];
    const hp = raw - prev * 0.85;
    prev = raw;
    const env = vol * Math.pow(0.001, i / len);
    mix[startIdx + i] += hp * env * busGain;
  }
}

const BGM_BUS = 0.88 * 0.42;
const SFX_BUS = 0.88;

for (const ev of audioEvents) {
  const tSec = (ev.ts - videoStartMs) / 1000;
  if (tSec < -0.1 || tSec > webmDuration) continue;
  const t = Math.max(0, tSec);

  if (ev.kind === 'bgm' && ev.name === 'tick') {
    const step = (ev.step ?? 0) % 32;
    const bar = Math.floor(step / 8);
    if (step % 8 === 0) {
      for (const f of CHORDS[bar]) addTone(t, f, 0.72, 'sine', 0.032, 0, null, BGM_BUS);
    }
    const bassF = BASS_LINE[step];
    if (bassF > 0) addTone(t, bassF, 0.14, 'triangle', 0.085, 0, bassF * 0.99, BGM_BUS);
    const leadF = LEAD_MELODY[step];
    if (leadF > 0) addTone(t, leadF, 0.13, 'triangle', 0.045, 0, null, BGM_BUS);
    if (step % 4 === 0) addTone(t, 135, 0.09, 'sine', 0.11, 0, 44, BGM_BUS);
    if (step % 2 === 1) addNoiseHit(t, 0.03, 0.022, 0, BGM_BUS);
  } else if (ev.kind === 'sfx') {
    if (ev.name === 'click') {
      addTone(t, 540, 0.048, 'triangle', 0.13, 0, 860, SFX_BUS);
      addTone(t, 1080, 0.028, 'sine', 0.05, 0.01, null, SFX_BUS);
    } else if (ev.name === 'hover') {
      addTone(t, 740, 0.025, 'sine', 0.04, 0, 880, SFX_BUS);
    } else if (ev.name === 'place') {
      addTone(t, 230, 0.09, 'triangle', 0.18, 0, 145, SFX_BUS);
      addTone(t, 540, 0.055, 'sine', 0.08, 0, 410, SFX_BUS);
    } else if (ev.name === 'clear') {
      const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (ev.combo || 1) - 1));
      const root = COMBO_SCALE[idx];
      addTone(t, 140, 0.16, 'triangle', 0.2, 0, 65, SFX_BUS);
      addTone(t, root, 0.26, 'sine', 0.16, 0, null, SFX_BUS);
      addTone(t, root * 1.25, 0.26, 'sine', 0.13, 0.05, null, SFX_BUS);
      addTone(t, root * 1.5, 0.32, 'triangle', 0.12, 0.1, null, SFX_BUS);
      if ((ev.lines || 1) >= 2) addTone(t, root * 2.0, 0.36, 'sine', 0.15, 0.15, null, SFX_BUS);
    } else if (ev.name === 'combo') {
      const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (ev.level || 1) - 1));
      const f = COMBO_SCALE[idx];
      addTone(t, f, 0.12, 'triangle', 0.14, 0, f * 1.04, SFX_BUS);
      addTone(t, f * 1.5, 0.16, 'sine', 0.09, 0.04, null, SFX_BUS);
    } else if (ev.name === 'blast') {
      addTone(t, 150, 0.28, 'sawtooth', 0.18, 0, 34, SFX_BUS);
      addNoiseHit(t, 0.22, 0.16, 0, SFX_BUS);
      [880, 1174.66, 1567.98].forEach((f, i) => addTone(t, f, 0.14, 'triangle', 0.08, 0.06 + i * 0.04, null, SFX_BUS));
    } else if (ev.name === 'reward') {
      [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, i) =>
        addTone(t, f, 0.15, 'triangle', 0.13, i * 0.055, null, SFX_BUS),
      );
    } else if (ev.name === 'warn') {
      addTone(t, 920, 0.065, 'sawtooth', 0.085, 0, 620, SFX_BUS);
      if (ev.doubleBeat) addTone(t, 740, 0.09, 'triangle', 0.14, 0.18, 480, SFX_BUS);
    } else if (ev.name === 'fail') {
      [440, 392, 349.23, 261.63].forEach((f, i) => addTone(t, f, 0.2, 'sawtooth', 0.095, i * 0.115, f * 0.92, SFX_BUS));
      addTone(t, 110, 0.26, 'sine', 0.12, 0.36, 48, SFX_BUS);
    } else if (ev.name === 'revive') {
      [392, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) =>
        addTone(t, f, 0.16, 'triangle', 0.14, i * 0.052, null, SFX_BUS),
      );
    }
  }
}

// Soft-clip & normalize peak for crisp audible playback
let peak = 0;
for (let i = 0; i < totalSamples; i += 1) {
  const a = Math.abs(mix[i]);
  if (a > peak) peak = a;
}
const normGain = peak > 0.001 ? Math.min(2.2, 0.75 / peak) : 1;

const wavPath = path.join(workDir, 'e2e-ios-store-3min-audio.wav');
const wavBuf = Buffer.alloc(44 + totalSamples * 2);
wavBuf.write('RIFF', 0);
wavBuf.writeUInt32LE(36 + totalSamples * 2, 4);
wavBuf.write('WAVE', 8);
wavBuf.write('fmt ', 12);
wavBuf.writeUInt32LE(16, 16);
wavBuf.writeUInt16LE(1, 20);
wavBuf.writeUInt16LE(1, 22);
wavBuf.writeUInt32LE(SAMPLE_RATE, 24);
wavBuf.writeUInt32LE(SAMPLE_RATE * 2, 28);
wavBuf.writeUInt16LE(2, 32);
wavBuf.writeUInt16LE(16, 34);
wavBuf.write('data', 36);
wavBuf.writeUInt32LE(totalSamples * 2, 40);
for (let i = 0; i < totalSamples; i += 1) {
  const v = Math.max(-1, Math.min(1, Math.tanh(mix[i] * normGain)));
  wavBuf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
}
await writeFile(wavPath, wavBuf);

// Mux H.264 + AAC MP4 (390x844, crisp CRF 24 + faststart, <= 15 MB)
execFileSync('ffmpeg', [
  '-y',
  '-i', webmPath,
  '-i', wavPath,
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '24',
  '-pix_fmt', 'yuv420p',
  '-c:a', 'aac',
  '-b:a', '128k',
  '-ar', '44100',
  '-shortest',
  '-movflags', '+faststart',
  archiveMp4,
], { stdio: 'inherit' });

await copyFile(archiveMp4, downloadsMp4);

const mp4Stats = await stat(archiveMp4);
const probeRaw = execFileSync('ffprobe', [
  '-v', 'error',
  '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,sample_rate,channels',
  '-of', 'json',
  archiveMp4,
], { encoding: 'utf8' });
const probe = JSON.parse(probeRaw);
const durSec = Number(probe.format.duration);
const volText = execFileSync(
  'sh',
  ['-c', `ffmpeg -i "${archiveMp4}" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"`],
  { encoding: 'utf8' },
).trim();

const maxVolMatch = volText.match(/max_volume:\s*([-\d.]+)\s*dB/);
const maxVolDb = maxVolMatch ? Number(maxVolMatch[1]) : -99;
assert.ok(durSec >= 175 && durSec <= 198, `MP4 duration must be ~3 min (175-198s), got ${durSec.toFixed(2)}s`);
assert.ok(maxVolDb > -20, `MP4 audio must be clearly audible (max_volume > -20 dB), got ${maxVolDb} dB`);
assert.ok(mp4Stats.size <= 15 * 1024 * 1024, `MP4 must stay <= 15 MB, got ${mp4Stats.size} bytes`);

const summary = {
  passed: true,
  archiveMp4,
  downloadsMp4,
  mp4Bytes: mp4Stats.size,
  webmDurationSec: Number(webmDuration.toFixed(2)),
  mp4DurationSec: Number(durSec.toFixed(2)),
  streams: probe.streams,
  volumeDetect: volText,
  maxVolDb,
  audioEventsCaptured: audioEvents.length,
  audioSummary: snap.audio,
  telemetry,
  consoleErrors: consoleErrors.length,
  pageErrors: pageErrors.length,
};
await writeFile(path.join(workDir, 'e2e-ios-store-3min-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
