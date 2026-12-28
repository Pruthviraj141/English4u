import json
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as apk:
    for accent in ("us", "gb"):
        prefix = f"assets/public/narration/{accent}/"
        manifest = json.loads(apk.read(prefix + "index.json"))
        if len(manifest) < 390:
            raise ValueError(f"Incomplete {accent} pack")
        size = 0
        for filename in manifest.values():
            clip = apk.getinfo(prefix + filename)
            if clip.file_size < 300:
                raise ValueError(f"Empty narration clip: {filename}")
            size += clip.file_size
        print(f"Verified {accent}: {len(manifest)} packaged clips, {size} bytes")
