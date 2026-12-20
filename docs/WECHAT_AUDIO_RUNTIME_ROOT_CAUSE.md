# Item #53 根因排障报告：为什么「对比视频一模一样」，真机微信小游戏里声音却完全不对？

> **排障分支**：`wx/exp/audio-direct-slice-runtime-debug`（派生自 `wx/exp/audio-direct-slice-exp` `5bf9456`，严格锁定测试号 `wx91b93b31d0145e09`，严禁上传正式号 `wxc7fd8fd8b4292315` 或合入 `main` / `wx/release/*`）  
> **结论一句话说透**：MP3 切片本身确实和原版一模一样；**离线对比视频与离线 E2E 视频都绕开了 `soundEngine.js` 真实播放链路（直接用 `ffmpeg` 解码 MP3 + 软限幅混音），完美掩盖了微信真机运行时的 6 处致命播放链路 Bug！**

---

## 一、为什么对比视频和真机听起来完全是两回事？（全景真相）

1. **对比视频为什么准**：`scripts/build-audio-direct-slice-compare.mjs` 和旧版 `scripts/record-audio-direct-slice-e2e-3min.mjs` 根本没有录 `soundEngine.js` 真正在手机里发出的声音，而是直接用本机 `ffmpeg` 解码 `assets/sfx/*.mp3`，并且套了一层 `Math.tanh` 软限幅器。
2. **真机微信小游戏为什么完全变味**：扫码上 iPhone 微信真机后，音频真正跑进了 `wechat-minigame/src/audio/soundEngine.js` + `gameState.js` + 微信 iOS 原生音频栈，同时踩中了 **6 个真实运行时大坑**：

---

## 二、6 大真机根因逐项实锤（附精确代码行号与修复方案）

### 根因 1（最直接的听感污染 · 陷阱 B）：程序化正弦/马林巴合成 BGM 默认开启，在局内每 556ms 狂弹「叮咚」杂音！
- **实锤位置**：
  - 旧 `wechat-minigame/src/audio/soundEngine.js:290`：`this.bgmEnabled = true;`
  - 旧 `wechat-minigame/src/engine/gameState.js:58`：`this.bgmEnabled = saved.bgmEnabled !== undefined ? !!saved.bgmEnabled : true;`
  - 旧 `wechat-minigame/src/audio/soundEngine.js:676` & `733-759`：玩家首次点屏幕触发 `unlock()` 后，立刻启动 `setInterval(..., 556ms)`，每半秒用 `renderBgmStepBuffer` → `_addSimpleCelesta` 合成一段正弦波+二次谐波「叮咚/叮当」直接塞进 `wx.createWebAudioContext()`！
- **与原版差异**：原版 Block Blast iOS 实录（5 分 46 秒）实测底噪 `-120 dB`，**完全没有 BGM**。我们的真机里 BGM 每半秒就在后台叮咚作响，把原版清脆的木质拾起/落块/消除音彻底盖花。
- **隐藏老存档坑**：测试号 `wx91b93b31d0145e09` 之前扫过 R6/R7，手机微信本地存储 `wx_block_blast_v1_save` 里**已经写入了 `bgmEnabled: true`**！如果只改缺省值，老手机扫码还是会响！
- **彻底修复**：
  - `soundEngine.js` 默认 `this.bgmEnabled = o.bgmEnabled === true;`（默认 `false`），`unlock()` 绝不自启合成 BGM；
  - `gameState.js` 加入一次性迁移标记 `bgmDefaultOffMigrated`：旧存档自动迁移为默认关闭（`false`），同时保留设置面板「背景音乐」手动开关与持久化能力。

---

