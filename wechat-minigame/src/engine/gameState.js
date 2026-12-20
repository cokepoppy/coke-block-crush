'use strict';

const { Board } = require('./board');
const { dealRack } = require('./dealer');
const { LEVELS, CHAR_TO_CELL, getLevelConfig } = require('../config/levels');
const STRINGS = require('../config/strings');
const { getStorage, setStorage, vibrateShort } = require('../platform/env');

const STORAGE_KEY = 'wx_block_blast_v1_save';

const SCREENS = {
  HOME: 'HOME',
  ADVENTURE_MAP: 'ADVENTURE_MAP',
  TRANSITION: 'TRANSITION',
  PLAYING: 'PLAYING',
  DEADLOCK_COUNTDOWN: 'DEADLOCK_COUNTDOWN',
  FAIL: 'FAIL',
  WIN: 'WIN',
};

/**
 * R6 D3 托盘抓起 Q 弹缩放曲线（0.58 -> 1.04 -> 1.00，带可消磁吸微浮 1.02）
 */
function evalPickupSpringScale(elapsedSec, willClear) {
  const t = Math.max(0, elapsedSec || 0);
  const settle = willClear ? 1.02 : 1.0;
  if (t < 0.085) {
    const k = t / 0.085;
    const easeOut = 1 - Math.pow(1 - k, 3);
    return 0.58 + easeOut * (1.04 - 0.58);
  }
  if (t < 0.165) {
    const k = (t - 0.085) / 0.080;
    return 1.04 - Math.sin(k * Math.PI * 0.5) * (1.04 - settle);
  }
  return settle;
}

class GameState {
  constructor(opts) {
    this.sound = opts && opts.sound ? opts.sound : null;
    this.ads = opts && opts.ads ? opts.ads : null;
    this.fx = opts && opts.fx ? opts.fx : null;
    this.rng = opts && opts.rng ? opts.rng : Math.random;

    if (this.fx && this.sound && !this.fx.onGemHit) {
      this.fx.onGemHit = (_gem, orderIdx) => {
        if (this.sound && typeof this.sound.playGemHit === 'function') {
          this.sound.playGemHit(orderIdx);
        }
      };
    }

    const saved = getStorage(STORAGE_KEY, null) || {};
    this.unlockedLevel = Math.max(1, saved.unlockedLevel || 1);
    this.winStreak = saved.winStreak || 0;
    this.bestClassicScore = saved.bestClassicScore || 0;
    // 一次性老存档迁移：老手机已保存 bgmEnabled: true，升级后默认关闭防背景音干扰（保留设置面板手动开启）
    const bgmMigrated = saved.bgmDefaultOffMigrated === true;
    this.bgmDefaultOffMigrated = true;
    this.bgmEnabled = bgmMigrated ? (saved.bgmEnabled === true) : false;
    this.sfxEnabled = saved.sfxEnabled !== undefined ? !!saved.sfxEnabled : true;
    this.voiceEnabled = saved.voiceEnabled === true; // 默认关闭；老版本存档缺省也默认关闭
    this.vibrateEnabled = saved.vibrateEnabled !== undefined ? !!saved.vibrateEnabled : true;
    if (!bgmMigrated && saved.bgmEnabled === true) {
      this.saveProgress();
    }

    if (this.sound) {
      this.sound.setBgmEnabled(this.bgmEnabled);
      this.sound.setSfxEnabled(this.sfxEnabled);
      if (typeof this.sound.setVoiceEnabled === 'function') {
        this.sound.setVoiceEnabled(this.voiceEnabled);
      }
      this.sound.setVibrateEnabled(this.vibrateEnabled);
    }

    this.screen = SCREENS.HOME;
    this.settingsOpen = false;
    this.settingsAnim = 0;
    this.screenAnim = 1;
    this.pressedBtn = null;
    this.playMode = 'adventure'; // 'adventure' | 'classic'
    this.currentLevelNum = this.unlockedLevel;
    this.levelConfig = getLevelConfig(this.currentLevelNum);

    this.board = new Board();
    this.tray = [null, null, null];
    this.rackIndex = 0;
    this.clearedInCurrentRack = false;

    this.score = 0;
    this.displayScore = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.feverBlend = 0; // 0 = 靛蓝常规, 1 = 猩红热潮暴走

    // 冒险大地图「莫奈大画幅原画 ↔ 96 块轮廓拼图」演出状态
    this.mapIntroTimer = 0;
    this.mapViewMode = 'auto'; // 'auto' | 'portrait' | 'puzzle'
    this.mapMorphT = 0; // 0 = 原画+气泡, 1 = 96 块轮廓拼图

    this.targetGems = {};
    this.remainingGems = {};
    this.milestonesTriggered = { 25: false, 50: false, 75: false, 80: false };
    this._pendingEntryBanner = false;

    this.revivedThisRun = false;
    this.deadlockTimer = 5.0;
    this.adPending = false;
    this.toastTimer = 0;
    this.toastText = '';

    // 爱心过场转场状态
    this.transitionTimer = 0;
    this.transitionDuration = 0.65;
    this.transitionTarget = null;

    // 拖拽状态（含平滑跟随坐标、R6 Q 弹抓起缩放 0.58->1.04->1.00 与悬空高度投影）
    this.drag = {
      active: false,
      slotIndex: -1,
      piece: null,
      pointerX: 0,
      pointerY: 0,
      visualX: 0,
      visualY: 0,
      scale: 1,
      pickupTimer: 0,
      elevation: 0,
      snapLockPulse: 0,
      liftY: 76,
      preview: null,
      snapR: -1,
      snapC: -1,
    };
  }

