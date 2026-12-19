#!/usr/bin/env python3
"""
《方块爆破》v7 中文游戏播音员人声专项精修生成脚本（100% 纯中文合法合成，0 字节触碰 27 条 v6 器乐音效！）
====================================================================================================
核心技术升级（v6 -> v7）：
1. 前导感叹语境激励（Context-Primed Prosody）+ WordBoundary 精准切词：
   - 解决神经网络 TTS 孤立朗读 2-4 字词组时语调平直、像新闻念稿的根本缺陷；
   - 通过「哇！漂亮！」「哇！太棒啦！」「天哪！不可思议！」「耶！过关啦！」等自然兴奋前导语境激发真实笑意与戏剧性音高弧度，再用 Azure WordBoundary 毫秒级切出目标纯词组。
2. 黄金磁性男中音音区（Baritone Game-Show Announcer）：
   - 选用 4 组海选优胜声线 `zh-CN-YunjianNeural`（对比 YunxiNeural / YunyangNeural / YunJheNeural）；
   - 彻底扭转 v6 升调（+3~+5Hz）加速（+11~+13%）造成的单薄赶拍，改为舒适饱满男中音（-7~-8Hz、-4%~+1% 舒展语速 + 极微 1% 声道温暖润色 vt=0.988-0.990，保持 100% 真人自然感）。
3. 商业街机/消除大作播音员母带链：
   - 82Hz HPF + 155Hz 磁性胸腔温暖(+3.8~+4.2dB) + 320Hz 除闷(-1.6dB) + 3.2kHz 微笑清晰(+2.5~+2.9dB) + 6.4k/8.2kHz 丝滑去齿音
   - 电子管温和二次谐波饱和（20% 并联润色，赋予昂贵电容麦+话放磁性）
   - 4.2:1 紧实广播压限（每字铿锵饱满、无忽大忽小）
   - 经典街机立体声微叠轨（Haas 8.5ms L / 11.5ms R + ±5 cents 微失谐，-11~-12.5dB 柔和伴声层）
   - 同空间亮板立体声短混响（16ms pre-delay，0.32s decay，14-17% 湿声，与 v6 水晶木琴消除光晕无缝融合）
"""

import argparse
import asyncio
import hashlib
import json
import math
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import edge_tts
import numpy as np
from scipy.signal import butter, sosfiltfilt

SR = 44100

VOICE_SPECS_V7 = [
    # (filename, prompt_text, target_text, rate, pitch, vt_scale, chest_db, bright_db, double_db, plate_wet, strong_deess)
    ("voice_good.mp3",         "哇！漂亮！",     "漂亮",     "-1%", "-8Hz", 0.990, 3.8, 2.6, -12.5, 0.14, False),
    ("voice_great.mp3",        "哇！太棒啦！",   "太棒啦",   "+1%", "-7Hz", 0.990, 3.8, 2.8, -12.0, 0.15, False),
    ("voice_perfect.mp3",      "哇！完美！",     "完美",     "-4%", "-8Hz", 0.988, 4.0, 2.5, -11.8, 0.16, False),
    ("voice_unbelievable.mp3", "天哪！不可思议！", "不可思议", "-2%", "-7Hz", 0.990, 4.0, 2.9, -11.2, 0.16, False),
    ("voice_allclear.mp3",     "哇！全清啦！",   "全清啦",   "+0%", "-7Hz", 0.990, 4.2, 2.6, -11.0, 0.16, True),
    ("voice_win.mp3",          "耶！过关啦！",   "过关啦",   "-2%", "-7Hz", 0.990, 4.0, 2.8, -11.0, 0.17, False),
]


async def synth_edge_with_bounds(text: str, voice: str, rate: str, pitch: str, out_wav: Path):
    tmp_mp3 = out_wav.with_suffix(".raw.mp3")
    comm = edge_tts.Communicate(
        text=text, voice=voice, rate=rate, pitch=pitch, boundary="WordBoundary"
    )
    bounds = []
    with open(tmp_mp3, "wb") as f:
        async for ch in comm.stream():
            if ch["type"] == "audio":
                f.write(ch["data"])
            elif ch["type"] in ("WordBoundary", "SentenceBoundary"):
                bounds.append((ch["text"], ch["offset"] / 1e7, ch["duration"] / 1e7))
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_mp3), "-ar", str(SR), "-ac", "1", str(out_wav)],
        check=True,
    )
    tmp_mp3.unlink(missing_ok=True)
    return bounds


