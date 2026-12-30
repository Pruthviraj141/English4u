"""Verify the files that will be uploaded, including independent audio and video clocks."""
import json
from pathlib import Path
import re
import subprocess

out = Path(__file__).resolve().parents[1] / "out"


def probe(path):
    return json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]
    ))


for name, resolution in [("English4u-Instagram-Reel.mp4", (1080, 1920)), ("English4u-X-Launch.mp4", (720, 1280))]:
    path = out / name
    meta = probe(path)
    video, sound = (next(item for item in meta["streams"] if item["codec_type"] == kind) for kind in ("video", "audio"))
    assert video["codec_name"] == "h264" and sound["codec_name"] == "aac", name
    assert (video["width"], video["height"]) == resolution, name
    assert video["pix_fmt"] == "yuv420p" and video["avg_frame_rate"] == "30/1", name
    assert int(video["nb_frames"]) == 900 and float(video["duration"]) == 30, name
    assert abs(float(sound["duration"]) - 30) <= 0.024, name
    assert abs(float(meta["format"]["duration"]) - 30) <= 0.024, name
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"], check=True)
    print(f"{name} | {path.stat().st_size:,} bytes | {resolution[0]} × {resolution[1]} | 900 frames | audio {sound['duration']} s")

cover = probe(out / "English4u-Cover.png")["streams"][0]
assert (cover["codec_name"], cover["width"], cover["height"]) == ("png", 1080, 1920)
subs = (out / "English4u-Captions.srt").read_text(encoding="utf-8").strip().split("\n\n")
last = "00:00:00,000"
for number, block in enumerate(subs, 1):
    i, times, line = block.split("\n", 2)
    start, end = times.split(" --> ")
    assert all(re.fullmatch(r"00:00:\d\d,\d\d\d", value) for value in (start, end))
    assert int(i) == number and last <= start < end <= "00:00:30,000" and line
    last = end
print(f"Cover 1080 × 1920 PNG | {len(subs)} timed caption cues")
