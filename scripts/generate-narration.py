"""Generate the reviewed Kokoro reading pack on the Android CI runner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline
import numpy as np
import torch

from narration_catalog import daily_texts, journey_texts, legacy_texts

REPO = "hexgrad/Kokoro-82M"
REVISION = "f3ff3571791e39611d31c381e3a41a3af07b4987"
ACCENTS = {"us": ("a", "af_heart"), "gb": ("b", "bf_emma")}
ROOT = Path(__file__).resolve().parents[1]


def download(name):
    return hf_hub_download(REPO, name, revision=REVISION)


def main(accent, artifact_dir):
    lang, voice = ACCENTS[accent]
    texts = dict.fromkeys([*legacy_texts(), *journey_texts(), *daily_texts()])
    out = ROOT / "public/narration" / accent
    out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    torch.set_num_interop_threads(1)
    pipeline = None
    generated = 0
    if artifact_dir:
        artifact_dir.mkdir(parents=True, exist_ok=True)
    index_path = out / "index.json"
    manifest = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
    for index, text in enumerate(texts, start=1):
        key = hashlib.sha256(f"{REVISION}|kokoro-0.9.4|mp3-28k|{voice}|{text}".encode()).hexdigest()[:24]
        filename = f"{key}.mp3"
        path = out / filename
        if not path.is_file() or path.stat().st_size < 300:
            if pipeline is None:
                model = KModel(repo_id=REPO, config=download("config.json"), model=download("kokoro-v1_0.pth")).eval()
                pipeline = KPipeline(lang_code=lang, repo_id=REPO, model=model, device="cpu")
                pack = torch.load(download(f"voices/{voice}.pt"), map_location="cpu", weights_only=True)
            with torch.inference_mode():
                pieces = [result.audio.cpu().numpy() for result in pipeline(text, voice=pack) if result.audio is not None]
            if not pieces:
                raise RuntimeError(f"No speech output for entry {index}")
            audio = np.concatenate(pieces)
            if not np.isfinite(audio).all() or not np.max(np.abs(audio)) > .001:
                raise RuntimeError(f"Invalid speech output for entry {index}")
            temp = path.with_suffix(".tmp")
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                            "-f", "f32le", "-ar", "24000", "-ac", "1", "-i", "pipe:0",
                            "-codec:a", "libmp3lame", "-b:a", "28k", "-f", "mp3", str(temp)],
                           input=audio.astype("<f4").tobytes(), check=True)
            temp.replace(path)
            generated += 1
            if artifact_dir:
                shutil.copyfile(path, artifact_dir / filename)
        manifest[text] = filename
        if index % 50 == 0:
            print(f"{accent}: {index}/{len(texts)}", flush=True)
    temporary_index = index_path.with_suffix(".tmp")
    temporary_index.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    temporary_index.replace(index_path)
    if artifact_dir:
        shutil.copyfile(index_path, artifact_dir / "index.json")
    print(f"{accent}: {generated} generated; {len(texts) - generated} reused", flush=True)
    size = sum(clip.stat().st_size for clip in out.glob("*.mp3"))
    if size > 30 * 1024 * 1024:
        print(f"WARNING: {accent} pack exceeds the 30 MiB size target ({size} bytes)", flush=True)
    print(f"{accent}: {len(manifest)} clips, {size} bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("accent", choices=ACCENTS)
    parser.add_argument("--artifact-dir", type=Path, help="Export new clips and the complete manifest")
    args = parser.parse_args()
    main(args.accent, args.artifact_dir)
