'use strict';

const STRINGS = require('../config/strings');

/**
 * 微信官方转发与朋友圈分享模块（v1.3.0 正式商业化接入）：
 * 1. 启动即点亮右上角 `···` 胶囊菜单中的「转发给朋友」与「分享到朋友圈」。
 * 2. 注册 `wx.onShareAppMessage`（好友转发）与 `wx.onShareTimeline`（朋友圈），
 *    动态结合当前最高分/关卡生成纯中文吸引人文案，并附带本地 5:4 分享封面图 `assets/share-card.jpg`。
 * 3. 提供主动拉起转发方法 `shareToFriend(context)`，用于过关与经典结算弹窗的「炫耀一下」按钮；
 *    非微信环境优雅降级并弹出纯中文轻提示，绝不抛错。
 */

const SHARE_IMAGE_URL = 'assets/share-card.jpg';
const SHARE_MENU_ITEMS = Object.freeze(['shareAppMessage', 'shareTimeline']);

function sanitizeNumber(n) {
  const v = Math.floor(Number(n) || 0);
  return v > 0 ? v : 0;
}

function buildShareTitle(context) {
  const ctx = context || {};
  const scene = ctx.scene || 'default';
  const score = sanitizeNumber(ctx.score);
  const bestScore = Math.max(score, sanitizeNumber(ctx.bestScore));
  const levelNum = sanitizeNumber(ctx.levelNum);
  const unlockedLevel = Math.max(levelNum, sanitizeNumber(ctx.unlockedLevel));

  if (scene === 'win' && levelNum > 0) {
    return STRINGS.shareWinTitle(levelNum, score);
  }
  if (scene === 'classic_fail' && score > 0) {
    return STRINGS.shareClassicScoreTitle(score);
  }
  if (bestScore >= 100) {
    return STRINGS.shareBestScoreTitle(bestScore);
  }
  if (unlockedLevel > 1) {
    return STRINGS.shareLevelTitle(unlockedLevel);
  }
  return STRINGS.SHARE_DEFAULT_TITLE;
}

function buildTimelineTitle(context) {
  const ctx = context || {};
  const bestScore = Math.max(sanitizeNumber(ctx.score), sanitizeNumber(ctx.bestScore));
  const unlockedLevel = Math.max(sanitizeNumber(ctx.levelNum), sanitizeNumber(ctx.unlockedLevel));

  if (bestScore >= 100) {
    return STRINGS.shareTimelineScoreTitle(bestScore);
  }
  if (unlockedLevel > 1) {
    return STRINGS.shareTimelineLevelTitle(unlockedLevel);
  }
  return STRINGS.SHARE_TIMELINE_DEFAULT_TITLE;
}

class ShareController {
  constructor(opts) {
    const o = opts || {};
    this._wx = o.wxApi !== undefined ? o.wxApi : (typeof wx !== 'undefined' ? wx : null);
    this._getContext = typeof o.getContext === 'function' ? o.getContext : () => ({});
    this._onFallbackToast = typeof o.onFallbackToast === 'function' ? o.onFallbackToast : null;
    this._imageUrl = o.imageUrl || SHARE_IMAGE_URL;
    this._initialized = false;
  }

  _resolveContext(overrideCtx) {
    let base = {};
    try {
      base = this._getContext() || {};
    } catch (_) {
      base = {};
    }
    return Object.assign({}, base, overrideCtx || {});
  }

  getAppMessagePayload(overrideCtx) {
    const ctx = this._resolveContext(overrideCtx);
    return {
      title: buildShareTitle(ctx),
      query: 'from=share',
      imageUrl: this._imageUrl,
    };
  }

  getTimelinePayload(overrideCtx) {
    const ctx = this._resolveContext(overrideCtx);
    return {
      title: buildTimelineTitle(ctx),
      query: 'from=timeline',
      imageUrl: this._imageUrl,
    };
  }

  init() {
    if (this._initialized) return true;
    this._initialized = true;
    const api = this._wx;
    if (!api) return false;

    try {
      if (typeof api.showShareMenu === 'function') {
        api.showShareMenu({
          withShareTicket: true,
          menus: SHARE_MENU_ITEMS.slice(),
        });
      }
    } catch (_) {
      // ignore in non-WeChat or restricted stub environments
    }

    try {
      if (typeof api.onShareAppMessage === 'function') {
        api.onShareAppMessage(() => this.getAppMessagePayload());
      }
    } catch (_) {
      // ignore
    }

    try {
      if (typeof api.onShareTimeline === 'function') {
        api.onShareTimeline(() => this.getTimelinePayload());
      }
    } catch (_) {
      // ignore
    }

    return true;
  }

  /**
   * 主动拉起微信好友转发面板；非微信环境优雅降级并弹出纯中文轻提示，绝不抛错
   */
  shareToFriend(context) {
    const payload = this.getAppMessagePayload(context);
    const api = this._wx;

    if (api && typeof api.shareAppMessage === 'function') {
      try {
        api.shareAppMessage(payload);
        return {
          shared: true,
          simulated: false,
          payload,
          toastText: '',
        };
      } catch (_) {
        // 微信转发异常时也优雅降级，不中断玩家流程
      }
    }

    // 非微信预览/浏览器环境：尽力静默写入剪贴板并弹纯中文轻提示
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        Promise.resolve(navigator.clipboard.writeText(payload.title)).catch(() => {});
      }
    } catch (_) {
      // ignore clipboard permissions
    }

    const toastText = STRINGS.SHARE_FALLBACK_TOAST;
    if (this._onFallbackToast) {
      try {
        this._onFallbackToast(toastText);
      } catch (_) {
        // ignore
      }
    }

    return {
      shared: false,
      simulated: true,
      payload,
      toastText,
    };
  }
}

let defaultShareController = null;

function initWeChatShare(opts) {
  defaultShareController = new ShareController(opts);
  defaultShareController.init();
  return defaultShareController;
}

function shareToFriend(context) {
  if (!defaultShareController) {
    defaultShareController = new ShareController();
  }
  return defaultShareController.shareToFriend(context);
}

module.exports = {
  ShareController,
  SHARE_IMAGE_URL,
  SHARE_MENU_ITEMS,
  buildShareTitle,
  buildTimelineTitle,
  initWeChatShare,
  shareToFriend,
};
