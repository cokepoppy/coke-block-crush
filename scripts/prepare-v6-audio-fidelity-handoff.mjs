#!/usr/bin/env node
/**
 * Package v6 Audio Fidelity handoff ZIP (< 20 MB) for Gemini Pro single-round dispatch:
 *   - Clean current v5 codebase (wechat-minigame/, index.html, package.json, tests/, scripts/dev-server.js, scripts/generate-v5-audio-assets.py)
 *   - docs/V6_AUDIO_GAP_DIAGNOSIS.md & docs/V6_AUDIO_FIDELITY_GEMINI_PROMPT.txt
 *   - reference-v6/orig-sfx-listening-reel.mp4 (Original iOS 192k listening reel)
 *   - reference-v6/wx-exp-v5-sfx-ab-compare.mp4 (Original vs v5 A/B comparison so Gemini hears the final 10% gap!)
 * Output: /Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v6-audio-fidelity-handoff.zip
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const OUT_ZIP = "/Users/shangguan/Documents/home2026/coke-agent-team/data/handoffs/video-v6-audio-fidelity-handoff.zip";
const STAGE = "/tmp/v6-audio-fidelity-handoff-stage";
const ORIG_REEL = path.join(ROOT, "docs/video-exp-v4-audio-evidence/orig-sfx-listening-reel.mp4");
const V5_AB_MP4 = path.join(ROOT, "docs/video-exp-v5-audio-evidence/sfx-ab-original-vs-v5.mp4");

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
  if (!fs.existsSync(V5_AB_MP4)) throw new Error(`Missing ${V5_AB_MP4}`);

  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });

  // Clean current v5 codebase
  copyRecursive(path.join(ROOT, "wechat-minigame"), path.join(STAGE, "wechat-minigame"));
  copyRecursive(path.join(ROOT, "tests"), path.join(STAGE, "tests"));
  copyRecursive(path.join(ROOT, "index.html"), path.join(STAGE, "index.html"));
  copyRecursive(path.join(ROOT, "package.json"), path.join(STAGE, "package.json"));
  copyRecursive(path.join(ROOT, "scripts/dev-server.js"), path.join(STAGE, "scripts/dev-server.js"));
  copyRecursive(path.join(ROOT, "scripts/generate-v5-audio-assets.py"), path.join(STAGE, "scripts/generate-v5-audio-assets.py"));

  // v6 diagnosis & prompt
  copyRecursive(path.join(ROOT, "docs/V6_AUDIO_GAP_DIAGNOSIS.md"), path.join(STAGE, "docs/V6_AUDIO_GAP_DIAGNOSIS.md"));
  copyRecursive(path.join(ROOT, "docs/V6_AUDIO_FIDELITY_GEMINI_PROMPT.txt"), path.join(STAGE, "docs/V6_AUDIO_FIDELITY_GEMINI_PROMPT.txt"));

  // Reference listening reels (Original + v5 A/B)
  copyRecursive(ORIG_REEL, path.join(STAGE, "reference-v6/orig-sfx-listening-reel.mp4"));
  copyRecursive(V5_AB_MP4, path.join(STAGE, "reference-v6/wx-exp-v5-sfx-ab-compare.mp4"));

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
