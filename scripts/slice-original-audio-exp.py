#!/usr/bin/env python3
"""
Item #51 Internal Comparison Experiment: Direct Original Recording Audio Slicer
===============================================================================
WARNING: INTERNAL A/B LISTENING EXPERIMENT ONLY!
         DO NOT SHIP TO OFFICIAL APPID (wxc7fd8fd8b4292315) OR MERGE TO MAIN / RELEASE!
         Source audio is sliced from local 60fps iOS gameplay recording for internal
         acoustic benchmarking against the clean-room R7 organic synthesizer.

Reproducibly extracts, purifies (45 Hz HPF, zero-crossing onset/tail alignment,
2ms cosine fade-in, 15-25ms cosine fade-out, loudness calibration), and encodes
all 27 instrumental SFX MP3s into `wechat-minigame/assets/sfx/`.
All 6 Chinese voiceover MP3s (`voice_*.mp3`) remain 0-byte untouched!
"""

import json
import math
import os
import shutil
import subprocess
import wave
from fractions import Fraction

import numpy as np
from scipy.signal import butter, sosfiltfilt, resample_poly

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SFX_DIR = os.path.join(ROOT, "wechat-minigame", "assets", "sfx")
SOURCE_MP4 = (
    "/Users/shangguan/Library/Application Support/com.netease.uuremote/Download/"
    "ScreenRecording_12-19-2026 15-59-52_1.mp4"
)
WORK_DIR = "/tmp/audio-direct-slice-exp"
ORIG_WAV = os.path.join(WORK_DIR, "orig_full.wav")
R7_BACKUP_DIR = os.path.join(WORK_DIR, "r7-sfx")
AUDITION_MP3 = os.path.join(WORK_DIR, "exp-sliced-audition.mp3")
COMBO_TEST_MP3 = os.path.join(WORK_DIR, "exp-combo-and-mix-audition.mp3")
CATALOG_JSON = os.path.join(WORK_DIR, "slice-catalog.json")

SR = 44100


def ensure_orig_wav():
    os.makedirs(WORK_DIR, exist_ok=True)
    # Reuse cached WAV if already extracted with matching 44.1kHz stereo PCM
    alt_wav = "/tmp/v4-audio-study/orig_full.wav"
    if not os.path.exists(ORIG_WAV):
        if os.path.exists(alt_wav) and os.path.getsize(alt_wav) > 50_000_000:
            shutil.copy2(alt_wav, ORIG_WAV)
        else:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-i", SOURCE_MP4,
                    "-vn", "-acodec", "pcm_s16le", "-ar", str(SR), "-ac", "2", ORIG_WAV,
                ],
                check=True,
            )


def load_wav_stereo(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        n = w.getnframes()
        raw = w.readframes(n)
    data = np.frombuffer(raw, dtype=np.int16).reshape(-1, ch).astype(np.float64) / 32768.0
    if ch == 1:
        data = np.repeat(data, 2, axis=1)
    return sr, data


def decode_mp3_stereo(path):
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "pipe:1"]
    )
    arr = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    return arr


def highpass_45hz(seg):
    if len(seg) < 64:
        return seg
    sos = butter(2, 45.0 / (SR * 0.5), btype="highpass", output="sos")
    out = np.empty_like(seg)
    for c in range(seg.shape[1]):
        out[:, c] = sosfiltfilt(sos, seg[:, c])
    return out


def find_zero_crossing(mono, idx, search=88, direction=-1):
    """Find nearest zero-crossing to avoid DC step clicks."""
    n = len(mono)
    idx = max(1, min(n - 2, idx))
    best = idx
    best_abs = abs(mono[idx])
    for step in range(1, search + 1):
        cand = idx + direction * step
        if cand <= 0 or cand >= n - 1:
            break
        if mono[cand] * mono[cand - 1] <= 0:
            return cand
        if abs(mono[cand]) < best_abs:
            best_abs = abs(mono[cand])
            best = cand
    return best


