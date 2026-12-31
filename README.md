# English4u

English4u is an Android app for getting comfortable speaking English out loud. Start with one sentence you might actually need, hear how it sounds, then say it yourself.

<p>
  <a href="https://pruthviraj141.github.io/website-to-apk/#english4u"><strong>Download for Android ↓</strong></a>
  &nbsp;·&nbsp;
  <a href="CONTENT_SOURCES.md">Read the lesson sources</a>
</p>

The public APK supports Android 7.0 and newer. If Android rejects an update over an older debug build, you'll need to uninstall that copy before installing the signed release. Uninstalling removes local progress.

<img src="docs/media/practice-tour.gif" width="300" alt="Animated tour of the English4u home screen, Fluency Journey, and a lesson preview">

## Try one sentence

> Could we move it to Saturday? I have a deadline on Friday.

Listen once for the pause between the request and the reason. Say the line back in your own voice. Then change the day and the reason to something you'd actually say. The pattern is still there when the script is gone.

In **Guided Repetition**, wait for the narration to finish before you speak. In **Speak Along**, use headphones and follow just behind the voice. The practice report shows words Android recognised and where the transcript differed. Use those differences as a cue for another try. Speech recognition can mishear you, especially in a noisy room.

## What you can practise

| Mode | Where to start |
| --- | --- |
| **Daily Practice** | Pick a topic for a short round or keep going in Unlimited Practice. Each of the 12 topics has at least 100 intermediate sentences. |
| **Fluency Journey** | Follow 100 levels with 1,000 sentences, from daily routines and travel to work and interviews. Finish a level with an optional prompt in your own words. |
| **Free Speaking** | Pick a prompt and practise explaining an idea without a script. |
| **Interview Practice** | Rehearse HR and technical questions, including how to describe your work and talk through a problem. |

The app comes with **1,777 lines of offline narration**, each available in American and British Kokoro voices. Slow the routine down by replaying a line, or raise playback from 1× to 2× when you're ready. Offline speech recognition depends on the English language packs installed on your Android device. Core practice needs no account. Progress stays on your device, and AI coaching and cloud transcription are optional.

## Where the sentences came from

The first library mixed original examples with conversational lines selected from Tatoeba's CC0 English export. Each imported line keeps its source ID, licence, and contributor credit. Daily Practice adds 313 original sentences and draws on Journey so a familiar phrase can turn up in a different situation.

The [NGSL-Spoken list](https://www.newgeneralservicelist.com/ngsl-spoken) helped put common spoken words first. The [Council of Europe’s CEFR framework](https://www.coe.int/en/web/common-european-framework-reference-languages) guided the progression from everyday requests to giving reasons and weighing options. For Journey, [ICE India](https://www.ice-corpora.uzh.ch/en/joinice/Teams/iceind.html) and [Claudia Lange’s work on spoken Indian English](https://www.benjamins.com/catalog/veaw.g45) informed the choice of register and situations. Journey's practice lines were written for the course.

A useful line gives you something to do with it. Ask for clarification. Move a meeting without sounding abrupt. Explain why you made a choice. Connected lessons give you a chance to repeat the same kind of speaking task in a new setting, then answer in your own words. See the [content notes](CONTENT_SOURCES.md) for the shadowing and task repetition references, corpus details, and narration credits.

## Run it locally

The app uses React, TypeScript, Vite, and Capacitor. Use Node.js 22 for the web preview.

```sh
npm ci
npm run dev
```

Use the Android APK to try microphone capture and native speech recognition. [GitHub Actions](https://github.com/Pruthviraj141/English4u/actions/workflows/android.yml) builds the APK and checks that the narration packs are included. See [the optional coach setup](worker/README.md) if you want to run your own backend.
