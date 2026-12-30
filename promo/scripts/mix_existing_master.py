#!/usr/bin/env python3
"""Add the approved quiet ambient bed to the exact, already-rendered Reel."""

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
BED_GAIN = 0.292  # Measured at -38.4 LUFS, about 22 dB below the narration.


def run(command: list[str], *, capture: bool = False) -> str:
    result = subprocess.run(command, check=True, text=True, capture_output=capture)
    return (result.stdout or "") + (result.stderr or "") if capture else ""


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def synthesize_bed(destination: Path) -> None:
    count = int(SAMPLE_RATE * DURATION)
    t = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    chords = [
        (0.0, 7.5, [130.81, 164.81, 196.00, 246.94]),
        (7.5, 15.0, [110.00, 130.81, 164.81, 196.00]),
        (15.0, 22.5, [87.31, 130.81, 164.81, 196.00]),
        (22.5, 30.0, [98.00, 146.83, 196.00, 220.00]),
    ]
    audio = np.zeros(count, dtype=np.float64)
    for start, end, notes in chords:
        first, last = int(start * SAMPLE_RATE), int(end * SAMPLE_RATE)
        q = t[first:last] - start
        edge = np.minimum(np.clip(q / 0.9, 0, 1), np.clip((end - start - q) / 1.3, 0, 1))
        pad = np.zeros_like(q)
        for index, frequency in enumerate(notes):
            phase = 2 * np.pi * frequency * q + 0.035 * np.sin(2 * np.pi * 0.13 * q + index * 0.7)
            pad += (np.sin(phase) + 0.16 * np.sin(2 * phase + 0.2 * index)) / len(notes)
        pad *= edge * (0.78 + 0.08 * np.sin(2 * np.pi * 0.09 * q))
        audio[first:last] += pad

    # Widely spaced, rounded chimes; this is original synthesis, not sampled material.
    for start, frequency in [(4.2, 493.88), (12.1, 440.0), (19.4, 392.0), (26.5, 523.25)]:
        first = int(start * SAMPLE_RATE)
        length = min(int(1.8 * SAMPLE_RATE), count - first)
        q = np.arange(length, dtype=np.float64) / SAMPLE_RATE
        envelope = np.exp(-3.0 * q) * (1 - np.exp(-q * 18))
        audio[first:first + length] += 0.12 * np.sin(2 * np.pi * frequency * q) * envelope

    del t
    sample_time = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    fade = np.minimum(np.clip(sample_time / 1.25, 0, 1), np.clip((DURATION - sample_time) / 2.0, 0, 1))
    audio *= fade
    audio *= 0.11 / max(1e-9, float(np.max(np.abs(audio))))
    stereo = np.column_stack((audio, np.roll(audio, int(SAMPLE_RATE * 0.007))))
    pcm = np.int16(np.clip(stereo, -1, 1) * 32767)
    with wave.open(str(destination), "wb") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(pcm.tobytes())


def synthesize_cues(destination: Path) -> None:
    """Create three tiny, frame-aligned cues with smooth original envelopes."""
    count = int(SAMPLE_RATE * DURATION)
    time = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    cues = np.zeros(count, dtype=np.float64)

    # Gentle swept air at the product reveal (4 s + 62 frames / 30 fps).
    start = 4.0 + 62 / 30
    duration = 0.34
    first = int(start * SAMPLE_RATE)
    q = np.arange(int(duration * SAMPLE_RATE), dtype=np.float64) / SAMPLE_RATE
    frequency = 760 - 510 * q / duration
    phase = 2 * np.pi * np.cumsum(frequency) / SAMPLE_RATE
    envelope = np.sin(np.pi * q / duration) ** 1.5
    cues[first:first + len(q)] += 0.040 * np.sin(phase) * envelope

    # Two soft confirmation ticks when the demo reaches its real match screen.
    match = 8.0 + 134 / 30
    for offset, frequency, amplitude in [(0.0, 880.0, 0.040), (0.15, 1174.66, 0.030)]:
        first = int((match + offset) * SAMPLE_RATE)
        q = np.arange(int(0.34 * SAMPLE_RATE), dtype=np.float64) / SAMPLE_RATE
        envelope = (1 - np.exp(-q * 60)) * np.exp(-q * 7)
        cues[first:first + len(q)] += amplitude * np.sin(2 * np.pi * frequency * q) * envelope

    # A short, rounded brand chime when the closing wordmark arrives.
    first = int((26.0 + 5 / 30) * SAMPLE_RATE)
    q = np.arange(int(0.62 * SAMPLE_RATE), dtype=np.float64) / SAMPLE_RATE
    envelope = (1 - np.exp(-q * 34)) * np.exp(-q * 4.8)
    chime = np.sin(2 * np.pi * 659.25 * q) + 0.36 * np.sin(2 * np.pi * 987.77 * q)
    cues[first:first + len(q)] += 0.050 * chime * envelope

    stereo = np.column_stack((cues, np.roll(cues, int(SAMPLE_RATE * 0.009))))
    pcm = np.int16(np.clip(stereo, -1, 1) * 32767)
    with wave.open(str(destination), "wb") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(pcm.tobytes())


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
        bed = folder / "ambient-bed.wav"
        cues = folder / "sound-effects.wav"
        source_video = folder / "before.h264"
        output_video = folder / "after.h264"
        synthesize_bed(bed)
        synthesize_cues(cues)
        bed_lufs = audio_loudness(bed, filter_audio=f"volume={BED_GAIN},ebur128=framelog=verbose")
        separation = bed_lufs - voice_lufs
        if not -25.0 <= separation <= -19.0:
            raise RuntimeError(f"Ambient bed is {separation:.1f} dB relative to voice; expected -22 +/-3 dB")
        run([
            "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(master), "-i", str(bed), "-i", str(cues),
            "-filter_complex", f"[1:a:0]volume={BED_GAIN}[bed];[0:a:0][bed][2:a:0]amix=inputs=3:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=30,atrim=end_sample=1440000,asetpts=PTS-STARTPTS[mix]",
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
        raise RuntimeError("Mixed audio peak exceeded the -0.5 dBFS safety ceiling")
    print(f"master_sha256={actual_master_hash}")
    print(f"video_stream_sha256={after_hash} (identical before/after)")
    print(f"voice_lufs={voice_lufs:.1f}")
    print(f"ambient_lufs={bed_lufs:.1f}")
    print(f"ambient_minus_voice_db={separation:.1f}")
    print("sound_effects=three original soft cues at product reveal, actual match, and logo arrival")
    print(f"mixed_peak_dbfs={float(peak_matches[-1]):.2f}")
    print(f"audio_stream_duration_s={audio_duration:.6f} (AAC packet padding is limited to 25 ms)")
    print(f"output_sha256={sha256(target)}")
    print(f"output_bytes={target.stat().st_size}")


if __name__ == "__main__":
    main()
