# 《方块爆破大师》v1.5 商业级真实原声乐器采样音效报告（Item #54）

> **实验分支**：`wx/exp/v1.5-acoustic-studio-audio`（基于并行线 B `wx/exp/audio-direct-slice-runtime-debug` `a725af6` 派生，彻底清除原版直切脚本与版权实验残留，保持测试号 `wx91b93b31d0145e09`，严守隔离红线未触碰正式号 `wxc7fd8fd8b4292315`/`main`/历史分支）  
> **核心突破**：彻底告别 Python 正弦波/噪声数学硬算，同时 0 字节原版录屏切片残留；使用 **100% 合法 MIT 开源真实原声乐器采样音源 + macOS 原生 CoreAudio `AVAudioEngine`/`AVAudioUnitSampler` 录音棚离线渲染**，原创演奏并母带封装全部 27 条纯 CBR（`0xFF 0xFB`）商业级消除音效，完整继承并行线 B 实证无 Bug 的 **6 项微信真机运行时音频加固**。

---

## 1. 合法真实原声乐器音源与零侵权合规声明

1. **主采样音源（100% 合法可商用免版税）**：
   - **`MuseScore_General.sf2` v0.2**（来源：`https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf2`，**MIT License**；原作者与致谢：FluidR3 by Frank Wen © 2000–02, 2008；FluidR3Mono by Michael Cowgill © 2014–17；MuseScore_General 适配 by S. Christian Collins © 2018–19；Temple Blocks by Ethan Winer © 2002；离线缺省优雅回退 macOS 系统 CoreAudio `gs_instruments.dls`）。
   - **渲染引擎**：原生 Swift CoreAudio 离线渲染器 [`scripts/acoustic_studio_renderer.swift`](../scripts/acoustic_studio_renderer.swift)（`AVAudioEngine.enableManualRenderingMode(.offline)` + `AVAudioUnitSampler` + `AVAudioMixerNode` + `AVAudioUnitReverb`，`32`-frame `0.725ms` 音符精度，44.1 kHz 32-bit Float 立体声直出）。
   - **编曲与母带管线**：[`scripts/generate-v15-acoustic-studio-audio.py`](../scripts/generate-v15-acoustic-studio-audio.py)（全流程零 `sin()` 振荡器/白粉噪合成）。
2. **彻底清除原版切片残留（0 字节侵权音频）**：
   - 已从本分支彻底 `git rm` 移除：`scripts/slice-original-audio-exp.py`、`scripts/build-audio-direct-slice-compare.mjs`、`scripts/record-audio-direct-slice-e2e-3min.mjs`、`docs/AUDIO_DIRECT_SLICE_EXP_REPORT.md`、`docs/audio-direct-slice-exp-evidence/`、`docs/audio-direct-slice-debug-evidence/`，并写入单测 Test #32 永久防回流断言。
3. **0 字节硬锁定核验（`git diff --stat a725af6 -- wechat-minigame/`）**：
   - `wechat-minigame/` 下 **仅变更 `assets/sfx/` 内 27 条器乐 MP3**；
   - 全部 R6/v1.4.0 视觉、莫奈大画幅↔96 块轮廓拼图、波浪动效、紫小怪里程碑、单手微物理/震动、三块连招发牌、转发分享、游戏圈、真实双广告位、6 项微信真机音频引擎加固（`soundEngine.js`、`gameState.js`）、`project.config.json`（`wx91b93b31d0145e09`）及全部 **6 条中文人声（`voice_*.mp3`）** 均 **0 字节未动**；BGM 与语音播报继续默认关闭。

---

## 2. 27 条真实原声乐器编曲配方

全部 27 条音效统一采用同一间小/中木厅原声录音棚声场（`AVAudioUnitReverb` `4.5%–18%` 轻湿比），绝不使用笨重低音钢琴柱式和弦（0 `duang`）或非整数倍金属钟琴（0 打铁味）：