def load_mono(p: Path) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(p), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"]
    )
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def save_wav(p: Path, arr: np.ndarray) -> None:
    arr = np.asarray(arr, dtype=np.float64)
    ch = 2 if arr.ndim == 2 else 1
    pcm = np.clip(arr * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(p), "wb") as wf:
        wf.setnchannels(ch)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def extract_target_phrase(y: np.ndarray, bounds: list, target_chars: str):
    start_s = None
    for txt, off, _dur in bounds:
        if any(c in txt for c in target_chars[:2]) and off > 0.15:
            start_s = max(0.0, off - 0.015)
            break
    if start_s is None:
        win = int(0.010 * SR)
        n_frames = len(y) // win
        rms = np.array([np.sqrt(np.mean(y[i * win : (i + 1) * win] ** 2)) for i in range(n_frames)])
        pk = float(np.max(rms)) + 1e-9
        active = rms > (pk * 0.035)
        islands = []
        in_isl, s_idx, gap_cnt = False, 0, 0
        for i, a in enumerate(active):
            if a:
                if not in_isl:
                    s_idx, in_isl = i, True
                gap_cnt = 0
            elif in_isl:
                gap_cnt += 1
                if gap_cnt >= 10:
                    islands.append((s_idx, i - gap_cnt))
                    in_isl = False
        if in_isl:
            islands.append((s_idx, n_frames - 1))
        start_s = max(0.0, (islands[-1][0] * win) / SR - 0.015) if len(islands) >= 2 else 0.0

    s0 = int(start_s * SR)
    seg = y[s0:]
    pk = float(np.max(np.abs(seg))) + 1e-9
    idx = np.where(np.abs(seg) > pk * 0.014)[0]
    if len(idx) > 0:
        a = max(0, int(idx[0]) - int(0.012 * SR))
        b = min(len(seg), int(idx[-1]) + int(0.062 * SR))
        seg = seg[a:b]
    fi = min(len(seg), int(0.004 * SR))
    if fi > 0:
        seg[:fi] *= np.linspace(0.0, 1.0, fi)
    return seg, start_s


