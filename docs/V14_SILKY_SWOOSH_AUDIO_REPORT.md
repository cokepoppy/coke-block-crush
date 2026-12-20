# Item #52：《方块爆破大师》R8 温润柔和「刷刷刷」音效精修 + 微信真机播放链路加固报告

- **实验分支**：`wx/exp/v1.4-silky-swoosh-audio`（严格基于正式版 `wx/release/v1.4-r7-flagship-official` / Tag `wx-official-v1.4.0` `6cf9d1c` 派生；**彻底弃用**原版直切分支 `wx/exp/audio-direct-slice-exp`）
- **测试 AppID**：`wx91b93b31d0145e09`（严格与正式号 `wxc7fd8fd8b4292315`、`wx-official-v1.4.0`、`main` 及历史分支隔离）
- **0 字节硬锁定核验**：`git diff --stat wx-official-v1.4.0 -- wechat-minigame/` 仅改动 `assets/sfx/` 下 27 条器乐 MP3、`src/audio/soundEngine.js`、`src/engine/gameState.js`（仅 9 行老存档 `bgmDefaultOffMigrated` 一次性迁移）及 `project.config.json`（切回测试号 AppID）；全部视觉渲染、莫奈大画幅↔96 块轮廓拼图、波浪/星芒/紫小怪动效、三块连招发牌、单手微物理/震动、微信分享、游戏圈、真实双流量主广告位代码及全部 6 条中文播报人声（`voice_*.mp3`）均为 **0 字节未动**，设置面板「语音播报」与「背景音乐」均保持默认关闭（`voiceEnabled: false` / `bgmEnabled: false`）。

---

## 1. 老板听感痛点与微信真机根因双层诊断

针对老板反馈「仍带金属味、偏 `duang duang duang` 和 `叮叮叮`，想要更温润柔和的**刷刷刷**解压手感」以及「对比视频与微信真机听感不一致」的真机线索，完成了声学资产与 `soundEngine.js` 运行时链路的彻底排障：

### 1.1 `soundEngine.js` + `gameState.js` 微信真机播放链路 6 大加固（已全量对齐 Item #53 实锤根因）
1. **默认关闭程序化 BGM + 老手机存档一次性迁移（`bgmDefaultOffMigrated`）**：`soundEngine.js` 默认 `bgmEnabled = false`（`unlock()` 绝不自启），`gameState.js` 新增一次性迁移标记 `bgmDefaultOffMigrated` 将已扫码写入 `bgmEnabled: true` 的老手机存档自动迁移为关闭（保留设置面板手动开启与持久化）；即便玩家手动开启，也仅播放超柔**丝绒呼吸氛围垫**（`BGM_STEP_MS = 1400ms`、起音 `260ms >= 120ms`、2-pole 低通 `960 Hz < 1100 Hz`、峰值 `-27.5 dB`），彻底消灭离散 `叮咚`。
2. **微信端按资源文件隔离的 `InnerAudioContext({ useWebAudioImplement: true })` 专槽池 + 优雅降级 + 0 合成回退**：
   - 每个音频文件独立专槽（`.src` 仅在创建时赋值一次，终生绝不跨文件覆写 `.src`），首次解锁仅温和预热 8 条核心高频音效（彻底取消 33 路并发 `decodeAudioData` 风暴）；
   - `onEnded` + `onStop` + `onError` + `2200ms` 超时防卡死，不兼容时自动优雅降级为标准专槽池（LRU `destroy()` `<= 10`）；
   - 补齐 `wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true })` 及 `wx.onAudioInterruptionEnd` / `wx.onShow` 恢复监听；
   - 微信端与浏览器 HTTP/HTTPS 端**彻底切断静默回退到旧电子合成器 `renderSfxBuffer()` 的路径（`synthFallbackPlays === 0`）**。
