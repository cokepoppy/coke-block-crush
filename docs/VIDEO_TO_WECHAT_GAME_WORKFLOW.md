# 手机录屏 → 微信小游戏从零复刻标准化工作流（Video-to-WeChat-Game Workflow）

> **首轮端到端实测验证**：2026-12-19 · 分支 `wx/exp/video-to-game-from-scratch-v1` · 基于 `625 MiB / 5分46秒` iOS 实机录屏，单轮 Gemini Pro（`Neon + Task`，`supervise_enabled = false`）从零独立交付原生 Canvas 2D 微信小游戏 **`方块爆破`**（整包 `84.3 KB`，零旧代码、零外部 CDN、零英文残留、三视口胶囊 0 遮挡、8/8 单测通过、183.56s 有声 E2E 全通、测试号 `wx91b93b31d0145e09` 出码成功）。

---

## 一、核心理念：脱离历史包袱，以真机有声视频为唯一事实来源

1. **隔离实验分支 + 空白壳子**：永远在独立分支操作，不继承旧引擎/旧音频/旧关表，仅向 Gemini 提供极简合规的微信壳子（`project.config.json` 测试号 `wx91b93b31d0145e09` + `game.json`），让模型轻装上阵从零写出高内聚原生 Canvas 2D 工程。
2. **「低码率完整有声视频 + 高清关键帧拼图 + 极简提示词」三位一体投喂**：
   - 完整有声 MP4 让 Gemini 既能用 `ffmpeg` 按任意时间戳抽帧，又能用 STFT/频谱分析原版真实 BGM 节拍与连击升调音阶；
   - 60 张 `540px` 关键帧 + 3 张带时间戳拼图索引（`contact-sheet-01..03.jpg`）让模型开局 10 秒内即可看清全片关卡结构、材质与 UI 层次；
   - 严控总投喂包 `< 35 MB`（实测 `22.45 MB`），保证 Chrome 自动上传秒过不超时。
3. **单轮精品 + 机器铁闸 + 3 分钟有声 E2E**：关闭自动监工（`supervise_enabled = false`），单轮自然结束即回收原包逐字节校验导入，再用独立脚本强过「零英文、胶囊避让、对比展板、3 分钟有声实操、微信 CLI 测试号出码」五道门禁。

---

## 二、6 步标准执行 SOP

### Step 1：视频预处理与投喂打包（可复用任意手机录屏）

```bash
node scripts/prepare-video-to-game-handoff.mjs \
  --input "/path/to/ScreenRecording.mp4" \
  --out-dir "/tmp/video-to-game-handoff" \
  --prompt-out "docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt" \
  --appid "wx91b93b31d0145e09" \
  --target-video-mb 24
```

脚本自动产出 4 项标准件：
1. `ios-gameplay-full-with-audio.mp4`（`<= 35 MB`，实测 `20.41 MB`，`360×784 @ 15fps` H.264 + AAC `64k / 44.1 kHz`，保留完整真音轨并自动过 `volumedetect`）；
2. `video-study-keyframes-and-scaffold.zip`（`<= 10 MB`，实测 `2.15 MB`，含均匀 + 场景突变去重后的 60 张 `540px` 高清关键帧、3 张带时间戳拼图索引 `contact-sheet-01..03.jpg`、空白微信壳子及 `VIDEO_STUDY_MANIFEST.json`）；
3. `video-to-game-combined-handoff.zip`（`< 38 MB`，实测 `22.45 MB`，适配 `coke-agent-team` 单文件 `attach-zip` 接口）；
4. `docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt`（精炼从零复刻提示词，明确三大微信硬底线与核心爽感算法）。

> **视觉自检**：派发前先用图片查看工具肉眼核对 `contact-sheet-01..03.jpg`，确认关键页面清晰无误，必要时在提示词中补强核心特色（如红底 Fever 模式、里程碑飘带、双/三宝石飞入等）。

---

### Step 2：调度空闲 Gemini Pro（`Neon + Task`，单轮无监工）

1. 先查 `GAME_AGENT_LEDGER.md` 与 `GET http://100.87.104.2:4310/api/accounts`，挑选在线且 `working_tasks === 0` 的 Pro 账号（本次：`tanzeelaarthur@gmail.com` / `acc_e20b44d92e3d`）。
2. **关键路径约束**：`coke-agent-team` 的 Chrome MCP 文件上传仅允许其配置工作区根目录内的文件，需先将打包好的 ZIP 拷贝到：
   `/Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-to-game-combined-handoff.zip`
