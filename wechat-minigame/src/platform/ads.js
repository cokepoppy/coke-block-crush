'use strict';

const { isWeChat } = require('./env');

/**
 * 安全空置广告适配器：
 * - 所有广告位 ID 默认留空 ""，开箱零报错、零外部依赖
 * - 生产填入真实 adUnitId 后自动接入微信激励视频 / 插屏 / Banner
 * - 开发与自动化测试环境支持模拟“完整观看”或“中途取消”，严格遵守取消不救盘原则
 */
const DEFAULT_AD_IDS = {
  rewardedVideo: '',
  interstitial: '',
  banner: '',
};

class AdAdapter {
  constructor(customIds) {
    this.adUnitIds = Object.assign({}, DEFAULT_AD_IDS, customIds || {});
    this.mockBehavior = 'complete'; // 'complete' | 'cancel'
    this._rewardedAd = null;
    this._interstitialAd = null;
    this._bannerAd = null;
  }

  setMockBehavior(behavior) {
    this.mockBehavior = behavior === 'cancel' ? 'cancel' : 'complete';
  }

  /**
   * 展示激励视频广告（用于死局复活）
   * @returns {Promise<{rewarded: boolean, simulated: boolean, reason: string}>}
   */
  showRewardedVideo() {
    const unitId = this.adUnitIds.rewardedVideo;
    if (isWeChat() && unitId && typeof wx.createRewardedVideoAd === 'function') {
      return new Promise((resolve) => {
        try {
          if (!this._rewardedAd) {
            this._rewardedAd = wx.createRewardedVideoAd({ adUnitId: unitId });
          }
          const ad = this._rewardedAd;
          const onClose = (res) => {
            ad.offClose(onClose);
            ad.offError(onError);
            const completed = !res || !!res.isEnded;
            resolve({
              rewarded: completed,
              simulated: false,
              reason: completed ? 'completed' : 'cancelled',
            });
          };
          const onError = () => {
            ad.offClose(onClose);
            ad.offError(onError);
            resolve({ rewarded: false, simulated: false, reason: 'error' });
          };
          ad.onClose(onClose);
          ad.onError(onError);
          ad.show().catch(() => {
            ad.load().then(() => ad.show()).catch(onError);
          });
        } catch (_) {
          resolve({ rewarded: false, simulated: false, reason: 'exception' });
        }
      });
    }

    // 空置 ID 或非真机环境：安全本地模拟回调
    return new Promise((resolve) => {
      const completed = this.mockBehavior === 'complete';
      resolve({
        rewarded: completed,
        simulated: true,
        reason: completed ? 'mock_completed' : 'mock_cancelled',
      });
    });
  }

  /**
   * 展示插屏广告（安全静默降级）
   */
  showInterstitial() {
    const unitId = this.adUnitIds.interstitial;
    if (isWeChat() && unitId && typeof wx.createInterstitialAd === 'function') {
      try {
        if (!this._interstitialAd) {
          this._interstitialAd = wx.createInterstitialAd({ adUnitId: unitId });
        }
        return this._interstitialAd.show().catch(() => {});
      } catch (_) {
        return Promise.resolve();
      }
    }
    return Promise.resolve();
  }

  /**
   * 展示或隐藏 Banner 广告（安全静默降级）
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
};