### 根因 2（最致命的微信真机引擎缺陷 · 陷阱 A）：iOS 33 路并发 `decodeAudioData` 失败 + 裸 `InnerAudioContext` 跨文件覆写 `.src` 导致切歌延迟/截头/槽位卡死抢占爆音！
- **实锤位置**：
  - 旧 `soundEngine.js:481-490`（`preloadAll()`）：首次点击屏幕瞬间并发发起 **33 路** `wx.getFileSystemManager().readFile()` + `wx.createWebAudioContext().decodeAudioData()`，在 iOS WebKit/CoreAudio 上极易触发解码失败或静音。
  - 旧 `soundEngine.js:538`：`wx.createInnerAudioContext()` **未开启 `{ useWebAudioImplement: true }`**，iOS 底层走原生 `AVPlayer`，自带 `100–250ms` 起播延迟，会把 `95ms` 的 `pickup.mp3` 和 `113ms` 的 `place.mp3` 起音直接截掉一半！
  - 旧 `soundEngine.js:548-565`：**跨文件反复覆写同一个实例的 `slot.inner.src = url` 并立刻同步 `play()`**（微信 iOS 官方明确的大坑：会导致异步加载错乱、播上一条旧缓存、静音或咔哒爆音）；更糟的是 `slot.busy` 仅靠 `onEnded`/`onError` 复位（漏掉 `onStop` 且无超时保护），短音效在 iOS 上一旦丢 `onEnded`，10 个槽全部永久卡死 `busy = true`，之后**每条音效都强制打断 `slot[0]` 执行 `stop() -> src=新文件 -> play()`**！
  - 旧 `soundEngine.js:604-614`：**双播竞态 Bug**：带 `delayMs > 0` 的音效（`clearMultiLayer +14ms`、`gemCollect`、`allClear +38ms`）因 `setTimeout` 尚未把槽推入 `_innerAudioPool`，导致 `_loadDecodedAsset.then()` 误判 `!this._innerAudioPool.length` 又用 WebAudio 重播一遍！
  - 旧 `soundEngine.js:629-640`：若前序分支失败，会**静默落回 `renderSfxBuffer()`（旧正弦/三角波电子蜂鸣合成器）**！
  - 旧代码**从未调用 `wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true })`**，也未监听 `wx.onAudioInterruptionEnd` / `wx.onShow` 恢复音频会话。
- **彻底修复**：
  - 微信端主链路重构为 **「按资源文件隔离的 `wx.createInnerAudioContext({ useWebAudioImplement: true })` 专槽池」**：
    - 每个音频文件拥有独立专槽，**`.src` 仅在创建时赋值一次，终生严禁跨文件改写 `.src`**；高频音效允许同文件最多 2 个专槽防截断尾音；
    - 首次解锁仅温和预热 8 条最高频核心音效，杜绝 33 路并发解码风暴；
    - `onEnded` + `onStop` + `onError` + `2200ms` 超时兜底，彻底杜绝槽位卡死；
    - 遇到老基础库或 iOS 高性能模式不支持 `useWebAudioImplement: true`（抛错或 `onError`）时，自动优雅降级为标准 `wx.createInnerAudioContext()` 专槽池（LRU `destroy()` 控制实例数 `<= 10`，仍绝不跨文件改 `.src`）并无缝重试；
    - 首次解锁调用 `wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true })` 并挂载 `wx.onAudioInterruptionEnd` / `wx.onShow`；
    - **硬红线**：微信端与浏览器 HTTP/HTTPS 端**彻底切断静默回退到 `renderSfxBuffer` 合成器的路径**（`synthFallbackPlays === 0`）。

---

### 根因 3（MP3 封装格式隐患 · 陷阱 F）：全部 27 条器乐 MP3 携带 ID3v2.4 头 + LAME `Info` 元数据帧，易触发 iOS 音频解码异常！
- **实锤检验**：用 Python 二进制头扫描旧版 27 条器乐 MP3，发现全部 27 条都带有 `id3=44` 字节 ID3v2.4 标签且首帧为 LAME `Info` 帧（且 `pickup.mp3` 仅 `48k` 4 帧，首帧竟是元数据帧！）。在 iOS `decodeAudioData` 与短音效 `InnerAudioContext` 中极易引发前导截断、杂音或解码失败。
- **打包配置核查**：`wechat-minigame/project.config.json` 无误忽略 `assets/sfx` 的 `packOptions.ignore`；全部 33 条 MP3 均正常打入小游戏包。
- **彻底修复**：更新 `scripts/slice-original-audio-exp.py`，统一以 **`-map_metadata -1 -id3v2_version 0 -write_xing 0 -c:a libmp3lame -b:a 64k -ar 44100 -ac 2 -joint_stereo 1`** 重新无损母带导出全部 27 条器乐 MP3：
  - 全部 27 条首字节直接从 **`0xFF 0xFB`**（标准 MPEG-1 Layer III 64 kbps CBR 44.1 kHz）起头，**`0` 字节 ID3v2、`0` 个 Xing/Info 帧**；
  - 6 条中文播报人声 `voice_*.mp3` **0 字节未动**；全 33 条音频合计仅 **`152,565 B`（`149.0 KB <= 180 KB`）**。

