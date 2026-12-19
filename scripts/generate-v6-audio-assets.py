#!/usr/bin/env python3
"""
v6 商业 AAA 级 100% 净室原创音频资产精制脚本（Python 物理建模 DSP + Stereo Plate + ffmpeg MP3）
=============================================================================================
版权红线：
  - 100% 净室数学物理建模与数字信号处理原创合成，严禁从任何原版录屏裁剪、采样或拷贝原音频！
  - 6 条中文人声播报严格使用真实神经网络语音（支持预生成 WAV / 宿主机 edge-tts 多声线活泼语调 /
    离线时对现有神经网络语音 MP3 施加 v6 商业游戏播音母带链），严禁使用机械 espeak！

v6 针对定量诊断报告（docs/V6_AUDIO_GAP_DIAGNOSIS.md）的 5 大精确声学升级：
  1. 消除 & 连击（clear_c1..c8 / clear_multi_layer）：
     - 柔和毡槌木琴/颤音琴温润基底（C4-G#4，圆滑起音 3.5-5.0ms，彻底弃用尖利 mallet_click 与硬金属 FM）
     - 丝滑水润气泡微扫 + 紧致透亮 0.46-0.58s 真立体声板式光泽混响（Stereo Plate Air Sheen，立体声宽 0.34-0.46）
  2. 中文人声播报（voice_*.mp3）：
     - 商业游戏播音母带链（95Hz HPF + 185Hz/+2.5dB 温暖胸腔 + 4.1kHz/+1.8dB 空气清晰度 +
       6.8kHz/-4.0dB 柔和去齿音根治全清/不可思议刺耳 + 饱满软压缩 + 同空间 11-14% 湿声立体声短板混响）
  3. 拾起 & 落块（pickup / place / place_big）：
     - pickup: 更圆润可爱的空心木泡轻弹（480->820Hz + 7ms 轻柔竹木指触自然空气共振）
     - place/place_big: 软木槌实木落槽轻叩（丰满 310/490/710Hz 空心木腔共振，切掉 <155Hz 紧绷次低频）
  4. 宝石连珠（gem_break / gem_hit_0..5）：
     - 彻底弃用 15ms 机械等距 8-bit 电子颤音！改以甜润中高音域（D5-G6）纯净正弦 + ±4 cent 立体声水晶合唱 +
       非等距（11/24/41ms）超轻柔精灵尘水珠 + 丝滑立体声板式空气光泽
  5. 全清 & 通关（all_clear / win）：
     - all_clear: 柔化 2.5-8kHz 尖峰，铺设 C4-G4-C5 丝绒毡槌大调和弦托底 + 立体声细密星尘散落
     - win: 保留欢快卡林巴气泡上行瀑布节奏，尾音升级为饱满温润 C 大九和弦（C4-E4-G4-B4-D5-G5-C6）立体声丝绒绽放

体积控制：
  - 操作音单声道 48 kbps；立体声板式光泽音色与中文人声采用 Joint-Stereo 56-64 kbps；
  - 全部 33 条 MP3 总体积严格 <= 220 KB（微信小游戏整包 < 400 KB）。
"""

import argparse
import asyncio
import json
import math
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
TWO_PI = 2.0 * math.pi
C4_HZ = 261.6255653005986

# Combo 1..8 半音阶：C, C#, D, D#, F, F#, G, G#
CLEAR_COMBO_SEMITONES = [
    ("clear_c1.mp3", 0, "C"),
    ("clear_c2.mp3", 1, "C#"),
    ("clear_c3.mp3", 2, "D"),
    ("clear_c4.mp3", 3, "D#"),
    ("clear_c5.mp3", 5, "F"),
    ("clear_c6.mp3", 6, "F#"),
    ("clear_c7.mp3", 7, "G"),
    ("clear_c8.mp3", 8, "G#"),
]

# v6 宝石连珠甜润精灵尘水晶音域（G5 -> G6 亮泽丝滑区间，频谱重心精准对标原版 ~1550-1750 Hz，零 8-bit 尖刺！）
GEM_HIT_NOTES = [
    ("gem_hit_0.mp3", 783.99, "G5"),
    ("gem_hit_1.mp3", 880.00, "A5"),
    ("gem_hit_2.mp3", 987.77, "B5"),
    ("gem_hit_3.mp3", 1174.66, "D6"),
    ("gem_hit_4.mp3", 1318.51, "E6"),
    ("gem_hit_5.mp3", 1567.98, "G6"),
]

# 6 条商业游戏级中文人声播报（采用 zh-CN-YunjianNeural 饱满热情播音腔 + 舒适自然音高 +3~+5Hz，零尖细拉扯感）
VOICE_SPECS = [
    ("voice_good.mp3", "v6_voice_good.wav", "漂亮！", "+13%", "+4Hz", False),
    ("voice_great.mp3", "v6_voice_great.wav", "太棒了！", "+12%", "+4Hz", False),
    ("voice_perfect.mp3", "v6_voice_perfect.wav", "完美！", "+13%", "+4Hz", False),
    ("voice_unbelievable.mp3", "v6_voice_unbelievable.wav", "不可思议！", "+13%", "+3Hz", True),
    ("voice_allclear.mp3", "v6_voice_allclear.wav", "全清！", "+12%", "+4Hz", True),
    ("voice_win.mp3", "v6_voice_win.wav", "过关啦！", "+11%", "+5Hz", False),
]


def semi_to_hz(root_hz: float, semitones: float) -> float:
    return root_hz * (2.0 ** (semitones / 12.0))


def _ensure_stereo(x: np.ndarray) -> np.ndarray:
    arr = np.asarray(x, dtype=np.float64)
    if arr.ndim == 1:
        return np.column_stack([arr, arr])
    return arr


def _pan_gains(pan: float) -> tuple[float, float]:
    """恒定功率声像分配（pan in [-1.0, +1.0]）。"""
    p = max(-1.0, min(1.0, float(pan)))
    angle = (p + 1.0) * 0.25 * math.pi
    return math.cos(angle), math.sin(angle)


def _place_add(dst: np.ndarray, src: np.ndarray, delay_sec: float = 0.0, pan: float = 0.0) -> None:
    start = int(round(delay_sec * SR))
    if start >= len(dst) or len(src) == 0:
        return
    if start < 0:
        src = src[-start:]
        start = 0
    end = min(len(dst), start + len(src))
    chunk = src[: end - start]
    if dst.ndim == 1:
        if chunk.ndim == 2:
            dst[start:end] += 0.5 * (chunk[:, 0] + chunk[:, 1])
        else:
            dst[start:end] += chunk
    else:
        if chunk.ndim == 1:
            gl, gr = _pan_gains(pan)
            dst[start:end, 0] += gl * chunk
            dst[start:end, 1] += gr * chunk
        else:
            if abs(pan) > 1e-4:
                gl, gr = _pan_gains(pan)
                scale = math.sqrt(2.0)
                dst[start:end, 0] += chunk[:, 0] * (gl * scale)
                dst[start:end, 1] += chunk[:, 1] * (gr * scale)
            else:
                dst[start:end] += chunk


def butter_filter(x: np.ndarray, btype: str, cutoff, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    if isinstance(cutoff, (tuple, list)):
        wn = [max(1e-4, min(0.99, c / nyq)) for c in cutoff]
    else:
        wn = max(1e-4, min(0.99, cutoff / nyq))
    sos = signal.butter(order, wn, btype=btype, output="sos")
    if x.ndim == 2:
        out = np.empty_like(x, dtype=np.float64)
        out[:, 0] = signal.sosfilt(sos, x[:, 0])
        out[:, 1] = signal.sosfilt(sos, x[:, 1])
        return out
    return signal.sosfilt(sos, x)


def peaking_eq(x: np.ndarray, freq: float, gain_db: float, q: float = 1.0) -> np.ndarray:
    if abs(gain_db) < 1e-3:
        return x
    A = 10.0 ** (gain_db / 40.0)
    w0 = TWO_PI * freq / SR
    alpha = math.sin(w0) / (2.0 * q)
    cos_w0 = math.cos(w0)
    b0 = 1.0 + alpha * A
    b1 = -2.0 * cos_w0
    b2 = 1.0 - alpha * A
    a0 = 1.0 + alpha / A
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha / A
    b = np.array([b0 / a0, b1 / a0, b2 / a0], dtype=np.float64)
    a = np.array([1.0, a1 / a0, a2 / a0], dtype=np.float64)
    if x.ndim == 2:
        out = np.empty_like(x, dtype=np.float64)
        out[:, 0] = signal.lfilter(b, a, x[:, 0])
        out[:, 1] = signal.lfilter(b, a, x[:, 1])
        return out
    return signal.lfilter(b, a, x)


def high_shelf_eq(x: np.ndarray, freq: float, gain_db: float, slope: float = 0.9) -> np.ndarray:
    if abs(gain_db) < 1e-3:
        return x
    A = 10.0 ** (gain_db / 40.0)
    w0 = TWO_PI * freq / SR
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / 2.0 * math.sqrt((A + 1.0 / A) * (1.0 / slope - 1.0) + 2.0)
    sq_a = 2.0 * math.sqrt(A) * alpha
    b0 = A * ((A + 1.0) + (A - 1.0) * cos_w0 + sq_a)
    b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cos_w0)
    b2 = A * ((A + 1.0) + (A - 1.0) * cos_w0 - sq_a)
    a0 = (A + 1.0) - (A - 1.0) * cos_w0 + sq_a
    a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cos_w0)
    a2 = (A + 1.0) - (A - 1.0) * cos_w0 - sq_a
    b = np.array([b0 / a0, b1 / a0, b2 / a0], dtype=np.float64)
    a = np.array([1.0, a1 / a0, a2 / a0], dtype=np.float64)
    if x.ndim == 2:
        out = np.empty_like(x, dtype=np.float64)
        out[:, 0] = signal.lfilter(b, a, x[:, 0])
        out[:, 1] = signal.lfilter(b, a, x[:, 1])
        return out
    return signal.lfilter(b, a, x)


