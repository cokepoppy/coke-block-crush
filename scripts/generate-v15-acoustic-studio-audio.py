#!/usr/bin/env python3
"""
Item #54 — 100% Legal Real Acoustic Studio Instrument SFX Generator (v1.5, Round 2 Refined)
===========================================================================================
Zero Python sin()/noise oscillator synthesis. Zero copyrighted game slices.

Pipeline:
  1. Composes 27 original, warm, tactile puzzle SFX scores using genuine
     studio-recorded multi-sampled acoustic instruments from the MIT-licensed
     `MuseScore_General.sf2` SoundFont (Frank Wen / Michael Cowgill /
     S. Christian Collins / Ethan Winer, MIT License; graceful fallback to
     macOS CoreAudio `gs_instruments.dls` if SF2 is absent):
       - Rosewood Marimba (GM 12)
       - Concert Orchestral Harp (GM 46)
       - African Kalimba (GM 108)
       - Acoustic Woodblock (GM 115) & GM Percussion Woodblocks/Bongo
       - Nylon Classical Guitar (GM 24)
  2. Renders all 27 tracks offline at 44.1 kHz 32-bit float stereo via native
     macOS CoreAudio `AVAudioEngine` + `AVAudioUnitSampler` + `AVAudioUnitReverb`
     (`scripts/acoustic_studio_renderer.swift`).
  3. Round 2 Dual-Device Ear-Audit Refinements (Full-Band + Phone Micro-Speaker EQ):
       - pickup: tightened 17ms->11ms rising wood scoop (D5->G5) for one seamless fingertip lift
       - place & place_big: raised Marimba wood-cavity body (A3->D4, G3->C4) + crisper Woodblock
         so tactile wooden "TOK!" stays 100% present even through 320Hz phone speaker highpass
         with drastically reduced <260Hz energy (zero duang)
       - clear_c1..c8: tighter 16ms->14ms silky Marimba+Harp ripple, richer Harp shimmer on C1-C3,
         gently tamed top octave velocity on C6-C8 so every step climbs smoothly without glare
       - clear_multi_layer: silky 5.2kHz ceiling & balanced top glissando (<1.8% in 2.8-6.5kHz)
       - gem_break: snappier 16ms Kalimba+Harp upward pop
       - tick: pure warm Woodblock without sharp claves high-mid spike (<1.2% in 2.8-6.5kHz)
  4. Masters & encodes all 27 tracks to WeChat-safe bare-frame CBR 64 kbps
     44.1 kHz Joint-Stereo MP3 (`0xFF 0xFB`, zero ID3v2, zero Xing/Info).
  5. Never touches the 6 locked Chinese announcer voice MP3s (`voice_*.mp3`).
"""

