'use strict';

/**
 * 全游戏唯一中文文案表（硬底线：严禁出现任何英文字母 A-Z / a-z）
 */
const STRINGS = {
  // 主标题与副标题（与微信正式小程序名称「方块爆破大师」完全对齐）
  GAME_TITLE: '方块爆破',
  GAME_SUBTITLE: '大师',
  GAME_FULL_TITLE: '方块爆破大师',
  EVENT_COUNTDOWN: '6天19时',

  // 模式入口
  BTN_ADVENTURE: '冒险模式',
  BTN_CLASSIC: '经典模式',

  // 冒险地图（莫奈花园主题 + 96 块光影拼图）
  ADVENTURE_TITLE: '冒险模式',
  ADVENTURE_GREETING: '一块块拼出我的光影色彩吧！',
  ADVENTURE_CHAPTER_PREFIX: '第',
  ADVENTURE_CHAPTER_SUFFIX: '章',
  CHAPTER_NAMES: [
    '莫奈花园 · 睡莲光影',
    '吉维尼畔 · 翠影浮光',
    '印象日出 · 鎏金画境',
  ],
  MONET_PUZZLE_TITLE: '莫奈光影拼图',
  MONET_PUZZLE_HINT: '闯关解锁印象派光影拼块',
  MONET_TROPHY_HINT: '闯关点亮九十六块莫奈光影拼图',
  MAP_TOGGLE_TO_PUZZLE: '查看拼图',
  MAP_TOGGLE_TO_PORTRAIT: '查看原画',
  monetPuzzleProgress: (cur, total) => `已拼 ${cur} / ${total} 块`,
  levelLabel: (n) => `第 ${n} 关`,
  levelTitleWithName: (n, name) => (name ? `第 ${n} 关 · ${name}` : `第 ${n} 关`),
  scoreTargetLabel: (pts) => `目标 ${pts} 分`,
  progressLabel: (cur, total) => `关卡进度 ${cur} / ${total}`,
  difficultyTierLabel: (assistLevel) => {
    if (assistLevel === 'honeymoon') return '轻松热身';
    if (assistLevel === 'assisted') return '渐入佳境';
    if (assistLevel === 'strategic') return '大师挑战';
    return '巧思博弈';
  },
  LEVEL_ENTRY_GOAL_SCORE: '达标得分',
  LEVEL_ENTRY_GOAL_GEM: '收集宝石',

  // 对局中 HUD
  CLASSIC_TITLE: '经典模式',
  BEST_SCORE_LABEL: '最高分',
  CURRENT_SCORE_LABEL: '当前得分',
  TARGET_LABEL: '目标',
  COLLECTION_LABEL: '收集目标',

  // 里程碑冲刺飘带（纯中文，对标原版 80% 冲刺）
  milestoneDone: (pct) => `进度 ${pct}%！`,

  // 连击与大号赞美词飘字
  comboLabel: (n) => `连击 ×${n}`,
  PRAISE_NICE: '漂亮！',
  PRAISE_GREAT: '太棒了！',
  PRAISE_PERFECT: '完美！',
  PRAISE_AMAZING: '不可思议！',
  PRAISE_UNSTOPPABLE: '无敌！',
  PRAISE_GODLIKE: '超神！',
  PRAISE_ALL_CLEAR: '全清！',
  FEVER_BANNER: '热潮暴走！',

  // 死局倒计时与复活
  DEADLOCK_TITLE: '无处可放',
  DEADLOCK_HINT: '观看视频清除中央区域并立即续命',
  BTN_REVIVE_AD: '看视频复活',
  BTN_SKIP: '跳过',
  AD_CANCELLED_TOAST: '看完完整视频即可复活清盘',
  AD_LOAD_FAILED_TOAST: '广告加载中，请稍后重试',
  REVIVE_SUCCESS_TOAST: '复活成功！已清理中央区域',

  // 失败结算
  FAIL_TITLE: '就差一点！',
  FAIL_SCORE_LABEL: '本局得分',
  BTN_RETRY: '重新挑战',
  BTN_HOME: '返回大厅',

  // 通关结算
  WIN_TITLE: '通关成功！',
  BTN_NEXT_LEVEL: '下一关',
  streakLabel: (n) => `连胜 ${n} 关`,
  winMonetUnlockLabel: (cur, total) => `莫奈光影拼图已点亮 ${cur} / ${total} 块`,

  // 设置面板
  SETTINGS_TITLE: '游戏设置',
  SETTINGS_BGM: '背景音乐',
  SETTINGS_SFX: '游戏音效',
  SETTINGS_VOICE: '语音播报',
  SETTINGS_VIBRATE: '震动反馈',
  SETTINGS_ON: '开启',
  SETTINGS_OFF: '关闭',
  BTN_RESTART_LEVEL: '重开本关',
  BTN_BACK_HOME: '返回大厅',
  BTN_CLOSE: '继续游戏',

  // 官方游戏圈标签
  GAME_CLUB_LABEL: '游戏圈',

  // 微信官方转发与朋友圈分享（纯中文零英文）
  BTN_SHARE_FRIEND: '炫耀一下',
  SHARE_FALLBACK_TOAST: '已复制分享口令，快去邀请好友吧！',
  SHARE_DEFAULT_TITLE: '《方块爆破大师》一消上头的多行连爆爽感，快来试试！',
  SHARE_TIMELINE_DEFAULT_TITLE: '《方块爆破大师》单手丝滑连爆，莫奈光影画廊等你解锁！',
  shareBestScoreTitle: (score) => `我在《方块爆破大师》已连消夺得 ${score} 分，敢来挑战吗？`,
  shareClassicScoreTitle: (score) => `我在《方块爆破大师》经典模式斩获 ${score} 分，你能超过我吗？`,
  shareWinTitle: (levelNum, score) =>
    score > 0
      ? `我刚在《方块爆破大师》通关第 ${levelNum} 关夺得 ${score} 分，快来挑战！`
      : `我刚在《方块爆破大师》通关第 ${levelNum} 关，一放就消太解压了！`,
  shareLevelTitle: (levelNum) => `我在《方块爆破大师》已闯至第 ${levelNum} 关，快来一起连爆！`,
  shareTimelineScoreTitle: (score) => `《方块爆破大师》连消斩获 ${score} 分，一放就消停不下来！`,
  shareTimelineLevelTitle: (levelNum) => `《方块爆破大师》已闯过第 ${levelNum} 关，莫奈光影拼图超治愈！`,
};

module.exports = STRINGS;
