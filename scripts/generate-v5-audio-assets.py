#!/usr/bin/env python3
"""
v5 工作室级 100% 净室原创音频资产精制脚本（Python DSP + ffmpeg MP3 编码）
===========================================================================
版权红线：
  - 100% 净室数学物理建模与数字信号处理原创合成，严禁从任何原版录屏裁剪、采样或拷贝音频！
  - 6 条元气中文人声播报支持两种合规神经网络语音来源：
      1) 优先读取预生成的神经网络中文语音 WAV（--voice-wav-dir）；
      2) 或在联网宿主机上自动调用 edge-tts（zh-CN-XiaoyiNeural / zh-CN-XiaoxiaoNeural）合成；
      3) 若离线且无预生成 WAV，严禁使用 espeak 等机械音糊弄，可生成轻柔静音占位并在清单标注 PENDING_HOST_NEURAL_TTS。

声学设计核心（彻底解决 v4 三大根因）：
  - 消灭 1.1s 教堂电风琴长和弦：核心消除 clear_c1..c8 严格控制在 0.38–0.46s，
    采用「水润气泡爆裂扫掠 + 清脆玻璃木琴/钢片琴双连闪击 + 干爽空气光泽」三层黄金配方；
  - 纠正拾起/落块/宝石/通关质感：
    * pickup: ~38ms 俏皮空心气泡/竹木轻弹，零高频金属刺耳峰；
    * place/place_big: ~50–65ms 轻快干脆空心木槽一扣，HPF > 110Hz 零轰头低音底鼓；
    * gem_hit_0..5: 超快闪亮精灵尘/水晶币连珠滚响（"tinkle-tinkle-ding!"）；
    * win: 俏皮气泡卡林巴急速上行瀑布 + 欢快星光收尾，零僵硬 MIDI 教堂钟；
  - 体积控制：全部 30 条 44.1 kHz MP3 总计 <= 240 KB（确保微信小游戏整包 < 400 KB）。
"""

import argparse
import asyncio
import json
import math
import os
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

# 6 级宝石连珠上扬音阶（C6 -> C7）
GEM_HIT_NOTES = [
    ("gem_hit_0.mp3", 1046.50, "C6"),
    ("gem_hit_1.mp3", 1174.66, "D6"),
    ("gem_hit_2.mp3", 1318.51, "E6"),
    ("gem_hit_3.mp3", 1567.98, "G6"),
    ("gem_hit_4.mp3", 1760.00, "A6"),
    ("gem_hit_5.mp3", 2093.00, "C7"),
]

# 6 条元气中文人声播报（采用微软神经网络 zh-CN-YunjianNeural 热血播音腔，贴合原版 Block Blast 充满感染力的男声解说质感）
VOICE_SPECS = [
    ("voice_good.mp3", "v5_voice_good.wav", "漂亮！", "+16%", "+8Hz"),
    ("voice_great.mp3", "v5_voice_great.wav", "太棒了！", "+14%", "+10Hz"),
    ("voice_perfect.mp3", "v5_voice_perfect.wav", "完美！", "+15%", "+10Hz"),
    ("voice_unbelievable.mp3", "v5_voice_unbelievable.wav", "不可思议！", "+16%", "+12Hz"),
    ("voice_allclear.mp3", "v5_voice_allclear.wav", "全清！", "+14%", "+12Hz"),
    ("voice_win.mp3", "v5_voice_win.wav", "过关啦！", "+12%", "+12Hz"),
]


def semi_to_hz(root_hz: float, semitones: float) -> float:
    return root_hz * (2.0 ** (semitones / 12.0))


def _place_add(dst: np.ndarray, src: np.ndarray, delay_sec: float = 0.0) -> None:
    start = int(round(delay_sec * SR))
    if start >= len(dst) or len(src) == 0:
        return
    if start < 0:
        src = src[-start:]
        start = 0
    end = min(len(dst), start + len(src))
    dst[start:end] += src[: end - start]


