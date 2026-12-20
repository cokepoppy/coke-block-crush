'use strict';

/**
 * 微信官方游戏圈按钮控制器（wx.createGameClubButton）
 * - 首页左上角（与右上角微信胶囊对称的安全区位置，32×32 白色官方图标）挂载
 * - 进入冒险地图/对局、打开任意弹窗或触发 wx.onHide 时自动隐藏
 * - 返回首页且无弹窗或触发 wx.onShow 时自动恢复
 * - 非微信环境静默降级，0 报错
 */

function normalizeRect(rect) {
  const width = Math.max(24, Math.round(Number(rect && rect.w !== undefined ? rect.w : rect && rect.width) || 32));
  const height = Math.max(24, Math.round(Number(rect && rect.h !== undefined ? rect.h : rect && rect.height) || 32));
  const left = Math.max(0, Math.round(Number(rect && rect.x !== undefined ? rect.x : rect && rect.left) || 16));
  const top = Math.max(0, Math.round(Number(rect && rect.y !== undefined ? rect.y : rect && rect.top) || 48));
  return { left, top, width, height };
}

class GameClubController {
  constructor(opts) {
    const o = opts || {};
    this._wx = o.wxApi || (typeof wx !== 'undefined' ? wx : null);
    this._icon = o.icon || 'white';
    this._rect = normalizeRect(o.rect);
    this._button = null;
    this._visible = false;
    this._failed = false;
    this._destroyed = false;
    this._appHidden = false;
    this._lastShouldShow = false;
    this._boundOnHide = null;
    this._boundOnShow = null;

    this._bindLifecycle();
  }

  isSupported() {
    return !!(this._wx && typeof this._wx.createGameClubButton === 'function');
  }

  isVisible() {
    return !!(this._visible && this._button && !this._destroyed && !this._failed);
  }

  getRect() {
    return Object.assign({}, this._rect);
  }

  _bindLifecycle() {
    if (!this._wx) return;
    try {
      if (typeof this._wx.onHide === 'function') {
        this._boundOnHide = () => {
          this._appHidden = true;
          this.hide();
        };
        this._wx.onHide(this._boundOnHide);
      }
      if (typeof this._wx.onShow === 'function') {
        this._boundOnShow = () => {
          this._appHidden = false;
          if (this._lastShouldShow) {
            this.show();
          }
        };
        this._wx.onShow(this._boundOnShow);
      }
    } catch (_) {
      // ignore lifecycle bind failures in stub environments
    }
  }

  _applyStyle() {
    if (!this._button || !this._button.style) return;
    try {
      this._button.style.left = this._rect.left;
      this._button.style.top = this._rect.top;
      this._button.style.width = this._rect.width;
      this._button.style.height = this._rect.height;
    } catch (_) {
      // ignore
    }
  }

  _ensureButton() {
    if (this._destroyed || this._failed || !this.isSupported()) return null;
    if (this._button) return this._button;
    try {
      const btn = this._wx.createGameClubButton({
        icon: this._icon,
        style: Object.assign({}, this._rect),
      });
      if (!btn) {
        this._failed = true;
        return null;
      }
      this._button = btn;
      this._visible = true;
      return this._button;
    } catch (_) {
      this._failed = true;
      this._visible = false;
      return null;
    }
  }

  updatePosition(rect) {
    if (!rect) return;
    this._rect = normalizeRect(rect);
    this._applyStyle();
  }

  show() {
    if (this._destroyed || this._failed || this._appHidden) return false;
    const btn = this._ensureButton();
    if (!btn) return false;
    this._applyStyle();
    try {
      if (typeof btn.show === 'function') btn.show();
      this._visible = true;
      return true;
    } catch (_) {
      this._visible = false;
      return false;
    }
  }

  hide() {
    this._visible = false;
    if (!this._button || this._destroyed) return;
    try {
      if (typeof this._button.hide === 'function') this._button.hide();
    } catch (_) {
      // ignore
    }
  }

  syncVisibility(opts) {
    const o = opts || {};
    const isHome = !!o.isHome;
    const modalOpen = !!o.modalOpen;
    const appHidden = o.appHidden !== undefined ? !!o.appHidden : this._appHidden;
    this._appHidden = appHidden;
    const shouldShow = isHome && !modalOpen && !appHidden;
    this._lastShouldShow = isHome && !modalOpen;

    if (!shouldShow) {
      this.hide();
      return false;
    }
    return this.show();
  }

  destroy() {
    this._destroyed = true;
    this._visible = false;
    if (this._wx) {
      try {
        if (this._boundOnHide && typeof this._wx.offHide === 'function') {
          this._wx.offHide(this._boundOnHide);
        }
        if (this._boundOnShow && typeof this._wx.offShow === 'function') {
          this._wx.offShow(this._boundOnShow);
        }
      } catch (_) {}
    }
    if (this._button) {
      try {
        if (typeof this._button.destroy === 'function') this._button.destroy();
      } catch (_) {}
      this._button = null;
    }
  }
}

module.exports = {
  GameClubController,
  normalizeRect,
};