  saveProgress() {
    setStorage(STORAGE_KEY, {
      unlockedLevel: this.unlockedLevel,
      winStreak: this.winStreak,
      bestClassicScore: this.bestClassicScore,
      bgmEnabled: this.bgmEnabled,
      bgmDefaultOffMigrated: true,
      sfxEnabled: this.sfxEnabled,
      voiceEnabled: this.voiceEnabled,
      vibrateEnabled: this.vibrateEnabled,
    });
  }

  showToast(text) {
    this.toastText = text;
    this.toastTimer = 2.0;
  }

  openSettings() {
    this.settingsOpen = true;
    this.settingsAnim = 0;
  }

  closeSettings() {
    this.settingsOpen = false;
    this.settingsAnim = 0;
  }

  goHome() {
    this.settingsOpen = false;
    this.drag.active = false;
    this.screen = SCREENS.HOME;
    this.screenAnim = 0;
    if (this.fx) this.fx.clearTransient();
  }

  openAdventureMap() {
    this.settingsOpen = false;
    this.drag.active = false;
    this.currentLevelNum = this.unlockedLevel;
    this.screen = SCREENS.ADVENTURE_MAP;
    this.screenAnim = 0;
    this.mapIntroTimer = 0;
    this.mapViewMode = 'auto';
    this.mapMorphT = 0;
  }

  toggleMapViewMode() {
    const showingPuzzle = this.mapMorphT >= 0.5;
    this.mapViewMode = showingPuzzle ? 'portrait' : 'puzzle';
    return this.mapViewMode;
  }

  selectAdventureLevel(levelNum) {
    const clamped = Math.max(1, Math.min(this.unlockedLevel, levelNum));
    this.currentLevelNum = clamped;
  }

  startAdventureLevel(levelNum, skipTransition) {
    this.playMode = 'adventure';
    this.currentLevelNum = levelNum || this.currentLevelNum || 1;
    this.levelConfig = getLevelConfig(this.currentLevelNum);
    this._initRunState();
    if (skipTransition) {
      this.screen = SCREENS.PLAYING;
    } else {
      this.transitionTimer = 0;
      this.transitionTarget = SCREENS.PLAYING;
      this.screen = SCREENS.TRANSITION;
    }
  }

  startClassicMode(skipTransition) {
    this.playMode = 'classic';
    this.levelConfig = {
      id: 0,
      chapter: 0,
      mode: 'classic',
      targetScore: 0,
      gems: {},
      assistLevel: 'balanced',
      gemDropRate: 0,
      preset: null,
    };
    this._initRunState();
    if (skipTransition) {
      this.screen = SCREENS.PLAYING;
    } else {
      this.transitionTimer = 0;
      this.transitionTarget = SCREENS.PLAYING;
      this.screen = SCREENS.TRANSITION;
    }
  }

