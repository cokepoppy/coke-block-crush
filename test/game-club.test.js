import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameClubController } from '../wechat-minigame/src/game-club.js';

test('game club controller degrades silently when wx.createGameClubButton is unavailable', () => {
  const ctrl = createGameClubController({}, {
    icon: 'white',
    rect: { left: 16, top: 51, width: 32, height: 32 },
  });
  assert.equal(ctrl.isSupported(), false);
  assert.equal(ctrl.isVisible(), false);
  assert.equal(ctrl.show(), false);
  assert.equal(ctrl.syncVisibility({ modalOpen: false, appHidden: false }), false);
  ctrl.hide();
  ctrl.updatePosition({ left: 20, top: 60, width: 34, height: 34 });
  assert.deepEqual(ctrl.getRect(), { left: 20, top: 60, width: 34, height: 34 });
  ctrl.destroy();
  assert.equal(ctrl.isVisible(), false);
});

test('game club controller creates white icon button, hides during modals/onHide, and restores on close', () => {
  let createCalls = 0;
  let createdOpts = null;
  let showCalls = 0;
  let hideCalls = 0;
  let destroyCalls = 0;
  const fakeButton = {
    style: { left: 0, top: 0, width: 0, height: 0 },
    show() { showCalls += 1; },
    hide() { hideCalls += 1; },
    destroy() { destroyCalls += 1; },
  };
  const wxApi = {
    createGameClubButton(opts) {
      createCalls += 1;
      createdOpts = opts;
      fakeButton.style = { ...opts.style };
      return fakeButton;
    },
  };

  const ctrl = createGameClubController(wxApi, {
    icon: 'white',
    rect: { left: 16, top: 51, width: 32, height: 32 },
  });
  assert.equal(ctrl.isSupported(), true);

  // Initial main screen show
  assert.equal(ctrl.syncVisibility({ modalOpen: false, appHidden: false }), true);
  assert.equal(createCalls, 1);
  assert.equal(createdOpts.icon, 'white');
  assert.deepEqual(createdOpts.style, { left: 16, top: 51, width: 32, height: 32 });
  assert.equal(ctrl.isVisible(), true);
  assert.equal(showCalls, 1);

  // Opening settings / lost / won / sim_ad modal hides native overlay
  assert.equal(ctrl.syncVisibility({ modalOpen: true, appHidden: false }), false);
  assert.equal(ctrl.isVisible(), false);
  assert.equal(hideCalls, 1);

  // Closing modal restores button
  assert.equal(ctrl.syncVisibility({ modalOpen: false, appHidden: false }), true);
  assert.equal(ctrl.isVisible(), true);
  assert.equal(showCalls, 2);

  // App backgrounding hides button; foregrounding while modal open keeps it hidden
  ctrl.syncVisibility({ modalOpen: false, appHidden: true });
  assert.equal(ctrl.isVisible(), false);
  assert.equal(hideCalls, 2);
  ctrl.syncVisibility({ modalOpen: true, appHidden: false });
  assert.equal(ctrl.isVisible(), false);
  assert.equal(showCalls, 2);

  // Window resize repositions button cleanly
  ctrl.updatePosition({ left: 18, top: 59, width: 32, height: 32 });
  assert.deepEqual(fakeButton.style, { left: 18, top: 59, width: 32, height: 32 });

  // Cleanup
  ctrl.destroy();
  assert.equal(destroyCalls, 1);
  assert.equal(ctrl.isVisible(), false);
  assert.equal(ctrl.show(), false);
});

test('game club controller handles createGameClubButton throwing or returning null safely', () => {
  let attempts = 0;
  const throwingCtrl = createGameClubController({
    createGameClubButton() {
      attempts += 1;
      throw new Error('unsupported platform');
    },
  });
  assert.equal(throwingCtrl.show(), false);
  assert.equal(throwingCtrl.hasFailed(), true);
  assert.equal(throwingCtrl.isVisible(), false);
  // Does not spam retries after failure
  assert.equal(throwingCtrl.show(), false);
  assert.equal(attempts, 1);
  throwingCtrl.hide();
  throwingCtrl.destroy();

  const nullCtrl = createGameClubController({
    createGameClubButton: () => null,
  });
  assert.equal(nullCtrl.show(), false);
  assert.equal(nullCtrl.hasFailed(), true);
  assert.equal(nullCtrl.isVisible(), false);
});
