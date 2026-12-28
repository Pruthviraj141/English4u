import json
from pathlib import Path
import re
import sys
import zipfile

from narration_catalog import journey_texts, legacy_texts

journey = set(journey_texts())
legacy = set(legacy_texts())
if len(journey) != 1000 or journey & legacy:
    raise ValueError("Expected 1,000 distinct Journey texts separate from the original library")

path = Path(sys.argv[1])
with zipfile.ZipFile(path) as apk:
    names = set(apk.namelist())
    for accent in ("us", "gb"):
        prefix = f"assets/public/narration/{accent}/"
        index_name = prefix + "index.json"
        if index_name not in names:
            if accent == "us":
                raise ValueError("Missing required US narration pack")
            print("WARNING: British Kokoro narration omitted")
            continue
        manifest = json.loads(apk.read(index_name))
        missing_legacy = legacy - manifest.keys()
        missing_journey = journey - manifest.keys()
        if missing_legacy or (accent == "us" and missing_journey):
            raise ValueError(f"{accent}: {len(missing_legacy)} existing and {len(missing_journey)} Journey texts missing")
        if missing_journey:
            print(f"WARNING: {len(missing_journey)} British Journey clips missing; the app uses packaged US audio for those items")
        size = 0
        for filename in set(manifest.values()):
            if not re.fullmatch(r"[a-f0-9]{24}\.mp3", filename):
                raise ValueError(f"Invalid narration filename: {filename}")
            clip = apk.getinfo(prefix + filename)
            if clip.file_size < 300:
                raise ValueError(f"Empty narration clip: {filename}")
            size += clip.file_size
        print(f"Verified {accent}: {len(legacy)}/{len(legacy)} original texts, {len(journey) - len(missing_journey)}/1000 Journey texts, {size} audio bytes")
print(f"APK size: {path.stat().st_size:,} bytes")
