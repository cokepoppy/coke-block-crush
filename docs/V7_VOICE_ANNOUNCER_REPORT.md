# 《方块爆破》v7 中文游戏播音员人声专项精修报告（V7_VOICE_ANNOUNCER_REPORT）

> **隔离分支**：`wx/exp/video-to-game-from-scratch-v7-voice-announcer`（基于 `wx/exp/video-to-game-from-scratch-v6-audio-fidelity` `93f4130` 切出）  
> **严格双锁边界**：v3 全部 **11 个视觉/动画/关卡/发牌核心文件 0 字节改动** + v6 已获高度认可的 **27 条器乐音效 MP3 0 字节改动**；本轮仅精修 **6 条中文播音员人声 MP3**（`wechat-minigame/assets/sfx/voice_*.mp3`）及 `wechat-minigame/src/audio/soundEngine.js` 的 6 条播报措辞/增益微调。  
> **合规与包体**：100% 纯中文合法合成（严禁截取原版英文人声）；测试 AppID `wx91b93b31d0145e09`；全简体中文 **0 英文字母**；微信胶囊最小净空 **`10px` 0 遮挡**；6 条新播音员人声合计仅 **`38,661 B`（`37.8 KB`）**，全 33 条 MP3 合计 **`127,219 B`（`124.2 KB <= 220 KB`）**，微信官方 CLI 实测整包仅 **`248.5 KB`（`254,489 B`）**。

---

## 一、原版人声（"Good!" / "Great!" / "Unbelievable!"）vs v6 声学解剖

从原版 iOS 真机无损隔离轨 `/tmp/v4-audio-study/orig_full.wav` 全量扫描 303 个事件，定位到全部原版英文游戏播音员片段（`42.24s` / `312.07s` **"Good!"**，`59.34s` / `150.95s` / `296.53s` **"Great!"**，`156.25s` 干净独立 **"Unbelievable!"**），经亲耳逐条对照与声学频谱分析，确诊 v6 人声不够“商业游戏播音员”的三大根因：

| 维度 | 原版 iOS 标杆（"Good!" / "Great!" / "Unbelievable!"） | v6 旧中文播报（`YunjianNeural` `+3~+5Hz / +11~+13%`） | v7 专项攻克方案 |
| --- | --- | --- | --- |
| **声线与音区** | 浑厚温暖、带笑意的磁性男中音（Baritone Game-Show Announcer）；`90–260 Hz` 胸腔能量饱满（`-5.6 dB`），`5–9 kHz` 齿音极丝滑（`-24.7 ~ -30.4 dB`） | 反向升调 `+3~+5Hz` 且加速 `+11~+13%`，导致音色偏高偏薄、赶拍子，像体育/新闻播音员快速念词 | 回归舒适磁性男中音（**`-7 ~ -8 Hz`**、**`-4% ~ +1%` 舒展语速** + 极微 `1%` 声道温暖润色 `vt=0.988–0.990`，100% 自然真人感） |
| **语调与表演** | 戏剧化游戏综艺起伏（如 `Un-be-LIEV-able!` 跨约 1 个八度的饱满惊叹弧线，元音从容拉长） | 孤立短词直接送 TTS，模型默认用冷启动平直语调（如 `全清` 基频跨度仅 `22 Hz`、`过关啦` 仅 `29 Hz`） | **前导感叹语境激励 + Azure `WordBoundary` 毫秒级切词**（如先以 `「哇！太棒啦！」「天哪！不可思议！」「耶！过关啦！」` 激发真实笑意与惊叹起伏，再无痕精准切出纯目标词组） |
| **措辞与空间质感** | 词尾圆润饱满、宽立体声播音厅氛围自然融入消除和弦 | `太棒了` 偏干硬、`全清` 2 字短促带明显 `q-` 齿音（`-16.2 dB`）；单轨干声贴图感略重 | 升级为 `「漂亮！」「太棒啦！」「完美！」「不可思议！」「全清啦！」「过关啦！」`；施加 **商业游戏播音员母带链**（胸腔/微笑 EQ + 电子管二次谐波饱和 + 4.2:1 广播压限 + **Haas 8.5/11.5ms ±5ct 立体声微叠轨** + **16ms pre-delay 亮板混响**） |

---

## 二、多声线海选试音与亲耳盲听选优（未占用 Gemini Pro 账号槽位）

> 本轮由本机 Python（`/tmp/v5-audio-venv/bin/python`）+ 微软神经网络 `edge-tts`（`WordBoundary` 精确切词）+ `scipy`/`ffmpeg` 商业母带链 + **多轮亲耳盲听直选闭环**直接高精度完成，无需额外排队外部沙箱即可实时毫秒级调优。

