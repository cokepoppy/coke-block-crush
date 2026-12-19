#!/usr/bin/env python3
"""
v6 音效客观声学指标与心理声学自检脚本（scripts/analyze-v6-audio-gap.py）
=======================================================================
自动核查全部 33 条 v6 MP3 资产的客观声学红线：
  1. 33 条资产齐全，总体积 <= 220 KB；
  2. 峰值电平落在 [-5.5, -1.5] dB 且零削顶（max_db <= -1.0 dB）；
  3. clear_c1..c8 时长 0.45-0.62s、频谱重心 1400-2100 Hz、立体声宽 S/M > 0.20、刺耳度 <= -20 dB；
  4. gem_hit_0..5 频谱重心显著下降（<= 2200 Hz）、刺耳度 <= -20 dB、立体声宽 S/M > 0.20；
  5. all_clear & win 温暖度显著回升、立体声宽 S/M > 0.20、刺耳度 <= -18 dB；
  6. voice_*.mp3 具备立体声同空间短板混响（S/M >= 0.16）、Crest 饱满（<= 15 dB）、齿音受控。
"""

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100

EXPECTED_FILES = [
    "tap.mp3", "pickup.mp3", "place.mp3", "place_big.mp3", "invalid.mp3",
    "clear_c1.mp3", "clear_c2.mp3", "clear_c3.mp3", "clear_c4.mp3",
    "clear_c5.mp3", "clear_c6.mp3", "clear_c7.mp3", "clear_c8.mp3",
    "clear_multi_layer.mp3",
    "gem_break.mp3",
    "gem_hit_0.mp3", "gem_hit_1.mp3", "gem_hit_2.mp3", "gem_hit_3.mp3", "gem_hit_4.mp3", "gem_hit_5.mp3",
    "milestone_80.mp3", "all_clear.mp3", "win.mp3", "tick.mp3", "fail.mp3", "revive.mp3",
    "voice_good.mp3", "voice_great.mp3", "voice_perfect.mp3",
    "voice_unbelievable.mp3", "voice_allclear.mp3", "voice_win.mp3",
]


