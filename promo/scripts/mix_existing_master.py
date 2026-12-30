#!/usr/bin/env python3
"""Mix a warm, human-feeling acoustic/lo-fi soundtrack and organic tactile SFX onto the verified Reel."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

EXPECTED_MASTER_SHA256 = "31aeb1256a612959bf15ca0324c5ba771e01d406326f627822d75d6e2b872810"
SAMPLE_RATE = 48_000
DURATION = 30.0
SAMPLES = int(SAMPLE_RATE * DURATION)
FPS = 30.0

# Target music loudness: clearly audible on phone speakers (~-23.5 LUFS) with smooth vocal ducking.
TARGET_MUSIC_LUFS = -23.5
DUCK_DEPTH_DB = 4.5


def run(command: list[str], *, capture: bool = False) -> str:
    result = subprocess.run(command, check=True, text=True, capture_output=capture)
    return (result.stdout or "") + (result.stderr or "") if capture else ""


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_wav_stereo(path: Path, stereo: np.ndarray) -> None:
    pcm = np.int16(np.clip(stereo, -1.0, 1.0) * 32767.0)
    with wave.open(str(path), "wb") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(pcm.tobytes())


def read_wav_stereo(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as inp:
        frames = inp.readframes(inp.getnframes())
        channels = inp.getnchannels()
    data = np.frombuffer(frames, dtype=np.int16).astype(np.float64) / 32768.0
    if channels == 1:
        return np.column_stack((data, data))
    return data.reshape(-1, channels)[:, :2]


def fft_convolve(signal: np.ndarray, ir: np.ndarray) -> np.ndarray:
    n = len(signal) + len(ir) - 1
    fft_n = 1 << (n - 1).bit_length()
    out = np.fft.irfft(np.fft.rfft(signal, fft_n) * np.fft.rfft(ir, fft_n), fft_n)
    return out[:len(signal)]


def apply_warm_room(stereo: np.ndarray, wet: float = 0.24, rt60: float = 0.82) -> np.ndarray:
    """Create a natural, warm studio room impulse response (no metallic ringing)."""
    rng = np.random.default_rng(42)
    ir_len = int(SAMPLE_RATE * 1.1)
    t = np.arange(ir_len, dtype=np.float64) / SAMPLE_RATE
    decay = np.exp(-6.91 * t / rt60)

    # Decorrelated left/right diffuse tails smoothed with a warm low-pass envelope.
    ir_l = rng.standard_normal(ir_len) * decay
    ir_r = rng.standard_normal(ir_len) * decay

    # Early reflections (studio wood/plaster room cues)
    early_taps = [
        (0.011, 0.42, 0.28),
        (0.019, 0.26, 0.39),
        (0.031, 0.22, 0.18),
        (0.044, 0.14, 0.24),
    ]
    for delay_s, g_l, g_r in early_taps:
        idx = int(delay_s * SAMPLE_RATE)
        ir_l[idx] += g_l
        ir_r[idx] += g_r

    # Damped high frequencies in room tail (natural air absorption)
    alpha = 0.22
    for ir in (ir_l, ir_r):
        acc = 0.0
        for i in range(ir_len):
            acc += alpha * (ir[i] - acc)
            ir[i] = acc
    ir_l[:int(0.008 * SAMPLE_RATE)] *= np.linspace(0.0, 1.0, int(0.008 * SAMPLE_RATE))
    ir_r[:int(0.008 * SAMPLE_RATE)] *= np.linspace(0.0, 1.0, int(0.008 * SAMPLE_RATE))

    norm = np.sqrt(np.sum(ir_l ** 2) + 1e-12)
    ir_l /= norm
    ir_r /= np.sqrt(np.sum(ir_r ** 2) + 1e-12)

    wet_l = fft_convolve(stereo[:, 0], ir_l)
    wet_r = fft_convolve(stereo[:, 1], ir_r)
    return (1.0 - wet) * stereo + wet * np.column_stack((wet_l, wet_r))


def pink_noise(rng: np.random.Generator, count: int) -> np.ndarray:
    """Generate smooth 1/f pink noise via spectral shaping."""
    white = rng.standard_normal(count)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(count, 1.0 / SAMPLE_RATE)
    scale = 1.0 / np.maximum(freqs, 20.0) ** 0.55
    scale[0] = 0.0
    pink = np.fft.irfft(spec * scale, count)
    return pink / max(1e-9, float(np.std(pink)))


def add_stereo(buf: np.ndarray, start_s: float, mono: np.ndarray, pan: float = 0.0, gain: float = 1.0) -> None:
    """Equal-power pan and accumulate mono clip into stereo buffer."""
    idx = int(round(start_s * SAMPLE_RATE))
    if idx >= len(buf) or idx + len(mono) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    length = min(len(mono) - src_start, len(buf) - dst_start)
    if length <= 0:
        return
    angle = (np.clip(pan, -1.0, 1.0) + 1.0) * (np.pi / 4.0)
    g_l = gain * np.cos(angle)
    g_r = gain * np.sin(angle)
    seg = mono[src_start:src_start + length]
    buf[dst_start:dst_start + length, 0] += seg * g_l
    buf[dst_start:dst_start + length, 1] += seg * g_r


def felt_rhodes_note(freq: float, dur_s: float, vel: float = 1.0) -> np.ndarray:
    """Warm felt-electric-piano tone: soft hammer tine + rounded warm body harmonics."""
    n = int(dur_s * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    attack = 1.0 - np.exp(-t / 0.014)
    body_env = np.exp(-t / max(0.35, dur_s * 0.72)) * attack
    release = np.clip((dur_s - t) / 0.08, 0.0, 1.0)

    # Subtle pitch warmth + gentle vibrato
    vib = 1.0 + 0.0012 * np.sin(2.0 * np.pi * 4.2 * t)
    phase1 = 2.0 * np.pi * freq * np.cumsum(vib) / SAMPLE_RATE
    # Warm harmonics rolling off quickly as note decays
    h2_env = np.exp(-t / 0.28)
    h3_env = np.exp(-t / 0.14)
    tine_env = (1.0 - np.exp(-t / 0.003)) * np.exp(-t / 0.045)

    tone = (
        1.00 * np.sin(phase1)
        + 0.24 * h2_env * np.sin(2.0 * phase1 + 0.15)
        + 0.08 * h3_env * np.sin(3.0 * phase1)
        + 0.045 * tine_env * np.sin(7.02 * phase1)  # gentle mechanical tine click
    )
    return tone * body_env * release * (0.28 * vel)


def plucked_string(freq: float, dur_s: float, brightness: float = 0.42, vel: float = 1.0) -> np.ndarray:
    """Karplus-Strong warm acoustic pluck (nylon/kalimba-like natural decay)."""
    n = int(dur_s * SAMPLE_RATE)
    period = max(2, int(round(SAMPLE_RATE / freq)))
    rng = np.random.default_rng(int(freq * 100) + 7)
    # Warm low-passed noise excitation
    exc = rng.standard_normal(period)
    exc -= np.mean(exc)
    ring = exc.copy()
    out = np.zeros(n, dtype=np.float64)
    decay = 0.9965
    lp = brightness
    prev = 0.0
    for i in range(n):
        idx = i % period
        val = ring[idx]
        out[i] = val
        nxt = (1.0 - lp) * val + lp * prev
        prev = nxt
        ring[idx] = nxt * decay
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    env = (1.0 - np.exp(-t / 0.004)) * np.clip((dur_s - t) / 0.06, 0.0, 1.0)
    return out * env * (0.24 * vel)


def warm_bass_note(freq: float, dur_s: float, vel: float = 1.0) -> np.ndarray:
    """Round fingered electric/acoustic bass with upper-harmonic presence for phone speakers."""
    n = int(dur_s * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    attack = 1.0 - np.exp(-t / 0.016)
    decay = np.exp(-t / max(0.35, dur_s * 0.8))
    release = np.clip((dur_s - t) / 0.05, 0.0, 1.0)
    p = 2.0 * np.pi * freq * t
    tone = (
        1.00 * np.sin(p)
        + 0.42 * np.exp(-t / 0.25) * np.sin(2.0 * p)  # 2nd harmonic audible on small speakers
        + 0.14 * np.exp(-t / 0.12) * np.sin(3.0 * p)
    )
    return tone * attack * decay * release * (0.34 * vel)


def organic_kick(vel: float = 1.0) -> np.ndarray:
    """Warm muted acoustic/lo-fi kick (no harsh click)."""
    n = int(0.24 * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    freq = 48.0 + 78.0 * np.exp(-t / 0.022)
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    env = (1.0 - np.exp(-t / 0.003)) * np.exp(-t / 0.078)
    body = np.tanh(1.35 * np.sin(phase) * env)
    return body * (0.52 * vel)


def organic_rim_brush(rng: np.random.Generator, vel: float = 1.0) -> np.ndarray:
    """Soft wooden rim + brushed snare texture for beats 2 and 4."""
    n = int(0.14 * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    wood = np.sin(2.0 * np.pi * 415.0 * t) * np.exp(-t / 0.014) + 0.5 * np.sin(2.0 * np.pi * 890.0 * t) * np.exp(-t / 0.009)
    brush = pink_noise(rng, n) * (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.038)
    # Gentle high-pass on brush
    brush_hp = np.diff(brush, prepend=brush[0]) * 3.5
    return (0.32 * wood + 0.24 * brush_hp) * vel


def organic_shaker(rng: np.random.Generator, vel: float = 1.0) -> np.ndarray:
    """Soft humanized shaker / brushed hat."""
    n = int(0.065 * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    env = (1.0 - np.exp(-t / 0.006)) * np.exp(-t / 0.018)
    tex = np.diff(pink_noise(rng, n), prepend=0.0) * 4.5
    return tex * env * (0.075 * vel)


def synthesize_bed(destination: Path) -> None:
    """Synthesize a 30s warm 96-BPM lo-fi/indie acoustic groove."""
    rng = np.random.default_rng(2026)
    stereo = np.zeros((SAMPLES, 2), dtype=np.float64)
    beat_s = 60.0 / 96.0  # 0.625s/beat -> 1 bar = 2.5s -> 12 bars = 30.0s exact

    # Warm uplifting progression: Fmaj9 -> G6 -> Em7 -> Am9 -> Fmaj9 -> G6 -> Cmaj9 (resolve)
    bars = [
        # (bar_idx, bass_hz, chord_notes_hz)
        (0, 87.31, [174.61, 220.00, 261.63, 329.63, 392.00]),   # Fmaj9
        (1, 98.00, [196.00, 246.94, 293.66, 329.63, 392.00]),   # G6
        (2, 82.41, [164.81, 196.00, 246.94, 293.66, 392.00]),   # Em7
        (3, 110.00, [220.00, 261.63, 329.63, 392.00, 493.88]),  # Am9
        (4, 87.31, [174.61, 220.00, 261.63, 329.63, 392.00]),   # Fmaj9
        (5, 98.00, [196.00, 246.94, 293.66, 329.63, 392.00]),   # G6
        (6, 82.41, [164.81, 196.00, 246.94, 293.66, 392.00]),   # Em7
        (7, 110.00, [220.00, 261.63, 329.63, 392.00, 493.88]),  # Am9
        (8, 87.31, [174.61, 220.00, 261.63, 329.63, 392.00]),   # Fmaj9
        (9, 98.00, [196.00, 246.94, 293.66, 329.63, 392.00]),   # G6
        (10, 65.41, [130.81, 196.00, 246.94, 293.66, 329.63]),  # Cmaj9 (warm low root)
        (11, 65.41, [130.81, 196.00, 246.94, 293.66, 329.63]),  # Cmaj9 sustain resolve
    ]

    for bar_idx, bass_hz, chord in bars:
        bar_start = bar_idx * 4.0 * beat_s
        # 1. Humanized rolled Rhodes chord on beat 1 (and soft re-voicing on beat 3.5 for groove)
        for idx, note_hz in enumerate(chord):
            strum_offset = idx * 0.017 + float(rng.uniform(-0.004, 0.004))
            vel = float(rng.uniform(0.85, 1.0)) * (0.9 if bar_idx == 11 else 1.0)
            dur = 3.6 * beat_s if bar_idx < 11 else 3.4 * beat_s
            tone = felt_rhodes_note(note_hz, dur, vel=vel)
            pan = -0.22 + 0.11 * idx
            add_stereo(stereo, bar_start + strum_offset, tone, pan=pan, gain=0.85)

        if bar_idx < 10:
            # Gentle push chord on the "and" of beat 3
            push_t = bar_start + 2.5 * beat_s
            for idx, note_hz in enumerate(chord[1:4]):
                tone = felt_rhodes_note(note_hz, 1.3 * beat_s, vel=0.52)
                add_stereo(stereo, push_t + idx * 0.012, tone, pan=0.18 - 0.1 * idx, gain=0.75)

        # 2. Warm fingered bass (enters softly bar 0, grooves from bar 1)
        bass_hits = [(0.0, 2.3 * beat_s, 0.95)]
        if bar_idx >= 1 and bar_idx < 11:
            bass_hits += [(2.5 * beat_s, 1.1 * beat_s, 0.72), (3.5 * beat_s, 0.55 * beat_s, 0.58)]
        for offset, b_dur, b_vel in bass_hits:
            jitter = float(rng.uniform(-0.005, 0.005))
            b_tone = warm_bass_note(bass_hz, b_dur, vel=b_vel)
            add_stereo(stereo, bar_start + offset + jitter, b_tone, pan=0.0, gain=0.90)

        # 3. Acoustic kalimba/nylon pluck arpeggio (enters at bar 2 / ~5s, builds warmly)
        if 2 <= bar_idx <= 10:
            arp_steps = [0.0, 0.75, 1.5, 2.0, 2.75, 3.5]
            for step_i, beat_off in enumerate(arp_steps):
                note_hz = chord[(step_i * 2 + bar_idx) % len(chord)] * 2.0
                if note_hz > 880.0:
                    note_hz *= 0.5
                vel = 0.55 + 0.18 * (step_i % 2 == 0)
                pluck = plucked_string(note_hz, 0.85, brightness=0.38, vel=vel)
                pan = -0.35 if step_i % 2 == 0 else 0.35
                add_stereo(stereo, bar_start + beat_off * beat_s + float(rng.uniform(-0.006, 0.006)), pluck, pan=pan, gain=0.68)

        # 4. Organic lo-fi groove percussion (enters smoothly at bar 2 / 5.0s, drops out at bar 11 outro)
        if 2 <= bar_idx <= 10:
            # Kick on 1 & 3 (plus soft ghost kick on "and" of 3)
            for k_beat, k_vel in [(0.0, 0.95), (2.0, 0.80), (2.5, 0.45)]:
                add_stereo(stereo, bar_start + k_beat * beat_s, organic_kick(k_vel), pan=0.0, gain=0.85)
            # Soft rim/brush on 2 & 4
            for r_beat, r_vel in [(1.0, 0.72), (3.0, 0.78)]:
                add_stereo(
                    stereo,
                    bar_start + r_beat * beat_s + float(rng.uniform(-0.005, 0.005)),
                    organic_rim_brush(rng, r_vel),
                    pan=0.08,
                    gain=0.72,
                )
            # Swung 8th-note shaker
            for s_idx in range(8):
                swing = 0.032 * beat_s if (s_idx % 2 == 1) else 0.0
                s_vel = 0.78 if (s_idx % 2 == 0) else 0.46
                add_stereo(
                    stereo,
                    bar_start + s_idx * 0.5 * beat_s + swing,
                    organic_shaker(rng, s_vel),
                    pan=-0.16 if s_idx % 2 == 0 else 0.16,
                    gain=0.75,
                )

    # Warm studio room ambience across the entire music bed
    stereo = apply_warm_room(stereo, wet=0.22, rt60=0.88)

    # Smooth fade-in (0.35s) and natural warm outro fade (last 1.8s)
    t = np.arange(SAMPLES, dtype=np.float64) / SAMPLE_RATE
    fade_in = np.clip(t / 0.35, 0.0, 1.0) ** 0.8
    fade_out = np.clip((DURATION - t) / 1.8, 0.0, 1.0) ** 1.3
    stereo *= (fade_in * fade_out)[:, None]

    # Normalize safely to avoid clipping before LUFS scaling
    peak = max(1e-9, float(np.max(np.abs(stereo))))
    stereo *= 0.65 / peak
    write_wav_stereo(destination, stereo)


def organic_whoosh(rng: np.random.Generator, dur_s: float = 0.42, rise: bool = True) -> np.ndarray:
    """Natural air/cloth whoosh via time-varying bandpass-filtered pink noise (zero sine sweep)."""
    n = int(dur_s * SAMPLE_RATE)
    noise = pink_noise(rng, n)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    u = t / dur_s
    # Smooth bell envelope
    env = np.sin(np.pi * u) ** 1.8
    # Sweep center frequency smoothly using a state-variable bandpass filter
    f_start, f_end = (240.0, 760.0) if rise else (680.0, 260.0)
    freqs = f_start + (f_end - f_start) * np.sin(np.pi * u * 0.5)
    q_inv = 0.62
    low = 0.0
    band = 0.0
    out = np.zeros(n, dtype=np.float64)
    for i in range(n):
        f_coeff = 2.0 * np.sin(np.pi * freqs[i] / SAMPLE_RATE)
        high = noise[i] - low - q_inv * band
        band += f_coeff * high
        low += f_coeff * band
        out[i] = band
    # Subtle warm sub-air body
    sub = np.sin(2.0 * np.pi * (55.0 + 25.0 * (1.0 - u)) * t) * env * 0.12
    return (out * env * 0.55 + sub)


def wooden_marimba_pop(freq: float, dur_s: float = 0.28, vel: float = 1.0) -> np.ndarray:
    """Tactile wooden marimba/kalimba UI tap: pitch-bent woody transient + warm harmonics."""
    n = int(dur_s * SAMPLE_RATE)
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    # Natural mallet pitch drop in first 10ms
    inst_freq = freq * (1.0 + 0.12 * np.exp(-t / 0.008))
    phase = 2.0 * np.pi * np.cumsum(inst_freq) / SAMPLE_RATE
    env = (1.0 - np.exp(-t / 0.0025)) * np.exp(-t / 0.075)
    h2_env = np.exp(-t / 0.032)
    h4_env = np.exp(-t / 0.015)
    tone = (
        1.00 * np.sin(phase)
        + 0.28 * h2_env * np.sin(2.0 * phase)
        + 0.11 * h4_env * np.sin(3.98 * phase)
    )
    return tone * env * (0.28 * vel)


def synthesize_cues(destination: Path) -> None:
    """Synthesize frame-aligned organic sound effects matching the 30s visual story."""
    rng = np.random.default_rng(777)
    stereo = np.zeros((SAMPLES, 2), dtype=np.float64)

    # 1. Scene transition soft air whooshes (4s, 8s, 15s, 21s, 26s)
    for t_s, rise, pan in [
        (3.86, True, -0.15),
        (7.86, True, 0.15),
        (14.86, False, -0.15),
        (20.86, True, 0.15),
        (25.86, True, 0.0),
    ]:
        add_stereo(stereo, t_s, organic_whoosh(rng, dur_s=0.38, rise=rise), pan=pan, gain=0.45)

    # 2. Product reveal (4s + 62 frames -> 6.07s): warm two-note marimba lift (C5 -> G5)
    add_stereo(stereo, 4.0 + 62 / FPS, wooden_marimba_pop(523.25, 0.34, vel=0.82), pan=-0.12, gain=0.75)
    add_stereo(stereo, 4.0 + 62 / FPS + 0.09, wooden_marimba_pop(783.99, 0.42, vel=0.72), pan=0.14, gain=0.75)

    # 3. Shadowing mic open (8s + 47 frames -> 9.57s): soft wooden tap
    add_stereo(stereo, 8.0 + 47 / FPS, wooden_marimba_pop(440.0, 0.16, vel=0.55), pan=-0.08, gain=0.65)

    # 4. Words matching live (8s + 79, 100, 116 frames): subtle ascending finger-marimba ticks
    for frame, freq, pan in [(79, 523.25, -0.18), (100, 587.33, 0.0), (116, 659.25, 0.18)]:
        add_stereo(stereo, 8.0 + frame / FPS, wooden_marimba_pop(freq, 0.15, vel=0.42), pan=pan, gain=0.58)

    # 5. Match screen (8s + 134 frames -> 12.47s): warm acoustic confirmation chord (E5 + G5 + B5)
    match_t = 8.0 + 134 / FPS
    add_stereo(stereo, match_t, wooden_marimba_pop(659.25, 0.44, vel=0.85), pan=-0.16, gain=0.78)
    add_stereo(stereo, match_t + 0.08, wooden_marimba_pop(783.99, 0.46, vel=0.80), pan=0.14, gain=0.78)
    add_stereo(stereo, match_t + 0.16, wooden_marimba_pop(987.77, 0.50, vel=0.62), pan=0.02, gain=0.70)

    # 6. Everyday topic cards cascade (15s + 16 + i*9 frames): gentle pentatonic felt taps
    pentatonic = [523.25, 587.33, 659.25, 783.99, 880.00]
    for i, freq in enumerate(pentatonic):
        t_card = 15.0 + (16 + i * 9) / FPS
        add_stereo(stereo, t_card, wooden_marimba_pop(freq, 0.18, vel=0.44), pan=-0.28 + 0.14 * i, gain=0.55)

    # 7. Journey mascot cue (21s + 45f = 22.50s) & level sheet open (21s + 97f = 24.23s)
    add_stereo(stereo, 21.0 + 45 / FPS, wooden_marimba_pop(659.25, 0.36, vel=0.68), pan=-0.14, gain=0.70)
    add_stereo(stereo, 21.0 + 97 / FPS, wooden_marimba_pop(783.99, 0.32, vel=0.64), pan=0.14, gain=0.68)

    # 8. Closing wordmark arrival (26s + 5 frames -> 26.17s): warm Cmaj9 acoustic chime resolve
    close_t = 26.0 + 5 / FPS
    for offset, freq, pan, vel in [
        (0.00, 523.25, -0.22, 0.85),
        (0.06, 659.25, 0.18, 0.78),
        (0.12, 783.99, -0.10, 0.72),
        (0.19, 1174.66, 0.15, 0.55),
    ]:
        add_stereo(stereo, close_t + offset, wooden_marimba_pop(freq, 0.75, vel=vel), pan=pan, gain=0.78)

    # Put all SFX into the same warm studio room as the music
    stereo = apply_warm_room(stereo, wet=0.28, rt60=0.80)
    peak = max(1e-9, float(np.max(np.abs(stereo))))
    if peak > 0.75:
        stereo *= 0.75 / peak
    write_wav_stereo(destination, stereo)


def build_ducking_envelope(voice_wav: Path, bed_wav: Path, out_wav: Path) -> None:
    """Apply smooth broadcast vocal-ducking so music is loud and warm yet never crowds the voice."""
    voice = read_wav_stereo(voice_wav)
    bed = read_wav_stereo(bed_wav)
    n = min(len(voice), len(bed))
    voice_mono = 0.5 * (voice[:n, 0] + voice[:n, 1])

    # RMS envelope in 10ms hops for smooth speech activity tracking
    hop = int(0.010 * SAMPLE_RATE)
    win = int(0.040 * SAMPLE_RATE)
    frames = n // hop
    env = np.zeros(frames, dtype=np.float64)
    for i in range(frames):
        s = i * hop
        seg = voice_mono[s:min(n, s + win)]
        env[i] = np.sqrt(np.mean(seg ** 2) + 1e-12)

    # Convert speech RMS to smooth 0..1 activity mask (threshold ~ -34 dBFS)
    speech_active = np.clip((env - 0.018) / 0.045, 0.0, 1.0)
    # Asymmetric smoothing: fast duck (45ms), smooth natural release (300ms)
    smoothed = np.zeros_like(speech_active)
    att = 1.0 - np.exp(-0.010 / 0.045)
    rel = 1.0 - np.exp(-0.010 / 0.300)
    cur = 0.0
    for i, target in enumerate(speech_active):
        cur += (att if target > cur else rel) * (target - cur)
        smoothed[i] = cur

    gain_frames = 10.0 ** ((-DUCK_DEPTH_DB * smoothed) / 20.0)
    sample_idx = np.arange(n, dtype=np.float64) / hop
    gain_curve = np.interp(sample_idx, np.arange(frames, dtype=np.float64), gain_frames)

    ducked = bed[:n] * gain_curve[:, None]
    write_wav_stereo(out_wav, ducked)


def probe(path: Path) -> dict:
    output = run([
        "ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format",
        "-of", "json", str(path),
    ], capture=True)
    return json.loads(output)


def audio_loudness(path: Path, *, filter_audio: str | None = None) -> float:
    command = ["ffmpeg", "-hide_banner", "-i", str(path)]
    if filter_audio:
        command += ["-af", filter_audio]
    else:
        command += ["-af", "ebur128=framelog=verbose"]
    command += ["-f", "null", "-"]
    output = run(command, capture=True)
    match = re.search(r"Integrated loudness:\s*I:\s*(-?\d+(?:\.\d+)?) LUFS", output)
    if not match:
        raise RuntimeError("Could not read integrated loudness from ffmpeg")
    return float(match.group(1))


def stream_hash(path: Path, destination: Path) -> str:
    run(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0", "-c:v", "copy", "-f", "h264", str(destination)])
    return sha256(destination)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--master", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    master = args.master.resolve()
    target = args.output.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)

    actual_master_hash = sha256(master)
    if actual_master_hash != EXPECTED_MASTER_SHA256:
        raise RuntimeError(f"Master SHA mismatch: {actual_master_hash}")
    original = probe(master)
    video = next(stream for stream in original["streams"] if stream["codec_type"] == "video")
    next(stream for stream in original["streams"] if stream["codec_type"] == "audio")
    if (video["width"], video["height"], video["r_frame_rate"], int(video["nb_read_frames"])) != (1080, 1920, "30/1", 900):
        raise RuntimeError("Downloaded master is not the expected 1080x1920 / 900-frame Reel")
    if abs(float(original["format"]["duration"]) - DURATION) > 0.001:
        raise RuntimeError("Master duration is not exactly 30 seconds")

    voice_lufs = audio_loudness(master)
    with tempfile.TemporaryDirectory(prefix="english4u-music-") as temporary:
        folder = Path(temporary)
        voice_wav = folder / "voice.wav"
        bed_raw = folder / "music-raw.wav"
        bed_ducked = folder / "music-ducked.wav"
        cues = folder / "sound-effects.wav"
        source_video = folder / "before.h264"
        output_video = folder / "after.h264"

        # Extract voice wav at 48kHz stereo so we can compute exact vocal ducking
        run(["ffmpeg", "-v", "error", "-y", "-i", str(master), "-ar", str(SAMPLE_RATE), "-ac", "2", str(voice_wav)])

        synthesize_bed(bed_raw)
        raw_bed_lufs = audio_loudness(bed_raw)
        music_gain = 10.0 ** ((TARGET_MUSIC_LUFS - raw_bed_lufs) / 20.0)
        bed_scaled = folder / "music-scaled.wav"
        write_wav_stereo(bed_scaled, read_wav_stereo(bed_raw) * music_gain)

        build_ducking_envelope(voice_wav, bed_scaled, bed_ducked)
        synthesize_cues(cues)

        ducked_lufs = audio_loudness(bed_ducked)
        cues_lufs = audio_loudness(cues)

        # Mix voice + dynamically ducked music + warm organic SFX in 64-bit float
        voice_arr = read_wav_stereo(voice_wav)
        bed_arr = read_wav_stereo(bed_ducked)
        cues_arr = read_wav_stereo(cues)
        n = min(len(voice_arr), len(bed_arr), len(cues_arr))
        mixed_arr = voice_arr[:n] + bed_arr[:n] + cues_arr[:n]

        # Transparent mastering soft-knee limiter above -2.2 dBFS (0.776) with -1.6 dBFS (0.832) ceiling
        # so AAC 192k encoding stays cleanly below -0.5 dBFS without inter-sample clipping.
        knee = 0.776
        ceiling = 0.832
        abs_m = np.abs(mixed_arr)
        over = abs_m > knee
        if np.any(over):
            headroom = ceiling - knee
            mixed_arr[over] = np.sign(mixed_arr[over]) * (
                knee + headroom * np.tanh((abs_m[over] - knee) / headroom)
            )
        mixed_wav = folder / "final-mix.wav"
        write_wav_stereo(mixed_wav, mixed_arr)

        # Mux unchanged video bitstream with mastered 30.000s AAC audio
        run([
            "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(master), "-i", str(mixed_wav),
            "-filter_complex", "[1:a:0]apad=whole_dur=30,atrim=end_sample=1440000,asetpts=PTS-STARTPTS[mix]",
            "-map", "0:v:0", "-map", "[mix]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
            "-t", "30", "-use_editlist", "1", "-movflags", "+faststart", str(target),
        ])
        before_hash = stream_hash(master, source_video)
        after_hash = stream_hash(target, output_video)
        if before_hash != after_hash:
            raise RuntimeError("Video bitstream changed during audio mix")

    mixed = probe(target)
    mixed_video = next(stream for stream in mixed["streams"] if stream["codec_type"] == "video")
    mixed_audio = next(stream for stream in mixed["streams"] if stream["codec_type"] == "audio")
    if (mixed_video["width"], mixed_video["height"], mixed_video["r_frame_rate"], int(mixed_video["nb_read_frames"])) != (1080, 1920, "30/1", 900):
        raise RuntimeError("Output video properties changed")
    audio_duration = float(mixed_audio.get("duration", DURATION))
    if mixed_audio["codec_name"] != "aac" or abs(audio_duration - DURATION) > 0.025:
        raise RuntimeError(f"Output audio is {mixed_audio['codec_name']} / {audio_duration:.6f} seconds")
    if abs(float(mixed["format"]["duration"]) - DURATION) > 0.001:
        raise RuntimeError("Output container is not exactly 30 seconds")

    peak_output = run([
        "ffmpeg", "-hide_banner", "-i", str(target), "-af", "astats=metadata=1:reset=0", "-f", "null", "-",
    ], capture=True)
    peak_matches = re.findall(r"Peak level dB:\s*(-?\d+(?:\.\d+)?)", peak_output)
    if not peak_matches or float(peak_matches[-1]) > -0.5:
        raise RuntimeError(f"Mixed audio peak exceeded the -0.5 dBFS safety ceiling: {peak_matches}")
    print(f"master_sha256={actual_master_hash}")
    print(f"video_stream_sha256={after_hash} (identical before/after)")
    print(f"voice_lufs={voice_lufs:.1f}")
    print(f"music_target_lufs={TARGET_MUSIC_LUFS:.1f}")
    print(f"music_ducked_lufs={ducked_lufs:.1f}")
    print(f"music_minus_voice_db={ducked_lufs - voice_lufs:.1f}")
    print(f"sfx_lufs={cues_lufs:.1f}")
    print("sound_effects=organic bandpass whooshes + wooden marimba/kalimba tactile cues in studio room")
    print(f"mixed_peak_dbfs={float(peak_matches[-1]):.2f}")
    print(f"audio_stream_duration_s={audio_duration:.6f} (AAC packet padding is limited to 25 ms)")
    print(f"output_sha256={sha256(target)}")
    print(f"output_bytes={target.stat().st_size}")


if __name__ == "__main__":
    main()
