import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pixelmatch from 'pixelmatch';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(repo, 'test-results/wechat-replica');
await mkdir(output, { recursive: true });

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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });

async function openWeb() {
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const effectLayer = document.querySelector('#effects');
    window.__webEffectInsertions = [];
    document.querySelector('#game').addEventListener('pointerup', () => {
      window.__webTouchEndAt = performance.now();
    }, true);
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.classList.contains('clear-banner')) window.__clearBannerStartedAt = performance.now();
          if (node.classList.contains('clear-flash') || node.classList.contains('shard') || node.classList.contains('spark')) {
            window.__webEffectInsertions.push({
              className: node.classList.contains('clear-flash')
                ? 'clear-flash'
                : node.classList.contains('shard') ? 'shard' : 'spark',
              at: performance.now(),
              node,
            });
          }
        }
      }
    }).observe(effectLayer, { childList: true });
  });
  return page;
}

async function openMini(fontMode = 'custom') {
  const page = await context.newPage();
  const suffix = fontMode === 'fallback' ? '?font=fallback' : '';
  await page.goto(`${origin}/test/fixtures/wechat-canvas-harness.html${suffix}`);
  await page.evaluate(() => window.__fontReady.then(() => document.fonts.ready));
  await page.waitForFunction(() => window.__wxImages.length >= 6
    && window.__wxImages.every((image) => image.complete && image.naturalWidth > 0));
  // Redraw after the simulated WeChat font has finished loading.
  await page.evaluate(() => window.__wxEvents.resize?.());
  return page;
}