def butter_filter(x: np.ndarray, btype: str, cutoff, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    if isinstance(cutoff, (tuple, list)):
        wn = [max(1e-4, min(0.99, c / nyq)) for c in cutoff]
    else:
        wn = max(1e-4, min(0.99, cutoff / nyq))
    sos = signal.butter(order, wn, btype=btype, output="sos")
    return signal.sosfilt(sos, x)


def peaking_eq(x: np.ndarray, freq: float, gain_db: float, q: float = 1.0) -> np.ndarray:
    """Biquad peaking EQ filter (RBJ Audio EQ Cookbook)."""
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
    return signal.lfilter(b, a, x)


def high_shelf_eq(x: np.ndarray, freq: float, gain_db: float, slope: float = 0.9) -> np.ndarray:
    """Biquad high-shelf EQ filter."""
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
    return signal.lfilter(b, a, x)


def bubble_chirp(
    f_start: float,
    f_end: float,
    dur: float,
    tau_amp: float,
    tau_pitch: float,
    amp: float = 1.0,
    attack: float = 0.0015,
    harm2: float = 0.08,
) -> np.ndarray:
    """水润气泡/空心木珠扫频原语：指数频率扫掠 + 圆润起音 + 零刺耳谐波。"""
    n = max(16, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    freq = f_end + (f_start - f_end) * np.exp(-t / max(1e-4, tau_pitch))
    phase = TWO_PI * np.cumsum(freq) / SR
    atk = np.minimum(1.0, t / max(1e-4, attack))
    env = atk * np.exp(-t / max(1e-4, tau_amp))
    wave_sig = np.sin(phase)
    if harm2 > 0:
        wave_sig += harm2 * np.sin(2.0 * phase) * np.exp(-t / max(1e-4, tau_amp * 0.45))
    return amp * env * wave_sig


def glass_celesta_note(
    freq: float,
    dur: float,
    tau: float = 0.075,
    amp: float = 0.4,
    brightness: float = 0.7,
    attack: float = 0.0012,
    mallet_click: float = 0.12,
) -> np.ndarray:
    """
    清脆丝滑玻璃木琴 / 钢片琴晶体打击乐原语：
    带极快衰减 2-Op FM 水晶光泽起音（14ms 迅速回归纯净晶莹基音）、紧致衰减、零风琴长延音！
    """
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / max(1e-4, attack))

    # 丝滑 FM 水晶起音光泽（仅在首 14ms 闪亮，不尖锐不呆板）
    mod_idx = (0.42 + 0.35 * brightness) * np.exp(-t / 0.014)
    mod_phase = TWO_PI * (freq * 2.0) * t
    sig = np.sin(TWO_PI * freq * t + mod_idx * np.sin(mod_phase)) * np.exp(-t / tau)

    # 晶莹泛音簇（玻璃/钢片琴特征比例：2.0, 3.004, 4.015）
    if freq * 2.0 < 15000:
        sig += (0.30 * brightness) * np.sin(TWO_PI * (freq * 2.0) * t) * np.exp(-t / (tau * 0.46))
    if freq * 3.004 < 15500:
        sig += (0.15 * brightness) * np.sin(TWO_PI * (freq * 3.004) * t) * np.exp(-t / (tau * 0.26))
    if freq * 4.015 < 16000:
        sig += (0.08 * brightness) * np.sin(TWO_PI * (freq * 4.015) * t) * np.exp(-t / (tau * 0.16))

    # 极短玻璃槌轻触瞬态（提供俏皮晶脆起音）
    if mallet_click > 0:
        f_click = min(7400.0, freq * 2.756)
        sig += mallet_click * np.sin(TWO_PI * f_click * t) * np.exp(-t / 0.0042)

    return amp * atk * sig


def kalimba_marimba_note(
    freq: float,
    dur: float,
    tau: float = 0.085,
    amp: float = 0.45,
    attack: float = 0.0018,
    bubble_accent: float = 0.25,
) -> np.ndarray:
    """Q 弹俏皮卡林巴/木琴音色：温暖弹性基音 + 4x 木琴泛音 + 可选气泡起音弹跳。"""
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / max(1e-4, attack))
    # 微小物理拨片上挑弹性
    pitch_bend = 1.0 + 0.025 * np.exp(-t / 0.008)
    phase = TWO_PI * np.cumsum(freq * pitch_bend) / SR
    sig = np.sin(phase) * np.exp(-t / tau)
    if freq * 2.0 < 12000:
        sig += 0.22 * np.sin(2.0 * phase) * np.exp(-t / (tau * 0.35))
    if freq * 3.98 < 14000:
        sig += 0.14 * np.sin(TWO_PI * (freq * 3.98) * t) * np.exp(-t / (tau * 0.16))
    if bubble_accent > 0:
        b = bubble_chirp(freq * 0.72, freq * 1.35, min(dur, 0.045), tau_amp=0.011, tau_pitch=0.008, amp=bubble_accent, harm2=0.0)
        sig[: len(b)] += b
    return amp * atk * sig


def water_sparkle_burst(dur: float, seed: int, f_lo: float = 2200.0, f_hi: float = 6800.0, tau: float = 0.018, amp: float = 0.16) -> np.ndarray:
    """极洁净窄带水花微闪（确定性伪随机，无粗糙白噪毛刺）。"""
    rng = np.random.default_rng(seed)
    n = max(32, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    bp = butter_filter(noise, "bandpass", (f_lo, f_hi), order=3)
    env = np.minimum(1.0, t / 0.002) * np.exp(-t / tau)
    out = bp * env
    pk = np.max(np.abs(out)) + 1e-9
    return amp * (out / pk)


def tight_room_sheen(x: np.ndarray, wet: float = 0.16) -> np.ndarray:
    """极紧致房间空气感（4 路极短早期反射 12–48ms，严禁长尾大厅混响！）。"""
    taps = [(0.013, 0.42), (0.023, 0.30), (0.035, 0.19), (0.049, 0.11)]
    ref = np.zeros_like(x)
    for d_sec, g in taps:
        shift = int(round(d_sec * SR))
        if shift < len(x):
            ref[shift:] += g * x[:-shift]
    ref = butter_filter(ref, "bandpass", (420.0, 7200.0), order=2)
    return x + wet * ref


def finalize_sfx(
    x: np.ndarray,
    target_db: float = -2.5,
    hpf_hz: float = 90.0,
    lpf_hz: float = 12500.0,
    fade_out_ms: float = 12.0,
    soft_drive: float = 1.12,
) -> np.ndarray:
    """统一母带后处理：高通去次低频浑浊 + 低通柔化极高频 + 温和软限幅 + 精确峰值定标 + 尾端淡出。"""
    y = np.asarray(x, dtype=np.float64)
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
    # 头部 0.8ms 极微淡入防咔哒，尾部平滑淡出
    fi = min(len(y), max(8, int(round(0.0008 * SR))))
    y[:fi] *= np.linspace(0.0, 1.0, fi)
    fo = min(len(y), max(16, int(round(fade_out_ms * 0.001 * SR))))
    y[-fo:] *= np.linspace(1.0, 0.0, fo) ** 1.6
    return np.clip(y, -0.96, 0.96).astype(np.float32)


# =============================================================================
# S01–S12 器乐音效配方（100% 净室原创 Python DSP）
# =============================================================================

def synth_tap() -> np.ndarray:
    """S01 UI 按钮点击：40ms 清脆水润小水滴/圆润木珠轻弹，零拖尾。"""
    dur = 0.042
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, bubble_chirp(620.0, 1220.0, dur, tau_amp=0.009, tau_pitch=0.007, amp=0.68, attack=0.001, harm2=0.06))
    _place_add(buf, glass_celesta_note(1320.0, 0.032, tau=0.007, amp=0.22, brightness=0.5, mallet_click=0.08), 0.001)
    return finalize_sfx(buf, target_db=-4.2, hpf_hz=180.0, lpf_hz=8500.0, fade_out_ms=8.0)