import cmath
import json
import math
import shutil
import struct
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT / "wechat-minigame" / "assets" / "sfx"
SWIFT_SRC = ROOT / "scripts" / "acoustic_studio_renderer.swift"
SF_CACHE_DIR = Path("/tmp/v15-soundfonts")
RENDERER_BIN = SF_CACHE_DIR / "acoustic_studio_renderer"
MUSESCORE_SF2 = SF_CACHE_DIR / "MuseScore_General.sf2"
MACOS_DLS = Path("/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
WORK_DIR = Path("/tmp/v15-acoustic-studio")

# GM Program Numbers (0-indexed)
GM_MARIMBA = 12
GM_NYLON_GTR = 24
GM_HARP = 46
GM_KALIMBA = 108
GM_WOODBLOCK = 115

# GM Percussion MIDI notes (Channel 10 / Percussion Bank)
PERC_LO_BONGO = 61
PERC_HI_WOOD = 76
PERC_LO_WOOD = 77

# 8-Step Major Scale Combo Staircase: C5 -> D5 -> E5 -> F5 -> G5 -> A5 -> B5 -> C6
COMBO_ROOTS = [72, 74, 76, 77, 79, 81, 83, 84]

# 6-Step Ascending Warm Gem Scale: C5 -> D5 -> E5 -> G5 -> A5 -> C6
GEM_NOTES = [72, 74, 76, 79, 81, 84]


def note(midi: int, vel: int, start_sec: float, dur_sec: float) -> dict:
    return {
        "midi": int(max(24, min(108, midi))),
        "vel": int(max(1, min(127, vel))),
        "startSec": round(float(start_sec), 5),
        "durSec": round(float(dur_sec), 5),
    }


def build_score() -> tuple[dict, dict]:
    tracks = []
    master = {}

    # 1. tap.mp3 — Crisp, gentle acoustic woodblock UI touch (~95ms)
    tracks.append({
        "name": "tap",
        "durationSec": 0.14,
        "reverbWet": 5.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.95,
                "pan": 0.0,
                "lowpassHz": 4200,
                "notes": [note(76, 76, 0.0, 0.08)],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.40,
                "pan": 0.0,
                "lowpassHz": 2500,
                "notes": [note(76, 54, 0.0, 0.08)],
            },
        ],
    })
    master["tap"] = dict(target_peak_db=-5.2, hpf_hz=115, lpf_hz=4400, warm_gain_db=1.0, glare_cut_db=-3.4, fade_out_ms=22, trim_sec=0.095)

    # 2. pickup.mp3 — Seamless nimble rising wooden tile scoop (Round 2: 11ms tight lift D5->G5)
    tracks.append({
        "name": "pickup",
        "durationSec": 0.15,
        "reverbWet": 6.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.92,
                "pan": -0.05,
                "lowpassHz": 4200,
                "notes": [
                    note(74, 58, 0.000, 0.036),
                    note(79, 86, 0.011, 0.082),
                ],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.62,
                "pan": 0.06,
                "lowpassHz": 2600,
                "notes": [
                    note(74, 54, 0.000, 0.042),
                    note(79, 70, 0.010, 0.088),
                ],
            },
        ],
    })
    master["pickup"] = dict(target_peak_db=-4.5, hpf_hz=125, lpf_hz=4400, warm_gain_db=1.2, glare_cut_db=-3.4, fade_out_ms=24, trim_sec=0.11)

    # 3. place.mp3 — Round 2: crisp, snug rosewood seat that stays punchy on 320Hz phone speakers!
    tracks.append({
        "name": "place",
        "durationSec": 0.17,
        "reverbWet": 6.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.96,
                "pan": -0.04,
                "highpassHz": 180,
                "lowpassHz": 3400,
                "notes": [note(67, 90, 0.000, 0.088)],
            },
            {
                "program": 0,
                "isPercussion": True,
                "volume": 0.68,
                "pan": 0.05,
                "highpassHz": 180,
                "lowpassHz": 3100,
                "notes": [note(PERC_LO_WOOD, 78, 0.000, 0.085)],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.66,
                "pan": 0.0,
                "highpassHz": 210,
                "lowpassHz": 1900,
                "notes": [note(62, 74, 0.002, 0.098)],  # D4 (293.7Hz) — warm wood resonance above 260Hz!
            },
        ],
    })
    master["place"] = dict(target_peak_db=-3.4, hpf_hz=175, lpf_hz=3600, warm_gain_db=1.8, glare_cut_db=-3.4, fade_out_ms=28, trim_sec=0.125)

    # 4. place_big.mp3 — Round 2: richer rosewood block seat for >=6-cell pieces, clear on phone speakers
    tracks.append({
        "name": "place_big",
        "durationSec": 0.20,
        "reverbWet": 7.5,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.98,
                "pan": -0.07,
                "highpassHz": 165,
                "lowpassHz": 3200,
                "notes": [note(65, 94, 0.000, 0.098)],
            },
            {
                "program": 0,
                "isPercussion": True,
                "volume": 0.72,
                "pan": 0.07,
                "highpassHz": 165,
                "lowpassHz": 2800,
                "notes": [
                    note(PERC_LO_WOOD, 86, 0.000, 0.09),
                    note(PERC_LO_BONGO, 56, 0.003, 0.105),
                ],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.74,
                "pan": 0.0,
                "highpassHz": 185,
                "lowpassHz": 1850,
                "notes": [
                    note(60, 78, 0.002, 0.115),  # C4 (261.6Hz) warm fuller wood body
                    note(65, 58, 0.009, 0.105),
                ],
            },
        ],
    })
    master["place_big"] = dict(target_peak_db=-3.0, hpf_hz=155, lpf_hz=3400, warm_gain_db=2.0, glare_cut_db=-3.4, fade_out_ms=32, trim_sec=0.145)

    # 5. invalid.mp3 — Round 2: clearer muted wooden double-knock on phone speakers
    tracks.append({
        "name": "invalid",
        "durationSec": 0.24,
        "reverbWet": 6.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.86,
                "pan": -0.05,
                "highpassHz": 180,
                "lowpassHz": 2800,
                "notes": [
                    note(67, 72, 0.000, 0.052),
                    note(62, 64, 0.060, 0.072),
                ],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.56,
                "pan": 0.06,
                "highpassHz": 180,
                "lowpassHz": 1850,
                "notes": [
                    note(62, 60, 0.000, 0.056),
                    note(58, 54, 0.060, 0.088),
                ],
            },
        ],
    })
    master["invalid"] = dict(target_peak_db=-4.2, hpf_hz=160, lpf_hz=3200, warm_gain_db=1.4, glare_cut_db=-3.2, fade_out_ms=32, trim_sec=0.18)

    # 6. clear_c1 .. clear_c8 — Round 2 Refined!
    #    Silky 16ms->14ms Rosewood Marimba + Orchestral Harp + Kalimba liquid ripple.
    #    Rich Harp bloom from C1 onward; gently softened top octave on C6-C8 for velvet smoothness.
    for idx, root in enumerate(COMBO_ROOTS):
        c_num = idx + 1
        name = f"clear_c{c_num}"
        vel_base = 84 + idx * 2          # 84 -> 98
        step_ms = 0.017 - idx * 0.0004   # 17ms -> 14.2ms liquid arpeggio ripple!
        dur = 0.48 + idx * 0.014         # 0.48s -> 0.578s

        marimba_notes = [
            note(root, vel_base, 0.000, 0.24),
            note(root + 4, vel_base - 3, step_ms, 0.26),
            note(root + 7, vel_base - 1, step_ms * 2, 0.30),
        ]
        harp_notes = [
            note(root, vel_base - 2, 0.003, 0.36),
            note(root + 4, vel_base, step_ms + 0.003, 0.38),
            note(root + 7, min(104, vel_base + 2), step_ms * 2 + 0.003, 0.42),
        ]
        kalimba_notes = [
            note(root + 7, min(90, 62 + idx * 2), step_ms * 2 + 0.005, 0.25),
        ]
        if c_num >= 4:
            top_midi = min(96, root + 12)
            # Round 2: keep top octave velvety & warm on C6-C8 instead of overly thin
            top_vel_harp = max(72, min(88, 86 - max(0, c_num - 5) * 4))
            top_vel_kal = max(62, min(78, 76 - max(0, c_num - 5) * 4))
            harp_notes.append(note(top_midi, top_vel_harp, step_ms * 3 + 0.004, 0.42))
            kalimba_notes.append(note(top_midi, top_vel_kal, step_ms * 3 + 0.007, 0.26))

        pop_notes = [
            note(min(84, root - 5), 56 + idx * 2, 0.000, 0.042),
        ]

        tracks.append({
            "name": name,
            "durationSec": round(dur + 0.14, 3),
            "reverbWet": round(11.5 + idx * 0.8, 1),
            "reverbPreset": "smallRoom" if c_num <= 4 else "mediumRoom",
            "layers": [
                {
                    "program": GM_WOODBLOCK,
                    "volume": 0.34,
                    "pan": 0.0,
                    "lowpassHz": 3800,
                    "notes": pop_notes,
                },
                {
                    "program": GM_MARIMBA,
                    "volume": 0.96,
                    "pan": -0.18,
                    "highpassHz": 170,
                    "lowpassHz": 5400,
                    "notes": marimba_notes,
                },
                {
                    "program": GM_HARP,
                    "volume": round(0.94 + idx * 0.015, 3),
                    "pan": 0.22,
                    "highpassHz": 180,
                    "lowpassHz": 6000,
                    "notes": harp_notes,
                },
                {
                    "program": GM_KALIMBA,
                    "volume": round(0.42 + idx * 0.018, 3),
                    "pan": 0.06,
                    "highpassHz": 240,
                    "lowpassHz": 5200,
                    "notes": kalimba_notes,
                },
            ],
        })
        master[name] = dict(
            target_peak_db=round(-2.9 + idx * 0.15, 2),
            hpf_hz=130,
            lpf_hz=5800,
            warm_gain_db=1.1,
            glare_cut_db=-3.2,
            fade_out_ms=65,
            trim_sec=round(dur, 3),
        )

    # 7. clear_multi_layer.mp3 — Round 2: velvety stereo Concert Harp glissando (<1.8% in 2.8-6.5kHz)
    gliss_notes_l = [
        note(69, 76, 0.000, 0.38),
        note(74, 80, 0.042, 0.40),
        note(79, 82, 0.084, 0.42),
        note(84, 78, 0.126, 0.44),
    ]
    gliss_notes_r = [
        note(72, 78, 0.021, 0.38),
        note(76, 82, 0.063, 0.40),
        note(81, 82, 0.105, 0.44),
        note(86, 72, 0.147, 0.44),
    ]
    tracks.append({
        "name": "clear_multi_layer",
        "durationSec": 0.66,
        "reverbWet": 18.0,
        "reverbPreset": "mediumRoom",
        "layers": [
            {
                "program": GM_HARP,
                "volume": 0.94,
                "pan": -0.45,
                "highpassHz": 200,
                "lowpassHz": 4600,
                "notes": gliss_notes_l,
            },
            {
                "program": GM_HARP,
                "volume": 0.94,
                "pan": 0.45,
                "highpassHz": 200,
                "lowpassHz": 4600,
                "notes": gliss_notes_r,
            },
            {
                "program": GM_NYLON_GTR,
                "volume": 0.44,
                "pan": 0.0,
                "highpassHz": 170,
                "lowpassHz": 3800,
                "notes": [
                    note(67, 68, 0.000, 0.36),
                    note(72, 72, 0.024, 0.38),
                    note(76, 72, 0.048, 0.40),
                ],
            },
        ],
    })
    master["clear_multi_layer"] = dict(target_peak_db=-2.7, hpf_hz=155, lpf_hz=4600, warm_gain_db=1.2, glare_cut_db=-4.2, fade_out_ms=75, trim_sec=0.54)

    # 8. gem_break.mp3 — Round 2: snappier 16ms Kalimba + Harp upward dewdrop pop
    tracks.append({
        "name": "gem_break",
        "durationSec": 0.24,
        "reverbWet": 9.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_KALIMBA,
                "volume": 0.95,
                "pan": -0.10,
                "highpassHz": 220,
                "lowpassHz": 5000,
                "notes": [
                    note(76, 76, 0.000, 0.068),
                    note(83, 88, 0.016, 0.145),
                ],
            },
            {
                "program": GM_HARP,
                "volume": 0.64,
                "pan": 0.14,
                "highpassHz": 220,
                "lowpassHz": 5200,
                "notes": [note(83, 74, 0.015, 0.155)],
            },
        ],
    })
    master["gem_break"] = dict(target_peak_db=-4.0, hpf_hz=180, lpf_hz=5200, warm_gain_db=0.9, glare_cut_db=-3.5, fade_out_ms=38, trim_sec=0.18)

    # 9. gem_hit_0 .. gem_hit_5 — 6 ascending warm Kalimba + Harp jewel drops (C5 -> C6)
    for idx, midi_n in enumerate(GEM_NOTES):
        name = f"gem_hit_{idx}"
        dur = 0.24 + idx * 0.012
        tracks.append({
            "name": name,
            "durationSec": round(dur + 0.10, 3),
            "reverbWet": 11.0,
            "reverbPreset": "smallRoom",
            "layers": [
                {
                    "program": GM_KALIMBA,
                    "volume": 0.96,
                    "pan": round(-0.20 + idx * 0.08, 2),
                    "highpassHz": 200,
                    "lowpassHz": 5200,
                    "notes": [note(midi_n, 84 + idx * 2, 0.000, 0.18)],
                },
                {
                    "program": GM_HARP,
                    "volume": 0.74,
                    "pan": round(0.18 - idx * 0.06, 2),
                    "highpassHz": 200,
                    "lowpassHz": 5400,
                    "notes": [
                        note(midi_n, 78 + idx * 2, 0.004, 0.22),
                        note(min(94, midi_n + 7), 52, 0.019, 0.20),
                    ],
                },
                {
                    "program": GM_MARIMBA,
                    "volume": 0.44,
                    "pan": 0.0,
                    "lowpassHz": 4000,
                    "notes": [note(midi_n, 68, 0.000, 0.14)],
                },
            ],
        })
        master[name] = dict(
            target_peak_db=round(-3.9 + idx * 0.15, 2),
            hpf_hz=170,
            lpf_hz=5400,
            warm_gain_db=0.9,
            glare_cut_db=-3.5,
            fade_out_ms=48,
            trim_sec=round(dur, 3),
        )

    # 10. milestone_80.mp3 — Cheerful 4-note Marimba + Harp + Kalimba upward skip
    tracks.append({
        "name": "milestone_80",
        "durationSec": 0.72,
        "reverbWet": 14.0,
        "reverbPreset": "mediumRoom",
        "layers": [
            {
                "program": GM_MARIMBA,
                "volume": 0.95,
                "pan": -0.16,
                "lowpassHz": 5400,
                "notes": [
                    note(72, 84, 0.000, 0.14),
                    note(76, 88, 0.064, 0.14),
                    note(79, 92, 0.128, 0.15),
                    note(84, 96, 0.196, 0.34),
                ],
            },
            {
                "program": GM_HARP,
                "volume": 0.88,
                "pan": 0.20,
                "lowpassHz": 6000,
                "notes": [
                    note(72, 78, 0.004, 0.24),
                    note(76, 82, 0.068, 0.24),
                    note(79, 86, 0.132, 0.28),
                    note(84, 92, 0.200, 0.42),
                    note(88, 70, 0.224, 0.38),
                ],
            },
            {
                "program": GM_KALIMBA,
                "volume": 0.50,
                "pan": 0.05,
                "lowpassHz": 5200,
                "notes": [note(84, 80, 0.200, 0.30)],
            },
        ],
    })
    master["milestone_80"] = dict(target_peak_db=-2.4, hpf_hz=120, lpf_hz=5800, warm_gain_db=1.0, glare_cut_db=-3.2, fade_out_ms=70, trim_sec=0.58)

    # 11. all_clear.mp3 — Lush Orchestral Harp Cmaj9 arpeggio + warm Marimba cadence
    arp_pitches = [64, 67, 71, 72, 74, 76, 79, 83, 84, 88]
    harp_l = [note(p, 76 + i * 2, i * 0.031, 0.52) for i, p in enumerate(arp_pitches) if i % 2 == 0]
    harp_r = [note(p, 78 + i * 2, i * 0.031, 0.54) for i, p in enumerate(arp_pitches) if i % 2 == 1]
    tracks.append({
        "name": "all_clear",
        "durationSec": 1.15,
        "reverbWet": 18.0,
        "reverbPreset": "mediumRoom",
        "layers": [
            {
                "program": GM_HARP,
                "volume": 0.94,
                "pan": -0.38,
                "highpassHz": 140,
                "lowpassHz": 6000,
                "notes": harp_l,
            },
            {
                "program": GM_HARP,
                "volume": 0.94,
                "pan": 0.38,
                "highpassHz": 140,
                "lowpassHz": 6000,
                "notes": harp_r,
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.88,
                "pan": -0.08,
                "highpassHz": 120,
                "lowpassHz": 5200,
                "notes": [
                    note(72, 86, 0.000, 0.26),
                    note(76, 84, 0.095, 0.26),
                    note(79, 90, 0.190, 0.30),
                    note(84, 96, 0.295, 0.55),
                ],
            },
            {
                "program": GM_KALIMBA,
                "volume": 0.54,
                "pan": 0.15,
                "lowpassHz": 5200,
                "notes": [
                    note(79, 76, 0.260, 0.28),
                    note(83, 78, 0.315, 0.30),
                    note(84, 84, 0.370, 0.42),
                ],
            },
        ],
    })
    master["all_clear"] = dict(target_peak_db=-1.8, hpf_hz=110, lpf_hz=6000, warm_gain_db=1.0, glare_cut_db=-3.2, fade_out_ms=95, trim_sec=0.95)

    # 12. win.mp3 — Joyous, heartwarming studio Marimba + Harp + Nylon Guitar cascade
    tracks.append({
        "name": "win",
        "durationSec": 1.48,
        "reverbWet": 18.0,
        "reverbPreset": "mediumRoom",
        "layers": [
            {
                "program": GM_MARIMBA,
                "volume": 0.96,
                "pan": -0.15,
                "highpassHz": 120,
                "lowpassHz": 5400,
                "notes": [
                    note(72, 86, 0.000, 0.16),
                    note(76, 88, 0.095, 0.16),
                    note(79, 92, 0.190, 0.18),
                    note(81, 92, 0.290, 0.16),
                    note(79, 88, 0.390, 0.16),
                    note(84, 98, 0.490, 0.65),
                ],
            },
            {
                "program": GM_HARP,
                "volume": 0.92,
                "pan": 0.32,
                "highpassHz": 130,
                "lowpassHz": 6000,
                "notes": [
                    note(60, 74, 0.000, 0.42),
                    note(67, 76, 0.045, 0.42),
                    note(72, 80, 0.095, 0.42),
                    note(76, 82, 0.190, 0.44),
                    note(79, 84, 0.290, 0.44),
                    note(72, 82, 0.490, 0.72),
                    note(76, 86, 0.525, 0.70),
                    note(79, 90, 0.560, 0.68),
                    note(83, 82, 0.595, 0.66),
                    note(84, 94, 0.630, 0.70),
                    note(88, 78, 0.665, 0.66),
                ],
            },
            {
                "program": GM_NYLON_GTR,
                "volume": 0.56,
                "pan": -0.34,
                "highpassHz": 115,
                "lowpassHz": 4000,
                "notes": [
                    note(60, 72, 0.000, 0.48),
                    note(64, 72, 0.025, 0.48),
                    note(67, 74, 0.050, 0.48),
                    note(60, 78, 0.490, 0.72),
                    note(64, 78, 0.515, 0.72),
                    note(67, 80, 0.540, 0.72),
                    note(72, 82, 0.565, 0.72),
                ],
            },
            {
                "program": GM_KALIMBA,
                "volume": 0.54,
                "pan": 0.10,
                "lowpassHz": 5200,
                "notes": [
                    note(84, 84, 0.495, 0.40),
                    note(88, 74, 0.635, 0.45),
                ],
            },
        ],
    })
    master["win"] = dict(target_peak_db=-1.6, hpf_hz=95, lpf_hz=6000, warm_gain_db=1.0, glare_cut_db=-3.2, fade_out_ms=110, trim_sec=1.25)

    # 13. tick.mp3 — Round 2: pure warm Woodblock without sharp Claves glare (<1.2% in 2.8-6.5kHz)
    tracks.append({
        "name": "tick",
        "durationSec": 0.13,
        "reverbWet": 4.5,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_WOODBLOCK,
                "volume": 0.94,
                "pan": 0.0,
                "lowpassHz": 3200,
                "notes": [note(72, 78, 0.000, 0.065)],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.34,
                "pan": 0.0,
                "lowpassHz": 2200,
                "notes": [note(72, 54, 0.000, 0.065)],
            },
        ],
    })
    master["tick"] = dict(target_peak_db=-5.0, hpf_hz=130, lpf_hz=3200, warm_gain_db=1.0, glare_cut_db=-4.0, fade_out_ms=22, trim_sec=0.095)

    # 14. fail.mp3 — Gentle, warm acoustic descending 3-note Marimba + Nylon Guitar
    tracks.append({
        "name": "fail",
        "durationSec": 0.78,
        "reverbWet": 13.0,
        "reverbPreset": "smallRoom",
        "layers": [
            {
                "program": GM_MARIMBA,
                "volume": 0.94,
                "pan": -0.10,
                "highpassHz": 115,
                "lowpassHz": 3600,
                "notes": [
                    note(67, 78, 0.000, 0.18),
                    note(64, 74, 0.145, 0.18),
                    note(60, 76, 0.295, 0.36),
                ],
            },
            {
                "program": GM_NYLON_GTR,
                "volume": 0.62,
                "pan": 0.18,
                "highpassHz": 115,
                "lowpassHz": 3400,
                "notes": [
                    note(55, 64, 0.005, 0.24),
                    note(52, 62, 0.150, 0.24),
                    note(48, 66, 0.300, 0.42),
                    note(55, 58, 0.320, 0.40),
                ],
            },
        ],
    })
    master["fail"] = dict(target_peak_db=-3.4, hpf_hz=100, lpf_hz=4200, warm_gain_db=1.4, glare_cut_db=-3.0, fade_out_ms=85, trim_sec=0.62)

    # 15. revive.mp3 — Warm heroic Harp rescue sweep + uplifting Marimba bounce
    rev_arp = [60, 64, 67, 72, 74, 76, 79, 84]
    tracks.append({
        "name": "revive",
        "durationSec": 0.95,
        "reverbWet": 16.0,
        "reverbPreset": "mediumRoom",
        "layers": [
            {
                "program": GM_HARP,
                "volume": 0.94,
                "pan": 0.24,
                "highpassHz": 135,
                "lowpassHz": 6000,
                "notes": [note(p, 78 + i * 2, i * 0.032, 0.46) for i, p in enumerate(rev_arp)],
            },
            {
                "program": GM_MARIMBA,
                "volume": 0.90,
                "pan": -0.20,
                "highpassHz": 125,
                "lowpassHz": 5200,
                "notes": [
                    note(67, 82, 0.000, 0.16),
                    note(72, 86, 0.085, 0.18),
                    note(79, 92, 0.175, 0.22),
                    note(84, 96, 0.265, 0.44),
                ],
            },
            {
                "program": GM_WOODBLOCK,
                "volume": 0.46,
                "pan": 0.0,
                "lowpassHz": 3400,
                "notes": [
                    note(67, 72, 0.000, 0.06),
                    note(74, 78, 0.170, 0.06),
                ],
            },
        ],
    })
    master["revive"] = dict(target_peak_db=-2.2, hpf_hz=105, lpf_hz=5800, warm_gain_db=1.2, glare_cut_db=-3.2, fade_out_ms=85, trim_sec=0.76)

    assert len(tracks) == 27, f"Expected 27 tracks, got {len(tracks)}"
    return {"sampleRate": 44100, "tracks": tracks}, master