  restartCurrentRun() {
    this.settingsOpen = false;
    if (this.playMode === 'classic') {
      this.startClassicMode(true);
    } else {
      this.startAdventureLevel(this.currentLevelNum, true);
    }
  }

  _initRunState() {
    this.settingsOpen = false;
    this.drag.active = false;
    this.board.clearAll();
    if (this.levelConfig.preset) {
      this.board.loadPreset(this.levelConfig.preset, CHAR_TO_CELL);
    }

    this.score = 0;
    this.displayScore = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.feverBlend = 0;
    this.rackIndex = 0;
    this.clearedInCurrentRack = false;
    this.revivedThisRun = false;
    this.deadlockTimer = 5.0;
    this.adPending = false;
    this.milestonesTriggered = { 25: false, 50: false, 75: false, 80: false };
    this._pendingEntryBanner = this.playMode === 'adventure';

    this.targetGems = Object.assign({}, this.levelConfig.gems || {});
    this.remainingGems = Object.assign({}, this.levelConfig.gems || {});

    if (this.fx) this.fx.clearTransient();
    this._dealNextRack(false);
  }

  _dealNextRack(isRescue) {
    const dealCtx = {
      mode: this.playMode === 'classic' ? 'classic' : this.levelConfig.mode,
      assistLevel: this.levelConfig.assistLevel,
      rackIndex: this.rackIndex,
      score: this.score,
      remainingGems: this.remainingGems,
      gemDropRate: this.levelConfig.gemDropRate || 0,
      isRescue: !!isRescue,
    };
    const dealt = dealRack(this.board, dealCtx, this.rng);
    this.tray = dealt.rack;
    this.rackIndex++;
    this.clearedInCurrentRack = false;
    if (this.fx && typeof this.fx.triggerTrayDeal === 'function') {
      this.fx.triggerTrayDeal();
    }
    return dealt;
  }

  getProgressRatio() {
    if (this.playMode === 'classic') return 0;
    if (this.levelConfig.mode === 'score') {
      return Math.min(1, this.score / Math.max(1, this.levelConfig.targetScore));
    }
    const keys = Object.keys(this.targetGems);
    if (keys.length === 0) return 0;
    let total = 0;
    let rem = 0;
    for (const k of keys) {
      total += this.targetGems[k];
      rem += Math.max(0, this.remainingGems[k] || 0);
    }
    return total > 0 ? Math.min(1, (total - rem) / total) : 0;
  }

  isLevelWon() {
    if (this.playMode === 'classic') return false;
    if (this.levelConfig.mode === 'score') {
      return this.score >= this.levelConfig.targetScore;
    }
    const keys = Object.keys(this.targetGems);
    if (keys.length === 0) return false;
    return keys.every((k) => (this.remainingGems[k] || 0) <= 0);
  }

