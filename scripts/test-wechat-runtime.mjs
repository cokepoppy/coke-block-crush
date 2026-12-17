import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const repo = new URL('../', import.meta.url).pathname;
const server = await createServer({
  configFile: false,
  root: repo,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
await server.listen();
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true });
const results = [];

async function openHarness({ width, height, dpr }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const params = new URLSearchParams({ width: String(width), height: String(height), dpr: String(dpr) });
  await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html?${params}`);
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await page.waitForFunction(() => window.__wxImages.length >= 6
    && window.__wxImages.every((image) => image.complete && image.naturalWidth > 0));
  await page.waitForTimeout(50);
  await nextFrames(page, 2);
  const snapshot = await page.evaluate(() => window.__wxTestHooks.snapshot());
  await page.evaluate(() => {
    window.__miniRenderStats.clearCount = 0;
    window.__miniRenderStats.clearTimes = [];
    window.__miniRenderStats.touchMoves = 0;
  });
  return { context, page, snapshot };
}

async function nextFrames(page, count = 2) {
  await page.evaluate((frames) => new Promise((resolve) => {
    const tick = () => frames-- > 0 ? requestAnimationFrame(tick) : resolve();
    requestAnimationFrame(tick);
  }), count);
}

async function tapGamePoint(page, point) {
  await page.evaluate(({ x, y }) => {
    const touch = { clientX: x, clientY: y };
    const event = { changedTouches: [touch], touches: [touch] };
    window.__wxEvents.start(event);
    window.__wxEvents.end(event);
  }, point);
  await nextFrames(page, 2);
}

async function assertCanvasTextIsChinese(page, label, expectedText) {
  const captured = await page.evaluate(() => window.__miniDrawnText);
  assert.doesNotMatch(captured.join(''), /[A-Za-z]/, `${label}: rendered Canvas copy must not contain Latin letters`);
  assert.ok(captured.join('').includes(expectedText),
    `${label}: Canvas must render “${expectedText}”; captured ${JSON.stringify(captured)}`);
}

for (const device of [
  { name: 'reference-390x844', width: 390, height: 844, dpr: 1 },
  { name: 'tall-phone-dpr3', width: 393, height: 873, dpr: 3 },
]) {
  const { context, page, snapshot: initial } = await openHarness(device);
  const clientPoint = ({ x, y }) => ({
    x: initial.offsetX + x * initial.scale,
    y: initial.offsetY + y * initial.scale,
  });
  const source = clientPoint({ x: 80, y: 624 });
  const target = clientPoint({ x: 44.5, y: 237.5 });

  await page.evaluate(() => { window.__miniDrawnText.length = 0; window.__wxEvents.resize?.(); });
  await nextFrames(page, 2);
  await assertCanvasTextIsChinese(page, `${device.name} opening screen`, '第 1 关');

  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  const music = await page.evaluate(() => window.__audioPlayers.find((player) => player.src.endsWith('/music.wav')));
  assert.ok(music?.plays > 0, `${device.name}: first touch should unlock background music`);

  // Send a burst of touch-equivalent pointer moves in one browser task. A
  // rendered frame should use the newest point, rather than repainting once
  // for each event delivered by a high-refresh-rate handset.
  const { drag, burst } = await page.evaluate(({ start, end }) => {
    const canvas = document.querySelector('canvas');
    for (let index = 1; index <= 120; index += 1) {
      const progress = index / 120;
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        buttons: 1,
        clientX: start.x + (end.x - start.x) * progress,
        clientY: start.y + (end.y - start.y) * progress,
      }));
    }
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve({
      drag: window.__wxTestHooks.snapshot(),
      burst: { ...window.__miniRenderStats },
    }))));
  }, { start: source, end: target });
  assert.equal(burst.touchMoves, 120, `${device.name}: all touch moves should be received`);
  assert.ok(burst.clearCount <= 3,
    `${device.name}: 120 move events should coalesce to at most 3 frames (got ${burst.clearCount} at ${burst.clearTimes.join(',')})`);
  assert.equal(drag.drag?.moved, true, `${device.name}: the tray piece should remain actively dragged`);
  assert.equal(drag.drag?.anchor?.x, 0, `${device.name}: drag preview should track the first board cell`);
  assert.equal(drag.drag?.anchor?.y, 0, `${device.name}: drag preview should track the first board row`);

  await page.mouse.move(target.x, target.y);
  await page.mouse.up();
  await page.waitForTimeout(120);
  const placed = await page.evaluate(() => ({
    state: window.__wxTestHooks.snapshot(),
    placePlayers: window.__audioPlayers.filter((player) => player.src.endsWith('/place.wav')),
    canvas: document.querySelector('canvas'),
  }));
  assert.equal(placed.state.moves, 1, `${device.name}: dropping should commit exactly one move`);
  assert.ok(placed.state.board[0], `${device.name}: the piece should occupy the first board cell`);
  assert.equal(placed.state.drag, null, `${device.name}: drag state should clear after release`);
  assert.ok(placed.placePlayers.some((player) => player.plays > 0), `${device.name}: placement should trigger its sound cue`);
  assert.equal(placed.state.pixelRatio, Math.min(device.dpr, 2), `${device.name}: backing store should cap at 2x`);

  await page.evaluate(() => { window.__miniDrawnText.length = 0; });
  await tapGamePoint(page, clientPoint({ x: 60, y: 85 }));
  await page.waitForTimeout(360);
  await assertCanvasTextIsChinese(page, `${device.name} settings`, '背景音乐');
  assert.ok((await page.evaluate(() => window.__miniDrawnText.join(''))).includes('重新开始本关'));
  await tapGamePoint(page, clientPoint({ x: 322, y: 321.5 }));

  await page.evaluate(() => { window.__miniDrawnText.length = 0; });
  await tapGamePoint(page, clientPoint({ x: 260, y: 69 }));
  await page.waitForTimeout(360);
  await assertCanvasTextIsChinese(page, `${device.name} chest panel`, '宝箱进度');
  await tapGamePoint(page, clientPoint({ x: 322, y: 296 }));

  await page.evaluate(() => { window.__miniDrawnText.length = 0; });
  await tapGamePoint(page, clientPoint({ x: 303, y: 712 }));
  await page.waitForTimeout(360);
  await assertCanvasTextIsChinese(page, `${device.name} village panel`, '帮助村庄不断成长');
  await tapGamePoint(page, clientPoint({ x: 322, y: 279.5 }));

  const corners = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const context = canvas.getContext('2d');
    const ratio = window.__wxTestHooks.snapshot().pixelRatio;
    const sample = (x, y) => [...context.getImageData(x * ratio, y * ratio, 1, 1).data];
    return [sample(0, 0), sample(canvas.width / ratio - 1, canvas.height / ratio - 1)];
  });
  assert.ok(corners.every(([red, green, blue, alpha]) => alpha > 240 && red + green + blue > 100),
    `${device.name}: viewport corners should be filled with the game background, not black bars`);

  results.push({
    device: device.name,
    logicalViewport: `${device.width}x${device.height}`,
    requestedDpr: device.dpr,
    renderedDpr: placed.state.pixelRatio,
    touchEvents: burst.touchMoves,
    canvasFramesDuringBurst: burst.clearCount,
    frameTimesDuringBurst: burst.clearTimes.map((time) => Number(time.toFixed(2))),
    dragAnchor: drag.drag.anchor,
    placedMoveCount: placed.state.moves,
    cornerPixels: corners,
    backgroundMusicUnlock: music.plays,
    placementSoundPlayers: placed.placePlayers.map(({ plays }) => plays),
  });
  await context.close();
}

await browser.close();
await server.close();
console.log(JSON.stringify({ passed: true, results }, null, 2));
