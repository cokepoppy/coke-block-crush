'use strict';

const { isWeChat } = require('./env');

/**
 * 生产级微信流量主广告适配器（v1.2.0 正式商业化配置）：
 * - 激励视频广告位（死局复活激励，30s）：adunit-bc30a4b0ccc799b1
 * - 插屏广告位（过关节奏插屏）：adunit-edd3608db43734cb
 * - Banner / 原生模板：刻意保持空字符串 ''，确保 8×8 棋盘与底部 3 块托盘 100% 干净防误触
 *
 * 生产安全契约：
 * 1. 激励视频单例复用 + 单一持久监听路由，绝不重复注册监听器导致重复发奖。
 * 2. 展示前自动暂停游戏音频，关闭或报错后自动恢复音频。
 * 3. 严格仅当 `!res || res.isEnded === true` 时才判定完成并放行复活清中央 4×4；
 *    中途取消（`res.isEnded === false`）或真实加载/展示报错（无填充/网络波动）严禁白嫖救盘。
 * 4. 插屏广告内置 >= 90 秒冷却防骚扰，绝不在拖拽/局中弹出；频控报错（2001/2002/2003/1004 等）静默吞掉不卡结算。
 */
const DEFAULT_AD_IDS = Object.freeze({
  rewardedVideo: 'adunit-bc30a4b0ccc799b1',
  interstitial: 'adunit-edd3608db43734cb',
  banner: '',
});

const INTERSTITIAL_COOLDOWN_MS = 90 * 1000;

class AdAdapter {
  constructor(customIds, opts) {
    const o = opts || {};
    this.adUnitIds = Object.assign({}, DEFAULT_AD_IDS, customIds || {});
    this.mockBehavior = 'complete'; // 'complete' | 'cancel' | 'error'
    this.mockInterstitialBehavior = 'show'; // 'show' | 'error'
    this.forceMock = !!o.forceMock;
    this.interstitialCooldownMs =
      typeof o.interstitialCooldownMs === 'number'
        ? Math.max(90 * 1000, o.interstitialCooldownMs)
        : INTERSTITIAL_COOLDOWN_MS;
    this._nowFn = typeof o.nowFn === 'function' ? o.nowFn : () => Date.now();
    this._onPauseAudio = typeof o.onPauseAudio === 'function' ? o.onPauseAudio : null;
    this._onResumeAudio = typeof o.onResumeAudio === 'function' ? o.onResumeAudio : null;

    this._rewardedAd = null;
    this._rewardedUnitId = '';
    this._rewardedShowing = false;
    this._pendingRewardSettler = null;

    this._interstitialAd = null;
    this._interstitialUnitId = '';
    this._lastInterstitialAt = -Infinity;

    this._bannerAd = null;
  }

  setAudioHooks(hooks) {
    const h = hooks || {};
    this._onPauseAudio = typeof h.onPauseAudio === 'function' ? h.onPauseAudio : null;
    this._onResumeAudio = typeof h.onResumeAudio === 'function' ? h.onResumeAudio : null;
  }

  setMockBehavior(behavior) {
    if (behavior === 'cancel' || behavior === 'error') {
      this.mockBehavior = behavior;
    } else {
      this.mockBehavior = 'complete';
    }
  }

  setMockInterstitialBehavior(behavior) {
    this.mockInterstitialBehavior = behavior === 'error' ? 'error' : 'show';
  }

  _pauseAudio() {
    if (this._onPauseAudio) {
      try { this._onPauseAudio(); } catch (_) {}
    }
  }

  _resumeAudio() {
    if (this._onResumeAudio) {
      try { this._onResumeAudio(); } catch (_) {}
    }
  }

  _ensureRewardedAd(unitId) {
    if (this._rewardedAd && this._rewardedUnitId === unitId) {
      return this._rewardedAd;
    }
    const ad = wx.createRewardedVideoAd({ adUnitId: unitId });
    this._rewardedAd = ad;
    this._rewardedUnitId = unitId;

    // 单例仅注册一次持久化 onClose / onError，杜绝重复回调
    if (ad && typeof ad.onClose === 'function') {
      ad.onClose((res) => {
        const settle = this._pendingRewardSettler;
        if (!settle) return;
        const completed = !res || res.isEnded === true;
        settle({
          rewarded: completed,
          simulated: false,
          reason: completed ? 'completed' : 'cancelled',
        });
      });
    }
    if (ad && typeof ad.onError === 'function') {
      ad.onError((err) => {
        const settle = this._pendingRewardSettler;
        if (!settle) return;
        settle({
          rewarded: false,
          simulated: false,
          reason: 'error',
          errCode: err && err.errCode !== undefined ? err.errCode : null,
        });
      });
    }
    return ad;
  }

