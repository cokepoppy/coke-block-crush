# 独立微信炫动方块 v3 交付与验证报告

## 1. 事实 / 推断 / 未知边界（Observed / Inferred / Unknown）

### 事实（Directly Observed）
- **音频参考权威源核验**：
  - `references/gamecity/wechat-minigame/js/wx-audio.js` SHA-256：`12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f`（与 `SHA256SUMS.txt` 完全一致）。
  - `references/gamecity/wechat-minigame/js/games/game-01-block-blast.js` SHA-256：`41f4ce1c74898217cda0e21d52ca5319ff3d20ccc992ba99d8ad01cfc8385511`（与 `SHA256SUMS.txt` 完全一致）。
  - GameCity `#01` 使用纯 WebAudio 合成（`wx.createWebAudioContext()` / `AudioContext`），无任何 WAV 文件；BGM 步长 `135ms`（32 步循环），含精确 `CHORDS` / `BASS_LINE` / `LEAD_MELODY` / `COMBO_SCALE` 与确定性 PRNG 噪声（`seed = 1337`，`16807 % 2147483647`）。
- **Hungry Studio 官方 *Block Blast!* Adventure 实机录像观测**：
  - **FILGA Part 1**（`https://www.youtube.com/watch?v=fXc_7xwqIt4`，2024-01-16，Android 旧版）：完整观测 **L1–L11**。L1 为 **128 分**稀疏绿块开局；L2–L11 为宝石收集关（蓝钻、橙晶、金星、红宝、紫晶），其中 L9（红宝×3）为明显舒缓关；**01:43（L3 通关后）直接观测到可跳过全屏插屏广告（5 秒倒计时）**，L1 与 L2 通关后均未见插屏；托盘方块始终包含 3×3、5 格大折角、4 格 T/L/Z、2×2、1×3 等自然多尺寸组合。
  - **FILGA Part 2**（`https://www.youtube.com/watch?v=5GBg429vOqM`，2024-01-25，Android 旧版）：完整观测 **L12–L17**，并观测 **L18（目标 580 分）**至 `396/580` 处因高密度棋盘下 3×3 绿块无处可放形成真实空间死局；L16（绿钻×8）为舒缓关。
  - **CherieGaming**（`https://www.youtube.com/watch?v=69vR9XN-LlY`，2026-03-04，Adventure Master 新版变体）：L19 为绿钻×36 + 金星×36 的主题剪影收集关，单块可附带多颗宝石。本版本与 2024-01 FILGA 版本属于不同关卡配置，证据表中单独标注，未混拼进同一序列。

### 推断（Reasonable Inferences）
- **关卡波浪节奏**：L1–L18 呈现清晰的「教学开局（L1）→ 双/三色宝石收集递增（L2–L8）→ 舒缓关（L9）→ 高目标收集（L10–L12）→ 分数高潮与舒缓交替（L13–L18）」节奏；L19+ 在代码中显式标记 `evidenceStatus: 'provisional'`，按该波浪结构延续。
- **方块尺寸自然权重**：依据实机托盘观测校准 29 种形状权重（约 1% 单格、7% 二格、24% 三格、40% 四格、18% 五格、4% 六格、6% 3×3 九格），并在早期关卡提供适度可解性辅助，既保证不出现 v2 的「全小块无聊托盘」，也杜绝任何固定强杀开关。
- **广告时机策略**：激励视频仅在真实棋盘死局后由玩家主动点击触发；插屏仅锚定在已观测到的自然关间停顿（L3 起每 3 关 + 90 秒冷却），永不在操作/拖拽中途打断，且当广告位 ID 为空（`''`）时静默跳过。

### 未知（Unobservable / Unknown）
- 官方服务端完整 96 关配置表与分地区/分版本灰度关卡池。
- 精确的发牌随机算法、动态难度/连胜保护底层权重公式。
- 服务端插屏/激励视频频控上限、冷却时长、分层人群实验阈值与 eCPM 策略（本实现严禁按 eCPM 或变现指标篡改难度或强迫看广告）。

---

## 2. 改动文件清单（严守范围：仅改音频与关卡/卡点/广告节奏）

