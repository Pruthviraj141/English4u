

import {
  SpeechRecognition,
  type SpeechRecognitionAudioLevelEvent,
  type SpeechRecognitionErrorEvent,
  type SpeechRecognitionListeningEvent,
  type SpeechRecognitionPartialResultEvent,
} from '@capgo/capacitor-speech-recognition'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { words } from '../lib/scoring'
import {
  COMPLETE_TRANSCRIPT_CAP_MS,
  NO_SPEECH_TIMEOUT_MS,
  SHADOW_NATIVE_SILENCE_MS,
  adaptiveVoiceThresholds,
  combineTranscript,
  endpointSilenceMs,
  joinSpeechTurns,
  resolveSpeechMode,
  sentenceProgress,
  type SpeechResolution,
} from '../lib/speech-endpoint'
import { native } from './audio'

const InstalledSpeech = registerPlugin<{ languages(options: { locale: string }): Promise<{ languages: string[] }> }>('InstalledSpeech')
type SpeechEvents = {
  listeningState: Omit<SpeechRecognitionListeningEvent, 'state'> & { state?: SpeechRecognitionListeningEvent['state'] | 'ready' }
  partialResults: SpeechRecognitionPartialResultEvent & { sessionId?: number }
  error: SpeechRecognitionErrorEvent
  audioLevel: SpeechRecognitionAudioLevelEvent & { sessionId?: number }
}
interface SpeechEventSource {
  addListener(event: 'listeningState', listener: (event: SpeechEvents['listeningState']) => void): Promise<PluginListenerHandle>
  addListener(event: 'partialResults', listener: (event: SpeechEvents['partialResults']) => void): Promise<PluginListenerHandle>
  addListener(event: 'error', listener: (event: SpeechEvents['error']) => void): Promise<PluginListenerHandle>
  addListener(event: 'audioLevel', listener: (event: SpeechEvents['audioLevel']) => void): Promise<PluginListenerHandle>
}
const BufferedSpeech = registerPlugin<{
  open(options: { language: string }): Promise<{ available: boolean }>
  close(): Promise<void>
  start(options: { language: string }): Promise<unknown>
  stop(): Promise<void>
  forceStop(options: { timeout: number }): Promise<void>
} & SpeechEventSource>('BufferedSpeech')
const normalizedLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()

export async function openBufferedSpeech(locale: string) {
  return (await BufferedSpeech.open({ language: locale }).catch(() => ({ available: false }))).available
}
export const closeBufferedSpeech = () => BufferedSpeech.close()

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
type CapturedSpeech = { text: string; seconds: number; endedNaturally?: boolean }

export interface Capture {
  result: Promise<CapturedSpeech>
  finish: () => void
  cancel: () => Promise<void>
}
export interface ListenOptions {
  buffered?: boolean
  startAfter?: Promise<void>
  targetText?: string
  previousText?: string
  noSpeechMs?: number
  onPartial?: (text: string) => void
}
export class NoSpeech extends Error {
  constructor() { super('No speech was recognised.') }
}