def smooth_attack(t: np.ndarray, attack_sec: float) -> np.ndarray:
    """余弦圆滑起音包络（彻底消除硬阶跃点击感）。"""
    a = max(1e-4, attack_sec)
    u = np.clip(t / a, 0.0, 1.0)
    return 0.5 * (1.0 - np.cos(math.pi * u))


# =============================================================================
# v6 核心物理建模原语（柔和毡槌木琴 + 丝滑立体声水晶 + 水润气泡 + 真立体声板式光泽）
# =============================================================================

def silky_bubble(
    f_start: float,
    f_end: float,
    dur: float,
    tau_amp: float,
    tau_pitch: float,
    amp: float = 1.0,
    attack: float = 0.0022,
    harm2: float = 0.04,
) -> np.ndarray:
    """丝滑水润气泡扫频原语：余弦圆滑起音 + 纯净指数频率滑音 + 极低谐波毛刺。"""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    freq = f_end + (f_start - f_end) * np.exp(-t / max(1e-4, tau_pitch))
    phase = TWO_PI * np.cumsum(freq) / SR
    env = smooth_attack(t, attack) * np.exp(-t / max(1e-4, tau_amp))
    w = np.sin(phase)
    if harm2 > 0:
        w += harm2 * np.sin(2.0 * phase) * np.exp(-t / max(1e-4, tau_amp * 0.42))
    return amp * env * w


def felt_vibraphone_note(
    freq: float,
    dur: float,
    tau: float = 0.145,
    amp: float = 0.45,
    attack: float = 0.0042,
    warmth: float = 0.85,
    detune_cents: float = 3.2,
) -> np.ndarray:
    """
    柔和毡槌敲击木琴/颤音琴（Felt-Mallet Vibraphone/Marimba）真立体声原语：
    - 圆滑余弦起音 3.5-5.0ms，零尖利 mallet_click，零刺耳硬金属 FM！
    - 丰满温润基音 + 极克制木琴/颤音琴 2x/3.98x 柔润泛音 + 左右微失谐立体声温润厚度。
    """
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = smooth_attack(t, attack)

    pitch_settle = 1.0 + 0.008 * np.exp(-t / 0.0055)
    det_ratio = 2.0 ** (detune_cents / 1200.0)
    f_l = freq * det_ratio
    f_r = freq / det_ratio

    ph_l = TWO_PI * np.cumsum(f_l * pitch_settle) / SR
    ph_r = TWO_PI * np.cumsum(f_r * pitch_settle) / SR

    out = np.zeros((n, 2), dtype=np.float64)
    for ch, ph, f_ch in ((0, ph_l, f_l), (1, ph_r, f_r)):
        sig = np.sin(ph) * np.exp(-t / tau)
        if f_ch * 2.0 < 10000.0:
            sig += (0.28 * (1.15 - 0.30 * warmth)) * np.sin(2.0 * ph) * np.exp(-t / (tau * 0.45))
        if f_ch * 3.98 < 11000.0:
            sig += (0.065 * (1.2 - 0.35 * warmth)) * np.sin(TWO_PI * (f_ch * 3.98) * t) * np.exp(-t / (tau * 0.16))
        out[:, ch] = amp * atk * sig

    return out


def silky_crystal_note(
    freq: float,
    dur: float,
    tau: float = 0.095,
    amp: float = 0.35,
    attack: float = 0.0032,
    detune_cents: float = 4.0,
    harm2_amp: float = 0.16,
) -> np.ndarray:
    """
    丝滑晶莹水晶琴/精灵尘真立体声原语：
    - 纯净正弦基音 + ±4 cent 立体声水晶合唱 + 极轻柔 2x 泛音（-15dB），零金属 FM 刺耳感！
    """
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = smooth_attack(t, attack)

    det_ratio = 2.0 ** (detune_cents / 1200.0)
    f_l = freq * det_ratio
    f_r = freq / det_ratio

    out = np.zeros((n, 2), dtype=np.float64)
    for ch, f_ch, ph0 in ((0, f_l, 0.0), (1, f_r, 0.28)):
        sig = np.sin(TWO_PI * f_ch * t + ph0) * np.exp(-t / tau)
        if harm2_amp > 0 and f_ch * 2.0 < 12000.0:
            sig += harm2_amp * np.sin(TWO_PI * (f_ch * 2.0) * t + ph0 * 0.5) * np.exp(-t / (tau * 0.42))
        if f_ch * 3.0 < 13000.0:
            sig += (harm2_amp * 0.24) * np.sin(TWO_PI * (f_ch * 3.0) * t) * np.exp(-t / (tau * 0.22))
        out[:, ch] = amp * atk * sig

    return out


def kalimba_bubble_note(
    freq: float,
    dur: float,
    tau: float = 0.088,
    amp: float = 0.42,
    attack: float = 0.0026,
    bubble_accent: float = 0.24,
) -> np.ndarray:
    """圆润 Q 弹卡林巴/木琴音色（用于通关欢快瀑布）。"""
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = smooth_attack(t, attack)
    pitch_bend = 1.0 + 0.018 * np.exp(-t / 0.0075)
    phase = TWO_PI * np.cumsum(freq * pitch_bend) / SR
    sig = np.sin(phase) * np.exp(-t / tau)
    if freq * 2.0 < 9500.0:
        sig += 0.20 * np.sin(2.0 * phase) * np.exp(-t / (tau * 0.38))
    if freq * 3.98 < 10500.0:
        sig += 0.08 * np.sin(TWO_PI * (freq * 3.98) * t) * np.exp(-t / (tau * 0.16))
    if bubble_accent > 0:
        b = silky_bubble(freq * 0.74, freq * 1.28, min(dur, 0.045), tau_amp=0.011, tau_pitch=0.0085, amp=bubble_accent, attack=0.002, harm2=0.0)
        sig[: len(b)] += b
    return amp * atk * sig


def soft_air_sparkle(dur: float, seed: int, f_lo: float = 2000.0, f_hi: float = 5200.0, tau: float = 0.022, amp: float = 0.08) -> np.ndarray:
    """极柔和丝绒水雾微光（立体声左右去相关，低频干净，高频绝不发刺）。"""
    rng = np.random.default_rng(seed)
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    env = smooth_attack(t, 0.0035) * np.exp(-t / tau)
    out = np.zeros((n, 2), dtype=np.float64)
    for ch in range(2):
        noise = rng.standard_normal(n)
        bp = butter_filter(noise, "bandpass", (f_lo, f_hi), order=3)
        s = bp * env
        pk = np.max(np.abs(s)) + 1e-9
        out[:, ch] = amp * (s / pk)
    return out


def _schroeder_allpass(x: np.ndarray, delay_samp: int, g: float) -> np.ndarray:
    b = np.zeros(delay_samp + 1, dtype=np.float64)
    a = np.zeros(delay_samp + 1, dtype=np.float64)
    b[0] = -g
    b[delay_samp] = 1.0
    a[0] = 1.0
    a[delay_samp] = -g
    return signal.lfilter(b, a, x)


def _damped_comb(x: np.ndarray, delay_samp: int, feedback: float, damp: float = 0.34) -> np.ndarray:
    b_lp = np.array([1.0 - damp], dtype=np.float64)
    a_lp = np.array([1.0, -damp], dtype=np.float64)
    x_d = signal.lfilter(b_lp, a_lp, x)
    b = np.zeros(delay_samp + 1, dtype=np.float64)
    a = np.zeros(delay_samp + 1, dtype=np.float64)
    b[delay_samp] = 1.0
    a[0] = 1.0
    a[delay_samp] = -feedback
    return signal.lfilter(b, a, x_d)


