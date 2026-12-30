# English4u Voice Preview

Download **English4u-Voice-Preview.apk** from the Actions run and open that file in Android. If you use the **English4u-Voice-Preview-APK** ZIP instead, extract it first and open `app-debug.apk`. The Actions summary lists the APK size and SHA-256 checksum. Android shows it as **English4u Voice Preview**. Its package is `com.pruthviraj.english4u.voicepreview`, with its own local progress alongside your regular English4u install.

The Actions preview uses the runner’s debug certificate. Android requires the same signer to update an existing installation, and runners can generate different debug certificates. If Android reports a conflict with an older Voice Preview, removing that preview before reinstalling clears its local preview progress. Your regular English4u has a separate package and can stay installed.

## Choose a narrator

Settings previews each bundled voice with the same sentence. Android engines can also supply additional English options when their voice data is installed and marked for offline use. Pick a device voice and tap **Preview voice** to hear its sample.

**Settings → Microphone** shows whether the chosen recognition language or another English pack is installed. Download an offline speech recognition pack in the Android speech provider’s settings. Narrator voices and recognition packs are separate downloads.

Turn **Phrase pauses** on below the practice sentence to see slashes where the sentence has a comma or semicolon. You can toggle it while speaking. The marks are visual guides only.

## Physical Android check

The cloud checks use synthetic reference audio and mocked speech callbacks. The cloud has no attached phone, Android emulator, or KVM device. Install/start, real offline recognition, Bluetooth and wired route switching, narrator bleed, and first/last word retention still need a physical phone run.

The candidate now merges timestamped speech segments, pauses interrupted capture, offers installed offline Android narrators, keeps partial transcripts unscored, and supports reference replay during review. Picture cues follow sentence vocabulary and stay disabled during listening. Continue later keeps the current lesson and its in-memory recordings available until the session is closed.

- With the en-IN offline speech pack installed, turn on airplane mode and leave **Allow system recognition** off. Open a Journey sentence. Speak as the example ends and compare the first and last words in the transcript. Repeat at 1× and 2×, with speakers and headphones.
- Repeat on a device that uses the direct Android recognition route. Try a mid-sentence pause in a quiet room. If Android ends the turn early and the app says **Continue the sentence**, finish the rest of the sentence. Let the continuation time out once and confirm it stays on that sentence without a score. Leave one turn silent and verify it pauses without replaying.
- Play an example near a fan or television. Check whether the narrator or background words appear in the transcript. Inspect a sentence with a correction or a change in negation.
- Pause, replay, skip, and retry during a longer session. Put the app in the background during narration and during listening. Buffered capture can light Android's microphone indicator while the example plays, with the recognition gate closed. Check that the indicator clears when you pause or leave and that returning to the app leaves practice paused.
- In a buffered turn, try switching between the phone, a wired headset, and a Bluetooth headset. If Android changes the recording input while you speak, check that the app pauses, leaves the sentence unscored, and lets you resume on the current input. Repeat with Android’s microphone privacy switch.
- Test with microphone permission denied and again with the offline pack missing. Confirm the Settings guidance and test the direct system route only after enabling it.
- Complete a Journey level and reopen the preview to confirm that progress returns.

Open **Settings → Microphone → Recent voice timings** after a run. Subtract `audioEnded` from `gateRequested` using `appMs` to check app dispatch. In a buffered turn, subtract `gateOpened` from `captureAccepted` using `nativeMs` to check first-frame admission. `recognizerReady` comes from Android's speech service. Compare `firstPartial`, `lastContent`, `providerFinal`, and `nextAudioStarted` using one clock at a time. The timing list contains event names and times and lasts until the app closes.

## Animation references

- The practice buddy changes pose at actual media and recognition events. The mouth motion on bundled clips approximates talking using the player's playing and waiting signals. [Duolingo's public character animation article](https://blog.duolingo.com/world-character-visemes/)
- Original vectors use a shared contour and a small set of context-specific props. [Duolingo's character design article](https://blog.duolingo.com/building-character/) and [shape language article](https://blog.duolingo.com/shape-language-duolingos-art-style/)
- The scene keeps motion to bounded transforms and opacity changes. The reduced-motion setting replaces entrance and celebration movement with static poses. [web.dev animation guide](https://web.dev/articles/animations-guide)
