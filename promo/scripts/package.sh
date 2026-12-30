#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
master=out/English4u-Instagram-Reel.mp4
ffmpeg -v error -y -i "$master" -map 0 -c copy -movflags +faststart out/reel.fast.mp4
mv out/reel.fast.mp4 "$master"
ffmpeg -v error -y -i "$master" -vf scale=720:1280:flags=lanczos -c:v libx264 -threads 2 \
  -preset medium -crf 19 -profile:v high -level:v 4.0 -pix_fmt yuv420p -c:a copy -movflags +faststart \
  out/English4u-X-Launch.mp4
python scripts/verify.py
