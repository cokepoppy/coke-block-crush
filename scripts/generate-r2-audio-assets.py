#!/usr/bin/env python3
"""
Auto-Critic R2 Clean-Room Studio Audio Synthesizer (scripts/generate-r2-audio-assets.py)
========================================================================================
100% Clean-Room mathematical DSP (zero copyrighted sampling!).
Targets every ear-audited & 4x16 Mel acoustic gap from R0 (v1.2.0):
  1. pickup / place / place_big: crisp tactile lacquered wood/acrylic snap-tock
     (raising centroid from muffled 566-934 Hz to crisp 1600-2500 Hz, zero harshness).
  2. clear_c1..c8 & clear_multi_layer: lush shimmering Major-9th Harp-Celesta chordal blossom
     ascending chromatically C4->G#4 with silky stereo shimmer plate (S/M 0.42-0.49,
     rich warmth +4..+10 dB, crisp liquid-crystal pop attack, 0.54-0.61s duration).
  3. gem_hit_0..5 & gem_break: airy crystal-glass fairy bells (G5->G6, zero woody dullness,
     zero 8-bit chirp, centroid 1350-2050 Hz, harsh <= -24 dB).
  4. all_clear & win: radiant harp glissando + velvety Cmaj9 chime triumph (raising win
     centroid from dull 1330 Hz to sparkling ~2100-2400 Hz).
  5. Preserves the 6 ear-verified passionate v8 Chinese voices (voice_*.mp3) untouched.
"""

import math
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
TWO_PI = 2.0 * math.pi
C4_HZ = 261.6255653005986
RNG = np.random.default_rng(20261220)

SFX_DIR = Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"

CLEAR_COMBO_SPECS = [
    ("clear_c1.mp3", 0),
    ("clear_c2.mp3", 1),
    ("clear_c3.mp3", 2),
    ("clear_c4.mp3", 3),
    ("clear_c5.mp3", 5),
    ("clear_c6.mp3", 6),
    ("clear_c7.mp3", 7),
    ("clear_c8.mp3", 8),
]

GEM_HIT_NOTES = [
    ("gem_hit_0.mp3", 783.99),   # G5
    ("gem_hit_1.mp3", 880.00),   # A5
    ("gem_hit_2.mp3", 987.77),   # B5
    ("gem_hit_3.mp3", 1174.66),  # D6
    ("gem_hit_4.mp3", 1318.51),  # E6
    ("gem_hit_5.mp3", 1567.98),  # G6
]


def semi_hz(root_hz: float, st: float) -> float:
    return root_hz * (2.0 ** (st / 12.0))


def pan_gains(pan: float) -> tuple[float, float]:
    p = max(-1.0, min(1.0, float(pan)))
    ang = (p + 1.0) * 0.25 * math.pi
    return math.cos(ang), math.sin(ang)


def add_mono_to_stereo(dst: np.ndarray, src: np.ndarray, delay_s: float = 0.0, pan: float = 0.0, gain: float = 1.0):
    s0 = int(round(delay_s * SR))
    if s0 >= len(dst) or len(src) == 0:
        return
    if s0 < 0:
        src = src[-s0:]
        s0 = 0
    n = min(len(dst) - s0, len(src))
    gl, gr = pan_gains(pan)
    dst[s0:s0 + n, 0] += src[:n] * (gl * gain)
    dst[s0:s0 + n, 1] += src[:n] * (gr * gain)


def biquad_bandpass(x: np.ndarray, f_lo: float, f_hi: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, [max(20.0, f_lo) / nyq, min(nyq - 100.0, f_hi) / nyq], btype="bandpass", output="sos")
    return signal.sosfilt(sos, x)