def ensure_renderer() -> Path:
    SF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not RENDERER_BIN.exists() or SWIFT_SRC.stat().st_mtime > RENDERER_BIN.stat().st_mtime:
        print(f"[Compile] swiftc -O {SWIFT_SRC.name} -> {RENDERER_BIN}")
        subprocess.run(["swiftc", "-O", str(SWIFT_SRC), "-o", str(RENDERER_BIN)], check=True)
    if MUSESCORE_SF2.exists() and MUSESCORE_SF2.stat().st_size > 100_000_000:
        return MUSESCORE_SF2
    if MACOS_DLS.exists():
        print("[WARN] MuseScore_General.sf2 not found in /tmp/v15-soundfonts; falling back to macOS gs_instruments.dls")
        return MACOS_DLS
    raise RuntimeError("No legal acoustic SoundFont (.sf2/.dls) found!")


def measure_peak_db(wav_path: Path) -> float:
    proc = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(wav_path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    for line in proc.stderr.splitlines():
        if "max_volume:" in line:
            val = line.split("max_volume:")[1].strip().split()[0]
            return float(val)
    return -12.0


def radix2_fft(buf: list[complex]) -> None:
    n = len(buf)
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            buf[i], buf[j] = buf[j], buf[i]
    length = 2
    while length <= n:
        half = length >> 1
        ang = -2.0 * math.pi / length
        wlen = complex(math.cos(ang), math.sin(ang))
        for i in range(0, n, length):
            w = 1.0 + 0.0j
            for k in range(half):
                u = buf[i + k]
                v = buf[i + k + half] * w
                buf[i + k] = u + v
                buf[i + k + half] = u - v
                w *= wlen
        length <<= 1


def analyze_spectrum(mp3_path: Path, sr: int = 44100) -> tuple[float, float, float, float]:
    pcm = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(mp3_path), "-f", "f32le", "-ac", "1", "-ar", str(sr), "pipe:1"],
        capture_output=True,
        check=True,
    ).stdout
    n_samples = len(pcm) // 4
    samples = struct.unpack(f"<{n_samples}f", pcm)
    n_fft = 1
    while n_fft < n_samples and n_fft < 32768:
        n_fft <<= 1
    use_len = min(n_samples, n_fft)
    buf = [0j] * n_fft
    denom = max(1, use_len - 1)
    for i in range(use_len):
        win = 0.5 * (1.0 - math.cos(2.0 * math.pi * i / denom))
        buf[i] = complex(samples[i] * win, 0.0)
    radix2_fft(buf)

    total_p = 1e-18
    sub_p = 0.0
    warm_p = 0.0
    metal_p = 0.0
    peak_metal_p = 0.0
    for k in range(1, n_fft >> 1):
        hz = (k * sr) / n_fft
        p = buf[k].real * buf[k].real + buf[k].imag * buf[k].imag
        total_p += p
        if hz < 260.0:
            sub_p += p
        if 120.0 <= hz <= 2400.0:
            warm_p += p
        if 2800.0 <= hz <= 6500.0:
            metal_p += p
            if p > peak_metal_p:
                peak_metal_p = p
    return (
        round((sub_p / total_p) * 100.0, 2),
        round((warm_p / total_p) * 100.0, 2),
        round((metal_p / total_p) * 100.0, 2),
        round((peak_metal_p / total_p) * 100.0, 4),
    )


