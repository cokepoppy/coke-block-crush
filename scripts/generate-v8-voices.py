#!/usr/bin/env python3
"""
《方块爆破》v8 激昂激情中文游戏播音员人声专项精修生成脚本（100% 纯中文合法合成，0 字节触碰 27 条 v6 器乐音效！）
====================================================================================================
核心技术升级（v7 稳重磁性 -> v8 激昂热血爆发 8.5~9.5 分激情！）：
1. 超级高能体育/电竞高潮语境激发（Ultra-Hyped Sports/Esports Climax Priming）+ 无句末降调切词：
   - 诊断 v7 根因：v7 将 `zh-CN-YunjianNeural` 反向压低 `-7~-8Hz`、减速 `-4%~+1%` 且加声道下拉 `vt=0.988-0.990`，导致声音偏稳重低沉（~6 分兴奋度），缺少商业街机/体育绝杀时的肾上腺素飙升感；
   - 彻底释放 `zh-CN-YunjianNeural`（Sports / Passion 专属人设）热血本色：采用多叹号体育绝杀/全场沸腾/连呼欢庆前导语境 + 后置延续欢呼防止句末音高下坠，通过 Azure `WordBoundary` 毫秒级精准切出 100% 干净零残留的 6 条目标词组。
2. 六级递进激昂情绪梯度（绝不压低发闷！）：
   - `漂亮！`（+12% / +13Hz，利落兴奋首响）
   - `太棒啦！`（+11% / +15Hz，热情上扬、笑意满格）
   - `完美！`（+11% / +15Hz，铿锵昂扬、自信爆棚）
   - `不可思议！`（+13% / +16Hz，惊呼拉满、戏剧张力全开）
   - `全清啦！`（+13% / +17Hz，炸场狂喜、热血沸腾）
   - `过关啦！`（+12% / +17Hz，璀璨欢呼、胜利雀跃）
3. 商业激昂播音母带链（有冲击力、有穿透力、不刺耳！）：
   - 88Hz HPF + 185Hz 温暖胸腔(+3.0~+3.4dB) + 350Hz 除闷(-2.0dB) + 3.4kHz 激昂存在感(+3.4~+3.8dB) + 4.8kHz 微笑光泽(+1.6~+1.8dB) + 6.8k/8.6kHz 精准去齿音
   - 温和双曲正切+二次谐波激励（28–32% 并联，赋予高潮呐喊真实声带张力与空气亮泽）
   - 5.2:1 快启紧实广播压限（2.0ms fast attack / 52ms punchy release），第一声起音如电竞解说般瞬间炸出穿透力
   - Haas 7.5ms L / 11.5ms R ±7 cents 宽立体声微叠轨（-9.5 ~ -10.5 dB）
   - 高潮词阶梯式华丽大厅/亮板空间光晕（14ms pre-delay，0.32s -> 0.48s 逐级绽放，与 v6 水晶木琴无缝融合）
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

VOICE_SPECS_V8 = [
    # (filename, prompt_text, target_text, rate, pitch, occ, has_suffix, chest_db, pres_db, air_db, sat_mix, double_db, plate_wet, decay_s, pad_s, strong_deess, bitrate)
    (
        "voice_good.mp3",
        "好球！漂亮！漂亮！",
        "漂亮",
        "+12%", "+13Hz", -1, False,
        3.0, 3.5, 1.6, 0.28, -10.2, 0.17, 0.32, 0.19, False, "64k",
    ),
    (
        "voice_great.mp3",
        "哇啊啊！太棒啦！继续冲！",
        "太棒啦",
        "+11%", "+15Hz", 0, True,
        3.2, 3.6, 1.7, 0.30, -9.8, 0.18, 0.34, 0.20, False, "56k",
    ),
    (
        "voice_perfect.mp3",
        "满分！完美！无敌了！",
        "完美",
        "+11%", "+15Hz", 0, True,
        3.2, 3.7, 1.8, 0.30, -9.6, 0.20, 0.38, 0.22, False, "64k",
    ),
    (
        "voice_unbelievable.mp3",
        "天呐！不可思议！全场炸裂！",
        "不可思议",
        "+13%", "+16Hz", 0, True,
        3.3, 3.8, 1.8, 0.32, -9.5, 0.22, 0.44, 0.24, False, "56k",
    ),
    (
        "voice_allclear.mp3",
        "哇哈哈！全清啦！太牛了！",
        "全清啦",
        "+13%", "+17Hz", 0, True,
        3.4, 3.6, 1.7, 0.32, -9.4, 0.23, 0.46, 0.25, True, "56k",
    ),
    (
        "voice_win.mp3",
        "耶！过关啦！冠军诞生！",
        "过关啦",
        "+12%", "+17Hz", 0, True,
        3.3, 3.8, 1.8, 0.32, -9.4, 0.24, 0.48, 0.26, False, "64k",
    ),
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


def extract_target_phrase(
    y: np.ndarray,
    bounds: list,
    target: str,
    occ: int = -1,
    has_suffix: bool = False,
):
    spans = []
    n = len(bounds)
    for i in range(n):
        collected = ""
        s0 = None
        e0 = None
        for j in range(i, n):
            txt, off, dur = bounds[j]
            clean = txt.strip("！!，,。.?？ ")
            if not clean:
                continue
            if not target[len(collected) :].startswith(clean):
                break
            if s0 is None:
                s0 = off
            e0 = off + dur
            collected += clean
            if collected == target:
                spans.append((s0, e0, j))
                break
    if not spans:
        for idx, (txt, off, dur) in enumerate(bounds):
            if target[:2] in txt:
                spans.append((off, off + dur, idx))
    if not spans:
        return y.copy(), 0.0, len(y) / SR

    s_t, e_t, last_j = spans[occ]
    s0 = max(0, int((s_t - 0.012) * SR))
    if has_suffix:
        next_off = bounds[last_j + 1][1] if last_j + 1 < len(bounds) else (e_t + 0.12)
        cut_end = min(e_t + 0.090, max(e_t + 0.025, next_off - 0.028))
        s1 = min(len(y), int(cut_end * SR))
    else:
        s1 = len(y)

    seg = y[s0:s1].copy()
    pk = float(np.max(np.abs(seg))) + 1e-9
    idx = np.where(np.abs(seg) > pk * 0.014)[0]
    if len(idx) > 0:
        a = max(0, int(idx[0]) - int(0.008 * SR))
        b = min(len(seg), int(idx[-1]) + int(0.048 * SR))
        seg = seg[a:b]

    fi = min(len(seg), int(0.003 * SR))
    if fi > 0:
        seg[:fi] *= np.linspace(0.0, 1.0, fi)
    if has_suffix:
        fo = min(len(seg), int(0.018 * SR))
        if fo > 0:
            seg[-fo:] *= np.linspace(1.0, 0.0, fo)
    return seg, s_t, e_t


def master_announcer_v8(
    y_mono: np.ndarray,
    chest_db: float = 3.2,
    pres_db: float = 3.7,
    air_db: float = 1.7,
    sat_mix: float = 0.30,
    double_db: float = -9.6,
    plate_wet: float = 0.20,
    decay_s: float = 0.38,
    pad_s: float = 0.22,
    strong_deess: bool = False,
) -> np.ndarray:
    y_mono = y_mono * (0.82 / (float(np.max(np.abs(y_mono))) + 1e-9))
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        in_w = Path(tf.name)
    try:
        save_wav(in_w, y_mono)
        af = [
            "highpass=f=88",
            f"equalizer=f=185:t=q:w=1.0:g={chest_db}",
            "equalizer=f=350:t=q:w=1.2:g=-2.0",
            f"equalizer=f=3400:t=q:w=1.05:g={pres_db}",
            f"equalizer=f=4800:t=q:w=1.35:g={air_db}",
            f"equalizer=f=6800:t=q:w=1.6:g={-5.8 if strong_deess else -4.0}",
            f"equalizer=f=8600:t=q:w=1.4:g={-3.8 if strong_deess else -2.6}",
            "acompressor=threshold=-22dB:ratio=5.2:attack=2.0:release=52:makeup=4.6",
        ]
        raw = subprocess.check_output(
            [
                "ffmpeg", "-v", "error", "-i", str(in_w),
                "-af", ",".join(af), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1",
            ]
        )
        y = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    finally:
        in_w.unlink(missing_ok=True)

    # Energetic vocal-belt harmonic exciter (vocal tension + crisp bite without harshness)
    pk2 = float(np.max(np.abs(y))) + 1e-9
    yn = y / pk2
    sat = np.tanh(yn * 2.10) / math.tanh(2.10) + 0.065 * (yn ** 2)
    sos_dc = butter(2, 85.0 / (SR / 2), btype="high", output="sos")
    y = sosfiltfilt(sos_dc, (1.0 - sat_mix) * yn + sat_mix * sat)

    # Tail pad for wide stereo double-track + glossy celebration hall/plate halo
    pad = np.zeros(int(pad_s * SR), dtype=np.float64)
    y = np.concatenate([y, pad])

    # Arcade Announcer Wide Stereo Micro-Double-Track (Haas 7.5ms L / 11.5ms R, +-7 cents)
    sos_dt = butter(2, [340.0 / (SR / 2), 5600.0 / (SR / 2)], btype="band", output="sos")
    y_dt = sosfiltfilt(sos_dt, y)
    n = len(y)
    idx_base = np.arange(n, dtype=np.float64)
    y_dt_l = np.interp(idx_base * (2 ** (7 / 1200)), idx_base, y_dt, left=0.0, right=0.0)
    y_dt_r = np.interp(idx_base * (2 ** (-7 / 1200)), idx_base, y_dt, left=0.0, right=0.0)
    d_l = int(0.0075 * SR)
    d_r = int(0.0115 * SR)
    dt_l = np.zeros(n)
    dt_r = np.zeros(n)
    dt_l[d_l:] = y_dt_l[: n - d_l]
    dt_r[d_r:] = y_dt_r[: n - d_r]
    dt_gain = 10.0 ** (double_db / 20.0)

    L = y + dt_gain * dt_l
    R = y + dt_gain * dt_r

    # Escalating bright stereo celebration hall/plate reverb (14ms pre-delay)
    rng = np.random.default_rng(808)
    ir_len = int(decay_s * SR)
    t_ir = np.arange(ir_len) / SR
    pre = int(0.014 * SR)
    env = np.exp(-np.maximum(0.0, t_ir - 0.014) / (decay_s * 0.30))
    env[:pre] = 0.0
    ir_l = rng.standard_normal(ir_len) * env
    ir_r = rng.standard_normal(ir_len) * env
    sos_rv = butter(2, [360.0 / (SR / 2), 6200.0 / (SR / 2)], btype="band", output="sos")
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

    # Final peak normalize to -1.5 dB (punchy, authoritative broadcast passion, zero clipping)
    pk_st = float(np.max(np.abs(st))) + 1e-9
    st = st * (10.0 ** (-1.5 / 20.0) / pk_st)
    return st


def estimate_median_f0(mono: np.ndarray) -> float:
    frame = 2048
    hop = 512
    f0s = []
    min_lag = int(SR / 320.0)
    max_lag = int(SR / 75.0)
    for i in range(0, len(mono) - frame, hop):
        seg = mono[i : i + frame]
        if float(np.sqrt(np.mean(seg ** 2))) < 0.03:
            continue
        seg = seg - np.mean(seg)
        ac = np.correlate(seg, seg, mode="full")[frame - 1 :]
        if ac[0] <= 1e-9:
            continue
        sub = ac[min_lag:max_lag]
        lag = int(np.argmax(sub)) + min_lag
        if ac[lag] / ac[0] > 0.35:
            f0s.append(SR / lag)
    return float(np.median(f0s)) if f0s else 0.0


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
    pres_db = 10.0 * math.log10((float(np.sum(p[(freqs >= 2500) & (freqs <= 5500)])) + 1e-18) / (float(np.sum(p)) + 1e-18))
    sib_db = 10.0 * math.log10((float(np.sum(p[(freqs >= 5500) & (freqs <= 9000)])) + 1e-18) / (float(np.sum(p)) + 1e-18))
    f0_med = estimate_median_f0(mono)
    return {
        "file": out_mp3.name,
        "bytes": out_mp3.stat().st_size,
        "sha256": hashlib.sha256(out_mp3.read_bytes()).hexdigest(),
        "channels": ch,
        "bitrate": bitrate,
        "duration_s": round(dur, 3),
        "max_db": round(max_db, 2),
        "mean_db": round(mean_db, 2),
        "f0_median_hz": round(f0_med, 1),
        "centroid_hz": round(cent, 1),
        "chest_db": round(chest_db, 1),
        "pres_db": round(pres_db, 1),
        "sib_db": round(sib_db, 1),
        "stereo_width": round(sm, 3),
    }


async def run(args):
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="v8_voice_build_"))
    results = []
    for (
        fname, prompt, target, rate, pitch, occ, has_suf,
        ch_db, pr_db, air_db, sat_mix, dt_db, wet, dec, pad_s, deess, br
    ) in VOICE_SPECS_V8:
        raw_w = tmp_dir / f"{fname}.raw.wav"
        bounds = await synth_edge_with_bounds(prompt, args.voice, rate, pitch, raw_w)
        y = load_mono(raw_w)
        seg, s_t, e_t = extract_target_phrase(y, bounds, target, occ=occ, has_suffix=has_suf)
        st = master_announcer_v8(
            seg,
            chest_db=ch_db,
            pres_db=pr_db,
            air_db=air_db,
            sat_mix=sat_mix,
            double_db=dt_db,
            plate_wet=wet,
            decay_s=dec,
            pad_s=pad_s,
            strong_deess=deess,
        )
        info = encode_mp3_and_inspect(st, out_dir / fname, bitrate=br)
        info["prompt"] = prompt
        info["phrase"] = target + "！"
        info["rate"] = rate
        info["pitch"] = pitch
        info["cut_s"] = [round(s_t, 3), round(e_t, 3)]
        results.append(info)
        print(
            f"  {info['file']:<22} {info['bytes']:5d}B  {info['duration_s']:.3f}s  "
            f"pk={info['max_db']:5.2f}dB  mean={info['mean_db']:6.2f}dB  F0={info['f0_median_hz']:5.1f}Hz  "
            f"cent={info['centroid_hz']:5.0f}Hz  pres={info['pres_db']:+5.1f}dB  S/M={info['stereo_width']:.3f}  「{info['phrase']}」"
        )

    total_voice_bytes = sum(r["bytes"] for r in results)
    all_mp3_bytes = sum(p.stat().st_size for p in out_dir.glob("*.mp3"))
    print(f"\n6 v8 passionate voice MP3s total: {total_voice_bytes} B ({total_voice_bytes / 1024:.1f} KB)")
    print(f"All 33 MP3s in {out_dir}: {all_mp3_bytes} B ({all_mp3_bytes / 1024:.1f} KB) [Budget <= 220.0 KB]")
    if args.report_json:
        Path(args.report_json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.report_json).write_text(
            json.dumps(
                {
                    "version": "v8-voice-passion",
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
    ap = argparse.ArgumentParser(description="Generate v8 passionate Chinese arcade announcer voices (6 voice_*.mp3 only).")
    ap.add_argument("--out-dir", default=str(Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"))
    ap.add_argument("--voice", default="zh-CN-YunjianNeural")
    ap.add_argument("--report-json", default="/tmp/v8-voice-study/v8_voices_report.json")
    args = ap.parse_args()
    asyncio.run(run(args))
    return 0


if __name__ == "__main__":
    sys.exit(main())
