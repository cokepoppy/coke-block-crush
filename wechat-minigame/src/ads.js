export function createRewardedAdPlayer(wxApi, adUnitId) {
  let ad = null;
  let createError = null;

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
    async show() {
      const instance = getAd();
      if (!instance) return false;

      return new Promise((resolve) => {
        let settled = false;
        const finish = (completed) => {
          if (settled) return;
          settled = true;
          instance.offClose?.(onClose);
          instance.offError?.(onError);
          resolve(completed);
        };
        const onClose = (result) => finish(Boolean(result?.isEnded));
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