def stereo_plate_sheen(
    x: np.ndarray,
    wet: float = 0.25,
    decay_s: float = 0.42,
    f_lo: float = 320.0,
    f_hi: float = 6800.0,
    target_sm: float | None = None,
) -> np.ndarray:
    """
    真立体声板式光泽混响（Stereo Plate Air Sheen）：
    - 左右声道独立互质延时早期反射 + 4 路高频阻尼梳状滤波器 + 2 级全通扩散器；
    - 可选精确 M/S 声场定标 target_sm，确保立体声宽稳定落在黄金商业区间（SFX 0.34-0.46 / 人声 0.22-0.28）。
    """
    st = _ensure_stereo(x)
    n = len(st)
    feed_l = butter_filter(st[:, 0], "bandpass", (f_lo, f_hi), order=2)
    feed_r = butter_filter(st[:, 1], "bandpass", (f_lo, f_hi), order=2)

    er_l_taps = [(0.0093, 0.40), (0.0179, -0.31), (0.0271, 0.23), (0.0387, -0.15)]
    er_r_taps = [(0.0117, -0.39), (0.0213, 0.30), (0.0319, -0.22), (0.0431, 0.14)]
    er_l = np.zeros(n, dtype=np.float64)
    er_r = np.zeros(n, dtype=np.float64)
    for d_s, g in er_l_taps:
        sh = int(round(d_s * SR))
        if sh < n:
            er_l[sh:] += g * feed_l[:-sh]
    for d_s, g in er_r_taps:
        sh = int(round(d_s * SR))
        if sh < n:
            er_r[sh:] += g * feed_r[:-sh]

    combs_l = [677, 823, 991, 1181]
    combs_r = [719, 863, 1039, 1237]
    rt60 = max(0.18, decay_s)
    tail_l = np.zeros(n, dtype=np.float64)
    tail_r = np.zeros(n, dtype=np.float64)
    for dl, dr in zip(combs_l, combs_r):
        fb_l = min(0.84, 10.0 ** (-3.0 * (dl / SR) / rt60))
        fb_r = min(0.84, 10.0 ** (-3.0 * (dr / SR) / rt60))
        tail_l += _damped_comb(feed_l + 0.25 * feed_r, dl, fb_l, damp=0.34)
        tail_r += _damped_comb(feed_r + 0.25 * feed_l, dr, fb_r, damp=0.34)
    tail_l *= 0.26
    tail_r *= 0.26

    tail_l = _schroeder_allpass(tail_l, 223, 0.58)
    tail_l = _schroeder_allpass(tail_l, 347, 0.52)
    tail_r = _schroeder_allpass(tail_r, 251, 0.58)
    tail_r = _schroeder_allpass(tail_r, 389, 0.52)

    out = st.copy()
    out[:, 0] += wet * (0.48 * er_l + 0.72 * tail_l)
    out[:, 1] += wet * (0.48 * er_r + 0.72 * tail_r)

    if target_sm is not None:
        out = calibrate_stereo_width(out, target_sm)
    return out


def calibrate_stereo_width(x: np.ndarray, target_sm: float) -> np.ndarray:
    """母带 M/S 声场微调：将 Side/Mid 比例平滑定标至自然商业立体声宽（绝不过宽或单薄）。"""
    st = _ensure_stereo(x)
    mid = 0.5 * (st[:, 0] + st[:, 1])
    side = 0.5 * (st[:, 0] - st[:, 1])
    rms_m = float(np.sqrt(np.mean(mid ** 2)) + 1e-12)
    rms_s = float(np.sqrt(np.mean(side ** 2)) + 1e-12)
    cur_sm = rms_s / rms_m
    if cur_sm > 1e-4:
        gain = max(0.30, min(6.5, target_sm / cur_sm))
        side = side * gain
    return np.column_stack([mid + side, mid - side])


def finalize_sfx(
    x: np.ndarray,
    target_db: float = -2.5,
    hpf_hz: float = 95.0,
    lpf_hz: float = 10500.0,
    fade_out_ms: float = 16.0,
    soft_drive: float = 1.08,
    stereo: bool = False,
) -> np.ndarray:
    """统一母带后处理：去直流 + 高通/低通塑形 + 温和软限幅 + 精确峰值定标 + 丝滑首尾淡入淡出。"""
    y = _ensure_stereo(x) if stereo else np.asarray(x, dtype=np.float64)
    if stereo:
        y[:, 0] -= np.mean(y[:, 0])
        y[:, 1] -= np.mean(y[:, 1])
    else:
        y = y - np.mean(y)

    if hpf_hz > 20.0:
        y = butter_filter(y, "highpass", hpf_hz, order=2)
    if lpf_hz < 18000.0:
        y = butter_filter(y, "lowpass", lpf_hz, order=2)
    if soft_drive > 1.0:
        y = np.tanh(y * soft_drive) / math.tanh(soft_drive)

    peak = float(np.max(np.abs(y)))
    target_lin = 10.0 ** (target_db / 20.0)
    if peak > 1e-6:
        y = y * (target_lin / peak)

    n = len(y)
    fi = min(n, max(12, int(round(0.0012 * SR))))
    ramp_in = np.linspace(0.0, 1.0, fi)
    fo = min(n, max(20, int(round(fade_out_ms * 0.001 * SR))))
    ramp_out = np.linspace(1.0, 0.0, fo) ** 1.7

    if stereo:
        y[:fi, 0] *= ramp_in
        y[:fi, 1] *= ramp_in
        y[-fo:, 0] *= ramp_out
        y[-fo:, 1] *= ramp_out
    else:
        y[:fi] *= ramp_in
        y[-fo:] *= ramp_out

    return np.clip(y, -0.95, 0.95).astype(np.float32)


# =============================================================================
# S01–S12 器乐音效配方（v6 终极手感升级，100% 净室原创 Python DSP）
# =============================================================================

def synth_tap() -> np.ndarray:
    """S01 UI 按钮点击（Mono 48k）：44ms 圆润水滴木珠轻弹，柔滑零刺耳。"""
    dur = 0.044
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, silky_bubble(580.0, 1080.0, dur, tau_amp=0.010, tau_pitch=0.008, amp=0.76, attack=0.0018, harm2=0.05))
    t = np.arange(int(round(0.028 * SR)), dtype=np.float64) / SR
    wood_touch = 0.24 * np.sin(TWO_PI * 1380.0 * t) * smooth_attack(t, 0.0015) * np.exp(-t / 0.0065)
    _place_add(buf, wood_touch, 0.001)
    return finalize_sfx(buf, target_db=-4.0, hpf_hz=180.0, lpf_hz=6800.0, fade_out_ms=9.0, stereo=False)


def synth_pickup() -> np.ndarray:
    """
    S02 拾起方块（差距 #3 升级，Mono 48k）：
    ~52ms 圆润可爱空心木泡轻弹（480->820 Hz）+ 极短 7ms 柔润竹木指触自然空气共振（1100-2200 Hz），
    圆滑起音 2.2ms 彻底去掉尖锐点击感！
    """
    dur = 0.052
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, silky_bubble(480.0, 820.0, dur, tau_amp=0.012, tau_pitch=0.009, amp=0.78, attack=0.0022, harm2=0.07))
    _place_add(buf, silky_bubble(960.0, 1280.0, 0.032, tau_amp=0.0065, tau_pitch=0.0055, amp=0.28, attack=0.0020, harm2=0.0), 0.001)
    n_touch = int(round(0.020 * SR))
    t = np.arange(n_touch, dtype=np.float64) / SR
    rng = np.random.default_rng(602)
    touch_noise = butter_filter(rng.standard_normal(n_touch), "bandpass", (1150.0, 2350.0), order=3)
    touch_noise /= (np.max(np.abs(touch_noise)) + 1e-9)
    bamboo_modes = (
        0.58 * np.sin(TWO_PI * 1460.0 * t) * np.exp(-t / 0.0055)
        + 0.48 * np.sin(TWO_PI * 2040.0 * t) * np.exp(-t / 0.0044)
        + 0.56 * touch_noise * np.exp(-t / 0.0042)
    ) * smooth_attack(t, 0.0020)
    _place_add(buf, 0.42 * bamboo_modes, 0.0005)
    return finalize_sfx(buf, target_db=-3.5, hpf_hz=170.0, lpf_hz=5600.0, fade_out_ms=10.0, stereo=False)


