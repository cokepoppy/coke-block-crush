import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBannerAdPlayer,
  createInterstitialAdPlayer,
  createRewardedAdPlayer,
} from '../wechat-minigame/src/ads.js';
import {
  BANNER_AD_INTERVAL_SEC,
  BANNER_AD_UNIT_ID,
  INTERSTITIAL_AD_UNIT_ID,
  INTERSTITIAL_LEVEL_CADENCE,
  INTERSTITIAL_MIN_COOLDOWN_MS,
  INTERSTITIAL_START_LEVEL,
  REWARDED_VIDEO_AD_UNIT_ID,
} from '../wechat-minigame/src/ad-config.js';

function fakeAd() {
  const listeners = { close: new Set(), error: new Set() };
  return {
    listeners,
    onClose: (fn) => listeners.close.add(fn),
    offClose: (fn) => listeners.close.delete(fn),
    onError: (fn) => listeners.error.add(fn),
    offError: (fn) => listeners.error.delete(fn),
    show: async () => {},
    load: async () => {},
    close(result) { for (const fn of [...listeners.close]) fn(result); },
    error(error) { for (const fn of [...listeners.error]) fn(error); },
  };
}

test('default ad unit IDs remain intentionally blank in repository', () => {
  assert.equal(REWARDED_VIDEO_AD_UNIT_ID, '');
  assert.equal(INTERSTITIAL_AD_UNIT_ID, '');
  assert.equal(BANNER_AD_UNIT_ID, '');
  assert.ok(BANNER_AD_INTERVAL_SEC >= 30);
  assert.equal(INTERSTITIAL_START_LEVEL, 3);
  assert.equal(INTERSTITIAL_LEVEL_CADENCE, 3);
  assert.ok(INTERSTITIAL_MIN_COOLDOWN_MS >= 60000);
});

test('rewarded video is disabled without a configured placement ID', async () => {
  const player = createRewardedAdPlayer({ createRewardedVideoAd() { throw new Error('must not create'); } }, '');
  assert.equal(player.isConfigured(), false);
  assert.equal(await player.show(), false);
});

test('reward is granted only after the video is watched to completion', async () => {
  const ad = fakeAd();
  let createCalls = 0;
  const player = createRewardedAdPlayer({ createRewardedVideoAd: () => { createCalls += 1; return ad; } }, 'adunit-test');
  const result = player.show();
  ad.close({ isEnded: false });
  assert.equal(await result, false);
  assert.equal(ad.listeners.close.size, 0);
  assert.equal(createCalls, 1);
});

test('undefined close payload and onError both resolve false without granting reward', async () => {
  const ad = fakeAd();
  const player = createRewardedAdPlayer({ createRewardedVideoAd: () => ad }, 'adunit-test');
  const p1 = player.show();
  ad.close(undefined);
  assert.equal(await p1, false);

  const p2 = player.show();
  ad.error(new Error('network fail'));
  assert.equal(await p2, false);
});

test('re-entrant show calls while pending are rejected immediately', async () => {
  const ad = fakeAd();
  const player = createRewardedAdPlayer({ createRewardedVideoAd: () => ad }, 'adunit-test');
  const first = player.show();
  assert.equal(player.isPending(), true);
  assert.equal(await player.show(), false);
  ad.close({ isEnded: true });
  assert.equal(await first, true);
  assert.equal(player.isPending(), false);
});

test('completed playback resolves true and retries loading when initial show fails', async () => {
  const ad = fakeAd();
  let showCalls = 0;
  let loadCalls = 0;
  ad.show = async () => { showCalls += 1; if (showCalls === 1) throw new Error('not loaded'); };
  ad.load = async () => { loadCalls += 1; };
  const player = createRewardedAdPlayer({ createRewardedVideoAd: () => ad }, 'adunit-test');
  const result = player.show();
  await new Promise((resolve) => setImmediate(resolve));
  ad.close({ isEnded: true });
  assert.equal(await result, true);
  assert.equal(loadCalls, 1);
  assert.equal(showCalls, 2);
});

