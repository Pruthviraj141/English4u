# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Human-Pacing Prompt / Spec (Keep For All Future Changes)
> English4u is for real humans practising English aloud — never make it robotic.
> 1. Start the microphone immediately after narration ends and give a subtle haptic cue only when Android confirms `listeningState === 'started'`, so the first word is never missed.
> 2. If the user says nothing for 5 seconds (`NO_SPEECH_TIMEOUT_MS = 5000`), stop the mic cleanly and pause — never replay the sentence unless the user presses Replay.
> 3. Never cut off the last word with a 0ms kill: use a natural tail buffer (`750ms` when complete, `1100ms` >=78%, `2200ms` >=45%, `3200ms` <2 words / free speaking) and `allowForSilence: 2200ms` shadowing / `3200ms` free speaking.
> 4. Hold the green check / ding / `+1` celebration for a warm medium pace (`720ms` shadowing, `620ms` free/interview) before moving to the next card.
> 5. Defer `align()` scoring until the end of the session/level so card transitions stay smooth.
> 6. Preserve offline `en-IN` on devices that have it; fall back to another installed offline English pack or Android system recognition on other devices; never block bundled Kokoro audio behind mic failures.

## Current Situation
- **Fluency Journey:** 100 levels, 1,000 authored sentences + 464 core lines, all packaged with US (`22,195,584` bytes) and GB (`22,431,600` bytes) Kokoro audio.
- **v3.3 Human-Paced Speech & No Auto-Replay:** Pending CI build & Pages publish.
- **Sentence Naturalness Note:** Existing 1,464 sentences keep 100% of their bundled Kokoro audio intact. Any future wording rewrite of `sentences.json` or `journey.json` must be followed by an incremental `narration.yml` run for changed hashes.