| 分组 | 文件清单 | 真实乐器编配 | 声学听感设计要点 |
| --- | --- | --- | --- |
| UI 轻点 / 倒计时 | `tap.mp3`, `tick.mp3` | 原声木块 Woodblock (GM 115) + 极轻马林巴木腔 (GM 12) | 95ms 清脆温润短促，无金属尖刺 |
| 抓起方块 | `pickup.mp3` | 原声木块 + 花梨木马林巴 `11ms` 极速上行双音 (`D5→G5`) | 一体化指尖轻拾 Q 弹木感 |
| 落块 / 大块落盘 | `place.mp3`, `place_big.mp3` | Woodblock + GM 低音木块 (`MIDI 77`)/低音邦戈 + 花梨木马林巴 (`D4/C4`) | 严丝合缝入盘木质「TOK」声，穿透手机 320Hz 微喇叭不闷不轰 |
| 非法弹回 | `invalid.mp3` | 柔力度木块 + 马林巴下行双叩 (`G4→D4`) | 温和礼貌，无刺耳错误蜂鸣 |
| **8 级消除连击** | `clear_c1.mp3` ~ `clear_c8.mp3` | **花梨木马林巴 (GM 12, L -0.18) + 交响竖琴 (GM 46, R +0.22) + 非洲卡林巴 (GM 108) + 轻木块起音点缀** | `C5→D5→E5→F5→G5→A5→B5→C6` 8 级大调三和弦 **`17→14.2ms` 丝滑轻琶音滚奏**，像水波荡开越连越明亮，C4+ 柔和叠加高八度余韵 |
| 多行/十字叠层 | `clear_multi_layer.mp3` | 双轨左右宽声场交响竖琴 (`±0.45`) 五声上行滑奏 + 尼龙古典吉他 (GM 24) 暖底 | 与 `clear_c*` `+14ms` 无缝融合成华丽扫盘感 |
| 宝石破箱 & 6 级飞入 | `gem_break.mp3`, `gem_hit_0..5.mp3` | 非洲卡林巴 (GM 108) + 交响竖琴 + 轻马林巴（`C5→D5→E5→G5→A5→C6`） | 圆润晶莹如木上水珠，0 铁三角刺耳感 |
| 里程碑 / 全清 / 过关 | `milestone_80.mp3`, `all_clear.mp3`, `win.mp3` | 花梨木马林巴主旋律 + 交响竖琴 Cmaj9 宽立体声长琶音 + 尼龙吉他暖底 + 卡林巴星光点缀 | 音乐厅级温暖雀跃，成就感十足 |
| 失败 / 救盘复活 | `fail.mp3`, `revive.mp3` | `fail`: 马林巴+尼龙吉他三音温和叹息；`revive`: 交响竖琴 8 音英雄上行扫弦 + 马林巴与木块齐奏 | 情绪自然贴切、救盘充满活力 |

---

## 3. 两轮双设备亲耳盲听打磨实录（全频段 + 手机微喇叭 EQ）

每轮均同步导出全频段立体声与手机微喇叭模拟 EQ（`highpass=f=320, equalizer=f=2900:width_type=q:width=1.4:g=4.5, lowpass=f=6500`）经 `read_file` 亲耳盲听审定：

1. **第 1 轮盲听发现的 5 处细节问题**：
   - `place.mp3` 低音马林巴 `A3 (220Hz)` 落入 `<260Hz` 占比 `83.31%`，在手机 320Hz 高通模拟下偏空偏闷；
   - `pickup.mp3` `17ms` 双音略显两段感；
   - `clear_c1..c3` 竖琴光晕偏克制，而 `clear_c6..c8` 高八度力度略亮；
   - `clear_multi_layer.mp3` 高音竖琴滑奏 `2.8–6.5kHz` 达 `3.97%`；
   - `tick.mp3` 叠加 Claves 导致 `2.8–6.5kHz` 达 `4.68%` 略显尖利。
2. **第 2 轮精准调音与复听确认**：
   - 抬升 `place`/`place_big` 马林巴木腔至 `D4/C4` 并微调木块音高与高通，`place.mp3` `<260Hz` 从 `83.31%` 降至 **`0.1%`**，手机微喇叭外放立体清脆「TOK！」感拉满；
   - 收紧 `pickup` 间隔 `17ms → 11ms`（`D5→G5`），成为一体化指尖轻拾手感；
   - 收紧 `clear_c1..c8` 滚奏间隔至 `17→14.2ms`，增强 C1–C3 竖琴光泽并柔化 C6–C8 高八度力度；
   - 柔化 `clear_multi_layer` 顶音与 4.6kHz 柔滚降（`2.8–6.5kHz` `3.97% → 0.55%`），`tick` 改纯木块+马林巴（`4.68% → 0.52%`）；
   - **第 2 轮双设备复听 + R7 vs v1.5 对比片与 16 秒实时引擎采集实录亲耳确认**：全频段与手机外放模拟下全 27 条温润、自然、清脆上头，0 打铁、0 `duang`、0 塑料味、0 削波。