def slice_clean(full_audio, approx_sec, dur_sec, pre_ms=1.5, onset_rel_db=-34.0, fade_in_ms=2.0, fade_out_ms=20.0):
    """
    Surgical slice around approx_sec:
    1. Search window [approx_sec - 0.035, approx_sec + 0.060] for true onset
       where amplitude first exceeds peak * 10^(onset_rel_db/20).
    2. Back off pre_ms and snap to zero crossing.
    3. Extract dur_sec, apply 45Hz HPF, and apply 2ms cosine fade-in & fade_out_ms cosine fade-out.
    """
    n = len(full_audio)
    w0 = max(0, int((approx_sec - 0.035) * SR))
    w1 = min(n, int((approx_sec + 0.080) * SR))
    win = full_audio[w0:w1]
    mono_win = np.max(np.abs(win), axis=1)
    pk = float(np.max(mono_win) + 1e-9)
    thresh = pk * (10.0 ** (onset_rel_db / 20.0))
    above = np.where(mono_win >= thresh)[0]
    onset_idx = w0 + int(above[0]) if len(above) > 0 else int(approx_sec * SR)
    start_idx = max(0, onset_idx - int(pre_ms * 0.001 * SR))

    mono_local = 0.5 * (full_audio[max(0, start_idx - 120):min(n, start_idx + 120), 0] +
                        full_audio[max(0, start_idx - 120):min(n, start_idx + 120), 1])
    local_ref = start_idx - max(0, start_idx - 120)
    zc_local = find_zero_crossing(mono_local, local_ref, search=66, direction=-1)
    start_idx = max(0, start_idx - 120) + zc_local

    end_idx = min(n, start_idx + int(round(dur_sec * SR)))
    seg = full_audio[start_idx:end_idx].copy()
    seg = highpass_45hz(seg)

    # Zero-crossing trim at end
    mono_end = 0.5 * (seg[:, 0] + seg[:, 1])
    if len(mono_end) > 200:
        end_zc = find_zero_crossing(mono_end, len(mono_end) - 2, search=88, direction=-1)
        seg = seg[: end_zc + 1]

    seg = apply_fades(seg, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)
    actual_start = start_idx / SR
    actual_dur = len(seg) / SR
    return seg, actual_start, actual_dur