def master_announcer_v7(
    y_mono: np.ndarray,
    vt_scale: float = 0.990,
    chest_db: float = 3.8,
    bright_db: float = 2.6,
    double_db: float = -12.0,
    plate_wet: float = 0.15,
    strong_deess: bool = False,
) -> np.ndarray:
    y_mono = y_mono * (0.78 / (float(np.max(np.abs(y_mono))) + 1e-9))
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        in_w = Path(tf.name)
    try:
        save_wav(in_w, y_mono)
        af = []
        if abs(vt_scale - 1.0) > 0.001:
            af.append(f"asetrate={int(round(SR * vt_scale))}")
            af.append(f"aresample={SR}")
            af.append(f"atempo={1.0 / vt_scale:.5f}")
        af.extend([
            "highpass=f=82",
            f"equalizer=f=155:t=q:w=0.95:g={chest_db}",
            "equalizer=f=320:t=q:w=1.2:g=-1.6",
            f"equalizer=f=3200:t=q:w=1.1:g={bright_db}",
            f"equalizer=f=6300:t=q:w=1.6:g={-6.0 if strong_deess else -5.2}",
            f"equalizer=f=8100:t=q:w=1.4:g={-4.4 if strong_deess else -3.5}",
            "acompressor=threshold=-20dB:ratio=4.2:attack=4:release=68:makeup=3.6",
        ])
        raw = subprocess.check_output([
            "ffmpeg", "-v", "error", "-i", str(in_w),
            "-af", ",".join(af), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1",
        ])
        y = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    finally:
        in_w.unlink(missing_ok=True)

    # Parallel warm analog tube exciter (2nd harmonic sheen + smooth density)
    pk2 = float(np.max(np.abs(y))) + 1e-9
    yn = y / pk2
    sat = np.tanh(yn * 1.50) / math.tanh(1.50) + 0.055 * (yn ** 2)
    sos_dc = butter(2, 75.0 / (SR / 2), btype="high", output="sos")
    y = sosfiltfilt(sos_dc, 0.80 * yn + 0.20 * sat)

    # Tail pad for stereo double-track + bright studio plate halo
    pad = np.zeros(int(0.175 * SR), dtype=np.float64)
    y = np.concatenate([y, pad])

    # Subtle Arcade Announcer Stereo Micro-Double-Track (Haas 8.5ms L / 11.5ms R, +-5 cents detune)
    sos_dt = butter(2, [320.0 / (SR / 2), 4800.0 / (SR / 2)], btype="band", output="sos")
    y_dt = sosfiltfilt(sos_dt, y)
    n = len(y)
    idx_base = np.arange(n, dtype=np.float64)
    y_dt_l = np.interp(idx_base * (2 ** (5 / 1200)), idx_base, y_dt, left=0.0, right=0.0)
    y_dt_r = np.interp(idx_base * (2 ** (-5 / 1200)), idx_base, y_dt, left=0.0, right=0.0)
    d_l = int(0.0085 * SR)
    d_r = int(0.0115 * SR)
    dt_l = np.zeros(n)
    dt_r = np.zeros(n)
    dt_l[d_l:] = y_dt_l[: n - d_l]
    dt_r[d_r:] = y_dt_r[: n - d_r]
    dt_gain = 10.0 ** (double_db / 20.0)

    L = y + dt_gain * dt_l
    R = y + dt_gain * dt_r

    # Same-space bright stereo studio plate reverb (16ms pre-delay, 0.32s decay)
    rng = np.random.default_rng(707)
    ir_len = int(0.32 * SR)
    t_ir = np.arange(ir_len) / SR
    pre = int(0.016 * SR)
    env = np.exp(-np.maximum(0.0, t_ir - 0.016) / 0.085)
    env[:pre] = 0.0
    ir_l = rng.standard_normal(ir_len) * env
    ir_r = rng.standard_normal(ir_len) * env
    sos_rv = butter(2, [340.0 / (SR / 2), 5400.0 / (SR / 2)], btype="band", output="sos")
    ir_l = sosfiltfilt(sos_rv, ir_l)
    ir_r = sosfiltfilt(sos_rv, ir_r)
    ir_l /= np.sqrt(np.sum(ir_l ** 2)) + 1e-12
    ir_r /= np.sqrt(np.sum(ir_r ** 2)) + 1e-12

    wet_l = np.convolve(y, ir_l, mode="full")[:n]
    wet_r = np.convolve(y, ir_r, mode="full")[:n]

    st = np.column_stack([L + plate_wet * wet_l, R + plate_wet * wet_r])
    fo = min(n, int(0.036 * SR))
    st[-fo:, 0] *= np.linspace(1.0, 0.0, fo)
    st[-fo:, 1] *= np.linspace(1.0, 0.0, fo)
    # Final peak normalize to -2.0 dB (zero clipping, authoritative broadcast presence)
    pk_st = float(np.max(np.abs(st))) + 1e-9
    st = st * (10.0 ** (-2.0 / 20.0) / pk_st)
    return st


