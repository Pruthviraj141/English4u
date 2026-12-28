# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation
- **Fluency Journey:** 100 levels, 1,000 authored sentences + 464 core lines, all packaged with US and GB Kokoro audio (`a87c893`, APK ~47.7 MiB).
- **Speech Endpointing Fix (`src/lib/speech-endpoint.ts`, `src/services/speech.ts`, `src/features/practice/Session.tsx`):**
  - Switched Android recognition to `partialResults: true` + `keepListeningMs` (Android 13+ segmented sessions) with generous `allowForSilence` (`3200ms` shadowing / `2800ms` free & interview).
  - Lowered audio-level hysteresis thresholds (`0.18` on / `0.12` hold) and treated partial transcript updates as activity so natural pauses/breaths never cut a sentence off.
  - Added smart sentence completion detection (`950ms` crisp close once complete; `3200ms` mid-sentence; `3600ms` for <2 words; `3400ms` free speaking).
  - Added real-time matched-word highlighting and live word count while listening.
  - Added unit tests in `scripts/core.test.mjs` (5/5 passing).
- **Lightweight SVG & Flying Animations (`src/components/Illustration.tsx`, `src/features/journey/Journey.tsx`, `src/features/journey/journey.css`, `src/styles/app.css`):**
  - GPU-only mascot animations per state (listening head-sway & ear-cup pulse, speaking bounce & dual wave arcs, interview briefcase bob, celebrate hop & burst rays).
  - Added `FlyingSky` `journey` variant with flapping birds, paper-plane contrails, floating music notes, and spinning sparkles.
  - Added Journey S-curve path draw-in, tactile node shadows, `scaleX` progress bar, and suggested-node invitation pulse ring (neutral dark mode, zero green glow, respects reduced motion).

## Next Step
- Push commit to `english4u-phase-2`, watch `English4u Android`, verify APK artifact, and return download link.