---

## 4. 全量合规、频谱与自动化验收汇总

- **纯 CBR 无头封装与控包校验**：
  - 全 27 条器乐 MP3 均以 `-map_metadata -1 -id3v2_version 0 -write_xing 0 -c:a libmp3lame -b:a 64k -ar 44100 -ac 2 -joint_stereo 1` 封装，首字节 **100% 为 `0xFF 0xFB`**，0 ID3v2 / 0 Xing-Info；
  - 27 条原声 SFX 合计 **`100,293 B`（`97.9 KB`）** + 6 条锁定中文人声 **`38,897 B`（`38.0 KB`）** = **33 条总计 `139,190 B`（`135.9 KB <= 180.0 KB`）**；
  - 全 27 条严苛 FFT 零例外通过：**温润带 `120–2400 Hz = 99.0%–99.9%`（全部 `>=95%`）**、**`2.8–6.5 kHz = 0.02%–1.03%`（全部 `<1.5%`）**、**单频尖峰 `0.0008%–0.2450%`（全部 `<0.35%`）**。
- **单测与三视口 E2E 门禁**：
  - 全工程单测：**`33/33` PASS**（含 Test #32 零切片残留+原声管线+严格 FFT 门禁，及 Test #33 六大微信真机运行时全链路仿真断言）；
  - 三视口 Playwright E2E（`390×844` / `375×667` / `360×800`）：**3/3 PASS**（0 Console/Page/HTTP Error、0 英文、胶囊净空 `10px`、33/33 MP3 HTTP 200 且 33/33 `decodeAudioData` 成功、`bgmDefault=false`、`voiceDefault=false`、`synthFallback=0`、`bgmSteps=0`）。
- **交付物归档清单**：
  1. **R7 (`v1.4.0`) vs v1.5 真实原声对比 + 16s `soundEngine._masterOutput` 实时连消实录**：
     - `docs/v15-acoustic-studio-evidence/r7-vs-acoustic-studio-compare.mp4`
     - `/Users/shangguan/Downloads/wx-exp-v15-acoustic-studio-compare.mp4`
     - `40.03s`、`3.04 MB`、`mean=-16.3 dB / max=-1.9 dB`、SHA-256 `e61a6f7dad47f578fd9d1478c7f9edacb6de60f1705c1aa67932c0bc608560f5`（实时采集段 `22` 步 `10` 次消除、峰值 `-1.86 dBFS`、`synthFallback=0`、`bgmSteps=0`，已双设备亲耳核听）。
  2. **3 分钟真 MP3 立体声有声 E2E 验收视频**：
     - `docs/v15-acoustic-studio-evidence/e2e-acoustic-studio-390x844-3min.mp4`
     - `/Users/shangguan/Downloads/wx-exp-v15-acoustic-studio-e2e-3min.mp4`
     - `183.96s`、`390×844` H.264 + AAC 44.1 kHz Stereo、`13.22 MB`、`mean=-19.5 dB / max=-2.1 dB`、SHA-256 `55a251f0c2f295c731a2c3d858864c3fe7a46554f13000d51e7729e082a65ae3`（捕获 `560` 条真 MP3 事件、0 BGM、前 66s 语音默认关期间 0 条人声 / 200 条原声 SFX、通关 L1–L3 最高 17 连击 + 10 次全清、L4 真死局三路径救盘清 12 格、经典 67 步 3,345 分、53 轮 159 块 `1×1=0.00%`、0 报错 0 英文；已抽 30s MP3 亲耳复听 + 帧图核验）。
  3. **微信官方 CLI 测试号预览出码（`wx91b93b31d0145e09`，Port `29361` 保持开启）**：
     - 整包体积：**`395.0 KB`（`404,489 B`）**；
     - 预览二维码：`/Users/shangguan/Downloads/wx-exp-v15-acoustic-studio-preview-qr.jpg`（`46,709 B`，SHA-256 `ac91025e5d712989d49d3f6c465e674844e50f926859f9b20bf3cc28741265cf`，已 `read_file` 肉眼确认清晰可读）。
