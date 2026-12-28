import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { words } from '../lib/scoring'
import {
  NO_SPEECH_TIMEOUT_MS,
  adaptiveVoiceThresholds,
  combineTranscript,
  endpointSilenceMs,
  resolveSpeechMode,
  sentenceProgress,
  type SpeechResolution,
} from '../lib/speech-endpoint'
import { native } from './audio'

const InstalledSpeech = registerPlugin<{ languages(options: { locale: string }): Promise<{ languages: string[] }> }>('InstalledSpeech')
const normalizedLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()

export async function speechStatus(locale: string) {
  if (!native) return { available: false, offline: false, permission: 'Android only', languages: [] as string[], installedLanguages: [] as string[], systemLanguages: [] as string[] }
  const [{ available }, { speechRecognition }, installed, system] = await Promise.all([
    SpeechRecognition.available(),
    SpeechRecognition.checkPermissions(),
    InstalledSpeech.languages({ locale }).catch(() => ({ languages: [] as string[] })),
    SpeechRecognition.getSupportedLanguages().catch(() => ({ languages: [] as string[] })),
  ])
  const offline = installed.languages.some(language => normalizedLocale(language) === normalizedLocale(locale))
  const languages = [...new Set([...installed.languages, ...system.languages])]
  return { available: available || offline, offline, permission: speechRecognition, languages, installedLanguages: installed.languages, systemLanguages: system.languages }
}
export async function prepareSpeech(locale: string, allowNetwork: boolean): Promise<SpeechResolution> {
  const status = await speechStatus(locale)
  const resolution = resolveSpeechMode({
    requestedLocale: locale,
    available: status.available,
    installedLanguages: status.installedLanguages,
    systemLanguages: status.systemLanguages,
    allowNetwork,
  })
  let permission = status.permission
  if (permission === 'prompt' || permission === 'prompt-with-rationale') {
    permission = (await SpeechRecognition.requestPermissions()).speechRecognition
  }
  if (permission !== 'granted') throw new Error('Allow microphone access in Android app settings and try again.')
  return resolution
}
export interface Capture {
  result: Promise<{ text: string; seconds: number }>
  finish: () => void
  cancel: () => Promise<void>
}
export interface ListenOptions {
  targetText?: string
  noSpeechMs?: number
  onPartial?: (text: string) => void
}
export class NoSpeech extends Error {
  constructor() { super('No speech was recognised.') }
}

export class RecognitionInterrupted extends Error {}

