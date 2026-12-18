export const DESIGN_W = 390;
export const DESIGN_H = 844;
export const MAX_PIXEL_RATIO = 2;

const DEFAULT_BOARD_PAD = 10;
const DEFAULT_CELL_GAP = 2;
const DEFAULT_CELL_SIZE = 40.5;
const DEFAULT_BOARD_SIZE = DEFAULT_BOARD_PAD * 2 + 8 * DEFAULT_CELL_SIZE + 7 * DEFAULT_CELL_GAP; // 358
const HUD_HEIGHT = 32;
const CAPSULE_CLEARANCE_PX = 8;

function isFinitePositive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function rectsOverlap(a, b) {
  if (!a || !b) return false;
  const aRight = a.right ?? (a.x + a.w);
  const aBottom = a.bottom ?? (a.y + a.h);
  const aLeft = a.left ?? a.x;
  const aTop = a.top ?? a.y;
  const bRight = b.right ?? (b.x + b.w);
  const bBottom = b.bottom ?? (b.y + b.h);
  const bLeft = b.left ?? b.x;
  const bTop = b.top ?? b.y;
  return aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop;
}

export function resolveMenuButtonRect({
  windowWidth = DESIGN_W,
  statusBarHeight,
  safeArea,
  menuRect,
} = {}) {
  const safeW = isFinitePositive(windowWidth) ? windowWidth : DESIGN_W;
  if (
    menuRect
    && typeof menuRect === 'object'
    && isFinitePositive(menuRect.height)
    && (isFinitePositive(menuRect.bottom) || Number.isFinite(menuRect.top))
  ) {
    const height = menuRect.height;
    const width = isFinitePositive(menuRect.width) ? menuRect.width : 87;
    const top = Number.isFinite(menuRect.top) ? menuRect.top : Math.max(0, menuRect.bottom - height);
    const bottom = isFinitePositive(menuRect.bottom) ? menuRect.bottom : top + height;
    const right = isFinitePositive(menuRect.right)
      ? menuRect.right
      : (Number.isFinite(menuRect.left) ? menuRect.left + width : safeW - 10);
    const left = Number.isFinite(menuRect.left) ? menuRect.left : Math.max(0, right - width);
    return { top, bottom, left, right, width, height, fallback: false };
  }

  // Fallback when getMenuButtonBoundingClientRect is absent or throws (simulator / older base lib)
  const inferredTop = Number.isFinite(statusBarHeight) && statusBarHeight > 0
    ? statusBarHeight
    : (Number.isFinite(safeArea?.top) && safeArea.top > 0 ? safeArea.top : 24);
  const height = 32;
  const width = 87;
  const top = Math.max(26, inferredTop + 6);
  const bottom = top + height;
  const right = Math.max(width, safeW - 10);
  const left = Math.max(0, right - width);
  return { top, bottom, left, right, width, height, fallback: true };
}

export function readWeChatViewportMetrics(wxApi) {
  let winInfo = null;
  let sysInfo = {};
  let menuRect = null;
  try {
    if (typeof wxApi?.getWindowInfo === 'function') winInfo = wxApi.getWindowInfo();
  } catch {}
  try {
    if (typeof wxApi?.getSystemInfoSync === 'function') sysInfo = wxApi.getSystemInfoSync() || {};
  } catch {}
  try {
    if (typeof wxApi?.getMenuButtonBoundingClientRect === 'function') {
      menuRect = wxApi.getMenuButtonBoundingClientRect();
    }
  } catch {}

  const windowWidth = winInfo?.windowWidth || sysInfo.windowWidth || DESIGN_W;
  const windowHeight = winInfo?.windowHeight || sysInfo.windowHeight || DESIGN_H;
  const rawDpr = winInfo?.pixelRatio || sysInfo.pixelRatio || 1;
  const safeArea = winInfo?.safeArea || sysInfo.safeArea || null;
  const statusBarHeight = winInfo?.statusBarHeight ?? sysInfo.statusBarHeight ?? safeArea?.top ?? 24;

  return {
    windowWidth,
    windowHeight,
    pixelRatio: Math.min(MAX_PIXEL_RATIO, Math.max(1, rawDpr)),
    safeArea,
    statusBarHeight,
    menuRect,
  };
}