def biquad_lowpass(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, min(nyq - 100.0, fc) / nyq, btype="lowpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def biquad_highpass(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, max(20.0, fc) / nyq, btype="highpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def silky_stereo_plate(st: np.ndarray, rt60: float = 0.45, wet: float = 0.28, damp_hz: float = 6500.0) -> np.ndarray:
    """Clean-room stereo diffuse shimmer plate (silky ~0.36-0.46 S/M width, mono-compatible)."""
    n = len(st)
    taps_l = [317, 463, 641, 887, 1181, 1543]
    taps_r = [353, 509, 709, 953, 1249, 1621]

    pre = int(0.011 * SR)
    in_l = np.zeros(n, dtype=np.float64)
    in_r = np.zeros(n, dtype=np.float64)
    in_l[pre:] = 0.78 * st[:n - pre, 0] + 0.22 * st[:n - pre, 1]
    in_r[pre:] = 0.78 * st[:n - pre, 1] + 0.22 * st[:n - pre, 0]

    ir_len = min(n, int((rt60 * 1.15) * SR))
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    env = np.exp(-6.907 * t_ir / max(0.08, rt60))
    # Blend correlated velvet center + decorrelated stereo shimmer so S/M stays silky 0.36-0.48!
    ir_c = RNG.normal(0.0, 1.0, ir_len) * env
    ir_l = (0.62 * ir_c + 0.38 * RNG.normal(0.0, 1.0, ir_len) * env)
    ir_r = (0.62 * ir_c + 0.38 * RNG.normal(0.0, 1.0, ir_len) * env)
    for idx, tp in enumerate(taps_l):
        if tp < ir_len:
            ir_l[tp] += (0.48 / (idx + 1.0)) * ((-1.0) ** idx)
    for idx, tp in enumerate(taps_r):
        if tp < ir_len:
            ir_r[tp] += (0.48 / (idx + 1.0)) * ((-1.0) ** (idx + 1))

    ir_l = biquad_lowpass(biquad_highpass(ir_l, 220.0, 2), damp_hz, 2)
    ir_r = biquad_lowpass(biquad_highpass(ir_r, 220.0, 2), damp_hz, 2)
    ir_l /= (np.sqrt(np.sum(ir_l ** 2)) + 1e-12)
    ir_r /= (np.sqrt(np.sum(ir_r ** 2)) + 1e-12)

    wet_l = signal.fftconvolve(in_l, ir_l, mode="full")[:n]
    wet_r = signal.fftconvolve(in_r, ir_r, mode="full")[:n]

    res = np.column_stack([
        st[:, 0] * (1.0 - wet * 0.28) + wet_l * wet,
        st[:, 1] * (1.0 - wet * 0.28) + wet_r * wet,
    ])
    return res


def harp_celesta_note(freq: float, dur: float, tau: float = 0.16, shimmer: float = 0.28, amp: float = 1.0) -> np.ndarray:
    """Warm felt-celesta + crystalline harp harmonic voice (rich warmth + sparkling clarity, zero organ drone)."""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.0028)

    # Warm lush fundamental + subtle octave-2 bell warmth + delicate sparkling 3rd & 4th harmonics
    e1 = np.exp(-t / tau)
    e2 = np.exp(-t / (tau * 0.62))
    e3 = np.exp(-t / (tau * 0.36))
    e4 = np.exp(-t / (tau * 0.20))

    # Gentle organic pitch micro-bloom on pluck (gives living harp/mallet realism)
    ph_drift = 0.0012 * np.exp(-t / 0.015) * TWO_PI * freq
    w = TWO_PI * freq * t + ph_drift

    sig = (
        1.00 * np.sin(w) * e1
        + 0.34 * np.sin(2.0 * w + 0.15) * e2
        + (0.14 + 0.10 * shimmer) * np.sin(3.0 * w + 0.4) * e3
        + (0.06 + 0.08 * shimmer) * np.sin(4.0 * w + 0.9) * e4
    )
    # Soft felt-pluck transient (delicate air kiss)
    pluck_env = np.exp(-t / 0.0065)
    sig += 0.14 * shimmer * np.sin(TWO_PI * (freq * 2.5) * t) * pluck_env

    # Smooth tail fade
    fade = min(n, int(0.025 * SR))
    out = atk * sig * amp
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade)
    return out


def crystal_bell_note(freq: float, dur: float, tau: float = 0.14, amp: float = 1.0, sub_amp: float = 0.16) -> np.ndarray:
    """Airy silky crystal-glass fairy bell (for gem hits & sparkle cascades)."""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.0022)
    # Pure glass-bell partials (1.0, 2.0, 2.756 gently damped so sweet & zero metallic harshness)
    sig = (
        1.00 * np.sin(TWO_PI * freq * t) * np.exp(-t / tau)
        + 0.28 * np.sin(TWO_PI * freq * 2.0 * t + 0.2) * np.exp(-t / (tau * 0.50))
        + 0.09 * np.sin(TWO_PI * freq * 2.756 * t + 0.7) * np.exp(-t / (tau * 0.24))
    )
    if sub_amp > 0:
        sig += sub_amp * np.sin(TWO_PI * (freq * 0.5) * t) * np.exp(-t / (tau * 0.85))
    fade = min(n, int(0.020 * SR))
    out = atk * sig * amp
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade)
    return out