  /**
   * 展示激励视频广告（用于死局复活）
   * @returns {Promise<{rewarded: boolean, simulated: boolean, reason: string, errCode?: number|null}>}
   */
  showRewardedVideo() {
    if (this._rewardedShowing) {
      return Promise.resolve({ rewarded: false, simulated: false, reason: 'busy' });
    }

    const unitId = this.adUnitIds.rewardedVideo;
    const useWeChatSdk =
      !this.forceMock &&
      isWeChat() &&
      !!unitId &&
      typeof wx.createRewardedVideoAd === 'function';

    if (useWeChatSdk) {
      this._rewardedShowing = true;
      this._pauseAudio();

      return new Promise((resolve) => {
        let settled = false;
        const settle = (result) => {
          if (settled) return;
          settled = true;
          this._pendingRewardSettler = null;
          this._rewardedShowing = false;
          this._resumeAudio();
          resolve(result);
        };
        this._pendingRewardSettler = settle;

        try {
          const ad = this._ensureRewardedAd(unitId);
          if (!ad || typeof ad.show !== 'function') {
            settle({ rewarded: false, simulated: false, reason: 'error', errCode: null });
            return;
          }
          const showRet = ad.show();
          if (showRet && typeof showRet.catch === 'function') {
            showRet.catch(() => {
              if (settled) return;
              if (typeof ad.load === 'function') {
                ad.load()
                  .then(() => ad.show())
                  .catch((err) => {
                    settle({
                      rewarded: false,
                      simulated: false,
                      reason: 'error',
                      errCode: err && err.errCode !== undefined ? err.errCode : null,
                    });
                  });
              } else {
                settle({ rewarded: false, simulated: false, reason: 'error', errCode: null });
              }
            });
          }
        } catch (_) {
          settle({ rewarded: false, simulated: false, reason: 'exception', errCode: null });
        }
      });
    }

    // 非微信环境或显式 E2E 模拟模式：严格覆盖完整观看 / 中途取消 / 加载失败三路径
    this._rewardedShowing = true;
    this._pauseAudio();
    return new Promise((resolve) => {
      const behavior = this.mockBehavior;
      this._rewardedShowing = false;
      this._resumeAudio();
      if (behavior === 'complete') {
        resolve({ rewarded: true, simulated: true, reason: 'mock_completed' });
      } else if (behavior === 'error') {
        resolve({ rewarded: false, simulated: true, reason: 'mock_error' });
      } else {
        resolve({ rewarded: false, simulated: true, reason: 'mock_cancelled' });
      }
    });
  }

  _ensureInterstitialAd(unitId) {
    if (this._interstitialAd && this._interstitialUnitId === unitId) {
      return this._interstitialAd;
    }
    const ad = wx.createInterstitialAd({ adUnitId: unitId });
    this._interstitialAd = ad;
    this._interstitialUnitId = unitId;
    if (ad && typeof ad.onError === 'function') {
      // 静默吞掉频控/无填充等微信常见错误码（2001/2002/2003/1004），绝不阻塞结算
      ad.onError(() => {});
    }
    return ad;
  }

  /**
   * 在自然节点展示插屏广告（内置 >= 90 秒冷却防骚扰，拖拽/局中绝不弹出）
   * @param {object} [opts] { isDragging?: boolean }
   * @returns {Promise<{shown: boolean, simulated: boolean, reason: string, errCode?: number|null}>}
   */
  showInterstitial(opts) {
    const o = opts || {};
    if (o.isDragging || this._rewardedShowing) {
      return Promise.resolve({ shown: false, simulated: !isWeChat(), reason: 'blocked_in_action' });
    }

    const unitId = this.adUnitIds.interstitial;
    if (!unitId) {
      return Promise.resolve({ shown: false, simulated: !isWeChat(), reason: 'no_unit_id' });
    }

    const now = this._nowFn();
    if (now - this._lastInterstitialAt < this.interstitialCooldownMs) {
      return Promise.resolve({ shown: false, simulated: !isWeChat(), reason: 'cooldown' });
    }

    const useWeChatSdk =
      !this.forceMock &&
      isWeChat() &&
      typeof wx.createInterstitialAd === 'function';

    if (useWeChatSdk) {
      try {
        const ad = this._ensureInterstitialAd(unitId);
        if (!ad || typeof ad.show !== 'function') {
          return Promise.resolve({ shown: false, simulated: false, reason: 'error' });
        }
        return Promise.resolve(ad.show()).then(
          () => {
            this._lastInterstitialAt = this._nowFn();
            return { shown: true, simulated: false, reason: 'shown' };
          },
          (err) => ({
            shown: false,
            simulated: false,
            reason: 'error',
            errCode: err && err.errCode !== undefined ? err.errCode : null,
          })
        );
      } catch (_) {
        return Promise.resolve({ shown: false, simulated: false, reason: 'exception' });
      }
    }

    // 非微信环境/模拟模式：记录冷却时间，便于单测与 E2E 完整验证插屏触发与 90 秒冷却
    if (this.mockInterstitialBehavior === 'error') {
      return Promise.resolve({ shown: false, simulated: true, reason: 'mock_error' });
    }
    this._lastInterstitialAt = now;
    return Promise.resolve({ shown: true, simulated: true, reason: 'mock_shown' });
  }

  /**
   * 展示或隐藏 Banner 广告（本版保持空字符串 ''，不挂底部条幅）
   */
  showBanner() {
    const unitId = this.adUnitIds.banner;
    if (!isWeChat() || !unitId || typeof wx.createBannerAd !== 'function') {
      return false;
    }
    try {
      if (!this._bannerAd) {
        const info = wx.getSystemInfoSync();
        this._bannerAd = wx.createBannerAd({
          adUnitId: unitId,
          style: {
            left: 0,
            top: info.windowHeight - 90,
            width: info.windowWidth,
          },
        });
      }
      this._bannerAd.show().catch(() => {});
      return true;
    } catch (_) {
      return false;
    }
  }

  hideBanner() {
    if (this._bannerAd && typeof this._bannerAd.hide === 'function') {
      try { this._bannerAd.hide(); } catch (_) {}
    }
  }
}

module.exports = {
  AdAdapter,
  DEFAULT_AD_IDS,
  INTERSTITIAL_COOLDOWN_MS,
};