  /**
   * 尝试将托盘第 slotIndex 个方块摆放到棋盘 (row, col)
   */
  placePiece(slotIndex, row, col, layout) {
    if (this.screen !== SCREENS.PLAYING) return null;
    const piece = this.tray[slotIndex];
    if (!piece) return null;

    const result = this.board.applyPlacement(piece, row, col);
    if (!result) return null;

    this.tray[slotIndex] = null;
    this.drag.active = false;
    this.drag.piece = null;
    this.drag.slotIndex = -1;
    this.drag.preview = null;

    // 基础落子分
    let gainedScore = result.placedCells.length * 4;

    if (result.linesCleared > 0) {
      this.clearedInCurrentRack = true;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const lineBonus = result.linesCleared * result.linesCleared * 18;
      const comboMult = 1 + Math.min(this.combo - 1, 8) * 0.35;
      gainedScore += Math.round(lineBonus * comboMult);
      if (result.isAllClear) {
        gainedScore += 300;
      }

      // 扣除已收集宝石
      for (const g of result.collectedGems) {
        if (this.remainingGems[g.gem] !== undefined && this.remainingGems[g.gem] > 0) {
          this.remainingGems[g.gem] = Math.max(0, this.remainingGems[g.gem] - 1);
        }
      }

      if (this.sound) {
        const isCross = result.clearedRows.length > 0 && result.clearedCols.length > 0;
        this.sound.playClear(result.linesCleared, this.combo, isCross, result.isAllClear);
        if (result.isAllClear) this.sound.playAllClear();
        result.collectedGems.forEach((_, idx) => this.sound.playGemCollect(idx));
      }
      if (this.vibrateEnabled) {
        vibrateShort(result.linesCleared >= 2 || result.isAllClear ? 'heavy' : 'medium');
      }
    } else {
      if (this.sound) this.sound.playPlace(result.placedCells ? result.placedCells.length : 4);
      if (this.vibrateEnabled) vibrateShort('light');
    }

    this.score += gainedScore;
    if (this.playMode === 'classic' && this.score > this.bestClassicScore) {
      this.bestClassicScore = this.score;
      this.saveProgress();
    }

    // 触发视觉特效（果冻回弹、激光顿帧、波浪级联消除、连击飘字、宝石弧线飞行、里程碑飘带）
    if (this.fx && layout) {
      this.fx.onPlacementResult(result, {
        combo: this.combo,
        gainedScore,
        pieceColor: piece.color,
        layout,
        targetGems: this.targetGems,
      });
    }

    // 里程碑飘带检查（25% / 50% / 80%）
    this._checkMilestones(layout);

    // 1. 优先检查通关
    if (this.isLevelWon()) {
      this._triggerWin(layout);
      return Object.assign({ gainedScore, won: true }, result);
    }

    // 2. 若 3 块全用完，发下一轮 3 块（触发错峰 60ms 弹入）
    const allUsed = this.tray.every((p) => p === null);
    if (allUsed) {
      if (!this.clearedInCurrentRack) {
        this.combo = 0;
      }
      this._dealNextRack(false);
    }

    // 3. 死局检测
    if (!this.board.hasAnyLegalMove(this.tray)) {
      this._triggerDeadlock();
    }

    return Object.assign({ gainedScore, won: false }, result);
  }

  _checkMilestones(layout) {
    if (this.playMode === 'classic') return;
    const ratio = this.getProgressRatio();
    const thresholds = this.levelConfig.mode === 'gem' ? [25, 50, 75] : [25, 50, 75];
    for (const pct of thresholds) {
      if (!this.milestonesTriggered[pct] && ratio >= pct / 100 && ratio < 1) {
        this.milestonesTriggered[pct] = true;
        if (this.sound) this.sound.playMilestone();
        if (this.fx && layout) {
          this.fx.spawnMilestoneRibbon(STRINGS.milestoneDone(pct), layout, pct);
        }
        break;
      }
    }
  }

  _triggerWin(layout) {
    this.winStreak++;
    if (this.currentLevelNum >= this.unlockedLevel) {
      this.unlockedLevel = Math.min(LEVELS.length, this.currentLevelNum + 1);
    }
    this.saveProgress();
    if (this.sound) this.sound.playWin();
    if (this.fx && layout) {
      this.fx.spawnWinBurst(layout, Object.keys(this.targetGems));
    }
    this.screen = SCREENS.WIN;
    this.screenAnim = 0;

    // 仅在自然通关节点触发插屏（从第 2 关起每过 2 关结算时，内置 >=90s 冷却且静默吞错）
    if (this.ads && typeof this.ads.showInterstitial === 'function' && this.currentLevelNum >= 2 && this.currentLevelNum % 2 === 0) {
      Promise.resolve(this.ads.showInterstitial({ isDragging: this.drag.active })).catch(() => {});
    }
  }

  _triggerDeadlock() {
    this.drag.active = false;
    if (this.sound) this.sound.playFail();
    if (!this.revivedThisRun) {
      this.deadlockTimer = 5.0;
      this.screen = SCREENS.DEADLOCK_COUNTDOWN;
      this.screenAnim = 0;
    } else {
      this.winStreak = 0;
      this.saveProgress();
      this.screen = SCREENS.FAIL;
      this.screenAnim = 0;
      if (this.playMode === 'classic' && this.ads && typeof this.ads.showInterstitial === 'function') {
        Promise.resolve(this.ads.showInterstitial({ isDragging: false })).catch(() => {});
      }
    }
  }

