'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

class MiniCDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.buf = Buffer.alloc(0);
  }

  connect() {
    return new Promise((resolve, reject) => {
      const u = new URL(this.wsUrl);
      const key = crypto.randomBytes(16).toString('base64');
      this.sock = net.createConnection({ host: u.hostname, port: Number(u.port) }, () => {
        const req = [
          `GET ${u.pathname}${u.search} HTTP/1.1`,
          `Host: ${u.host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '\r\n',
        ].join('\r\n');
        this.sock.write(req);
      });

      let upgraded = false;
      this.sock.on('data', (chunk) => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          upgraded = true;
          this.buf = this.buf.slice(idx + 4);
          resolve();
        }
        this._drainFrames();
      });
      this.sock.on('error', reject);
    });
  }

  _drainFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (this.buf.length < offset + len) return;
      const payload = this.buf.slice(offset, offset + len);
      this.buf = this.buf.slice(offset + len);
      const opcode = b0 & 0x0f;
      if (opcode === 1) {
        const msg = JSON.parse(payload.toString('utf8'));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        } else if (msg.method) {
          this.events.push(msg);
        }
      }
    }
  }

  send(method, params) {
    const id = ++this.id;
    const data = Buffer.from(JSON.stringify({ id, method, params: params || {} }));
    const mask = crypto.randomBytes(4);
    let header;
    if (data.length < 126) {
      header = Buffer.alloc(6);
      header[0] = 0x81;
      header[1] = 0x80 | data.length;
      mask.copy(header, 2);
    } else if (data.length < 65536) {
      header = Buffer.alloc(8);
      header[0] = 0x81;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(data.length, 2);
      mask.copy(header, 4);
    } else {
      header = Buffer.alloc(14);
      header[0] = 0x81;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(data.length), 2);
      mask.copy(header, 10);
    }
    const masked = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ mask[i % 4];
    this.sock.write(Buffer.concat([header, masked]));

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  close() {
    if (this.sock) this.sock.destroy();
  }
}

function collectModules(baseDir, relPrefix) {
  const out = {};
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(baseDir, e.name);
    const rel = relPrefix ? `${relPrefix}/${e.name}` : e.name;
    if (e.isDirectory()) {
      Object.assign(out, collectModules(full, rel));
    } else if (e.name.endsWith('.js')) {
      out[rel] = fs.readFileSync(full, 'utf8');
    }
  }
  return out;
}

function buildSelfContainedTestHtml() {
  const srcDir = path.resolve(__dirname, '..', 'wechat-minigame', 'src');
  const mods = collectModules(srcDir, 'wechat-minigame/src');
  const modsJson = JSON.stringify(mods).replace(/<\/script>/gi, '<\\/script>');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: #0d142c; }
  #game-canvas { display: block; width: 100vw; height: 100vh; }
  #wx-capsule-preview {
    position: fixed; pointer-events: none; border-radius: 16px;
    background: rgba(0, 0, 0, 0.30); border: 1px solid rgba(255, 255, 255, 0.35);
    display: flex; align-items: center; justify-content: space-evenly; z-index: 10;
  }
  #wx-capsule-preview span { width: 5px; height: 5px; border-radius: 50%; background: rgba(255,255,255,0.92); }
  #wx-capsule-preview .sep { width: 1px; height: 16px; border-radius: 0; background: rgba(255,255,255,0.35); }
  #wx-capsule-preview .ring { width: 14px; height: 14px; background: transparent; border: 2px solid rgba(255,255,255,0.92); }
</style>
</head>
<body>
  <canvas id="game-canvas"></canvas>
  <div id="wx-capsule-preview"><span></span><span></span><span></span><span class="sep"></span><span class="ring"></span></div>
  <script>
  (() => {
    window.__DRAWN_TEXTS__ = [];
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    const origStrokeText = CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...rest) {
      window.__DRAWN_TEXTS__.push(String(text));
      return origFillText.call(this, text, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function(text, ...rest) {
      window.__DRAWN_TEXTS__.push(String(text));
      return origStrokeText.call(this, text, ...rest);
    };

    const __MODS__ = ${modsJson};
    const __CACHE__ = {};
    function resolvePath(baseDir, req) {
      const parts = (baseDir + '/' + req).split('/');
      const stack = [];
      for (const p of parts) {
        if (!p || p === '.') continue;
        if (p === '..') stack.pop();
        else stack.push(p);
      }
      let full = stack.join('/');
      if (!full.endsWith('.js')) full += '.js';
      return full;
    }
    function loadModule(absPath) {
      if (__CACHE__[absPath]) return __CACHE__[absPath].exports;
      const code = __MODS__[absPath];
      if (!code) throw new Error('Missing module: ' + absPath);
      const mod = { exports: {} };
      __CACHE__[absPath] = mod;
      const dir = absPath.substring(0, absPath.lastIndexOf('/'));
      const localReq = (rel) => loadModule(resolvePath(dir, rel));
      new Function('require', 'module', 'exports', code)(localReq, mod, mod.exports);
      return mod.exports;
    }
    const { startGame } = loadModule('wechat-minigame/src/main.js');
    const game = startGame({
      canvas: document.getElementById('game-canvas'),
      width: window.innerWidth,
      height: window.innerHeight,
    });
    function syncCap() {
      const c = game.getMetrics().menuButton;
      const el = document.getElementById('wx-capsule-preview');
      el.style.left = c.left + 'px';
      el.style.top = c.top + 'px';
      el.style.width = c.width + 'px';
      el.style.height = c.height + 'px';
    }
    syncCap();
    window.__SYNC_CAP__ = syncCap;
  })();
  </script>
</body>
</html>`;
}

async function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runE2E() {
  const shotDir = process.env.E2E_SHOT_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

  const htmlContent = buildSelfContainedTestHtml();
  const dbgPort = 9222 + Math.floor(Math.random() * 400);
  const chromeBin = fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : '/usr/bin/google-chrome';
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    `--remote-debugging-port=${dbgPort}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    let target = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await httpGetJson(`http://127.0.0.1:${dbgPort}/json`);
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_) {}
      await wait(150);
    }
    assert.ok(target, 'Chromium CDP target failed to start');

    cdp = new MiniCDP(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    const tree = await cdp.send('Page.getFrameTree');
    const frameId = tree.frameTree.frame.id;

    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result ? r.result.value : undefined;
    };

    const screenshot = async (name) => {
      if (!shotDir) return;
      const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, `${name}.png`), Buffer.from(res.data, 'base64'));
    };

    const loadAtViewport = async (w, h) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await cdp.send('Page.setDocumentContent', { frameId, html: htmlContent });
      await wait(250);
    };

    // 1. 三大目标视口（390x844, 375x667, 360x800）实渲染 + 胶囊 0 遮挡 + 0 英文验证
    const viewports = [
      [390, 844],
      [375, 667],
      [360, 800],
    ];
    for (const [w, h] of viewports) {
      await loadAtViewport(w, h);
      const check = await evalJs(`(() => {
        const g = window.__GAME__;
        g.renderOnce();
        const l = g.getLayout();
        const cap = l.capsuleRect;
        const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        const englishTexts = (window.__DRAWN_TEXTS__ || []).filter((t) => /[A-Za-z]/.test(t));
        return {
          screen: g.state.screen,
          backOverlap: overlap(cap, l.btnBack),
          settingsOverlap: overlap(cap, l.btnSettings),
          boardOverlap: overlap(cap, l.boardRect),
          englishCount: englishTexts.length,
          englishSample: englishTexts.slice(0, 3),
          width: l.width,
          height: l.height,
        };
      })()`);

      assert.strictEqual(check.screen, 'HOME');
      assert.strictEqual(check.backOverlap, false, `${w}x${h} btnBack overlaps capsule`);
      assert.strictEqual(check.settingsOverlap, false, `${w}x${h} btnSettings overlaps capsule`);
      assert.strictEqual(check.boardOverlap, false, `${w}x${h} board overlaps capsule`);
      assert.strictEqual(check.englishCount, 0, `${w}x${h} drew English text: ${JSON.stringify(check.englishSample)}`);
      await screenshot(`01_home_${w}x${h}`);
      console.log(`  [PASS] Viewport ${w}x${h} rendered HOME cleanly with 0 capsule overlap & 0 English`);
    }

    // 2. 在 390x844 主视口下完整端到端流程 + v2 特效实渲染验证
    await loadAtViewport(390, 844);

    // 点击「冒险模式」进入地图
    await evalJs(`(() => {
      const g = window.__GAME__;
      const b = g.getLayout().btnAdventure;
      g.clickAt(b.x + b.w / 2, b.y + b.h / 2);
      g.renderOnce();
    })()`);
    await wait(80);
    assert.strictEqual(await evalJs('window.__GAME__.state.screen'), 'ADVENTURE_MAP');
    await screenshot('02_adventure_map');

    // 进入第 1 关实玩棋盘 + 触发拾起涟漪与落块消除波浪特效
    await evalJs(`(() => {
      const g = window.__GAME__;
      g.state.startAdventureLevel(1, true);
      const slot = g.getLayout().traySlots[0];
      g.fx.spawnPickupRipple(slot.cx, slot.cy, 'green');
      g.renderOnce();
    })()`);
    await wait(80);
    assert.strictEqual(await evalJs('window.__GAME__.state.screen'), 'PLAYING');
    await screenshot('03_level1_board');

    // 模拟 L2 蓝钻收集关 + Fever 红底热潮 + 十字波浪消除 + 宝石弧线飞行 + 里程碑飘带
    const fxCheck = await evalJs(`(() => {
      const g = window.__GAME__;
      g.state.startAdventureLevel(2, true);
      g.state.combo = 4;
      g.state.feverBlend = 1.0;
      const cells = [];
      for (let c = 0; c < 8; c++) cells.push({ r: 3, c, color: 'cyan', gem: c % 3 === 0 ? 'diamond' : null });
      g.fx.onPlacementResult({
        placedCells: [{ r: 3, c: 3 }],
        clearedRows: [3],
        clearedCols: [3],
        clearedCells: cells,
        linesCleared: 2,
        isAllClear: false,
        collectedGems: [{ r: 3, c: 0, gem: 'diamond' }, { r: 3, c: 3, gem: 'diamond' }],
      }, {
        layout: g.getLayout(),
        combo: 4,
        gainedScore: 148,
        pieceColor: 'cyan',
        targetGems: g.state.targetGems,
      });
      g.fx.spawnMilestoneRibbon('进度 80%！', g.getLayout(), 80);
      g.state.update(0.06, g.getLayout());
      g.renderOnce();
      return {
        particles: g.fx.particles.length,
        beams: g.fx.beams.length,
        flyingGems: g.fx.flyingGems.length,
      };
    })()`);
    assert.ok(fxCheck.particles <= 260, `Particle cap exceeded: ${fxCheck.particles}`);
    assert.ok(fxCheck.beams >= 2, 'Should render cross clear beams');
    assert.strictEqual(fxCheck.flyingGems, 2, 'Should render flying gems');
    await wait(80);
    await screenshot('04_level2_fever_v3fx');

    // 模拟死局倒计时 + 取消广告盘面不变 + 完整观看真实救盘
    const reviveCheck = await evalJs(`(async () => {
      const g = window.__GAME__;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) g.state.board.grid[r][c] = { color: 'purple', gem: null };
      }
      g.state.board.grid[0][0] = null;
      g.state.tray[0] = { id: 'dead_sq3', shape: { id: 'sq3', rows: 3, cols: 3, cells: [[0,0],[0,1],[0,2],[1,0],[1,1],[1,2],[2,0],[2,1],[2,2]] }, color: 'red', cellGems: {} };
      g.state.tray[1] = null;
      g.state.tray[2] = null;
      g.state._triggerDeadlock();
      g.renderOnce();
      const snapBefore = g.state.board.serialize();
      g.ads.setMockBehavior('cancel');
      const rCancel = await g.state.requestRevive(g.getLayout());
      const snapAfterCancel = g.state.board.serialize();
      return {
        revivedOnCancel: rCancel.revived,
        boardUnchanged: snapBefore === snapAfterCancel,
      };
    })()`);
    assert.strictEqual(reviveCheck.revivedOnCancel, false);
    assert.strictEqual(reviveCheck.boardUnchanged, true);
    await screenshot('05_deadlock_countdown');

    const rescueRes = await evalJs(`(async () => {
      const g = window.__GAME__;
      g.ads.setMockBehavior('complete');
      const rOk = await g.state.requestRevive(g.getLayout());
      g.renderOnce();
      return { revived: rOk.revived, screen: g.state.screen, hasMove: g.state.board.hasAnyLegalMove(g.state.tray) };
    })()`);
    assert.strictEqual(rescueRes.revived, true);
    assert.strictEqual(rescueRes.screen, 'PLAYING');
    assert.strictEqual(rescueRes.hasMove, true);

    // 模拟 L3 双宝石通关结算画面 + 打开设置弹窗检查 0 英文
    const finalCheck = await evalJs(`(() => {
      const g = window.__GAME__;
      g.state.startAdventureLevel(3, true);
      g.state.remainingGems = { diamond: 0, amber: 0 };
      g.state._triggerWin(g.getLayout());
      g.renderOnce();
      g.state.openSettings();
      g.state.update(0.15, g.getLayout());
      g.renderOnce();
      g.state.closeSettings();
      g.renderOnce();
      const englishTexts = (window.__DRAWN_TEXTS__ || []).filter((t) => /[A-Za-z]/.test(t));
      return {
        screen: g.state.screen,
        englishCount: englishTexts.length,
        englishSample: englishTexts.slice(0, 5),
      };
    })()`);
    await wait(80);
    assert.strictEqual(finalCheck.screen, 'WIN');
    assert.strictEqual(finalCheck.englishCount, 0, `Found English on Canvas: ${JSON.stringify(finalCheck.englishSample)}`);
    await screenshot('06_level3_win');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    assert.strictEqual(exceptions.length, 0, `Unexpected runtime exceptions: ${JSON.stringify(exceptions)}`);
    console.log('  [PASS] Full Chromium E2E flow passed with 0 runtime exceptions & 0 Canvas English letters');
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
  }
}

runE2E().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
