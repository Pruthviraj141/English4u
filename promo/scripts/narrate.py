"""Render the approved launch narration locally and derive captions from PCM timing."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from textwrap import fill
import wave

import espeakng_loader
import numpy as np
import onnxruntime
from kokoro_onnx import Kokoro
from phonemizer.backend.espeak.wrapper import EspeakWrapper

ROOT = Path(__file__).resolve().parents[1]
SAMPLE_RATE = 24000
ESPEAK = espeakng_loader.get_library_path()
os.environ["ESPEAK_DATA_PATH"] = espeakng_loader.get_data_path()
EspeakWrapper.set_library(ESPEAK)


def make_model(cache):
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = min(4, os.cpu_count() or 1)
    options.inter_op_num_threads = 1
    session = onnxruntime.InferenceSession(
        str(cache / "kokoro-v1.0.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
    )
    return Kokoro.from_session(session, str(cache / "voices-v1.0.bin"))


def generate(model, line, voice, locale):
    pcm, rate = model.create(line, voice=voice, speed=1.02, lang=locale)
    if rate != SAMPLE_RATE or not np.isfinite(pcm).all():
        raise ValueError("Invalid Kokoro PCM")
    audible = np.flatnonzero(np.abs(pcm) > 0.0025)
    if not len(audible):
        raise ValueError(f"No audible speech for {line!r}")
    return pcm[max(0, audible[0] - 360):audible[-1] + 1200]


def speech_fit(pcm, window):
    if len(pcm) <= window:
        return pcm
    ratio = len(pcm) / window * 1.025
    if ratio > 1.18:
        raise ValueError(f"Speech would need {ratio:.2f}x tempo. Edit the wording or timing.")
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0",
         "-af", f"atempo={ratio:.5f}", "-f", "f32le", "pipe:1"],
        input=pcm.astype("<f4").tobytes(), capture_output=True, check=True,
    )
    return np.frombuffer(result.stdout, dtype="<f4")


def wav(path, pcm):
    with wave.open(str(path), "wb") as output:
        output.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        output.writeframes(np.clip(pcm * 32767, -32768, 32767).astype("<i2").tobytes())


def clock(seconds):
    millis = round(seconds * 1000)
    hours, millis = divmod(millis, 3600000)
    mins, millis = divmod(millis, 60000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02}:{mins:02}:{secs:02},{millis:03}"


def main(cache, samples):
    model = make_model(cache)
    if samples:
        samples.mkdir(parents=True, exist_ok=True)
        sample = "You can read English. But when you speak, your mind goes blank. Built for speaking."
        for voice, locale in [("af_heart", "en-us"), ("bf_emma", "en-gb")]:
            pcm = generate(model, sample, voice, locale)
            wav(samples / f"{voice}.wav", pcm)
            print(voice, f"{len(pcm) / SAMPLE_RATE:.2f} seconds", flush=True)
        return

    lines = json.loads((ROOT / "scripts/narration.json").read_text())
    generated = ROOT / "public/generated"
    out = ROOT / "out"
    for folder in [generated, out]:
        folder.mkdir(parents=True, exist_ok=True)
    mix = np.zeros(30 * SAMPLE_RATE, dtype=np.float32)
    captions = []
    for line in lines:
        start = round(line["start"] * SAMPLE_RATE)
        window = round(line["end"] * SAMPLE_RATE) - start
        spoken = line.get("spoken", line["text"])
        pcm = speech_fit(generate(model, spoken, "af_heart", "en-us"), window)
        if len(pcm) > window:
            raise ValueError(f"{spoken!r} exceeded its time slot")
        mix[start:start + len(pcm)] = pcm
        end = (start + len(pcm)) / SAMPLE_RATE
        captions.append({"start": line["start"], "end": min(line["end"], end + 0.09), "text": line["text"]})
        print(f"{line['start']:05.2f}–{end:05.2f} {line['text']}", flush=True)

    wav(generated / "voice-raw.wav", mix)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(generated / "voice-raw.wav"),
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=8", "-ar", "48000", "-c:a", "pcm_s16le",
                    str(generated / "voice.wav")], check=True)
    (generated / "voice-raw.wav").unlink()
    (generated / "captions.json").write_text(json.dumps(captions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "English4u-Captions.srt").write_text("\n\n".join(
        f"{index}\n{clock(line['start'])} --> {clock(line['end'])}\n{fill(line['text'], width=36)}"
        for index, line in enumerate(captions, 1)
    ) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--samples", type=Path)
    args = parser.parse_args()
    main(args.cache, args.samples)