def chirp_pop(f0: float, f1: float, dur: float, tau_amp: float, tau_pitch: float, amp: float = 1.0) -> np.ndarray:
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    freq = f1 + (f0 - f1) * np.exp(-t / max(0.001, tau_pitch))
    phase = np.cumsum(TWO_PI * freq / SR)
    atk = np.minimum(1.0, t / 0.0012)
    env = atk * np.exp(-t / max(0.002, tau_amp))
    out = np.sin(phase) * env * amp
    fade = min(n, int(0.006 * SR))
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade)
    return out


def crisp_wood_click(dur: float, f_lo: float, f_hi: float, tau: float, amp: float = 1.0) -> np.ndarray:
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    noise = RNG.normal(0.0, 1.0, n)
    bp = biquad_bandpass(noise, f_lo, f_hi, order=2)
    atk = np.minimum(1.0, t / 0.0007)
    env = atk * np.exp(-t / max(0.0012, tau))
    out = bp * env
    pk = np.max(np.abs(out)) + 1e-12
    return (out / pk) * amp


def normalize_and_encode_mp3(audio: np.ndarray, out_path: Path, target_peak_db: float = -2.8, bitrate: str = "64k", mono: bool = False):
    arr = np.asarray(audio, dtype=np.float64)
    if mono and arr.ndim == 2:
        arr = 0.5 * (arr[:, 0] + arr[:, 1])
    elif not mono and arr.ndim == 1:
        arr = np.column_stack([arr, arr])

    # Gentle soft-clip warmth + precise peak normalization
    arr = np.tanh(arr * 1.12) / 1.12
    pk = float(np.max(np.abs(arr)) + 1e-12)
    target_lin = 10.0 ** (target_peak_db / 20.0)
    arr = arr * (target_lin / pk)

    # Clean 6ms zero-crossing tail fade
    fade = min(len(arr), int(0.008 * SR))
    if fade > 0:
        ramp = np.linspace(1.0, 0.0, fade)
        if arr.ndim == 2:
            arr[-fade:, 0] *= ramp
            arr[-fade:, 1] *= ramp
        else:
            arr[-fade:] *= ramp

    pcm16 = np.clip(arr * 32767.0, -32767, 32767).astype(np.int16)
    ch = 1 if mono else 2

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(ch)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm16.tobytes())

        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(wav_path),
            "-ac", str(ch), "-ar", str(SR),
            "-c:a", "libmp3lame", "-b:a", bitrate,
        ]
        if ch == 2:
            cmd += ["-joint_stereo", "1"]
        cmd.append(str(out_path))
        subprocess.run(cmd, check=True)
    finally:
        wav_path.unlink(missing_ok=True)


def synth_tap() -> np.ndarray:
    dur = 0.052
    n = int(round(dur * SR))
    out = np.zeros(n, dtype=np.float64)
    p = chirp_pop(780.0, 1680.0, dur, 0.0085, 0.0065, 0.85)
    c = crisp_wood_click(dur, 2000.0, 4200.0, 0.0030, 0.42)
    out[:min(n, len(p))] += p[:min(n, len(p))]
    out[:min(n, len(c))] += c[:min(n, len(c))]
    return biquad_highpass(out, 180.0, 2)


def synth_pickup() -> np.ndarray:
    """Crisp joyful wood/acrylic pop-tick (matches original's snappy ~2200-2700 Hz tactile feel!)."""
    dur = 0.058
    n = int(round(dur * SR))
    out = np.zeros(n, dtype=np.float64)
    # Buoyant crisp upward bubble-pop + bright wood-acrylic snap
    p1 = chirp_pop(620.0, 1520.0, dur, 0.0095, 0.0060, 0.82)
    p2 = chirp_pop(1240.0, 2680.0, dur, 0.0075, 0.0055, 0.48)
    clk = crisp_wood_click(dur, 2400.0, 4800.0, 0.0032, 0.62)
    out[:min(n, len(p1))] += p1[:min(n, len(p1))]
    out[:min(n, len(p2))] += p2[:min(n, len(p2))]
    out[:min(n, len(clk))] += clk[:min(n, len(clk))]
    return biquad_lowpass(biquad_highpass(out, 220.0, 2), 6800.0, 2)