def master_to_cbr_mp3(raw_wav: Path, out_mp3: Path, prof: dict) -> dict:
    mid_wav = raw_wav.with_name(raw_wav.stem + "_eq.wav")
    trim_sec = prof["trim_sec"]
    fade_out_s = prof["fade_out_ms"] / 1000.0
    fade_start = max(0.01, trim_sec - fade_out_s)

    eq_chain = ",".join([
        f"highpass=f={prof['hpf_hz']}:p=2",
        f"equalizer=f=340:t=q:w=1.0:g={prof['warm_gain_db']}",
        f"equalizer=f=3300:t=q:w=1.15:g={prof['glare_cut_db']}",
        f"lowpass=f={prof['lpf_hz']}:p=2",
        f"atrim=0:{trim_sec:.4f}",
        "afade=t=in:st=0:d=0.0015",
        f"afade=t=out:st={fade_start:.4f}:d={fade_out_s:.4f}:curve=qsin",
    ])
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw_wav), "-af", eq_chain, "-c:a", "pcm_f32le", str(mid_wav)],
        check=True,
    )

    cur_peak = measure_peak_db(mid_wav)
    gain_db = max(-18.0, min(26.0, prof["target_peak_db"] - cur_peak))

    final_chain = f"volume={gain_db:.2f}dB,alimiter=limit=0.92:attack=2:release=35:level=false"
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(mid_wav),
            "-af", final_chain,
            "-map_metadata", "-1",
            "-id3v2_version", "0",
            "-write_xing", "0",
            "-c:a", "libmp3lame",
            "-b:a", "64k",
            "-ar", "44100",
            "-ac", "2",
            "-joint_stereo", "1",
            str(out_mp3),
        ],
        check=True,
    )

    raw = out_mp3.read_bytes()
    if len(raw) < 400 or raw[0] != 0xFF or raw[1] != 0xFB:
        raise RuntimeError(f"Invalid CBR bare-frame MP3 header in {out_mp3.name}: {raw[:4].hex()}")
    head_latin = raw[: min(512, len(raw))].decode("latin1")
    if "Xing" in head_latin or "Info" in head_latin:
        raise RuntimeError(f"Unexpected Xing/Info VBR header in {out_mp3.name}")

    sub_pct, warm_pct, metal_pct, peak_metal_pct = analyze_spectrum(out_mp3)

    return {
        "file": out_mp3.name,
        "bytes": len(raw),
        "durSec": trim_sec,
        "gainDb": round(gain_db, 2),
        "subPct": sub_pct,
        "warmPct": warm_pct,
        "metalPct": metal_pct,
        "peakMetalPct": peak_metal_pct,
    }


