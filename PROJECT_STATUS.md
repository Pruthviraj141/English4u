# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation
- **US Narration (`kokoro:us`):** 464 clips (5,621,784 bytes) versioned in `public/narration/us/`.
- **GB Narration (`kokoro:gb`):** 464 clips (5,803,008 bytes) versioned in `public/narration/gb/`.
- **Workflow Split:** `.github/workflows/narration.yml` handles incremental narration generation; `.github/workflows/android.yml` builds directly from versioned assets (~2 min).
- **Previous Android Build:** [run 52262068499](https://github.com/Pruthviraj141/English4u/actions/runs/52262068499) (`15,109,180` bytes).
- **Latest Upgrade (pushing now):**
  - Restored the **exact original Codex mascot/logo SVG** geometry (`Illustration.tsx`) with subtle blink, bob/hop, speaking mouth, note drift, and peek-in spring.
  - Added `<VoiceWave />` (7 reactive pill bars driven by `--input-level` while speaking and gentle wave while TTS plays).
  - Added card-deck slide transitions (`AnimatePresence`), flying `+1` pill, coach reaction popups (*"Nice!"*, *"Smooth!"*, *"3 in a row!"*, etc.), and unit-track shimmer sweep.
  - Added tactile Duolingo-style 3D press collapse on buttons/mic and active bottom-nav icon pop.
  - Added daily goal 100% golden shimmer, active streak flame flicker, and staggered spring rise on weekly bars (`Progress.tsx`).
  - Added animated SVG `<ScoreRing />` + bouncy milestone stamp badge on `Report.tsx`.
  - Added pure Web Audio synthesized SFX (`src/services/sfx.ts`, zero audio files) with a `Sound effects` toggle in Settings.
  - Kept 1.5s `Pruthvi141` launch splash screen, pure neutral black dark mode (`#0D0D0D`/`#171717`), and fast TTS → mic / end-of-speech timing.
