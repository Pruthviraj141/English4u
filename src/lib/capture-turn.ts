import { words } from './scoring.ts'
import {
  COMPLETE_TRANSCRIPT_CAP_MS,
  NO_SPEECH_TIMEOUT_MS,
  SHADOW_NATIVE_SILENCE_MS,
  adaptiveVoiceThresholds,
  endpointSilenceMs,
  joinSpeechTurns,
  sentenceProgress,
} from './speech-endpoint.ts'
import type { CaptureTiming } from './voice-timing.ts'

interface TurnKey { turnId: string }
interface SpeechEventMap {
  listeningState: TurnKey & {
    state: 'armed' | 'prewarmEnded' | 'gateOpened' | 'captureAccepted' | 'recognizerReady' | 'stopped'
    nativeMs: number
    reason?: string
    errorCode?: string
  }
  transcript: TurnKey & { text: string; final: boolean; nativeMs: number }
  audioLevel: TurnKey & { level: number }
}
interface ListenerHandle { remove(): Promise<void> }
export interface SpeechBridge {
  addListener<K extends keyof SpeechEventMap>(event: K, listener: (event: SpeechEventMap[K]) => void): Promise<ListenerHandle>
  arm(options: TurnKey & { language: string; offline: boolean; buffered: boolean; silenceMs: number }): Promise<void>
  openGate(options: TurnKey): Promise<void>
  stop(options: TurnKey): Promise<void>
  cancel(options: TurnKey): Promise<void>
}

export interface CapturedSpeech {
  text: string
  seconds: number
  endedNaturally: boolean
  final: boolean
}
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
  onTiming?: CaptureTiming
}
export class NoSpeech extends Error {
  constructor() { super('No speech was recognised.') }
}
export class RecognitionInterrupted extends Error {}
export class CaptureSuspended extends Error {}
export class BufferedSpeechUnavailable extends Error {}

const capturePauseMessages: Record<string, string> = {
  AUDIO_FOCUS_LOST: 'Audio was interrupted. Tap Resume when you’re ready.',
  MIC_BACKGROUND: 'Practice paused when the app went into the background.',
  MIC_PERMISSION_LOST: 'Microphone access was lost. Allow access in Android settings, then tap Resume.',
  MIC_ROUTE_CHANGED: 'The microphone changed. Tap Resume to try this turn again.',
  MIC_SILENCED: 'Android muted the microphone. Check the microphone switch or close other apps using it, then tap Resume.',
}

function suspendedCapture(code: unknown) {
  if (typeof code === 'string' && Object.hasOwn(capturePauseMessages, code)) {
    return new CaptureSuspended(capturePauseMessages[code])
  }
}
function bridgeCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined
}