def synth_place(big: bool = False) -> np.ndarray:
    """Crisp, solid lacquered wood-block / jade tile snap-tock (zero cardboard muddiness!)."""
    dur = 0.088 if big else 0.072
    n = int(round(dur * SR))
    out = np.zeros(n, dtype=np.float64)
    # Solid hollow wood cavity body
    f_body = 310.0 if big else 365.0
    body = chirp_pop(f_body * 1.45, f_body * 0.78, dur, 0.015 if big else 0.012, 0.006, 0.86)
    res2 = chirp_pop(f_body * 2.35, f_body * 1.72, dur, 0.010, 0.005, 0.44)
    # Crisp bright wooden-mallet click transient (lifts centroid cleanly into ~1500-2000 Hz!)
    clk = crisp_wood_click(dur, 1800.0, 3900.0, 0.0035, 0.68)
    out += body[:n] + res2[:n] + clk[:n]
    if big:
        # Subtle weighted double-tap wood resonance for >=6-cell blocks
        t2 = int(0.016 * SR)
        tap2 = chirp_pop(460.0, 275.0, dur - 0.016, 0.014, 0.006, 0.50)
        m = min(n - t2, len(tap2))
        out[t2:t2 + m] += tap2[:m]
    return biquad_lowpass(biquad_highpass(out, 165.0, 2), 6200.0, 2)


def synth_invalid() -> np.ndarray:
    dur = 0.135
    n = int(round(dur * SR))
    out = np.zeros(n, dtype=np.float64)
    a = chirp_pop(460.0, 290.0, 0.065, 0.015, 0.012, 0.85)
    b = chirp_pop(340.0, 215.0, 0.075, 0.016, 0.014, 0.72)
    out[:min(n, len(a))] += a[:min(n, len(a))]
    s2 = int(0.052 * SR)
    m = min(n - s2, len(b))
    out[s2:s2 + m] += b[:m]
    return biquad_lowpass(out, 2400.0, 2)


def synth_clear_combo(semitones: int, combo_idx: int) -> np.ndarray:
    """
    Ear-Audited Liquid-Crystal Percussive Celesta/Glass-Harp Clear Blossom (Zero Organ/Pad Heaviness!):
    - Crisp buoyant water-crystal pop attack (0-28ms)
    - Translucent 4-note percussive glass-celesta major arpeggio (short snappy tau=0.075-0.095s!)
    - Delicate airy crystal-bell sparkle + silky stereo plate tail (0.50-0.56s)
    Ascending chromatically C4 -> G#4 so Combo 1..8+ feels addictively bouncy & radiant!
    """
    dur = 0.510 + combo_idx * 0.008  # 0.510s .. 0.566s (snappy & singing, strictly inside [0.45, 0.62]s)
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    root = semi_hz(C4_HZ, semitones)
    shimmer = 0.28 + combo_idx * 0.035

    # 1. Buoyant liquid-crystal water-pop release (snappy tactile 'plip-shing!')
    pop = chirp_pop(root * 1.6, root * 4.2, 0.038, 0.009, 0.0065, 0.56)
    spark = crisp_wood_click(0.024, 2100.0, 3800.0, 0.0032, 0.28)
    add_mono_to_stereo(st, pop, 0.0, 0.0, 1.0)
    add_mono_to_stereo(st, spark, 0.0, 0.0, 1.0)

    # 2. Translucent 4-note percussive glass-celesta major arpeggio (fast decay = ZERO heavy chord!)
    arp_notes = [
        (12, 0.005, 0.088, -0.22, 0.48 if combo_idx <= 2 else 0.78),  # Octave (C5..G#5)
        (16, 0.018, 0.086, +0.26, 0.80),  # Major 3rd bright lift
        (19, 0.032, 0.084, -0.30, 0.90),  # Major 5th sparkle
        (24, 0.046, 0.095, +0.34, 0.96 + combo_idx * 0.012),  # High octave crystal bloom
    ]
    sub_c = 0.0 if combo_idx <= 2 else 0.08
    for iv, dly, tau, pan, amp in arp_notes:
        f = semi_hz(root, iv)
        n_l = crystal_bell_note(f * (2.0 ** (-2.5 / 1200.0)), dur - dly, tau=tau, amp=amp, sub_amp=sub_c)
        n_r = crystal_bell_note(f * (2.0 ** (+2.5 / 1200.0)), dur - dly, tau=tau, amp=amp, sub_amp=sub_c)
        add_mono_to_stereo(st, n_l, dly, max(-0.62, pan - 0.14), 0.72)
        add_mono_to_stereo(st, n_r, dly, min(+0.62, pan + 0.14), 0.72)

    # 3. Delicate high fairy-dust sparkle overtone (escalates smoothly with combo!)
    top_f = min(2489.0 if combo_idx >= 6 else 2960.0, semi_hz(root, 28))
    glint = crystal_bell_note(top_f, dur - 0.058, tau=0.090, amp=0.58 + combo_idx * 0.010, sub_amp=0.0)
    add_mono_to_stereo(st, glint, 0.058, -0.40, 1.0)
    top2_f = min(2637.0 if combo_idx >= 6 else 3136.0, semi_hz(root, 31))
    glint2 = crystal_bell_note(top2_f, dur - 0.078, tau=0.082, amp=0.40, sub_amp=0.0)
    add_mono_to_stereo(st, glint2, 0.078, +0.42, 1.0)

    # 4. Airy stereo shimmer plate carries the graceful tail (dry percussive attack + silky airy halo!)
    st = silky_stereo_plate(st, rt60=0.44, wet=0.38, damp_hz=3800.0)
    hpf_cut = 540.0 if combo_idx <= 2 else 300.0
    lpf_cut = 2150.0 if combo_idx >= 6 else (2850.0 if combo_idx >= 5 else 4400.0)
    st = biquad_lowpass(biquad_highpass(st, hpf_cut, 2), lpf_cut, 4 if combo_idx >= 5 else 2)
    return st


