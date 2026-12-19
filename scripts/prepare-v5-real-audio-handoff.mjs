#!/usr/bin/env node
/**
 * Package v5 Real Audio Craft handoff ZIP (< 20 MB) for Gemini Pro single-round dispatch:
 *   - Clean current codebase (wechat-minigame/, index.html, package.json, tests/, scripts/dev-server.js)
 *   - docs/V5_AUDIO_CRAFT_BRIEF.md & docs/V5_REAL_AUDIO_CRAFT_GEMINI_PROMPT.txt
 *   - reference-v5/orig-sfx-listening-reel.mp4 (Original iOS 192k listening reel)
 *   - reference-v5/wx-exp-v4-sfx-ab-compare.mp4 (Original vs v4 A/B comparison so Gemini hears v4's organ flaw!)
 * Output: /Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v5-real-audio-craft-handoff.zip
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const OUT_ZIP = "/Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v5-real-audio-craft-handoff.zip";
const STAGE = "/tmp/v5-real-audio-craft-handoff-stage";
const ORIG_REEL = path.join(ROOT, "docs/video-exp-v4-audio-evidence/orig-sfx-listening-reel.mp4");
const V4_AB_MP4 = "/Users/shangguan/Downloads/wx-exp-v4-sfx-ab-compare.mp4";

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === ".DS_Store" || entry === "node_modules") continue;
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function main() {
  if (!fs.existsSync(ORIG_REEL)) throw new Error(`Missing ${ORIG_REEL}`);
  if (!fs.existsSync(V4_AB_MP4)) throw new Error(`Missing ${V4_AB_MP4}`);

  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });

  // Codebase
  copyRecursive(path.join(ROOT, "wechat-minigame"), path.join(STAGE, "wechat-minigame"));
  copyRecursive(path.join(ROOT, "tests"), path.join(STAGE, "tests"));
  copyRecursive(path.join(ROOT, "index.html"), path.join(STAGE, "index.html"));
  copyRecursive(path.join(ROOT, "package.json"), path.join(STAGE, "package.json"));
  copyRecursive(path.join(ROOT, "scripts/dev-server.js"), path.join(STAGE, "scripts/dev-server.js"));

  // v5 brief & prompt
  copyRecursive(path.join(ROOT, "docs/V5_AUDIO_CRAFT_BRIEF.md"), path.join(STAGE, "docs/V5_AUDIO_CRAFT_BRIEF.md"));
  copyRecursive(path.join(ROOT, "docs/V5_REAL_AUDIO_CRAFT_GEMINI_PROMPT.txt"), path.join(STAGE, "docs/V5_REAL_AUDIO_CRAFT_GEMINI_PROMPT.txt"));

  // Reference listening reels (Original + v4 A/B)
  copyRecursive(ORIG_REEL, path.join(STAGE, "reference-v5/orig-sfx-listening-reel.mp4"));
  copyRecursive(V4_AB_MP4, path.join(STAGE, "reference-v5/wx-exp-v4-sfx-ab-compare.mp4"));

  fs.mkdirSync(path.dirname(OUT_ZIP), { recursive: true });
  if (fs.existsSync(OUT_ZIP)) fs.unlinkSync(OUT_ZIP);

  execFileSync("zip", ["-rq", "-9", OUT_ZIP, "."], { cwd: STAGE, stdio: "inherit" });

  const stat = fs.statSync(OUT_ZIP);
  const sha = crypto.createHash("sha256").update(fs.readFileSync(OUT_ZIP)).digest("hex");
  const sizeMB = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(JSON.stringify({ outZip: OUT_ZIP, bytes: stat.size, sizeMB, sha256: sha }, null, 2));
  if (stat.size >= 20 * 1024 * 1024) {
    throw new Error(`Handoff ZIP exceeds 20 MB limit: ${sizeMB} MB`);
  }
}

main();
