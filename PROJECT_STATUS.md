# English4u Project Status

Branch: `english4u-phase-2` | Repo: `Pruthviraj141/English4u` (Public)

## Human-Pacing Prompt / Spec (Keep For All Future Changes)
> English4u is for real humans practising English aloud — never make it robotic.
> 1. Start the microphone immediately after narration ends and give a subtle haptic cue only when Android confirms listening is ready (`ready` / `audioLevel`), so the first word is never missed.
> 2. If the user says nothing for 6.5s (`NO_SPEECH_TIMEOUT_MS = 6500`), stop cleanly and pause — never replay the sentence unless the user presses Replay.
> 3. Never clip the last word: use human tail buffers (`650ms` >=94% complete, `950ms` complete, `1800ms` >=78%, `2400ms` mid-sentence, `3200ms` <2 words, `2900ms` free speaking) plus a `1150ms` post-completion transcript cap (`COMPLETE_TRANSCRIPT_CAP_MS`) so ambient noise never traps the mic open.
> 4. Preserve `BufferedSpeechPlugin.java`, `shouldContinueShadowing()`, `joinSpeechTurns()`, and expanded Daily Practice (100+ intermediate sentences per topic).
> 5. Preserve offline `en-IN` on devices that have it; fall back gracefully to another offline English pack or Android system recognition on other devices; never block bundled Kokoro audio behind mic failures.

## Current Situation
- **v3.4 Speech Accuracy, Noise Handling, Fast Handoff, 1.00x–2.00x Speeds & Character Evolution:**
  - Multi-hypothesis Indian-English scoring (`maxResults: 3` + `pickBestCandidate` preferring exact matches over fuzzy matches) + expanded homophone aliases (`weather`/`whether`, `their`/`there`, `here`/`hear`, `week`/`weak`, etc.).
  - Anti-hang completion detection: 2-frame spike rejection (`voicedStreak >= 2`) + `COMPLETE_TRANSCRIPT_CAP_MS = 1150ms` cap once the target sentence is complete.
  - Faster narration→mic handoff: `muteRecognizerBeep: true` on `SpeechRecognition.start()` + deferred audio media teardown (`setTimeout(..., 0)` in `playClip()`).
  - Narration speeds expanded to **`1.00× · Default`, `1.25×`, `1.50×`, `1.75×`, `2.00×`** with `preservesPitch = true` (`webkitPreservesPitch = true`).
  - Character growth tiers (`mascotTier`: `starter` → `rising` star pin → `fluent` sky/gold scarf → `master` floating golden crown) with clear rank pills on Daily Practice (`Home`), `JourneyCard`, Journey chapter banner, and larger `68px` companion mascot in `Session`.
  - Fixed Home Daily Practice mascot CSS regression (`529dc0b`) where `.daily-mascot` wrapper bypassed `.daily>.illustration` positioning; verified in `360-home.png` (light) and `390-home.png` (dark).
  - All 8/8 unit tests pass; built in Android CI run `52581104358` (`59,194,692` bytes, `us` & `gb` verified: 464/464 original + 1000/1000 Journey + 313/313 new Daily Practice texts).
  - Published live as `v3.4` on `https://pruthviraj141.github.io/website-to-apk/#english4u` (Pages commit `7ce63fc`, deploy run `52582670646`, `HTTP/2 200`, `content-length: 59194692`).
