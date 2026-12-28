# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation
- **Run `52248123036`:** `narration (us)` succeeded in 9m 33s (464 clips, 5.62 MB). `narration (gb)` timed out at 25m because `apt-get` stalled 22m 45s on a slow Ubuntu mirror.
- **US Narration:** Recovered from artifact `English4u-narration-us` into `public/narration/us/` and verified (464/464 clips, valid SHA-256 hashes and sizes).
- **Workflow Split:**
  - `.github/workflows/narration.yml` (`workflow_dispatch`) handles incremental Kokoro generation with bounded 5m dependency install, HF/pip caches, and 60m safety timeout.
  - `.github/workflows/android.yml` builds the Android APK directly from versioned `public/narration/` assets without regenerating audio.
- **Voice Availability:** `src/services/audio.ts` probes `narration/{accent}/index.json` so unavailable studio voices are never shown in Settings or Lesson Picker.

## Next Steps
1. Run `npm run check && npm test` locally.
2. Push workflow + US narration assets, trigger `narration.yml` for `gb` on GitHub Actions, and recover `English4u-narration-gb`.
3. Commit `public/narration/gb/`, run final `android.yml` build, and verify APK + artifact links.
