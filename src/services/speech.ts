import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { native } from './audio'

const InstalledSpeech = registerPlugin<{ languages(options: { locale: string }): Promise<{ languages: string[] }> }>('InstalledSpeech')
const normalizedLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()

export async function speechStatus(locale: string) {
  if (!native) return { available: false, offline: false, permission: 'Android only', languages: [] as string[], systemLanguages: [] as string[] }
  const [{ available }, { speechRecognition }, installed, system] = await Promise.all([
    SpeechRecognition.available(),
    SpeechRecognition.checkPermissions(),
    InstalledSpeech.languages({ locale }).catch(() => ({ languages: [] as string[] })),
    SpeechRecognition.getSupportedLanguages().catch(() => ({ languages: [] as string[] })),
  ])
  const offline = installed.languages.some(language => normalizedLocale(language) === normalizedLocale(locale))
  const languages = [...new Set([...installed.languages, ...system.languages])]
  return { available: available || offline, offline, permission: speechRecognition, languages, systemLanguages: system.languages }
}
export async function prepareSpeech(locale: string, allowNetwork: boolean) {
  const status = await speechStatus(locale)
  if (!status.available) throw new Error(native ? 'Android speech recognition is unavailable.' : 'Use the Android app for microphone practice.')
  if (!status.offline && !allowNetwork) throw new Error('Offline recognition is unavailable for this language. Enable system recognition in Settings or install an offline language pack.')
  if (!status.offline && status.systemLanguages.length && !status.systemLanguages.some(language => normalizedLocale(language) === normalizedLocale(locale) || normalizedLocale(language) === 'en')) {
    throw new Error('Choose a recognition language supported by your system in Settings.')
  }
  let permission = status.permission
  if (permission === 'prompt' || permission === 'prompt-with-rationale') {
    permission = (await SpeechRecognition.requestPermissions()).speechRecognition
  }
  if (permission !== 'granted') throw new Error('Allow microphone access in Android app settings and try again.')
  return status.offline
}
export interface Capture {
  result: Promise<{ text: string; seconds: number }>
  finish: () => void
  cancel: () => Promise<void>
}
export class NoSpeech extends Error {
  constructor() { super('No speech was recognised.') }
}

export class RecognitionInterrupted extends Error {}

let recognizerBlocked = false

