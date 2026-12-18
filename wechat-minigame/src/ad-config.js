// ============================================================================
// 微信小游戏 IAA 三类广告位配置（《可口果园方块消消》商业化接入点）
// 使用方式：在微信公众平台「流量主 -> 广告管理」创建对应广告位后，
// 直接将获取到的 `adunit-xxxxxxxxxxxxxxxx` 填入下方三个常量并重新构建即可秒生效。
// 仓库默认保持空字符串 ''（严禁提交任何假广告 ID 或敏感凭据）：
//   - 未填 ID 时：激励视频走「模拟体验弹窗」，插屏与底部 Banner 静默降级无报错。
// ============================================================================

// 1. 激励视频广告位（死局救盘：炸空棋盘中心 4×4 并换发 3 个可放方块）
export const REWARDED_VIDEO_AD_UNIT_ID = '';

// 2. 插屏广告位（每 3 关通关后的自然停顿节点展示，绝不打断拖拽或对局中操作）
export const INTERSTITIAL_AD_UNIT_ID = '';

// 3. 底部 Banner 广告位（底部居中展示，自动监听 onResize 避让待放方块与「重新开始本关」按钮）
export const BANNER_AD_UNIT_ID = '';

// 底部 Banner 自动刷新间隔（微信官方允许的最小间隔为 30 秒）
export const BANNER_AD_INTERVAL_SEC = 30;

// Publicly observed Adventure ad cadence anchor:
// FILGA 2024-01-16 (fXc_7xwqIt4 @ 01:43) showed a skippable interstitial immediately
// after clearing Level 3 (not after Level 1 or Level 2), never mid-move or mid-drag.
// Exact server-side frequency caps/experiments are unknown; keep conservative client defaults.
export const INTERSTITIAL_START_LEVEL = 3;
export const INTERSTITIAL_LEVEL_CADENCE = 3;
export const INTERSTITIAL_MIN_COOLDOWN_MS = 90000;
