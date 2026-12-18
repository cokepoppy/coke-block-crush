import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  BASS_LINE,
  CHORDS,
  COMBO_SCALE,
  GAMECITY_AUDIO_SOURCE_SHA256,
  LEAD_MELODY,
  getAudioAudit,
} from '../wechat-minigame/src/audio.js';

const repo = new URL('../', import.meta.url).pathname;

test('Audio module matches GameCity #01 wx-audio.js constants verbatim and removes legacy WAV assets', () => {
  assert.equal(
    GAMECITY_AUDIO_SOURCE_SHA256,
    '12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f',
  );
  assert.deepEqual(CHORDS, [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 349.23],
  ]);
  assert.equal(BASS_LINE.length, 32);
  assert.equal(BASS_LINE[0], 130.81);
  assert.equal(BASS_LINE[31], 110.0);
  assert.equal(LEAD_MELODY.length, 32);
  assert.equal(LEAD_MELODY[0], 523.25);
  assert.equal(LEAD_MELODY[19], 1046.5);
  assert.deepEqual(COMBO_SCALE, [
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98,
  ]);

  const audit = getAudioAudit();
  assert.equal(audit.engine, 'gamecity-01-webaudio');
  assert.equal(audit.wavUsed, false);
  assert.equal(audit.bgmStepMs, 135);
  assert.equal(audit.referenceSha256, GAMECITY_AUDIO_SOURCE_SHA256);

  // Legacy v2 WAV directories must be gone
  assert.equal(existsSync(path.resolve(repo, 'wechat-minigame/assets/audio')), false);
  assert.equal(existsSync(path.resolve(repo, 'public/assets/audio')), false);
});
