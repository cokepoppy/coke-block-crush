import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGN_H,
  DESIGN_W,
  computeWeChatLayout,
  readWeChatViewportMetrics,
  rectsOverlap,
  resolveMenuButtonRect,
} from '../wechat-minigame/src/layout.js';

function assertLayoutInvariants(layout, label) {
  assert.equal(layout.hudOverlapsCapsule, false, `${label}: HUD must never overlap WeChat capsule`);
  assert.equal(layout.gameClubOverlapsCapsule, false, `${label}: Game Club button must never overlap WeChat capsule`);
  assert.equal(layout.gameClubOverlapsHud, false, `${label}: Game Club button must never overlap HUD`);
  assert.equal(layout.restartOverlapsBanner, false, `${label}: restart button must never overlap Banner Ad`);

  assert.ok(layout.gameClubRectClient.left >= 12, `${label}: Game Club left must stay inside safe margin`);
  assert.ok(
    layout.gameClubRectClient.right <= layout.menuRectClient.left - 16,
    `${label}: Game Club right must stay well left of WeChat capsule`,
  );

  for (const [name, rect] of Object.entries(layout.hudRectsClient)) {
    assert.equal(
      rectsOverlap(rect, layout.menuRectClient),
      false,
      `${label}: HUD item ${name} overlaps capsule`,
    );
    assert.ok(
      rect.top >= layout.menuRectClient.bottom + 8 - 0.5,
      `${label}: HUD item ${name} top (${rect.top.toFixed(1)}) must clear capsule bottom (${layout.menuRectClient.bottom}) by >= 8px`,
    );
    assert.ok(rect.left >= 0 && rect.right <= layout.windowWidth + 0.5, `${label}: HUD item ${name} horizontally clipped`);
  }

  // Board, tray, and restart button must stay ordered with zero overlap and zero clipping
  const headerBottom = layout.barY + layout.barH;
  assert.ok(layout.boardY - 4 >= headerBottom + 6, `${label}: board bezel must clear progress bar`);
  assert.ok(layout.boardSize >= 288 && layout.boardSize <= 358, `${label}: boardSize out of bounds (${layout.boardSize})`);
  assert.ok(layout.boardX >= 10 && layout.boardX + layout.boardSize <= DESIGN_W - 10, `${label}: board horizontally clipped`);

  const boardOuterBottom = layout.boardY + layout.boardSize + 4;
  assert.ok(layout.trayY >= boardOuterBottom + 4, `${label}: tray must clear board bottom`);
  const trayBottom = layout.trayY + layout.trayH;
  assert.ok(layout.restartBtn.y >= trayBottom + 6, `${label}: restartBtn must clear tray bottom`);
  assert.ok(
    layout.restartBtn.y + layout.restartBtn.h + 3 <= layout.usableBottomLogical,
    `${label}: restartBtn (${layout.restartBtn.y + layout.restartBtn.h + 3}) must stay above usableBottom (${layout.usableBottomLogical})`,
  );
  assert.ok(
    layout.offsetY + (layout.restartBtn.y + layout.restartBtn.h) * layout.scale <= layout.windowHeight,
    `${label}: restartBtn must remain inside physical viewport`,
  );
}

test('HUD clears WeChat capsule with zero overlap across iPhone notch, Dynamic Island, iPhone SE, and narrow Android', () => {
  const devices = [
    {
      label: 'iPhone 14 notch 390x844',
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio: 3,
      statusBarHeight: 47,
      safeArea: { top: 47, bottom: 810, left: 0, right: 390 },
      menuRect: { top: 51, bottom: 83, left: 294, right: 380, width: 86, height: 32 },
    },
    {
      label: 'iPhone 15 Pro Dynamic Island 393x852',
      windowWidth: 393,
      windowHeight: 852,
      pixelRatio: 3,
      statusBarHeight: 59,
      safeArea: { top: 59, bottom: 818, left: 0, right: 393 },
      menuRect: { top: 59, bottom: 91, left: 296, right: 383, width: 87, height: 32 },
    },
    {
      label: 'iPhone SE short screen 375x667',
      windowWidth: 375,
      windowHeight: 667,
      pixelRatio: 2,
      statusBarHeight: 20,
      safeArea: { top: 20, bottom: 667, left: 0, right: 375 },
      menuRect: { top: 26, bottom: 58, left: 278, right: 365, width: 87, height: 32 },
    },
    {
      label: 'Android narrow tall 360x800',
      windowWidth: 360,
      windowHeight: 800,
      pixelRatio: 3,
      statusBarHeight: 34,
      safeArea: { top: 34, bottom: 784, left: 0, right: 360 },
      menuRect: { top: 38, bottom: 70, left: 264, right: 350, width: 86, height: 32 },
    },
  ];

  for (const device of devices) {
    const layoutNoBanner = computeWeChatLayout(device);
    assertLayoutInvariants(layoutNoBanner, `${device.label} (no banner)`);
    assert.equal(layoutNoBanner.menuRectClient.fallback, false);

    // Also verify with a live 96px tall WeChat Banner Ad shown at bottom
    const layoutWithBanner = computeWeChatLayout({ ...device, bannerHeightPx: 96 });
    assertLayoutInvariants(layoutWithBanner, `${device.label} (banner 96px)`);
    assert.ok(layoutWithBanner.bannerRectClient);
    assert.ok(
      layoutWithBanner.offsetY + (layoutWithBanner.restartBtn.y + layoutWithBanner.restartBtn.h) * layoutWithBanner.scale
        <= layoutWithBanner.bannerRectClient.top,
      `${device.label}: restartBtn must stay strictly above Banner Ad`,
    );
  }
});

test('missing or throwing getMenuButtonBoundingClientRect falls back to safe top avoidance', () => {
  const fallbackRect = resolveMenuButtonRect({
    windowWidth: 390,
    statusBarHeight: 44,
    menuRect: null,
  });
  assert.equal(fallbackRect.fallback, true);
  assert.ok(fallbackRect.bottom >= 82, `expected fallback bottom >= 82, got ${fallbackRect.bottom}`);

  const metrics = readWeChatViewportMetrics({
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2, statusBarHeight: 20 }),
    getMenuButtonBoundingClientRect: () => { throw new Error('unsupported in simulator'); },
  });
  const layout = computeWeChatLayout(metrics);
  assert.equal(layout.menuRectClient.fallback, true);
  assertLayoutInvariants(layout, 'simulator fallback 375x667');
  assert.ok(layout.hudY >= 70, `fallback hudY must leave top capsule clearance, got ${layout.hudY}`);
});