def apply_fades(seg, fade_in_ms=2.0, fade_out_ms=20.0):
    out = seg.copy()
    n = len(out)
    fi = min(n // 4, max(1, int(round(fade_in_ms * 0.001 * SR))))
    fo = min(n // 2, max(1, int(round(fade_out_ms * 0.001 * SR))))
    t_in = np.linspace(0.0, 1.0, fi)
    out[:fi] *= (0.5 * (1.0 - np.cos(np.pi * t_in)))[:, None]
    t_out = np.linspace(0.0, 1.0, fo)
    out[-fo:] *= (0.5 * (1.0 + np.cos(np.pi * t_out)))[:, None]
    return out


def pitch_shift_poly(seg, semitones):
    """High-quality polyphase resampling pitch shift (zero phase-vocoder metallic artifacts)."""
    if abs(semitones) < 1e-4:
        return seg.copy()
    ratio = 2.0 ** (semitones / 12.0)
    # To shift pitch UP by ratio, resample down by 1/ratio (fewer samples played at same SR)
    frac = Fraction(1.0 / ratio).limit_denominator(200)
    up, down = frac.numerator, frac.denominator
    out_l = resample_poly(seg[:, 0], up, down)
    out_r = resample_poly(seg[:, 1], up, down)
    m = min(len(out_l), len(out_r))
    return np.stack([out_l[:m], out_r[:m]], axis=1)


def warm_low_shelf(seg, gain_db=2.2, cutoff_hz=240.0):
    """Gentle warm low-shelf boost for big-block placement weight."""
    sos = butter(2, cutoff_hz / (SR * 0.5), btype="lowpass", output="sos")
    extra = (10.0 ** (gain_db / 20.0)) - 1.0
    out = seg.copy()
    for c in range(seg.shape[1]):
        low = sosfiltfilt(sos, seg[:, c])
        out[:, c] = seg[:, c] + extra * low
    return out


def normalize_peak(seg, target_db=-2.6):
    out = seg.copy()
    pk = float(np.max(np.abs(out)) + 1e-12)
    target = 10.0 ** (target_db / 20.0)
    out *= target / pk
    # Gentle soft-knee safety limiter only above -1.0 dB (preserves calibrated peak!)
    ceil = 10.0 ** (-1.0 / 20.0)
    over = np.abs(out) > ceil
    if np.any(over):
        out[over] = np.sign(out[over]) * (ceil + (1.0 - ceil) * np.tanh((np.abs(out[over]) - ceil) / (1.0 - ceil)))
    return out


def mix_layers(layers):
    """layers: list of (seg, delay_sec, gain)"""
    total = 64
    for seg, d, _ in layers:
        total = max(total, int(round(d * SR)) + len(seg))
    out = np.zeros((total, 2), dtype=np.float64)
    for seg, d, g in layers:
        i0 = max(0, int(round(d * SR)))
        end = min(total, i0 + len(seg))
        out[i0:end] += seg[: end - i0] * g
    return out


def encode_mp3(seg, out_path, bitrate="64k", mono=False):
    tmp_wav = out_path + ".tmp.wav"
    if mono:
        m = 0.5 * (seg[:, 0] + seg[:, 1])
        pcm = np.clip(m * 32767.0, -32768, 32767).astype(np.int16)
        ch = 1
    else:
        pcm = np.clip(seg * 32767.0, -32768, 32767).astype(np.int16)
        ch = 2
    with wave.open(tmp_wav, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    # Pure standard CBR 64kbps 44.1kHz MP3 with ZERO ID3v2 tags and ZERO LAME Xing/Info header
    # (100% compatible with iOS/Android WeChat InnerAudioContext & WebAudio decodeAudioData!)
    cmd = [
        "ffmpeg", "-y", "-v", "error", "-i", tmp_wav,
        "-map_metadata", "-1",
        "-id3v2_version", "0",
        "-write_xing", "0",
        "-c:a", "libmp3lame", "-b:a", bitrate, "-ar", str(SR),
    ]
    if mono:
        cmd += ["-ac", "1"]
    else:
        cmd += ["-ac", "2", "-joint_stereo", "1"]
    cmd.append(out_path)
    subprocess.run(cmd, check=True)
    os.remove(tmp_wav)


def analyze_mp3(path):
    arr = decode_mp3_stereo(path)
    mono = 0.5 * (arr[:, 0] + arr[:, 1])
    pk_db = 20.0 * math.log10(float(np.max(np.abs(arr)) + 1e-12))
    rms_db = 20.0 * math.log10(float(np.sqrt(np.mean(mono ** 2)) + 1e-12))
    # FFT band ratios (same bands as R7 unit test)
    n = 1
    while n < len(mono):
        n <<= 1
    n = min(n, 65536)
    use = min(len(mono), n)
    win = 0.5 * (1.0 - np.cos(2.0 * np.pi * np.arange(use) / max(1, use - 1)))
    spec = np.fft.rfft(mono[:use] * win, n=n)
    pwr = np.abs(spec) ** 2
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    total_p = float(np.sum(pwr[1:]) + 1e-18)
    warm_pct = float(np.sum(pwr[(freqs >= 120) & (freqs <= 2400)]) / total_p * 100.0)
    metal_mask = (freqs >= 2800) & (freqs <= 6500)
    metal_pct = float(np.sum(pwr[metal_mask]) / total_p * 100.0)
    peak_metal_pct = float(np.max(pwr[metal_mask]) / total_p * 100.0) if np.any(metal_mask) else 0.0
    centroid = float(np.sum(freqs[1:] * pwr[1:]) / total_p)
    mid = 0.5 * (arr[:, 0] + arr[:, 1])
    side = 0.5 * (arr[:, 0] - arr[:, 1])
    sm_ratio = float(np.sqrt(np.mean(side ** 2)) / (np.sqrt(np.mean(mid ** 2)) + 1e-9))
    return {
        "bytes": os.path.getsize(path),
        "durSec": round(len(arr) / SR, 3),
        "peakDb": round(pk_db, 2),
        "rmsDb": round(rms_db, 2),
        "centroidHz": round(centroid, 1),
        "warmPct": round(warm_pct, 2),
        "metalPct": round(metal_pct, 2),
        "peakMetalPct": round(peak_metal_pct, 3),
        "stereoSM": round(sm_ratio, 3),
    }


def main():
    ensure_orig_wav()
    sr, full = load_wav_stereo(ORIG_WAV)
    assert sr == SR, f"Unexpected SR {sr}"

    catalog = []

    def emit(fname, seg, source_desc, target_db=-2.8, bitrate="64k", mono=False, note=""):
        out_path = os.path.join(SFX_DIR, fname)
        norm = normalize_peak(seg, target_db=target_db)
        # Always enforce standard CBR 64k (no 48k/56k oddities) for 100% iOS/Android compatibility
        encode_mp3(norm, out_path, bitrate="64k", mono=mono)
        stats = analyze_mp3(out_path)
        entry = {"file": fname, "source": source_desc, "note": note, **stats}
        catalog.append(entry)
        print(
            f"  [SLICE] {fname:22s} {stats['bytes']:5d}B  {stats['durSec']:.3f}s  "
            f"pk={stats['peakDb']:5.1f}dB  cent={stats['centroidHz']:6.1f}Hz  "
            f"warm={stats['warmPct']:5.1f}%  metal={stats['metalPct']:5.2f}%  "
            f"S/M={stats['stereoSM']:.2f} | {source_desc}"
        )

    def keep_r7_fallback(fname, reason):
        src = os.path.join(R7_BACKUP_DIR, fname)
        dst = os.path.join(SFX_DIR, fname)
        assert os.path.exists(src), f"Missing R7 backup: {src}"
        # Re-encode cleanly into pure CBR 64k without ID3v2/Xing headers (iOS WeChat safe)
        seg = decode_mp3_stereo(src)
        encode_mp3(seg, dst, bitrate="64k", mono=False)
        stats = analyze_mp3(dst)
        entry = {"file": fname, "source": "R7_FALLBACK", "note": reason, **stats}
        catalog.append(entry)
        print(
            f"  [R7-FB] {fname:22s} {stats['bytes']:5d}B  {stats['durSec']:.3f}s  "
            f"pk={stats['peakDb']:5.1f}dB  cent={stats['centroidHz']:6.1f}Hz  "
            f"warm={stats['warmPct']:5.1f}%  metal={stats['metalPct']:5.2f}%  "
            f"S/M={stats['stereoSM']:.2f} | {reason}"
        )

    print("=== Slicing 27 Instrumental SFX for Item #51 Direct-Slice Experiment ===")

    # 1. Ops: tap, pickup, place, place_big, invalid (Joint-Stereo MP3 for uniform pan-law loudness)
    s_tap, t0, d = slice_clean(full, 1.350, 0.140, pre_ms=1.0, fade_in_ms=2.0, fade_out_ms=18.0)
    emit("tap.mp3", s_tap, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=-3.6, bitrate="48k", mono=False,
         note="Pure isolated UI button click (prevGap 99s)")

    s_pick, t0, d = slice_clean(full, 23.267, 0.095, pre_ms=1.0, fade_in_ms=2.0, fade_out_ms=16.0)
    emit("pickup.mp3", s_pick, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=-3.2, bitrate="48k", mono=False,
         note="Pure isolated block pickup (prevGap 1.10s, nextGap 2.50s)")

    s_place, t0, d = slice_clean(full, 54.511, 0.115, pre_ms=1.0, fade_in_ms=2.0, fade_out_ms=18.0)
    emit("place.mp3", s_place, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=-2.8, bitrate="48k", mono=False,
         note="Pure isolated standard C#5 wood block placement (nextGap 1.78s)")

    s_place_b4, t0, d = slice_clean(full, 17.281, 0.125, pre_ms=1.0, fade_in_ms=2.0, fade_out_ms=20.0)
    s_place_big = apply_fades(warm_low_shelf(pitch_shift_poly(s_place_b4, -1.5), gain_db=2.2, cutoff_hz=260.0), 2.0, 20.0)
    emit("place_big.mp3", s_place_big, f"orig {t0:.3f}s (-1.5st +2.2dB low)", target_db=-2.4, bitrate="48k", mono=False,
         note="Pure isolated deeper B4 wood placement gently shifted -1.5st for 6+ cell weight")

    s_inv, t0, d = slice_clean(full, 53.681, 0.215, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=20.0)
    emit("invalid.mp3", s_inv, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=-3.4, bitrate="48k", mono=False,
         note="Pure isolated original double wood snapback bounce (183Hz->207Hz)")

    # 2. Clear Combo 1..8 (ALL 100% pure instrumental, ZERO English voiceover!)
    # Ear-verified pure instrumental timestamps (all Good/Great/Unbelievable instances rejected!)
    clear_specs = [
        ("clear_c1.mp3", 242.025, 0.620, 0.0, -2.8, "C Major clean L-clear (nextGap 1.34s, 0% voice)"),
        ("clear_c2.mp3", 248.675, 0.630, 0.0, -2.7, "C# Major clean L-clear (nextGap 2.60s, 0% voice)"),
        ("clear_c3.mp3", 212.791, 0.640, 0.0, -2.6, "D Major clean L-clear (nextGap 1.66s, 0% voice)"),
        ("clear_c4.mp3", 117.882, 0.650, 0.0, -2.5, "D# Major clean L-clear (nextGap 1.42s, 0% voice)"),
        ("clear_c5.mp3", 120.317, 0.670, 0.0, -2.4, "F Major clean L-clear (nextGap 3.25s, 0% voice)"),
        ("clear_c6.mp3", 127.096, 0.690, 0.0, -2.3, "F# Major clean L-clear (nextGap 3.51s, 0% voice)"),
    ]
    c6_clean_seg = None
    c6_t0 = 127.096
    for fname, t_approx, dur, shift, pk_db, note in clear_specs:
        seg, t0, d = slice_clean(full, t_approx, dur, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=24.0)
        if fname == "clear_c6.mp3":
            c6_clean_seg = seg.copy()
            c6_t0 = t0
        emit(fname, seg, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=pk_db, bitrate="56k", mono=False, note=note)

    # C7 (+1st -> G Major) & C8 (+2st -> G# Major) seamlessly shifted from purest original C6 (127.096s)
    # (Original combo scale in recording plateaus at F# Major / C6)
    s_c7 = apply_fades(pitch_shift_poly(c6_clean_seg, +1.0), 2.0, 24.0)
    emit("clear_c7.mp3", s_c7, f"orig {c6_t0:.3f}s (+1.0st poly)", target_db=-2.2, bitrate="56k", mono=False,
         note="G Major seamlessly extended +1st from pure orig C6 (127.096s, 0% voice)")

    s_c8 = apply_fades(pitch_shift_poly(c6_clean_seg, +2.0), 2.0, 24.0)
    emit("clear_c8.mp3", s_c8, f"orig {c6_t0:.3f}s (+2.0st poly)", target_db=-2.1, bitrate="56k", mono=False,
         note="G# Major seamlessly extended +2st from pure orig C6 (127.096s, 0% voice)")

    # 3. clear_multi_layer.mp3 (played at +14ms on top of clear_cX for 2+ lines / cross clear)
    # Use 100% pure wide-stereo original sparkle shimmer (185.094s) + subtle bright crest (64.997s)
    s_spark, t_sp, d_sp = slice_clean(full, 185.094, 0.520, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=24.0)
    s_mile_raw, t_ml, d_ml = slice_clean(full, 64.997, 0.560, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=24.0)
    s_multi = apply_fades(
        mix_layers([
            (normalize_peak(s_spark, -3.5), 0.000, 0.85),
            (normalize_peak(s_mile_raw, -4.5), 0.020, 0.45),
        ]),
        2.0, 25.0,
    )
    emit("clear_multi_layer.mp3", s_multi, f"orig {t_sp:.3f}s + {t_ml:.3f}s (0% voice)", target_db=-2.6, bitrate="56k", mono=False,
         note="Wide-stereo pure original sparkle bloom for 2+ line/cross clear overlay (+14ms)")

    # 4. Gem break & Gem hit 0..5 (Joint-Stereo + tight -22dB onset threshold)
    s_gbreak, t0, d = slice_clean(full, 243.362, 0.185, pre_ms=1.0, onset_rel_db=-24.0, fade_in_ms=2.0, fade_out_ms=20.0)
    emit("gem_break.mp3", s_gbreak, f"orig {t0:.3f}s ({d*1000:.0f}ms)", target_db=-3.0, bitrate="48k", mono=False,
         note="Pure isolated crisp original gem pop-chime (nextGap 2.63s)")

    s_ghit_base, t_gh, d_gh = slice_clean(full, 295.878, 0.340, pre_ms=1.0, onset_rel_db=-22.0, fade_in_ms=2.0, fade_out_ms=22.0)
    gem_shifts = [-2.0, 0.0, +2.0, +4.0, +5.0, +7.0]
    for idx, st in enumerate(gem_shifts):
        gseg = apply_fades(pitch_shift_poly(s_ghit_base, st), 2.0, 22.0)
        emit(
            f"gem_hit_{idx}.mp3", gseg,
            f"orig {t_gh:.3f}s ({st:+.0f}st poly)" if abs(st) > 0.01 else f"orig {t_gh:.3f}s (native)",
            target_db=-2.9 + idx * 0.08, bitrate="56k", mono=False,
            note=f"Pure isolated original gem hit chime shifted {st:+.0f}st (0% voice)",
        )

    # 5. Milestone 80%
    emit("milestone_80.mp3", s_mile_raw, f"orig {t_ml:.3f}s ({d_ml*1000:.0f}ms)", target_db=-2.8, bitrate="56k", mono=False,
         note="Pure isolated original milestone shimmer chime (0% voice)")

    # 6. All Clear (156.275s in recording has loud English 'Unbelievable!' speech -> REJECTED!
    #    Crafted 100% from pure instrumental original harp arpeggio 8.974s + Well-Done sparkle 167.923s)
    s_harp, t_hp, _ = slice_clean(full, 8.974, 0.720, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=25.0)
    s_wd, t_wd, _ = slice_clean(full, 167.923, 0.840, pre_ms=1.5, onset_rel_db=-22.0, fade_in_ms=2.0, fade_out_ms=25.0)
    s_allclear = apply_fades(
        mix_layers([
            (normalize_peak(s_harp, -3.0), 0.000, 0.92),
            (normalize_peak(s_wd, -2.5), 0.195, 0.96),
        ]),
        2.0, 25.0,
    )
    emit("all_clear.mp3", s_allclear, f"orig {t_hp:.3f}s + {t_wd:.3f}s (0% voice)", target_db=-2.1, bitrate="56k", mono=False,
         note="156.27s rejected (English 'Unbelievable!' voice); stitched pure orig harp 8.97s + WellDone sparkle 167.92s")

    # 7. Level Win (339.424s: 100% pure instrumental marimba waterfall + radiant major chord, trimmed before 341.31s UI pop)
    s_win, t_wn, d_wn = slice_clean(full, 339.424, 1.560, pre_ms=1.5, fade_in_ms=2.0, fade_out_ms=25.0)
    emit("win.mp3", s_win, f"orig {t_wn:.3f}s ({d_wn*1000:.0f}ms)", target_db=-2.0, bitrate="56k", mono=False,
         note="Pure isolated original Level Win marimba waterfall & chord (trimmed before 341.31s pop, 0% voice)")

    # 8. Deadlock countdown tick (261.007s: 1st countdown tick pulse, cleanly trimmed before 2nd tick at 261.67s)
    s_tick, t_tk, d_tk = slice_clean(full, 261.007, 0.300, pre_ms=1.2, fade_in_ms=2.0, fade_out_ms=22.0)
    emit("tick.mp3", s_tick, f"orig {t_tk:.3f}s ({d_tk*1000:.0f}ms)", target_db=-3.6, bitrate="48k", mono=False,
         note="Pure isolated original deadlock countdown tick (trimmed before 261.67s next tick)")

    # 9. Missing events in original recording: fail & revive -> keep R7 warm organic fallback honestly!
    keep_r7_fallback("fail.mp3", "Original recording has no fail melody (265.33s is 5-star rating popup, So Close is silent) -> R7 warm fallback")
    keep_r7_fallback("revive.mp3", "Original recording never executes an ad-revive blast -> R7 warm fallback")

    # Summary of all 33 MP3s (27 instrumental + 6 untouched Chinese voices)
    all_mp3 = sorted(f for f in os.listdir(SFX_DIR) if f.endswith(".mp3"))
    total_bytes = sum(os.path.getsize(os.path.join(SFX_DIR, f)) for f in all_mp3)
    inst_bytes = sum(e["bytes"] for e in catalog)
    voice_bytes = total_bytes - inst_bytes
    print(f"\n=== Pack Size Summary ===")
    print(f"  27 instrumental MP3s : {inst_bytes:,} B ({inst_bytes/1024:.1f} KB)")
    print(f"   6 untouched voices  : {voice_bytes:,} B ({voice_bytes/1024:.1f} KB)")
    print(f"  33 total MP3s        : {total_bytes:,} B ({total_bytes/1024:.1f} KB) [Limit <= 260 KB]")

    with open(CATALOG_JSON, "w", encoding="utf-8") as f:
        json.dump(
            {
                "total33Bytes": total_bytes,
                "instrumental27Bytes": inst_bytes,
                "voice6Bytes": voice_bytes,
                "items": catalog,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )

    # Build full 27-clip sequential audition MP3 from final encoded MP3s!
    gap = np.zeros((int(0.38 * SR), 2), dtype=np.float64)
    parts = []
    cur = 0.0
    print("\n=== Audition Reel Map (exp-sliced-audition.mp3) ===")
    for idx, entry in enumerate(catalog):
        arr = decode_mp3_stereo(os.path.join(SFX_DIR, entry["file"]))
        dur = len(arr) / SR
        print(f"  #{idx+1:02d} @{cur:05.2f}s..{cur+dur:05.2f}s | {entry['file']:22s} | {entry['source']}")
        parts.append(arr)
        parts.append(gap)
        cur += dur + 0.38
    aud = np.concatenate(parts, axis=0)
    encode_mp3(aud, AUDITION_MP3, bitrate="160k", mono=False)

    # Build musical combo + multi-layer + gem cascade + all-clear context audition MP3
    d_mp3 = lambda name: decode_mp3_stereo(os.path.join(SFX_DIR, name))
    seq_parts = []
    # A) 8-step combo chain
    combo_mix = mix_layers([
        (d_mp3(f"clear_c{i}.mp3"), (i - 1) * 0.42, 0.92 + i * 0.01) for i in range(1, 9)
    ] + [(d_mp3("clear_multi_layer.mp3"), 7 * 0.42 + 0.014, 0.84)])
    seq_parts += [normalize_peak(combo_mix, -2.0), np.zeros((int(0.60 * SR), 2))]
    # B) Multi-line clear (clear_c2 + clear_multi_layer @ +14ms)
    multi_mix = mix_layers([
        (d_mp3("clear_c2.mp3"), 0.0, 0.94),
        (d_mp3("clear_multi_layer.mp3"), 0.014, 0.85),
    ])
    seq_parts += [normalize_peak(multi_mix, -2.0), np.zeros((int(0.60 * SR), 2))]
    # C) Gem break + 6-step gem cascade
    gem_mix = mix_layers(
        [(d_mp3("gem_break.mp3"), 0.0, 0.84)] +
        [(d_mp3(f"gem_hit_{i}.mp3"), 0.11 + i * 0.11, 0.86 + i * 0.02) for i in range(6)]
    )
    seq_parts += [normalize_peak(gem_mix, -2.0), np.zeros((int(0.60 * SR), 2))]
    # D) Clear C4 + All Clear @ +38ms
    ac_mix = mix_layers([
        (d_mp3("clear_c4.mp3"), 0.0, 0.85),
        (d_mp3("all_clear.mp3"), 0.038, 0.98),
    ])
    seq_parts += [normalize_peak(ac_mix, -2.0), np.zeros((int(0.60 * SR), 2))]
    # E) Win
    seq_parts += [normalize_peak(d_mp3("win.mp3"), -2.0)]
    encode_mp3(np.concatenate(seq_parts, axis=0), COMBO_TEST_MP3, bitrate="160k", mono=False)
    print(f"\nWrote audition files:\n  {AUDITION_MP3}\n  {COMBO_TEST_MP3}")


if __name__ == "__main__":
    main()