def synth_place(big: bool = False) -> np.ndarray:
    """
    S03 落块放置（差距 #3 升级，Mono 48k）：
    软木槌实木落槽轻叩（切掉 <155Hz 紧绷次低频，增强 310/490/710Hz 丰满空心木腔共振，圆滑起音 2.4ms）；
    大块加极柔和 22ms 实木双叩回弹，极其舒服解压！
    """
    dur = 0.072 if big else 0.058
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    f0 = 330.0 if big else 360.0
    f1 = 205.0 if big else 225.0
    _place_add(buf, silky_bubble(f0, f1, dur, tau_amp=0.016 if big else 0.013, tau_pitch=0.009, amp=0.58, attack=0.0024, harm2=0.06))
    scale_f = 0.94 if big else 1.0
    t = np.arange(int(round(0.048 * SR)), dtype=np.float64) / SR
    atk = smooth_attack(t, 0.0024)
    wood_cavity = (
        0.50 * np.sin(TWO_PI * (310.0 * scale_f) * t) * np.exp(-t / 0.015)
        + 0.56 * np.sin(TWO_PI * (495.0 * scale_f) * t) * np.exp(-t / 0.012)
        + 0.44 * np.sin(TWO_PI * (720.0 * scale_f) * t) * np.exp(-t / 0.009)
        + 0.22 * np.sin(TWO_PI * (1280.0 * scale_f) * t) * np.exp(-t / 0.0055)
    ) * atk
    _place_add(buf, wood_cavity, 0.0)
    # 极微柔润木面轻触空气感（去呆板，不尖刺）
    n_air = int(round(0.016 * SR))
    t_air = np.arange(n_air, dtype=np.float64) / SR
    rng_p = np.random.default_rng(603 if not big else 604)
    w_air = butter_filter(rng_p.standard_normal(n_air), "bandpass", (1200.0, 2600.0), order=2)
    w_air /= (np.max(np.abs(w_air)) + 1e-9)
    _place_add(buf, 0.14 * w_air * smooth_attack(t_air, 0.0018) * np.exp(-t_air / 0.0040), 0.0004)
    if big:
        t2 = np.arange(int(round(0.032 * SR)), dtype=np.float64) / SR
        bounce = (
            0.34 * np.sin(TWO_PI * 360.0 * t2) * np.exp(-t2 / 0.009)
            + 0.24 * np.sin(TWO_PI * 560.0 * t2) * np.exp(-t2 / 0.007)
        ) * smooth_attack(t2, 0.0024)
        _place_add(buf, 0.45 * bounce, 0.022)
    return finalize_sfx(buf, target_db=-2.8 if big else -3.2, hpf_hz=155.0, lpf_hz=4000.0, fade_out_ms=11.0, stereo=False)


def synth_invalid() -> np.ndarray:
    """S04 放偏回弹（Mono 48k）：108ms Q 弹柔和橡皮木泡双下弹。"""
    dur = 0.108
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, silky_bubble(420.0, 275.0, 0.056, tau_amp=0.015, tau_pitch=0.014, amp=0.72, attack=0.0022, harm2=0.06), 0.0)
    _place_add(buf, silky_bubble(310.0, 208.0, 0.058, tau_amp=0.016, tau_pitch=0.015, amp=0.58, attack=0.0022, harm2=0.05), 0.044)
    return finalize_sfx(buf, target_db=-3.8, hpf_hz=130.0, lpf_hz=3400.0, fade_out_ms=12.0, stereo=False)


def synth_clear_combo(combo_idx: int, semitone: int) -> np.ndarray:
    """
    S05/S06 核心消除与连击（差距 #1 终极升级，Joint-Stereo 56k）：
    - 时长 0.48–0.57s（紧致高级，绝不回退 v4 的 1.2s 电风琴）；
    - 柔和毡槌木琴/颤音琴温润基底（C4–G#4，圆滑起音 4.2ms，补回 229-405Hz 灵魂基座）；
    - 丝滑晶莹高八度与高两八度水晶琴泛音（C5–G#6，±4 cent 立体声微失谐合唱，零尖锐 mallet_click 与硬 FM）；
    - 丝滑水润气泡微扫 + 紧致透亮真立体声板式光泽混响（重心 1450-1950Hz，刺耳度 -24~-29dB，立体声宽 0.36-0.44）！
    """
    brightness = combo_idx / 7.0  # 0.0 -> 1.0
    dur = 0.48 + 0.08 * brightness  # 0.48s .. 0.56s (encoded ~0.52..0.60s, strictly inside [0.45, 0.62]s)
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)

    root_mid = semi_to_hz(C4_HZ, semitone)        # C4 -> G#4 (261.6 - 415.3 Hz)
    root_hi = root_mid * 2.0                      # C5 -> G#5 (523.3 - 830.6 Hz)

    # --- Layer 1: 柔和毡槌木琴/颤音琴温润基座（兼顾 229-405 Hz 丝绒温暖与 1440-1850 Hz 晶莹光泽黄金平衡！）---
    base_chord = [
        (0.000, 0,  0.34, 0.155, -0.22),
        (0.013, 4,  0.22, 0.145,  0.22),
        (0.026, 7,  0.19, 0.140, -0.15),
    ]
    for d_sec, st_off, a_n, tau_n, pan_n in base_chord:
        f_n = semi_to_hz(root_mid, st_off)
        _place_add(
            buf,
            felt_vibraphone_note(
                f_n,
                dur=dur - d_sec,
                tau=tau_n * (1.0 + 0.09 * brightness),
                amp=a_n,
                attack=0.0040,
                warmth=0.88 - 0.08 * brightness,
                detune_cents=3.4,
            ),
            delay_sec=d_sec,
            pan=pan_n,
        )

    # --- Layer 2: 丝滑水润气泡微扫（抛光玻璃珠落入丝绒水波，带亮泽中高频流动性）---
    bubble_sched = [
        (0.000, 1.15, 2.35, 0.013, 0.25, -0.35),
        (0.014, 1.45, 2.85, 0.014, 0.23,  0.32),
        (0.030, 1.80, 3.40, 0.014, 0.20, -0.24),
        (0.048, 2.15, 3.85, 0.015, 0.16 + 0.04 * brightness, 0.28),
    ]
    for d_sec, m0, m1, tau_b, a_b, pan_b in bubble_sched:
        f_s = min(2600.0, root_mid * m0 * 1.55)
        f_e = min(4400.0, root_mid * m1 * 1.55)
        _place_add(
            buf,
            silky_bubble(f_s, f_e, 0.056, tau_amp=tau_b, tau_pitch=tau_b * 0.85, amp=a_b, attack=0.0024, harm2=0.03),
            delay_sec=d_sec,
            pan=pan_b,
        )

    # --- Layer 3: 丝滑晶莹高八度/高两八度水晶琴微琶音（清脆欢快又丝绒柔滑）---
    arp_specs = [
        (0,  0.008, 0.36, 0.115, -0.22),
        (4,  0.025, 0.32, 0.112,  0.26),
        (7,  0.042, 0.30, 0.118, -0.30),
        (12, 0.060, 0.32, 0.130,  0.32),
        (16, 0.080, 0.22, 0.115, -0.36),
    ]
    if combo_idx >= 3:
        arp_specs.append((19, 0.100, 0.18, 0.110, 0.38))
    if combo_idx >= 5:
        arp_specs.append((24, 0.120, 0.14, 0.100, -0.40))

    for st_off, d_sec, a_n, tau_n, pan_n in arp_specs:
        f_n = semi_to_hz(root_hi, st_off)
        while f_n > 3500.0:
            f_n *= 0.5
        _place_add(
            buf,
            silky_crystal_note(
                f_n,
                dur=max(0.10, dur - d_sec),
                tau=tau_n * (1.0 + 0.08 * brightness),
                amp=a_n,
                attack=0.0036,
                detune_cents=4.0,
                harm2_amp=0.18 + 0.04 * brightness,
            ),
            delay_sec=d_sec,
            pan=pan_n,
        )

    # --- Layer 4: 丝绒水雾空气微光 + 细腻高音星尘（将重心精准托在原版 1500-1850 Hz 黄金丝滑晶莹带！）---
    _place_add(buf, soft_air_sparkle(0.11, seed=610 + combo_idx, f_lo=2300.0, f_hi=4600.0, tau=0.028, amp=0.19 - 0.02 * brightness), 0.006)
    for k, (st_sp, sd) in enumerate([(19, 0.085), (24, 0.135), (28, 0.185)]):
        sf = semi_to_hz(root_hi, st_sp)
        while sf > 3450.0:
            sf *= 0.5
        _place_add(
            buf,
            silky_crystal_note(sf, dur=max(0.10, dur - sd), tau=0.088, amp=0.16 + 0.02 * brightness, attack=0.0036, detune_cents=4.6, harm2_amp=0.12),
            delay_sec=sd,
            pan=0.36 if k % 2 == 0 else -0.36,
        )

    # --- Layer 5: 真立体声板式光泽混响（Stereo Plate Air Sheen，丝滑水润尾韵 0.48-0.58s）---
    buf = stereo_plate_sheen(
        buf,
        wet=0.28 + 0.04 * brightness,
        decay_s=0.45 + 0.08 * brightness,
        f_lo=300.0,
        f_hi=6200.0,
        target_sm=0.40 + 0.05 * brightness,
    )
    # 黄金柔润均衡：托稳 340Hz 丝绒温润 + 丝滑玻璃珠 2.65kHz 晶莹空气感，柔和压控 4.6kHz 以上零金属刺耳
    buf = peaking_eq(buf, freq=340.0, gain_db=0.4, q=0.9)
    buf = peaking_eq(buf, freq=2650.0, gain_db=7.3 - 3.5 * brightness, q=0.80)
    buf = high_shelf_eq(buf, freq=4600.0, gain_db=-2.8)
    return finalize_sfx(buf, target_db=-2.8, hpf_hz=120.0, lpf_hz=8800.0, fade_out_ms=34.0, stereo=True)


