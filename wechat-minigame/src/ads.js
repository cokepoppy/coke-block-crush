export function createRewardedAdPlayer(wxApi, adUnitId) {
  let ad = null;
  let createError = null;
  let pending = false;

  function getAd() {
    if (ad || createError) return ad;
    if (!adUnitId || typeof wxApi?.createRewardedVideoAd !== 'function') return null;
    try {
      ad = wxApi.createRewardedVideoAd({ adUnitId });
      if (!ad) createError = new Error('Rewarded video ad is unavailable.');
    } catch (error) {
      createError = error;
    }
    return ad;
  }

  return {
    isConfigured() {
      return Boolean(adUnitId && typeof wxApi?.createRewardedVideoAd === 'function');
    },
    isPending() {
      return pending;
    },
    async show() {
      if (pending) return false;
      const instance = getAd();
      if (!instance) return false;

      pending = true;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (completed) => {
          if (settled) return;
          settled = true;
          pending = false;
          instance.offClose?.(onClose);
          instance.offError?.(onError);
          resolve(Boolean(completed));
        };
        // Only { isEnded: true } grants reward; undefined, false, onError, or reject all resolve false.
        const onClose = (result) => finish(Boolean(result && result.isEnded === true));
        const onError = () => finish(false);

        instance.onClose?.(onClose);
        instance.onError?.(onError);
        Promise.resolve()
          .then(() => instance.show())
          .catch(() => Promise.resolve(instance.load()).then(() => instance.show()))
          .catch(() => finish(false));
      });
    },
  };
}

export function createInterstitialAdPlayer(wxApi, adUnitId, {
  startLevel = 3,
  cadence = 3,
  minCooldownMs = 90000,
} = {}) {
  let ad = null;
  let createError = null;
  let pending = false;
  let lastShownAt = -Infinity;

  function getAd() {
    if (ad || createError) return ad;
    if (!adUnitId || typeof wxApi?.createInterstitialAd !== 'function') return null;
    try {
      ad = wxApi.createInterstitialAd({ adUnitId });
      if (!ad) createError = new Error('Interstitial ad is unavailable.');
    } catch (error) {
      createError = error;
    }
    return ad;
  }

  return {
    isConfigured() {
      return Boolean(adUnitId && typeof wxApi?.createInterstitialAd === 'function');
    },
    shouldOfferAfterLevel(clearedLevel, now = Date.now()) {
      if (clearedLevel < startLevel) return false;
      if ((clearedLevel - startLevel) % Math.max(1, cadence) !== 0) return false;
      return now - lastShownAt >= minCooldownMs;
    },
    async showBetweenLevels(clearedLevel, now = Date.now()) {
      if (pending || !this.shouldOfferAfterLevel(clearedLevel, now)) return false;
      const instance = getAd();
      if (!instance) return false;
      pending = true;
      try {
        await instance.show();
        lastShownAt = now;
        return true;
      } catch {
        return false;
      } finally {
        pending = false;
      }
    },
  };
}
