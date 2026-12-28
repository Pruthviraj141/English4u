# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Current Situation
- **US Narration (`kokoro:us`):** 464 clips (5,621,784 bytes) versioned in `public/narration/us/`.
- **GB Narration (`kokoro:gb`):** 464 clips (5,803,008 bytes) versioned in `public/narration/gb/`.
- **Workflow Split:** `.github/workflows/narration.yml` handles incremental narration generation; `.github/workflows/android.yml` builds the APK directly from versioned assets (~2 min).
- **Previous Android Build:** [run 52258710395](https://github.com/Pruthviraj141/English4u/actions/runs/52258710395) (`15,106,956` bytes).
- **Latest Polish Pass (pushing now):**
  - 1.5s animated launch splash screen showing `Pruthvi141` on every open.
  - Upgraded SVG mascot (blinking, wing flaps, bob/hop, speaking mouth, listening headphones + floating notes, sparkles) and lightweight GPU-composited `<FlyingSky />` birds/planes/notes/sparks across Splash, Home, Practice, Session, and Report (hidden under reduced motion).
  - Celebratory `<SparkBurst />` on sentence completion and session report.
  - Pure neutral black dark mode (`#0D0D0D` base, `#171717` surface, no green tint/glow).
  - Faster TTS → mic handoff and end-of-speech detection: `countdown` 450ms, `confirm()` auto-advance 340ms, retry 220ms, Android `allowForSilence` (`900ms` shadowing, `1400ms` free/interview), plus JS `audioLevel` silence safety net (`1150ms` shadowing, `2600ms` free/interview).
