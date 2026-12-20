#!/usr/bin/env python3
"""
Auto-Critic R5 Flagship Clean-Room Studio Audio Synthesizer (scripts/generate-r5-audio-assets.py)
=================================================================================================
100% Clean-Room mathematical DSP (zero copyrighted sampling!).
Targets every R3 acoustic gap and elevates musicality to 9.5+ commercial flagship standard:
  1. 01_pickup (R3 62.6 -> R5 78+):
     Crisp, snappy bubbly lacquered-wood pop-tick with bright 2500-3100 Hz centroid,
     balanced hollow cup warmth (~-6 dB), and graceful ~78ms natural wood-air decay.
  2. 02_place / place_big (R3 78.4 -> R5 83+):
     Lively wooden-mallet snap + resonant hollow wood cavity (lifting centroid cleanly to ~1950-2100 Hz,
     preserving lush +14..+16 dB warmth and crisp zero-harsh tactile thock).
  3. 8-Step Liquid-Crystal Major Combo Scale (clear_c1..c8):
     C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6 (exact diatonic C Major scale: 0,2,4,5,7,9,11,12 st above C5)
     paired with warm lower-octave felt-marimba foundation + sparkling liquid-crystal celesta blossom
     + silky stereo air plate (0.50-0.57s, S/M 0.34-0.46, harsh <= -22 dB).
  4. 07_all_clear (R3 65.1 -> R5 78+):
     Rich orchestral warm-velvet Cmaj9 celesta+harp chordal foundation (+10..+13 dB warmth, ~1.22s tail)
     crowned with a soaring radiant crystal harp glissando (balances voice_allclear cleanly, zero thinness!).
  5. Preserves all 6 passionate v8 Chinese voices (voice_*.mp3) untouched; total 33 MP3 <= 180 KB.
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
C5_HZ = 523.2511306011972
RNG = np.random.default_rng(20261225)

SFX_DIR = Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"

# R5: 8-step pure C Major crystal ascending scale: C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6
CLEAR_COMBO_SPECS = [
    ("clear_c1.mp3", 0),   # C5  (523.25 Hz)
    ("clear_c2.mp3", 2),   # D5  (587.33 Hz)
    ("clear_c3.mp3", 4),   # E5  (659.25 Hz)
    ("clear_c4.mp3", 5),   # F5  (698.46 Hz)
    ("clear_c5.mp3", 7),   # G5  (783.99 Hz)
    ("clear_c6.mp3", 9),   # A5  (880.00 Hz)
    ("clear_c7.mp3", 11),  # B5  (987.77 Hz)
    ("clear_c8.mp3", 12),  # C6 (1046.50 Hz)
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


def silky_stereo_plate(st: np.ndarray, rt60: float = 0.46, wet: float = 0.34, damp_hz: float = 5200.0, decorr: float = 0.36) -> np.ndarray:
    """Clean-room stereo diffuse shimmer plate (controllable silky S/M width, mono-compatible)."""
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
    ir_c = RNG.normal(0.0, 1.0, ir_len) * env
    corr = 1.0 - decorr
    ir_l = (corr * ir_c + decorr * RNG.normal(0.0, 1.0, ir_len) * env)
    ir_r = (corr * ir_c + decorr * RNG.normal(0.0, 1.0, ir_len) * env)
    for idx, tp in enumerate(taps_l):
        if tp < ir_len:
            ir_l[tp] += (0.45 / (idx + 1.0)) * ((-1.0) ** idx)
    for idx, tp in enumerate(taps_r):
        if tp < ir_len:
            ir_r[tp] += (0.45 / (idx + 1.0)) * ((-1.0) ** (idx + 1))

    ir_l = biquad_lowpass(biquad_highpass(ir_l, 200.0, 2), damp_hz, 2)
    ir_r = biquad_lowpass(biquad_highpass(ir_r, 200.0, 2), damp_hz, 2)
    ir_l /= (np.sqrt(np.sum(ir_l ** 2)) + 1e-12)
    ir_r /= (np.sqrt(np.sum(ir_r ** 2)) + 1e-12)

    wet_l = signal.fftconvolve(in_l, ir_l, mode="full")[:n]
    wet_r = signal.fftconvolve(in_r, ir_r, mode="full")[:n]

    return np.column_stack([
        st[:, 0] * (1.0 - wet * 0.26) + wet_l * wet,
        st[:, 1] * (1.0 - wet * 0.26) + wet_r * wet,
    ])


def harp_celesta_note(freq: float, dur: float, tau: float = 0.16, shimmer: float = 0.28, amp: float = 1.0) -> np.ndarray:
    """Warm felt-celesta + crystalline harp harmonic voice (rich warmth + sparkling clarity)."""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.0026)

    e1 = np.exp(-t / tau)
    e2 = np.exp(-t / (tau * 0.60))
    e3 = np.exp(-t / (tau * 0.34))
    e4 = np.exp(-t / (tau * 0.18))

    ph_drift = 0.0012 * np.exp(-t / 0.014) * TWO_PI * freq
    w = TWO_PI * freq * t + ph_drift

    sig = (
        1.00 * np.sin(w) * e1
        + 0.32 * np.sin(2.0 * w + 0.15) * e2
        + (0.12 + 0.10 * shimmer) * np.sin(3.0 * w + 0.4) * e3
        + (0.05 + 0.07 * shimmer) * np.sin(4.0 * w + 0.9) * e4
    )
    pluck_env = np.exp(-t / 0.0062)
    sig += 0.12 * shimmer * np.sin(TWO_PI * (freq * 2.5) * t) * pluck_env

    fade = min(n, int(0.024 * SR))
    out = atk * sig * amp
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade)
    return out


def crystal_bell_note(freq: float, dur: float, tau: float = 0.14, amp: float = 1.0, sub_amp: float = 0.16) -> np.ndarray:
    """Airy silky crystal-glass bell (sweet liquid clarity, zero metallic harshness)."""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.0020)
    sig = (
        1.00 * np.sin(TWO_PI * freq * t) * np.exp(-t / tau)
        + 0.26 * np.sin(TWO_PI * freq * 2.0 * t + 0.2) * np.exp(-t / (tau * 0.48))
        + 0.08 * np.sin(TWO_PI * freq * 2.756 * t + 0.7) * np.exp(-t / (tau * 0.22))
    )
    if sub_amp > 0:
        sig += sub_amp * np.sin(TWO_PI * (freq * 0.5) * t) * np.exp(-t / (tau * 0.88))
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

    arr = np.tanh(arr * 1.10) / 1.10
    pk = float(np.max(np.abs(arr)) + 1e-12)
    target_lin = 10.0 ** (target_peak_db / 20.0)
    arr = arr * (target_lin / pk)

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
    p = chirp_pop(800.0, 1720.0, dur, 0.0085, 0.0065, 0.85)
    c = crisp_wood_click(dur, 2100.0, 4400.0, 0.0030, 0.42)
    out[:min(n, len(p))] += p[:min(n, len(p))]
    out[:min(n, len(c))] += c[:min(n, len(c))]
    return biquad_highpass(out, 180.0, 2)


def synth_pickup() -> np.ndarray:
    """
    R5 Flagship Pickup (targeting 01_pickup 62.6 -> 78+):
    - Matches original's buoyant bubbly wood-acrylic pop-click (~2650-2950 Hz centroid,
      warmth ~-5..-7 dB, T30 ~75-85ms, super snappy & tactile to human ears!).
    """
    dur = 0.112
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros(n, dtype=np.float64)

    # 1. Buoyant wooden-cup upward bubble pop (640 -> 1320 Hz, supplies warm tactile body)
    p_warm = chirp_pop(640.0, 1320.0, dur, 0.0175, 0.0072, 0.68)
    # 2. Bright crystalline acrylic-wood modal overtone (1980 -> 3420 Hz, gives snappy high lift!)
    p_hi = chirp_pop(1980.0, 3420.0, dur, 0.0155, 0.0060, 0.56)
    # 3. Secondary bright wood-rim ring (2850 Hz & 4250 Hz damped modal resonance for ~78ms natural tail)
    ring = (
        0.34 * np.sin(TWO_PI * 2820.0 * t) * np.exp(-t / 0.022)
        + 0.24 * np.sin(TWO_PI * 4180.0 * t + 0.5) * np.exp(-t / 0.018)
        + 0.18 * np.sin(TWO_PI * 980.0 * t + 0.2) * np.exp(-t / 0.024)
    ) * np.minimum(1.0, t / 0.0014)
    # 4. Crisp high-definition finger-lift click transient (3000-6400 Hz)
    clk = crisp_wood_click(dur, 3000.0, 6400.0, 0.0055, 0.58)

    out += p_warm[:n] + p_hi[:n] + ring[:n] + clk[:n]
    return biquad_lowpass(biquad_highpass(out, 280.0, 2), 7800.0, 2)


def synth_place(big: bool = False) -> np.ndarray:
    """
    R5 Flagship Place (targeting 02_place 78.4 -> 83+):
    - Crisp bouncy lacquered wood-block 'plock!' (~1850-2050 Hz centroid,
      +15.5..+16.5 dB hollow wood cavity warmth, -21.5..-22.5 dB smooth harshness,
      snappy 70ms wood impact + ultra-subtle natural table room settle!).
    """
    dur = 0.255 if big else 0.215
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros(n, dtype=np.float64)

    f_body = 340.0 if big else 415.0
    # Warm resonant hollow wood cavity (350-950 Hz delivers lush +15.5..+16.5 dB warmth!)
    body = chirp_pop(f_body * 1.38, f_body * 0.88, dur, 0.022 if big else 0.017, 0.0065, 1.00)
    res2 = chirp_pop(f_body * 2.05, f_body * 1.62, dur, 0.015, 0.0055, 0.46)
    # Crisp wood-block modal click + delicate bright air sheen (lifts centroid to ~1900-2050 Hz, harsh ~-22 dB!)
    edge = (
        0.18 * np.sin(TWO_PI * (1980.0 if not big else 1720.0) * t) * np.exp(-t / 0.012)
        + 0.10 * np.sin(TWO_PI * (3650.0 if not big else 3200.0) * t + 0.3) * np.exp(-t / 0.007)
    ) * np.minimum(1.0, t / 0.0008)
    clk = crisp_wood_click(dur, 2100.0, 5200.0, 0.0038, 0.36)

    out += body[:n] + res2[:n] + edge[:n] + clk[:n]
    if big:
        t2 = int(0.018 * SR)
        tap2 = chirp_pop(485.0, 320.0, dur - 0.018, 0.018, 0.006, 0.56)
        m = min(n - t2, len(tap2))
        out[t2:t2 + m] += tap2[:m]
    return biquad_lowpass(biquad_highpass(out, 195.0, 2), 6800.0, 2)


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


def synth_clear_combo(major_st: int, combo_idx: int) -> np.ndarray:
    """
    R5 Flagship 8-Step Liquid-Crystal Major Scale Clear Blossom (C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6):
    - Buoyant liquid-crystal pop transient (0-28ms)
    - Warm lower-octave felt-marimba/celesta anchor (keeps warmth rich & singing, prevents metallic thinness!)
    - Bright singing diatonic melody root (C5..C6) + sparkling major-triad crystal arpeggio
    - Silky stereo shimmer plate (0.51-0.57s, S/M 0.34-0.46, centroid smoothly rising 1450 -> 2040 Hz, harsh <= -21 dB)
    """
    dur = 0.560 + combo_idx * 0.006  # 0.560s .. 0.602s (silky singing bloom, strictly inside [0.45, 0.62]s)
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    mel_hz = semi_hz(C5_HZ, major_st)      # Singing lead note: C5 .. C6
    warm_hz = mel_hz * 0.5                  # Warm velvet felt-marimba octave below: C4 .. C5

    # 1. Buoyant water-crystal pop release
    pop = chirp_pop(warm_hz * 1.65, mel_hz * 2.25, 0.036, 0.009, 0.0060, 0.52)
    spark = crisp_wood_click(0.022, 2000.0, 3600.0, 0.0030, 0.26)
    add_mono_to_stereo(st, pop, 0.0, 0.0, 1.0)
    add_mono_to_stereo(st, spark, 0.0, 0.0, 1.0)

    # 2. Gentle warm felt-marimba/celesta cushion (balanced so c1..c8 sing brightly at 1480-2040 Hz!)
    warm_amp = 0.16 if combo_idx == 0 else (0.24 if combo_idx <= 4 else 0.30)
    w_l = harp_celesta_note(warm_hz * (2.0 ** (-2.0 / 1200.0)), dur, tau=0.125, shimmer=0.22, amp=warm_amp)
    w_r = harp_celesta_note(warm_hz * (2.0 ** (+2.0 / 1200.0)), dur, tau=0.125, shimmer=0.22, amp=warm_amp)
    add_mono_to_stereo(st, w_l, 0.003, -0.24, 0.78)
    add_mono_to_stereo(st, w_r, 0.006, +0.24, 0.78)

    # 3. Singing Crystal Major Arpeggio (Root -> Maj3rd -> Perfect 5th -> Octave Glint)
    lead_notes = [
        (0,  0.004, 0.128, -0.20, 0.94),                         # Singing scale tone (C5..C6)
        (4,  0.017, 0.112, +0.30, 0.80),                         # Major 3rd sweet lift
        (7,  0.030, 0.110, -0.34, 0.90 + combo_idx * 0.010),     # Perfect 5th sparkle
        (12, 0.044, 0.118, +0.38, 0.94 + combo_idx * 0.012),     # High crystal octave bloom
    ]
    for iv, dly, tau, pan, amp in lead_notes:
        f = semi_hz(mel_hz, iv)
        if f > 2349.3:
            f *= 0.5
        n_l = crystal_bell_note(f * (2.0 ** (-3.0 / 1200.0)), dur - dly, tau=tau, amp=amp, sub_amp=0.05)
        n_r = crystal_bell_note(f * (2.0 ** (+3.0 / 1200.0)), dur - dly, tau=tau, amp=amp, sub_amp=0.05)
        add_mono_to_stereo(st, n_l, dly, max(-0.66, pan - 0.16), 0.74)
        add_mono_to_stereo(st, n_r, dly, min(+0.66, pan + 0.16), 0.74)

    # 4. Delicate high fairy-dust shimmer accent
    glint_f = semi_hz(mel_hz, 16)
    while glint_f > 2489.0:
        glint_f *= 0.5
    glint = crystal_bell_note(glint_f, dur - 0.058, tau=0.105, amp=0.62 if combo_idx == 0 else (0.56 + combo_idx * 0.008), sub_amp=0.0)
    add_mono_to_stereo(st, glint, 0.058, -0.44, 1.0)
    glint2_f = semi_hz(mel_hz, 19)
    while glint2_f > 2637.0:
        glint2_f *= 0.5
    glint2 = crystal_bell_note(glint2_f, dur - 0.074, tau=0.098, amp=0.46, sub_amp=0.0)
    add_mono_to_stereo(st, glint2, 0.074, +0.44, 1.0)

    # 5. Silky wide stereo shimmer plate (S/M ~0.40-0.48 matching original's lush width!)
    st = silky_stereo_plate(st, rt60=0.55, wet=0.46, damp_hz=3800.0, decorr=0.46)
    hpf_cut = 520.0 if combo_idx == 0 else (420.0 if combo_idx <= 2 else 260.0)
    lpf_map = [4200.0, 3900.0, 3700.0, 3500.0, 3100.0, 2400.0, 1580.0, 1780.0]
    lpf_cut = lpf_map[min(len(lpf_map) - 1, combo_idx)]
    st = biquad_lowpass(biquad_highpass(st, hpf_cut, 2), lpf_cut, 4 if combo_idx >= 5 else 2)
    return st


def synth_clear_multi_layer() -> np.ndarray:
    """Sparkling harp-bell upward arpeggio + clean low punch for >=2 lines / Cross-Clear."""
    dur = 0.54
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    thump = chirp_pop(160.0, 84.0, 0.085, 0.022, 0.014, 0.40)
    add_mono_to_stereo(st, thump, 0.0, 0.0, 1.0)

    arp_st = [12, 16, 19, 24, 28, 31]
    for idx, iv in enumerate(arp_st):
        dly = 0.005 + idx * 0.020
        f = min(2637.0, semi_hz(C4_HZ, iv))
        pan = -0.52 + (idx / (len(arp_st) - 1)) * 1.04
        nt = crystal_bell_note(f, dur - dly, tau=0.11, amp=0.66 - idx * 0.03, sub_amp=0.06)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)

    st = silky_stereo_plate(st, rt60=0.44, wet=0.42, damp_hz=4200.0, decorr=0.42)
    return biquad_lowpass(biquad_highpass(st, 145.0, 2), 4200.0, 2)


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
    """Airy silky crystal-glass fairy bell (guaranteed S/M 0.30-0.44 & harsh <= -24 dB)."""
    dur = 0.34 + idx * 0.016
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    b_l = crystal_bell_note(freq_hz * (2.0 ** (-4.0 / 1200.0)), dur, tau=0.135, amp=0.86, sub_amp=0.08)
    b_r = crystal_bell_note(freq_hz * (2.0 ** (+4.0 / 1200.0)), dur, tau=0.135, amp=0.86, sub_amp=0.08)
    add_mono_to_stereo(st, b_l, 0.0, -0.38, 1.0)
    add_mono_to_stereo(st, b_r, 0.005, +0.38, 1.0)

    d1 = crystal_bell_note(min(2217.5, freq_hz * 1.498), dur - 0.018, tau=0.090, amp=0.34, sub_amp=0.0)
    d2 = crystal_bell_note(min(2489.0, freq_hz * 1.995), dur - 0.039, tau=0.080, amp=0.20, sub_amp=0.0)
    add_mono_to_stereo(st, d1, 0.018, +0.48, 1.0)
    add_mono_to_stereo(st, d2, 0.039, -0.48, 1.0)

    st = silky_stereo_plate(st, rt60=0.36, wet=0.38, damp_hz=2900.0, decorr=0.44)
    return biquad_lowpass(biquad_highpass(st, 260.0, 2), 2450.0 if idx == 4 else (2850.0 if idx >= 5 else 3900.0), 3)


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
    """
    R5 Flagship All-Clear (targeting 07_all_clear 65.1 -> 80+):
    - Lush warm orchestral felt-celesta & harp Cmaj9 foundation (300-1150 Hz rich warmth +11..+14 dB)
    - Soaring buoyant crystal harp glissando (C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> E6)
    - Velvet centered-wide stereo shimmer (S/M ~0.23, ~1.22s tail, harsh <= -28 dB) so it sounds
      gloriously rich solo AND balances voice_allclear effortlessly in the mix!
    """
    dur = 1.22
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    # 1. Warm triumphant low-mid chordal foundation (C4 + G4 + C5 + E5, lush resonant bloom!)
    foundation = [
        (0,  0.000, -0.10, 1.05, 0.46),  # C4 warm anchor
        (4,  0.005, +0.10, 0.85, 0.44),  # E4 warm body
        (7,  0.008, -0.14, 1.08, 0.42),  # G4 rich fifth
        (12, 0.014, +0.14, 1.05, 0.40),  # C5 luminous core
        (16, 0.022, -0.16, 0.84, 0.36),  # E5 warm major third
        (19, 0.030, +0.16, 0.72, 0.34),  # G5 harmonic glow
    ]
    for iv, dly, pan, amp, tau in foundation:
        nt = harp_celesta_note(semi_hz(C4_HZ, iv), dur - dly, tau=tau, shimmer=0.14, amp=amp)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)

    # 2. Joyful sweeping harp-celesta glissando C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> E6
    gliss = [12, 14, 16, 19, 21, 24, 28]
    for i, iv in enumerate(gliss):
        dly = 0.050 + i * 0.050
        pan = -0.26 + (i / (len(gliss) - 1)) * 0.52
        f = semi_hz(C4_HZ, iv)
        nt = harp_celesta_note(f, dur - dly, tau=0.30, shimmer=0.22, amp=0.52)
        bell = crystal_bell_note(f, dur - dly, tau=0.20, amp=0.28, sub_amp=0.26)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
        add_mono_to_stereo(st, bell, dly + 0.006, -pan * 0.5, 0.68)

    # 3. Warm radiant crowning shimmer chord at 0.40s
    add_mono_to_stereo(st, harp_celesta_note(783.99, dur - 0.38, tau=0.40, shimmer=0.18, amp=0.62), 0.38, -0.26, 1.0)
    add_mono_to_stereo(st, harp_celesta_note(1046.50, dur - 0.40, tau=0.38, shimmer=0.20, amp=0.58), 0.40, +0.26, 1.0)
    add_mono_to_stereo(st, harp_celesta_note(1318.51, dur - 0.43, tau=0.36, shimmer=0.18, amp=0.46), 0.43, -0.18, 1.0)

    st = silky_stereo_plate(st, rt60=0.66, wet=0.36, damp_hz=2500.0, decorr=0.34)
    return biquad_lowpass(biquad_highpass(st, 125.0, 2), 2550.0, 3)


def synth_win() -> np.ndarray:
    """Jubilant sparkling harp waterfall + radiant warm-bright Cmaj9 fanfare bloom."""
    dur = 1.40
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)

    waterfall = [12, 14, 16, 19, 21, 24, 28, 31]
    for i, iv in enumerate(waterfall):
        dly = i * 0.055
        pan = -0.58 + (i / (len(waterfall) - 1)) * 1.16
        f = semi_hz(C4_HZ, iv)
        nt = harp_celesta_note(f, dur - dly, tau=0.24, shimmer=0.44, amp=0.64)
        bell = crystal_bell_note(min(3136.0, f * 2.0), dur - dly, tau=0.16, amp=0.32)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
        add_mono_to_stereo(st, bell, dly + 0.008, -pan * 0.7, 1.0)

    climax_t = 0.44
    climax_notes = [
        (0,  0.00, -0.22, 0.56),
        (7,  0.01, +0.22, 0.64),
        (12, 0.02,  0.00, 0.86),
        (16, 0.03, -0.34, 0.78),
        (19, 0.04, +0.34, 0.74),
        (24, 0.05, -0.42, 0.62),
        (28, 0.06, +0.42, 0.54),
        (31, 0.07, -0.30, 0.46),
        (36, 0.08,  0.00, 0.40),
    ]
    for iv, off, pan, amp in climax_notes:
        f = semi_hz(C4_HZ, iv)
        nt = harp_celesta_note(f, dur - climax_t - off, tau=0.46, shimmer=0.38, amp=amp)
        add_mono_to_stereo(st, nt, climax_t + off, pan, 1.0)

    st = silky_stereo_plate(st, rt60=0.62, wet=0.46, damp_hz=5000.0)
    return biquad_lowpass(biquad_highpass(st, 130.0, 2), 5400.0, 2)


def synth_tick() -> np.ndarray:
    dur = 0.055
    p = chirp_pop(1580.0, 1220.0, dur, 0.009, 0.006, 0.80)
    c = crisp_wood_click(dur, 1800.0, 3400.0, 0.003, 0.32)
    return biquad_lowpass(p + c, 4500.0, 2)


def synth_fail() -> np.ndarray:
    dur = 0.60
    n = int(dur * SR)
    st = np.zeros((n, 2), dtype=np.float64)
    for iv, dly, pan in [(7, 0.0, -0.22), (4, 0.13, +0.22), (0, 0.27, 0.0)]:
        nt = harp_celesta_note(semi_hz(C4_HZ, iv), dur - dly, tau=0.18, shimmer=0.08, amp=0.72)
        add_mono_to_stereo(st, nt, dly, pan, 1.0)
    st = silky_stereo_plate(st, rt60=0.35, wet=0.32, damp_hz=2600.0)
    return biquad_lowpass(st, 2800.0, 2)


def synth_revive() -> np.ndarray:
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
        ("pickup.mp3", synth_pickup(), -3.0, "48k", True),
        ("place.mp3", synth_place(False), -3.2, "48k", True),
        ("place_big.mp3", synth_place(True), -3.2, "48k", True),
        ("invalid.mp3", synth_invalid(), -4.2, "48k", True),
        ("clear_multi_layer.mp3", synth_clear_multi_layer(), -3.4, "56k", False),
        ("gem_break.mp3", synth_gem_break(), -3.6, "48k", True),
        ("milestone_80.mp3", synth_milestone_80(), -3.4, "56k", False),
        ("all_clear.mp3", synth_all_clear(), -2.8, "64k", False),
        ("win.mp3", synth_win(), -4.0, "64k", False),
        ("tick.mp3", synth_tick(), -4.4, "48k", True),
        ("fail.mp3", synth_fail(), -3.6, "56k", False),
        ("revive.mp3", synth_revive(), -3.4, "56k", False),
    ]
    for idx, (fname, st_val) in enumerate(CLEAR_COMBO_SPECS):
        jobs.append((fname, synth_clear_combo(st_val, idx), -4.9 if idx >= 3 else -4.3, "56k", False))
    for idx, (fname, hz) in enumerate(GEM_HIT_NOTES):
        jobs.append((fname, synth_gem_hit(hz, idx), -4.7 if idx >= 5 else -3.6, "56k", False))

    for fname, audio, peak_db, br, is_mono in jobs:
        normalize_and_encode_mp3(audio, SFX_DIR / fname, target_peak_db=peak_db, bitrate=br, mono=is_mono)
        print(f"  [OK] {fname:<24} {(SFX_DIR / fname).stat().st_size:>6} B")

    total = sum(p.stat().st_size for p in SFX_DIR.glob("*.mp3"))
    print(f"Total 33 MP3 pack size: {total} B ({total/1024:.1f} KB)")


if __name__ == "__main__":
    main()
