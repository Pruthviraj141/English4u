import json
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as apk:
    names = set(apk.namelist())
    for accent in ("us", "gb"):
        prefix = f"assets/public/narration/{accent}/"
        index_name = prefix + "index.json"
        if index_name not in names:
            if accent == "us":
                raise ValueError("Missing required US narration pack")
            print(f"WARNING: {accent} narration pack is missing; falling back to US/system voices.")
            continue
        manifest = json.loads(apk.read(index_name))
        if len(manifest) < 390:
            raise ValueError(f"Incomplete {accent} pack ({len(manifest)} clips)")
        size = 0
        for filename in manifest.values():
            clip = apk.getinfo(prefix + filename)
            if clip.file_size < 300:
                raise ValueError(f"Empty narration clip: {filename}")
            size += clip.file_size
        print(f"Verified {accent}: {len(manifest)} packaged clips, {size} bytes")
