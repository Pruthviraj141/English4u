# English4u launch video

Independent 30-second vertical video. Android and the lesson packs are upstream of this project and remain in the app tree. The promotional workflow runs on pushes to `promo/english4u-30s`.

## Reproduce

Install the locked dependencies from this directory. Python 3.12, Node 22 and FFmpeg are used on the runner. The SHA-256 manifest pins the Kokoro weights and voice pack. They are cached outside the repository.

```sh
npm ci
python -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements.txt
bash scripts/fetch-model.sh /tmp/english4u-kokoro
.venv/bin/python scripts/narrate.py --cache /tmp/english4u-kokoro
npm run check
npm run render -- --license-key=free-license
npm run cover
bash scripts/package.sh
```

`npm run frames` renders representative frames for inspection. If the bundled Chromium host is unreachable, an installed Chromium build can be supplied with `--browser-executable=/path/to/chromium`. The four deliverables appear under `out/`. FFmpeg muxes the original voice track with the Reel and transcodes that master for X.

## Sources

- Remotion 4.0.552, used under its Free License for an individual project. The installed package contains the license. Official agent skills came from [remotion-dev/skills](https://github.com/remotion-dev/skills/tree/f5a5c35113cc558a1cadb5c2c1201adbdba368e3).
- Kokoro v1.0 uses the [Kokoro-82M model](https://huggingface.co/hexgrad/Kokoro-82M) under Apache-2.0, with the [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) MIT runtime and published weights. Local sample candidates were `af_heart` and `bf_emma`. The former was chosen for its longer pauses and lower peaks in the comparison sample. The voice has a US accent. Indian English refers to the practice content. The render has no music.
- The live app images came from the verified `79b1c67` build, captured at 2x on a 360px mobile viewport using Playwright and synthetic recognition callbacks. The opening Travel example is the intermediate sentence [Tatoeba 11297654](https://tatoeba.org/en/sentences/show/11297654) from `src/data/sentences.json`. Cue highlights, the transcript match, and automatic advance are captured app states for the demo. They are not claims about recognition accuracy.
- Topic text comes from the app’s everyday sentences, Daily Practice bank, and interview prompts. Fonts, palette and buddy artwork follow the app’s DM Sans, Plus Jakarta Sans, and original `Illustration.tsx`. The Fluency Journey capture uses a fresh profile with zero completions.