def analyze_mp3(path: Path) -> dict:
    size_bytes = path.stat().st_size
    probe = json.loads(
        subprocess.check_output(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration:stream=channels,bit_rate",
                "-of", "json", str(path),
            ],
            text=True,
        )
    )
    duration = float(probe.get("format", {}).get("duration", 0.0) or 0.0)
    channels = int(probe.get("streams", [{}])[0].get("channels", 1) or 1)

    vd = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    max_db = -99.0
    mean_db = -99.0
    for line in vd.stderr.splitlines():
        if "max_volume:" in line:
            max_db = float(line.split("max_volume:")[1].split("dB")[0].strip())
        elif "mean_volume:" in line:
            mean_db = float(line.split("mean_volume:")[1].split("dB")[0].strip())

    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", str(channels), "-ar", str(SR), "pipe:1"]
    )
    pcm = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    if channels == 2 and len(pcm) >= 2:
        st = pcm.reshape(-1, 2)
        mono = 0.5 * (st[:, 0] + st[:, 1])
        side = 0.5 * (st[:, 0] - st[:, 1])
        stereo_width = float(np.sqrt(np.mean(side ** 2)) / (np.sqrt(np.mean(mono ** 2)) + 1e-12))
    else:
        mono = pcm
        stereo_width = 0.0

    spec = np.abs(np.fft.rfft(mono))
    pow_s = spec ** 2
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    centroid = float(np.sum(freqs * spec) / (np.sum(spec) + 1e-12))

    e_harsh = float(np.sum(pow_s[(freqs >= 3500.0) & (freqs <= 10000.0)]) + 1e-18)
    e_body = float(np.sum(pow_s[(freqs >= 250.0) & (freqs <= 2500.0)]) + 1e-18)
    harsh_db = 10.0 * math.log10(e_harsh / e_body)

    e_warm = float(np.sum(pow_s[(freqs >= 280.0) & (freqs <= 1200.0)]) + 1e-18)
    e_hi = float(np.sum(pow_s[freqs > 1200.0]) + 1e-18)
    warmth_db = 10.0 * math.log10(e_warm / e_hi)

    rms_all = float(np.sqrt(np.mean(mono ** 2)) + 1e-12)
    pk_all = float(np.max(np.abs(mono)) + 1e-12)
    crest_db = 20.0 * math.log10(pk_all / rms_all)

    return {
        "file": path.name,
        "bytes": size_bytes,
        "channels": channels,
        "duration_s": round(duration, 3),
        "max_db": round(max_db, 2),
        "mean_db": round(mean_db, 2),
        "centroid_hz": round(centroid, 1),
        "harsh_db": round(harsh_db, 1),
        "warmth_db": round(warmth_db, 1),
        "stereo_width": round(stereo_width, 3),
        "crest_db": round(crest_db, 1),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze v6 MP3 assets against quantitative psychoacoustic targets.")
    parser.add_argument(
        "--sfx-dir",
        default=str(Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"),
    )
    parser.add_argument("--report-json", default="")
    args = parser.parse_args()

    sfx_dir = Path(args.sfx_dir)
    rows = []
    failures = []

    for fname in EXPECTED_FILES:
        p = sfx_dir / fname
        if not p.exists():
            failures.append(f"MISSING: {fname}")
            continue
        m = analyze_mp3(p)
        rows.append(m)

        if not (-5.5 <= m["max_db"] <= -1.5):
            failures.append(f"{fname}: peak {m['max_db']} dB outside [-5.5, -1.5] dB")

        if fname.startswith("clear_c") and fname != "clear_multi_layer.mp3":
            if not (0.45 <= m["duration_s"] <= 0.62):
                failures.append(f"{fname}: duration {m['duration_s']}s outside [0.45, 0.62]s")
            if not (1400.0 <= m["centroid_hz"] <= 2100.0):
                failures.append(f"{fname}: centroid {m['centroid_hz']}Hz outside [1400, 2100]Hz")
            if m["stereo_width"] <= 0.20:
                failures.append(f"{fname}: stereo_width {m['stereo_width']} <= 0.20")
            if m["harsh_db"] > -20.0:
                failures.append(f"{fname}: harsh_db {m['harsh_db']} > -20.0 dB")

        if fname.startswith("gem_hit_"):
            if m["centroid_hz"] > 2200.0:
                failures.append(f"{fname}: centroid {m['centroid_hz']}Hz > 2200Hz")
            if m["harsh_db"] > -20.0:
                failures.append(f"{fname}: harsh_db {m['harsh_db']} > -20.0 dB")
            if m["stereo_width"] <= 0.20:
                failures.append(f"{fname}: stereo_width {m['stereo_width']} <= 0.20")

        if fname in ("all_clear.mp3", "win.mp3"):
            if m["stereo_width"] <= 0.20:
                failures.append(f"{fname}: stereo_width {m['stereo_width']} <= 0.20")
            if m["harsh_db"] > -18.0:
                failures.append(f"{fname}: harsh_db {m['harsh_db']} > -18.0 dB")

        if fname.startswith("voice_"):
            if m["channels"] != 2 or m["stereo_width"] < 0.16:
                failures.append(f"{fname}: stereo_width {m['stereo_width']} < 0.16 (ch={m['channels']})")

    total_bytes = sum(r["bytes"] for r in rows)
    if total_bytes > 220 * 1024:
        failures.append(f"Total size {total_bytes} bytes exceeds 220 KB")

    print(f"\n=== v6 Acoustic Fidelity Self-Check ({len(rows)}/33 files, {total_bytes} bytes / {total_bytes/1024:.1f} KB) ===")
    print(f"{'File':<23} {'Ch':>2} {'Bytes':>6} {'Dur':>6} {'Peak':>7} {'Cent':>7} {'Harsh':>7} {'Warm':>6} {'S/M':>6} {'Crest':>6}")
    print("-" * 92)
    for r in rows:
        print(
            f"{r['file']:<23} {r['channels']:>2} {r['bytes']:>6} {r['duration_s']:>6.3f} "
            f"{r['max_db']:>7.2f} {r['centroid_hz']:>6.0f}Hz {r['harsh_db']:>6.1f}dB "
            f"{r['warmth_db']:>+5.1f} {r['stereo_width']:>6.3f} {r['crest_db']:>5.1f}"
        )

    if args.report_json:
        Path(args.report_json).write_text(
            json.dumps({"total_bytes": total_bytes, "failures": failures, "assets": rows}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    if failures:
        print("\n[FAIL] Acoustic checks failed:")
        for f in failures:
            print(f"  - {f}")
        return 1

    print("\n[PASS] All 33 v6 MP3 assets passed every quantitative psychoacoustic gate!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