共制作并亲耳盲听 **4 组不同声线/表演配置**（另首轮额外试听了 `zh-TW-YunJheNeural` 与无语境直出对照组，已落盘海选视频 `docs/video-exp-v7-voice-evidence/voice-casting-audition.mp4` 并抽音逐条复听）：

| 候选方案 | 神经网络声线与参数 | 亲耳听感评价（对照原版 `"Good!" / "Unbelievable!"`） | 选优结论 |
| --- | --- | --- | --- |
| **候选 A** | `zh-CN-YunxiNeural`（`-10Hz / -1% / vt=0.985`，语境激励） | 笑意上扬非常活泼，但声线偏年轻动漫主持，缺少原版厚实磁性男中音底气，`不可思议` 偏轻快 | 淘汰 |
| **候选 B ★优胜★** | **`zh-CN-YunjianNeural`（`-7~-8Hz / -4%~+1% / vt=0.988–0.990`，语境激励）** | **最逼近原版灵魂！** 胸腔浑厚磁性、笑意自然饱满、`不可思议！` 戏剧感十足、与 v6 水晶木琴和弦无缝融为一体 | **★ 最终中选 ★** |
| **候选 C** | `zh-CN-YunjianNeural`（`-11Hz / -2% / vt=0.985`，语境激励） | 胸腔极厚重，但偏电影预告片/史诗 RPG 严肃腔，略失消除游戏的欢快笑意 | 淘汰 |
| **候选 D** | `zh-CN-YunyangNeural`（`-5Hz / +1% / vt=0.990`，语境激励） | 吐字字正腔圆，但偏央视新闻演播厅风格，游戏惊喜感弱于候选 B | 淘汰 |
| **首轮排除** | `zh-TW-YunJheNeural` | 节奏偏慢、尾音偏平，缺乏街机爆发力 | 首轮淘汰 |

---

## 三、v7 最终 6 条中文播音员人声指标对照（v6 → v7）

全部 6 条由可复现脚本 [`scripts/generate-v7-voices.py`](../scripts/generate-v7-voices.py) 生成（Joint-Stereo `56 kbps` / `44.1 kHz`，单条严格落在 `4.9–8.3 KB`）：

| 文件 | v7 最终措辞（前导语境） | 体积 (v6→v7) | 时长 (v6→v7) | 基频中位 F0 (v6→v7) | 胸腔 90–260Hz (v6→v7) | 齿音 5–9kHz (v6→v7) | 峰值 / 立体声 S/M |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `voice_good.mp3` | **漂亮！**（`哇！漂亮！`） | `4981 → 5529 B` | `0.705 → 0.784 s` | `111.4 → 105.8 Hz` | `-7.1 → -6.7 dB` | `-23.2 → -26.3 dB` | `-2.30 dB` / `0.229` |
| `voice_great.mp3` | **太棒啦！**（`哇！太棒啦！`） | `6261 → 6809 B` | `0.888 → 0.967 s` | `117.9 → 106.0 Hz` | `-7.1 → -6.1 dB` | `-22.6 → -26.3 dB` | `-2.60 dB` / `0.220` |
| `voice_perfect.mp3` | **完美！**（`哇！完美！`） | `4249 → 4981 B` | `0.601 → 0.705 s` | `119.8 → 108.9 Hz` | `-4.5 → -2.8 dB` | `-33.3 → -34.7 dB` | `-2.30 dB` / `0.197` |
| `voice_unbelievable.mp3` | **不可思议！**（`天哪！不可思议！`） | `7175 → 8272 B` | `1.019 → 1.176 s` | `123.9 → 114.8 Hz` | `-4.1 → -3.8 dB` | `-24.2 → -19.1 dB` | `-2.40 dB` / `0.149` |
| `voice_allclear.mp3` | **全清啦！**（`哇！全清啦！`） | `5346 → 6992 B` | `0.758 → 0.993 s` | `133.2 → 130.1 Hz` | `-6.2 → -4.8 dB` | `-16.2 → -13.9 dB` | `-2.00 dB` / `0.178` |
| `voice_win.mp3` | **过关啦！**（`耶！过关啦！`） | `5529 → 6078 B` | `0.784 → 0.862 s` | `138.2 → 120.8 Hz` | `-8.7 → -6.7 dB` | `-37.6 → -40.4 dB` | `-2.30 dB` / `0.218` |

- **6 条人声总计**：`38,661 B`（`37.8 KB`）；**全 33 条 MP3 总计**：`127,219 B`（`124.2 KB <= 220 KB`）。
- **卡点与混合增益**：`soundEngine.js` 保持 `+40 / 42 / 45 / 48 ms` 消除黄金卡点、全清 `+65 ms`、通关 `+240 ms`，并将多行/高连击/全清/通关人声混合增益精细校准至 `0.96–1.00`，经单独与混音双轮亲耳复听全部丝滑融于消除光晕。