def synth_pickup() -> np.ndarray:
    """S02 拾起方块：38ms 极短俏皮空心气泡/竹木轻弹（"tok/bloop"），零尖锐金属叮！"""
    dur = 0.038
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 主空心气泡/竹木快速微上挑（460 -> 760 Hz）
    _place_add(buf, bubble_chirp(460.0, 760.0, dur, tau_amp=0.009, tau_pitch=0.0075, amp=0.82, attack=0.0012, harm2=0.10))
    # 柔和二次空心木腔共振（920 -> 1120 Hz，衰减极快，绝无高频金属刺耳峰）
    _place_add(buf, bubble_chirp(920.0, 1120.0, 0.026, tau_amp=0.0055, tau_pitch=0.005, amp=0.24, attack=0.0008, harm2=0.0), 0.0005)
    return finalize_sfx(buf, target_db=-3.8, hpf_hz=160.0, lpf_hz=4600.0, fade_out_ms=8.0)


def synth_place(big: bool = False) -> np.ndarray:
    """S03 落块放置：52–65ms 轻快干脆、弹性十足的空心木槽一扣（"pop/thuk"），严格切掉 <110Hz 轰头底鼓！"""
    dur = 0.064 if big else 0.052
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    f0 = 335.0 if big else 365.0
    f1 = 158.0 if big else 178.0
    tau = 0.015 if big else 0.012
    # 空心木槽弹性快扫
    _place_add(buf, bubble_chirp(f0, f1, dur, tau_amp=tau, tau_pitch=0.008, amp=0.80, attack=0.0012, harm2=0.12))
    # 干净短木腔共振（520Hz / 840Hz）
    m1 = 485.0 if big else 525.0
    m2 = 790.0 if big else 855.0
    t = np.arange(int(round(0.038 * SR)), dtype=np.float64) / SR
    wood = (
        0.38 * np.sin(TWO_PI * m1 * t) * np.exp(-t / 0.011)
        + 0.24 * np.sin(TWO_PI * m2 * t) * np.exp(-t / 0.008)
    ) * np.minimum(1.0, t / 0.0012)
    _place_add(buf, wood, 0.0)
    if big:
        # 大块极微回弹小木扣（仍保持轻盈干脆）
        _place_add(buf, bubble_chirp(410.0, 230.0, 0.028, tau_amp=0.007, tau_pitch=0.006, amp=0.22, harm2=0.05), 0.026)
    return finalize_sfx(buf, target_db=-3.0 if big else -3.5, hpf_hz=115.0, lpf_hz=4200.0, fade_out_ms=10.0)


def synth_invalid() -> np.ndarray:
    """S04 放偏回弹：105ms Q 弹柔和橡皮气泡双下弹（"bloop-blup"）。"""
    dur = 0.108
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, bubble_chirp(430.0, 275.0, 0.056, tau_amp=0.015, tau_pitch=0.014, amp=0.72, harm2=0.08), 0.0)
    _place_add(buf, bubble_chirp(315.0, 205.0, 0.058, tau_amp=0.016, tau_pitch=0.015, amp=0.58, harm2=0.06), 0.044)
    return finalize_sfx(buf, target_db=-4.0, hpf_hz=120.0, lpf_hz=3600.0, fade_out_ms=12.0)