test('between-level interstitial respects observed startLevel=3, cadence=3, cooldown, and silent skip when blank', async () => {
  const unconfigured = createInterstitialAdPlayer(
    { createInterstitialAd() { throw new Error('must not create when blank'); } },
    '',
  );
  assert.equal(unconfigured.isConfigured(), false);
  assert.equal(await unconfigured.showBetweenLevels(3, 100000), false);

  let shows = 0;
  const player = createInterstitialAdPlayer(
    { createInterstitialAd: () => ({ show: async () => { shows += 1; } }) },
    'adunit-interstitial-test',
    { startLevel: 3, cadence: 3, minCooldownMs: 90000 },
  );
  assert.equal(player.isConfigured(), true);
  // L1 & L2 never trigger interstitial
  assert.equal(await player.showBetweenLevels(1, 100000), false);
  assert.equal(await player.showBetweenLevels(2, 200000), false);
  // L3 triggers at natural pause
  assert.equal(await player.showBetweenLevels(3, 300000), true);
  assert.equal(shows, 1);
  // L4 & L5 skip
  assert.equal(await player.showBetweenLevels(4, 400000), false);
  assert.equal(await player.showBetweenLevels(5, 500000), false);
  // L6 inside cooldown skips
  assert.equal(await player.showBetweenLevels(6, 350000), false);
  // L6 after cooldown triggers
  assert.equal(await player.showBetweenLevels(6, 400000), true);
  assert.equal(shows, 2);
});

test('banner ad is silent no-op when unconfigured, centers at bottom on onResize, and degrades silently on onError', async () => {
  const unconfigured = createBannerAdPlayer(
    { createBannerAd() { throw new Error('must not create banner when blank'); } },
    '',
    { windowWidth: 390, windowHeight: 844 },
  );
  assert.equal(unconfigured.isConfigured(), false);
  assert.equal(await unconfigured.show(), false);
  assert.equal(unconfigured.isVisible(), false);
  assert.equal(unconfigured.getHeight(), 0);
  unconfigured.hide();
  unconfigured.destroy();

  const resizeListeners = new Set();
  const errorListeners = new Set();
  let createdOpts = null;
  let showCalls = 0;
  let hideCalls = 0;
  let destroyCalls = 0;
  const fakeBanner = {
    style: { left: 0, top: 0, width: 300 },
    onResize: (fn) => resizeListeners.add(fn),
    offResize: (fn) => resizeListeners.delete(fn),
    onError: (fn) => errorListeners.add(fn),
    offError: (fn) => errorListeners.delete(fn),
    show: async () => { showCalls += 1; },
    hide: () => { hideCalls += 1; },
    destroy: () => { destroyCalls += 1; },
  };

  const layoutEvents = [];
  const errorEvents = [];
  const banner = createBannerAdPlayer(
    {
      createBannerAd: (opts) => {
        createdOpts = opts;
        fakeBanner.style = { ...opts.style };
        return fakeBanner;
      },
    },
    'adunit-banner-test',
    {
      windowWidth: 390,
      windowHeight: 844,
      safeBottomInset: 20,
      adIntervals: 30,
      onResize: (ev) => layoutEvents.push(ev),
      onError: (err) => errorEvents.push(err),
    },
  );

  assert.equal(banner.isConfigured(), true);
  assert.equal(await banner.show(), true);
  assert.equal(showCalls, 1);
  assert.equal(banner.isVisible(), true);
  assert.equal(createdOpts.adUnitId, 'adunit-banner-test');
  assert.equal(createdOpts.style.width, 300);
  assert.equal(createdOpts.style.left, 45); // centered: (390 - 300) / 2

  // Simulate WeChat reporting actual rendered banner dimensions
  for (const fn of resizeListeners) fn({ width: 300, height: 96 });
  assert.equal(fakeBanner.style.left, 45);
  assert.equal(fakeBanner.style.top, 844 - 96 - 12);
  assert.equal(banner.getHeight(), 96);
  assert.equal(layoutEvents.at(-1).height, 96);

  // Hide resets reported active height to 0 without throwing
  banner.hide();
  assert.equal(hideCalls, 1);
  assert.equal(banner.isVisible(), false);
  assert.equal(banner.getHeight(), 0);
  assert.equal(layoutEvents.at(-1).height, 0);

  // Re-show and trigger onError -> silent degradation and height reset to 0
  assert.equal(await banner.show(), true);
  for (const fn of errorListeners) fn({ errCode: 1004, errMsg: 'no suitable ad' });
  assert.equal(errorEvents.length, 1);
  assert.equal(banner.isVisible(), false);
  assert.equal(banner.getHeight(), 0);
  assert.equal(await banner.show(), false);

  banner.destroy();
  assert.equal(destroyCalls, 1);
  assert.equal(resizeListeners.size, 0);
  assert.equal(errorListeners.size, 0);
});