---

## 四、双锁 0 字节改动校验与全量门禁结果

1. **双锁 SHA-256 校验（38/38 全部 0 字节改动）**：
   - **11 个 v3 锁定文件**：`fx.js` / `drawTiles.js` / `renderer.js` / `levels.js` / `shapes.js` / `dealer.js` / `strings.js` / `layout.js` / `env.js` / `ads.js` / `project.config.json` — **0 字节改动**（`git diff 93f4130` 零变更）。
   - **27 条 v6 器乐音效 MP3**：`tap` / `pickup` / `place` / `place_big` / `invalid` / `clear_c1..c8` / `clear_multi_layer` / `gem_break` / `gem_hit_0..5` / `milestone_80` / `all_clear` / `win` / `tick` / `fail` / `revive` — **0 字节改动**（`git diff 93f4130` 零变更）。
2. **自动化门禁全绿**：
   - 单元测试 `npm test`：**`19/19 PASS`**（新增第 19 项 v7 播音员人声措辞、单条 `4–10 KB` 轻量及 0 英文契约校验）。
   - 三视口独立门禁 `scripts/verify-video-exp.mjs`（`390×844` / `375×667` / `360×800`）：**`0` Console / `0` PageError / `0` HTTP 报错**、微信胶囊最小净空 **`10px` 0 遮挡**、44 条 Canvas 文本 **0 英文字母**。
3. **三联对比短片、8 组 A/B 短片与 3 分钟立体声真 MP3 E2E**：
   - **声线海选短片**：`docs/video-exp-v7-voice-evidence/voice-casting-audition.mp4`（`668,703 B`，4 组候选直接对照原版 `"Good!" / "Unbelievable!"`，已抽音亲耳听完）。
   - **《原版 vs v6 vs v7》人声三联对比短片**：`26.34 s`，`4.35 MB`（`4,564,578 B`），`mean=-17.3 dB / max=-1.7 dB`，SHA-256 `16351cb368127cff66eea513a912b3b09c73bdb44911ed9342bf03ed556c4086`，双份存 `docs/video-exp-v7-voice-evidence/voice-triple-compare-orig-v6-v7.mp4` 与 `/Users/shangguan/Downloads/wx-exp-v7-voice-triple-compare.mp4`（已全片亲耳复听通过）。
   - **8 组《原版 vs v7》立体声 A/B 对比短片**：`28.86 s`，`3.19 MB`（`3,347,772 B`），`mean=-19.3 dB / max=-2.1 dB`，SHA-256 `2a2908e20b971bd22a4fcf0d5e069f56ca950b9bddc34ffca0ba82f3a029a6e0`，双份存 `docs/video-exp-v7-voice-evidence/sfx-ab-original-vs-v7.mp4` 与 `/Users/shangguan/Downloads/wx-exp-v7-sfx-ab-compare.mp4`（已全片亲耳复听通过）。
   - **3 分钟立体声真 MP3 E2E 视频**：`183.92 s`，`390×844` H.264 + AAC 44.1 kHz Stereo，`12.99 MB`（`13,621,048 B`），`mean=-21.1 dB / max=-1.8 dB`，SHA-256 `af3ea898d7846d3bf53ec1a32b117fce961f7794f0ab210b7e6caf5f3f52e8f5`，捕获混音 **`610`** 条真实立体声 MP3 事件含 **`56`** 条 v7 磁性中文游戏播报（`漂亮 ×15`、`太棒啦 ×13`、`完美 ×9`、`不可思议 ×14`、`全清啦 ×2`、`过关啦 ×3`）；全程 51 轮 153 块 **`1×1 = 0/153 (0.00%)`**、`1×2 = 0.65%`、平均 `4.92` 格、多行同消 `11` 次含 `2` 次十字同消，通关 L1–L3、L4 真实死局→取消不变→4×4 爆破清 12 格救盘→经典模式 56 步，0 报错 0 英文（已抽听两段共 45 秒实战混音通过）；双份存 `docs/video-exp-v7-voice-evidence/e2e-v7-voice-announcer-390x844-3min.mp4` 与 `/Users/shangguan/Downloads/wx-exp-video-from-scratch-v7-voice-e2e-3min.mp4`。
4. **测试号官方 CLI 预览码**：
   - AppID `wx91b93b31d0145e09`（未触碰正式号 `wxc7fd8fd8b4292315`），Service Port `29361` 保持开启；编译包体仅 **`248.5 KB`（`254,489 B`）**；470×470 JPEG 二维码存 `/Users/shangguan/Downloads/wx-exp-video-from-scratch-v7-voice-preview-qr.jpg`（SHA-256 `994b54abb0a47535e855bc9d61d5e27ef13ce7554961aca7a12321c3b11bb59d`）。