def synth_clear_multi_layer() -> np.ndarray:
    """Extra sparkling harp-bell upward arpeggio + clean low punch for >=2 lines / Cross-Clear (lifted ~1580 Hz shimmer!)."""
    dur = 0.54
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    thump = chirp_pop(155.0, 82.0, 0.08, 0.022, 0.014, 0.36)
    add_mono_to_stereo(st, thump, 0.0, 0.0, 1.0)

    arp_st = [16, 19, 24, 28, 31, 36]
    for idx, iv in enumerate(arp_st):
        dly = 0.005 + idx * 0.020
        f = min(2960.0, semi_hz(C4_HZ, iv))
        pan = -0.52 + (idx / (len(arp_st) - 1)) * 1.04
        nt = crystal_bell_note(f, dur - dly, tau=0.105, amp=0.66 - idx * 0.03, sub_amp=0.04)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)

    st = silky_stereo_plate(st, rt60=0.44, wet=0.42, damp_hz=4400.0)
    return biquad_lowpass(biquad_highpass(st, 150.0, 2), 4500.0, 2)


def synth_gem_break() -> np.ndarray:
    dur = 0.14
    n = int(round(dur * SR))
    out = np.zeros(n, dtype=np.float64)
    p = chirp_pop(920.0, 2100.0, 0.05, 0.010, 0.007, 0.72)
    c = crisp_wood_click(0.04, 1800.0, 3800.0, 0.004, 0.46)
    bell = crystal_bell_note(1318.51, dur, tau=0.05, amp=0.58)
    out[:min(n, len(p))] += p[:min(n, len(p))]
    out[:min(n, len(c))] += c[:min(n, len(c))]
    out[:min(n, len(bell))] += bell[:min(n, len(bell))]
    return biquad_lowpass(biquad_highpass(out, 220.0, 2), 5200.0, 2)


def synth_gem_hit(freq_hz: float, idx: int) -> np.ndarray:
    """Airy silky crystal-glass fairy bell (matches original's delicate sparkling gem chime!)."""
    dur = 0.34 + idx * 0.016
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    # Silky dual-detuned crystal bell + non-uniform fairy-dust micro-droplets (S/M ~0.34-0.46)
    b_l = crystal_bell_note(freq_hz * (2.0 ** (-3.5 / 1200.0)), dur, tau=0.135, amp=0.85)
    b_r = crystal_bell_note(freq_hz * (2.0 ** (+3.5 / 1200.0)), dur, tau=0.135, amp=0.85)
    add_mono_to_stereo(st, b_l, 0.0, -0.30, 1.0)
    add_mono_to_stereo(st, b_r, 0.004, +0.30, 1.0)

    d1 = crystal_bell_note(min(2093.0, freq_hz * 1.498), dur - 0.018, tau=0.085, amp=0.26)
    d2 = crystal_bell_note(min(2349.3, freq_hz * 1.995), dur - 0.039, tau=0.075, amp=0.14)
    add_mono_to_stereo(st, d1, 0.018, +0.42, 1.0)
    add_mono_to_stereo(st, d2, 0.039, -0.42, 1.0)

    st = silky_stereo_plate(st, rt60=0.34, wet=0.36, damp_hz=2800.0)
    return biquad_lowpass(biquad_highpass(st, 200.0, 2), 2700.0 if idx == 4 else (3000.0 if idx >= 5 else 3800.0), 2)