3. 调 `POST /api/tasks` 创建任务（`supervise_enabled: false`，`task_type: "chat_task"`），再调 `POST /api/tasks/:id/attach-zip`（`preferred_model: "Neon"`，`require_task_mode: true`，`chat_url: "https://gemini.google.com/app"`），并在派发后再次 `PATCH` 锁定 `supervise_enabled: false`。
4. 使用 `schedule` 工具每 4 分钟触发一次 `POST /api/sync` + `GET /api/tasks/:id`，耐心等待自然转 `idle`（本次耗时约 26 分钟）。

---

### Step 3：安全拉包与逐字节原样导入

1. 调用 `POST /api/tasks/:id/pull-artifact` 时务必传 `{"from_chrome": true, "sync_mac1": false, "auto_github": false}`（防止自动新建独立 GitHub 仓库）。
2. 校验下载 ZIP 的 `SHA-256` 与 Gemini 回复中声明的校验值 100% 一致（本次：`8b70fe97cb71b1f7a5f9ad893437d4cbd042f02a20d0242596c6f9df45e4222c`）。
3. 清理实验分支历史包袱后解压导入，逐文件比对 ZIP 内外全部文件的 `SHA-256`（本次 `24/24` 逐字节一致），执行 `node --check` 与 `npm run test:unit`（本次 `8/8 PASS`），并单独打一笔纯净的 `gemini(...)` 导入提交。

---

### Step 4：独立工程门禁与原版 vs 实机对比展板

```bash
node scripts/verify-video-exp.mjs
```

强制通过 4 项独立校验：
1. **三视口零报错**（`390×844`、`375×667`、`360×800`：`consoleErrors = 0`、`pageErrors = 0`、`httpErrors = 0`）；
2. **微信右上胶囊 0 遮挡**（三视口全部顶栏按钮与 `menuButton` 重叠数 `= 0`，垂直净空 `>= 10px`）；
3. **运行时动态零英文拦截**：在浏览器中拦截 `CanvasRenderingContext2D.prototype.fillText / strokeText`，走遍全部页面（主大厅、设置、冒险地图、L1/L2/L2 热潮/L3、经典模式、死局倒计时、失败、通关），断言所有绘制文本中 `/[A-Za-z]/` 命中数为 **0**（本次拦截 44 条去重文本，0 处英文）；
4. **高清并排对比展板**：自动生成 `docs/video-exp-evidence/video-vs-live-compare.png` 并人工肉眼审图确认排版、材质与配色无异常。

---

### Step 5：3 分钟（175~195s）有声真拖拽 E2E 验收视频

```bash
node scripts/record-video-exp-e2e-3min.mjs
```

严格遵循 `memory/wx-pitfalls-and-gates.md` 第三节：
- 视口锁定 `390×844`，仅在测试页 DOM 注入金色触控光点与拖拽尾迹，绝不污染游戏源码；
- 走完真实玩家全链路：主大厅/设置 → 冒险地图 → 连续实操通关 L1/L2/L3（含 5 次全清棋盘、连击 ×12、猩红 Fever 热潮）→ L4 真实空间死局 → 取消模拟激励广告验证盘面 100% 不变 → 完整观看模拟激励广告清理中央 4×4 救盘并继续落子 → 经典无尽模式；
- 实时采集 `SoundEngine._playTone` 全量 BGM + SFX 事件（本次 `1,245` 条）离线精确合成为 `44.1 kHz` 16-bit PCM WAV 并软限幅归一，`ffmpeg` 封装 H.264/AAC `-crf 24 +faststart`；
- 强制通过 `ffprobe`（`183.56s`，`9.11 MB <= 15 MB`，`h264 + aac`）+ `ffmpeg volumedetect`（`max_volume = -5.4 dB > -20 dB`），双份归档至 `docs/video-exp-evidence/` 与 `~/Downloads/`。

---

### Step 6：微信测试号官方 CLI 预览出码（绝不碰正式号）

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli preview \
  --project "$(pwd)/wechat-minigame" \
  --qr-format image \
  --qr-output "/Users/shangguan/Downloads/wx-exp-video-from-scratch-v1-preview-qr.jpg" \
  --port 29361
```

> **实测避坑**：
> - 严禁传 `--info-output` 搭配 `--qr-format image`（在当前版本微信 CLI 下易触发 `code 17: 二维码输出路径无效或不存在`），显式指定 `--port 29361` 即可稳定 14 秒编译出 470×470 JPEG 预览码；
> - 确认 `wechat-minigame/project.config.json` 始终为测试号 `wx91b93b31d0145e09`，绝不执行正式号 `upload`；
> - 保持 Service Port `29361` 开启，最后推送独立实验分支并同步更新 `GAME_AGENT_LEDGER.md`。
