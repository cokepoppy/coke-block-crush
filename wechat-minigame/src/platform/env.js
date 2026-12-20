'use strict';

/**
 * 统一平台适配层：原生微信小游戏 (wx.*) 与浏览器/测试环境无缝兼容
 */
function isWeChat() {
  return typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
}

function getSystemMetrics(canvasWidth, canvasHeight) {
  let width = canvasWidth || 390;
  let height = canvasHeight || 844;
  let dpr = 2;
  let statusBarHeight = 44;
  let safeArea = { top: 44, bottom: height - 24, left: 0, right: width };
  let menuButton = null;

  if (isWeChat()) {
    try {
      const info = wx.getSystemInfoSync();
      width = info.windowWidth || width;
      height = info.windowHeight || height;
      dpr = Math.min(info.pixelRatio || 2, 3);
      statusBarHeight = info.statusBarHeight || 20;
      if (info.safeArea) {
        safeArea = {
          top: info.safeArea.top || statusBarHeight,
          bottom: info.safeArea.bottom || height,
          left: info.safeArea.left || 0,
          right: info.safeArea.right || width,
        };
      } else {
        safeArea = { top: statusBarHeight, bottom: height, left: 0, right: width };
      }
    } catch (_) {
      // ignore
    }
    try {
      if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
        const rect = wx.getMenuButtonBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0) {
          menuButton = {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          };
        }
      }
    } catch (_) {
      // ignore
    }
  } else if (typeof window !== 'undefined') {
    width = canvasWidth || window.innerWidth || 390;
    height = canvasHeight || window.innerHeight || 844;
    dpr = Math.min(window.devicePixelRatio || 2, 3);
    // 浏览器预览环境也模拟真实微信右上角胶囊安全区，便于三视口 0 遮挡自测
    statusBarHeight = height >= 800 ? 44 : 20;
    safeArea = {
      top: statusBarHeight,
      bottom: height >= 800 ? height - 24 : height,
      left: 0,
      right: width,
    };
    const capWidth = 87;
    const capHeight = 32;
    const capRight = width - 7;
    const capTop = statusBarHeight + 4;
    menuButton = {
      top: capTop,
      bottom: capTop + capHeight,
      left: capRight - capWidth,
      right: capRight,
      width: capWidth,
      height: capHeight,
    };
  } else {
    // Node 无头单测环境
    statusBarHeight = height >= 800 ? 44 : 20;
    safeArea = {
      top: statusBarHeight,
      bottom: height >= 800 ? height - 24 : height,
      left: 0,
      right: width,
    };
    const capWidth = 87;
    const capHeight = 32;
    const capRight = width - 7;
    const capTop = statusBarHeight + 4;
    menuButton = {
      top: capTop,
      bottom: capTop + capHeight,
      left: capRight - capWidth,
      right: capRight,
      width: capWidth,
      height: capHeight,
    };
  }

  if (!menuButton) {
    const capWidth = 87;
    const capHeight = 32;
    const capRight = width - 7;
    const capTop = statusBarHeight + 4;
    menuButton = {
      top: capTop,
      bottom: capTop + capHeight,
      left: capRight - capWidth,
      right: capRight,
      width: capWidth,
      height: capHeight,
    };
  }

  return {
    width,
    height,
    dpr,
    statusBarHeight,
    safeArea,
    menuButton,
  };
}

function getStorage(key, fallback) {
  try {
    if (isWeChat() && typeof wx.getStorageSync === 'function') {
      const val = wx.getStorageSync(key);
      return val === '' || val === undefined || val === null ? fallback : val;
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    }
  } catch (_) {
    // ignore
  }
  return fallback;
}

function setStorage(key, value) {
  try {
    if (isWeChat() && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, value);
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch (_) {
    // ignore
  }
}

function vibrateShort(type) {
  const tier = type === 'heavy' || type === 'medium' ? type : 'light';
  try {
    if (isWeChat() && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: tier });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(tier === 'heavy' ? 28 : (tier === 'medium' ? 18 : 10));
    }
  } catch (_) {
    // ignore
  }
}

function createMainCanvas(existingCanvas) {
  if (existingCanvas) return existingCanvas;
  if (isWeChat()) {
    return wx.createCanvas();
  }
  if (typeof document !== 'undefined') {
    const c = document.getElementById('game-canvas') || document.createElement('canvas');
    if (!c.parentNode) {
      c.id = 'game-canvas';
      document.body.appendChild(c);
    }
    return c;
  }
  return null;
}

function bindPointerEvents(canvas, handlers) {
  if (isWeChat()) {
    wx.onTouchStart((e) => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (t) handlers.onDown(t.clientX, t.clientY);
    });
    wx.onTouchMove((e) => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (t) handlers.onMove(t.clientX, t.clientY);
    });
    wx.onTouchEnd((e) => {
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
      if (t) handlers.onUp(t.clientX, t.clientY);
      else handlers.onUp(null, null);
    });
    wx.onTouchCancel(() => {
      handlers.onUp(null, null);
    });
    return;
  }

  if (!canvas || typeof canvas.addEventListener !== 'function') return;

  let isDown = false;
  const toLocal = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    isDown = true;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    const p = toLocal(e.clientX, e.clientY);
    handlers.onDown(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDown) return;
    e.preventDefault();
    const p = toLocal(e.clientX, e.clientY);
    handlers.onMove(p.x, p.y);
  });

  const endHandler = (e) => {
    if (!isDown) return;
    isDown = false;
    const p = toLocal(e.clientX, e.clientY);
    handlers.onUp(p.x, p.y);
  };

  canvas.addEventListener('pointerup', endHandler);
  canvas.addEventListener('pointercancel', endHandler);
}

module.exports = {
  isWeChat,
  getSystemMetrics,
  getStorage,
  setStorage,
  vibrateShort,
  createMainCanvas,
  bindPointerEvents,
};