def synth_milestone_80() -> np.ndarray:
    dur = 0.50
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)
    notes = [(0, 0.0, -0.35), (4, 0.065, 0.0), (7, 0.13, +0.35), (12, 0.195, 0.0)]
    for iv, dly, pan in notes:
        f = semi_hz(523.25, iv)
        nt = harp_celesta_note(f, dur - dly, tau=0.16, shimmer=0.34, amp=0.72)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
    st = silky_stereo_plate(st, rt60=0.38, wet=0.38, damp_hz=4500.0)
    return biquad_lowpass(biquad_highpass(st, 160.0, 2), 5000.0, 2)


def synth_all_clear() -> np.ndarray:
    """Buoyant soaring crystal-harp glissando sweep + radiant sparkling bell flourish (zero heavy pad!)."""
    dur = 0.94
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    # Crisp bouncy foundation pluck (fast 150ms decay, never muddy)
    for iv, pan, amp in [(7, -0.22, 0.44), (12, +0.22, 0.62), (16, 0.0, 0.56)]:
        nt = crystal_bell_note(semi_hz(C4_HZ, iv), dur, tau=0.16, amp=amp)
        add_mono_to_stereo(st, nt, 0.0, pan, 1.0)

    # Soaring sparkling crystal harp glissando C5 -> D5 -> E5 -> G5 -> B5 -> C6 -> E6 -> G6
    gliss = [12, 14, 16, 19, 23, 24, 28, 31]
    for i, iv in enumerate(gliss):
        dly = 0.020 + i * 0.036
        pan = -0.60 + (i / (len(gliss) - 1)) * 1.20
        nt = crystal_bell_note(semi_hz(C4_HZ, iv), dur - dly, tau=0.15, amp=0.58)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)

    # Crowning high bell twin sparkle
    add_mono_to_stereo(st, crystal_bell_note(2093.0, dur - 0.30, tau=0.22, amp=0.52), 0.30, +0.34, 1.0)
    add_mono_to_stereo(st, crystal_bell_note(1567.98, dur - 0.32, tau=0.22, amp=0.46), 0.32, -0.34, 1.0)

    st = silky_stereo_plate(st, rt60=0.52, wet=0.42, damp_hz=4600.0)
    return biquad_lowpass(biquad_highpass(st, 150.0, 2), 4800.0, 2)


def synth_win() -> np.ndarray:
    """Jubilant sparkling harp waterfall + radiant bright Cmaj9 fanfare bloom (centroid ~1950-2350 Hz!)."""
    dur = 1.40
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)

    # Playful sparkling ascending harp-bell waterfall (C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> E6 -> G6)
    waterfall = [12, 14, 16, 19, 21, 24, 28, 31]
    for i, iv in enumerate(waterfall):
        dly = i * 0.055
        pan = -0.58 + (i / (len(waterfall) - 1)) * 1.16
        f = semi_hz(C4_HZ, iv)
        nt = harp_celesta_note(f, dur - dly, tau=0.22, shimmer=0.48, amp=0.58)
        bell = crystal_bell_note(min(3136.0, f * 2.0), dur - dly, tau=0.16, amp=0.34)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
        add_mono_to_stereo(st, bell, dly + 0.008, -pan * 0.7, 1.0)

    # Grand warm-bright Cmaj9 climax bloom at 0.44s
    climax_t = 0.44
    climax_notes = [
        (0,  0.00, -0.22, 0.36),
        (7,  0.01, +0.22, 0.44),
        (12, 0.02,  0.00, 0.72),
        (16, 0.03, -0.34, 0.72),
        (19, 0.04, +0.34, 0.68),
        (24, 0.05, -0.42, 0.62),
        (28, 0.06, +0.42, 0.56),
        (31, 0.07, -0.30, 0.48),
        (36, 0.08,  0.00, 0.42),
    ]
    for iv, off, pan, amp in climax_notes:
        f = semi_hz(C4_HZ, iv)
        nt = harp_celesta_note(f, dur - climax_t - off, tau=0.44, shimmer=0.42, amp=amp)
        add_mono_to_stereo(st, nt, climax_t + off, pan, 1.0)

    st = silky_stereo_plate(st, rt60=0.62, wet=0.46, damp_hz=5200.0)
    return biquad_lowpass(biquad_highpass(st, 130.0, 2), 5600.0, 2)