def synth_clear_multi_layer() -> np.ndarray:
    """S07 多行/十字同消叠加层（Joint-Stereo 56k）：520ms 丝滑水润烟花气泡 + 立体声柔润星铃琶音。"""
    dur = 0.52
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)

    pans = [-0.40, 0.38, -0.28, 0.32, -0.36, 0.42]
    for i in range(6):
        d = i * 0.015
        f0 = 720.0 + i * 165.0
        f1 = min(4200.0, f0 * 2.15)
        _place_add(buf, silky_bubble(f0, f1, 0.056, tau_amp=0.013, tau_pitch=0.010, amp=0.24 * (0.95 ** i), attack=0.0022, harm2=0.03), d, pan=pans[i])

    _place_add(buf, felt_vibraphone_note(392.00, dur - 0.01, tau=0.14, amp=0.26, attack=0.0042, warmth=0.86), 0.010, pan=-0.22)
    _place_add(buf, felt_vibraphone_note(523.25, dur - 0.02, tau=0.14, amp=0.24, attack=0.0042, warmth=0.86), 0.022, pan=0.22)

    star_notes = [(0.026, 783.99, -0.35), (0.052, 1046.50, 0.35), (0.078, 1318.51, -0.30), (0.106, 1567.98, 0.38)]
    for d, f, p in star_notes:
        _place_add(buf, silky_crystal_note(f, dur - d, tau=0.115, amp=0.32, attack=0.0034, detune_cents=4.2, harm2_amp=0.15), d, pan=p)

    _place_add(buf, soft_air_sparkle(0.12, seed=707, f_lo=2100.0, f_hi=4800.0, tau=0.026, amp=0.10), 0.010)
    buf = stereo_plate_sheen(buf, wet=0.28, decay_s=0.44, f_lo=320.0, f_hi=6000.0, target_sm=0.40)
    buf = high_shelf_eq(buf, freq=4600.0, gain_db=-2.8)
    return finalize_sfx(buf, target_db=-2.6, hpf_hz=160.0, lpf_hz=9000.0, fade_out_ms=32.0, stereo=True)


def synth_gem_break() -> np.ndarray:
    """S08a 宝石破箱弹出（差距 #4 升级，Mono 48k）：116ms 甜润糖果泡弹 + 丝滑水晶双铃，零刺耳金属。"""
    dur = 0.116
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, silky_bubble(520.0, 1160.0, 0.054, tau_amp=0.013, tau_pitch=0.010, amp=0.66, attack=0.0022, harm2=0.05), 0.0)
    c1 = silky_crystal_note(1174.66, 0.095, tau=0.028, amp=0.34, attack=0.0026, detune_cents=3.0, harm2_amp=0.10)
    c2 = silky_crystal_note(1567.98, 0.082, tau=0.024, amp=0.24, attack=0.0026, detune_cents=3.0, harm2_amp=0.08)
    _place_add(buf, c1, 0.010)
    _place_add(buf, c2, 0.026)
    return finalize_sfx(buf, target_db=-3.0, hpf_hz=200.0, lpf_hz=7600.0, fade_out_ms=14.0, stereo=False)


def synth_gem_hit(idx: int, freq: float) -> np.ndarray:
    """
    S08b 宝石收集命中（差距 #4 终极升级，Joint-Stereo 56k）：
    - 彻底弃用 v5 的 15ms 机械等距 8-bit 电子嘀嘀颤音！
    - 甜润中高音域（D5-G6，587-1568Hz）纯净正弦 + ±4 cent 立体声水晶合唱 + 温润低八度丝绒托底；
    - 非等距（11 / 24 / 41 ms）超轻柔高音精灵尘水珠（-16 dB 纯正弦，绝不发尖发硬）；
    - 丝滑立体声板式空气光泽（立体声宽 0.34-0.40，刺耳度 -24 ~ -35 dB）！
    """
    dur = 0.31 + 0.012 * idx  # 0.31s .. 0.37s
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)

    # 1. 轻盈温润低八度丝绒托底（不过暗，保持晶莹精灵尘主体）
    under_hz = freq * 0.5
    _place_add(
        buf,
        felt_vibraphone_note(under_hz, dur=dur, tau=0.092, amp=0.18, attack=0.0036, warmth=0.84, detune_cents=3.4),
        delay_sec=0.0,
        pan=-0.18 if idx % 2 == 0 else 0.18,
    )

    # 2. 极轻盈柔润水珠气泡起音
    _place_add(
        buf,
        silky_bubble(freq * 0.72, freq * 1.32, 0.046, tau_amp=0.011, tau_pitch=0.0085, amp=0.22, attack=0.0022, harm2=0.02),
        delay_sec=0.003,
        pan=0.22 if idx % 2 == 0 else -0.22,
    )

    # 3. 晶莹剔透水晶铃主音（±4 cent 立体声水晶合唱）+ 亮泽纯五度泛铃
    _place_add(
        buf,
        silky_crystal_note(freq, dur=dur - 0.006, tau=0.110, amp=0.54, attack=0.0028, detune_cents=4.2, harm2_amp=0.18),
        delay_sec=0.006,
        pan=0.14 if idx % 2 == 0 else -0.14,
    )
    fifth_hz = freq * 1.498
    if fifth_hz > 3600.0:
        fifth_hz *= 0.5
    _place_add(
        buf,
        silky_crystal_note(fifth_hz, dur=dur - 0.018, tau=0.095, amp=0.28, attack=0.0032, detune_cents=4.5, harm2_amp=0.12),
        delay_sec=0.018,
        pan=-0.30 if idx % 2 == 0 else 0.30,
    )

    # 4. 非等距（11 / 24 / 41 ms）丝滑精灵尘水晶微珠（纯净高音星尘，零 8-bit 电子感！）
    dust_events = [
        (0.011, 1.50, -0.38, 0.16),
        (0.024, 2.00,  0.40, 0.15),
        (0.041, 2.50, -0.34, 0.12),
    ]
    for d_s, mult, pan_d, a_d in dust_events:
        f_d = freq * mult
        while f_d > 3400.0:
            f_d *= 0.5
        _place_add(
            buf,
            silky_crystal_note(f_d, dur=max(0.06, dur - d_s), tau=0.052, amp=a_d, attack=0.0028, detune_cents=4.8, harm2_amp=0.04),
            delay_sec=d_s,
            pan=pan_d,
        )
    _place_add(buf, soft_air_sparkle(0.08, seed=820 + idx, f_lo=2300.0, f_hi=4600.0, tau=0.022, amp=0.08), 0.008)

    # 5. 丝滑立体声板式空气光泽
    buf = stereo_plate_sheen(buf, wet=0.28, decay_s=0.38, f_lo=320.0, f_hi=5800.0, target_sm=0.37 + 0.01 * idx)
    buf = high_shelf_eq(buf, freq=3800.0, gain_db=-2.8)
    return finalize_sfx(buf, target_db=-2.8, hpf_hz=180.0, lpf_hz=8200.0, fade_out_ms=26.0, stereo=True)


def synth_milestone_80() -> np.ndarray:
    """S09 进度 80% 冲刺（Joint-Stereo 56k）：470ms 柔润晶莹 3 音星光冲刺铃（F5->A5->C6）+ 丝绒托底。"""
    dur = 0.47
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)
    _place_add(buf, felt_vibraphone_note(349.23, dur, tau=0.15, amp=0.28, attack=0.0042, warmth=0.86), 0.0, pan=-0.20)
    _place_add(buf, felt_vibraphone_note(440.00, dur - 0.07, tau=0.15, amp=0.24, attack=0.0042, warmth=0.86), 0.072, pan=0.20)
    seq = [
        (0.000, 698.46, 0.095, 0.36, -0.28),
        (0.072, 880.00, 0.095, 0.40,  0.28),
        (0.144, 1046.50, 0.135, 0.46,  0.00),
        (0.166, 1396.91, 0.115, 0.28, -0.35),
        (0.215, 2093.00, 0.095, 0.18,  0.38),
    ]
    for d, f, tau, a, p in seq:
        _place_add(buf, silky_crystal_note(f, dur - d, tau=tau, amp=a, attack=0.0032, detune_cents=4.2, harm2_amp=0.14), d, pan=p)
    _place_add(buf, silky_bubble(720.0, 1680.0, 0.052, tau_amp=0.012, tau_pitch=0.009, amp=0.22, attack=0.0022), 0.138, pan=0.18)
    buf = stereo_plate_sheen(buf, wet=0.26, decay_s=0.38, f_lo=320.0, f_hi=6000.0, target_sm=0.38)
    return finalize_sfx(buf, target_db=-3.1, hpf_hz=140.0, lpf_hz=8800.0, fade_out_ms=28.0, stereo=True)