def main():
    sf_path = ensure_renderer()
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    raw_dir = WORK_DIR / "raw_wav"
    if raw_dir.exists():
        shutil.rmtree(raw_dir)
    raw_dir.mkdir(parents=True)

    score, master_profiles = build_score()
    score_json = WORK_DIR / "v15_score.json"
    score_json.write_text(json.dumps(score, indent=2), encoding="utf-8")

    print(f"\n[Step 1] Rendering 27 real acoustic studio WAV tracks via CoreAudio AVAudioUnitSampler...")
    subprocess.run(
        [str(RENDERER_BIN), "--soundfont", str(sf_path), "--score", str(score_json), "--out-dir", str(raw_dir)],
        check=True,
    )

    print(f"\n[Step 2] Mastering & encoding 27 pure CBR bare-frame MP3s (0xFF 0xFB) into {SFX_DIR}...")
    report = []
    sfx_bytes = 0
    for track in score["tracks"]:
        name = track["name"]
        raw_wav = raw_dir / f"{name}.wav"
        out_mp3 = SFX_DIR / f"{name}.mp3"
        stats = master_to_cbr_mp3(raw_wav, out_mp3, master_profiles[name])
        sfx_bytes += stats["bytes"]
        report.append(stats)
        print(
            f"  [MP3] {stats['file']:22s} {stats['bytes']:5d} B | dur={stats['durSec']:.2f}s "
            f"| warm(120-2.4k)={stats['warmPct']:5.1f}% | 2.8-6.5k={stats['metalPct']:5.2f}% "
            f"| peakBin={stats['peakMetalPct']:.4f}% | <260Hz={stats['subPct']:4.1f}%"
        )

    voice_files = sorted(p for p in SFX_DIR.glob("voice_*.mp3"))
    voice_bytes = sum(p.stat().st_size for p in voice_files)
    total_bytes = sfx_bytes + voice_bytes
    print(f"\n[Summary] 27 Acoustic SFX = {sfx_bytes:,} B ({sfx_bytes/1024:.1f} KB)")
    print(f"[Summary]  6 Locked Voices = {voice_bytes:,} B ({voice_bytes/1024:.1f} KB)")
    print(f"[Summary] 33 Total Pack    = {total_bytes:,} B ({total_bytes/1024:.1f} KB) [Limit <= 180.0 KB]")
    if total_bytes > 180 * 1024:
        raise RuntimeError(f"Total MP3 pack {total_bytes} B exceeds 180 KB ceiling!")

    (WORK_DIR / "spectral_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