def synth_clear_combo(combo_idx: int, semitone: int) -> np.ndarray:
    """
    S05/S06 核心消除与连击（clear_c1..c8，重中之重！）：
    严格紧凑 0.39–0.46s，彻底零电风琴长音、零大厅长混响！
    三层黄金配方：
      1) 水润气泡爆裂扫掠（0–85ms）：4–5 颗错峰快速上扬水珠气泡 + 洁净窄带水花微闪；
      2) 清脆玻璃木琴/钢片琴双连闪击（6–220ms）：紧凑短促大三+高八度亮晶晶微琶音（tau=52–95ms）；
      3) 干爽空气光泽（180–440ms）：轻盈高频星光微闪 + 极紧致早期反射空气感。
    """
    brightness = combo_idx / 7.0  # 0.0 -> 1.0
    dur = 0.39 + 0.07 * brightness  # 0.39s .. 0.46s
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 基准音高位于清亮轻盈的 C5（523.25Hz）起沿半音阶攀升（绝非闷重低八度电风琴）
    root_hi = semi_to_hz(C4_HZ * 2.0, semitone)  # C5 -> G#5
    root_mid = root_hi * 0.5                     # C4 -> G#4（仅作极短瞬态弹跳支撑）

    # --- Layer 1: 水润气泡爆裂扫掠（0–85ms）---
    # 1a. 轻快弹性起音小爆点（严禁轰头重低音）
    _place_add(buf, bubble_chirp(root_mid * 1.45, root_mid * 0.72, 0.048, tau_amp=0.012, tau_pitch=0.009, amp=0.28, harm2=0.05), 0.0)

    # 1b. 4–5 颗高频错峰水润气泡上扬（"bloop-pop-blup!"）
    bubble_schedule = [
        (0.000, 0.65, 1.85, 0.011, 0.36),
        (0.011, 0.85, 2.25, 0.012, 0.32),
        (0.024, 1.05, 2.70, 0.012, 0.28),
        (0.039, 1.25, 3.15, 0.013, 0.24),
        (0.056, 1.45, 3.55, 0.013, 0.18 + 0.08 * brightness),
    ]
    for d_sec, m0, m1, tau_b, a_b in bubble_schedule:
        f_s = min(3800.0, root_hi * m0)
        f_e = min(5600.0, root_hi * m1)
        _place_add(buf, bubble_chirp(f_s, f_e, 0.055, tau_amp=tau_b, tau_pitch=tau_b * 0.8, amp=a_b, attack=0.001, harm2=0.04), d_sec)

    # 1c. 洁净窄带水花微闪
    _place_add(buf, water_sparkle_burst(0.075, seed=500 + combo_idx, f_lo=2400.0, f_hi=6800.0, tau=0.016, amp=0.14 + 0.04 * brightness), 0.004)

    # --- Layer 2: 清脆玻璃木琴/钢片琴双连闪击（6–220ms）---
    # 极速 18ms 错峰亮晶晶上行微琶音（根音 -> 大三度 -> 纯五度 -> 高八度）
    arp_intervals = [0, 4, 7, 12]
    if combo_idx >= 3:
        arp_intervals.append(16)  # 高连击加入高八度大三度璀璨星芒
    if combo_idx >= 5:
        arp_intervals.append(19)  # 顶级连击加入高八度纯五度极光闪耀

    stagger = 0.018 - 0.002 * brightness
    for i, st_off in enumerate(arp_intervals):
        note_hz = semi_to_hz(root_hi, st_off)
        if note_hz > 6200.0:
            continue
        delay = 0.008 + i * stagger
        # 紧致快速衰减（tau 55–92ms），彻底告别电风琴长和弦！
        note_tau = (0.068 + 0.012 * (i == len(arp_intervals) - 1)) * (1.0 + 0.12 * brightness)
        note_amp = (0.42 if i == 0 else (0.34 if i <= 2 else 0.24)) * (0.94 ** max(0, i - 2))
        _place_add(
            buf,
            glass_celesta_note(
                note_hz,
                dur=dur - delay,
                tau=note_tau,
                amp=note_amp,
                brightness=0.72 + 0.25 * brightness,
                mallet_click=0.14 if i < 2 else 0.08,
            ),
            delay,
        )

    # 极短俏皮卡林巴中音轻点（仅 42ms 弹性，赋予立体糖果质感而不沉闷）
    _place_add(
        buf,
        kalimba_marimba_note(root_mid, dur=0.14, tau=0.038, amp=0.22, bubble_accent=0.15),
        0.005,
    )

    # --- Layer 3: 干爽空气光泽与高频微星光（160–420ms）---
    sparkle_notes = [semi_to_hz(root_hi, 24), semi_to_hz(root_hi, 28)]
    for k, sf in enumerate(sparkle_notes):
        while sf > 6400.0:
            sf *= 0.5
        sd = 0.115 + k * 0.048
        _place_add(
            buf,
            glass_celesta_note(sf, dur=max(0.08, dur - sd), tau=0.042, amp=0.09 + 0.04 * brightness, brightness=0.9, mallet_click=0.05),
            sd,
        )

    buf = tight_room_sheen(buf, wet=0.16 + 0.04 * brightness)
    buf = high_shelf_eq(buf, freq=3200.0, gain_db=2.2 + 1.0 * brightness)
    return finalize_sfx(buf, target_db=-2.2, hpf_hz=140.0, lpf_hz=12500.0, fade_out_ms=22.0)


def synth_clear_multi_layer() -> np.ndarray:
    """S07 多行/十字同消叠加层：460ms 双倍清脆水花爆散 + 璀璨上行 4 音星铃（C6→E6→G6→C7）。"""
    dur = 0.46
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 双倍密度水润气泡烟花爆开
    for i in range(6):
        d = i * 0.014
        f0 = 880.0 + i * 210.0
        f1 = min(6200.0, f0 * 2.35)
        _place_add(buf, bubble_chirp(f0, f1, 0.052, tau_amp=0.012, tau_pitch=0.009, amp=0.30 * (0.94 ** i), harm2=0.05), d)

    _place_add(buf, water_sparkle_burst(0.11, seed=707, f_lo=2800.0, f_hi=7800.0, tau=0.022, amp=0.22), 0.005)

    # 高音区 4 音极速晶莹上行小星铃（C6 -> E6 -> G6 -> C7）
    star_notes = [1046.50, 1318.51, 1567.98, 2093.00]
    for i, f in enumerate(star_notes):
        d = 0.032 + i * 0.024
        _place_add(
            buf,
            glass_celesta_note(f, dur=dur - d, tau=0.078 + 0.015 * (i == 3), amp=0.34, brightness=0.95, mallet_click=0.12),
            d,
        )

    buf = tight_room_sheen(buf, wet=0.18)
    buf = high_shelf_eq(buf, freq=3600.0, gain_db=2.8)
    return finalize_sfx(buf, target_db=-2.6, hpf_hz=240.0, lpf_hz=13000.0, fade_out_ms=25.0)


def synth_gem_break() -> np.ndarray:
    """S08a 宝石破箱弹出：110ms 俏皮糖果盒脆弹 + 水珠上挑。"""
    dur = 0.112
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    _place_add(buf, bubble_chirp(560.0, 1380.0, 0.052, tau_amp=0.013, tau_pitch=0.010, amp=0.68, harm2=0.08), 0.0)
    _place_add(buf, glass_celesta_note(1760.0, 0.085, tau=0.022, amp=0.36, brightness=0.85, mallet_click=0.16), 0.008)
    _place_add(buf, glass_celesta_note(2637.02, 0.075, tau=0.018, amp=0.24, brightness=0.9, mallet_click=0.10), 0.022)
    return finalize_sfx(buf, target_db=-3.0, hpf_hz=220.0, lpf_hz=12000.0, fade_out_ms=14.0)