async function compare(name, webPath, miniPath) {
  const webImage = await sharp(webPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const miniImage = await sharp(miniPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (webImage.info.width !== miniImage.info.width || webImage.info.height !== miniImage.info.height) {
    throw new Error(`${name} screenshots are not aligned: ${webImage.info.width}x${webImage.info.height} vs ${miniImage.info.width}x${miniImage.info.height}`);
  }
  const diff = Buffer.alloc(webImage.data.length);
  const differentPixels = pixelmatch(
    webImage.data,
    miniImage.data,
    diff,
    webImage.info.width,
    webImage.info.height,
    { threshold: 0.16, includeAA: false },
  );
  const diffPath = path.join(output, `${name}-diff.png`);
  const overlayPath = path.join(output, `${name}-overlay.png`);
  await sharp(diff, {
    raw: { width: webImage.info.width, height: webImage.info.height, channels: 4 },
  }).png().toFile(diffPath);
  await sharp(webPath).composite([{ input: miniPath, blend: 'over', opacity: 0.5 }]).png().toFile(overlayPath);
  return {
    state: name,
    diffPercent: Number((100 * differentPixels / (webImage.info.width * webImage.info.height)).toFixed(2)),
    differentPixels,
    web: webPath,
    mini: miniPath,
    diff: diffPath,
    overlay: overlayPath,
  };
}

async function capturePair(name, web, mini, { animate = false } = {}) {
  const webPath = path.join(output, `web-${name}.png`);
  const miniPath = path.join(output, `wechat-canvas-${name}.png`);
  await Promise.all([
    web.locator('#game').screenshot({ path: webPath, animations: animate ? 'allow' : 'disabled' }),
    mini.screenshot({ path: miniPath }),
  ]);
  return { state: name, web: webPath, mini: miniPath };
}

async function savePair(name, web, mini, options = {}) {
  const captured = await capturePair(name, web, mini, options);
  return compare(captured.state, captured.web, captured.mini);
}

async function playRowClear(web, mini) {
  const miniTap = async (x, y) => mini.mouse.click(x, y);
  await Promise.all([
    web.mouse.click(44.5, 237.5),
    miniTap(44.5, 237.5),
  ]);
  for (const [pieceName, slotX, boardColumn] of [
    ['yellow domino piece, 2 blocks', 80, 1],
    ['green domino piece, 2 blocks', 195, 3],
    ['green bar piece, 3 blocks', 310, 5],
  ]) {
    await Promise.all([
      web.getByRole('button', { name: pieceName }).click(),
      miniTap(slotX, 624),
    ]);
    const targetX = 23 + (boardColumn + 0.5) * 43;
    await Promise.all([
      web.mouse.click(targetX, 237.5),
      miniTap(targetX, 237.5),
    ]);
  }
}

async function freezeAnimationPair(web, mini, targetMs) {
  await Promise.all([
    web.waitForFunction(() => Number.isFinite(window.__clearBannerStartedAt)
      && Number.isFinite(window.__webTouchEndAt)),
    mini.waitForFunction(() => Number.isFinite(window.__miniTouchEndDate)),
  ]);
  // Let staggered clear particles enter the DOM, then seek both renderers to
  // the same elapsed time. Mini Game effects use a test-frozen Date.now(); Web
  // CSS animations use their actual WAAPI timeline and keep per-effect delays.
  await Promise.all([
    web.waitForFunction((time) => performance.now() - window.__clearBannerStartedAt >= time + 20, targetMs),
    mini.waitForFunction((time) => Date.now() - window.__miniTouchEndDate >= time + 20, targetMs),
  ]);
  const webEffectStartOffset = await web.evaluate(() => {
    const beam = document.querySelector('.line-beam');
    const animation = beam?.getAnimations()[0];
    return animation && Number.isFinite(animation.startTime)
      ? animation.startTime - window.__webTouchEndAt
      : 0;
  });
  const miniDate = await mini.evaluate(({ time, effectStartOffset }) => {
    // Match the Canvas beam age to the Web beam's actual CSS start time. The
    // +11ms compensates for the game's queued RAF start timestamp.
    const frozen = window.__miniTouchEndDate + time - effectStartOffset + 11;
    window.__miniFruitDraw = null;
    Date.now = () => frozen;
    window.__wxEvents.resize?.();
    return frozen;
  }, { time: targetMs, effectStartOffset: webEffectStartOffset });
  const webTiming = await web.evaluate((time) => {
    const clearStart = window.__clearBannerStartedAt;
    const webTouchEndAt = window.__webTouchEndAt;
    const removedFutureEffects = window.__webEffectInsertions
      .filter((item) => item.at - webTouchEndAt > time)
      .map((item) => item.node.remove());
    const animations = document.getAnimations().filter((animation) => {
      const target = animation.effect?.target;
      return target instanceof Element && document.querySelector('#game').contains(target);
    });
    const timingsByClass = new Map();
    const keyTimings = animations.map((animation) => {
      const target = animation.effect?.target;
      const className = target instanceof Element ? target.className?.baseVal ?? target.className : '';
      const timing = {
        className: String(className),
        fromTouchEndMs: animation.startTime - window.__webTouchEndAt,
        fromClearBannerMs: animation.startTime - clearStart,
      };
      const key = timing.className.split(' ')[0];
      const previous = timingsByClass.get(key) ?? {
        count: 0,
        minFromTouchEndMs: Number.POSITIVE_INFINITY,
        maxFromTouchEndMs: Number.NEGATIVE_INFINITY,
      };
      previous.count += 1;
      previous.minFromTouchEndMs = Math.min(previous.minFromTouchEndMs, timing.fromTouchEndMs);
      previous.maxFromTouchEndMs = Math.max(previous.maxFromTouchEndMs, timing.fromTouchEndMs);
      timingsByClass.set(key, previous);
      return timing;
    });
    const keyOffsets = keyTimings.filter(({ className }) =>
      ['line-beam', 'board-glow', 'clear-banner', 'flying-fruit'].includes(className.split(' ')[0]));
    for (const animation of animations) {
      if (!Number.isFinite(animation.startTime)) continue;
      const startOffset = animation.startTime - clearStart;
      animation.pause();
      animation.currentTime = Math.max(0, time - startOffset);
    }
    const round = (value) => Number(value.toFixed(1));
    return {
      pausedAnimations: animations.length,
      elapsedMs: round(performance.now() - clearStart),
      delayedInsertions: ['clear-flash', 'shard'].map((className) => {
        const offsets = window.__webEffectInsertions
          .filter((item) => item.className === className)
          .map((item) => item.at - window.__webTouchEndAt);
        return {
          className,
          count: offsets.length,
          firstFromTouchEndMs: offsets.length ? round(Math.min(...offsets)) : null,
          lastFromTouchEndMs: offsets.length ? round(Math.max(...offsets)) : null,
        };
      }),
      removedFutureEffects: removedFutureEffects.length,
      timingSummary: [...timingsByClass].map(([className, value]) => ({
        className,
        count: value.count,
        minFromTouchEndMs: round(value.minFromTouchEndMs),
        maxFromTouchEndMs: round(value.maxFromTouchEndMs),
      })),
      keyOffsets: keyOffsets.map(({ className, fromTouchEndMs, fromClearBannerMs }) => ({
        className: String(className),
        fromTouchEndMs: round(fromTouchEndMs),
        fromClearBannerMs: round(fromClearBannerMs),
      })),
      clearFlashStartOffsets: keyTimings
        .filter(({ className }) => String(className).split(' ')[0] === 'clear-flash')
        .map(({ fromTouchEndMs }) => round(fromTouchEndMs)),
    };
  }, targetMs);
  return { miniDate, webEffectStartOffset, webTiming };
}

const results = [];

{
  const web = await openWeb();
  const mini = await openMini();
  results.push(await savePair('initial', web, mini));
  await web.close();
  await mini.close();
}

// WeChat DevTools reported `wx.loadFont:fail not permission` in the live
// simulator. Keep an explicit fallback-font comparison so that this failure
// is visible in the report instead of being hidden by the browser harness.
{
  const web = await openWeb();
  const mini = await openMini('fallback');
  results.push(await savePair('initial-font-fallback', web, mini));
  await web.close();
  await mini.close();
}

for (const [name, selector, miniPoint, closePoint] of [
  ['settings', '#avatar', [60, 85], [322, 321.5]],
  ['chest', '#chest', [260, 69], [322, 296]],
  ['village', '#village', [303, 712], [322, 279.5]],
]) {
  const web = await openWeb();
  const mini = await openMini();
  await web.locator(selector).click();
  await mini.mouse.click(...miniPoint);
  await web.waitForTimeout(380);
  await mini.waitForTimeout(380);
  await web.evaluate(() => document.activeElement.blur());
  results.push(await savePair(name, web, mini));
  await web.locator('#modal [data-action="close"]').first().click();
  await mini.mouse.click(...closePoint);
  await web.close();
  await mini.close();
}

{
  const web = await openWeb();
  const mini = await openMini();
  const source = { x: 80, y: 624 };
  const mid = { x: 76, y: 500 };
  const target = { x: 44.5, y: 237.5 };
  for (const page of [web, mini]) {
    await page.mouse.move(source.x, source.y);
    await page.mouse.down();
    await page.mouse.move(mid.x, mid.y, { steps: 8 });
  }
  results.push(await savePair('drag-mid', web, mini));
  for (const page of [web, mini]) {
    await page.mouse.move(target.x, target.y, { steps: 16 });
    await page.mouse.up();
  }
  await web.waitForTimeout(320);
  await mini.waitForTimeout(320);
  await web.evaluate(() => document.activeElement.blur());
  results.push(await savePair('placed', web, mini));
  const placed = await web.evaluate(() => window.blockCrushStudy.snapshot);
  if (placed.moves !== 1 || placed.chestProgress !== 3 || placed.board[0]?.fruit !== 'apple') {
    throw new Error('Web drag fixture did not place the starter apple in the first cell.');
  }
  await web.close();
  await mini.close();
}

// Clear the first row through the ordinary tray-tap and board-tap flow on
// both apps. This checks the Mini Game touch callbacks, shared rule engine,
// fruit count, next tray, and completion effects in one deterministic turn.
{
  const web = await openWeb();
  const mini = await openMini();
  await playRowClear(web, mini);
  await Promise.all([web.waitForTimeout(1320), mini.waitForTimeout(1320)]);
  const cleared = await web.evaluate(() => window.blockCrushStudy.snapshot);
  if (cleared.moves !== 4 || cleared.apples !== 1 || cleared.board.slice(0, 8).some(Boolean)) {
    throw new Error('Web row-clear fixture failed to clear the row and collect its apple.');
  }
  results.push(await savePair('row-clear-settled', web, mini));
  await web.close();
  await mini.close();
}

// Replay the same visible move for matched animation frames. Freeze the Canvas
// clock and seek Web Animations to the same elapsed time, including CSS start
// offsets and the Mini Game's staggered draw offsets.
const animationTargets = process.env.WECHAT_VISUAL_ANIMATION_MS
  ? process.env.WECHAT_VISUAL_ANIMATION_MS.split(',').map(Number)
  : [120, 360, 720];
for (const targetMs of animationTargets) {
  const web = await openWeb();
  const mini = await openMini();
  await playRowClear(web, mini);
  const sync = await freezeAnimationPair(web, mini, targetMs);
  const name = `row-clear-${targetMs}ms`;
  const captured = await capturePair(name, web, mini, { animate: true });
  const [fruitFlight, lineBeam] = await Promise.all([
    web.locator('.flying-fruit').last().evaluate((fruit) => {
      const box = fruit.getBoundingClientRect();
      const animation = fruit.getAnimations()[0];
      const contentScale = Math.min(43 / fruit.naturalWidth, 50 / fruit.naturalHeight);
      const animationScale = box.width / 43;
      return {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        visualWidth: fruit.naturalWidth * contentScale * animationScale,
        visualHeight: fruit.naturalHeight * contentScale * animationScale,
        currentTime: animation?.currentTime,
      };
    }).catch(() => null),
    web.locator('.line-beam').first().evaluate((beam) => {
      const animation = beam.getAnimations()[0];
      const matrix = new DOMMatrixReadOnly(getComputedStyle(beam).transform);
      return { scaleX: matrix.a, currentTime: animation?.currentTime };
    }).catch(() => null),
  ]);
  const [miniFruit, miniScale] = await Promise.all([
    mini.evaluate(() => window.__miniFruitDraw ?? null),
    mini.evaluate(() => {
      const trace = window.__miniHorizontalScaleTrace?.slice(-5) ?? [];
      const beam = [...trace].reverse().find(({ x }) => Math.abs(x - 1) > 0.001);
      return { scale: beam?.x ?? null, trace };
    }),
  ]);
  results.push({
    ...await compare(captured.state, captured.web, captured.mini),
    targetMs,
    sync,
    fruitFlight: {
      difference: fruitFlight && miniFruit ? {
        x: Number((miniFruit.x - fruitFlight.x).toFixed(1)),
        y: Number((miniFruit.y - fruitFlight.y).toFixed(1)),
        width: Number((miniFruit.width - fruitFlight.visualWidth).toFixed(1)),
        height: Number((miniFruit.height - fruitFlight.visualHeight).toFixed(1)),
      } : null,
      web: fruitFlight,
      mini: miniFruit,
    },
    lineBeam: { web: lineBeam, mini: miniScale },
  });
  await web.close();
  await mini.close();
}

await context.close();
await browser.close();
await server.close();
console.log(JSON.stringify({ viewport: '390x844', results, output }, null, 2));