let recognizerBlocked = false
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
  const noSpeechMs = options.noSpeechMs ?? NO_SPEECH_TIMEOUT_MS
  let cancelled = false
  let startRequested = false
  let settled = false
  let sessionId: number | undefined
  let heardSpeech = false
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
  let noSpeechTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let finishDelayTimer: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout>
  let stopDeadline: ReturnType<typeof setTimeout>
  let terminated!: () => void
  const released = new Promise<void>(resolve => { terminated = resolve })
  let resolve!: (data: { text: string; seconds: number }) => void
  let reject!: (error: Error) => void
  const result = new Promise<{ text: string; seconds: number }>((ok, fail) => { resolve = ok; reject = fail })

  function markSpeechDetected(now: number) {
    heardSpeech = true
    lastActivityAt = now
    clearTimeout(noSpeechTimer)
    noSpeechTimer = undefined
  }

  function currentSilenceBudget() {
    if (autoStopMs <= 0) return 0
    const progress = hasTarget && latestTranscript ? sentenceProgress(targetText, latestTranscript) : null
    const spokenCount = progress ? progress.spoken : (latestTranscript ? words(latestTranscript).length : 0)
    return endpointSilenceMs(hasTarget, spokenCount, !!progress?.isComplete, progress?.ratio ?? 0)
  }

  function scheduleSilenceCheck() {
    clearTimeout(silenceTimer)
    silenceTimer = undefined
    if (settled || cancelled || stopDeadline !== undefined || autoStopMs <= 0) return
    if (!heardSpeech || lastActivityAt <= 0) return
    const budget = currentSilenceBudget()
    if (budget <= 0) return
    const elapsed = performance.now() - lastActivityAt
    const remaining = Math.max(80, budget - elapsed)
    silenceTimer = setTimeout(() => {
      silenceTimer = undefined
      if (settled || cancelled || stopDeadline !== undefined) return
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

  async function settle(data?: { text: string; seconds: number }, error?: Error) {
    if (settled) return
    settled = true
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    clearTimeout(noSpeechTimer)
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
    if (settled || cancelled || !startRequested || stopDeadline !== undefined) return
    clearTimeout(timer)
    clearTimeout(noSpeechTimer)
    clearTimeout(silenceTimer)
    stopDeadline = setTimeout(() => {
      const text = latestTranscript.trim()
      if (text && !cancelled) void settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
      else void abort(new Error('The speech service stopped responding. Try again.'))
    }, 3200)
    void SpeechRecognition.stop().catch(() => {
      const text = latestTranscript.trim()
      if (text && !cancelled) void settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
      else void abort(new Error('The speech service was interrupted. Try again.'))
    })
  }

  function finalizeFromPartial() {
    if (settled || cancelled) return
    clearTimeout(finishDelayTimer)
    // Short grace so Android's final onResults/partialResults payload arrives before closing.
    finishDelayTimer = setTimeout(() => {
      if (settled || cancelled) return
      const text = latestTranscript.trim()
      if (text) {
        void settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
        return
      }
      const message = `${lastErrorCode} ${lastErrorMessage}`.trim()
      const failure = !message || /no match|speech timeout|no speech|ERROR_NO_MATCH|ERROR_SPEECH_TIMEOUT|CLIENT/i.test(message)
        ? new NoSpeech()
        : !recognizerBlocked && /busy|server disconnected|service disconnected|RECOGNIZER_BUSY/i.test(message)
          ? new RecognitionInterrupted('Android speech recognition was interrupted. Try again.')
          : new Error(recognizerBlocked ? message : 'The speech service could not finish. Check the language and microphone, then try again.')
      void settle(undefined, failure)
    }, 90)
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
          if (event.state === 'started' && !cancelled && stopDeadline === undefined) {
            clearTimeout(timer)
            timer = setTimeout(finish, seconds * 1000)
            // Stop cleanly if the user stays silent for 5 seconds after mic opens.
            if (noSpeechMs > 0 && !heardSpeech) {
              clearTimeout(noSpeechTimer)
              noSpeechTimer = setTimeout(() => {
                noSpeechTimer = undefined
                if (!settled && !cancelled && !heardSpeech) finish()
              }, noSpeechMs)
            }
            ready()
          }
        })),
        add(SpeechRecognition.addListener('partialResults', event => {
          if (settled || cancelled || !startRequested || event.forced) return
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
            markSpeechDetected(performance.now())
            options.onPartial?.(latestTranscript)
            // Always allow a natural human tail buffer before closing so the last word is never clipped.
            scheduleSilenceCheck()
          }
        })),
        add(SpeechRecognition.addListener('error', event => {
          if (settled || cancelled) return
          if (sessionId !== undefined && event.sessionId !== undefined && event.sessionId !== sessionId) return
          lastErrorCode = event.code ?? ''
          lastErrorMessage = event.message ?? ''
        })),
        add(SpeechRecognition.addListener('audioLevel', ({ level }) => {
          if (settled || cancelled || sessionId === undefined) return
          const now = performance.now()
          levelSamples++
          // Adapt ambient noise floor during quiet moments without ignoring soft opening words.
          if (levelSamples <= 4 || (!lastWasVoiced && level < noiseFloor + 0.1)) {
            noiseFloor = noiseFloor * 0.8 + level * 0.2
          }
          const thresholds = adaptiveVoiceThresholds(noiseFloor)
          const threshold = lastWasVoiced ? thresholds.hold : thresholds.on
          const voiced = level >= threshold
          if (voiced && lastLevelAt) voicedMs += Math.min(180, now - lastLevelAt)
          else if (voiced) voicedMs += 60
          lastWasVoiced = voiced
          lastLevelAt = now
          if (voiced) {
            if (voicedMs >= 100 || latestTranscript.length > 0) markSpeechDetected(now)
            else lastActivityAt = now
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
      const silenceMs = endpointing > 0 ? Math.max(endpointing, hasTarget ? 2200 : 3200) : 0
      const keepListeningMs = Math.max(8000, Math.round(seconds * 1000))
      const task = SpeechRecognition.start({
        language: locale,
        maxResults: 1,
        popup: false,
        partialResults: true,
        allowForSilence: silenceMs,
        keepListeningMs,
        useOnDeviceRecognition: offline,
      })
      pendingRelease = task.then(() => undefined, () => undefined)
      await task
    } catch (error) {
      if (cancelled) return
      const text = latestTranscript.trim()
      if (text) {
        await settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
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
  return { result, cancel: () => abort(new Error('Listening stopped.')), finish }
}
