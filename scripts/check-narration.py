import json
from pathlib import Path
import re
import sys
import zipfile

from narration_catalog import daily_texts, journey_texts, legacy_texts

journey = set(journey_texts())
legacy = set(legacy_texts())
daily = set(daily_texts())
if len(daily) != len(daily_texts()) or daily & (journey | legacy):
    raise ValueError("Expected distinct new Daily Practice texts")
if len(journey) != 1000 or journey & legacy:
    raise ValueError("Expected 1,000 distinct Journey texts separate from the original library")

path = Path(sys.argv[1])
with zipfile.ZipFile(path) as apk:
    names = set(apk.namelist())
    for accent in ("us", "gb"):
        prefix = f"assets/public/narration/{accent}/"
        index_name = prefix + "index.json"
        if index_name not in names:
            raise ValueError(f"Missing {accent} narration pack")
        manifest = json.loads(apk.read(index_name))
        missing = (legacy | journey | daily) - manifest.keys()
        if missing:
            raise ValueError(f"{accent}: {len(missing)} required narration texts missing")
        size = 0
        for filename in set(manifest.values()):
            if not re.fullmatch(r"[a-f0-9]{24}\.mp3", filename):
                raise ValueError(f"Invalid narration filename: {filename}")
            clip = apk.getinfo(prefix + filename)
            if clip.file_size < 300:
                raise ValueError(f"Empty narration clip: {filename}")
            size += clip.file_size
        print(f"Verified {accent}: {len(legacy)}/{len(legacy)} original texts, {len(journey)}/1000 Journey texts, {len(daily)}/{len(daily)} new Daily Practice texts, {size} audio bytes")
print(f"APK size: {path.stat().st_size:,} bytes")