def synth_gem_hit(idx: int, freq: float) -> np.ndarray:
    """S08b 宝石收集命中：250ms 超快闪亮精灵尘/水晶币连珠滚响（"brrr-tinkle-tinkle-DING!"）。"""
    dur = 0.255
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 4 颗极速 15ms 错峰精灵尘水晶滚音前奏（灵动闪耀、彻底告别呆板单敲）
    trill_mults = [1.25, 1.50, 1.875, 2.0]
    for k, mult in enumerate(trill_mults):
        f_t = min(7200.0, freq * mult)
        d_t = k * 0.015
        _place_add(
            buf,
            glass_celesta_note(f_t, 0.072, tau=0.018 + 0.003 * k, amp=0.22 + 0.03 * k, brightness=0.98, mallet_click=0.11),
            d_t,
        )

    # 轻盈水珠气泡上挑 + 晶莹水晶币/钢片琴清脆主响（"-DING!"）
    _place_add(buf, bubble_chirp(freq * 0.68, freq * 1.38, 0.048, tau_amp=0.011, tau_pitch=0.008, amp=0.28, harm2=0.04), 0.042)
    _place_add(buf, glass_celesta_note(freq, dur - 0.052, tau=0.062, amp=0.52, brightness=0.94, mallet_click=0.14), 0.052)
    _place_add(buf, glass_celesta_note(min(7400.0, freq * 1.5), dur - 0.064, tau=0.048, amp=0.26, brightness=0.98, mallet_click=0.07), 0.064)
    _place_add(buf, glass_celesta_note(min(7800.0, freq * 2.0), dur - 0.076, tau=0.042, amp=0.22, brightness=1.0, mallet_click=0.05), 0.076)
    _place_add(buf, water_sparkle_burst(0.065, seed=820 + idx, f_lo=3200.0, f_hi=8200.0, tau=0.015, amp=0.12), 0.048)

    buf = tight_room_sheen(buf, wet=0.18)
    buf = high_shelf_eq(buf, freq=3600.0, gain_db=2.2)
    return finalize_sfx(buf, target_db=-2.6, hpf_hz=280.0, lpf_hz=13500.0, fade_out_ms=20.0)


def synth_milestone_80() -> np.ndarray:
    """S09 进度 80% 冲刺：420ms 活泼清脆 3 音星光冲刺铃响（"ding-di-DING!" F5→A5→C6）。"""
    dur = 0.42
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    seq = [
        (0.000, 698.46, 0.068, 0.36),   # F5
        (0.068, 880.00, 0.068, 0.40),   # A5
        (0.136, 1046.50, 0.095, 0.50),  # C6
        (0.156, 1396.91, 0.085, 0.30),  # F6 星光闪动
        (0.205, 2093.00, 0.065, 0.16),  # C7 尾星光
    ]
    for d, f, tau, a in seq:
        _place_add(buf, glass_celesta_note(f, dur - d, tau=tau, amp=a, brightness=0.92, mallet_click=0.13), d)
    _place_add(buf, bubble_chirp(780.0, 1850.0, 0.050, tau_amp=0.011, tau_pitch=0.009, amp=0.25, harm2=0.04), 0.132)
    buf = tight_room_sheen(buf, wet=0.18)
    return finalize_sfx(buf, target_db=-2.4, hpf_hz=180.0, lpf_hz=13000.0, fade_out_ms=22.0)


def synth_all_clear() -> np.ndarray:
    """S10 全清棋盘：880ms 璀璨魔法竖琴/钢片琴高速上行扫弦直冲 C7 + 梦幻星尘水润烟花爆开！"""
    dur = 0.88
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 10 音高速 32ms 间隔魔幻竖琴/钢片琴上行华彩直冲 C7
    arp = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51, 1567.98, 2093.00]
    for i, f in enumerate(arp):
        d = 0.008 + i * 0.032
        is_peak = i >= 8
        _place_add(
            buf,
            glass_celesta_note(
                f,
                dur=dur - d,
                tau=0.145 if is_peak else 0.088,
                amp=0.26 + 0.022 * i,
                brightness=0.82 + 0.02 * i,
                mallet_click=0.12,
            ),
            d,
        )
        # 每两音配一颗俏皮水珠气泡弹跳
        if i % 2 == 0:
            _place_add(buf, bubble_chirp(f * 0.7, min(5800.0, f * 1.6), 0.048, tau_amp=0.011, tau_pitch=0.009, amp=0.18, harm2=0.03), d)

    # 高潮梦幻星尘烟花爆开（310ms 处）
    _place_add(buf, water_sparkle_burst(0.18, seed=1010, f_lo=2600.0, f_hi=8200.0, tau=0.036, amp=0.22), 0.29)
    rng = np.random.default_rng(1011)
    for k in range(8):
        sd = 0.30 + k * 0.038 + float(rng.uniform(0.0, 0.012))
        sf = float(rng.choice([2093.00, 2637.02, 3135.96, 3520.00, 4186.01]))
        _place_add(buf, glass_celesta_note(sf, dur=max(0.08, dur - sd), tau=0.055, amp=0.11, brightness=1.0, mallet_click=0.06), sd)

    buf = tight_room_sheen(buf, wet=0.22)
    buf = high_shelf_eq(buf, freq=3400.0, gain_db=2.5)
    return finalize_sfx(buf, target_db=-2.3, hpf_hz=150.0, lpf_hz=13500.0, fade_out_ms=35.0)


