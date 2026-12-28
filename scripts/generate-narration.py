"""Generate the reviewed Kokoro reading pack on the Android CI runner."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline
import numpy as np
import torch

REPO = "hexgrad/Kokoro-82M"
REVISION = "f3ff3571791e39611d31c381e3a41a3af07b4987"
ACCENTS = {"us": ("a", "af_heart"), "gb": ("b", "bf_emma")}
ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src/data"


def download(name):
    return hf_hub_download(REPO, name, revision=REVISION)


def main(accent):
    lang, voice = ACCENTS[accent]
    texts = dict.fromkeys(
        [item["text"] for file in ("sentences.json", "conversation.json", "prompts.json")
         for item in json.loads((DATA / file).read_text())]
        + [text for lesson in json.loads((DATA / "connected.json").read_text())
           for text, _ in lesson["lines"]]
        + ["A little practice makes speaking feel easier."]
    )
    out = ROOT / "public/narration" / accent
    out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    torch.set_num_interop_threads(1)
    pipeline = None
    manifest = {}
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
        manifest[text] = filename
        if index % 50 == 0:
            print(f"{accent}: {index}/{len(texts)}", flush=True)
    for old_clip in out.glob("*.mp3"):
        if old_clip.name not in manifest.values():
            old_clip.unlink()
    (out / "index.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    size = sum(clip.stat().st_size for clip in out.glob("*.mp3"))
    if size > 10 * 1024 * 1024:
        raise RuntimeError(f"{accent} pack exceeds 10 MiB: {size} bytes")
    print(f"{accent}: {len(manifest)} clips, {size} bytes", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