def synth_all_clear() -> np.ndarray:
    """
    S10 全清棋盘（差距 #5 终极升级，Joint-Stereo 64k）：
    - 柔化 2.5-8kHz 尖峰，铺设温暖丰满的 C4-G4-C5-E5 丝绒毡槌大调和弦托底；
    - 灵动魔法水晶竖琴高速上行华彩 + 立体声细密星尘散落尾光！
    """
    dur = 0.94
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)

    foundation = [
        (0.000, 261.63, 0.36, 0.42, -0.26),  # C4
        (0.020, 392.00, 0.35, 0.36,  0.26),  # G4
        (0.040, 523.25, 0.34, 0.34, -0.18),  # C5
        (0.285, 261.63, 0.35, 0.38,  0.20),  # C4 高潮重托
        (0.300, 329.63, 0.34, 0.34, -0.24),  # E4
        (0.315, 392.00, 0.34, 0.34,  0.28),  # G4
    ]
    for d, f, tau, a, p in foundation:
        _place_add(buf, felt_vibraphone_note(f, dur - d, tau=tau, amp=a, attack=0.0046, warmth=0.88, detune_cents=3.6), d, pan=p)

    arp = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51, 1567.98, 2093.00]
    for i, f in enumerate(arp):
        d = 0.010 + i * 0.032
        pan_i = -0.42 + 0.84 * (i / (len(arp) - 1))
        is_peak = i >= 8
        _place_add(
            buf,
            silky_crystal_note(
                f,
                dur=dur - d,
                tau=0.18 if is_peak else 0.105,
                amp=0.25 + 0.018 * i if i < 8 else 0.28,
                attack=0.0034,
                detune_cents=4.2,
                harm2_amp=0.14 if f < 1400 else 0.06,
            ),
            d,
            pan=pan_i,
        )
        if i % 2 == 0:
            _place_add(buf, silky_bubble(f * 0.72, min(3400.0, f * 1.55), 0.050, tau_amp=0.012, tau_pitch=0.009, amp=0.16, attack=0.0022), d, pan=-pan_i * 0.6)

    _place_add(buf, soft_air_sparkle(0.18, seed=1010, f_lo=2000.0, f_hi=4800.0, tau=0.040, amp=0.10), 0.30)
    rng = np.random.default_rng(1011)
    dust_freqs = [1567.98, 1760.00, 2093.00, 2349.32, 2637.02, 3135.96]
    for k in range(9):
        sd = 0.31 + k * 0.044 + float(rng.uniform(0.0, 0.012))
        if sd >= dur - 0.12:
            break
        sf = float(dust_freqs[k % len(dust_freqs)])
        pan_k = -0.45 if k % 2 == 0 else 0.45
        _place_add(buf, silky_crystal_note(sf, dur - sd, tau=0.068, amp=0.10, attack=0.0035, detune_cents=4.8, harm2_amp=0.04), sd, pan=pan_k)

    buf = stereo_plate_sheen(buf, wet=0.27, decay_s=0.46, f_lo=280.0, f_hi=5800.0, target_sm=0.40)
    buf = peaking_eq(buf, freq=330.0, gain_db=1.8, q=0.9)
    buf = high_shelf_eq(buf, freq=4200.0, gain_db=-3.2)
    return finalize_sfx(buf, target_db=-2.6, hpf_hz=120.0, lpf_hz=8600.0, fade_out_ms=44.0, stereo=True)


def synth_win() -> np.ndarray:
    """
    S11 通关胜利（差距 #5 终极升级，Joint-Stereo 64k）：
    - 完整保留 v5 欢快俏皮的卡林巴气泡上行瀑布节奏（C5->D5->E5->G5->A5->C6）；
    - 尾音升级为饱满温润的 C 大九和弦（C4-E4-G4-B4-D5-G5-C6）立体声丝绒绽放 + 细腻星尘空气光泽！
    """
    dur = 1.36
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)

    waterfall = [
        (0.000, 523.25, -0.35),  # C5
        (0.056, 587.33, -0.20),  # D5
        (0.112, 659.25, -0.06),  # E5
        (0.168, 783.99,  0.10),  # G5
        (0.224, 880.00,  0.24),  # A5
        (0.284, 1046.50, 0.36),  # C6
    ]
    for i, (d, f, pan_w) in enumerate(waterfall):
        _place_add(buf, kalimba_bubble_note(f, dur=0.28, tau=0.078, amp=0.38 + 0.02 * i, attack=0.0026, bubble_accent=0.26), d, pan=pan_w)
        _place_add(buf, silky_crystal_note(min(2800.0, f * 2.0), dur=0.22, tau=0.058, amp=0.18, attack=0.0030, detune_cents=4.0, harm2_amp=0.10), d + 0.006, pan=-pan_w * 0.5)

    # C 大九和弦（C4-E4-G4-B4-D5-G5-C6）立体声丝绒绽放
    velvet_base = [
        (0.358, 261.63, 0.42, 0.32, -0.28),  # C4
        (0.372, 329.63, 0.40, 0.28,  0.26),  # E4
        (0.386, 392.00, 0.40, 0.28, -0.18),  # G4
        (0.402, 493.88, 0.38, 0.24,  0.30),  # B4
    ]
    for d, f, tau, a, p in velvet_base:
        _place_add(buf, felt_vibraphone_note(f, dur=dur - d, tau=tau, amp=a, attack=0.0046, warmth=0.88, detune_cents=3.8), d, pan=p)

    crystal_bloom = [
        (0.416, 587.33, 0.38, 0.28, -0.34),  # D5
        (0.432, 783.99, 0.38, 0.30,  0.34),  # G5
        (0.448, 1046.50, 0.42, 0.36,  0.00), # C6
        (0.468, 1318.51, 0.36, 0.26, -0.38), # E6
        (0.490, 1567.98, 0.34, 0.22,  0.40), # G6
        (0.515, 2093.00, 0.32, 0.16,  0.00), # C7
    ]
    for d, f, tau, a, p in crystal_bloom:
        _place_add(buf, silky_crystal_note(f, dur=dur - d, tau=tau, amp=a, attack=0.0036, detune_cents=4.5, harm2_amp=0.12), d, pan=p)

    _place_add(buf, soft_air_sparkle(0.22, seed=1111, f_lo=2000.0, f_hi=4900.0, tau=0.048, amp=0.10), 0.370)
    rng = np.random.default_rng(1112)
    star_pool = [1567.98, 1975.53, 2093.00, 2349.32, 2637.02]
    for k in range(10):
        sd = 0.46 + k * 0.062 + float(rng.uniform(0.0, 0.016))
        if sd >= dur - 0.14:
            break
        sf = float(star_pool[k % len(star_pool)])
        _place_add(buf, silky_crystal_note(sf, dur=dur - sd, tau=0.072, amp=0.10, attack=0.0035, detune_cents=4.8, harm2_amp=0.04), sd, pan=-0.46 if k % 2 == 0 else 0.46)

    buf = stereo_plate_sheen(buf, wet=0.30, decay_s=0.54, f_lo=280.0, f_hi=6600.0, target_sm=0.43)
    buf = peaking_eq(buf, freq=320.0, gain_db=2.0, q=0.9)
    buf = peaking_eq(buf, freq=2800.0, gain_db=2.6, q=0.95)
    buf = high_shelf_eq(buf, freq=5200.0, gain_db=-1.0)
    return finalize_sfx(buf, target_db=-2.0, hpf_hz=120.0, lpf_hz=10400.0, fade_out_ms=55.0, stereo=True)


def synth_tick() -> np.ndarray:
    """S12a 死局倒计时滴答（Mono 48k）：45ms 清脆柔和木质表针滴答。"""
    dur = 0.045
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    t = np.arange(len(buf), dtype=np.float64) / SR
    atk = smooth_attack(t, 0.0014)
    wood = (
        0.72 * np.sin(TWO_PI * 1120.0 * t) * np.exp(-t / 0.0068)
        + 0.36 * np.sin(TWO_PI * 2240.0 * t) * np.exp(-t / 0.0042)
        + 0.14 * np.sin(TWO_PI * 3360.0 * t) * np.exp(-t / 0.0026)
    )
    buf += atk * wood
    return finalize_sfx(buf, target_db=-4.2, hpf_hz=300.0, lpf_hz=7200.0, fade_out_ms=8.0, stereo=False)


def synth_fail() -> np.ndarray:
    """S12b 死局/失败（Joint-Stereo 56k）：560ms 温润柔和毡槌木琴小叹息（温和不压抑）。"""
    dur = 0.56
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)
    notes = [
        (0.000, 523.25, 0.130, 0.42, -0.22),  # C5
        (0.135, 493.88, 0.130, 0.38,  0.20),  # B4
        (0.270, 392.00, 0.175, 0.36, -0.10),  # G4
    ]
    for d, f, tau, a, p in notes:
        _place_add(buf, felt_vibraphone_note(f, dur=dur - d, tau=tau, amp=a, attack=0.0044, warmth=0.92, detune_cents=3.5), d, pan=p)
    _place_add(buf, silky_bubble(440.0, 310.0, 0.14, tau_amp=0.048, tau_pitch=0.042, amp=0.16, attack=0.003), 0.275, pan=0.12)
    buf = stereo_plate_sheen(buf, wet=0.22, decay_s=0.38, f_lo=260.0, f_hi=4600.0, target_sm=0.32)
    return finalize_sfx(buf, target_db=-3.2, hpf_hz=120.0, lpf_hz=6400.0, fade_out_ms=34.0, stereo=True)


