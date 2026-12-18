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

export function createBannerAdPlayer(wxApi, adUnitId, layout = {}) {
  let ad = null;
  let createError = null;
  let visible = false;
  let failed = false;
  let destroyed = false;
  let currentSize = { width: 0, height: 0 };

  function readViewportFallback() {
    let winInfo = null;
    let sysInfo = null;
    try { winInfo = wxApi?.getWindowInfo?.(); } catch {}
    try { sysInfo = wxApi?.getSystemInfoSync?.(); } catch {}
    const windowWidth = winInfo?.windowWidth || sysInfo?.windowWidth || 390;
    const windowHeight = winInfo?.windowHeight || sysInfo?.windowHeight || 844;
    const safeArea = winInfo?.safeArea || sysInfo?.safeArea || null;
    const safeBottomInset = safeArea && Number.isFinite(safeArea.bottom)
      ? Math.max(0, windowHeight - safeArea.bottom)
      : 0;
    return { windowWidth, windowHeight, safeBottomInset };
  }

  const initialViewport = readViewportFallback();
  let currentLayout = {
    windowWidth: Number.isFinite(layout?.windowWidth) && layout.windowWidth > 0
      ? layout.windowWidth
      : initialViewport.windowWidth,
    windowHeight: Number.isFinite(layout?.windowHeight) && layout.windowHeight > 0
      ? layout.windowHeight
      : initialViewport.windowHeight,
    safeBottomInset: Number.isFinite(layout?.safeBottomInset)
      ? Math.max(0, layout.safeBottomInset)
      : initialViewport.safeBottomInset,
    adIntervals: Math.max(30, Number(layout?.adIntervals) || 30),
    onResize: typeof layout?.onResize === 'function' ? layout.onResize : null,
    onError: typeof layout?.onError === 'function' ? layout.onError : null,
  };

  function getBottomMargin() {
    return Math.min(Math.max(0, currentLayout.safeBottomInset || 0), 12);
  }

  function getTargetWidth() {
    // WeChat Banner Ad minimum width is 300px on standard viewports; keeping 300px
    // yields the most compact height while remaining centered at the bottom.
    return currentLayout.windowWidth < 300
      ? Math.max(1, Math.floor(currentLayout.windowWidth))
      : 300;
  }

  function computePosition(width, height) {
    const w = Number.isFinite(width) && width > 0 ? width : getTargetWidth();
    const h = Number.isFinite(height) && height > 0 ? height : 0;
    const left = Math.max(0, Math.round((currentLayout.windowWidth - w) / 2));
    const top = Math.max(0, Math.round(currentLayout.windowHeight - h - getBottomMargin()));
    return { left, top, width: w, height: h };
  }

  function syncStyle() {
    if (!ad || !ad.style) return;
    const pos = computePosition(currentSize.width || ad.style.width, currentSize.height || 86);
    ad.style.left = pos.left;
    ad.style.top = pos.top;
  }

  function notifyLayout(heightOverride) {
    const reportedHeight = typeof heightOverride === 'number'
      ? Math.max(0, heightOverride)
      : (visible ? currentSize.height : 0);
    const pos = computePosition(currentSize.width, reportedHeight);
    currentLayout.onResize?.({
      width: reportedHeight > 0 ? pos.width : 0,
      height: reportedHeight,
      left: pos.left,
      top: pos.top,
      visible,
    });
  }

  const handleResize = (size) => {
    if (destroyed) return;
    const width = Number.isFinite(size?.width) && size.width > 0 ? size.width : getTargetWidth();
    const height = Number.isFinite(size?.height) && size.height > 0 ? size.height : 0;
    currentSize = { width, height };
    syncStyle();
    notifyLayout();
  };

  const handleError = (error) => {
    if (destroyed) return;
    failed = true;
    visible = false;
    currentSize = { width: 0, height: 0 };
    try { currentLayout.onError?.(error); } catch {}
    notifyLayout(0);
  };

  function getAd() {
    if (destroyed || failed || createError) return null;
    if (ad) return ad;
    if (!adUnitId || typeof wxApi?.createBannerAd !== 'function') return null;
    try {
      const targetWidth = getTargetWidth();
      const initialPos = computePosition(targetWidth, 86);
      ad = wxApi.createBannerAd({
        adUnitId,
        adIntervals: currentLayout.adIntervals,
        style: {
          left: initialPos.left,
          top: initialPos.top,
          width: targetWidth,
        },
      });
      if (!ad) {
        createError = new Error('Banner ad is unavailable.');
        return null;
      }
      ad.onResize?.(handleResize);
      ad.onError?.(handleError);
    } catch (error) {
      createError = error;
      failed = true;
      try { currentLayout.onError?.(error); } catch {}
      return null;
    }
    return ad;
  }

  return {
    isConfigured() {
      return Boolean(adUnitId && typeof wxApi?.createBannerAd === 'function');
    },
    isVisible() {
      return Boolean(visible);
    },
    getSize() {
      return { ...currentSize };
    },
    getHeight() {
      return visible ? currentSize.height : 0;
    },
    updateLayout(nextLayout = {}) {
      if (Number.isFinite(nextLayout.windowWidth) && nextLayout.windowWidth > 0) {
        currentLayout.windowWidth = nextLayout.windowWidth;
      }
      if (Number.isFinite(nextLayout.windowHeight) && nextLayout.windowHeight > 0) {
        currentLayout.windowHeight = nextLayout.windowHeight;
      }
      if (Number.isFinite(nextLayout.safeBottomInset)) {
        currentLayout.safeBottomInset = Math.max(0, nextLayout.safeBottomInset);
      }
      if (typeof nextLayout.onResize === 'function') currentLayout.onResize = nextLayout.onResize;
      if (typeof nextLayout.onError === 'function') currentLayout.onError = nextLayout.onError;
      syncStyle();
    },
    async show() {
      if (destroyed || failed) return false;
      const instance = getAd();
      if (!instance) return false;
      try {
        syncStyle();
        await instance.show?.();
        if (destroyed || failed) return false;
        visible = true;
        if (currentSize.height > 0) notifyLayout();
        return true;
      } catch (error) {
        visible = false;
        failed = true;
        currentSize = { width: 0, height: 0 };
        try { currentLayout.onError?.(error); } catch {}
        notifyLayout(0);
        return false;
      }
    },
    hide() {
      const wasVisible = visible;
      visible = false;
      try { ad?.hide?.(); } catch {}
      if (wasVisible) notifyLayout(0);
    },
    destroy() {
      destroyed = true;
      const wasVisible = visible;
      visible = false;
      currentSize = { width: 0, height: 0 };
      try { ad?.offResize?.(handleResize); } catch {}
      try { ad?.offError?.(handleError); } catch {}
      try { ad?.destroy?.(); } catch {}
      ad = null;
      if (wasVisible) notifyLayout(0);
    },
  };
}
