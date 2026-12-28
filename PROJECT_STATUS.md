# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation
- **US Narration (`kokoro:us`):** Recovered from run `52248123036` into `public/narration/us/` (464 clips, 5.62 MB, verified).
- **GB Narration (`kokoro:gb`):** Generated in run `52256325520` (14m 32s) and downloaded into `public/narration/gb/`.
- **Workflow Split:**
  - `.github/workflows/narration.yml` (`workflow_dispatch`): incremental Kokoro generation with bounded 5m dependency install, HF/pip caches, and 60m safety ceiling.
  - `.github/workflows/android.yml`: builds Android APK directly from versioned `public/narration/` assets without regenerating audio.
- **Voice Availability:** `src/services/audio.ts` probes `narration/{accent}/index.json` so unavailable studio voices are never shown in Settings or Lesson Picker.

## Next Step
- Push `public/narration/gb/` and run the final `English4u Android` build.