def synth_revive() -> np.ndarray:
    """S12c 复活清场（Joint-Stereo 56k）：680ms 丝滑水润清场绽放 + 温暖希望星铃上扬。"""
    dur = 0.68
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float64)
    for i in range(6):
        d = i * 0.014
        pan_i = -0.38 + 0.15 * i
        _place_add(buf, silky_bubble(420.0 + i * 160.0, 1180.0 + i * 280.0, 0.060, tau_amp=0.014, tau_pitch=0.010, amp=0.28, attack=0.0022, harm2=0.04), d, pan=pan_i)
    _place_add(buf, soft_air_sparkle(0.12, seed=1212, f_lo=2000.0, f_hi=5000.0, tau=0.026, amp=0.10), 0.008)
    _place_add(buf, felt_vibraphone_note(261.63, dur - 0.08, tau=0.20, amp=0.30, attack=0.0044, warmth=0.88), 0.085, pan=-0.22)
    _place_add(buf, felt_vibraphone_note(392.00, dur - 0.14, tau=0.20, amp=0.26, attack=0.0044, warmth=0.88), 0.140, pan=0.22)
    hope = [(0.090, 523.25, -0.32), (0.144, 659.25, 0.28), (0.198, 783.99, -0.24), (0.254, 1046.50, 0.30), (0.314, 1567.98, 0.00)]
    for i, (d, f, p) in enumerate(hope):
        _place_add(buf, silky_crystal_note(f, dur=dur - d, tau=0.145 if i >= 3 else 0.095, amp=0.34, attack=0.0034, detune_cents=4.2, harm2_amp=0.12), d, pan=p)
    buf = stereo_plate_sheen(buf, wet=0.26, decay_s=0.44, f_lo=300.0, f_hi=6000.0, target_sm=0.38)
    return finalize_sfx(buf, target_db=-2.2, hpf_hz=125.0, lpf_hz=8800.0, fade_out_ms=34.0, stereo=True)


# =============================================================================
# 中文人声播报商业游戏母带融合链（差距 #2 升级）
# =============================================================================

def decode_audio_to_mono_44k(audio_path: Path) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(audio_path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"]
    )
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def master_chinese_voice_v6(src_audio_path: Path, strong_deess: bool = False) -> np.ndarray:
    """
    v6 商业游戏播音母带链（ffmpeg 精确均衡+去齿音+压限 + 同空间 12-14% 湿声立体声短板混响）：
      - highpass=f=95
      - equalizer=f=185:t=q:w=1.1:g=2.5（温暖胸腔）
      - equalizer=f=4100:t=q:w=1.3:g=1.8（空气清晰度）
      - equalizer=f=6800:t=q:w=1.8:g=-4.0（柔和去齿音；对全清/不可思议加深 5.8-8.2kHz 柔化）
      - acompressor=threshold=-17dB:ratio=3.2:attack=7:release=80:makeup=2.8（饱满紧实播音腔）
      - 同空间立体声短板混响（13% 湿声，立体声宽 S/M 精确落在 0.24-0.28）！
    """
    y = decode_audio_to_mono_44k(src_audio_path)
    abs_y = np.abs(y)
    peak = float(np.max(abs_y)) + 1e-9
    thresh = peak * 0.015
    idx = np.where(abs_y > thresh)[0]
    if len(idx) > 0:
        s0 = max(0, int(idx[0]) - int(0.010 * SR))
        s1 = min(len(y), int(idx[-1]) + int(0.055 * SR))
        y = y[s0:s1]

    pk0 = float(np.max(np.abs(y))) + 1e-9
    y = y * (0.75 / pk0)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf_in:
        in_wav = Path(tf_in.name)
    try:
        pcm16 = np.clip(y * 32767.0, -32768, 32767).astype(np.int16)
        with wave.open(str(in_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm16.tobytes())

        af_chain = [
            "highpass=f=95",
            "equalizer=f=185:t=q:w=1.1:g=3.0",
            "equalizer=f=3900:t=q:w=1.3:g=1.6",
            "equalizer=f=6600:t=q:w=1.7:g=-4.5",
        ]
        if strong_deess:
            af_chain.append("equalizer=f=5600:t=q:w=1.4:g=-4.8")
            af_chain.append("equalizer=f=7600:t=q:w=1.4:g=-5.5")
            af_chain.append("equalizer=f=220:t=q:w=1.0:g=2.2")
        af_chain.append("acompressor=threshold=-20dB:ratio=4.0:attack=5:release=75:makeup=3.2")

        raw_out = subprocess.check_output(
            [
                "ffmpeg", "-v", "error", "-i", str(in_wav),
                "-af", ",".join(af_chain),
                "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1",
            ]
        )
        y_eq = np.frombuffer(raw_out, dtype=np.float32).astype(np.float64)
    finally:
        if in_wav.exists():
            in_wav.unlink()

    # 商业游戏播音紧实饱满软膝饱和，将所有 6 条语音 Crest Factor 稳控在 9-13.5 dB
    pk_eq = float(np.max(np.abs(y_eq))) + 1e-9
    y_eq = np.tanh((y_eq / pk_eq) * 1.72) / math.tanh(1.72)

    pad = np.zeros(int(round(0.160 * SR)), dtype=np.float64)
    y_pad = np.concatenate([y_eq, pad])

    # 与消除音同空间的 15% 湿声立体声短板混响（S/M 精确锁定 0.28，丝滑融入和弦！）
    st = _ensure_stereo(y_pad)
    st = stereo_plate_sheen(st, wet=0.15, decay_s=0.36, f_lo=360.0, f_hi=5800.0, target_sm=0.28)

    return finalize_sfx(st, target_db=-2.8 if strong_deess else -2.4, hpf_hz=92.0, lpf_hz=9200.0 if strong_deess else 10800.0, fade_out_ms=34.0, soft_drive=1.02, stereo=True)


async def try_edge_tts_to_wav(text: str, out_wav: Path, rate: str, pitch: str, voice: str = "zh-CN-YunjianNeural") -> bool:
    """宿主机联网可选入口：调用 edge-tts 多声线/活泼语调合成神经网络中文语音。"""
    try:
        import edge_tts  # type: ignore
    except ImportError:
        return False
    tmp_mp3 = out_wav.with_suffix(".tmp.mp3")
    try:
        comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
        await comm.save(str(tmp_mp3))
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_mp3), "-ar", str(SR), "-ac", "1", str(out_wav)],
            check=True,
        )
        return out_wav.exists() and out_wav.stat().st_size > 1000
    except Exception:
        return False
    finally:
        if tmp_mp3.exists():
            tmp_mp3.unlink()


# =============================================================================
# MP3 编码（Mono 48k / Joint-Stereo 56-64k）与声学自检
# =============================================================================

def write_wav_and_encode_mp3(samples: np.ndarray, out_mp3: Path, bitrate: str = "48k", stereo: bool = False) -> dict:
    arr = np.asarray(samples, dtype=np.float32)
    channels = 2 if stereo else 1
    if stereo and arr.ndim == 1:
        arr = np.column_stack([arr, arr])
    pcm16 = np.clip(arr * 32767.0, -32768, 32767).astype(np.int16)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = Path(tf.name)
    try:
        with wave.open(str(tmp_wav), "wb") as wf:
            wf.setnchannels(channels)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm16.tobytes())
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(tmp_wav),
            "-ar", str(SR),
            "-ac", str(channels),
            "-c:a", "libmp3lame",
            "-b:a", bitrate,
            "-write_xing", "0",
        ]
        if stereo:
            cmd.extend(["-joint_stereo", "1"])
        cmd.append(str(out_mp3))
        subprocess.run(cmd, check=True)
    finally:
        if tmp_wav.exists():
            tmp_wav.unlink()

    return inspect_mp3(out_mp3)


