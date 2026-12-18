// WeChat Mini Game built-in Game Club button controller (wx.createGameClubButton).
// Because GameClubButton is a native WeChat top-level overlay above the WebGL/2D canvas,
// callers MUST hide it whenever any in-game modal/overlay is shown and restore it afterward.

function normalizeRect(rect) {
  const width = Math.max(24, Math.round(Number(rect?.width) || 32));
  const height = Math.max(24, Math.round(Number(rect?.height) || 32));
  const left = Math.max(0, Math.round(Number(rect?.left) || 16));
  const top = Math.max(0, Math.round(Number(rect?.top) || 48));
  return { left, top, width, height };
}

export function createGameClubController(wxApi, {
  icon = 'white',
  rect = null,
} = {}) {
  let button = null;
  let visible = false;
  let failed = false;
  let destroyed = false;
  let currentRect = normalizeRect(rect);

  function isSupported() {
    return typeof wxApi?.createGameClubButton === 'function';
  }

  function applyStyle() {
    if (!button || !button.style) return;
    try {
      button.style.left = currentRect.left;
      button.style.top = currentRect.top;
      button.style.width = currentRect.width;
      button.style.height = currentRect.height;
    } catch {}
  }

  function ensureButton() {
    if (destroyed || failed || !isSupported()) return null;
    if (button) return button;
    try {
      const instance = wxApi.createGameClubButton({
        icon,
        style: { ...currentRect },
      });
      if (!instance) {
        failed = true;
        return null;
      }
      button = instance;
      visible = true;
      return button;
    } catch {
      failed = true;
      visible = false;
      return null;
    }
  }

  return {
    isSupported,
    isVisible() {
      return Boolean(visible && button && !destroyed && !failed);
    },
    hasFailed() {
      return failed;
    },
    getRect() {
      return { ...currentRect };
    },
    updatePosition(nextRect) {
      if (!nextRect) return;
      currentRect = normalizeRect(nextRect);
      applyStyle();
    },
    show() {
      if (destroyed || failed) return false;
      const instance = ensureButton();
      if (!instance) return false;
      applyStyle();
      try {
        instance.show?.();
        visible = true;
        return true;
      } catch {
        visible = false;
        return false;
      }
    },
    hide() {
      visible = false;
      if (!button || destroyed) return;
      try {
        button.hide?.();
      } catch {}
    },
    syncVisibility({ modalOpen = false, appHidden = false } = {}) {
      if (modalOpen || appHidden) {
        this.hide();
        return false;
      }
      return this.show();
    },
    destroy() {
      destroyed = true;
      visible = false;
      if (!button) return;
      try {
        button.destroy?.();
      } catch {}
      button = null;
    },
  };
}