export function listen(
  locale: string,
  offline: boolean,
  seconds: number,
  ready: () => void,
  meter: (level: number) => void,
  endpointing = 0,
  autoStopMs = 0,
): Capture {
  const handles: PluginListenerHandle[] = []
  let cancelled = false
  let startRequested = false
  let settled = false
  let sessionId: number | undefined
  let voicedMs = 0
  let lastLevelAt = 0
  let lastWasVoiced = false
  let lastVoicedAt = 0
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout>
  let stopDeadline: ReturnType<typeof setTimeout>
  let terminated!: () => void
  const released = new Promise<void>(resolve => { terminated = resolve })
  let resolve!: (data: { text: string; seconds: number }) => void
  let reject!: (error: Error) => void
  const result = new Promise<{ text: string; seconds: number }>((ok, fail) => { resolve = ok; reject = fail })

  async function waitForRelease() {
    if (!startRequested || sessionId === undefined) return
    let deadline: ReturnType<typeof setTimeout> | undefined
    const ended = await Promise.race([
      released.then(() => true),
      new Promise<boolean>(resolve => { deadline = setTimeout(() => resolve(false), 3200) }),
    ])
    clearTimeout(deadline)
    if (!ended) {
      // Starting again with an unknown native owner can interrupt a later attempt.
      recognizerBlocked = true
      throw new Error('Android did not release the microphone. Reopen English4u to try again.')
    }
  }

  async function settle(data?: { text: string; seconds: number }, error?: Error) {
    if (settled) return
    settled = true
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    clearTimeout(silenceTimer)
    try {
      await waitForRelease()
    } catch (failure) {
      error = failure as Error
    }
    await Promise.allSettled(handles.splice(0).map(handle => handle.remove()))
    meter(0)
    if (error) reject(error)
    else if (data) resolve(data)
  }

  async function abort(error: Error) {
    cancelled = true
    if (startRequested) await SpeechRecognition.forceStop({ timeout: 150 }).catch(() => {})
    if (sessionId === undefined) {
      // A bridged start/stop may still have its lifecycle events queued on Android.
      if (startRequested) await Promise.race([released, new Promise<void>(resolve => setTimeout(resolve, 200))])
      if (sessionId === undefined && startRequested) recognizerBlocked = true
    }
    await settle(undefined, error)
    await result.catch(() => {})
  }

  function finish() {
    if (settled || cancelled || !startRequested || stopDeadline !== undefined) return
    clearTimeout(timer)
    clearTimeout(silenceTimer)
    stopDeadline = setTimeout(() => {
      void abort(new Error('The speech service stopped responding. Try again.'))
    }, 4500)
    void SpeechRecognition.stop().catch(() => {
      void abort(new Error('The speech service was interrupted. Try again.'))
    })
  }

  const add = async (registration: Promise<PluginListenerHandle>) => {
    const handle = await registration
    if (settled) await handle.remove()
    else handles.push(handle)
  }
  void (async () => {
    try {
      if (recognizerBlocked) throw new Error('Reopen English4u to release the microphone before trying again.')
      await Promise.all([
        add(SpeechRecognition.addListener('listeningState', event => {
          if (startRequested && sessionId === undefined && (event.state === 'startingListening' || event.state === 'started')) {
            sessionId = event.sessionId
          }
          if (sessionId === undefined || event.sessionId !== sessionId) return
          if (event.state === 'stopped') terminated()
          if (event.state === 'started' && !cancelled && stopDeadline === undefined) {
            clearTimeout(timer)
            timer = setTimeout(finish, seconds * 1000)
            ready()
          }
        })),
        add(SpeechRecognition.addListener('audioLevel', ({ level }) => {
          if (settled || cancelled || sessionId === undefined) return
          const now = performance.now()
          const voiced = level >= .3
          if (lastWasVoiced && lastLevelAt) voicedMs += Math.min(180, now - lastLevelAt)
          lastWasVoiced = voiced
          lastLevelAt = now
          if (voiced) {
            lastVoicedAt = now
            clearTimeout(silenceTimer)
            silenceTimer = undefined
          } else if (autoStopMs > 0 && voicedMs >= 260 && lastVoicedAt > 0 && stopDeadline === undefined && !silenceTimer) {
            // Safety net for Android ROMs/engines that ignore EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS.
            const remaining = Math.max(80, autoStopMs - (now - lastVoicedAt))
            silenceTimer = setTimeout(() => {
              silenceTimer = undefined
              if (!settled && !cancelled && performance.now() - lastVoicedAt >= autoStopMs - 60) finish()
            }, remaining)
          }
          meter(level)
        })),
      ])
      if (settled || cancelled) return
      startRequested = true
      timer = setTimeout(() => void abort(new Error('The microphone did not start. Try again.')), 12000)
      const { matches } = await SpeechRecognition.start({
        language: locale, maxResults: 1, popup: false, partialResults: false, allowForSilence: endpointing,
        useOnDeviceRecognition: offline,
      })
      if (cancelled) return
      const text = matches?.[0]?.trim()
      if (!text) await settle(undefined, new NoSpeech())
      else await settle({ text, seconds: voicedMs / 1000 })
    } catch (error) {
      if (cancelled) return
      const message = error instanceof Error ? error.message : String(error)
      const failure = /no match|speech timeout|no speech|ERROR_NO_MATCH|ERROR_SPEECH_TIMEOUT/i.test(message)
        ? new NoSpeech()
        : !recognizerBlocked && /busy|server disconnected|service disconnected/i.test(message)
          ? new RecognitionInterrupted('Android speech recognition was interrupted. Try again.')
          : new Error(recognizerBlocked ? message : 'The speech service could not finish. Check the language and microphone, then try again.')
      await settle(undefined, failure)
    }
  })()
  return { result, cancel: () => abort(new Error('Listening stopped.')), finish }
}
