'use strict';

const { BOARD_SIZE } = require('../engine/board');

/**
 * 响应式布局与微信右上角胶囊安全区计算器
 * 硬底线：所有页面顶部导航、设置按钮、标题、分数/宝石栏严格避开 menuButton 区域，
 * 在 390×844、375×667、360×800 三视口下 0 遮挡、0 重叠。
 */
function rectsOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function computeLayout(metrics) {
  const W = metrics.width;
  const H = metrics.height;
  const menu = metrics.menuButton;
  const safeBottom = metrics.safeArea ? metrics.safeArea.bottom : H;

  // 胶囊矩形（统一 x, y, w, h 表示）
  const capsuleRect = {
    x: menu.left,
    y: menu.top,
    w: menu.width,
    h: menu.height,
  };

  // 所有顶部交互控件严格位于胶囊底部之下至少 10px，彻底杜绝右上角遮挡
  const topBarY = Math.ceil(menu.bottom + 10);
  const topBtnSize = H <= 680 ? 36 : 40;

  const btnBack = { x: 16, y: topBarY, w: topBtnSize, h: topBtnSize };
  const btnSettings = { x: W - 16 - topBtnSize, y: topBarY, w: topBtnSize, h: topBtnSize };

  // 微信官方游戏圈按钮位置（首页左上角，与右上角微信胶囊对称的 32×32 安全区位置）
  const btnGameClub = {
    x: 16,
    y: Math.round(menu.top + Math.max(0, (menu.height - 32) / 2)),
    w: 32,
    h: 32,
  };

  // HUD 区域位于顶部导航栏正中或下方
  const hudCenterY = topBarY + topBtnSize / 2;
  const hudBottomY = topBarY + topBtnSize + (H <= 680 ? 22 : 34);

  // 底部 3 块托盘区域预留高度
  const bottomPad = Math.max(12, H - safeBottom + 8);
  const trayHeight = H <= 680 ? 114 : 138;
  const trayY = H - bottomPad - trayHeight;

  // 中央 8×8 棋盘自适应最大正方形
  const availH = trayY - hudBottomY - 16;
  const availW = W - 24;
  const rawBoard = Math.max(220, Math.min(availW, availH, 384));
  const cellSize = Math.floor(rawBoard / BOARD_SIZE);
  const boardSize = cellSize * BOARD_SIZE;
  const boardX = Math.floor((W - boardSize) / 2);
  const boardY = Math.floor(hudBottomY + (availH - boardSize) / 2);

  const boardRect = { x: boardX, y: boardY, w: boardSize, h: boardSize };

  // 3 个托盘槽位 + 底部全宽宽容触控抓握区（消除边缘与槽隙死区）
  const trayPadX = 14;
  const slotGap = 8;
  const slotW = Math.floor((W - trayPadX * 2 - slotGap * 2) / 3);
  const traySlots = [];
  for (let i = 0; i < 3; i++) {
    traySlots.push({
      x: trayPadX + i * (slotW + slotGap),
      y: trayY,
      w: slotW,
      h: trayHeight,
      cx: trayPadX + i * (slotW + slotGap) + slotW / 2,
      cy: trayY + trayHeight / 2,
    });
  }
  const trayDockRect = {
    x: 0,
    y: Math.max(boardY + boardSize + 4, trayY - 26),
    w: W,
    h: H - Math.max(boardY + boardSize + 4, trayY - 26),
  };

  // 主大厅按钮布局
  const homeBtnW = Math.min(260, W - 72);
  const homeBtnH = H <= 680 ? 58 : 66;
  const homeBtnX = Math.floor((W - homeBtnW) / 2);
  const homeLogoY = Math.max(topBarY + 100, Math.floor(H * 0.30));
  const btnAdventure = {
    x: homeBtnX,
    y: Math.floor(H * 0.56),
    w: homeBtnW,
    h: homeBtnH,
  };
  const btnClassic = {
    x: homeBtnX,
    y: btnAdventure.y + homeBtnH + 18,
    w: homeBtnW,
    h: homeBtnH,
  };

  // 冒险地图按钮布局（1..12 全 12 关两行胶囊清晰可选，三视口自适应 0 重叠）
  const mapStartW = Math.min(244, W - 76);
  const mapStartH = H <= 680 ? 50 : 56;
  const btnStartLevel = {
    x: Math.floor((W - mapStartW) / 2),
    y: H - bottomPad - mapStartH - (H <= 680 ? 10 : 16),
    w: mapStartW,
    h: mapStartH,
  };
  const pillW = Math.min(48, Math.floor((W - 56 - 5 * 7) / 6));
  const pillH = H <= 680 ? 25 : 28;
  const pillGapX = 7;
  const pillGapY = H <= 680 ? 6 : 7;
  const pillsRowW = pillW * 6 + pillGapX * 5;
  const pillsStartX = Math.floor((W - pillsRowW) / 2);
  const pillsBottomRowY = btnStartLevel.y - pillH - (H <= 680 ? 10 : 14);
  const pillsTopRowY = pillsBottomRowY - pillH - pillGapY;
  const levelPills = [];
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 6);
    const col = i % 6;
    levelPills.push({
      level: i + 1,
      x: pillsStartX + col * (pillW + pillGapX),
      y: row === 0 ? pillsTopRowY : pillsBottomRowY,
      w: pillW,
      h: pillH,
    });
  }

  // 莫奈英雄大画幅舞台（原画 ↔ 96 块轮廓拼图切换演出，严格避开胶囊与底部关卡胶囊）
  const mapToggleW = 82;
  const mapToggleH = 30;
  const btnMapToggle = {
    x: W - 16 - mapToggleW,
    y: topBarY + Math.floor((topBtnSize - mapToggleH) / 2),
    w: mapToggleW,
    h: mapToggleH,
  };
  const mapStageTop = hudCenterY + (H <= 680 ? 34 : 38);
  const mapStageBottom = pillsTopRowY - (H <= 680 ? 20 : 24);
  const mapHeroStage = {
    x: 16,
    y: mapStageTop,
    w: W - 32,
    h: Math.max(220, mapStageBottom - mapStageTop),
  };

  // 兼容旧版布局字段（供既有布局/安全区单测与紧凑视图复用）
  const mapZoneTop = hudCenterY + (H <= 680 ? 38 : 44);
  const mapZoneBottom = pillsTopRowY - (H <= 680 ? 22 : 28);
  const mapZoneH = Math.max(220, mapZoneBottom - mapZoneTop);
  const mapCardW = Math.min(322, W - 36);
  const mapCardX = Math.floor((W - mapCardW) / 2);
  const mapBubbleH = H <= 680 ? 36 : 42;
  const mapPuzzleH = H <= 680 ? 98 : 114;
  const mapGap1 = H <= 680 ? 8 : 12;
  const mapGap2 = H <= 680 ? 8 : 11;
  const maxPortraitR = Math.floor((mapZoneH - mapBubbleH - mapPuzzleH - mapGap1 - mapGap2) / 2);
  const mapPortraitRadius = Math.max(46, Math.min(88, Math.floor(W * 0.23), maxPortraitR));
  const mapGroupH = mapPortraitRadius * 2 + mapGap1 + mapBubbleH + mapGap2 + mapPuzzleH;
  const mapGroupStartY = Math.floor(mapZoneTop + Math.max(0, (mapZoneH - mapGroupH) / 2));
  const mapPortraitCenterY = mapGroupStartY + mapPortraitRadius;
  const mapBubbleRect = {
    x: mapCardX,
    y: mapPortraitCenterY + mapPortraitRadius + mapGap1,
    w: mapCardW,
    h: mapBubbleH,
  };
  const mapPuzzleCard = {
    x: mapCardX,
    y: mapBubbleRect.y + mapBubbleRect.h + mapGap2,
    w: mapCardW,
    h: mapPuzzleH,
  };

  // 死局倒计时复活按钮
  const reviveW = Math.min(240, W - 80);
  const btnRevive = {
    x: Math.floor((W - reviveW) / 2),
    y: boardY + Math.floor(boardSize * 0.62),
    w: reviveW,
    h: 54,
  };
  const btnSkip = {
    x: Math.floor((W - 140) / 2),
    y: btnRevive.y + 66,
    w: 140,
    h: 38,
  };

  // 失败 / 通关界面按钮
  const modalBtnW = Math.min(230, W - 84);
  const btnRetry = {
    x: Math.floor((W - modalBtnW) / 2),
    y: Math.floor(H * 0.60),
    w: modalBtnW,
    h: 58,
  };
  const btnSecondary = {
    x: Math.floor((W - 168) / 2),
    y: btnRetry.y + 74,
    w: 168,
    h: 44,
  };
  // 过关庆祝弹窗「炫耀一下」单排清爽按钮（位于「下一关」下方、连胜标语上方，三视口 0 重叠 0 超框）
  const winShareW = Math.min(204, modalBtnW);
  const btnWinShare = {
    x: Math.floor((W - winShareW) / 2),
    y: btnRetry.y + btnRetry.h + 14,
    w: winShareW,
    h: 46,
  };
  // 经典模式结算弹窗双键规范排布：左「炫耀一下」+ 右「返回大厅」
  const classicRowW = Math.min(264, W - 56);
  const classicGap = 12;
  const classicSubW = Math.floor((classicRowW - classicGap) / 2);
  const classicRowX = Math.floor((W - classicRowW) / 2);
  const btnClassicShare = {
    x: classicRowX,
    y: btnRetry.y + 74,
    w: classicSubW,
    h: 44,
  };
  const btnClassicHome = {
    x: classicRowX + classicSubW + classicGap,
    y: btnRetry.y + 74,
    w: classicSubW,
    h: 44,
  };

  // 设置弹窗布局（4 开关行：背景音乐 / 游戏音效 / 语音播报 / 震动反馈 + 操作按钮，0 溢出 0 重叠）
  const setW = Math.min(316, W - 40);
  const setH = 386;
  const setX = Math.floor((W - setW) / 2);
  const setY = Math.floor((H - setH) / 2);
  const settingsPanel = { x: setX, y: setY, w: setW, h: setH };
  const toggleW = 86;
  const toggleH = 34;
  const settingsToggles = {
    bgm: { x: setX + setW - toggleW - 22, y: setY + 62, w: toggleW, h: toggleH },
    sfx: { x: setX + setW - toggleW - 22, y: setY + 108, w: toggleW, h: toggleH },
    voice: { x: setX + setW - toggleW - 22, y: setY + 154, w: toggleW, h: toggleH },
    vibrate: { x: setX + setW - toggleW - 22, y: setY + 200, w: toggleW, h: toggleH },
  };
  const settingsBtnW = Math.floor((setW - 56) / 2);
  const settingsActions = {
    restart: { x: setX + 20, y: setY + 258, w: settingsBtnW, h: 44 },
    home: { x: setX + setW - 20 - settingsBtnW, y: setY + 258, w: settingsBtnW, h: 44 },
    close: { x: setX + 20, y: setY + 314, w: setW - 40, h: 44 },
  };

  return {
    width: W,
    height: H,
    dpr: metrics.dpr || 2,
    capsuleRect,
    topBarY,
    hudCenterY,
    hudBottomY,
    btnBack,
    btnSettings,
    btnGameClub,
    boardRect,
    cellSize,
    trayY,
    trayHeight,
    traySlots,
    trayDockRect,
    homeLogoY,
    btnAdventure,
    btnClassic,
    btnStartLevel,
    btnMapToggle,
    mapHeroStage,
    mapPortraitCenterY,
    mapPortraitRadius,
    mapBubbleRect,
    mapPuzzleCard,
    levelPills,
    btnRevive,
    btnSkip,
    btnRetry,
    btnSecondary,
    btnWinShare,
    btnClassicShare,
    btnClassicHome,
    settingsPanel,
    settingsToggles,
    settingsActions,
  };
}

/**
 * 返回顶部所有交互与 HUD 矩形，供自动化测试断言与微信右上角胶囊 0 遮挡
 */
function getTopSafeAreaCheckRects(layout) {
  return [
    { name: 'btnBack', rect: layout.btnBack },
    { name: 'btnSettings', rect: layout.btnSettings },
    {
      name: 'hudCenter',
      rect: {
        x: layout.btnBack.x + layout.btnBack.w + 8,
        y: layout.topBarY,
        w: layout.btnSettings.x - (layout.btnBack.x + layout.btnBack.w + 16),
        h: layout.btnBack.h + 18,
      },
    },
    { name: 'boardRect', rect: layout.boardRect },
  ];
}

function checkCapsuleSafe(layout) {
  const items = getTopSafeAreaCheckRects(layout);
  const violations = [];
  for (const item of items) {
    if (rectsOverlap(layout.capsuleRect, item.rect)) {
      violations.push(item.name);
    }
  }
  return {
    safe: violations.length === 0,
    violations,
    capsuleRect: layout.capsuleRect,
  };
}

function hitTest(rect, x, y) {
  if (!rect) return false;
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

module.exports = {
  computeLayout,
  checkCapsuleSafe,
  rectsOverlap,
  hitTest,
};