export function computeWeChatLayout({
  windowWidth = DESIGN_W,
  windowHeight = DESIGN_H,
  pixelRatio = 1,
  safeArea = null,
  statusBarHeight = 24,
  menuRect = null,
  bannerHeightPx = 0,
} = {}) {
  const safeW = isFinitePositive(windowWidth) ? windowWidth : DESIGN_W;
  const safeH = isFinitePositive(windowHeight) ? windowHeight : DESIGN_H;
  const clampedDpr = Math.min(MAX_PIXEL_RATIO, Math.max(1, Number(pixelRatio) || 1));

  const scale = Math.min(safeW / DESIGN_W, safeH / DESIGN_H);
  const offsetX = (safeW - DESIGN_W * scale) / 2;
  const offsetY = (safeH - DESIGN_H * scale) / 2;

  const resolvedMenu = resolveMenuButtonRect({
    windowWidth: safeW,
    statusBarHeight,
    safeArea,
    menuRect,
  });

  const safeTopPx = Number.isFinite(safeArea?.top)
    ? safeArea.top
    : (Number.isFinite(statusBarHeight) ? statusBarHeight : 20);

  // Place WeChat built-in Game Club button in the top-left safe area, vertically aligned
  // with the top-right WeChat capsule so it never collides with the capsule, Dynamic Island,
  // HUD row, board, tray, or bottom buttons.
  const gameClubSize = 32;
  const preferredClubLeft = Math.round(offsetX + 16 * scale);
  const maxClubLeft = Math.max(12, Math.floor(resolvedMenu.left - gameClubSize - 16));
  const gameClubLeft = Math.max(12, Math.min(preferredClubLeft, maxClubLeft));
  const gameClubTop = Math.max(
    Math.round(safeTopPx),
    Math.round(resolvedMenu.top + (resolvedMenu.height - gameClubSize) / 2),
  );
  const gameClubRectClient = {
    left: gameClubLeft,
    top: gameClubTop,
    right: gameClubLeft + gameClubSize,
    bottom: gameClubTop + gameClubSize,
    width: gameClubSize,
    height: gameClubSize,
  };

  const hudMinClientTopPx = Math.max(
    safeTopPx + CAPSULE_CLEARANCE_PX,
    resolvedMenu.bottom + CAPSULE_CLEARANCE_PX,
    gameClubRectClient.bottom + CAPSULE_CLEARANCE_PX,
  );
  const hudY = Math.max(44, Math.ceil((hudMinClientTopPx - offsetY) / Math.max(0.25, scale)));

  const safeBottomInsetPx = safeArea && Number.isFinite(safeArea.bottom)
    ? Math.max(0, safeH - safeArea.bottom)
    : 14;
  const activeBannerPx = isFinitePositive(bannerHeightPx) ? bannerHeightPx : 0;
  const bannerBottomMarginPx = Math.min(safeBottomInsetPx, 12);
  const bottomBlockedPx = activeBannerPx > 0
    ? activeBannerPx + bannerBottomMarginPx + 10
    : Math.max(safeBottomInsetPx, 14);
  const usableBottomLogical = Math.min(
    DESIGN_H - 12,
    Math.floor((safeH - bottomBlockedPx - offsetY) / Math.max(0.25, scale)),
  );

  // Header sits completely below the WeChat capsule
  const scoreY = hudY + 56;
  const barY = scoreY + 26;
  const barH = 24;
  const barBottom = barY + barH;
  const boardMinTop = barBottom + 14;

  // Body: 8x8 board + 3-slot tray + restart button
  const minBoardSize = 288;
  const defaultGapBoardTray = 16;
  const defaultTrayH = 118;
  const defaultGapTrayRestart = 14;
  const defaultRestartH = 40;
  const restartShadowH = 3;

  const preferredBoardTop = Math.max(196, boardMinTop);
  const defaultBodyHeight = DEFAULT_BOARD_SIZE + defaultGapBoardTray + defaultTrayH + defaultGapTrayRestart + defaultRestartH + restartShadowH;

  let boardY = preferredBoardTop;
  let boardSize = DEFAULT_BOARD_SIZE;
  let gapBoardTray = defaultGapBoardTray;
  let trayH = defaultTrayH;
  let gapTrayRestart = defaultGapTrayRestart;
  let restartH = defaultRestartH;

  const availableFromPreferred = usableBottomLogical - preferredBoardTop;
  if (availableFromPreferred < defaultBodyHeight) {
    // First reclaim the extra 0..8px buffer above boardMinTop if preferredBoardTop > boardMinTop
    boardY = boardMinTop;
    const available = usableBottomLogical - boardY;
    const deficit = defaultBodyHeight - available;

    if (deficit > 0) {
      // Gently compact non-board gaps and tray height before shrinking board cells
      const trayTrim = Math.min(18, Math.ceil(deficit * 0.35));
      const gapTrim = Math.min(8, Math.ceil(deficit * 0.2));
      const btnTrim = Math.min(4, Math.ceil(deficit * 0.1));
      trayH = defaultTrayH - trayTrim;
      gapBoardTray = Math.max(10, defaultGapBoardTray - Math.ceil(gapTrim * 0.5));
      gapTrayRestart = Math.max(8, defaultGapTrayRestart - Math.floor(gapTrim * 0.5));
      restartH = defaultRestartH - btnTrim;

      const remainingBody = available - (gapBoardTray + trayH + gapTrayRestart + restartH + restartShadowH);
      boardSize = Math.max(minBoardSize, Math.min(DEFAULT_BOARD_SIZE, Math.floor(remainingBody)));
    }
  }

  const boardPad = boardSize < 330 ? 8 : DEFAULT_BOARD_PAD;
  const cellGap = DEFAULT_CELL_GAP;
  const cellSize = (boardSize - boardPad * 2 - 7 * cellGap) / 8;
  const boardX = (DESIGN_W - boardSize) / 2;

  const trayY = boardY + boardSize + gapBoardTray;
  const slotCenterY = trayY + trayH / 2;
  const maxSlotH = Math.max(84, trayH - 14);
  const slotCenters = [
    { x: 76, y: slotCenterY },
    { x: 195, y: slotCenterY },
    { x: 314, y: slotCenterY },
  ];

  // Keep restart button comfortably anchored below tray while staying above bottom reserve / Banner Ad
  const naturalRestartY = trayY + trayH + gapTrayRestart;
  const maxRestartY = usableBottomLogical - restartH - restartShadowH;
  const extraSpace = Math.max(0, maxRestartY - naturalRestartY);
  const restartY = Math.min(
    maxRestartY,
    naturalRestartY + (activeBannerPx > 0 ? Math.min(6, Math.floor(extraSpace * 0.35)) : Math.min(20, Math.floor(extraSpace * 0.35))),
  );
  const restartBtn = { x: 125, y: restartY, w: 140, h: restartH };

  const hudRectsLogical = {
    settings: { x: 16, y: hudY, w: 36, h: HUD_HEIGHT },
    sound: { x: 58, y: hudY, w: 36, h: HUD_HEIGHT },
    bestPill: { x: 102, y: hudY, w: 114, h: HUD_HEIGHT },
    targetPill: { x: 224, y: hudY, w: 150, h: HUD_HEIGHT },
  };

  const toClientRect = (r) => ({
    left: offsetX + r.x * scale,
    top: offsetY + r.y * scale,
    right: offsetX + (r.x + r.w) * scale,
    bottom: offsetY + (r.y + r.h) * scale,
    width: r.w * scale,
    height: r.h * scale,
  });

  const hudRectsClient = {
    settings: toClientRect(hudRectsLogical.settings),
    sound: toClientRect(hudRectsLogical.sound),
    bestPill: toClientRect(hudRectsLogical.bestPill),
    targetPill: toClientRect(hudRectsLogical.targetPill),
  };

  const hudOverlapsCapsule = Object.values(hudRectsClient).some((rect) => rectsOverlap(rect, resolvedMenu));
  const gameClubOverlapsCapsule = rectsOverlap(gameClubRectClient, resolvedMenu);
  const gameClubOverlapsHud = Object.values(hudRectsClient).some((rect) => rectsOverlap(rect, gameClubRectClient));
  const restartClientRect = toClientRect(restartBtn);
  const bannerRectClient = activeBannerPx > 0
    ? {
        left: 0,
        right: safeW,
        top: safeH - activeBannerPx - bannerBottomMarginPx,
        bottom: safeH - bannerBottomMarginPx,
        width: safeW,
        height: activeBannerPx,
      }
    : null;
  const restartOverlapsBanner = bannerRectClient ? rectsOverlap(restartClientRect, bannerRectClient) : false;

  return {
    windowWidth: safeW,
    windowHeight: safeH,
    pixelRatio: clampedDpr,
    scale,
    offsetX,
    offsetY,
    safeBottomInsetPx,
    bannerBottomMarginPx,
    bannerHeightPx: activeBannerPx,
    usableBottomLogical,
    hudY,
    hudH: HUD_HEIGHT,
    scoreY,
    barY,
    barH,
    boardX,
    boardY,
    boardSize,
    boardPad,
    cellSize,
    cellGap,
    trayY,
    trayH,
    maxSlotW: 104,
    maxSlotH,
    slotCenters,
    restartBtn,
    hudRectsLogical,
    hudRectsClient,
    menuRectClient: resolvedMenu,
    gameClubRectClient,
    bannerRectClient,
    hudOverlapsCapsule,
    gameClubOverlapsCapsule,
    gameClubOverlapsHud,
    restartOverlapsBanner,
  };
}
