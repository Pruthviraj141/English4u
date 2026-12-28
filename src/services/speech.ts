import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { words } from '../lib/scoring'
import {
  adaptiveVoiceThresholds,
  combineTranscript,
  endpointSilenceMs,
  sentenceProgress,
} from '../lib/speech-endpoint'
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
  result: Promise<{ text: string; seconds: number; instant?: boolean }>
  finish: () => void
  cancel: () => Promise<void>
}
export interface ListenOptions {
  targetText?: string
  onPartial?: (text: string) => void
}
export class NoSpeech extends Error {
  constructor() { super('No speech was recognised.') }
}

export class RecognitionInterrupted extends Error {}

let recognizerBlocked = false
// Tracks background mic release after an instant Duolingo-style advance so the
// next microphone start (or narrator handoff) never overlaps a live recognizer.
let pendingRelease: Promise<void> = Promise.resolve()

export function listen(
  locale: string,
  offline: boolean,
  seconds: number,
  ready: () => void,
  meter: (level: number) => void,
  endpointing = 0,
  autoStopMs = 0,
  options: ListenOptions = {},
): Capture {
  const handles: PluginListenerHandle[] = []
  const targetText = options.targetText?.trim() ?? ''
  const hasTarget = targetText.length > 0
  let cancelled = false
  let startRequested = false
  let settled = false
  let instantTriggered = false
  let sessionId: number | undefined
  let voicedMs = 0
  let lastLevelAt = 0
  let lastWasVoiced = false
  let lastActivityAt = 0
  let noiseFloor = 0.08
  let levelSamples = 0
  let accumulated = ''
  let latestTranscript = ''
  let lastErrorCode = ''
  let lastErrorMessage = ''
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let finishDelayTimer: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout>
  let stopDeadline: ReturnType<typeof setTimeout>
  let terminated!: () => void
  const released = new Promise<void>(resolve => { terminated = resolve })
  let resolve!: (data: { text: string; seconds: number; instant?: boolean }) => void
  let reject!: (error: Error) => void
  const result = new Promise<{ text: string; seconds: number; instant?: boolean }>((ok, fail) => { resolve = ok; reject = fail })

  function currentSilenceBudget() {
    if (autoStopMs <= 0) return 0
    const progress = hasTarget && latestTranscript ? sentenceProgress(targetText, latestTranscript) : null
    const spokenCount = progress ? progress.spoken : (latestTranscript ? words(latestTranscript).length : 0)
    const smart = endpointSilenceMs(hasTarget, spokenCount, !!progress?.isComplete, progress?.ratio ?? 0)
    return hasTarget ? smart : Math.min(smart, Math.max(2200, autoStopMs))
  }

  function scheduleSilenceCheck() {
    clearTimeout(silenceTimer)
    silenceTimer = undefined
    if (settled || cancelled || instantTriggered || stopDeadline !== undefined || autoStopMs <= 0) return
    const hasSpoken = voicedMs >= 200 || latestTranscript.length > 0
    if (!hasSpoken || lastActivityAt <= 0) return
    const budget = currentSilenceBudget()
    if (budget <= 0) return
    const elapsed = performance.now() - lastActivityAt
    const remaining = Math.max(60, budget - elapsed)
    silenceTimer = setTimeout(() => {
      silenceTimer = undefined
      if (settled || cancelled || instantTriggered || stopDeadline !== undefined) return
      const currentBudget = currentSilenceBudget()
      const sinceActivity = performance.now() - lastActivityAt
      if (sinceActivity >= currentBudget - 50) finish()
      else scheduleSilenceCheck()
    }, remaining)
  }

  async function waitForRelease(timeoutMs = 3200) {
    if (!startRequested || sessionId === undefined) return
    let deadline: ReturnType<typeof setTimeout> | undefined
    const ended = await Promise.race([
      released.then(() => true),
      new Promise<boolean>(resolve => { deadline = setTimeout(() => resolve(false), timeoutMs) }),
    ])
    clearTimeout(deadline)
    if (!ended) {
      await SpeechRecognition.forceStop({ timeout: 150 }).catch(() => {})
      let graceDeadline: ReturnType<typeof setTimeout> | undefined
      const graceEnded = await Promise.race([
        released.then(() => true),
        new Promise<boolean>(resolve => { graceDeadline = setTimeout(() => resolve(false), 1200) }),
      ])
      clearTimeout(graceDeadline)
      if (!graceEnded) {
        recognizerBlocked = true
        throw new Error('Android did not release the microphone. Reopen English4u to try again.')
      }
    }
  }

  async function cleanupListeners() {
    await Promise.allSettled(handles.splice(0).map(handle => handle.remove()))
    meter(0)
  }

  async function settle(data?: { text: string; seconds: number; instant?: boolean }, error?: Error) {
    if (settled) return
    settled = true
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    clearTimeout(silenceTimer)
    clearTimeout(finishDelayTimer)
    try {
      await waitForRelease()
    } catch (failure) {
      error = failure as Error
    }
    await cleanupListeners()
    if (error) reject(error)
    else if (data) resolve(data)
  }

  function finishInstant(text: string) {
    if (settled || cancelled || instantTriggered) return
    instantTriggered = true
    settled = true
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    clearTimeout(silenceTimer)
    clearTimeout(finishDelayTimer)
    const duration = Math.max(0.4, voicedMs / 1000)
    meter(0)
    // Resolve immediately for zero-wait Duolingo-speed UI celebration & transition.
    resolve({ text, seconds: duration, instant: true })
    // Release Android's recognizer cleanly in the background; next turn awaits pendingRelease.
    const releaseTask = (async () => {
      try {
        await SpeechRecognition.stop().catch(() => SpeechRecognition.forceStop({ timeout: 150 }).catch(() => {}))
        await waitForRelease(1400)
      } catch {
        // recognizerBlocked will be reported cleanly on next listen() if needed.
      } finally {
        await cleanupListeners()
      }
    })()
    pendingRelease = releaseTask
  }

  async function abort(error: Error) {
    cancelled = true
    if (startRequested) await SpeechRecognition.forceStop({ timeout: 150 }).catch(() => {})
    if (sessionId === undefined) {
      if (startRequested) await Promise.race([released, new Promise<void>(resolve => setTimeout(resolve, 200))])
      if (sessionId === undefined && startRequested) recognizerBlocked = true
    }
    await settle(undefined, error)
    await result.catch(() => {})
  }

  function finish() {
    if (settled || cancelled || instantTriggered || !startRequested || stopDeadline !== undefined) return
    clearTimeout(timer)
    clearTimeout(silenceTimer)
    stopDeadline = setTimeout(() => {
      const text = latestTranscript.trim()
      if (text && !cancelled) void settle({ text, seconds: voicedMs / 1000 })
      else void abort(new Error('The speech service stopped responding. Try again.'))
    }, 3200)
    void SpeechRecognition.stop().catch(() => {
      const text = latestTranscript.trim()
      if (text && !cancelled) void settle({ text, seconds: voicedMs / 1000 })
      else void abort(new Error('The speech service was interrupted. Try again.'))
    })
  }

  function finalizeFromPartial() {
    if (settled || cancelled || instantTriggered) return
    clearTimeout(finishDelayTimer)
    finishDelayTimer = setTimeout(() => {
      if (settled || cancelled || instantTriggered) return
      const text = latestTranscript.trim()
      if (text) {
        void settle({ text, seconds: voicedMs / 1000 })
        return
      }
      const message = `${lastErrorCode} ${lastErrorMessage}`.trim()
      const failure = !message || /no match|speech timeout|no speech|ERROR_NO_MATCH|ERROR_SPEECH_TIMEOUT|CLIENT/i.test(message)
        ? new NoSpeech()
        : !recognizerBlocked && /busy|server disconnected|service disconnected|RECOGNIZER_BUSY/i.test(message)
          ? new RecognitionInterrupted('Android speech recognition was interrupted. Try again.')
          : new Error(recognizerBlocked ? message : 'The speech service could not finish. Check the language and microphone, then try again.')
      void settle(undefined, failure)
    }, 25)
  }

  const add = async (registration: Promise<PluginListenerHandle>) => {
    const handle = await registration
    if (settled) await handle.remove()
    else handles.push(handle)
  }

  void (async () => {
    try {
      await pendingRelease.catch(() => {})
      if (settled || cancelled) return
      if (recognizerBlocked) throw new Error('Reopen English4u to release the microphone before trying again.')
      await Promise.all([
        add(SpeechRecognition.addListener('listeningState', event => {
          if (startRequested && sessionId === undefined && (event.state === 'startingListening' || event.state === 'started')) {
            sessionId = event.sessionId
          }
          if (sessionId === undefined || event.sessionId !== sessionId) return
          if (event.state === 'stopped') {
            if (event.errorCode) lastErrorCode = event.errorCode
            terminated()
            finalizeFromPartial()
          }
          if (event.state === 'started' && !cancelled && !instantTriggered && stopDeadline === undefined) {
            clearTimeout(timer)
            timer = setTimeout(finish, seconds * 1000)
            ready()
          }
        })),
        add(SpeechRecognition.addListener('partialResults', event => {
          if (settled || cancelled || instantTriggered || !startRequested || event.forced) return
          const next = combineTranscript(
            event.accumulated ?? accumulated,
            event.matches,
            event.accumulatedText,
          )
          if (event.accumulated !== undefined || event.accumulatedText !== undefined) {
            accumulated = next.accumulated
          }
          if (next.text && next.text !== latestTranscript) {
            latestTranscript = next.text
            lastActivityAt = performance.now()
            options.onPartial?.(latestTranscript)
            if (hasTarget) {
              const progress = sentenceProgress(targetText, latestTranscript)
              if (progress.isInstantDone) {
                finishInstant(latestTranscript)
                return
              }
            }
            scheduleSilenceCheck()
          }
        })),
        add(SpeechRecognition.addListener('error', event => {
          if (settled || cancelled || instantTriggered) return
          if (sessionId !== undefined && event.sessionId !== undefined && event.sessionId !== sessionId) return
          lastErrorCode = event.code ?? ''
          lastErrorMessage = event.message ?? ''
        })),
        add(SpeechRecognition.addListener('audioLevel', ({ level }) => {
          if (settled || cancelled || instantTriggered || sessionId === undefined) return
          const now = performance.now()
          levelSamples++
          // Adapt ambient noise floor during quiet moments so fans/hiss never keep the mic stuck open.
          if (levelSamples <= 6 || (!lastWasVoiced && level < noiseFloor + 0.12)) {
            noiseFloor = noiseFloor * 0.8 + level * 0.2
          }
          const thresholds = adaptiveVoiceThresholds(noiseFloor)
          const threshold = lastWasVoiced ? thresholds.hold : thresholds.on
          const voiced = level >= threshold
          if (lastWasVoiced && lastLevelAt) voicedMs += Math.min(180, now - lastLevelAt)
          lastWasVoiced = voiced
          lastLevelAt = now
          if (voiced) {
            lastActivityAt = now
            clearTimeout(silenceTimer)
            silenceTimer = undefined
          } else {
            scheduleSilenceCheck()
          }
          meter(level)
        })),
      ])
      if (settled || cancelled) return
      startRequested = true
      timer = setTimeout(() => void abort(new Error('The microphone did not start. Try again.')), 12000)
      const silenceMs = endpointing > 0 ? Math.max(endpointing, hasTarget ? 1400 : 2400) : 0
      const keepListeningMs = Math.max(8000, Math.round(seconds * 1000))
      await SpeechRecognition.start({
        language: locale,
        maxResults: 1,
        popup: false,
        partialResults: true,
        allowForSilence: silenceMs,
        keepListeningMs,
        useOnDeviceRecognition: offline,
      })
    } catch (error) {
      if (cancelled || instantTriggered) return
      const text = latestTranscript.trim()
      if (text) {
        await settle({ text, seconds: voicedMs / 1000 })
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      const failure = /no match|speech timeout|no speech|ERROR_NO_MATCH|ERROR_SPEECH_TIMEOUT/i.test(message)
        ? new NoSpeech()
        : !recognizerBlocked && /busy|server disconnected|service disconnected/i.test(message)
          ? new RecognitionInterrupted('Android speech recognition was interrupted. Try again.')
          : new Error(recognizerBlocked ? message : 'The speech service could not finish. Check the language and microphone, then try again.')
      await settle(undefined, failure)
    }
  })()
  return {
    result,
    cancel: () => (instantTriggered ? pendingRelease : abort(new Error('Listening stopped.'))),
    finish,
  }
}