def synth_win() -> np.ndarray:
    """S11 通关胜利：1.25s 俏皮气泡感卡林巴/木琴急速上行瀑布（"bloop-bloop-bloop-DING!"）+ 欢快星光收尾！"""
    dur = 1.26
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 第一段（0–380ms）：俏皮气泡感卡林巴急速欢跃上行瀑布（C5 -> D5 -> E5 -> G5 -> A5 -> C6）
    waterfall = [
        (0.000, 523.25),  # C5
        (0.058, 587.33),  # D5
        (0.116, 659.25),  # E5
        (0.174, 783.99),  # G5
        (0.232, 880.00),  # A5
        (0.295, 1046.50), # C6
    ]
    for i, (d, f) in enumerate(waterfall):
        _place_add(buf, kalimba_marimba_note(f, dur=0.28, tau=0.075, amp=0.40 + 0.02 * i, bubble_accent=0.30), d)
        _place_add(buf, glass_celesta_note(f * 2.0, dur=0.20, tau=0.048, amp=0.18, brightness=0.9, mallet_click=0.08), d + 0.006)

    # 第二段（370ms）：欢快明亮大调星光欢呼定音（C5+E5+G5+C6+E6+G6 晶莹绽放，轻盈不沉重）
    chord_hit = [
        (0.370, 523.25, 0.22, 0.30),
        (0.382, 659.25, 0.22, 0.28),
        (0.394, 783.99, 0.23, 0.28),
        (0.408, 1046.50, 0.26, 0.36),
        (0.424, 1318.51, 0.24, 0.26),
        (0.442, 1567.98, 0.22, 0.22),
        (0.464, 2093.00, 0.24, 0.20),
    ]
    for d, f, tau, a in chord_hit:
        _place_add(buf, glass_celesta_note(f, dur=dur - d, tau=tau, amp=a, brightness=0.95, mallet_click=0.11), d)

    # 欢庆水润气泡与彩带星光闪烁
    _place_add(buf, water_sparkle_burst(0.20, seed=1111, f_lo=2600.0, f_hi=8000.0, tau=0.042, amp=0.18), 0.375)
    rng = np.random.default_rng(1112)
    for k in range(10):
        sd = 0.44 + k * 0.052 + float(rng.uniform(0.0, 0.015))
        if sd >= dur - 0.12:
            break
        sf = float(rng.choice([1567.98, 2093.00, 2637.02, 3135.96, 4186.01]))
        _place_add(buf, glass_celesta_note(sf, dur=dur - sd, tau=0.060, amp=0.095, brightness=1.0, mallet_click=0.05), sd)

    buf = tight_room_sheen(buf, wet=0.22)
    buf = high_shelf_eq(buf, freq=3200.0, gain_db=2.2)
    return finalize_sfx(buf, target_db=-1.8, hpf_hz=150.0, lpf_hz=13500.0, fade_out_ms=45.0)


def synth_tick() -> np.ndarray:
    """S12a 死局倒计时滴答：45ms 清脆木质表针滴答。"""
    dur = 0.045
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    t = np.arange(len(buf), dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.0008)
    wood = (
        0.72 * np.sin(TWO_PI * 1180.0 * t) * np.exp(-t / 0.0065)
        + 0.42 * np.sin(TWO_PI * 2360.0 * t) * np.exp(-t / 0.0040)
        + 0.20 * np.sin(TWO_PI * 3540.0 * t) * np.exp(-t / 0.0025)
    )
    buf += atk * wood
    return finalize_sfx(buf, target_db=-4.2, hpf_hz=320.0, lpf_hz=9000.0, fade_out_ms=8.0)


def synth_fail() -> np.ndarray:
    """S12b 死局/失败：520ms 轻柔俏皮木琴小叹息（温和不压抑）。"""
    dur = 0.52
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    notes = [
        (0.000, 659.25, 0.095, 0.44),  # E5
        (0.125, 587.33, 0.095, 0.40),  # D5
        (0.250, 523.25, 0.130, 0.36),  # C5
    ]
    for d, f, tau, a in notes:
        _place_add(buf, kalimba_marimba_note(f, dur=dur - d, tau=tau, amp=a, bubble_accent=0.10), d)
    # 尾音极轻柔向下小气泡叹息
    _place_add(buf, bubble_chirp(480.0, 340.0, 0.14, tau_amp=0.045, tau_pitch=0.040, amp=0.20, harm2=0.04), 0.255)
    buf = tight_room_sheen(buf, wet=0.14)
    return finalize_sfx(buf, target_db=-3.2, hpf_hz=140.0, lpf_hz=7200.0, fade_out_ms=28.0)


def synth_revive() -> np.ndarray:
    """S12c 复活清场：650ms 爽脆水润清场爆裂 + 希望星铃上扬。"""
    dur = 0.65
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 爽脆水润爆破清场（0–120ms）
    for i in range(6):
        d = i * 0.014
        _place_add(buf, bubble_chirp(420.0 + i * 190.0, 1250.0 + i * 380.0, 0.06, tau_amp=0.013, tau_pitch=0.010, amp=0.32, harm2=0.06), d)
    _place_add(buf, water_sparkle_burst(0.12, seed=1212, f_lo=2200.0, f_hi=7600.0, tau=0.024, amp=0.22), 0.006)
    # 希望上行闪铃（C5 -> E5 -> G5 -> C6 -> E6）
    hope = [(0.090, 523.25), (0.142, 659.25), (0.194, 783.99), (0.248, 1046.50), (0.308, 1318.51)]
    for i, (d, f) in enumerate(hope):
        _place_add(buf, glass_celesta_note(f, dur=dur - d, tau=0.115 if i >= 3 else 0.075, amp=0.36, brightness=0.95, mallet_click=0.12), d)
    buf = tight_room_sheen(buf, wet=0.20)
    return finalize_sfx(buf, target_db=-2.0, hpf_hz=140.0, lpf_hz=13000.0, fade_out_ms=28.0)