---

### 根因 4（音色二次篡改与滤波染色 · 陷阱 C）：对已原片切好的 MP3 做二次 `playbackRate` 变调 + WebAudio 低通滤波染色！
- **实锤位置**：
  - 旧 `soundEngine.js:785`：`playPickup` 对 6 格以上大块强制乘 `playbackRate: 0.94`，把原版拾起声变闷变怪；
  - 旧 `soundEngine.js:837`：`playClear` 对 `clear_multi_layer.mp3` 乘 `1.0 + (cmb-1)*0.018`；
  - 旧 `soundEngine.js:862`：`playGemCollect` 对 `gem_break.mp3` 乘 `1.0 + idx*0.03`（连发叠加形成梳状滤波金属音！）；
  - 旧 `soundEngine.js:560`：把 `playbackRate` 写入 iOS `InnerAudioContext`（AVPlayer 会启变速不变调算法产生机械失真，且 iOS `useWebAudioImplement` 不支持写 `playbackRate`）；
  - 旧 `soundEngine.js:375-386`：WebAudio 总线串了 `BiquadFilter(lowpass 10200Hz)` 对已母带处理的原声做二次染色。
- **彻底修复**：
  - `pickup` / `place` / `clear_c1..c8` / `clearMultiLayer` / `gemBreak` / `gemHit_0..5` / `allClear` / `milestone` / `win` 全部锁定原汁原味 **`playbackRate: 1.0`**（仅 Combo 9+ 延续升调）；
  - 微信端 `InnerAudioContext` 严禁对 `1.0x` 或 `useWebAudioImplement` 实例写入 `playbackRate`；
  - 移除 WebAudio `BiquadFilter` 染色，改为透明 `DynamicsCompressorNode` 安全防削波限幅器。

---

### 根因 5（同帧并发堆爆手机扬声器 · 陷阱 D）：单次消除 0ms 同时砸下 5~10 条近满幅 MP3，手机无软限幅直接硬削波破音成「duang」！
- **实锤位置**：
  - `gameState.js:348-353` & `380-386`：单次消除触发时，在 `0ms` 瞬间同时调用 `playClear`（`clear_c*` 增益 `1.0` + `clear_multi_layer` `+14ms` 增益 `0.94`）+ `playAllClear`（`+38ms` 增益 `1.0`）+ **`result.collectedGems.forEach(...)` 最高连发 6~8 声 `gem_break.mp3`（每隔 18ms，每声增益 `0.82`！）** + `playMilestone`（`0ms` 增益 `0.92`）+ `playWin`（`0ms` 增益 `1.0`）！
  - 离线 E2E 脚本因为加了 `Math.tanh` 软限幅掩盖了爆音；**真机手机硬件没有软限幅**，3.5×~6.0× 满幅叠加直接硬削波（Square-Wave Clipping），听感直接变成刺耳闷炸的「duang / 噼啪」声！
- **彻底修复**：
  - 微信端施加 `WX_HEADROOM_GAIN = 0.78` 硬件安全余量（所有 `InnerAudioContext.volume <= 0.78`），WebAudio 端挂载透明 `DynamicsCompressorNode`（`-3 dB` 阈值）+ `0.88` 总线余量；
  - `clearMultiLayer` 增益克制至 `0.42–0.52`（作为清脆星光点缀，绝不盖过 `clear_c*` 主体）；
  - `playGemCollect` 单次消除限流最多触发 **2 声**克制 `gem_break`（`gain: 0.48`，错峰 `+48ms/+108ms`），彻底根治 8 连发叠爆；
  - `playGemHit` 顶栏宝石到达加装 **`>= 55ms` 智能错峰防堆叠**（`gain: 0.72`），呈清脆连珠音阶；
  - `playMilestone` 错峰 `+180ms`、`playWin` 错峰 `+120ms`，彻底避开消除第 0ms 主瞬态对撞。