  skipDeadlockCountdown() {
    if (this.screen !== SCREENS.DEADLOCK_COUNTDOWN || this.adPending) return;
    this.winStreak = 0;
    this.saveProgress();
    this.screen = SCREENS.FAIL;
    this.screenAnim = 0;
    if (this.playMode === 'classic' && this.ads && typeof this.ads.showInterstitial === 'function') {
      Promise.resolve(this.ads.showInterstitial({ isDragging: false })).catch(() => {});
    }
  }

  async requestRevive(layout) {
    if (this.screen !== SCREENS.DEADLOCK_COUNTDOWN || this.adPending) {
      return { revived: false, reason: 'invalid_state' };
    }
    this.adPending = true;
    const res = this.ads
      ? await this.ads.showRewardedVideo()
      : { rewarded: true, simulated: true, reason: 'no_adapter' };
    this.adPending = false;

    if (!res || !res.rewarded) {
      const reason = (res && res.reason) || 'cancelled';
      const isLoadError = reason === 'error' || reason === 'exception' || reason === 'mock_error';
      this.showToast(isLoadError ? STRINGS.AD_LOAD_FAILED_TOAST : STRINGS.AD_CANCELLED_TOAST);
      return { revived: false, reason };
    }

    this.revivedThisRun = true;
    const cleared = this.board.clearCenterRescue();
    this._dealNextRack(true);
    this.screen = SCREENS.PLAYING;
    this.showToast(STRINGS.REVIVE_SUCCESS_TOAST);
    if (this.sound) { if (typeof this.sound.playReviveBlast === 'function') this.sound.playReviveBlast(); else this.sound.playAllClear(); }
    if (this.fx && layout) {
      this.fx.spawnRescueExplosion(cleared, layout);
    }
    return { revived: true, clearedCount: cleared.length };
  }

  toggleBgm() {
    this.bgmEnabled = !this.bgmEnabled;
    if (this.sound) this.sound.setBgmEnabled(this.bgmEnabled);
    this.saveProgress();
  }

  toggleSfx() {
    this.sfxEnabled = !this.sfxEnabled;
    if (this.sound) this.sound.setSfxEnabled(this.sfxEnabled);
    this.saveProgress();
  }

  toggleVoice() {
    this.voiceEnabled = !this.voiceEnabled;
    if (this.sound && typeof this.sound.setVoiceEnabled === 'function') {
      this.sound.setVoiceEnabled(this.voiceEnabled);
    }
    this.saveProgress();
  }

  toggleVibrate() {
    this.vibrateEnabled = !this.vibrateEnabled;
    if (this.sound) this.sound.setVibrateEnabled(this.vibrateEnabled);
    this.saveProgress();
  }