# =============================================================================
# 中文人声播报处理（真实神经网络中文语音 + 广播明亮 EQ + 轻压缩）
# =============================================================================

def read_wav_mono(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        fr = wf.getframerate()
        frames = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float64) / 32768.0
    elif sw == 4:
        data = np.frombuffer(frames, dtype=np.int32).astype(np.float64) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {sw}")
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    return data, fr


def process_neural_voice_wav(wav_path: Path) -> np.ndarray:
    """将神经网络中文语音 WAV 处理为游戏级元气清亮播报：去静音、44.1kHz 重采样、明亮广播 EQ、轻压缩。"""
    y, src_sr = read_wav_mono(wav_path)
    if src_sr != SR:
        gcd = math.gcd(src_sr, SR)
        y = signal.resample_poly(y, SR // gcd, src_sr // gcd)

    # 去除首尾静音（保留 12ms 前导与 65ms 尾韵，绝不切断字尾！）
    abs_y = np.abs(y)
    peak = float(np.max(abs_y)) + 1e-9
    thresh = peak * 0.014
    idx = np.where(abs_y > thresh)[0]
    if len(idx) > 0:
        s0 = max(0, int(idx[0]) - int(0.012 * SR))
        s1 = min(len(y), int(idx[-1]) + int(0.065 * SR))
        y = y[s0:s1]

    # 广播级明亮游戏解说人声 EQ：高通 105Hz 去闷糊 + 3.0kHz 清晰度 +3.0dB + 7.5kHz 空气光泽 +2.0dB
    y = butter_filter(y, "highpass", 105.0, order=2)
    y = peaking_eq(y, freq=3000.0, gain_db=3.0, q=1.15)
    y = high_shelf_eq(y, freq=7500.0, gain_db=2.0, slope=0.9)

    # 轻柔动态压缩（软膝压限，提升语音饱满度与响度一致性）
    pk = float(np.max(np.abs(y))) + 1e-9
    y = y / pk
    y = np.tanh(y * 1.48) / math.tanh(1.48)

    return finalize_sfx(y, target_db=-2.0, hpf_hz=100.0, lpf_hz=13500.0, fade_out_ms=22.0, soft_drive=1.0)


async def try_edge_tts_to_wav(text: str, out_wav: Path, rate: str, pitch: str, voice: str = "zh-CN-YunjianNeural") -> bool:
    """宿主机联网可选入口：调用 edge-tts 合成元气神经网络中文语音。"""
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


def write_wav_and_encode_mp3(samples: np.ndarray, out_mp3: Path, bitrate: str = "48k") -> dict:
    """将 float32 单声道 PCM 写入临时 WAV 并通过 ffmpeg 编码为 44.1 kHz MP3。"""
    pcm16 = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = Path(tf.name)
    try:
        with wave.open(str(tmp_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm16.tobytes())
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(tmp_wav),
                "-ar",
                str(SR),
                "-ac",
                "1",
                "-c:a",
                "libmp3lame",
                "-b:a",
                bitrate,
                "-write_xing",
                "0",
                str(out_mp3),
            ],
            check=True,
        )
    finally:
        if tmp_wav.exists():
            tmp_wav.unlink()

    return inspect_mp3(out_mp3)


