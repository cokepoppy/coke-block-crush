import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resultsDir = path.join(repoRoot, 'test-results/wechat-devtools-simulator');
const helperPath = path.join(repoRoot, 'scripts/wechat-devtools-simulator-input.swift');

// Ratios are based on the iPhone 12/13 Pro DevTools layout in the tested
// 2500x1740 window capture. Keeping them normalized handles Retina scaling.
const drag = {
  start: { x: 1820 / 2500, y: 1150 / 1740 },
  end: { x: 1762 / 2500, y: 548 / 1740 },
  moveCount: 60,
  durationMs: 1000,
};

function runInputHelper(command, args = []) {
  const result = spawnSync('swift', [helperPath, command, ...args], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `Simulator input helper failed (${result.status}).`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`Simulator input helper returned invalid JSON: ${result.stdout.slice(-800)}`);
  }
}

function captureWindow(windowId, imagePath) {
  const result = spawnSync('screencapture', ['-x', '-o', '-l', String(windowId), imagePath], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `macOS could not capture window ${windowId}.`);
  }
}

async function samplePixel(imagePath, point) {
  const { width, height } = await sharp(imagePath).metadata();
  const x = Math.max(0, Math.min(width - 1, Math.round(point.x * width)));
  const y = Math.max(0, Math.min(height - 1, Math.round(point.y * height)));
  const { data } = await sharp(imagePath)
    .extract({ left: x, top: y, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return [...data];
}

await mkdir(resultsDir, { recursive: true });
const beforePath = path.join(resultsDir, 'before.png');
const afterPath = path.join(resultsDir, 'after.png');
const beforeCapture = runInputHelper('inspect');
captureWindow(beforeCapture.windowId, beforePath);
const beforePixel = await samplePixel(beforePath, drag.end);

assert.ok(
  beforePixel[2] > beforePixel[1] * 1.2 && beforePixel[1] > beforePixel[0] * 0.8,
  `The first Level 1 board cell is not empty (pixel ${beforePixel.join(',')}). `
    + 'Choose 普通编译 in WeChat DevTools, wait for the fresh Level 1 board, then rerun.',
);

const input = runInputHelper('drag', [
  String(drag.start.x), String(drag.start.y),
  String(drag.end.x), String(drag.end.y),
  String(drag.durationMs), String(drag.moveCount),
]);
await new Promise((resolve) => setTimeout(resolve, 300));
const afterCapture = runInputHelper('inspect');
captureWindow(afterCapture.windowId, afterPath);
const afterPixel = await samplePixel(afterPath, drag.end);
const pixelDelta = Math.round(Math.hypot(
  afterPixel[0] - beforePixel[0],
  afterPixel[1] - beforePixel[1],
  afterPixel[2] - beforePixel[2],
));

assert.ok(
  pixelDelta > 45,
  `No placed tile was detected at the first cell (before ${beforePixel.join(',')}, `
    + `after ${afterPixel.join(',')}, delta ${pixelDelta}).`,
);

const afterImage = await sharp(afterPath).metadata();
const report = {
  passed: true,
  simulator: 'WeChat DevTools mini-game simulator',
  inputMethod: '60 CGEvent drag moves, mapped by WeChat DevTools to simulator input',
  viewportWindow: {
    title: beforeCapture.windowTitle,
    image: `${afterImage.width}x${afterImage.height}`,
  },
  gesture: {
    moveEvents: input.moveCount,
    targetCadenceMs: input.targetCadenceMs,
    requestedDurationMs: input.requestedDurationMs,
    measuredDurationMs: input.measuredDurationMs,
    moveIntervalMs: input.moveIntervalMs,
    firstCellPixelBefore: beforePixel,
    firstCellPixelAfter: afterPixel,
    firstCellPixelDelta: pixelDelta,
    renderedFrameTimingMeasured: false,
  },
  screenshots: { before: beforePath, after: afterPath },
  windowBounds: beforeCapture.windowBounds,
  afterWindow: afterCapture.windowTitle,
};

await writeFile(path.join(resultsDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