  update(dt, layout) {
    // 过场动画推进
    if (this.screen === SCREENS.TRANSITION) {
      this.transitionTimer += dt;
      if (this.transitionTimer >= this.transitionDuration) {
        this.screen = this.transitionTarget || SCREENS.PLAYING;
      }
    }

    // 冒险大地图「莫奈大画幅原画 → 96 块轮廓拼图」顺滑演出 & 一键切换动画
    if (this.screen === SCREENS.ADVENTURE_MAP) {
      this.mapIntroTimer += dt;
      let targetMorph = 0;
      if (this.mapViewMode === 'portrait') {
        targetMorph = 0;
      } else if (this.mapViewMode === 'puzzle') {
        targetMorph = 1;
      } else {
        // 自动模式：前 2.1s 展示莫奈主角大画幅+气泡台词，2.1s~2.9s 顺滑翻转为 96 块轮廓拼图
        targetMorph = this.mapIntroTimer >= 2.1 ? 1 : 0;
      }
      const morphRate = 1 - Math.exp(-Math.max(0.001, dt) * 6.5);
      this.mapMorphT += (targetMorph - this.mapMorphT) * morphRate;
      if (Math.abs(targetMorph - this.mapMorphT) < 0.004) this.mapMorphT = targetMorph;
    }

    // 冒险进关仪式横幅（首次进入 PLAYING 帧触发，不阻塞任何拖拽输入）
    if (this.screen === SCREENS.PLAYING && this._pendingEntryBanner && this.fx && layout) {
      this._pendingEntryBanner = false;
      if (typeof this.fx.spawnLevelEntryBanner === 'function') {
        this.fx.spawnLevelEntryBanner(this.levelConfig, layout);
      }
    }

    // 顶栏分数顺滑滚动（配合消除/连击实时滚动跳动）
    if (this.displayScore < this.score) {
      const diff = this.score - this.displayScore;
      const step = Math.max(1, Math.ceil(diff * Math.min(1, dt * 16)));
      this.displayScore = Math.min(this.score, this.displayScore + step);
    } else if (this.displayScore > this.score) {
      this.displayScore = this.score;
    }

    // 面板/弹窗弹性展开进度
    if (this.settingsOpen && this.settingsAnim < 1) {
      this.settingsAnim = Math.min(1, this.settingsAnim + dt / 0.22);
    }
    if (this.screenAnim < 1) {
      this.screenAnim = Math.min(1, this.screenAnim + dt / 0.24);
    }

    // R6 丝滑拖拽跟随 + 柔和视觉磁吸牵引 + 0.58->1.04->1.00 弹性放大 + 悬浮高度投影
    if (this.drag.active) {
      this.drag.pickupTimer = (this.drag.pickupTimer || 0) + dt;
      this.drag.elevation = Math.min(1, this.drag.pickupTimer / 0.095);
      let targetX = this.drag.pointerX;
      let targetY = this.drag.pointerY - this.drag.liftY;
      if (this.drag.preview && this.drag.preview.valid && this.drag.snapTargetX !== null && this.drag.snapTargetY !== null) {
        const pull = this.drag.preview.willClear ? 0.28 : 0.20;
        targetX = targetX + (this.drag.snapTargetX - targetX) * pull;
        targetY = targetY + (this.drag.snapTargetY - targetY) * pull;
      }
      const follow = 1 - Math.exp(-Math.max(0.001, dt) * 34);
      this.drag.visualX += (targetX - this.drag.visualX) * follow;
      this.drag.visualY += (targetY - this.drag.visualY) * follow;
      const willClear = !!(this.drag.preview && this.drag.preview.willClear);
      this.drag.scale = evalPickupSpringScale(this.drag.pickupTimer, willClear);
      if (this.drag.snapLockPulse > 0) {
        this.drag.snapLockPulse = Math.max(0, this.drag.snapLockPulse - dt / 0.14);
      }
    } else {
      if (this.drag.snapLockPulse > 0) this.drag.snapLockPulse = 0;
      this.drag.pickupTimer = 0;
      this.drag.elevation = 0;
    }

    // 热潮暴走（Fever）红底平滑过渡
    const targetFever = this.screen === SCREENS.PLAYING && this.combo >= 3 ? 1 : 0;
    this.feverBlend += (targetFever - this.feverBlend) * Math.min(1, dt * 5);

    // 死局 5 秒倒计时
    if (this.screen === SCREENS.DEADLOCK_COUNTDOWN && !this.adPending) {
      const prevSec = Math.ceil(this.deadlockTimer);
      this.deadlockTimer -= dt;
      const nextSec = Math.ceil(Math.max(0, this.deadlockTimer));
      if (nextSec < prevSec && nextSec > 0 && this.sound && typeof this.sound.playTick === 'function') {
        this.sound.playTick();
      }
      if (this.deadlockTimer <= 0) {
        this.deadlockTimer = 0;
        this.skipDeadlockCountdown();
      }
    }

    // 提示语淡出
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    if (this.fx) {
      this.fx.update(dt);
      if (this.screen === SCREENS.PLAYING && layout && typeof this.fx.updateFeverEmbers === 'function') {
        this.fx.updateFeverEmbers(dt, layout, this.feverBlend);
      }
      if (this.screen === SCREENS.WIN && layout && typeof this.fx.updateWinConfetti === 'function') {
        this.fx.updateWinConfetti(dt, layout);
      }
    }
  }
}

module.exports = {
  GameState,
  SCREENS,
  evalPickupSpringScale,
};