def inspect_mp3(mp3_path: Path) -> dict:
    """声学自检：用 ffprobe + ffmpeg volumedetect + Python FFT 核查时长、字节数、峰值 dB 与频谱重心。"""
    size_bytes = mp3_path.stat().st_size
    dur_str = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(mp3_path),
        ],
        text=True,
    ).strip()
    duration = float(dur_str) if dur_str else 0.0

    # volumedetect
    vd = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(mp3_path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    max_vol = -99.0
    mean_vol = -99.0
    for line in vd.stderr.splitlines():
        if "max_volume:" in line:
            max_vol = float(line.split("max_volume:")[1].split("dB")[0].strip())
        elif "mean_volume:" in line:
            mean_vol = float(line.split("mean_volume:")[1].split("dB")[0].strip())

    # 解码计算频谱重心（确认清亮活泼而非沉闷低频电风琴）
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp3_path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"]
    )
    y = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    if len(y) > 0:
        spec = np.abs(np.fft.rfft(y))
        freqs = np.fft.rfftfreq(len(y), 1.0 / SR)
        centroid = float(np.sum(freqs * spec) / (np.sum(spec) + 1e-12))
    else:
        centroid = 0.0

    return {
        "file": mp3_path.name,
        "bytes": size_bytes,
        "duration_s": round(duration, 3),
        "max_db": round(max_vol, 2),
        "mean_db": round(mean_vol, 2),
        "centroid_hz": round(centroid, 1),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate v5 clean-room MP3 SFX & Chinese voiceover assets.")
    parser.add_argument(
        "--out-dir",
        default=str(Path(__file__).resolve().parent.parent / "wechat-minigame" / "assets" / "sfx"),
        help="Output directory for MP3 files.",
    )
    parser.add_argument(
        "--voice-wav-dir",
        default="",
        help="Optional directory containing pre-generated neural Chinese voice WAV files (v5_voice_*.wav).",
    )
    parser.add_argument(
        "--use-edge-tts",
        action="store_true",
        help="Attempt to synthesize Chinese voices online via edge-tts if WAV files are not provided.",
    )
    parser.add_argument("--report-json", default="", help="Optional path to write acoustic audit JSON.")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    voice_wav_dir = Path(args.voice_wav_dir) if args.voice_wav_dir else None

    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        print("ERROR: ffmpeg and ffprobe are required.", file=sys.stderr)
        return 1

    results = []

    # 1. 操作层（5 条）
    ops = [
        ("tap.mp3", synth_tap(), "48k", "S01 UI 点击（水润小水滴+圆润木珠）"),
        ("pickup.mp3", synth_pickup(), "48k", "S02 拾起方块（空心气泡/竹木轻弹，零金属刺耳）"),
        ("place.mp3", synth_place(big=False), "48k", "S03 落块标准（轻快空心木槽一扣，切掉<115Hz低频）"),
        ("place_big.mp3", synth_place(big=True), "48k", "S03b 落块大块（微厚实空心木扣+轻回弹）"),
        ("invalid.mp3", synth_invalid(), "48k", "S04 放偏回弹（Q弹橡皮气泡双下弹）"),
    ]
    for fname, pcm, br, desc in ops:
        info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate=br)
        info["category"] = "ops"
        info["desc"] = desc
        info["status"] = "READY"
        results.append(info)

    # 2. 核心消除与连击层（9 条）
    for idx, (fname, st, note_name) in enumerate(CLEAR_COMBO_SEMITONES):
        pcm = synth_clear_combo(idx, st)
        info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate="56k")
        info["category"] = "clear"
        info["desc"] = f"S05/S06 连击消除 Combo {idx + 1}（{note_name} 调：水润气泡爆裂+玻璃木琴双连闪击）"
        info["status"] = "READY"
        results.append(info)

    info_multi = write_wav_and_encode_mp3(synth_clear_multi_layer(), out_dir / "clear_multi_layer.mp3", bitrate="56k")
    info_multi["category"] = "clear"
    info_multi["desc"] = "S07 多行/十字同消叠加层（双倍水花爆散+4音星铃上行）"
    info_multi["status"] = "READY"
    results.append(info_multi)

    # 3. 宝石与事件层（10 条）
    info_gb = write_wav_and_encode_mp3(synth_gem_break(), out_dir / "gem_break.mp3", bitrate="48k")
    info_gb["category"] = "gem"
    info_gb["desc"] = "S08a 宝石破箱弹出（糖果盒脆弹+水晶微闪）"
    info_gb["status"] = "READY"
    results.append(info_gb)

    for idx, (fname, hz, note_name) in enumerate(GEM_HIT_NOTES):
        pcm = synth_gem_hit(idx, hz)
        info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate="48k")
        info["category"] = "gem"
        info["desc"] = f"S08b 宝石连珠命中 #{idx}（{note_name} 精灵尘水晶连珠滚响）"
        info["status"] = "READY"
        results.append(info)

    events = [
        ("milestone_80.mp3", synth_milestone_80(), "56k", "S09 进度80%冲刺（3音星光冲刺铃 F5→A5→C6）"),
        ("all_clear.mp3", synth_all_clear(), "56k", "S10 全清棋盘（10音魔幻钢片琴上行华彩+星尘烟花）"),
        ("win.mp3", synth_win(), "56k", "S11 关卡胜利（俏皮气泡卡林巴瀑布+星光欢呼）"),
        ("tick.mp3", synth_tick(), "48k", "S12a 死局倒计时（清脆木质表针滴答）"),
        ("fail.mp3", synth_fail(), "48k", "S12b 死局/失败（轻柔俏皮木琴小叹息）"),
        ("revive.mp3", synth_revive(), "56k", "S12c 复活清场（爽脆水润清场爆裂+希望星铃）"),
    ]
    for fname, pcm, br, desc in events:
        info = write_wav_and_encode_mp3(pcm, out_dir / fname, bitrate=br)
        info["category"] = "event"
        info["desc"] = desc
        info["status"] = "READY"
        results.append(info)

    # 4. 中文人声播报层（6 条）
    for mp3_name, wav_name, phrase, rate, pitch in VOICE_SPECS:
        status = "PENDING_HOST_NEURAL_TTS"
        pcm = None

        if voice_wav_dir and (voice_wav_dir / wav_name).exists():
            pcm = process_neural_voice_wav(voice_wav_dir / wav_name)
            status = "NEURAL_TTS_READY"
        elif args.use_edge_tts:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                tmp_v = Path(tf.name)
            try:
                ok = asyncio.run(try_edge_tts_to_wav(phrase, tmp_v, rate=rate, pitch=pitch))
                if ok:
                    pcm = process_neural_voice_wav(tmp_v)
                    status = "NEURAL_TTS_READY"
            finally:
                if tmp_v.exists():
                    tmp_v.unlink()

        if pcm is None:
            # 严禁使用机械音 espeak 糊弄！若无真实神经网络语音则输出极短干净占位并如实标记
            pcm = np.zeros(int(round(0.10 * SR)), dtype=np.float32)

        info = write_wav_and_encode_mp3(pcm, out_dir / mp3_name, bitrate="48k")
        info["category"] = "voice"
        info["desc"] = f"中文元气人声播报「{phrase}」"
        info["status"] = status
        results.append(info)

    total_bytes = sum(r["bytes"] for r in results)
    print(f"\nGenerated {len(results)} MP3 assets in {out_dir}")
    print(f"Total size: {total_bytes} bytes ({total_bytes / 1024:.1f} KB) [Budget <= 240.0 KB]\n")
    print(f"{'File':<24} {'Bytes':>7} {'Dur(s)':>7} {'Peak(dB)':>9} {'Centroid':>9}  {'Status'}")
    print("-" * 78)
    for r in results:
        print(
            f"{r['file']:<24} {r['bytes']:>7} {r['duration_s']:>7.3f} {r['max_db']:>9.2f} {r['centroid_hz']:>8.1f}Hz  {r['status']}"
        )

    if args.report_json:
        Path(args.report_json).write_text(
            json.dumps({"total_bytes": total_bytes, "assets": results}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    if total_bytes > 240 * 1024:
        print(f"ERROR: Total MP3 size {total_bytes} exceeds 240 KB budget!", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