| 文件路径 | 改动摘要 |
| --- | --- |
| `wechat-minigame/src/audio.js` | 1:1 迁移 GameCity `#01` `wx-audio.js`（WebAudio 合成、135ms BGM 节拍、全部 SFX 音色与包络、确定性 PRNG 噪声、首次真实拖拽自动解锁、设置静音持久化、前后台暂停恢复与事件审计日志）；彻底移除 v2 WAV 逻辑 |
| `src/audio.js` | 统一转发导出 `../wechat-minigame/src/audio.js`，消除双套音频分叉 |
| `src/engine.js` | 替换为实证驱动的 18 关 Adventure 关卡表（L1–L18 `observed`，L19+ `provisional`）、分数/宝石收集双目标（6 种宝石）、自然多尺寸发牌权重、真实死局扫描与幂等中央 4×4 复活 |
| `wechat-minigame/src/ad-config.js` | 保持 `REWARDED_VIDEO_AD_UNIT_ID = ''`、`INTERSTITIAL_AD_UNIT_ID = ''` 为空，增加可追溯的关间插屏默认节奏常量 |
| `wechat-minigame/src/ads.js` | 保留激励视频播放器，新增关间插屏播放器（空广告位静默跳过、冷却与关卡节奏控制） |
| `src/locale-zh.js` | 补充宝石收集目标、收集达成、死局收集缺口与 6 种宝石中文文案（零拉丁字母、零大厅/投币/彩券残留） |
| `wechat-minigame/src/game.js` | 保留原有独立壳、视觉风格与拖拽手感；新增宝石绘制（棋盘/托盘/拖拽/顶部收集栏）、`playBlast`+`playRevive` 复活音效映射、关间插屏接入与完整 E2E 音频日志遥测 |
| `src/main.js` & `test/fixtures/wechat-canvas-harness.html` | 提供 `wx.createWebAudioContext` 兼容层与受阻自动播放模拟（`autoplay=blocked`） |
| `scripts/build-wechat.mjs` | 移除旧版 v2 WAV 校验并自动清理废弃 `assets/audio/`，编译产出 `wechat-minigame/game.js` |
| `wechat-minigame/assets/audio/*` & `public/assets/audio/*` | 已彻底删除全部旧版 v2 WAV 文件 |
| `test/engine.test.js`, `test/ads.test.js`, `test/locale-zh.test.js`, `test/audio-parity.test.js`, `scripts/test-wechat-runtime.mjs` | 全面更新单元测试与可见交互 E2E（含音频一致性、尺寸分布直方图、受阻首触解锁、真死局与有声视频录制） |

---

## 3. 音频一致性校验（Audio Parity）

- **代码级对照**：`CHORDS`、`BASS_LINE`（32 步）、`LEAD_MELODY`（32 步）、`COMBO_SCALE`（9 音阶）、`BGM_STEP_MS = 135`、`masterGain = 0.88`、`bgmGain = 0.42`（duck `0.10`）、PRNG 噪声参数（`seed = 1337`，`16807 % 2147483647`）以及 `playClick / playHover / playPlace / playClear(lines, combo) / playBlast / playWin(reward) / playRevive / playFail / playWarn` 全部与参考源 `12d9e169c2012f0a23a2218cee91dadcd183197bfef87a709f93a4b4c680641f` 一致。
- **离线波形与频谱核验**：
  - 基于同一合成方程渲染标准 32 步循环 + 核心 SFX（`reference-gamecity-01-canonical.wav`）：BGM 段 RMS = `0.00752`，低频主峰位于 `103.7–133.33 Hz`（与 Bass A2=110Hz / C3=130.81Hz 及底鼓 135→44Hz 吻合）。
  - 基于 `390x844` 真实 E2E 录制的 `236` 条音频事件（`98` 次 BGM tick + `138` 次 SFX：`click: 34, hover: 65, place: 30, clear: 7, reward: 2`）离线合成 `e2e-gameplay-audio.wav`（RMS = `0.02778`）并与录屏封装为有声 `e2e-gameplay-390x844-with-audio.mp4`（H.264 `390x844` + AAC `44.1kHz`，时长 `15.16s`）。

---

## 4. 方块尺寸分布对比（修复 v2 全小块问题）

- **E2E 实测（`390x844` L1–L3 累计 27 个发牌方块）**：
  - 1 格：`1`（3.7%）
  - 2 格：`0`（0.0%）
  - 3 格：`4`（14.8%）
  - 4 格：`16`（59.3%）
  - 5 格：`4`（14.8%）
  - 6 格：`0`（0.0%）
  - 9 格（3×3）：`2`（7.4%）
- **单元测试大样本校验（L1–L6 × 5 种子，≥150 块）**：1 格 + 2 格合计严格 `< 25%`，3–9 格中大型块严格 `≥ 75%`，4 格块数量显著高于小块，3×3 大块自然出现。

---

## 5. 测试命令与实测结果

1. **微信包构建**：
   - 命令：`node scripts/build-wechat.mjs`
   - 结果：通过（`wechat-minigame/game.js` 63.71 kB，零 WAV 残留）。
2. **单元测试套件**：
   - 命令：`node --test test/engine.test.js test/ads.test.js test/locale-zh.test.js test/audio-parity.test.js`
   - 结果：**15 / 15 通过**（耗时 812ms，0 失败）。
3. **可见交互 E2E（含受阻自动播放首触解锁、`390x844`、`360x800` 与真实死局/模拟广告复活）**：
   - 命令：`PLAYWRIGHT_CORE_PATH=/tmp/pw18/node_modules/playwright-core/index.mjs node scripts/test-wechat-runtime.mjs`
   - 结果：**全部通过**（`consoleErrors: 0`、`pageErrors: 0`、`webAudioCtxCount: 1`）：
     - 受阻自动播放启动后，**首次真实拖拽（无需打开设置）即成功解锁 WebAudio 并播放 135ms BGM**；设置静音跨重载持久化且不被普通拖拽覆盖。
     - `390x844` 与 `360x800` 均顺利完成 L1（11 步达成 128 分）→ L2（收集 6/6 蓝钻通关）→ 进入并游玩 L3（双宝石收集），设置暂停/恢复、`onHide`/`onShow` 暂停/恢复、重新开始均正常。
     - 真实死局测试在第 28 步自然无处可放触发 `playFail`；提前关闭模拟广告原局 100% 不变并触发 `playWarn`；完整观看后炸空中央 4×4 并换入 3 个可放置方块，触发 `playBlast` + `playRevive`，续玩落子成功。
