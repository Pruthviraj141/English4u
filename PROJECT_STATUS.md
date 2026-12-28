# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation (Completed)
- **US Narration (`kokoro:us`):** 464 clips (5,621,784 bytes) versioned in `public/narration/us/`.
- **GB Narration (`kokoro:gb`):** 464 clips (5,803,008 bytes) versioned in `public/narration/gb/`.
- **Latest Android Build:** [run 52265084744](https://github.com/Pruthviraj141/English4u/actions/runs/52265084744) succeeded (`build` 2m 05s, `visual-smoke` 49s).
- **APK:** `English4u-Phase2-APK` (ID `18038256350`, `15,112,055` bytes, ~14.41 MiB) verified with both US and GB Kokoro voice packs.
- **Included in commits `6be7a23` + `800567c`:**
  - Restored exact original Codex mascot/logo SVG (`Illustration.tsx`) with blink, bob/hop, speaking mouth, note drift, and peek-in spring.
  - `<VoiceWave />` (7 reactive pill bars driven by `--input-level` while speaking and gentle wave during TTS).
  - Card-deck slide transitions (`AnimatePresence`), flying `+1` pill, coach reaction popups (*"Nice!"*, *"Smooth!"*, *"3 in a row!"*, etc.), and unit-track shimmer sweep.
  - Duolingo-style 3D button/mic press collapse and active nav icon pop.
  - Daily goal 100% golden shimmer, active streak flame flicker, and staggered spring rise on weekly bars (`Progress.tsx`).
  - Animated SVG `<ScoreRing />` + bouncy milestone stamp badge on `Report.tsx`.
  - Pure Web Audio synthesized SFX (`src/services/sfx.ts`, zero audio files) with a `Sound effects` toggle in Settings.
  - Added Gradle dependency caching + Google Maven Central mirror in `.github/workflows/android.yml` to avoid Maven Central `429` rate limits.
  - Kept 1.5s `Pruthvi141` splash screen, pure neutral black dark mode (`#0D0D0D`/`#171717`), and fast TTS → mic / end-of-speech timing.