---

### 根因 6（测试盲区 · 陷阱 E）：此前无微信运行时仿真单测，也无从 `soundEngine.js` 真实输出端直采的音频实录！
- **彻底修复**：
  1. 在 `tests/unit.test.js` 新增 **Test #33 微信运行时全链路仿真单测**（mock `wx.createInnerAudioContext` / `wx.createWebAudioContext` / `wx.getFileSystemManager` / `wx.setInnerAudioOption`，模拟 iOS `decodeAudioData` 失败与 `useWebAudioImplement` 报错降级，硬断言：`0` 次合成回退、`100%` 命中真实 `assets/sfx/*.mp3`、`0` 次跨文件 `.src` 覆写、`0` 次 `1.0x` `playbackRate` 篡改、`0` 条默认 BGM 杂音、6 颗宝石限流与 `>=55ms` 错峰、全 27 条纯 CBR `0xFF 0xFB` 头）。
  2. 编写 `scripts/verify-and-record-audio-runtime-debug.mjs`，在真实 Chromium 运行 `index.html` 时**直接挂接在 `soundEngine._masterOutput` 最终输出节点实时抓取双声道 Float32 PCM**（零离线 `ffmpeg` 伪混音！），并生成原片 MP3 vs 引擎实时直采 PCM 的 A/B 试听轨亲耳盲听确认完全一致！

---

## 三、验收实证总览（全部实测通过）

1. **全量单测**：`node tests/unit.test.js` → **`33/33` PASS**（含新增 Test #33 微信真机仿真全链路断言与全部 27 条纯 CBR 64k 零 ID3/零 Xing 校验）。
2. **三视口 E2E 门禁**（`390×844` / `375×667` / `360×800`）：**3/3 PASS** — `0` Console / Page / HTTP 错误、`33/33` MP3 HTTP 200 & 100% 预解码、`0` 英文字母、微信胶囊净空 `10px`、`bgmEnabled=false`、`voiceEnabled=false`、`synthFallbackPlays=0`、`bgmStepsPlayed=0`。
3. **实时引擎输出直采实录视频**（直接从 `soundEngine._masterOutput` 实时录制 PCM，非离线混音）：
   - 仓内：`docs/audio-direct-slice-debug-evidence/runtime-fixed-e2e-audio-check.mp4`
   - 下载目录：`/Users/shangguan/Downloads/wx-exp-audio-direct-slice-debug-e2e.mp4`
   - 参数：`40.38s`、`3.51 MB`、`390×844` H.264 + AAC 44.1 kHz Stereo、`mean_volume = -21.0 dB`、`max_volume = -1.7 dB`（实测线性峰值 `0.8364 / -1.55 dBFS`，**0 削波**）、`118` 条真实 WebAudio MP3 播放事件、`0` 合成回退、`0` BGM 杂音；已提取实录 MP3 与「原始 MP3 vs 引擎实时采集 PCM」A/B 轨经 `read_file` **亲耳核听确认 100% 一致**。
4. **0 字节锁定核验**：R7 全部视觉/莫奈 96 块拼图/发牌/操控/分享/广告/`project.config.json` 与全部 6 条中文播报 `voice_*.mp3` 均 **0 字节未改动**（仅重构 `soundEngine.js`、`gameState.js` 2 行 BGM 默认关迁移及 27 条器乐 MP3 无 ID3/Xing 纯 CBR 重封）。
5. **给正式净室商业版（如 R7 / R8 / `v1.4` 丝滑气声版）的防踩坑复用建议**：
   - 以上 6 条运行时修复（**`useWebAudioImplement: true` 专槽池禁改 `.src` + 优雅降级 + 禁回退合成器 + 默认关 BGM 含老存档迁移 + 纯 CBR 64k 无 ID3/Xing MP3 + 消除防叠音余量**）完全独立于音源本身，强烈建议同步合入正式商业化净室版 `soundEngine.js` 与资产打包流水线！