export function startCapture(
  bridge: SpeechBridge,
  language: string,
  offline: boolean,
  seconds: number,
  onReady: () => void,
  meter: (level: number) => void,
  options: ListenOptions = {},
): Capture {
  const key = { turnId: crypto.randomUUID() }
  const { buffered = false, targetText = '', previousText = '', noSpeechMs = NO_SPEECH_TIMEOUT_MS,
    onTiming = () => {}, onPartial = () => {} } = options
  const handles: ListenerHandle[] = []
  const timing = onTiming
  let resolve!: (value: CapturedSpeech) => void
  let reject!: (reason: Error) => void
  const result = new Promise<CapturedSpeech>((ok, fail) => { resolve = ok; reject = fail })
  let settled = false
  let armed = false
  let gating = false
  let opened = false
  let accepted = false
  let stopping = false
  let startupTimer: ReturnType<typeof setTimeout> | undefined
  let noSpeechTimer: ReturnType<typeof setTimeout> | undefined
  let lengthTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let completeTimer: ReturnType<typeof setTimeout> | undefined
  let stopTimer: ReturnType<typeof setTimeout> | undefined
  let latest = ''
  let isFinal = false
  let sawContent = false
  let lastActivity = 0
  let lastLevel = 0
  let voicedMs = 0
  let voicedStreak = 0
  let noiseFloor = 0.08
  let audioBudget = 0
  let previousVoiced = false
  let silenceBudget = endpointSilenceMs(!!targetText, 0, false)
  let armError: Error | undefined

  async function settle(error?: Error, data?: CapturedSpeech, cancelNative = false) {
    if (settled) return
    settled = true
    clearTimeout(startupTimer)
    clearTimeout(noSpeechTimer)
    clearTimeout(lengthTimer)
    clearTimeout(silenceTimer)
    clearTimeout(completeTimer)
    clearTimeout(stopTimer)
    // Commands carry the same token as events. A late cancellation cannot stop a newer turn.
    if (cancelNative && armed) await bridge.cancel(key).catch(() => {})
    await Promise.allSettled(handles.splice(0).map(handle => handle.remove()))
    meter(0)
    if (error) reject(error)
    else if (data) resolve(data)
  }

  function failStart() {
    const error = buffered ? new BufferedSpeechUnavailable()
      : new RecognitionInterrupted('Android did not open the microphone. Tap Start to try again.')
    void settle(error, undefined, true)
  }

  function captured(nativeMs?: number) {
    if (!gating || accepted || settled || stopping) return
    accepted = true
    timing('captureAccepted', nativeMs)
    clearTimeout(startupTimer)
    lengthTimer = setTimeout(finish, seconds * 1000)
    if (!sawContent) noSpeechTimer = setTimeout(finish, noSpeechMs)
    onReady()
  }

  function finish() {
    if (settled || stopping || !opened) return
    stopping = true
    clearTimeout(lengthTimer)
    clearTimeout(noSpeechTimer)
    clearTimeout(silenceTimer)
    clearTimeout(completeTimer)
    timing('drainRequested')
    stopTimer = setTimeout(() => complete('timeout', undefined, true), 3800)
    void bridge.stop(key).catch(() => complete('timeout', undefined, true))
  }

  function complete(reason?: string, code?: string, cancelNative = false) {
    if (settled) return
    const suspended = suspendedCapture(code)
    if (suspended || reason === 'forceStop') {
      void settle(suspended ?? new CaptureSuspended('Audio was interrupted. Tap Resume when you’re ready.'), undefined, cancelNative)
    } else if (code === 'MIC_INTERRUPTED') {
      void settle(new RecognitionInterrupted('Android speech recognition was interrupted. Tap Start to try again.'), undefined, cancelNative)
    } else if (words(latest).length) {
      timing(isFinal ? 'finalTranscript' : 'partialUsed')
      void settle(undefined, {
        text: latest,
        seconds: Math.max(0.4, voicedMs / 1000),
        endedNaturally: !stopping && (reason === 'results' || code === 'ERROR_NO_MATCH' || code === 'ERROR_SPEECH_TIMEOUT'),
        final: isFinal,
      }, cancelNative)
    } else if (buffered && code === 'BUFFERED_AUDIO') {
      void settle(new BufferedSpeechUnavailable(), undefined, cancelNative)
    } else if (code && code !== 'ERROR_NO_MATCH' && code !== 'ERROR_SPEECH_TIMEOUT') {
      void settle(new Error('Android could not use this microphone or speech language. Check Settings and try again.'), undefined, cancelNative)
    } else {
      void settle(new NoSpeech(), undefined, cancelNative)
    }
  }

  function scheduleSilence() {
    clearTimeout(silenceTimer)
    if (!sawContent || settled || stopping) return
    const remaining = Math.max(0, silenceBudget - (performance.now() - lastActivity))
    silenceTimer = setTimeout(finish, remaining)
  }

  async function add<K extends keyof SpeechEventMap>(name: K, handler: (event: SpeechEventMap[K]) => void) {
    const handle = await bridge.addListener(name, event => {
      if (!settled && event.turnId === key.turnId) handler(event)
    })
    if (settled) await handle.remove()
    else handles.push(handle)
  }

  async function start() {
    startupTimer = setTimeout(failStart, 12000)
    try {
      await Promise.all([
        add('listeningState', event => {
          switch (event.state) {
            case 'armed':
            case 'prewarmEnded':
              timing(event.state, event.nativeMs)
              break
            case 'gateOpened':
              opened = true
              timing('gateOpened', event.nativeMs)
              break
            case 'recognizerReady':
              timing('recognizerReady', event.nativeMs)
              if (!buffered) captured(event.nativeMs)
              break
            case 'captureAccepted':
              captured(event.nativeMs)
              break
            case 'stopped':
              timing('recognizerStopped', event.nativeMs)
              if (suspendedCapture(event.errorCode) || event.reason === 'forceStop') {
                complete(event.reason, event.errorCode)
              } else if (!gating) {
                armError = buffered ? new BufferedSpeechUnavailable()
                  : new RecognitionInterrupted('Android could not prepare the microphone. Tap Start to try again.')
              } else complete(event.reason, event.errorCode)
              break
          }
        }),
        add('transcript', event => {
          if (!opened) return
          isFinal = event.final
          if (event.final) timing('providerFinal', event.nativeMs)
          if (latest === event.text) return
          const content = words(event.text).join(' ')
          if (content) captured()
          const previous = words(latest).join(' ')
          latest = event.text
          onPartial(latest)
          if (content === previous) return
          clearTimeout(completeTimer)
          if (!content) {
            silenceBudget = endpointSilenceMs(!!targetText, 0, false)
            scheduleSilence()
            return
          }
          if (!sawContent && !event.final) timing('firstPartial', event.nativeMs)
          sawContent = true
          lastActivity = performance.now()
          audioBudget = 0
          timing('lastContent', event.nativeMs)
          clearTimeout(noSpeechTimer)
          const transcript = joinSpeechTurns(previousText, latest)
          const progress = targetText ? sentenceProgress(targetText, transcript) : null
          silenceBudget = endpointSilenceMs(!!targetText, progress?.spoken ?? words(latest).length,
            progress?.isComplete ?? false, progress?.ratio ?? 0, progress?.awaitingTail)
          if (progress?.isComplete) completeTimer = setTimeout(finish, COMPLETE_TRANSCRIPT_CAP_MS)
          scheduleSilence()
        }),
        add('audioLevel', ({ level }) => {
          if (!opened || stopping) return
          const now = performance.now()
          const elapsed = lastLevel ? Math.min(120, now - lastLevel) : 55
          lastLevel = now
          const thresholds = adaptiveVoiceThresholds(noiseFloor)
          const above = level >= (previousVoiced ? thresholds.hold : thresholds.on)
          voicedStreak = above ? voicedStreak + 1 : 0
          const voiced = voicedStreak >= 2
          if (!above || (!sawContent && voicedStreak > 5)) {
            noiseFloor = noiseFloor * 0.9 + level * 0.1
          }
          if (voiced) voicedMs += elapsed
          previousVoiced = voiced
          // Energy can keep a real pause open briefly after text. It cannot prove
          // speech by itself or indefinitely keep a room fan from timing out.
          if (voiced && sawContent && audioBudget < 750) {
            audioBudget += elapsed
            lastActivity = now
            scheduleSilence()
          }
          meter(level)
        }),
      ])
      if (settled) return
      armed = true
      timing('armRequested')
      await bridge.arm({
        ...key, language, offline, buffered,
        silenceMs: targetText ? SHADOW_NATIVE_SILENCE_MS : 3200,
      }).catch(error => {
        const suspended = suspendedCapture(bridgeCode(error))
        if (suspended) void settle(suspended, undefined, true)
        else armError = buffered ? new BufferedSpeechUnavailable()
          : new RecognitionInterrupted('Android could not prepare the microphone. Tap Start to try again.')
      })
      clearTimeout(startupTimer)
      // An early provider failure must not start fallback while the narrator is speaking.
      await options.startAfter
      if (settled) return
      if (armError) throw armError
      gating = true
      timing('gateRequested')
      startupTimer = setTimeout(failStart, 6500)
      await bridge.openGate(key)
    } catch (failure) {
      if (settled) return
      const suspended = suspendedCapture(bridgeCode(failure))
      if (suspended) await settle(suspended, undefined, true)
      else if (gating) failStart()
      else await settle(failure instanceof Error ? failure : new Error('Audio was interrupted. Tap Start to try again.'), undefined, true)
    }
  }

  void start()
  return {
    result,
    finish,
    async cancel() {
      const failure = new RecognitionInterrupted('Listening stopped.')
      await settle(failure, undefined, true)
      await result.catch(() => {})
    },
  }
}