export class RecognitionInterrupted extends Error { }
export class BufferedSpeechUnavailable extends Error { }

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
  const backend: SpeechEventSource & Pick<typeof BufferedSpeech, 'stop' | 'forceStop'> =
    options.buffered ? BufferedSpeech : SpeechRecognition
  const handles: PluginListenerHandle[] = []
  const targetText = options.targetText?.trim() ?? ''
  const hasTarget = targetText.length > 0
  const noSpeechMs = options.noSpeechMs ?? NO_SPEECH_TIMEOUT_MS
  let cancelled = false
  let startRequested = false
  let settled = false
  let sessionId: number | undefined
  let heardSpeech = false
  let announcedReady = false
  let nativeStopped = false
  let silenceBudget = 0
  let voicedMs = 0
  let voicedStreak = 0
  let lastLevelAt = 0
  let lastWasVoiced = false
  let lastActivityAt = 0
  let lastTranscriptAt = 0
  let noiseFloor = 0.08
  let levelSamples = 0
  let accumulated = ''
  let latestTranscript = ''
  let lastErrorCode = ''
  let lastErrorMessage = ''
  let readyTimer: ReturnType<typeof setTimeout> | undefined
  let noSpeechTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let completeCapTimer: ReturnType<typeof setTimeout> | undefined
  let finishDelayTimer: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout>
  let stopDeadline: ReturnType<typeof setTimeout>
  let terminated!: () => void
  const released = new Promise<void>(resolve => { terminated = resolve })
  let resolve!: (data: CapturedSpeech) => void
  let reject!: (error: Error) => void
  const result = new Promise<CapturedSpeech>((ok, fail) => { resolve = ok; reject = fail })

  function markSpeechDetected(now: number) {
    heardSpeech = true
    lastActivityAt = now
    clearTimeout(noSpeechTimer)
    noSpeechTimer = undefined
  }

  function announceReady() {
    if (announcedReady || nativeStopped || cancelled || settled || stopDeadline !== undefined) return
    announcedReady = true
    clearTimeout(readyTimer)
    if (noSpeechMs > 0 && !heardSpeech) {
      noSpeechTimer = setTimeout(() => {
        noSpeechTimer = undefined
        if (!heardSpeech) finish()
      }, noSpeechMs)
    }
    ready()
  }

  function updateSilenceBudget() {
    const transcript = joinSpeechTurns(options.previousText ?? '', latestTranscript)
    const progress = hasTarget && transcript ? sentenceProgress(targetText, transcript) : null
    silenceBudget = endpointSilenceMs(hasTarget, progress?.spoken ?? words(transcript).length, !!progress?.isComplete, progress?.ratio ?? 0)
  }
  updateSilenceBudget()

  function scheduleCompleteCap() {
    if (!hasTarget || settled || cancelled || nativeStopped || stopDeadline !== undefined) return
    const transcript = joinSpeechTurns(options.previousText ?? '', latestTranscript)
    const progress = transcript ? sentenceProgress(targetText, transcript) : null
    if (!progress?.isComplete) {
      clearTimeout(completeCapTimer)
      completeCapTimer = undefined
      return
    }
    clearTimeout(completeCapTimer)
    completeCapTimer = setTimeout(() => {
      completeCapTimer = undefined
      if (settled || cancelled || nativeStopped || stopDeadline !== undefined) return
      if (performance.now() - lastTranscriptAt >= COMPLETE_TRANSCRIPT_CAP_MS - 40) finish()
    }, COMPLETE_TRANSCRIPT_CAP_MS)
  }

  function scheduleSilenceCheck() {
    clearTimeout(silenceTimer)
    silenceTimer = undefined
    if (settled || cancelled || nativeStopped || stopDeadline !== undefined || autoStopMs <= 0) return
    if (!heardSpeech || lastActivityAt <= 0) return
    const remaining = Math.max(80, silenceBudget - (performance.now() - lastActivityAt))
    silenceTimer = setTimeout(() => {
      silenceTimer = undefined
      if (settled || cancelled || nativeStopped || stopDeadline !== undefined) return
      if (performance.now() - lastActivityAt >= silenceBudget) finish()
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
      await backend.forceStop({ timeout: 150 }).catch(() => { })
      let graceDeadline: ReturnType<typeof setTimeout> | undefined
      const graceEnded = await Promise.race([
        released.then(() => true),
        new Promise<boolean>(resolve => { graceDeadline = setTimeout(() => resolve(false), 1200) }),
      ])
      clearTimeout(graceDeadline)
      if (!graceEnded) {
        if (options.buffered) throw new BufferedSpeechUnavailable()
        recognizerBlocked = true
        throw new Error('Android did not release the microphone. Reopen English4u to try again.')
      }
    }
  }

  async function cleanupListeners() {
    await Promise.allSettled(handles.splice(0).map(handle => handle.remove()))
    meter(0)
  }

  async function settle(data?: CapturedSpeech, error?: Error) {
    if (settled) return
    settled = true
    clearTimeout(timer)
    clearTimeout(readyTimer)
    clearTimeout(stopDeadline)
    clearTimeout(noSpeechTimer)
    clearTimeout(silenceTimer)
    clearTimeout(completeCapTimer)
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
    if (startRequested) await backend.forceStop({ timeout: 150 }).catch(() => { })
    if (sessionId === undefined) {
      if (startRequested) await Promise.race([released, new Promise<void>(resolve => setTimeout(resolve, 200))])
      if (sessionId === undefined && startRequested && !options.buffered) recognizerBlocked = true
    }
    await settle(undefined, error)
    await result.catch(() => { })
  }

  function finish() {
    if (settled || cancelled || nativeStopped || !startRequested || stopDeadline !== undefined) return
    clearTimeout(timer)
    clearTimeout(noSpeechTimer)
    clearTimeout(silenceTimer)
    stopDeadline = setTimeout(() => {
      const text = latestTranscript.trim()
      if (options.buffered) void abort(new BufferedSpeechUnavailable())
      else if (text && !cancelled) void settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
      else void abort(new Error('The speech service stopped responding. Try again.'))
    }, 3200)
    void backend.stop().catch(() => {
      const text = latestTranscript.trim()
      if (options.buffered) void abort(new BufferedSpeechUnavailable())
      else if (text && !cancelled) void settle({ text, seconds: Math.max(0.4, voicedMs / 1000) })
      else void abort(new Error('The speech service was interrupted. Try again.'))
    })
  }

  function finalizeFromPartial(endedNaturally: boolean) {
    if (settled || cancelled) return
    clearTimeout(finishDelayTimer)
    // Short grace so Android's final onResults/partialResults payload arrives before closing.
    const complete = () => {
      if (settled || cancelled) return
      if (lastErrorCode === 'BUFFERED_AUDIO') {
        void settle(undefined, new BufferedSpeechUnavailable())
        return
      }
      const text = latestTranscript.trim()
      if (text) {
        void settle({ text, seconds: Math.max(0.4, voicedMs / 1000), endedNaturally })
        return
      }
      const message = `${lastErrorCode} ${lastErrorMessage}`.trim()
      const failure = !message || /no match|speech timeout|no speech|ERROR_NO_MATCH|ERROR_SPEECH_TIMEOUT|CLIENT/i.test(message)
        ? new NoSpeech()
        : !recognizerBlocked && /busy|server disconnected|service disconnected|RECOGNIZER_BUSY/i.test(message)
          ? new RecognitionInterrupted('Android speech recognition was interrupted. Try again.')
          : new Error(recognizerBlocked ? message : 'The speech service could not finish. Check the language and microphone, then try again.')
      void settle(undefined, failure)
    }
    // The buffered bridge sends its final transcript before its stopped event.
    if (options.buffered) complete()
    else finishDelayTimer = setTimeout(complete, 160)
  }

  const add = async (registration: Promise<PluginListenerHandle>) => {
    const handle = await registration
    if (settled) await handle.remove()
    else handles.push(handle)
  }

  void (async () => {
    try {
      await pendingRelease.catch(() => { })
      if (settled || cancelled) return
      if (recognizerBlocked && !options.buffered) throw new Error('Reopen English4u to release the microphone before trying again.')
      await Promise.all([
        options.startAfter,
        add(backend.addListener('listeningState', event => {
          if (startRequested && sessionId === undefined && (event.state === 'startingListening' || event.state === 'started')) {
            sessionId = event.sessionId
          }
          if (sessionId === undefined || event.sessionId !== sessionId) return
          if (event.state === 'stopped') {
            const endedNaturally = stopDeadline === undefined && (event.reason === 'results' || event.reason === 'silence')
            nativeStopped = true
            clearTimeout(silenceTimer)
            clearTimeout(noSpeechTimer)
            clearTimeout(readyTimer)
            if (event.errorCode) lastErrorCode = event.errorCode
            terminated()
            finalizeFromPartial(endedNaturally)
          }
          if (event.state === 'ready') announceReady()
          if (event.state === 'started' && !cancelled && stopDeadline === undefined) {
            clearTimeout(timer)
            timer = setTimeout(finish, seconds * 1000)
            // The plugin reports "started" when requesting the mic. Cue the learner once metering arrives.
            // A few recognizers don't deliver levels, so give those devices a bounded fallback.
            if (!options.buffered) readyTimer = setTimeout(announceReady, 500)
          }
        })),
        add(backend.addListener('partialResults', event => {
          if (settled || cancelled || !startRequested || event.forced) return
          if (event.sessionId !== undefined && event.sessionId !== sessionId) return
          const next = combineTranscript(
            event.accumulated ?? accumulated,
            event.matches,
            event.accumulatedText,
            hasTarget ? targetText : undefined,
          )
          if (event.accumulated !== undefined || event.accumulatedText !== undefined) {
            accumulated = next.accumulated
          }
          if (next.text && next.text !== latestTranscript) {
            const now = performance.now()
            latestTranscript = next.text
            lastTranscriptAt = now
            markSpeechDetected(now)
            announceReady()
            updateSilenceBudget()
            options.onPartial?.(latestTranscript)
            scheduleCompleteCap()
            scheduleSilenceCheck()
          }
        })),
        add(backend.addListener('error', event => {
          if (settled || cancelled) return
          if (sessionId !== undefined && event.sessionId !== undefined && event.sessionId !== sessionId) return
          lastErrorCode = event.code ?? ''
          lastErrorMessage = event.message ?? ''
        })),
        add(backend.addListener('audioLevel', ({ level, sessionId: source }) => {
          if (settled || cancelled || nativeStopped || sessionId === undefined) return
          if (source !== undefined && source !== sessionId) return
          announceReady()
          const now = performance.now()
          levelSamples++
          // Adapt ambient noise floor during quiet moments without ignoring soft opening words.
          if (levelSamples <= 4 || (!lastWasVoiced && level < noiseFloor + 0.1)) {
            noiseFloor = noiseFloor * 0.8 + level * 0.2
          }
          const thresholds = adaptiveVoiceThresholds(noiseFloor)
          const threshold = lastWasVoiced ? thresholds.hold : thresholds.on
          const rawVoiced = level >= threshold
          voicedStreak = rawVoiced ? voicedStreak + 1 : 0
          // Ignore isolated single-frame clicks/coughs/fan blips when resetting the silence timer.
          const voiced = rawVoiced && (voicedStreak >= 2 || lastWasVoiced || latestTranscript.length > 0)
          if (voiced && lastLevelAt) voicedMs += Math.min(180, now - lastLevelAt)
          else if (voiced) voicedMs += 60
          lastWasVoiced = voiced
          lastLevelAt = now
          if (voiced) {
            if (voicedMs >= 100 || latestTranscript.length > 0) markSpeechDetected(now)
            else lastActivityAt = now
            clearTimeout(silenceTimer)
            silenceTimer = undefined
          } else if (!rawVoiced) {
            scheduleSilenceCheck()
          }
          meter(level)
        })),
      ])
      if (settled || cancelled) return
      startRequested = true
      timer = setTimeout(() => void abort(options.buffered
        ? new BufferedSpeechUnavailable()
        : new Error('The microphone did not start. Try again.')), 12000)
      const silenceMs = endpointing > 0 ? Math.max(endpointing, hasTarget ? SHADOW_NATIVE_SILENCE_MS : 3200) : 0
      const keepListeningMs = Math.max(8000, Math.round(seconds * 1000))
      const task = options.buffered ? BufferedSpeech.start({ language: locale }) : SpeechRecognition.start({
        language: locale,
        maxResults: hasTarget ? 3 : 1,
        popup: false,
        partialResults: true,
        muteRecognizerBeep: true,
        allowForSilence: silenceMs,
        keepListeningMs,
        useOnDeviceRecognition: offline,
      })
      pendingRelease = task.then(() => undefined, () => undefined)
      await task
    } catch (error) {
      if (cancelled) return
      if (!startRequested) {
        await settle(undefined, error instanceof Error ? error : new Error('Audio could not start.'))
        return
      }
      if (options.buffered) {
        await settle(undefined, new BufferedSpeechUnavailable())
        return
      }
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