def encode_mp3_and_inspect(st: np.ndarray, out_mp3: Path, bitrate: str = "56k") -> dict:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_w = Path(tf.name)
    try:
        save_wav(tmp_w, st)
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", str(tmp_w),
                "-ar", str(SR), "-ac", "2", "-c:a", "libmp3lame",
                "-b:a", bitrate, "-joint_stereo", "1", "-write_xing", "0",
                str(out_mp3),
            ],
            check=True,
        )
    finally:
        tmp_w.unlink(missing_ok=True)

    probe = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=channels", "-of", "json", str(out_mp3)],
            text=True,
        )
    )
    dur = float(probe["format"]["duration"])
    ch = int(probe["streams"][0]["channels"])
    vd = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(out_mp3), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    max_db, mean_db = -99.0, -99.0
    for ln in vd.stderr.splitlines():
        if "max_volume:" in ln:
            max_db = float(ln.split("max_volume:")[1].split("dB")[0].strip())
        elif "mean_volume:" in ln:
            mean_db = float(ln.split("mean_volume:")[1].split("dB")[0].strip())

    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(out_mp3), "-f", "f32le", "-ac", "2", "-ar", str(SR), "pipe:1"]
    )
    pcm = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    mono = 0.5 * (pcm[:, 0] + pcm[:, 1])
    side = 0.5 * (pcm[:, 0] - pcm[:, 1])
    sm = float(np.sqrt(np.mean(side ** 2)) / (np.sqrt(np.mean(mono ** 2)) + 1e-12))
    spec = np.abs(np.fft.rfft(mono))
    p = spec ** 2
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    cent = float(np.sum(freqs * spec) / (np.sum(spec) + 1e-12))
    chest_db = 10.0 * math.log10((float(np.sum(p[(freqs >= 90) & (freqs <= 260)])) + 1e-18) / (float(np.sum(p)) + 1e-18))
    sib_db = 10.0 * math.log10((float(np.sum(p[(freqs >= 5000) & (freqs <= 9000)])) + 1e-18) / (float(np.sum(p)) + 1e-18))
    crest_db = 20.0 * math.log10((float(np.max(np.abs(mono))) + 1e-12) / (float(np.sqrt(np.mean(mono ** 2))) + 1e-12))
    return {
        "file": out_mp3.name,
        "bytes": out_mp3.stat().st_size,
        "sha256": hashlib.sha256(out_mp3.read_bytes()).hexdigest(),
        "channels": ch,
        "duration_s": round(dur, 3),
        "max_db": round(max_db, 2),
        "mean_db": round(mean_db, 2),
        "centroid_hz": round(cent, 1),
        "chest_db": round(chest_db, 1),
        "sib_db": round(sib_db, 1),
        "stereo_width": round(sm, 3),
        "crest_db": round(crest_db, 1),
    }


async def run(args):
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="v7_voice_build_"))
    results = []
    for fname, prompt, target, rate, pitch, vt, ch_db, br_db, dt_db, wet, deess in VOICE_SPECS_V7:
        raw_w = tmp_dir / f"{fname}.raw.wav"
        bounds = await synth_edge_with_bounds(prompt, args.voice, rate, pitch, raw_w)
        y = load_mono(raw_w)
        seg, cut_s = extract_target_phrase(y, bounds, target)
        st = master_announcer_v7(
            seg, vt_scale=vt, chest_db=ch_db, bright_db=br_db,
            double_db=dt_db, plate_wet=wet, strong_deess=deess,
        )
        info = encode_mp3_and_inspect(st, out_dir / fname, bitrate="56k")
        info["prompt"] = prompt
        info["phrase"] = target + "！"
        info["rate"] = rate
        info["pitch"] = pitch
        info["vt_scale"] = vt
        info["cut_s"] = round(cut_s, 3)
        results.append(info)
        print(
            f"  {info['file']:<22} {info['bytes']:5d}B  {info['duration_s']:.3f}s  "
            f"pk={info['max_db']:5.2f}dB  cent={info['centroid_hz']:5.0f}Hz  "
            f"chest={info['chest_db']:+5.1f}dB  sib={info['sib_db']:+5.1f}dB  S/M={info['stereo_width']:.3f}  「{info['phrase']}」"
        )

    total_voice_bytes = sum(r["bytes"] for r in results)
    all_mp3_bytes = sum(p.stat().st_size for p in out_dir.glob("*.mp3"))
    print(f"\n6 v7 voice MP3s total: {total_voice_bytes} B ({total_voice_bytes / 1024:.1f} KB)")
    print(f"All 33 MP3s in {out_dir}: {all_mp3_bytes} B ({all_mp3_bytes / 1024:.1f} KB) [Budget <= 220.0 KB]")
    if args.report_json:
        Path(args.report_json).write_text(
            json.dumps(
                {
                    "version": "v7-voice-announcer",
                    "voice": args.voice,
                    "voice_bytes": total_voice_bytes,
                    "all_33_mp3_bytes": all_mp3_bytes,
                    "voices": results,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )


def main() -> int:
    ap = argparse.ArgumentParser(description="Generate v7 studio-mastered Chinese game announcer voices (6 voice_*.mp3 only).")
    ap.add_argument("--out-dir", default=str(Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"))
    ap.add_argument("--voice", default="zh-CN-YunjianNeural")
    ap.add_argument("--report-json", default="/tmp/v7-voice-study/v7_voices_report.json")
    args = ap.parse_args()
    asyncio.run(run(args))
    return 0


if __name__ == "__main__":
    sys.exit(main())
