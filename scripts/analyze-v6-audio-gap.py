#!/usr/bin/env python3
"""
v6 Multi-Band Mel-Envelope & Psychoacoustic Gap Diagnosis (Original iOS vs Candidate SFX)
========================================================================================
Computes 4-segment x 16-Mel-band spectro-temporal energy matrix, spectral centroid,
high-frequency harshness (3.5-10 kHz vs 250-2500 Hz), attack rise time, roughness
(20-150 Hz envelope modulation), -20dB/-30dB decay time, stereo width, and voiceover
integration metrics for all 8 canonical groups.

Can be run both for v5 gap diagnosis (producing docs/V6_AUDIO_GAP_DIAGNOSIS.md) and
later on v6 assets to objectively measure similarity gain!
"""

import argparse
import json
import math
import subprocess
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
ORIG_WAV = Path("/tmp/v4-audio-study/orig_full.wav")


def read_stereo_wav(wav_path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    with wave.open(str(wav_path), "rb") as wf:
        ch = wf.getnchannels()
        frames = wf.readframes(wf.getnframes())
    data = np.frombuffer(frames, dtype=np.int16).astype(np.float64) / 32768.0
    if ch >= 2:
        data = data.reshape(-1, ch)
        L = data[:, 0]
        R = data[:, 1]
        M = 0.5 * (L + R)
    else:
        L = R = M = data
    return L, R, M


def decode_mp3(mp3_path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Decode MP3 preserving stereo if stereo, else L=R=M."""
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp3_path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "pipe:1"]
    )
    arr = np.frombuffer(raw, dtype=np.float32).astype(np.float64).reshape(-1, 2)
    L, R = arr[:, 0], arr[:, 1]
    M = 0.5 * (L + R)
    return L, R, M


def normalize_peak(L: np.ndarray, R: np.ndarray, target_peak: float = 0.78) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    pk = max(float(np.max(np.abs(L))), float(np.max(np.abs(R))), 1e-7)
    s = target_peak / pk if pk > 0.005 else 1.0
    Ln = np.clip(L * s, -0.98, 0.98)
    Rn = np.clip(R * s, -0.98, 0.98)
    return Ln, Rn, 0.5 * (Ln + Rn)


def slice_orig(L: np.ndarray, R: np.ndarray, start_s: float, dur_s: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    s0 = max(0, int(round(start_s * SR)))
    n = max(64, int(round(dur_s * SR)))
    Ls = L[s0 : s0 + n].copy()
    Rs = R[s0 : s0 + n].copy()
    if len(Ls) < n:
        Ls = np.pad(Ls, (0, n - len(Ls)))
        Rs = np.pad(Rs, (0, n - len(Rs)))
    return normalize_peak(Ls, Rs, 0.78)


def concat_stereo(items: list[tuple[np.ndarray, np.ndarray, np.ndarray]], gap_s: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    step = int(round(gap_s * SR))
    total = step * (len(items) - 1) + len(items[-1][0])
    L = np.zeros(total, dtype=np.float64)
    R = np.zeros(total, dtype=np.float64)
    for idx, (li, ri, _) in enumerate(items):
        s0 = idx * step
        L[s0 : s0 + len(li)] += li
        R[s0 : s0 + len(ri)] += ri
    return normalize_peak(L, R, 0.78)


def mix_stereo(events: list[dict], sfx_dir: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    decoded = []
    total = 64
    for ev in events:
        L, R, _ = decode_mp3(sfx_dir / ev["file"])
        s0 = int(round(ev.get("delay", 0.0) * SR))
        g = ev.get("gain", 1.0)
        total = max(total, s0 + len(L))
        decoded.append((s0, g, L, R))
    outL = np.zeros(total, dtype=np.float64)
    outR = np.zeros(total, dtype=np.float64)
    for s0, g, L, R in decoded:
        outL[s0 : s0 + len(L)] += L * g
        outR[s0 : s0 + len(R)] += R * g
    return normalize_peak(outL, outR, 0.78)


def trim_to_onset(L: np.ndarray, R: np.ndarray, thresh_ratio: float = 0.04) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    M = 0.5 * (L + R)
    pk = float(np.max(np.abs(M))) + 1e-9
    idx = np.where(np.abs(M) > pk * thresh_ratio)[0]
    if len(idx) == 0:
        return L, R, M
    s0 = max(0, int(idx[0]) - int(0.004 * SR))
    return L[s0:], R[s0:], M[s0:]


def hz_to_mel(hz: float) -> float:
    return 2595.0 * math.log10(1.0 + hz / 700.0)


def mel_to_hz(mel: float) -> float:
    return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)


def compute_16_mel_bands(x: np.ndarray) -> np.ndarray:
    if len(x) < 32:
        return np.full(16, -90.0)
    nfft = max(1024, 1 << (len(x) - 1).bit_length())
    nfft = min(nfft, 32768)
    win = np.hanning(len(x))
    spec = np.abs(np.fft.rfft(x * win, n=nfft)) ** 2
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    mel_edges = np.linspace(hz_to_mel(80.0), hz_to_mel(12000.0), 17)
    hz_edges = [mel_to_hz(m) for m in mel_edges]
    bands = np.zeros(16, dtype=np.float64)
    total_e = float(np.sum(spec)) + 1e-18
    for i in range(16):
        mask = (freqs >= hz_edges[i]) & (freqs < hz_edges[i + 1])
        e = float(np.sum(spec[mask])) if np.any(mask) else 0.0
        # Relative band energy in dB (normalized to clip total energy so loudness doesn't bias timbre!)
        bands[i] = 10.0 * math.log10(e / total_e + 1e-9)
    return bands


def compute_4x16_matrix(m: np.ndarray) -> np.ndarray:
    """Split clip into 4 temporal windows (Attack/Body/Decay/Tail) x 16 Mel bands."""
    dur = len(m) / SR
    if dur < 0.20:
        # Short percussive: proportional 4 segments [0-15%, 15-40%, 40-70%, 70-100%]
        cuts = [0.0, 0.15 * dur, 0.40 * dur, 0.70 * dur, dur]
    elif dur < 0.80:
        cuts = [0.0, 0.045, 0.18, 0.40, dur]
    else:
        cuts = [0.0, 0.06, 0.25, 0.55, dur]
    mat = np.zeros((4, 16), dtype=np.float64)
    for i in range(4):
        s0 = int(round(cuts[i] * SR))
        s1 = min(len(m), max(s0 + 32, int(round(cuts[i + 1] * SR))))
        seg = m[s0:s1]
        mat[i] = compute_16_mel_bands(seg)
    return mat


def analyze_clip(L: np.ndarray, R: np.ndarray, align_onset: bool = True) -> dict:
    if align_onset:
        L, R, M = trim_to_onset(L, R)
    else:
        M = 0.5 * (L + R)

    dur_ms = len(M) / SR * 1000.0
    # Spectrum
    nfft = min(65536, max(2048, 1 << (len(M) - 1).bit_length()))
    spec = np.abs(np.fft.rfft(M * np.hanning(len(M)), n=nfft))
    pow_spec = spec ** 2
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    sum_mag = float(np.sum(spec)) + 1e-12
    sum_pow = float(np.sum(pow_spec)) + 1e-18

    centroid_hz = float(np.sum(freqs * spec) / sum_mag)
    cum_pow = np.cumsum(pow_spec) / sum_pow
    rolloff85_hz = float(freqs[min(len(freqs) - 1, int(np.searchsorted(cum_pow, 0.85)))])

    # Band ratios (dB)
    def band_e(f0, f1):
        return float(np.sum(pow_spec[(freqs >= f0) & (freqs < f1)])) + 1e-18

    e_low = band_e(80, 280)
    e_warm = band_e(280, 1200)
    e_pres = band_e(1200, 3500)
    e_harsh = band_e(3500, 10000)
    e_body = band_e(250, 2500)

    harshness_db = 10.0 * math.log10(e_harsh / e_body)
    warmth_db = 10.0 * math.log10(e_warm / (e_pres + e_harsh))
    low_ratio_db = 10.0 * math.log10(e_low / sum_pow)

    # Envelope (10ms RMS)
    win = max(16, int(0.010 * SR))
    sq = M ** 2
    rms_env = np.sqrt(np.convolve(sq, np.ones(win) / win, mode="same") + 1e-12)
    pk_env = float(np.max(rms_env))
    pk_idx = int(np.argmax(rms_env))

    # Attack rise time (10% -> 90% of peak RMS before peak)
    pre = rms_env[: pk_idx + 1]
    i10 = int(np.argmax(pre >= 0.10 * pk_env)) if np.any(pre >= 0.10 * pk_env) else 0
    i90 = int(np.argmax(pre >= 0.90 * pk_env)) if np.any(pre >= 0.90 * pk_env) else pk_idx
    attack_rise_ms = max(0.5, (i90 - i10) / SR * 1000.0)

    # Crest factor
    rms_all = float(np.sqrt(np.mean(M ** 2) + 1e-12))
    crest_db = 20.0 * math.log10((float(np.max(np.abs(M))) + 1e-9) / rms_all)

    # Effective decay duration: last index above -20 dB and -30 dB of peak RMS
    idx20 = np.where(rms_env >= pk_env * 0.10)[0]
    idx30 = np.where(rms_env >= pk_env * 0.0316)[0]
    decay_t20_ms = float((idx20[-1] - i10) / SR * 1000.0) if len(idx20) > 0 else dur_ms
    decay_t30_ms = float((idx30[-1] - i10) / SR * 1000.0) if len(idx30) > 0 else dur_ms

    # Roughness: modulation energy in 20–150 Hz of amplitude envelope (normalized by DC)
    env_abs = np.abs(M)
    # downsample envelope by 20 (~2205 Hz)
    env_ds = env_abs[::20]
    if len(env_ds) > 32:
        env_spec = np.abs(np.fft.rfft(env_ds - np.mean(env_ds)))
        env_f = np.fft.rfftfreq(len(env_ds), 20.0 / SR)
        rough_band = env_spec[(env_f >= 20.0) & (env_f <= 150.0)]
        roughness = float(np.sum(rough_band) / (np.sum(env_spec) + 1e-9))
    else:
        roughness = 0.0

    # Stereo width: Side RMS / Mid RMS (overall and tail > 150ms)
    S = 0.5 * (L - R)
    stereo_width = float(np.sqrt(np.mean(S ** 2)) / (np.sqrt(np.mean(M ** 2)) + 1e-9))
    tail_s0 = min(len(M) - 1, int(0.15 * SR))
    if len(M) - tail_s0 > 200:
        stereo_tail = float(np.sqrt(np.mean(S[tail_s0:] ** 2)) / (np.sqrt(np.mean(M[tail_s0:] ** 2)) + 1e-9))
    else:
        stereo_tail = stereo_width

    mel_mat = compute_4x16_matrix(M)
    mel_global = compute_16_mel_bands(M)

    return {
        "dur_ms": round(dur_ms, 1),
        "centroid_hz": round(centroid_hz, 1),
        "rolloff85_hz": round(rolloff85_hz, 1),
        "harshness_db": round(harshness_db, 2),
        "warmth_db": round(warmth_db, 2),
        "low_ratio_db": round(low_ratio_db, 2),
        "attack_rise_ms": round(attack_rise_ms, 1),
        "crest_db": round(crest_db, 2),
        "decay_t20_ms": round(decay_t20_ms, 1),
        "decay_t30_ms": round(decay_t30_ms, 1),
        "roughness": round(roughness, 3),
        "stereo_width": round(stereo_width, 3),
        "stereo_tail": round(stereo_tail, 3),
        "mel_mat": mel_mat.tolist(),
        "mel_global": mel_global.tolist(),
    }


def compare_metrics(orig: dict, cand: dict) -> dict:
    # 4x16 Mel matrix MAE (dB) and cosine similarity on shifted dB (+90)
    m_o = np.array(orig["mel_mat"], dtype=np.float64).ravel()
    m_c = np.array(cand["mel_mat"], dtype=np.float64).ravel()
    mel_mae_db = float(np.mean(np.abs(m_o - m_c)))
    # Shift to positive energy above floor (-65 dB)
    v_o = np.maximum(0.0, m_o + 65.0)
    v_c = np.maximum(0.0, m_c + 65.0)
    cos_sim = float(np.dot(v_o, v_c) / ((np.linalg.norm(v_o) * np.linalg.norm(v_c)) + 1e-9))

    g_o = np.maximum(0.0, np.array(orig["mel_global"]) + 65.0)
    g_c = np.maximum(0.0, np.array(cand["mel_global"]) + 65.0)
    global_cos = float(np.dot(g_o, g_c) / ((np.linalg.norm(g_o) * np.linalg.norm(g_c)) + 1e-9))

    # Composite psychoacoustic closeness score (0-100)
    pen_cent = min(20.0, abs(cand["centroid_hz"] - orig["centroid_hz"]) / 120.0)
    pen_harsh = min(20.0, abs(cand["harshness_db"] - orig["harshness_db"]) * 1.4)
    pen_warm = min(15.0, abs(cand["warmth_db"] - orig["warmth_db"]) * 1.1)
    pen_t30 = min(15.0, abs(cand["decay_t30_ms"] - orig["decay_t30_ms"]) / 45.0)
    pen_mel = min(25.0, mel_mae_db * 1.2)
    composite = max(0.0, min(100.0, 100.0 - 0.55 * (pen_cent + pen_harsh + pen_warm + pen_t30 + pen_mel) + 15.0 * (cos_sim - 0.85)))

    return {
        "delta_centroid_hz": round(cand["centroid_hz"] - orig["centroid_hz"], 1),
        "delta_harshness_db": round(cand["harshness_db"] - orig["harshness_db"], 2),
        "delta_warmth_db": round(cand["warmth_db"] - orig["warmth_db"], 2),
        "delta_t20_ms": round(cand["decay_t20_ms"] - orig["decay_t20_ms"], 1),
        "delta_t30_ms": round(cand["decay_t30_ms"] - orig["decay_t30_ms"], 1),
        "delta_roughness": round(cand["roughness"] - orig["roughness"], 3),
        "delta_stereo_width": round(cand["stereo_width"] - orig["stereo_width"], 3),
        "mel_4x16_mae_db": round(mel_mae_db, 2),
        "mel_4x16_cosine_pct": round(cos_sim * 100.0, 1),
        "mel_global_cosine_pct": round(global_cos * 100.0, 1),
        "composite_similarity": round(composite, 1),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sfx-dir", default="wechat-minigame/assets/sfx")
    parser.add_argument("--label", default="v5")
    parser.add_argument("--voice-delay", type=float, default=0.14)
    parser.add_argument("--out-json", default="/tmp/v6-audio-study/v5_gap_metrics.json")
    parser.add_argument("--out-md", default="")
    args = parser.parse_args()

    sfx_dir = Path(args.sfx_dir)
    oL, oR, _ = read_stereo_wav(ORIG_WAV)

    vd = args.voice_delay
    GROUPS = [
        {
            "id": "01_pickup",
            "name": "拾起方块 (Pickup)",
            "orig": slice_orig(oL, oR, 21.02, 0.30),
            "cand": normalize_peak(*decode_mp3(sfx_dir / "pickup.mp3")[:2], 0.78),
            "align": True,
        },
        {
            "id": "02_place",
            "name": "落块放置 (Place 标准+大块)",
            "orig": concat_stereo([slice_orig(oL, oR, 22.17, 0.30), slice_orig(oL, oR, 53.65, 0.38)], 0.42),
            "cand": concat_stereo(
                [normalize_peak(*decode_mp3(sfx_dir / "place.mp3")[:2]), normalize_peak(*decode_mp3(sfx_dir / "place_big.mp3")[:2])],
                0.42,
            ),
            "align": False,
        },
        {
            "id": "03_clear_1l_sfx_only",
            "name": "单行消除纯器乐 (Clear C1, 无声对比原版纯消除)",
            "orig": slice_orig(oL, oR, 90.04, 0.72),
            "cand": normalize_peak(*decode_mp3(sfx_dir / "clear_c1.mp3")[:2], 0.78),
            "align": True,
        },
        {
            "id": "03b_clear_1l_with_voice",
            "name": "单行消除 + 人声 (Clear C1 + Good/漂亮)",
            "orig": slice_orig(oL, oR, 42.23, 1.05),
            "cand": mix_stereo(
                [{"file": "clear_c1.mp3", "delay": 0.0, "gain": 0.92}, {"file": "voice_good.mp3", "delay": vd, "gain": 0.88}],
                sfx_dir,
            ),
            "align": True,
        },
        {
            "id": "04_clear_multi",
            "name": "多行/十字同消 + 人声 (Clear Multi + Great/太棒了)",
            "orig": slice_orig(oL, oR, 312.07, 1.15),
            "cand": mix_stereo(
                [
                    {"file": "clear_c2.mp3", "delay": 0.0, "gain": 0.90},
                    {"file": "clear_multi_layer.mp3", "delay": 0.015, "gain": 0.78},
                    {"file": "voice_great.mp3", "delay": vd, "gain": 0.88},
                ],
                sfx_dir,
            ),
            "align": True,
        },
        {
            "id": "05_combo_1to6",
            "name": "连击 1→6 半音阶爬升 (C→C#→D→D#→F→F#)",
            "orig": concat_stereo(
                [
                    slice_orig(oL, oR, 90.04, 0.72),
                    slice_orig(oL, oR, 100.64, 0.72),
                    slice_orig(oL, oR, 108.23, 0.72),
                    slice_orig(oL, oR, 117.88, 0.72),
                    slice_orig(oL, oR, 120.31, 0.72),
                    slice_orig(oL, oR, 124.98, 0.95),
                ],
                0.48,
            ),
            "cand": mix_stereo(
                [
                    {"file": "clear_c1.mp3", "delay": 0.00, "gain": 0.88},
                    {"file": "clear_c2.mp3", "delay": 0.48, "gain": 0.88},
                    {"file": "clear_c3.mp3", "delay": 0.96, "gain": 0.90},
                    {"file": "clear_c4.mp3", "delay": 1.44, "gain": 0.90},
                    {"file": "clear_c5.mp3", "delay": 1.92, "gain": 0.92},
                    {"file": "clear_c6.mp3", "delay": 2.40, "gain": 0.94},
                    {"file": "clear_multi_layer.mp3", "delay": 2.42, "gain": 0.72},
                ],
                sfx_dir,
            ),
            "align": False,
        },
        {
            "id": "06_gem_hit",
            "name": "宝石破箱与精灵尘连珠 (Gem Cascade)",
            "orig": concat_stereo([slice_orig(oL, oR, 295.83, 0.55), slice_orig(oL, oR, 333.42, 0.75)], 0.34),
            "cand": mix_stereo(
                [
                    {"file": "gem_break.mp3", "delay": 0.00, "gain": 0.82},
                    {"file": "gem_hit_0.mp3", "delay": 0.12, "gain": 0.85},
                    {"file": "gem_hit_1.mp3", "delay": 0.25, "gain": 0.88},
                    {"file": "gem_hit_2.mp3", "delay": 0.38, "gain": 0.90},
                    {"file": "gem_hit_3.mp3", "delay": 0.51, "gain": 0.92},
                ],
                sfx_dir,
            ),
            "align": False,
        },
        {
            "id": "07_all_clear",
            "name": "全清棋盘爆发 + 人声 (All Clear + Unbelievable)",
            "orig": slice_orig(oL, oR, 156.25, 1.35),
            "cand": mix_stereo(
                [
                    {"file": "all_clear.mp3", "delay": 0.00, "gain": 0.90},
                    {"file": "voice_allclear.mp3", "delay": vd, "gain": 0.90},
                ],
                sfx_dir,
            ),
            "align": True,
        },
        {
            "id": "08_win",
            "name": "关卡胜利瀑布 + 人声 (Win Waterfall)",
            "orig": slice_orig(oL, oR, 339.41, 1.45),
            "cand": mix_stereo(
                [
                    {"file": "win.mp3", "delay": 0.00, "gain": 0.90},
                    {"file": "voice_win.mp3", "delay": 0.38, "gain": 0.88},
                ],
                sfx_dir,
            ),
            "align": True,
        },
    ]

    report = {"label": args.label, "groups": [], "voices": []}
    for g in GROUPS:
        om = analyze_clip(g["orig"][0], g["orig"][1], align_onset=g["align"])
        cm = analyze_clip(g["cand"][0], g["cand"][1], align_onset=g["align"])
        diff = compare_metrics(om, cm)
        report["groups"].append({"id": g["id"], "name": g["name"], "orig": om, "cand": cm, "diff": diff})

    # Analyze standalone voice files
    for vf in sorted(sfx_dir.glob("voice_*.mp3")):
        L, R, M = decode_mp3(vf)
        vm = analyze_clip(L, R, align_onset=True)
        report["voices"].append({"file": vf.name, "metrics": vm})

    avg_mel = sum(g["diff"]["mel_4x16_cosine_pct"] for g in report["groups"]) / len(report["groups"])
    avg_comp = sum(g["diff"]["composite_similarity"] for g in report["groups"]) / len(report["groups"])
    report["summary"] = {
        "avg_mel_4x16_cosine_pct": round(avg_mel, 1),
        "avg_composite_similarity": round(avg_comp, 1),
    }

    Path(args.out_json).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out_json).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"=== {args.label} vs Original iOS Acoustic Diagnosis ===")
    print(f"Avg 4x16 Mel Cosine: {avg_mel:.1f}% | Avg Composite Similarity: {avg_comp:.1f}/100\n")
    print(f"{'Group':<25} {'Cent(O->C)':>18} {'Harsh(O->C)':>15} {'Warm(O->C)':>14} {'T30ms(O->C)':>15} {'StW(O->C)':>12} {'4x16Mel':>8} {'Score':>6}")
    print("-" * 120)
    for g in report["groups"]:
        o, c, d = g["orig"], g["cand"], g["diff"]
        print(
            f"{g['id']:<25} {o['centroid_hz']:6.0f}->{c['centroid_hz']:6.0f}Hz "
            f"{o['harshness_db']:+6.1f}->{c['harshness_db']:+5.1f} "
            f"{o['warmth_db']:+5.1f}->{c['warmth_db']:+5.1f} "
            f"{o['decay_t30_ms']:5.0f}->{c['decay_t30_ms']:5.0f}ms "
            f"{o['stereo_width']:.2f}->{c['stereo_width']:.2f} "
            f"{d['mel_4x16_cosine_pct']:6.1f}% {d['composite_similarity']:5.1f}"
        )

    print("\n--- Standalone Voices ---")
    for v in report["voices"]:
        m = v["metrics"]
        print(
            f"{v['file']:<24} dur={m['dur_ms']:5.0f}ms cent={m['centroid_hz']:6.0f}Hz "
            f"warm={m['warmth_db']:+5.1f}dB harsh={m['harshness_db']:+5.1f}dB "
            f"crest={m['crest_db']:4.1f}dB stW={m['stereo_width']:.2f}"
        )


if __name__ == "__main__":
    main()