3. **纯 44.1 kHz 无头 CBR MP3 裸帧**：全部 27 条器乐 MP3 均以 `-write_xing 0 -id3v2_version 0` 封装，首字节均为 `0xFF 0xFB`（0 字节 ID3v2 / 0 个 Xing VBR 帧），消除 iOS 解码兼容隐患。
4. **锁死 `playbackRate = 1.0x` + 移除 WebAudio 低通染色**：`pickup`/`place`/`clear_c1..c8`/`clearMultiLayer`/`gemBreak`/`gemHit_0..5`/`allClear`/`milestone`/`win` 全锁 `1.0x`，严禁对 `useWebAudioImplement` 或 `1.0x` `InnerAudioContext` 写入 `playbackRate`（杜绝 iOS AVPlayer 时间拉伸金属音）；WebAudio 总线移除 `BiquadFilter` 二次染色，改挂透明 `DynamicsCompressorNode`（`-3 dB` / `8:1`）。
5. **消除多路并发余量与错峰防削波成 `duang`**：微信端施加 `WX_HEADROOM_GAIN = 0.78` 安全余量；`clearMultiLayer` 控益 `0.42–0.52`；单次消除 `gem_break` 限流 `<= 2` 声（`+48ms/+108ms`、`gain: 0.48`）；`gem_hit` 强制 `>= 55ms` 错峰（`gain: 0.72`）；`milestone` `+180ms`、`win` `+120ms` 错峰避开消除第 `0ms` 主瞬态。
6. **微信运行时全链路仿真门禁（Test #33）**：在 `tests/unit.test.js` 完整仿真老存档迁移、8 槽预热、`0` 跨文件 `.src` 覆写、`0` `playbackRate` 篡改、`<= 0.78` 硬件余量、`0` 合成回退、`gem_break <= 2` 与 `gem_hit >= 55ms` 错峰。

### 1.2 全 27 条器乐 MP3 纯净 CBR 重建（`scripts/generate-r8-silky-audio.py`）
- **编码加固**：全部 27 条器乐 MP3 均以 `-c:a libmp3lame -write_xing 0 -id3v2_version 0 -joint_stereo 0` 输出**纯无头 CBR MP3（帧头 `0xFF 0xFB`，0 ID3v2 / 0 Xing VBR 帧）**，确保微信 iOS/Android `WebAudioContext.decodeAudioData` 与 `InnerAudioContext` 一次解码零兼容风险。
- **核心声学配方（100% 净室数学 DSP，0 金属、0 duang、0 叮）**：
  - **20 频段对数重叠丝缎扫频共振峰滤波器（Zero-Zipper Morphing Formant Bank）**：基于 `1/f^1.65` 柔润丝缎底噪（剔除白噪干涩沙沙感），中心频段平滑扫过 `360 → 1080..1420 → 590..780 Hz` 并做立体声左右柔和滑移，实现极具解压感的「刷—— / 唰——」丝绸拂过手感。
  - **温润暖竹笛/柔水泡单音伴奏**：`clear_c1..c8` 以 ~52% 丝缎清风 + ~48% 圆润单音（`C5→C6` 大调顺阶，`22ms` 余弦柔起音，纯正弦 + `<= 0.08` 暖 `2×` 泛音上限 `1750 Hz`，彻底砍掉低八度马林巴重和弦与敲击槌头）。
  - **`gem_hit_0..5` 彻底去叮**：从 R7 的 `G5→G6+C7` 高音竖琴下调改造为 `A4→G5` 短促丝绸轻拂 + 圆润水珠轻滚（`shua-pu`），连吃 4~6 颗呈现治愈丝滑水流。
  - **`pickup` / `place` / `place_big`**：轻柔指尖拂绒 + 温润玉石滑入丝绒槽（`395→295 Hz` 圆润气垫，无 `<200 Hz` 沉重低音团块）。
  - **`all_clear` / `win` / `milestone_80` / `tap` / `invalid` / `tick` / `fail` / `revive`**：全套统一至柔风丝缎 + 暖竹笛/天鹅绒柔音语汇。

---

## 2. 两轮双设备亲耳盲听打磨记录（Full-Band + 手机微喇叭模拟 EQ）

对比测试音频均覆盖全部 8 组单音 + 第 9 组 **12 秒连续实战连消/多行/宝石/BGM 混音**，并在每轮均以全频段原声与手机微喇叭模拟 EQ（`highpass=f=320,equalizer=f=2900:width_type=q:width=1.4:g=4.5,lowpass=f=6500`）双轨亲耳复听（`read_file`）：

