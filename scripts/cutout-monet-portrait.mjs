#!/usr/bin/env node
/**
 * Clean border-BFS flood-fill + color-decontaminated anti-alias cutout for the
 * boss-approved Monet 2D vector bust portrait -> `wechat-minigame/assets/monet-bust.png` (360x480 RGBA PNG).
 * Also samples an exact 8x12 = 96-piece Monet mosaic color matrix for the Adventure Map puzzle.
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const DEFAULT_SRC =
  "/Users/shangguan/Library/Application Support/orca/agy-sessions/349d8b412ab1c4a575317c539fb2fdff/brain/1555a2a3-381f-42ef-8eb2-61c8e5c69487/monet_bust_portrait_1797724831945.jpg";
const OUT_PNG = path.join(ROOT, "wechat-minigame/assets/monet-bust.png");
const CHECK_PNG = "/tmp/v120-compare/monet-cutout-check.png";

function rgbDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function toHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

async function main() {
  const srcPath = process.argv[2] || DEFAULT_SRC;
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Source Monet portrait not found: ${srcPath}`);
  }

  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;

  // 1. Sample 4 corners (6x6 each) to get exact solid background RGB
  let bgR = 0, bgG = 0, bgB = 0, bgN = 0;
  const corners = [
    [0, 0],
    [W - 6, 0],
    [0, H - 6],
    [W - 6, H - 6],
  ];
  for (const [cx, cy] of corners) {
    for (let dy = 0; dy < 6; dy++) {
      for (let dx = 0; dx < 6; dx++) {
        const idx = ((cy + dy) * W + (cx + dx)) * 4;
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
        bgN++;
      }
    }
  }
  bgR /= bgN;
  bgG /= bgN;
  bgB /= bgN;
  console.log(`Sampled background RGB: (${bgR.toFixed(1)}, ${bgG.toFixed(1)}, ${bgB.toFixed(1)})`);

  // 2. Border-seeded 4-connected BFS Flood-Fill
  // Distance from bg (49,64,123) to dark ink outline (29,39,66) is ~65.
  // Use conservative flood threshold 30 so interior navy hat ribbon is NEVER touched.
  const HARD_BG_DIST = 30;
  const bgMask = new Uint8Array(W * H); // 1 = exterior background
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const p = y * W + x;
    if (bgMask[p]) return;
    const i = p * 4;
    if (rgbDist(data[i], data[i + 1], data[i + 2], bgR, bgG, bgB) <= HARD_BG_DIST) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < W; x++) {
    trySeed(x, 0);
    trySeed(x, H - 1);
  }
  for (let y = 0; y < H; y++) {
    trySeed(0, y);
    trySeed(W - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % W;
    const y = (p - x) / W;
    if (x > 0) trySeed(x - 1, y);
    if (x + 1 < W) trySeed(x + 1, y);
    if (y > 0) trySeed(x, y - 1);
    if (y + 1 < H) trySeed(x, y + 1);
  }

  // 3. Build RGBA buffer with 2-ring soft anti-alias & color decontamination (blue fringe removal)
  const out = Buffer.from(data);
  for (let p = 0; p < W * H; p++) {
    if (bgMask[p]) {
      out[p * 4 + 3] = 0;
    }
  }

  // Compute distance (1..3 px) into foreground from exterior bgMask
  const edgeDist = new Uint8Array(W * H);
  let ring = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (bgMask[p]) continue;
      if (bgMask[p - 1] || bgMask[p + 1] || bgMask[p - W] || bgMask[p + W]) {
        edgeDist[p] = 1;
        ring.push(p);
      }
    }
  }
  const ring2 = [];
  for (const p of ring) {
    const x = p % W;
    const y = (p - x) / W;
    const nbs = [p - 1, p + 1, p - W, p + W];
    for (const np of nbs) {
      if (np >= 0 && np < W * H && !bgMask[np] && edgeDist[np] === 0) {
        edgeDist[np] = 2;
        ring2.push(np);
      }
    }
  }

  // Reference dark ink outline color sampled near the outer contour (~[28, 38, 64])
  const inkR = 28;
  const inkG = 38;
  const inkB = 64;
  const bgToInkDist = rgbDist(bgR, bgG, bgB, inkR, inkG, inkB);

  for (const p of ring.concat(ring2)) {
    const i = p * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const dBg = rgbDist(r, g, b, bgR, bgG, bgB);
    const ringNum = edgeDist[p];

    // If pixel is a blended bg+outline transition pixel, estimate true alpha and decontaminate bg blue
    if (dBg < bgToInkDist * 0.92) {
      let alpha = Math.max(0, Math.min(1, (dBg - 14) / (bgToInkDist * 0.78 - 14)));
      if (ringNum === 1) alpha = Math.pow(alpha, 1.15);
      // Unmix background color out of the blended pixel: C = a*Fg + (1-a)*Bg => Fg = (C - (1-a)*Bg)/a
      if (alpha > 0.05) {
        const fgR = Math.max(0, Math.min(255, (r - (1 - alpha) * bgR) / alpha));
        const fgG = Math.max(0, Math.min(255, (g - (1 - alpha) * bgG) / alpha));
        const fgB = Math.max(0, Math.min(255, (b - (1 - alpha) * bgB) / alpha));
        // Pull residual blue tint gently toward dark ink contour on outer edge
        const pull = ringNum === 1 ? 0.55 : 0.25;
        out[i] = Math.round(fgR * (1 - pull) + inkR * pull);
        out[i + 1] = Math.round(fgG * (1 - pull) + inkG * pull);
        out[i + 2] = Math.round(fgB * (1 - pull) + inkB * pull);
        out[i + 3] = Math.round(alpha * 255);
      } else {
        out[i + 3] = 0;
      }
    }
  }

  // 4. Find tight opaque bounding box (alpha >= 20) to verify zero cropping
  let minX = W, maxX = 0, minY = H, maxY = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (out[(y * W + x) * 4 + 3] >= 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const subjW = maxX - minX + 1;
  const subjH = maxY - minY + 1;
  console.log(`Opaque subject bbox: x=${minX}..${maxX} (${subjW}px), y=${minY}..${maxY} (${subjH}px)`);

  // Add balanced padding so nothing touches edges, then fit into 360x480 RGBA PNG
  const padX = Math.round(subjW * 0.035);
  const padTop = Math.round(subjH * 0.035);
  const padBot = Math.round(subjH * 0.025);
  const cropLeft = Math.max(0, minX - padX);
  const cropTop = Math.max(0, minY - padTop);
  const cropW = Math.min(W - cropLeft, subjW + padX * 2);
  const cropH = Math.min(H - cropTop, subjH + padTop + padBot);

  fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });
  await sharp(out, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize(360, 480, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: sharp.kernel.lanczos3,
    })
    .png({
      compressionLevel: 9,
      adaptiveFiltering: true,
      palette: true,
      quality: 92,
      effort: 10,
    })
    .toFile(OUT_PNG);

  let sizeBytes = fs.statSync(OUT_PNG).size;
  console.log(`Saved ${OUT_PNG} (${sizeBytes} bytes / ${(sizeBytes / 1024).toFixed(1)} KB)`);

  // If palette PNG is smaller than 25KB or larger than 55KB, tune quality/truecolor cleanly
  if (sizeBytes > 55 * 1024) {
    await sharp(out, { raw: { width: W, height: H, channels: 4 } })
      .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
      .resize(360, 480, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
        kernel: sharp.kernel.lanczos3,
      })
      .png({ compressionLevel: 9, palette: true, quality: 82, colors: 160, effort: 10 })
      .toFile(OUT_PNG);
    sizeBytes = fs.statSync(OUT_PNG).size;
    console.log(`Re-tuned ${OUT_PNG} -> ${sizeBytes} bytes (${(sizeBytes / 1024).toFixed(1)} KB)`);
  }

  // 5. Generate 3-backdrop inspection sheet (checkerboard | pure white | game indigo) for visual QA
  fs.mkdirSync(path.dirname(CHECK_PNG), { recursive: true });
  const panelW = 360;
  const panelH = 480;
  const checkerSvg = Buffer.from(
    `<svg width="${panelW}" height="${panelH}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="chk" width="24" height="24" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#cbd5e1"/>
          <rect x="12" width="12" height="12" fill="#f8fafc"/>
          <rect y="12" width="12" height="12" fill="#f8fafc"/>
          <rect x="12" y="12" width="12" height="12" fill="#cbd5e1"/>
        </pattern>
      </defs>
      <rect width="${panelW}" height="${panelH}" fill="url(#chk)"/>
    </svg>`
  );
  const whiteSvg = Buffer.from(
    `<svg width="${panelW}" height="${panelH}" xmlns="http://www.w3.org/2000/svg"><rect width="${panelW}" height="${panelH}" fill="#ffffff"/></svg>`
  );
  const gameBgSvg = Buffer.from(
    `<svg width="${panelW}" height="${panelH}" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#224494"/><stop offset="100%" stop-color="#28769C"/></linearGradient></defs>
      <rect width="${panelW}" height="${panelH}" fill="url(#g)"/>
    </svg>`
  );

  await sharp({
    create: { width: panelW * 3, height: panelH, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
  })
    .composite([
      { input: checkerSvg, left: 0, top: 0 },
      { input: OUT_PNG, left: 0, top: 0 },
      { input: whiteSvg, left: panelW, top: 0 },
      { input: OUT_PNG, left: panelW, top: 0 },
      { input: gameBgSvg, left: panelW * 2, top: 0 },
      { input: OUT_PNG, left: panelW * 2, top: 0 },
    ])
    .png()
    .toFile(CHECK_PNG);
  console.log(`Saved visual QA sheet -> ${CHECK_PNG}`);

  // 6. Sample exact 8 cols x 12 rows = 96-piece Monet pixel mosaic matrix from the final RGBA PNG
  const sampled = await sharp(OUT_PNG).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sw = sampled.info.width;
  const sh = sampled.info.height;
  const cols = 8;
  const rows = 12;
  const cellW = sw / cols;
  const cellH = sh / rows;
  const matrix = [];

  for (let r = 0; r < rows; r++) {
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      let rSum = 0, gSum = 0, bSum = 0, aSum = 0, totalPx = 0, opaquePx = 0;
      const x0 = Math.floor(c * cellW);
      const x1 = Math.floor((c + 1) * cellW);
      const y0 = Math.floor(r * cellH);
      const y1 = Math.floor((r + 1) * cellH);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * sw + x) * 4;
          const a = sampled.data[i + 3];
          totalPx++;
          if (a >= 120) {
            rSum += sampled.data[i];
            gSum += sampled.data[i + 1];
            bSum += sampled.data[i + 2];
            aSum += a;
            opaquePx++;
          }
        }
      }
      const coverage = opaquePx / Math.max(1, totalPx);
      if (coverage >= 0.28) {
        rowArr.push(toHex(rSum / opaquePx, gSum / opaquePx, bSum / opaquePx));
      } else {
        rowArr.push(null); // Monet garden sky/pond backdrop tile
      }
    }
    matrix.push(rowArr);
  }

  console.log("\n=== 8x12 = 96-Piece Monet Mosaic Matrix ===");
  console.log(JSON.stringify(matrix, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
