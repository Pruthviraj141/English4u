# English4u

English4u is a personal Android speaking app with guided repetition, speak-along recording, free speaking, and HR and technical interview practice. It starts in the app and keeps preferences and aggregate progress on the device. Session transcripts and recordings are temporary.

## Android APK

The English4u Android workflow produces the `English4u-Phase1-APK` artifact on pull requests, pushes to main, and manual runs. Download the artifact from the corresponding GitHub Actions run, unzip it, and open `app-debug.apk` on Android. Android may ask you to allow installs from the application that opened the APK. Debug signing can change between CI runs, so an existing installation may require an uninstall before an update.

## First device check

- Enable microphone access, listen to a complete reference, then say it back and open the report.
- Check Settings for offline recognition. Try an installed recognition language offline, then test the opt-in system recognizer if needed.
- In Speak along, use headphones and replay the captured attempt. Check pause, resume and Android Back.
- Complete a session, reopen the app and confirm Progress retained the session. Background the app mid-practice and confirm it pauses.

Phase 1 uses native Android speech services and a packaged library. See [content sources](CONTENT_SOURCES.md) for attribution. AI feedback, Groq and release signing are reserved for Phase 2.