def synth_tick() -> np.ndarray:
    dur = 0.055
    p = chirp_pop(1580.0, 1220.0, dur, 0.009, 0.006, 0.80)
    c = crisp_wood_click(dur, 1800.0, 3400.0, 0.003, 0.32)
    return biquad_lowpass(p + c, 4500.0, 2)


def synth_fail() -> np.ndarray:
    dur = 0.60
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)
    # Gentle sympathetic descending velvet marimba (G4 -> E4 -> C4)
    for iv, dly, pan in [(7, 0.0, -0.22), (4, 0.13, +0.22), (0, 0.27, 0.0)]:
        nt = harp_celesta_note(semi_hz(C4_HZ, iv), dur - dly, tau=0.18, shimmer=0.08, amp=0.72)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
    st = silky_stereo_plate(st, rt60=0.35, wet=0.32, damp_hz=2600.0)
    return biquad_lowpass(st, 2800.0, 2)


def synth_revive() -> np.ndarray:
    """Heroic 4x4 rescue blast: warm power swoosh + ascending radiant rescue chord!"""
    dur = 0.72
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)
    boom = chirp_pop(210.0, 74.0, 0.16, 0.045, 0.025, 0.72)
    add_mono_to_stereo(st, boom, 0.0, 0.0, 1.0)
    for i, iv in enumerate([0, 7, 12, 16, 19, 24]):
        dly = 0.025 + i * 0.036
        pan = -0.50 + (i / 5.0) * 1.00
        nt = harp_celesta_note(semi_hz(C4_HZ, iv), dur - dly, tau=0.26, shimmer=0.36, amp=0.60)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
    st = silky_stereo_plate(st, rt60=0.48, wet=0.42, damp_hz=4800.0)
    return biquad_lowpass(biquad_highpass(st, 75.0, 2), 5000.0, 2)


def main():
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("tap.mp3", synth_tap(), -4.0, "48k", True),
        ("pickup.mp3", synth_pickup(), -3.6, "48k", True),
        ("place.mp3", synth_place(False), -3.4, "48k", True),
        ("place_big.mp3", synth_place(True), -3.4, "48k", True),
        ("invalid.mp3", synth_invalid(), -4.2, "48k", True),
        ("clear_multi_layer.mp3", synth_clear_multi_layer(), -3.4, "56k", False),
        ("gem_break.mp3", synth_gem_break(), -3.6, "48k", True),
        ("milestone_80.mp3", synth_milestone_80(), -3.4, "56k", False),
        ("all_clear.mp3", synth_all_clear(), -3.8, "64k", False),
        ("win.mp3", synth_win(), -4.2, "64k", False),
        ("tick.mp3", synth_tick(), -4.4, "48k", True),
        ("fail.mp3", synth_fail(), -3.6, "56k", False),
        ("revive.mp3", synth_revive(), -3.4, "56k", False),
    ]
    for idx, (fname, st_val) in enumerate(CLEAR_COMBO_SPECS):
        jobs.append((fname, synth_clear_combo(st_val, idx), -4.3, "56k", False))
    for idx, (fname, hz) in enumerate(GEM_HIT_NOTES):
        jobs.append((fname, synth_gem_hit(hz, idx), -4.7 if idx >= 5 else -3.6, "56k", False))

    for fname, audio, peak_db, br, is_mono in jobs:
        normalize_and_encode_mp3(audio, SFX_DIR / fname, target_peak_db=peak_db, bitrate=br, mono=is_mono)
        print(f"  [OK] {fname:<24} {(SFX_DIR / fname).stat().st_size:>6} B")

    total = sum(p.stat().st_size for p in SFX_DIR.glob("*.mp3"))
    print(f"Total 33 MP3 pack size: {total} B ({total/1024:.1f} KB)")


if __name__ == "__main__":
    main()
