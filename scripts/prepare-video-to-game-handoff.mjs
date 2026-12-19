#!/usr/bin/env node
/**
 * Generic, reusable Video-to-WeChat-Game handoff packager.
 *
 * Given any mobile gameplay screen recording (.mp4/.mov), produces:
 *   1. Full-length audible low-bitrate video (`ios-gameplay-full-with-audio.mp4`, <= 35 MB)
 *      preserving original aspect ratio (even width/height), 15 fps H.264 + AAC 64k 44.1 kHz audio.
 *   2. High-res keyframe atlas (`keyframes/*.jpg`, 540px wide) combining uniform sampling +
 *      scene-change detection (deduplicated to ~45-65 frames) + 2-3 timestamp-annotated
 *      contact sheets (`contact-sheets/contact-sheet-01..03.jpg`), bundled with a clean,
 *      zero-legacy WeChat Mini Game scaffold (`project.config.json` with test AppID, `game.json`,
 *      `README.md`) into `video-study-keyframes-and-scaffold.zip` (<= 10 MB).
 *   3. Combined single-attachment bundle `video-to-game-combined-handoff.zip` (< 38 MB) for
 *      single-file upload pipelines (e.g. coke-agent-team `/api/tasks/:id/attach-zip`), containing
 *      the audible video, keyframes, contact sheets, manifest, and clean WeChat scaffold.
 *   4. Clean, zero-legacy from-scratch Gemini prompt (`docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt`).
 *
 * Usage:
 *   node scripts/prepare-video-to-game-handoff.mjs \
 *     --input "/path/to/recording.mp4" \
 *     --out-dir "/tmp/video-to-game-handoff" \
 *     --prompt-out "docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt" \
 *     --appid "wx91b93b31d0145e09" \
 *     --target-video-mb 24
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const DEFAULT_INPUT =
  "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/ScreenRecording_12-19-2026 15-59-52_1.mp4";
const DEFAULT_OUT_DIR = "/tmp/video-to-game-handoff";
const DEFAULT_PROMPT_OUT = path.resolve(process.cwd(), "docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt");
const DEFAULT_APPID = "wx91b93b31d0145e09";

function parseArgs(argv) {
  const opts = {
    input: DEFAULT_INPUT,
    outDir: DEFAULT_OUT_DIR,
    promptOut: DEFAULT_PROMPT_OUT,
    appid: DEFAULT_APPID,
    projectName: "wx-video-from-scratch-v1",
    targetVideoMb: 24,
    maxVideoMb: 35,
    maxZipMb: 10,
    maxCombinedMb: 38,
    videoWidth: 360,
    videoFps: 15,
    audioBitrateKbps: 64,
    keyframeWidth: 540,
    uniformStepSec: 6,
    sceneThreshold: 0.28,
    maxKeyframes: 60,
    minGapSec: 2.2,
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === "--input" || arg === "-i") opts.input = next();
    else if (arg === "--out-dir" || arg === "-o") opts.outDir = next();
    else if (arg === "--prompt-out") opts.promptOut = path.resolve(next());
    else if (arg === "--appid") opts.appid = next();
    else if (arg === "--project-name") opts.projectName = next();
    else if (arg === "--target-video-mb") opts.targetVideoMb = Number(next());
    else if (arg === "--max-video-mb") opts.maxVideoMb = Number(next());
    else if (arg === "--video-width") opts.videoWidth = Number(next());
    else if (arg === "--keyframe-width") opts.keyframeWidth = Number(next());
    else if (arg === "--uniform-step") opts.uniformStepSec = Number(next());
    else if (arg === "--max-keyframes") opts.maxKeyframes = Number(next());
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node scripts/prepare-video-to-game-handoff.mjs --input <mp4> [--out-dir /tmp/video-to-game-handoff] [--prompt-out docs/VIDEO_TO_GAME_GEMINI_PROMPT.txt] [--appid wx91b93b31d0145e09]"
      );
      process.exit(0);
    }
  }
  return opts;
}

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function ensureEven(n) {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

function formatTs(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  const tenth = Math.floor((s - Math.floor(s)) * 10);
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${tenth}`;
}

function probeVideo(inputPath) {
  const raw = run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration,size,bit_rate:stream=index,codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels",
    "-of",
    "json",
    inputPath,
  ]);
  const info = JSON.parse(raw);
  const vStream = (info.streams || []).find((s) => s.codec_type === "video");
  const aStream = (info.streams || []).find((s) => s.codec_type === "audio");
  if (!vStream) throw new Error(`No video stream found in ${inputPath}`);
  return {
    duration: Number(info.format?.duration || 0),
    sizeBytes: Number(info.format?.size || fs.statSync(inputPath).size),
    width: Number(vStream.width),
    height: Number(vStream.height),
    videoCodec: vStream.codec_name,
    hasAudio: Boolean(aStream),
    audioCodec: aStream?.codec_name || null,
    sampleRate: aStream ? Number(aStream.sample_rate) : null,
    channels: aStream ? Number(aStream.channels) : null,
  };
}

function transcodeAudibleVideo(inputPath, outputPath, meta, opts) {
  const outW = ensureEven(opts.videoWidth);
  const outH = ensureEven((meta.height / meta.width) * outW);
  const dur = Math.max(1, meta.duration);

  // Adaptive video bitrate so final file lands cleanly around targetVideoMb (e.g. 22-26 MB)
  // while leaving headroom for 64k audio + MP4 container overhead (~3%).
  const targetTotalKbps = (opts.targetVideoMb * 8 * 1024 * 0.94) / dur;
  const audioKbps = meta.hasAudio ? opts.audioBitrateKbps : 0;
  let videoKbps = Math.round(Math.max(260, Math.min(540, targetTotalKbps - audioKbps)));
  let maxRateKbps = Math.round(videoKbps * 1.25);
  let bufSizeKbps = Math.round(videoKbps * 2.2);

  for (let attempt = 0; attempt < 3; attempt++) {
    const args = [
      "-y",
      "-i",
      inputPath,
      "-vf",
      `scale=${outW}:${outH}:flags=lanczos,fps=${opts.videoFps}`,
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-pix_fmt",
      "yuv420p",
      "-b:v",
      `${videoKbps}k`,
      "-maxrate",
      `${maxRateKbps}k`,
      "-bufsize",
      `${bufSizeKbps}k`,
      "-movflags",
      "+faststart",
    ];
    if (meta.hasAudio) {
      args.push("-c:a", "aac", "-b:a", `${audioKbps}k`, "-ac", "1", "-ar", "44100");
    } else {
      args.push("-an");
    }
    args.push(outputPath);

    console.log(
      `[video] Transcoding ${outW}x${outH} @ ${opts.videoFps}fps, v=${videoKbps}k, a=${audioKbps}k (attempt ${attempt + 1})...`
    );
    run("ffmpeg", args, { stdio: "pipe" });

    const outSizeMb = fs.statSync(outputPath).size / (1024 * 1024);
    console.log(`[video] Output size: ${outSizeMb.toFixed(2)} MB`);
    if (outSizeMb <= opts.maxVideoMb) {
      return { width: outW, height: outH, videoKbps, audioKbps, sizeBytes: fs.statSync(outputPath).size };
    }
    // Scale down bitrate if somehow over cap
    videoKbps = Math.max(180, Math.floor(videoKbps * ((opts.maxVideoMb * 0.85) / outSizeMb)));
    maxRateKbps = Math.round(videoKbps * 1.2);
    bufSizeKbps = Math.round(videoKbps * 2.0);
  }

  throw new Error(`Transcoded video exceeded ${opts.maxVideoMb} MB after 3 attempts`);
}

function detectVolumeStats(videoPath) {
  let stderr = "";
  try {
    execFileSync("ffmpeg", ["-i", videoPath, "-af", "volumedetect", "-f", "null", "-"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    stderr = String(err.stderr || "");
  }
  // ffmpeg prints volumedetect to stderr even on exit 0; capture via spawn/redirect trick:
  const out = execFileSync(
    "sh",
    ["-c", `ffmpeg -hide_banner -i ${JSON.stringify(videoPath)} -af volumedetect -f null - 2>&1`],
    { encoding: "utf8" }
  );
  const text = out + stderr;
  const meanMatch = text.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = text.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

function detectSceneChangeTimestamps(videoPath, threshold) {
  // Run fast scene detection on the already-scaled 360px video!
  const cmd = `ffmpeg -hide_banner -i ${JSON.stringify(videoPath)} -vf "select='gt(scene,${threshold})',showinfo" -f null - 2>&1`;
  const out = execFileSync("sh", ["-c", cmd], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const ts = [];
  for (const line of out.split("\n")) {
    const m = line.match(/pts_time:\s*([\d.]+)/);
    if (m) ts.push(Number(m[1]));
  }
  return ts;
}

function buildKeyframeSchedule(duration, sceneTimestamps, opts) {
  const candidates = [];

  // Always include key intro timestamps (0.5s, 2.0s, 4.0s) so launch/splash/home are guaranteed
  for (const t of [0.5, 2.0, 4.0]) {
    if (t < duration - 0.5) candidates.push({ t, source: "intro", priority: 3 });
  }

  // Uniform sampling every uniformStepSec (default 6s)
  for (let t = opts.uniformStepSec; t < duration - 1.0; t += opts.uniformStepSec) {
    candidates.push({ t: Number(t.toFixed(2)), source: "uniform", priority: 1 });
  }

  // Final moments
  if (duration > 3) {
    candidates.push({ t: Number((duration - 1.5).toFixed(2)), source: "outro", priority: 3 });
  }

  // Scene changes
  for (const st of sceneTimestamps) {
    if (st > 0.8 && st < duration - 0.8) {
      candidates.push({ t: Number(st.toFixed(2)), source: "scene", priority: 2 });
    }
  }

  // Sort by priority desc, then timestamp asc, and deduplicate within minGapSec
  candidates.sort((a, b) => b.priority - a.priority || a.t - b.t);
  const picked = [];
  for (const cand of candidates) {
    if (picked.some((p) => Math.abs(p.t - cand.t) < opts.minGapSec)) continue;
    picked.push(cand);
    if (picked.length >= opts.maxKeyframes) break;
  }

  picked.sort((a, b) => a.t - b.t);
  return picked;
}

async function extractKeyframes(inputPath, keyframesDir, schedule, opts) {
  fs.mkdirSync(keyframesDir, { recursive: true });
  const extracted = [];
  const w = ensureEven(opts.keyframeWidth);

  for (let idx = 0; idx < schedule.length; idx++) {
    const item = schedule[idx];
    const num = String(idx + 1).padStart(2, "0");
    const tsTag = formatTs(item.t).replace(":", "m").replace(".", "s");
    const fileName = `kf-${num}-${tsTag}.jpg`;
    const outFile = path.join(keyframesDir, fileName);

    run(
      "ffmpeg",
      [
        "-y",
        "-ss",
        item.t.toFixed(2),
        "-i",
        inputPath,
        "-frames:v",
        "1",
        "-vf",
        `scale=${w}:-2:flags=lanczos`,
        "-q:v",
        "5",
        outFile,
      ],
      { stdio: "pipe" }
    );

    const stat = fs.statSync(outFile);
    extracted.push({
      index: idx + 1,
      timeSec: item.t,
      timestamp: formatTs(item.t),
      source: item.source,
      fileName,
      relPath: `keyframes/${fileName}`,
      absPath: outFile,
      sizeBytes: stat.size,
    });
  }

  return extracted;
}

async function buildContactSheets(frames, sheetsDir) {
  fs.mkdirSync(sheetsDir, { recursive: true });
  const cols = 5;
  const rows = 4;
  const perSheet = cols * rows; // 20 frames per contact sheet -> 3 sheets for ~55-60 frames
  const cellW = 240;
  const cellH = 522;
  const labelH = 30;
  const gap = 12;
  const pad = 20;
  const headerH = 54;

  const sheets = [];
  const totalSheets = Math.ceil(frames.length / perSheet);

  for (let s = 0; s < totalSheets; s++) {
    const slice = frames.slice(s * perSheet, (s + 1) * perSheet);
    const actualRows = Math.ceil(slice.length / cols);
    const canvasW = pad * 2 + cols * cellW + (cols - 1) * gap;
    const canvasH = pad * 2 + headerH + actualRows * (cellH + labelH) + (actualRows - 1) * gap;

    const composites = [];

    // Header banner SVG
    const startTs = slice[0]?.timestamp || "00:00.0";
    const endTs = slice[slice.length - 1]?.timestamp || "00:00.0";
    const headerSvg = Buffer.from(
      `<svg width="${canvasW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${canvasW}" height="${headerH}" fill="#0f172a"/>
        <text x="${pad}" y="35" fill="#f8fafc" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700">
          Video Study Contact Sheet ${s + 1}/${totalSheets}  |  Frames #${slice[0].index}-#${slice[slice.length - 1].index}  (${startTs} - ${endTs})
        </text>
      </svg>`
    );
    composites.push({ input: headerSvg, left: 0, top: pad / 2 });

    for (let i = 0; i < slice.length; i++) {
      const f = slice[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = pad + col * (cellW + gap);
      const y = pad + headerH + row * (cellH + labelH + gap);

      const thumbBuf = await sharp(f.absPath)
        .resize(cellW, cellH, { fit: "cover" })
        .jpeg({ quality: 82 })
        .toBuffer();
      composites.push({ input: thumbBuf, left: x, top: y });

      const badgeColor = f.source === "scene" ? "#f59e0b" : f.source === "intro" || f.source === "outro" ? "#38bdf8" : "#94a3b8";
      const labelSvg = Buffer.from(
        `<svg width="${cellW}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${cellW}" height="${labelH}" fill="#1e293b"/>
          <circle cx="14" cy="15" r="5" fill="${badgeColor}"/>
          <text x="26" y="20" fill="#f8fafc" font-family="Menlo, Monaco, monospace" font-size="14" font-weight="700">#${String(f.index).padStart(2, "0")}  ${f.timestamp}</text>
          <text x="${cellW - 8}" y="20" text-anchor="end" fill="#cbd5e1" font-family="Helvetica, Arial, sans-serif" font-size="12">${f.source}</text>
        </svg>`
      );
      composites.push({ input: labelSvg, left: x, top: y + cellH });
    }

    const fileName = `contact-sheet-${String(s + 1).padStart(2, "0")}.jpg`;
    const outPath = path.join(sheetsDir, fileName);

    await sharp({
      create: {
        width: canvasW,
        height: canvasH,
        channels: 3,
        background: { r: 15, g: 23, b: 42 },
      },
    })
      .composite(composites)
      .jpeg({ quality: 84, mozjpeg: true })
      .toFile(outPath);

    sheets.push({
      fileName,
      relPath: `contact-sheets/${fileName}`,
      absPath: outPath,
      frameRange: [slice[0].index, slice[slice.length - 1].index],
      timeRange: [startTs, endTs],
      sizeBytes: fs.statSync(outPath).size,
    });
  }

  return sheets;
}

function createCleanWechatScaffold(scaffoldDir, opts) {
  fs.mkdirSync(scaffoldDir, { recursive: true });

  const projectConfig = {
    description: "From-Scratch Video-to-WeChat-Mini-Game Experiment",
    compileType: "game",
    appid: opts.appid,
    projectname: opts.projectName,
    setting: {
      es6: true,
      enhance: true,
      postcss: false,
      minified: true,
      compileHotReLoad: true,
    },
    condition: {
      game: {},
    },
    isGameTourist: false,
  };

  const gameJson = {
    deviceOrientation: "portrait",
    showStatusBar: false,
  };

  const readme = [
    "# 空白微信小游戏实验壳子（零旧代码包袱）",
    "",
    "- 测试 AppID：`wx91b93b31d0145e09`（严禁修改为其他正式 AppID）",
    "- 本目录仅提供最小合规配置 `project.config.json` 与 `game.json`，**不包含任何历史游戏代码、旧关卡或旧音频引擎**。",
    "- 请完全基于视频与关键帧，从零设计并实现全新原生 Canvas 2D 微信小游戏（入口 `wechat-minigame/game.js`，支持 Node 单测 + 浏览器/Playwright 微信 Canvas 模拟运行与验证）。",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(scaffoldDir, "project.config.json"), JSON.stringify(projectConfig, null, 2) + "\n");
  fs.writeFileSync(path.join(scaffoldDir, "game.json"), JSON.stringify(gameJson, null, 2) + "\n");
  fs.writeFileSync(path.join(scaffoldDir, "README.md"), readme);
}

function zipDir(sourceDir, zipFilePath) {
  if (fs.existsSync(zipFilePath)) fs.unlinkSync(zipFilePath);
  run("zip", ["-rq", zipFilePath, "."], { cwd: sourceDir });
  return fs.statSync(zipFilePath).size;
}

function writePromptFile(promptPath, summary) {
  fs.mkdirSync(path.dirname(promptPath), { recursive: true });
  const prompt = `这是一个全新「只看真机录屏视频，从零复刻微信小游戏」的纯净实验任务。请彻底脱离一切历史旧代码、旧引擎、旧关表和冗余工程条框，把附件里的 iOS 真机录屏当作唯一事实来源，从零独立开发一款高质量、高爽感、原生 Canvas 2D 的微信小游戏！

【一、附件内容说明】
你收到的压缩包 \`video-to-game-combined-handoff.zip\` 内包含：
1. \`ios-gameplay-full-with-audio.mp4\`（完整 ${summary.durationText} / ${summary.video.width}×${summary.video.height} 有声实机录屏，保留原版真实背景音乐与全部音效）；
2. \`contact-sheets/contact-sheet-01..0${summary.contactSheets.length}.jpg\`（带时间戳标注的全程关键帧总览图）与 \`keyframes/\`（${summary.keyframes.length} 张 540px 高清关键帧，覆盖启动、主大厅、冒险关卡地图、前三关实玩、连消、全清、结算与模式界面）；
3. \`scaffold/\`（仅含测试号 \`${summary.appid}\` 的 \`project.config.json\` 与 \`game.json\` 空白壳子，零旧代码）；
4. \`VIDEO_STUDY_MANIFEST.json\`（视频参数与关键帧时间索引）。

请先在沙箱中解压，先看拼图总览与高清关键帧，并配合 \`ffmpeg\` 按需抽查任意时间点的高清画面与分析 \`ios-gameplay-full-with-audio.mp4\` 里的真实音频频谱、节拍与连击升调音阶，逐段吃透这款游戏再动手写代码。

【二、核心复刻目标：画面、手感、特效、音效与“恰到好处”的智能发牌灵魂】
1. **逐帧学习视频中的 UI、材质、操作与动画特效**：
   - 完整还原视频里展示的全部核心页面、立体方块质感与高光/阴影、8×8 棋盘网格与配色氛围、底部 3 块候选托盘、手指拖拽时的放大/抬升偏移、棋盘实时落点阴影预览与可消除行/列高亮预览、整行/整列粉碎粒子与震屏反馈、连击升调飘字、全清棋盘爆发庆祝、通关动画与模式切换。
   - **原版质感音频**：分析视频原声的音乐律动、方块拾取/落子/消除/连续消除升调音阶/全清/通关/失败音效质感，用纯程序化 WebAudio / 微信小游戏音频兼容合成 1:1 质感音效与柔和 BGM（严禁塞入大体积外部 MP3/WAV，保持包体极轻快、零外部 CDN）。
2. **核心爽感灵魂——棋盘感知智能发牌算法（Board-Aware Smart Assist Dealer）**：
   - 原版前三关最惊艳的爽感来源：系统会实时扫描当前 8×8 棋盘的空缺与“差一点就满”的行/列，给你发出 **“正好是你需要的那 3 个待摆放方块”**！一摆上去就“刷”一下大块连续消除，棋盘越消越整齐，甚至频繁触发 **「全清棋盘」** 的极致爽感！
   - 请在全新自研引擎中深度实现这种 **分阶段棋盘感知智能发牌器**：
     - **前期新手蜜月期（如 L1–L3 及每关开局阶段）**：实时枚举/搜索当前棋盘最优填补形态，高权重生成能精准补齐残行/残列、轻松触发 2~4 行大块连消乃至「全清棋盘」的 3 块组合（且严格保证 3 块至少存在合法可解摆放顺序，绝不出现莫名其妙的早死）；
     - **中后期关卡与经典无尽模式**：自然平滑过渡到“爽玩连消 + 策略博弈 + 真实空间死局与激励视频复活救盘”，绝不伪造死局，复活后真实变异盘面（如清除中央区域或刷新必解救援三块）让玩家立刻续命翻盘。

【三、微信小游戏唯三硬底线（必须 100% 满足）】
1. **微信右上角胶囊安全区零遮挡**：
   - 动态读取 \`wx.getMenuButtonBoundingClientRect()\`（及 \`getSystemInfoSync()\` 状态栏/安全区），所有页面顶部按钮、标题、图标、分数栏严格避开右上胶囊区（在 \`390×844\`、\`375×667\`、\`360×800\` 三视口下 0 遮挡、0 重叠）。
2. **100% 全简体中文，画面中严禁出现任何英文字母**：
   - 包括主界面大标题/Logo、模式按钮、活动倒计时（必须用 \`6天19时\` 而非 \`6d19h\`）、关卡标题、连击/夸赞飘字（如 \`漂亮！\` / \`超赞！\` / \`太棒了！\` / \`无敌！\` / \`连击 ×3\` / \`全清！\`）、设置面板、通关/失败/复活弹窗、加载提示等，**全游戏可见界面 0 个英文字母**（仅允许中文、纯数字与标点符号）。
3. **原生可运行微信小游戏 + 安全空置广告适配器**：
   - 保持 \`wechat-minigame/project.config.json\` 使用测试 AppID \`${summary.appid}\`（切勿修改），\`wechat-minigame/game.js\` 为原生可运行 Canvas 2D 入口（无外部 CDN、包体精简，同时保留轻量本地浏览/Playwright 测试入口如 \`index.html\` 或独立测试页以便验证）。
   - 保留干净的广告适配层（激励视频复活 / 插屏 / Banner），所有广告位 ID 默认留空 \`""\` 并支持本地开发/测试环境安全静默降级或模拟观看回调（取消广告时盘面 100% 不变，完整观看后才真实救盘）。

【四、交付清单与自测要求】
请在本轮一次性高质量完成全部开发、单测与端到端自验，并直接提供以下交付物：
1. **完整可运行的全新工程源码 ZIP 附件**（排除 \`node_modules\` 和 \`.git\`，建议命名 \`video-to-game-from-scratch-v1-source.zip\`），并在回复中附上该 ZIP 的 **\`SHA-256\` 校验值**；
2. 仓库根目录需包含清晰的 \`wechat-minigame/\`（含可直接运行于微信开发者工具的 \`game.js\`、\`game.json\`、\`project.config.json\` 及源码模块）、\`package.json\`、自动化单测（含棋盘感知智能发牌算法验证、前三关连消/全清概率验证、死局与复活验证、全界面零英文文案扫描）以及轻量浏览器/微信 Canvas 模拟调试入口；
3. **\`docs/VIDEO_TO_GAME_REPORT.md\`**：清晰记录你从 5 分 46 秒真机视频中学到的 UI 结构、配色材质、动画特效、音效与音阶特征、关卡设计、棋盘感知智能发牌算法原理，以及你的全部自测与 E2E 校验结果。

设置一个清晰的高标准目标，先深度拆解视频，再从零写出令人惊艳的作品并打包交付！
`;
  fs.writeFileSync(promptPath, prompt, "utf8");
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!fs.existsSync(opts.input)) {
    throw new Error(`Input video not found: ${opts.input}`);
  }

  fs.rmSync(opts.outDir, { recursive: true, force: true });
  fs.mkdirSync(opts.outDir, { recursive: true });

  const meta = probeVideo(opts.input);
  console.log(
    `[probe] ${path.basename(opts.input)} | ${meta.width}x${meta.height} | ${meta.duration.toFixed(2)}s | ${(meta.sizeBytes / 1024 / 1024).toFixed(2)} MB | audio=${meta.hasAudio ? `${meta.audioCodec} ${meta.sampleRate}Hz ${meta.channels}ch` : "none"}`
  );

  // 1. Transcode full audible low-bitrate video (<= 35 MB)
  const videoOutPath = path.join(opts.outDir, "ios-gameplay-full-with-audio.mp4");
  const videoInfo = transcodeAudibleVideo(opts.input, videoOutPath, meta, opts);
  const volStats = meta.hasAudio ? detectVolumeStats(videoOutPath) : { meanVolumeDb: null, maxVolumeDb: null };
  console.log(`[audio] volumedetect mean=${volStats.meanVolumeDb} dB, max=${volStats.maxVolumeDb} dB`);

  // 2. Scene detection + uniform sampling -> high-res keyframes (540px) + contact sheets
  console.log(`[keyframes] Detecting scene changes on transcoded video (threshold=${opts.sceneThreshold})...`);
  const sceneTs = detectSceneChangeTimestamps(videoOutPath, opts.sceneThreshold);
  console.log(`[keyframes] Raw scene cuts detected: ${sceneTs.length}`);
  const schedule = buildKeyframeSchedule(meta.duration, sceneTs, opts);
  console.log(`[keyframes] Selected ${schedule.length} deduplicated keyframes`);

  const atlasStagingDir = path.join(opts.outDir, "_atlas_staging");
  const keyframesDir = path.join(atlasStagingDir, "keyframes");
  const sheetsDir = path.join(atlasStagingDir, "contact-sheets");
  const scaffoldDir = path.join(atlasStagingDir, "scaffold");

  const keyframes = await extractKeyframes(opts.input, keyframesDir, schedule, opts);
  const contactSheets = await buildContactSheets(keyframes, sheetsDir);
  createCleanWechatScaffold(scaffoldDir, opts);

  const manifest = {
    generatedAt: new Date().toISOString(),
    sourceVideo: {
      fileName: path.basename(opts.input),
      durationSec: Number(meta.duration.toFixed(2)),
      durationText: `${Math.floor(meta.duration / 60)}分${Math.round(meta.duration % 60)}秒`,
      originalResolution: `${meta.width}x${meta.height}`,
      originalSizeBytes: meta.sizeBytes,
      audio: meta.hasAudio ? { codec: meta.audioCodec, sampleRate: meta.sampleRate, channels: meta.channels } : null,
    },
    transcodedVideo: {
      fileName: "ios-gameplay-full-with-audio.mp4",
      width: videoInfo.width,
      height: videoInfo.height,
      fps: opts.videoFps,
      videoKbps: videoInfo.videoKbps,
      audioKbps: videoInfo.audioKbps,
      sizeBytes: videoInfo.sizeBytes,
      sha256: sha256File(videoOutPath),
      volumedetect: volStats,
    },
    wechatScaffold: {
      appid: opts.appid,
      projectName: opts.projectName,
      files: ["scaffold/project.config.json", "scaffold/game.json", "scaffold/README.md"],
    },
    contactSheets: contactSheets.map(({ absPath, ...rest }) => rest),
    keyframes: keyframes.map(({ absPath, ...rest }) => rest),
  };

  fs.writeFileSync(
    path.join(atlasStagingDir, "VIDEO_STUDY_MANIFEST.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  // Zip #1: keyframes + contact sheets + clean WeChat scaffold (<= 10 MB)
  const atlasZipPath = path.join(opts.outDir, "video-study-keyframes-and-scaffold.zip");
  const atlasZipBytes = zipDir(atlasStagingDir, atlasZipPath);
  const atlasZipMb = atlasZipBytes / (1024 * 1024);
  console.log(`[zip] video-study-keyframes-and-scaffold.zip: ${atlasZipMb.toFixed(2)} MB`);
  if (atlasZipMb > opts.maxZipMb) {
    throw new Error(`Atlas zip exceeded ${opts.maxZipMb} MB: ${atlasZipMb.toFixed(2)} MB`);
  }

  // Also copy contact sheets directly to outDir for easy inspection
  const publicSheetsDir = path.join(opts.outDir, "contact-sheets");
  fs.cpSync(sheetsDir, publicSheetsDir, { recursive: true });
  fs.cpSync(keyframesDir, path.join(opts.outDir, "keyframes"), { recursive: true });

  // Zip #2: Combined single-file handoff (< 38 MB) for single-attachment upload APIs
  const combinedStagingDir = path.join(opts.outDir, "_combined_staging");
  fs.cpSync(atlasStagingDir, combinedStagingDir, { recursive: true });
  fs.copyFileSync(videoOutPath, path.join(combinedStagingDir, "ios-gameplay-full-with-audio.mp4"));
  const combinedZipPath = path.join(opts.outDir, "video-to-game-combined-handoff.zip");
  const combinedZipBytes = zipDir(combinedStagingDir, combinedZipPath);
  const combinedZipMb = combinedZipBytes / (1024 * 1024);
  console.log(`[zip] video-to-game-combined-handoff.zip: ${combinedZipMb.toFixed(2)} MB`);
  if (combinedZipMb > opts.maxCombinedMb) {
    throw new Error(`Combined zip exceeded ${opts.maxCombinedMb} MB: ${combinedZipMb.toFixed(2)} MB`);
  }

  // Cleanup staging temp dirs
  fs.rmSync(atlasStagingDir, { recursive: true, force: true });
  fs.rmSync(combinedStagingDir, { recursive: true, force: true });

  const summary = {
    ...manifest,
    appid: opts.appid,
    durationText: manifest.sourceVideo.durationText,
    video: manifest.transcodedVideo,
    outputs: {
      audibleVideo: {
        path: videoOutPath,
        sizeBytes: videoInfo.sizeBytes,
        sizeMb: Number((videoInfo.sizeBytes / 1024 / 1024).toFixed(2)),
        sha256: manifest.transcodedVideo.sha256,
      },
      keyframesAndScaffoldZip: {
        path: atlasZipPath,
        sizeBytes: atlasZipBytes,
        sizeMb: Number(atlasZipMb.toFixed(2)),
        sha256: sha256File(atlasZipPath),
      },
      combinedHandoffZip: {
        path: combinedZipPath,
        sizeBytes: combinedZipBytes,
        sizeMb: Number(combinedZipMb.toFixed(2)),
        sha256: sha256File(combinedZipPath),
      },
      promptPath: opts.promptOut,
    },
  };

  writePromptFile(opts.promptOut, summary);
  fs.writeFileSync(path.join(opts.outDir, "handoff-summary.json"), JSON.stringify(summary, null, 2) + "\n");

  console.log("\n=== HANDOFF PACKAGING COMPLETE ===");
  console.log(JSON.stringify(summary.outputs, null, 2));
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
