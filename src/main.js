// Browser runtime entry: provides a minimal WeChat Mini Game API shim so the
// exact same pure-Canvas standalone Block Blast game runs in web dev/preview.

const root = document.getElementById('app') || document.body;
const canvas = document.createElement('canvas');
root.appendChild(canvas);

const listeners = {
  start: [],
  move: [],
  end: [],
  cancel: [],
  resize: [],
  hide: [],
  show: [],
};

function getViewport() {
  return {
    windowWidth: window.innerWidth || 390,
    windowHeight: window.innerHeight || 844,
    pixelRatio: window.devicePixelRatio || 1,
    safeArea: {
      top: 0,
      left: 0,
      right: window.innerWidth || 390,
      bottom: window.innerHeight || 844,
      width: window.innerWidth || 390,
      height: window.innerHeight || 844,
    },
  };
}

function createHtmlInnerAudioContext() {
  const audio = new Audio();
  audio.preload = 'auto';
  const ctxObj = {
    get src() { return audio.getAttribute('src') || ''; },
    set src(value) { audio.src = value; },
    get loop() { return audio.loop; },
    set loop(value) { audio.loop = Boolean(value); },
    get volume() { return audio.volume; },
    set volume(value) { audio.volume = Math.max(0, Math.min(1, Number(value) || 0)); },
    play: () => audio.play(),
    pause: () => audio.pause(),
    stop: () => {
      audio.pause();
      try { audio.currentTime = 0; } catch {}
    },
    destroy: () => {
      audio.pause();
      audio.src = '';
    },
    onPlay: (cb) => audio.addEventListener('play', cb),
    onPause: (cb) => audio.addEventListener('pause', cb),
    onStop: (cb) => audio.addEventListener('ended', cb),
    onError: (cb) => audio.addEventListener('error', cb),
  };
  return ctxObj;
}

if (typeof window.wx === 'undefined') {
  window.wx = {
    createCanvas: () => canvas,
    getSystemInfoSync: () => getViewport(),
    getWindowInfo: () => getViewport(),
    getStorageSync: (key) => {
      try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
    },
    setStorageSync: (key, value) => {
      try { window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch {}
    },
    createInnerAudioContext: createHtmlInnerAudioContext,
    onTouchStart: (cb) => listeners.start.push(cb),
    onTouchMove: (cb) => listeners.move.push(cb),
    onTouchEnd: (cb) => listeners.end.push(cb),
    onTouchCancel: (cb) => listeners.cancel.push(cb),
    onWindowResize: (cb) => listeners.resize.push(cb),
    onHide: (cb) => listeners.hide.push(cb),
    onShow: (cb) => listeners.show.push(cb),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  };
}

function asTouch(event) {
  const touch = { clientX: event.clientX, clientY: event.clientY };
  return { changedTouches: [touch], touches: [touch] };
}

canvas.addEventListener('pointerdown', (event) => {
  try { canvas.setPointerCapture(event.pointerId); } catch {}
  const payload = asTouch(event);
  for (const cb of listeners.start) cb(payload);
});
canvas.addEventListener('pointermove', (event) => {
  if (!event.buttons) return;
  const payload = asTouch(event);
  for (const cb of listeners.move) cb(payload);
});
canvas.addEventListener('pointerup', (event) => {
  const payload = asTouch(event);
  for (const cb of listeners.end) cb(payload);
});
window.addEventListener('pointercancel', () => {
  for (const cb of listeners.cancel) cb();
});
window.addEventListener('resize', () => {
  for (const cb of listeners.resize) cb();
});
document.addEventListener('visibilitychange', () => {
  const list = document.hidden ? listeners.hide : listeners.show;
  for (const cb of list) cb();
});

import('../wechat-minigame/src/game.js');