def inspect_mp3(mp3_path: Path) -> dict:
    size_bytes = mp3_path.stat().st_size
    probe = json.loads(
        subprocess.check_output(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration:stream=channels,bit_rate",
                "-of", "json", str(mp3_path),
            ],
            text=True,
        )
    )
    duration = float(probe.get("format", {}).get("duration", 0.0) or 0.0)
    channels = int(probe.get("streams", [{}])[0].get("channels", 1) or 1)

    vd = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(mp3_path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    max_vol = -99.0
    mean_vol = -99.0
    for line in vd.stderr.splitlines():
        if "max_volume:" in line:
            max_vol = float(line.split("max_volume:")[1].split("dB")[0].strip())
        elif "mean_volume:" in line:
            mean_vol = float(line.split("mean_volume:")[1].split("dB")[0].strip())

    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp3_path), "-f", "f32le", "-ac", str(channels), "-ar", str(SR), "pipe:1"]
    )
    pcm = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    if channels == 2 and len(pcm) >= 2:
        st = pcm.reshape(-1, 2)
        mono = 0.5 * (st[:, 0] + st[:, 1])
        side = 0.5 * (st[:, 0] - st[:, 1])
        rms_m = float(np.sqrt(np.mean(mono ** 2)) + 1e-12)
        rms_s = float(np.sqrt(np.mean(side ** 2)))
        stereo_width = rms_s / rms_m
    else:
        mono = pcm
        stereo_width = 0.0

    if len(mono) > 0:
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
    else:
        centroid, harsh_db, warmth_db, crest_db = 0.0, -99.0, 0.0, 0.0

    return {
        "file": mp3_path.name,
        "bytes": size_bytes,
        "channels": channels,
        "duration_s": round(duration, 3),
        "max_db": round(max_vol, 2),
        "mean_db": round(mean_vol, 2),
        "centroid_hz": round(centroid, 1),
        "harsh_db": round(harsh_db, 1),
        "warmth_db": round(warmth_db, 1),
        "stereo_width": round(stereo_width, 3),
        "crest_db": round(crest_db, 1),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate v6 AAA clean-room MP3 SFX & mastered Chinese voiceover assets.")
    parser.add_argument(
        "--out-dir",
        default=str(Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"),
        help="Output directory for MP3 files.",
    )
    parser.add_argument(
        "--voice-wav-dir",
        default="",
        help="Optional directory containing pre-generated neural Chinese voice WAV files.",
    )
    parser.add_argument(
        "--existing-voice-dir",
        default="",
        help="Optional directory containing existing neural Chinese voice_*.mp3 files to master with v6 chain.",
    )
    parser.add_argument(
        "--use-edge-tts",
        action="store_true",
        help="Synthesize Chinese voices online via edge-tts if WAV files are not provided.",
    )
    parser.add_argument(
        "--tts-voice",
        default="zh-CN-YunjianNeural",
        help="Edge-TTS neural voice name (e.g. zh-CN-YunjianNeural, zh-CN-YunxiNeural, zh-CN-XiaoxiaoNeural).",
    )
    parser.add_argument("--report-json", default="", help="Optional path to write acoustic audit JSON.")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    voice_wav_dir = Path(args.voice_wav_dir) if args.voice_wav_dir else None
    existing_voice_dir = Path(args.existing_voice_dir) if args.existing_voice_dir else out_dir

    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        print("ERROR: ffmpeg and ffprobe are required.", file=sys.stderr)
        return 1

    tmp_voice_staging = Path(tempfile.mkdtemp(prefix="v6_voices_"))
    try:
        for mp3_name, _, _, _, _, _ in VOICE_SPECS:
            cand = existing_voice_dir / mp3_name
            if cand.exists() and cand.stat().st_size > 800:
                shutil.copy2(cand, tmp_voice_staging / mp3_name)

        results = []

        # 1. 操作层（5 条，Mono 48 kbps）
        ops = [
            ("tap.mp3", synth_tap(), "48k", False, "S01 UI 点击（圆润水滴木珠轻弹）"),
            ("pickup.mp3", synth_pickup(), "48k", False, "S02 拾起方块（480->820Hz 圆润木泡 + 7ms 竹木指触空气共振）"),
            ("place.mp3", synth_place(big=False), "48k", False, "S03 落块标准（软木槌实木落槽 310/490/710Hz 空心木腔共振）"),
            ("place_big.mp3", synth_place(big=True), "48k", False, "S03b 落块大块（实木落槽 + 22ms 柔和双叩回弹）"),
            ("invalid.mp3", synth_invalid(), "48k", False, "S04 放偏回弹（Q 弹柔和橡皮木泡双下弹）"),
        ]
        for fname, pcm, br, st, desc in ops:
            info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate=br, stereo=st)
            info["category"] = "ops"
            info["desc"] = desc
            info["status"] = "READY"
            results.append(info)

        # 2. 核心消除与连击层（9 条，Joint-Stereo 56 kbps）
        for idx, (fname, st_semi, note_name) in enumerate(CLEAR_COMBO_SEMITONES):
            pcm = synth_clear_combo(idx, st_semi)
            info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate="56k", stereo=True)
            info["category"] = "clear"
            info["desc"] = f"S05/S06 连击消除 Combo {idx + 1}（{note_name} 调：毡槌木琴温润基底 + 丝滑水润气泡 + 立体声板式光泽）"
            info["status"] = "READY"
            results.append(info)

        info_multi = write_wav_and_encode_mp3(synth_clear_multi_layer(), out_dir / "clear_multi_layer.mp3", bitrate="56k", stereo=True)
        info_multi["category"] = "clear"
        info_multi["desc"] = "S07 多行/十字同消叠加层（立体声水润气泡绽放 + 丝滑水晶星铃）"
        info_multi["status"] = "READY"
        results.append(info_multi)

        # 3. 宝石与事件层（13 条）
        info_gb = write_wav_and_encode_mp3(synth_gem_break(), out_dir / "gem_break.mp3", bitrate="48k", stereo=False)
        info_gb["category"] = "gem"
        info_gb["desc"] = "S08a 宝石破箱弹出（甜润糖果泡弹 + 柔润水晶双铃）"
        info_gb["status"] = "READY"
        results.append(info_gb)

        for idx, (fname, hz, note_name) in enumerate(GEM_HIT_NOTES):
            pcm = synth_gem_hit(idx, hz)
            info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate="56k", stereo=True)
            info["category"] = "gem"
            info["desc"] = f"S08b 宝石连珠命中 #{idx}（{note_name} 丝滑水晶合唱 + 非等距精灵尘水珠 + 板式光泽）"
            info["status"] = "READY"
            results.append(info)

        events = [
            ("milestone_80.mp3", synth_milestone_80(), "56k", True, "S09 进度80%冲刺（毡槌托底 + 3音丝滑水晶星光铃）"),
            ("all_clear.mp3", synth_all_clear(), "64k", True, "S10 全清棋盘（C4-G4-C5 丝绒毡槌托底 + 魔法水晶竖琴 + 立体声星尘）"),
            ("win.mp3", synth_win(), "64k", True, "S11 关卡胜利（欢快卡林巴气泡瀑布 + C 大九和弦立体声丝绒绽放）"),
            ("tick.mp3", synth_tick(), "48k", False, "S12a 死局倒计时（柔和木质表针滴答）"),
            ("fail.mp3", synth_fail(), "56k", True, "S12b 死局/失败（温润毡槌木琴立体声小叹息）"),
            ("revive.mp3", synth_revive(), "56k", True, "S12c 复活清场（丝滑水润绽放 + 希望水晶星铃上扬）"),
        ]
        for fname, pcm, br, st, desc in events:
            info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate=br, stereo=st)
            info["category"] = "event"
            info["desc"] = desc
            info["status"] = "READY"
            results.append(info)

        # 4. 中文人声播报层（6 条，Joint-Stereo 56 kbps，v6 商业游戏播音母带融合链）
        for mp3_name, wav_name, phrase, rate, pitch, strong_deess in VOICE_SPECS:
            status = "PENDING_HOST_NEURAL_TTS"
            pcm = None

            if voice_wav_dir and (voice_wav_dir / wav_name).exists():
                pcm = master_chinese_voice_v6(voice_wav_dir / wav_name, strong_deess=strong_deess)
                status = "NEURAL_TTS_MASTERED_V6"
            elif args.use_edge_tts:
                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                    tmp_v = Path(tf.name)
                try:
                    ok = asyncio.run(try_edge_tts_to_wav(phrase, tmp_v, rate=rate, pitch=pitch, voice=args.tts_voice))
                    if ok:
                        pcm = master_chinese_voice_v6(tmp_v, strong_deess=strong_deess)
                        status = f"EDGE_TTS_MASTERED_V6({args.tts_voice})"
                finally:
                    if tmp_v.exists():
                        tmp_v.unlink()
            elif (tmp_voice_staging / mp3_name).exists():
                pcm = master_chinese_voice_v6(tmp_voice_staging / mp3_name, strong_deess=strong_deess)
                status = "NEURAL_TTS_MASTERED_V6"

            if pcm is None:
                pcm = np.zeros((int(round(0.10 * SR)), 2), dtype=np.float32)

            info = write_wav_and_encode_mp3(pcm, out_dir / mp3_name, bitrate="56k", stereo=True)
            info["category"] = "voice"
            info["desc"] = f"中文游戏播报「{phrase}」（商业播音 EQ + 去齿音 + 压限 + 同空间立体声板式融合）"
            info["status"] = status
            results.append(info)

        total_bytes = sum(r["bytes"] for r in results)
        print(f"\nGenerated {len(results)} v6 MP3 assets in {out_dir}")
        print(f"Total size: {total_bytes} bytes ({total_bytes / 1024:.1f} KB) [Budget <= 220.0 KB]\n")
        print(f"{'File':<23} {'Ch':>2} {'Bytes':>6} {'Dur':>6} {'Peak':>7} {'Cent':>7} {'Harsh':>7} {'Warm':>6} {'S/M':>6} {'Crest':>6}")
        print("-" * 92)
        for r in results:
            print(
                f"{r['file']:<23} {r['channels']:>2} {r['bytes']:>6} {r['duration_s']:>6.3f} "
                f"{r['max_db']:>7.2f} {r['centroid_hz']:>6.0f}Hz {r['harsh_db']:>6.1f}dB "
                f"{r['warmth_db']:>+5.1f} {r['stereo_width']:>6.3f} {r['crest_db']:>5.1f}"
            )

        if args.report_json:
            Path(args.report_json).write_text(
                json.dumps({"version": "v6", "total_bytes": total_bytes, "assets": results}, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )

        if total_bytes > 220 * 1024:
            print(f"ERROR: Total MP3 size {total_bytes} exceeds 220 KB budget!", file=sys.stderr)
            return 2
        return 0
    finally:
        shutil.rmtree(tmp_voice_staging, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