- **第 1 轮亲耳发现**：`duang` 与 `叮` 已 100% 根除，但 `1.18` 粉噪底噪在手机微喇叭 EQ 下于 `clear_c*` / `gem_hit` / `all_clear` 尾段仍带一丝偏干的「沙沙空气感」，且 `place` 偏轻虚、`invalid` `<260 Hz` 占比偏高（`41.84%`）。
- **第 2 轮定向精修与复听通过**：将噪声底材升级为 `1.62–1.72` 深柔丝缎倾斜 + `1950 Hz` 丝光柔化，收窄扫频共振峰带宽至 `0.50 oct`（更像温润柔风而非白噪），将 `clear_c1..c8` 调至 `52/48` 黄金丝滑配比，收短 `gem_hit` 气声尾韵（`36ms`）增强圆润水珠感，夯实 `place` 温润玉石入绒手感并抬升 `invalid` 频段消除低闷。第 2 轮双设备亲耳盲听确认：**全频段与手机外放均温润、丝滑、圆润、零金属刺耳、零 duang、零叮、零干沙漏气感**。

### 关键客观声学指标（全 27 条器乐 CBR MP3）
- **全 33 条 MP3 总体积**：**`111,427 B`（`108.8 KB <= 180 KB`）**（含 6 条 0 字节未动的中文人声）
- **纯 CBR 帧头**：27/27 条均为 `0xFF 0xFB`（0 ID3v2 / 0 Xing）
- **防 duang 低频 `120–260 Hz` 占比**：全 27 条 **`0.01% – 2.69%`**（严格 `< 10%`）
- **温润核心 `120–2400 Hz` 占比**：全 27 条 **`99.76% – 100.00%`**（严格 `>= 88%`）
- **金属刺耳带 `2.8–6.5 kHz` 占比**：全 27 条 **`0.000% – 0.059%`**（严格 `< 1.5%`），最大单频尖峰 `PkMet` **`0.0000% – 0.0040%`**（严格 `< 0.2%`）

---

## 3. 全套自动化门禁、对比片、3 分钟有声 E2E 与测试号出码实证

| 验收项 | 结果 | 实证路径与关键数据 |
|---|---|---|
| 工程单测（`node tests/unit.test.js`） | **33/33 PASS** | 新增第 32 项 R8 纯 CBR + 反金属/反 duang 门禁 & 第 33 项 `SoundEngine` 微信零回退/`useWebAudioImplement`/`>=40ms` 宝石错峰/丝绒垫 BGM 门禁 |
| 三视口 Playwright E2E（`390×844` / `375×667` / `360×800`） | **3/3 PASS** | 0 Console/Page/HTTP Error、33/33 MP3 HTTP 200 且 `decodeAudioData` 33/33 解码成功、41 条 Canvas 文本 0 英文、胶囊净空 `10.0px`、`voiceEnabled: false` |
| 旧正式版 v1.4.0 (R7) vs 新温润刷刷刷版 (R8) A/B 视频 | **PASS（2 轮双设备亲耳验收）** | `docs/v14-silky-audio-evidence/v140-vs-silky-audio-ab-compare.mp4` 及 `/Users/shangguan/Downloads/wx-exp-v14-silky-audio-ab.mp4`（`35.96s`、`2.32 MB`、SHA-256 `f4b6a03ecfeb5b492236e5fef17dfe8798f0fc5b55d296b653107b7dafb53dc7`，含 8 组单音 + 12s 连续实战混音） |
| 3 分钟真 MP3 立体声有声 E2E 视频（`390×844`） | **PASS（抽 30s MP3 亲耳复听 + 帧图核验）** | `docs/v14-silky-audio-evidence/e2e-silky-audio-390x844-3min.mp4` 及 `/Users/shangguan/Downloads/wx-exp-v14-silky-audio-e2e-3min.mp4`（`183.92s`、`14.54 MB`、H.264 + AAC 44.1kHz Stereo、`mean=-20.8 dB / max=-3.3 dB`、SHA-256 `5631c97a2e3b6f70975aad3dc30f8a88ec5f51832eb0908d33c6563259e5b0a3`，混音 `600` 条真 MP3 事件，通关 L1–L3 最高 19 连击 + 10 次全清、L4 死局三路径救盘清 11 格、经典 68 步 3,468 分、52 轮 156 块 `1×1=0.00%`，0 报错 0 英文） |
| 微信 CLI 测试号预览出码（`wx91b93b31d0145e09`，Port `29361` 常开） | **PASS（`read_file` 肉眼确认清晰）** | 整包 **`368.5 KB`（`377,349 B`）**；二维码 `/Users/shangguan/Downloads/wx-exp-v14-silky-audio-preview-qr.jpg`（`47,737 B`、SHA-256 `9bc6bebc222739a8a4c5546472a67b42e2ac4adbeb6e96847f4892268c3ecb5f`） |
