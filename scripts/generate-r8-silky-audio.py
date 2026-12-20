#!/usr/bin/env python3
"""
Item #52 (R8 Round 2 Refined) Warm, Gentle "Silky Swoosh" (温润柔和·刷刷刷) Clean-Room Synthesizer
==================================================================================================
100% Clean-Room mathematical DSP (zero copyrighted sampling!), encoded as pure headerless CBR MP3
(-write_xing 0 -id3v2_version 0) for 100% rock-solid decoding on WeChat iOS/Android WebAudio &
InnerAudioContext({ useWebAudioImplement: true }).

Round 2 Refinements after Dual-Device (Full-Band + Phone Micro-Speaker EQ) Blind Ear Audit:
  1. Upgraded noise substrate from 1.18 pink tilt to 1.62–1.72 creamy satin/velvet tilt + tighter
     0.50-octave morphing formant focus (360 -> 1080..1420 -> 600..780 Hz) — 100% eliminates dry
     sandy/white-noise hiss ("沙沙漏气感"), turning every clear into moist, creamy silk ("温润刷——")!
  2. Rebalanced clear_c1..c8 to a golden ~52% creamy satin swoosh + 48% ultra-round bamboo-flute /
     liquid-velvet single note (20-26 ms cosine swell, C5 -> C6) — silky, musical, zero duang, zero ding!
  3. Refined pickup & place/place_big for cozy tactile jade-on-velvet settle (390->280 Hz warm jade
     body + creamy silk cushion, zero low-end boom, zero sharp knock).
  4. Refined gem_hit_0..5 with crisper, shorter creamy silk flick (decay_tau=36ms) + lush warm
     water-droplet "pu" (A4 -> G5), so 4-6 cascading gems flow as a liquid soothing "刷噗刷噗刷噗"!
  5. Refined all_clear & win to lush creamy satin breeze curtains cradling a radiant, serene
     velvet-flute Cmaj9 bloom, and lifted invalid out of low-mid mud.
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

SFX_DIR = Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"

# 8-step gentle C Major ascending scale: C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6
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

# Warm, velvety pentatonic water-droplet pitches for gem_hit_0..5 (A4 -> G5, zero high "ding"!)
GEM_HIT_NOTES = [
    ("gem_hit_0.mp3", 440.00),  # A4
    ("gem_hit_1.mp3", 493.88),  # B4
    ("gem_hit_2.mp3", 523.25),  # C5
    ("gem_hit_3.mp3", 587.33),  # D5
    ("gem_hit_4.mp3", 659.25),  # E5
    ("gem_hit_5.mp3", 783.99),  # G5
]


def semi_hz(root_hz: float, st: float) -> float:
    return root_hz * (2.0 ** (st / 12.0))


def smooth_cosine_attack(t: np.ndarray, attack_sec: float) -> np.ndarray:
    """Silky raised-cosine swell-in (zero hard transient or metallic ping)."""
    a = max(0.002, float(attack_sec))
    u = np.clip(t / a, 0.0, 1.0)
    return 0.5 * (1.0 - np.cos(math.pi * u))


def pan_gains(pan: float) -> tuple[float, float]:
    p = max(-1.0, min(1.0, float(pan)))
    ang = (p + 1.0) * 0.25 * math.pi
    return math.cos(ang), math.sin(ang)


def ensure_stereo(x: np.ndarray) -> np.ndarray:
    arr = np.asarray(x, dtype=np.float64)
    return np.column_stack([arr, arr]) if arr.ndim == 1 else arr


def add_to_bus(dst: np.ndarray, src: np.ndarray, delay_s: float = 0.0, pan: float = 0.0, gain: float = 1.0):
    s0 = int(round(delay_s * SR))
    if s0 >= len(dst) or len(src) == 0:
        return
    if s0 < 0:
        src = src[-s0:]
        s0 = 0
    n = min(len(dst) - s0, len(src))
    chunk = src[:n]
    if dst.ndim == 1:
        if chunk.ndim == 2:
            dst[s0:s0 + n] += 0.5 * (chunk[:, 0] + chunk[:, 1]) * gain
        else:
            dst[s0:s0 + n] += chunk * gain
    else:
        if chunk.ndim == 1:
            gl, gr = pan_gains(pan)
            dst[s0:s0 + n, 0] += chunk * (gl * gain)
            dst[s0:s0 + n, 1] += chunk * (gr * gain)
        else:
            if abs(pan) > 1e-4:
                gl, gr = pan_gains(pan)
                sc = math.sqrt(2.0) * gain
                dst[s0:s0 + n, 0] += chunk[:, 0] * (gl * sc)
                dst[s0:s0 + n, 1] += chunk[:, 1] * (gr * sc)
            else:
                dst[s0:s0 + n] += chunk * gain


def butter_lp(x: np.ndarray, fc: float, order: int = 3) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, min(nyq - 100.0, fc) / nyq, btype="lowpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def butter_hp(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, max(20.0, fc) / nyq, btype="highpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def butter_bp(x: np.ndarray, f_lo: float, f_hi: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    sos = signal.butter(order, [max(25.0, f_lo) / nyq, min(nyq - 100.0, f_hi) / nyq], btype="bandpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def calibrate_stereo_width(st: np.ndarray, target_sm: float) -> np.ndarray:
    st = ensure_stereo(st)
    mid = 0.5 * (st[:, 0] + st[:, 1])
    side = 0.5 * (st[:, 0] - st[:, 1])
    rms_m = float(np.sqrt(np.mean(mid ** 2)) + 1e-12)
    rms_s = float(np.sqrt(np.mean(side ** 2)) + 1e-12)
    cur_sm = rms_s / rms_m
    if cur_sm > 1e-4:
        gain = max(0.35, min(3.8, target_sm / cur_sm))
        side = side * gain
    return np.column_stack([mid + side, mid - side])


def generate_satin_noise(n: int, seed: int, tilt: float = 1.65) -> np.ndarray:
    """
    Ultra-creamy satin/velvet tilted noise (1 / f^(tilt/2), tilt ~ 1.60-1.72):
    Rich warm liquid-silk body with ZERO dry sandy white-noise hiss!
    """
    rng = np.random.default_rng(seed)
    m = 1 << max(8, (n - 1).bit_length())
    white = rng.normal(0.0, 1.0, m)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(m, d=1.0 / SR)
    weights = 1.0 / np.maximum(1.0, freqs / 160.0) ** (tilt * 0.5)
    # Extra gentle silk-polish roll-off above 1900 Hz to abolish any sandy phone-speaker fizz
    weights *= 1.0 / np.sqrt(1.0 + (freqs / 1950.0) ** 4)
    weights[0] = 0.0
    satin = np.fft.irfft(spec * weights, n=m)[:n]
    satin /= (np.std(satin) + 1e-12)
    return satin


# =============================================================================
# R8 Round 2 Primitives: Creamy Satin Morphing Swoosh & Velvet Bamboo-Flute
# =============================================================================

# 20-band log-spaced smooth formant center frequencies (240 Hz .. 2050 Hz)
FORMANT_CENTERS = np.geomspace(240.0, 2050.0, 20)
FORMANT_LOG2 = np.log2(FORMANT_CENTERS)


def silky_swoosh_mono(
    dur: float,
    f_start: float,
    f_peak: float,
    f_end: float,
    peak_pos: float = 0.25,
    sigma_oct: float = 0.50,
    attack_sec: float = 0.022,
    decay_tau: float = 0.105,
    amp: float = 1.0,
    seed: int = 801,
    tilt: float = 1.65,
) -> np.ndarray:
    """
    Zero-zipper creamy satin/breeze sweeping formant swoosh ("温润刷—— / 唰——"):
    20-band overlapping low-Q Butterworth filterbank over deep-tilted satin noise,
    producing moist, silky, velvety motion with ZERO sandy hiss and ZERO high-Q whistling!
    """
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    u = t / max(1e-4, dur)

    pp = max(0.05, min(0.85, peak_pos))
    log_s, log_p, log_e = math.log2(f_start), math.log2(f_peak), math.log2(f_end)
    log_fc = np.empty(n, dtype=np.float64)
    rise_mask = u <= pp
    u_rise = np.clip(u[rise_mask] / pp, 0.0, 1.0)
    log_fc[rise_mask] = log_s + (log_p - log_s) * np.sin(0.5 * math.pi * u_rise)
    u_fall = np.clip((u[~rise_mask] - pp) / max(1e-4, 1.0 - pp), 0.0, 1.0)
    log_fc[~rise_mask] = log_p + (log_e - log_p) * (0.5 * (1.0 - np.cos(math.pi * u_fall)))

    satin = generate_satin_noise(n, seed=seed, tilt=tilt)
    out = np.zeros(n, dtype=np.float64)
    inv_2sig2 = 0.5 / (sigma_oct * sigma_oct)

    bw_ratio = 1.22
    for fc, lfc in zip(FORMANT_CENTERS, FORMANT_LOG2):
        min_d = float(np.min(np.abs(log_fc - lfc)))
        if min_d > sigma_oct * 3.0:
            continue
        f_lo = max(80.0, fc / bw_ratio)
        f_hi = min(SR * 0.45, fc * bw_ratio)
        band = butter_bp(satin, f_lo, f_hi, order=2)
        b_rms = float(np.sqrt(np.mean(band ** 2)) + 1e-12)
        # Gentle warmth weight favoring 380-1350 Hz sweet satin sheen
        warmth_w = 1.0 / (1.0 + max(0.0, (fc - 1350.0) / 900.0) ** 2)
        band = (band / b_rms) * warmth_w
        w = np.exp(-((log_fc - lfc) ** 2) * inv_2sig2)
        out += band * w

    atk = smooth_cosine_attack(t, attack_sec)
    peak_t = pp * dur * 0.52
    env_decay = np.where(t <= peak_t, 1.0, np.exp(-(t - peak_t) / max(0.010, decay_tau)))
    env = atk * env_decay

    out *= env
    fade = min(n, int(0.024 * SR))
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade) ** 1.7

    pk = float(np.max(np.abs(out)) + 1e-12)
    return (out / pk) * amp


def silky_swoosh_stereo(
    dur: float,
    f_start: float,
    f_peak: float,
    f_end: float,
    pan_start: float = -0.44,
    pan_end: float = +0.44,
    peak_pos: float = 0.25,
    sigma_oct: float = 0.50,
    attack_sec: float = 0.022,
    decay_tau: float = 0.110,
    amp: float = 1.0,
    seed: int = 810,
    tilt: float = 1.65,
) -> np.ndarray:
    """Wide stereo gliding creamy satin swoosh ("刷——")."""
    s_l = silky_swoosh_mono(
        dur, f_start, f_peak, f_end,
        peak_pos=peak_pos, sigma_oct=sigma_oct,
        attack_sec=attack_sec, decay_tau=decay_tau,
        amp=1.0, seed=seed, tilt=tilt,
    )
    s_r = silky_swoosh_mono(
        dur, f_start * 1.02, f_peak * 0.98, f_end * 1.02,
        peak_pos=min(0.80, peak_pos + 0.025), sigma_oct=sigma_oct,
        attack_sec=attack_sec * 1.06, decay_tau=decay_tau * 1.03,
        amp=1.0, seed=seed + 137, tilt=tilt,
    )
    n = len(s_l)
    u = np.linspace(0.0, 1.0, n)
    pan_t = pan_start + (pan_end - pan_start) * (0.5 * (1.0 - np.cos(math.pi * u)))
    ang = (np.clip(pan_t, -1.0, 1.0) + 1.0) * 0.25 * math.pi
    gl = np.cos(ang)
    gr = np.sin(ang)

    out_l = (0.72 * gl * (0.65 * s_l + 0.35 * s_r) + 0.28 * s_l) * amp
    out_r = (0.72 * gr * (0.65 * s_r + 0.35 * s_l) + 0.28 * s_r) * amp
    return np.column_stack([out_l, out_r])


def warm_bamboo_velvet_note(
    freq: float,
    dur: float,
    tau: float = 0.140,
    amp: float = 1.0,
    attack: float = 0.020,
    harm2: float = 0.09,
    glide_ratio: float = 0.982,
    glide_tau: float = 0.018,
    detune_cents: float = 2.4,
    stereo: bool = True,
) -> np.ndarray:
    """
    Ultra-round, mallet-free Warm Bamboo-Flute / Velvet-Bubble melodic voice:
    - 16-36 ms smooth raised-cosine swell (ZERO hammer strike, ZERO 'ding'!).
    - Pure sine + tiny <=0.09 warm 2x harmonic capped <= 1750 Hz (ZERO 3x, ZERO metal).
    """
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = smooth_cosine_attack(t, max(0.012, attack))
    env = atk * np.exp(-t / max(0.015, tau))

    pitch_curve = 1.0 - (1.0 - glide_ratio) * np.exp(-t / max(0.005, glide_tau))
    vib = 1.0 + 0.0016 * np.sin(TWO_PI * 5.0 * t) * smooth_cosine_attack(t, 0.06)

    if not stereo:
        ph = np.cumsum(TWO_PI * (freq * pitch_curve * vib) / SR)
        sig = np.sin(ph)
        if harm2 > 0.0 and freq * 2.0 <= 1750.0:
            sig += harm2 * np.sin(2.0 * ph) * np.exp(-t / max(0.015, tau * 0.42))
        out = sig * env * amp
        fade = min(n, int(0.024 * SR))
        if fade > 0:
            out[-fade:] *= np.linspace(1.0, 0.0, fade) ** 1.6
        return out

    det = 2.0 ** (detune_cents / 1200.0)
    out = np.zeros((n, 2), dtype=np.float64)
    for ch, f_ch, ph0 in ((0, freq * det, 0.0), (1, freq / det, 0.22)):
        ph = ph0 + np.cumsum(TWO_PI * (f_ch * pitch_curve * vib) / SR)
        sig = np.sin(ph)
        if harm2 > 0.0 and f_ch * 2.0 <= 1750.0:
            sig += harm2 * np.sin(2.0 * ph) * np.exp(-t / max(0.015, tau * 0.42))
        out[:, ch] = sig * env * amp

    fade = min(n, int(0.026 * SR))
    if fade > 0:
        r = np.linspace(1.0, 0.0, fade) ** 1.6
        out[-fade:, 0] *= r
        out[-fade:, 1] *= r
    return out


def soft_water_drop(
    f0: float,
    f1: float,
    dur: float,
    tau_amp: float = 0.024,
    tau_pitch: float = 0.014,
    amp: float = 1.0,
    attack: float = 0.012,
) -> np.ndarray:
    """Ultra-round, moist water-droplet / jade-bubble glide (pure sine, >= 10-14ms cosine swell)."""
    n = max(24, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    freq = f1 + (f0 - f1) * np.exp(-t / max(0.003, tau_pitch))
    phase = np.cumsum(TWO_PI * freq / SR)
    env = smooth_cosine_attack(t, max(0.010, attack)) * np.exp(-t / max(0.008, tau_amp))
    out = np.sin(phase) * env * amp
    fade = min(n, int(0.012 * SR))
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade) ** 1.6
    return out


def warm_silk_room(
    st: np.ndarray,
    rt60: float = 0.34,
    wet: float = 0.24,
    damp_hz: float = 1950.0,
    target_sm: float | None = None,
    seed: int = 850,
) -> np.ndarray:
    """Gentle, creamy warm velvet room halo (strictly damped above 1.95 kHz, HPF 220 Hz)."""
    st = ensure_stereo(st)
    n = len(st)
    rng = np.random.default_rng(seed)

    pre = int(0.010 * SR)
    in_l = np.zeros(n, dtype=np.float64)
    in_r = np.zeros(n, dtype=np.float64)
    if pre < n:
        in_l[pre:] = 0.76 * st[:n - pre, 0] + 0.24 * st[:n - pre, 1]
        in_r[pre:] = 0.76 * st[:n - pre, 1] + 0.24 * st[:n - pre, 0]

    ir_len = min(n, int(round(rt60 * 1.15 * SR)))
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    env = np.exp(-6.907 * t_ir / max(0.08, rt60))

    ir_c = rng.normal(0.0, 1.0, ir_len) * env
    decorr = 0.45
    ir_l = (1.0 - decorr) * ir_c + decorr * rng.normal(0.0, 1.0, ir_len) * env
    ir_r = (1.0 - decorr) * ir_c + decorr * rng.normal(0.0, 1.0, ir_len) * env

    ir_l = butter_lp(butter_hp(ir_l, 220.0, 2), damp_hz, 3)
    ir_r = butter_lp(butter_hp(ir_r, 220.0, 2), damp_hz, 3)
    ir_l /= (np.sqrt(np.sum(ir_l ** 2)) + 1e-12)
    ir_r /= (np.sqrt(np.sum(ir_r ** 2)) + 1e-12)

    wet_l = signal.fftconvolve(in_l, ir_l, mode="full")[:n]
    wet_r = signal.fftconvolve(in_r, ir_r, mode="full")[:n]

    out = np.column_stack([
        st[:, 0] * (1.0 - wet * 0.18) + wet_l * wet,
        st[:, 1] * (1.0 - wet * 0.18) + wet_r * wet,
    ])
    if target_sm is not None:
        out = calibrate_stereo_width(out, target_sm)
    return out


def normalize_and_encode_mp3(
    audio: np.ndarray,
    out_path: Path,
    target_peak_db: float = -3.2,
    bitrate: str = "56k",
    mono: bool = False,
):
    """Encode pure headerless CBR MP3 (-write_xing 0 -id3v2_version 0) for 100% WeChat compatibility."""
    arr = np.asarray(audio, dtype=np.float64)
    if mono and arr.ndim == 2:
        arr = 0.5 * (arr[:, 0] + arr[:, 1])
    elif not mono and arr.ndim == 1:
        arr = np.column_stack([arr, arr])

    if arr.ndim == 2:
        arr[:, 0] -= np.mean(arr[:, 0])
        arr[:, 1] -= np.mean(arr[:, 1])
    else:
        arr = arr - np.mean(arr)

    arr = np.tanh(arr * 1.04) / math.tanh(1.04)
    pk = float(np.max(np.abs(arr)) + 1e-12)
    target_lin = 10.0 ** (target_peak_db / 20.0)
    arr = arr * (target_lin / pk)

    fi = min(len(arr), int(0.003 * SR))
    fo = min(len(arr), int(0.014 * SR))
    if fi > 0:
        ri = 0.5 * (1.0 - np.cos(math.pi * np.linspace(0.0, 1.0, fi)))
        if arr.ndim == 2:
            arr[:fi, 0] *= ri
            arr[:fi, 1] *= ri
        else:
            arr[:fi] *= ri
    if fo > 0:
        ro = np.linspace(1.0, 0.0, fo) ** 1.7
        if arr.ndim == 2:
            arr[-fo:, 0] *= ro
            arr[-fo:, 1] *= ro
        else:
            arr[-fo:] *= ro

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
            "-write_xing", "0", "-id3v2_version", "0",
        ]
        if ch == 2:
            cmd += ["-joint_stereo", "0"]
        cmd.append(str(out_path))
        subprocess.run(cmd, check=True)
    finally:
        wav_path.unlink(missing_ok=True)


# =============================================================================
# 27 Clean-Room Warm Silky-Swoosh Instrumental SFX Recipes (R8 Round 2 Refined)
# =============================================================================

def synth_tap() -> np.ndarray:
    """UI button tap (46ms): feather-light fingertip velvet brush + cozy warm soft-drop."""
    dur = 0.048
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)
    sw = silky_swoosh_mono(
        dur, f_start=460.0, f_peak=960.0, f_end=600.0,
        peak_pos=0.32, sigma_oct=0.52, attack_sec=0.011, decay_tau=0.014, amp=0.56, seed=801, tilt=1.62,
    )
    dr = soft_water_drop(430.0, 610.0, dur, tau_amp=0.013, tau_pitch=0.010, amp=0.68, attack=0.011)
    add_to_bus(out, sw, 0.0)
    add_to_bus(out, dr, 0.002)
    return butter_lp(butter_hp(out, 210.0, 2), 2150.0, 3)


def synth_pickup() -> np.ndarray:
    """
    Pickup (50ms): Silky fingertip velvet lift + warm moist soft-wood micro-bubble.
    Tactile, feather-soft, 0% ding, 0% dong!
    """
    dur = 0.052
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)
    sw = silky_swoosh_mono(
        dur, f_start=440.0, f_peak=1060.0, f_end=680.0,
        peak_pos=0.34, sigma_oct=0.52, attack_sec=0.010, decay_tau=0.015, amp=0.60, seed=802, tilt=1.60,
    )
    dr = soft_water_drop(370.0, 595.0, dur, tau_amp=0.014, tau_pitch=0.011, amp=0.72, attack=0.010)
    add_to_bus(out, sw, 0.0)
    add_to_bus(out, dr, 0.002)
    return butter_lp(butter_hp(out, 200.0, 2), 2200.0, 3)


def synth_place(big: bool = False) -> np.ndarray:
    """
    Place / Place Big (66ms / 78ms):
    Smooth warm jade piece gliding gently into a velvet slot — cozy, tactile, rounded!
    ZERO heavy 120-210 Hz bass thud (0% duang), ZERO sharp knock, ZERO dry hiss!
    """
    dur = 0.078 if big else 0.066
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 1. Creamy downward velvet slot air-cushion
    sw = silky_swoosh_mono(
        dur,
        f_start=780.0 if not big else 700.0,
        f_peak=520.0 if not big else 460.0,
        f_end=350.0 if not big else 320.0,
        peak_pos=0.28,
        sigma_oct=0.55,
        attack_sec=0.011,
        decay_tau=0.020 if big else 0.016,
        amp=0.46,
        seed=803 if not big else 804,
        tilt=1.68,
    )
    add_to_bus(out, sw, 0.0)

    # 2. Cozy warm rounded jade-tile cushion (395->295 Hz / 355->270 Hz, smooth 11ms swell)
    f0 = 355.0 if big else 395.0
    f1 = 270.0 if big else 295.0
    body = soft_water_drop(f0, f1, dur, tau_amp=0.020 if big else 0.016, tau_pitch=0.012, amp=0.80, attack=0.011)
    # Warm smooth upper-jade resonance (rounded sine, zero click)
    halo = soft_water_drop(f0 * 1.42, f1 * 1.36, dur * 0.85, tau_amp=0.013, tau_pitch=0.010, amp=0.38, attack=0.011)
    add_to_bus(out, body, 0.002)
    add_to_bus(out, halo, 0.003)

    if big:
        # Gentle second soft velvet settle for 6+ cell pieces
        body2 = soft_water_drop(380.0, 315.0, 0.046, tau_amp=0.014, tau_pitch=0.010, amp=0.36, attack=0.012)
        add_to_bus(out, body2, 0.021)

    return butter_lp(butter_hp(out, 210.0, 2), 2050.0, 3)


def synth_invalid() -> np.ndarray:
    """Invalid drop bounce (116ms): polite soft velvet cushion double-sigh (zero low-end mud)."""
    dur = 0.118
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)
    add_to_bus(out, soft_water_drop(390.0, 305.0, 0.062, tau_amp=0.018, tau_pitch=0.014, amp=0.72, attack=0.013), 0.0)
    add_to_bus(out, soft_water_drop(335.0, 265.0, 0.068, tau_amp=0.019, tau_pitch=0.015, amp=0.60, attack=0.013), 0.046)
    sw = silky_swoosh_mono(
        0.092, f_start=620.0, f_peak=430.0, f_end=310.0,
        peak_pos=0.25, sigma_oct=0.56, attack_sec=0.014, decay_tau=0.026, amp=0.28, seed=806, tilt=1.68,
    )
    add_to_bus(out, sw, 0.0)
    return butter_lp(butter_hp(out, 215.0, 2), 1900.0, 3)


def synth_clear_combo(major_st: int, combo_idx: int) -> np.ndarray:
    """
    R8 Round 2 Star — Creamy, Moist, Healing "刷刷刷" 8-Step Ascending Clear (clear_c1..c8):
      - 52% Hero Body: Creamy satin-breeze sweeping swoosh ("刷——") using deep-tilted satin noise
        (tilt=1.64) + 0.50-oct sweeping warm formant (360 -> 1080..1420 -> 600..780 Hz) gliding
        across stereo — silky, lush, soothing, 0% sandy dry hiss!
      - 48% Musical Warmth: Ultra-round, mallet-free warm bamboo-flute / liquid-bubble single tone
        climbing C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6 (20-24ms cosine swell-in, pure sine
        + tiny 0.08 warm 2x harmonic capped <= 1750 Hz) + moist velvet bubble onset!
      - ZERO bass chord stack (0% duang), ZERO bell/mallet strike (0% ding), 0% metal!
    """
    bright = combo_idx / 7.0  # 0.0 -> 1.0
    dur = 0.385 + 0.055 * bright  # 0.385s .. 0.440s
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    mel_hz = semi_hz(C5_HZ, major_st)  # C5 (523 Hz) .. C6 (1046 Hz)

    # 1. Creamy Satin Breeze Swoosh ("刷——") — warm, smooth, zero sandy hiss!
    f_start = 360.0 + 90.0 * bright      # 360 -> 450 Hz
    f_peak = 1080.0 + 340.0 * bright     # 1080 -> 1420 Hz (sweet satin zone!)
    f_end = 590.0 + 190.0 * bright       # 590 -> 780 Hz
    pan_l = -0.44 if combo_idx % 2 == 0 else +0.40
    pan_r = +0.44 if combo_idx % 2 == 0 else -0.40

    swoosh_main = silky_swoosh_stereo(
        dur,
        f_start=f_start,
        f_peak=f_peak,
        f_end=f_end,
        pan_start=pan_l,
        pan_end=pan_r,
        peak_pos=0.25,
        sigma_oct=0.50,
        attack_sec=0.022,
        decay_tau=0.105 + 0.018 * bright,
        amp=0.74,
        seed=810 + combo_idx * 17,
        tilt=1.66 - 0.06 * bright,
    )
    add_to_bus(st, swoosh_main, 0.0, 0.0, 1.0)

    # Secondary plush lower-mid satin glide (moistens the sweep without any bass duang!)
    swoosh_warm = silky_swoosh_stereo(
        dur * 0.85,
        f_start=300.0 + 45.0 * bright,
        f_peak=680.0 + 160.0 * bright,
        f_end=420.0 + 95.0 * bright,
        pan_start=-pan_l * 0.45,
        pan_end=-pan_r * 0.45,
        peak_pos=0.22,
        sigma_oct=0.56,
        attack_sec=0.024,
        decay_tau=0.088,
        amp=0.30,
        seed=890 + combo_idx * 19,
        tilt=1.72,
    )
    add_to_bus(st, swoosh_warm, 0.008, 0.0, 1.0)

    # 2. Luminous Ultra-Round Single Bamboo-Flute / Velvet-Bubble Melody (48% weight)
    mel_note = warm_bamboo_velvet_note(
        mel_hz,
        dur - 0.012,
        tau=0.135 + 0.026 * bright,
        amp=0.72,
        attack=0.022,
        harm2=0.08,
        glide_ratio=0.980,
        glide_tau=0.020,
        detune_cents=2.6,
        stereo=True,
    )
    add_to_bus(st, mel_note, 0.012, pan_r * 0.24, 1.0)

    # Moist liquid-velvet water bubble tucked inside the silk onset (adds silk-water smoothness!)
    bub = soft_water_drop(
        mel_hz * 0.70,
        mel_hz * 0.99,
        0.090,
        tau_amp=0.024,
        tau_pitch=0.018,
        amp=0.34,
        attack=0.015,
    )
    add_to_bus(st, bub, 0.005, pan_l * 0.34, 1.0)

    # Gentle warm airy fifth whisper on combos 4..8 (capped <= 1568 Hz, zero chord heaviness)
    if combo_idx >= 3:
        fifth_hz = semi_hz(mel_hz, 7)
        while fifth_hz > 1568.0:
            fifth_hz *= 0.5
        whisper = warm_bamboo_velvet_note(
            fifth_hz,
            dur - 0.036,
            tau=0.125,
            amp=0.16 + 0.08 * bright,
            attack=0.028,
            harm2=0.04,
            glide_ratio=0.988,
            glide_tau=0.022,
            detune_cents=3.0,
            stereo=True,
        )
        add_to_bus(st, whisper, 0.036, -pan_r * 0.42, 1.0)

    # 3. Soft Velvet Room + Clean HPF (235 Hz) + Smooth 18 dB/oct LPF (2250 -> 2520 Hz)
    st = warm_silk_room(st, rt60=0.32, wet=0.22, damp_hz=1900.0 + 180.0 * bright, target_sm=0.39, seed=910 + combo_idx)
    lpf_cut = 2250.0 + 270.0 * bright
    st = butter_lp(butter_hp(st, 235.0, 2), lpf_cut, 3)
    return st


def synth_clear_multi_layer() -> np.ndarray:
    """
    Multi-line / Cross-clear layer (+14ms, 0.49s):
    Wide stereo unfolding creamy satin double-wave ("唰——刷——") + soft mist-flute sigh.
    Zero bass boom, zero dry sand, zero bell ping!
    """
    dur = 0.49
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    # Wave 1: Wide left-to-right creamy satin sweep
    w1 = silky_swoosh_stereo(
        0.38, f_start=350.0, f_peak=1260.0, f_end=640.0,
        pan_start=-0.68, pan_end=+0.58,
        peak_pos=0.26, sigma_oct=0.52, attack_sec=0.026, decay_tau=0.115,
        amp=0.76, seed=820, tilt=1.64,
    )
    add_to_bus(st, w1, 0.0, 0.0, 1.0)

    # Wave 2: Gentle right-to-left creamy shimmer wave
    w2 = silky_swoosh_stereo(
        0.38, f_start=440.0, f_peak=1420.0, f_end=720.0,
        pan_start=+0.62, pan_end=-0.52,
        peak_pos=0.28, sigma_oct=0.50, attack_sec=0.028, decay_tau=0.125,
        amp=0.56, seed=821, tilt=1.62,
    )
    add_to_bus(st, w2, 0.082, 0.0, 1.0)

    # Soft moist mist-flute breath harmony (C5 + G5, 34ms slow swell)
    h1 = warm_bamboo_velvet_note(523.25, 0.42, tau=0.16, amp=0.36, attack=0.032, harm2=0.05, stereo=True)
    h2 = warm_bamboo_velvet_note(783.99, 0.38, tau=0.15, amp=0.30, attack=0.036, harm2=0.04, stereo=True)
    add_to_bus(st, h1, 0.018, -0.25, 1.0)
    add_to_bus(st, h2, 0.058, +0.28, 1.0)

    st = warm_silk_room(st, rt60=0.36, wet=0.24, damp_hz=1950.0, target_sm=0.45, seed=920)
    return butter_lp(butter_hp(st, 235.0, 2), 2420.0, 3)


def synth_gem_break() -> np.ndarray:
    """Gem break (88ms): nimble creamy silk puff + moist water-bubble."""
    dur = 0.088
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)
    sw = silky_swoosh_mono(
        dur, f_start=450.0, f_peak=1080.0, f_end=640.0,
        peak_pos=0.30, sigma_oct=0.52, attack_sec=0.012, decay_tau=0.022, amp=0.52, seed=825, tilt=1.66,
    )
    dr = soft_water_drop(460.0, 680.0, 0.070, tau_amp=0.020, tau_pitch=0.014, amp=0.68, attack=0.012)
    add_to_bus(out, sw, 0.0)
    add_to_bus(out, dr, 0.003)
    return butter_lp(butter_hp(out, 230.0, 2), 2250.0, 3)


def synth_gem_hit(freq_hz: float, idx: int) -> np.ndarray:
    """
    Gem fly-in hit (gem_hit_0..5, 165-185ms):
    Refined Round 2: short creamy silk flick ("shua", decay_tau=36ms, zero airy puff buildup)
    + lush round warm water-droplet ("pu") climbing A4 -> G5.
    4-6 gems cascading 44ms apart sound like a liquid, healing "刷噗-刷噗-刷噗-刷噗"!
    """
    bright = idx / 5.0
    dur = 0.168 + idx * 0.004
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    pan_dir = -0.34 if idx % 2 == 0 else +0.34

    # 1. Nimble, short creamy silk brush flick ("shua" — zero breathless static buildup!)
    sw = silky_swoosh_stereo(
        dur * 0.78,
        f_start=420.0 + 110.0 * bright,
        f_peak=1020.0 + 340.0 * bright,
        f_end=600.0 + 170.0 * bright,
        pan_start=pan_dir,
        pan_end=-pan_dir,
        peak_pos=0.26,
        sigma_oct=0.50,
        attack_sec=0.013,
        decay_tau=0.036,
        amp=0.56,
        seed=830 + idx * 13,
        tilt=1.68 - 0.04 * bright,
    )
    add_to_bus(st, sw, 0.0, 0.0, 1.0)

    # 2. Lush warm round water-droplet ("pu") with 14ms smooth cosine swell (0% ding!)
    drop = soft_water_drop(
        freq_hz * 0.82,
        freq_hz * 1.02,
        dur * 0.85,
        tau_amp=0.038,
        tau_pitch=0.015,
        amp=0.74,
        attack=0.014,
    )
    add_to_bus(st, drop, 0.005, -pan_dir * 0.45, 1.0)

    # Soft bamboo-velvet warmth tail
    flute = warm_bamboo_velvet_note(
        freq_hz,
        dur - 0.009,
        tau=0.062,
        amp=0.34,
        attack=0.016,
        harm2=0.04,
        glide_ratio=0.985,
        glide_tau=0.015,
        stereo=True,
    )
    add_to_bus(st, flute, 0.009, pan_dir * 0.30, 1.0)

    st = warm_silk_room(st, rt60=0.20, wet=0.16, damp_hz=1950.0, target_sm=0.34, seed=930 + idx)
    return butter_lp(butter_hp(st, 235.0, 2), 2300.0, 3)


def synth_milestone_80() -> np.ndarray:
    """Milestone ribbon (0.45s): creamy rising silk breeze carrying 3 warm bamboo-flute notes (C5-E5-G5)."""
    dur = 0.46
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    sw = silky_swoosh_stereo(
        dur, f_start=370.0, f_peak=1260.0, f_end=680.0,
        pan_start=-0.45, pan_end=+0.45,
        peak_pos=0.35, sigma_oct=0.52, attack_sec=0.026, decay_tau=0.13,
        amp=0.56, seed=840, tilt=1.64,
    )
    add_to_bus(st, sw, 0.0, 0.0, 1.0)

    for iv, dly, pan in [(0, 0.015, -0.28), (4, 0.095, 0.0), (7, 0.175, +0.28)]:
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(f, dur - dly, tau=0.14, amp=0.60, attack=0.022, harm2=0.07, stereo=True)
        add_to_bus(st, nt, dly, pan, 1.0)

    st = warm_silk_room(st, rt60=0.34, wet=0.22, damp_hz=1950.0, target_sm=0.38, seed=940)
    return butter_lp(butter_hp(st, 225.0, 2), 2350.0, 3)


def synth_all_clear() -> np.ndarray:
    """
    All Clear (0.94s):
    Dreamy double-wave creamy satin breeze ("唰——") cradling a radiant, serene warm bamboo-flute
    & velvet-pad Cmaj9 bloom. Luxurious, healing, 0% wind-hiss, 0% duang, 0% ding!
    """
    dur = 0.94
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    w1 = silky_swoosh_stereo(
        0.56, f_start=350.0, f_peak=1280.0, f_end=650.0,
        pan_start=-0.68, pan_end=+0.65,
        peak_pos=0.26, sigma_oct=0.54, attack_sec=0.032, decay_tau=0.16,
        amp=0.62, seed=850, tilt=1.65,
    )
    w2 = silky_swoosh_stereo(
        0.60, f_start=430.0, f_peak=1400.0, f_end=720.0,
        pan_start=+0.58, pan_end=-0.55,
        peak_pos=0.30, sigma_oct=0.52, attack_sec=0.042, decay_tau=0.20,
        amp=0.46, seed=851, tilt=1.65,
    )
    add_to_bus(st, w1, 0.0, 0.0, 1.0)
    add_to_bus(st, w2, 0.16, 0.0, 1.0)

    arpeggio = [0, 2, 4, 7, 12]
    for i, iv in enumerate(arpeggio):
        dly = 0.048 + i * 0.068
        pan = -0.36 + (i / (len(arpeggio) - 1)) * 0.72
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.27, amp=0.56, attack=0.025, harm2=0.06, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    pad_notes = [(0, 0.26, -0.22, 0.42), (4, 0.30, +0.22, 0.38), (7, 0.34, -0.26, 0.34), (12, 0.38, +0.26, 0.32)]
    for iv, dly, pan, amp in pad_notes:
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.36, amp=amp, attack=0.055, harm2=0.04, glide_ratio=1.0, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    st = warm_silk_room(st, rt60=0.44, wet=0.26, damp_hz=1950.0, target_sm=0.41, seed=950)
    return butter_lp(butter_hp(st, 220.0, 2), 2400.0, 3)


def synth_win() -> np.ndarray:
    """
    Level Win Celebration (1.14s):
    Refined satin curtain breeze + warm healing bamboo-flute ascending melody resolving into
    a luminous velvet-pad Cmaj9 smiling chord. Zero wind hiss, zero duang, zero ding!
    """
    dur = 1.14
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    w1 = silky_swoosh_stereo(
        0.54, f_start=360.0, f_peak=1320.0, f_end=660.0,
        pan_start=-0.65, pan_end=+0.65,
        peak_pos=0.30, sigma_oct=0.54, attack_sec=0.036, decay_tau=0.17,
        amp=0.56, seed=860, tilt=1.64,
    )
    add_to_bus(st, w1, 0.0, 0.0, 1.0)

    mel = [(0, 0.04), (2, 0.12), (4, 0.20), (7, 0.28), (9, 0.36), (12, 0.45)]
    for i, (iv, dly) in enumerate(mel):
        pan = -0.38 + (i / (len(mel) - 1)) * 0.76
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.28 if i < 5 else 0.44,
            amp=0.58 if i < 5 else 0.68, attack=0.024, harm2=0.06, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    w2 = silky_swoosh_stereo(
        0.58, f_start=420.0, f_peak=1380.0, f_end=720.0,
        pan_start=+0.55, pan_end=-0.55,
        peak_pos=0.28, sigma_oct=0.54, attack_sec=0.048, decay_tau=0.22,
        amp=0.40, seed=861, tilt=1.66,
    )
    add_to_bus(st, w2, 0.38, 0.0, 1.0)

    chord = [
        (0,  0.42, -0.22, 0.44),  # C5
        (2,  0.44, +0.26, 0.26),  # D5
        (4,  0.45, +0.22, 0.42),  # E5
        (7,  0.47, -0.28, 0.38),  # G5
        (12, 0.49,  0.00, 0.40),  # C6
    ]
    for iv, dly, pan, amp in chord:
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.44, amp=amp, attack=0.065, harm2=0.04, glide_ratio=1.0, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    st = warm_silk_room(st, rt60=0.46, wet=0.28, damp_hz=1950.0, target_sm=0.42, seed=960)
    return butter_lp(butter_hp(st, 215.0, 2), 2400.0, 3)


def synth_tick() -> np.ndarray:
    """Countdown tick (52ms): gentle warm wooden heartbeat pulse + tiny satin air cushion."""
    dur = 0.052
    out = np.zeros(int(round(dur * SR)), dtype=np.float64)
    dr = soft_water_drop(465.0, 375.0, dur, tau_amp=0.014, tau_pitch=0.010, amp=0.78, attack=0.011)
    sw = silky_swoosh_mono(
        0.040, f_start=580.0, f_peak=840.0, f_end=480.0,
        peak_pos=0.30, sigma_oct=0.52, attack_sec=0.010, decay_tau=0.012, amp=0.26, seed=870, tilt=1.66,
    )
    add_to_bus(out, dr, 0.0)
    add_to_bus(out, sw, 0.0)
    return butter_lp(butter_hp(out, 210.0, 2), 2000.0, 3)


def synth_fail() -> np.ndarray:
    """Gentle warm satin exhalation + soft descending bamboo-flute sigh (G5 -> E5 -> C5)."""
    dur = 0.58
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    sw = silky_swoosh_stereo(
        dur, f_start=820.0, f_peak=600.0, f_end=330.0,
        pan_start=+0.30, pan_end=-0.30,
        peak_pos=0.18, sigma_oct=0.56, attack_sec=0.032, decay_tau=0.19,
        amp=0.44, seed=880, tilt=1.68,
    )
    add_to_bus(st, sw, 0.0, 0.0, 1.0)

    for iv, dly, pan in [(7, 0.015, -0.20), (4, 0.145, +0.20), (0, 0.280, 0.0)]:
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.18, amp=0.58, attack=0.028, harm2=0.05, glide_ratio=1.015, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    st = warm_silk_room(st, rt60=0.34, wet=0.24, damp_hz=1800.0, target_sm=0.32, seed=980)
    return butter_lp(butter_hp(st, 215.0, 2), 2050.0, 3)


def synth_revive() -> np.ndarray:
    """Revive 4x4 rescue (0.68s): refreshing creamy clearing breeze + uplifting warm flute bloom."""
    dur = 0.68
    n = int(round(dur * SR))
    st = np.zeros((n, 2), dtype=np.float64)

    sw1 = silky_swoosh_stereo(
        0.52, f_start=340.0, f_peak=1380.0, f_end=680.0,
        pan_start=-0.62, pan_end=+0.62,
        peak_pos=0.28, sigma_oct=0.54, attack_sec=0.028, decay_tau=0.16,
        amp=0.70, seed=890, tilt=1.64,
    )
    add_to_bus(st, sw1, 0.0, 0.0, 1.0)

    for i, iv in enumerate([0, 4, 7, 12]):
        dly = 0.038 + i * 0.056
        pan = -0.34 + (i / 3.0) * 0.68
        f = semi_hz(C5_HZ, iv)
        nt = warm_bamboo_velvet_note(
            f, dur - dly, tau=0.25, amp=0.58, attack=0.026, harm2=0.06, stereo=True,
        )
        add_to_bus(st, nt, dly, pan, 1.0)

    st = warm_silk_room(st, rt60=0.40, wet=0.26, damp_hz=1950.0, target_sm=0.40, seed=990)
    return butter_lp(butter_hp(st, 220.0, 2), 2380.0, 3)


def main():
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("tap.mp3", synth_tap(), -4.2, "48k", True),
        ("pickup.mp3", synth_pickup(), -3.4, "48k", True),
        ("place.mp3", synth_place(False), -3.2, "48k", True),
        ("place_big.mp3", synth_place(True), -3.0, "48k", True),
        ("invalid.mp3", synth_invalid(), -4.2, "48k", True),
        ("clear_multi_layer.mp3", synth_clear_multi_layer(), -3.2, "56k", False),
        ("gem_break.mp3", synth_gem_break(), -3.8, "48k", True),
        ("milestone_80.mp3", synth_milestone_80(), -3.4, "56k", False),
        ("all_clear.mp3", synth_all_clear(), -2.8, "64k", False),
        ("win.mp3", synth_win(), -2.8, "64k", False),
        ("tick.mp3", synth_tick(), -4.4, "48k", True),
        ("fail.mp3", synth_fail(), -3.6, "56k", False),
        ("revive.mp3", synth_revive(), -3.2, "56k", False),
    ]
    for idx, (fname, st_val) in enumerate(CLEAR_COMBO_SPECS):
        jobs.append((fname, synth_clear_combo(st_val, idx), -3.0 if idx < 4 else -3.2, "56k", False))
    for idx, (fname, hz) in enumerate(GEM_HIT_NOTES):
        jobs.append((fname, synth_gem_hit(hz, idx), -3.6, "56k", False))

    for fname, audio, peak_db, br, is_mono in jobs:
        normalize_and_encode_mp3(audio, SFX_DIR / fname, target_peak_db=peak_db, bitrate=br, mono=is_mono)
        print(f"  [OK] {fname:<24} {(SFX_DIR / fname).stat().st_size:>6} B")

    total = sum(p.stat().st_size for p in SFX_DIR.glob("*.mp3"))
    print(f"Total 33 MP3 pack size: {total} B ({total/1024:.1f} KB)")


if __name__ == "__main__":
    main()
