import { useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { ArrowLeft, ArrowRight, AudioLines, Check, Headphones, Pause, Lightbulb, Loader, Mic, Play, RotateCcw, SkipForward, Volume2 } from 'lucide-react'
import { m } from 'motion/react'
import { mascotTier, SparkBurst, VoiceWave } from '../../components/Illustration'
import { Button, IconButton, Sheet, modeInfo, spring } from '../../components/ui'
import { topics, type LessonItem } from '../../data/content'
import { countPractice, practiceTotals } from '../../lib/practice-totals'
import { align, words } from '../../lib/scoring'
import { joinSpeechTurns, sentenceProgress, shouldContinueShadowing } from '../../lib/speech-endpoint'
import { beginVoiceTiming } from '../../lib/voice-timing'
import { beginRecording, cancelPreload, cancelRecording, endRecording, native, NarrationInterrupted, preloadNarration, prepareRecording, recordingLevel, say, stopVoice, type Voice } from '../../services/audio'
import { BufferedSpeechUnavailable, CaptureSuspended, closeBufferedSpeech, listen, NoSpeech, openBufferedSpeech, RecognitionInterrupted, prepareSpeech, type Capture } from '../../services/speech'
import type { SpeechResolution } from '../../lib/speech-endpoint'
import { playDing } from '../../services/sfx'
import { dayKey, tap, timeLabel, type Aggregate, type SessionConfig, type Settings } from '../../services/storage'
import { Report, type Attempt, type JourneyResult } from '../reports/Report'
import { SpeakingScene } from './SpeakingScene'
import { nextStage, type Stage } from './state'

const praisePool = ['Nice!', 'Smooth!', 'Great flow!', 'Spot on!', 'Clean!']
const stageCopy: Record<Stage, string> = {
  countdown: 'Get ready', ready: 'Ready to practise', playing: 'Listen to the example', preparing: 'Preparing the microphone',
  listening: 'Your turn to speak', processing: 'Finishing your transcript', refilling: 'Finding fresh sentences',
  paused: 'Practice paused', review: 'Sentence saved', completed: 'Session complete', error: 'Ready to try again',
}
const activeStages: Stage[] = ['countdown', 'playing', 'preparing', 'listening', 'processing', 'refilling']

export function Session({ id, config, items: initialItems, settings, voices, parked, onPark, onClose, onAgain, onNew, onFocusPractice, focusedReview = false, onComplete, onPresented, onRefill, setBack, journey }: {
  id: string; config: SessionConfig; items: LessonItem[]; settings: Settings; voices: Voice[]; parked: boolean
  onPark: () => void; onClose: () => void; onAgain: () => void; onNew: () => void
  focusedReview?: boolean
  onFocusPractice: (items: LessonItem[]) => void
  onRefill?: (signal: AbortSignal) => Promise<LessonItem[]>
  journey?: JourneyResult & { onAccepted: (id: string) => void }
  onComplete: (entry: Aggregate) => void; onPresented: (item: LessonItem) => void; setBack: (handler: (() => void) | null) => void
}) {
  const [items, setItems] = useState(initialItems)
  const itemsRef = useRef(initialItems)
  const waitingForBatch = useRef(false)
  const [endNotice, setEndNotice] = useState('')
  const [stage, setStage] = useState<Stage>('ready')
  const [index, setIndex] = useState(0)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [pending, setPending] = useState<Attempt | null>(null)
  const [error, setError] = useState('')
  const [exit, setExit] = useState(false)
  const [remaining, setRemaining] = useState(config.minutes * 60)
  const [wordCount, setWordCount] = useState(0)
  const [liveSpeech, setLiveSpeech] = useState('')
  const [continuingSentence, setContinuingSentence] = useState(false)
  const [loadingNarration, setLoadingNarration] = useState(false)
  const [mediaPlaying, setMediaPlaying] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const stagePanel = useRef<HTMLDivElement>(null)
  const [phraseGuides, setPhraseGuides] = useState(false)
  const [nativeOverride, setNativeOverride] = useState(false)
  const [coachPop, setCoachPop] = useState('')
  const comboRef = useRef(0)
  const stageRef = useRef<Stage>('ready')
  const attemptsRef = useRef<Attempt[]>([])
  const totalsRef = useRef(practiceTotals())
  const pendingRef = useRef<Attempt | null>(null)
  const indexRef = useRef(0)
  const remainingRef = useRef(config.minutes * 60)
  const turnClock = useRef<number | null>(null)
  const promptSpeech = useRef('')
  const promptSeconds = useRef(0)
  const promptFinal = useRef(true)
  const narratorDone = useRef(false)
  const countedDown = useRef(false)
  const nativeTarget = useRef<{ locale: string; network: boolean; resolution: SpeechResolution } | null>(null)
  const [speechNotice, setSpeechNotice] = useState('')
  const recordingAllowed = useRef(false)
  const preflight = useRef<Promise<void> | null>(null)
  const requestingPermission = useRef(false)
  const operation = useRef(0)
  const capture = useRef<Capture | null>(null)
  const bufferedMic = useRef<Promise<boolean> | null>(null)
  const recorderStart = useRef<Promise<void> | null>(null)
  const recorderEnd = useRef<ReturnType<typeof endRecording> | null>(null)
  const recording = useRef(false)
  const finishRecording = useRef<(() => void) | null>(null)
  const finishRequested = useRef(false)
  const cancelMeter = useRef<(() => void) | null>(null)
  const cancelDelay = useRef<(() => void) | null>(null)
  const upload = useRef<AbortController | null>(null)
  const stopping = useRef<Promise<unknown>>(Promise.resolve())
  const urls = useRef(new Set<string>())
  const level = useRef<HTMLSpanElement>(null)
  const controlsRef = useRef<HTMLDivElement>(null)
  const reenter = useRef<() => void>(() => {})
  const shadow = config.mode === 'shadowing'
  const unlimited = shadow && config.durationMode === 'unlimited'
  const along = shadow && config.approach === 'along'
  const cloud = !journey && !focusedReview && !along && !nativeOverride && settings.coach.transcription && !!settings.coach.endpoint && !!settings.coach.token
  const item = items[index]
  const isJourney = !!journey
  const narration = { accent: config.accent, coach: focusedReview ? undefined : settings.coach, journey: isJourney || focusedReview }

  const move = useCallback((next: Stage) => {
    const updated = nextStage(stageRef.current, next)
    stageRef.current = updated
    setStage(updated)
  }, [])
  const settleClock = useCallback(() => {
    if (turnClock.current === null) return
    remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - turnClock.current) / 1000)
    turnClock.current = null
    setRemaining(Math.ceil(remainingRef.current))
  }, [])
  const stop = useCallback((keepBuffered = false) => {
    operation.current++
    setLoadingNarration(false)
    setMediaPlaying(false)
    setContinuingSentence(false)
    cancelDelay.current?.()
    cancelMeter.current?.()
    upload.current?.abort()
    upload.current = null
    const active = capture.current
    const closeBuffered = !keepBuffered && bufferedMic.current !== null
    if (closeBuffered) bufferedMic.current = null
    const starting = recorderStart.current
    const ending = recorderEnd.current
    const mic = recording.current
    finishRecording.current?.()
    capture.current = null
    recorderStart.current = null
    recorderEnd.current = null
    recording.current = false
    if (level.current) level.current.style.setProperty('--input-level', '0')
    if (controlsRef.current) controlsRef.current.style.setProperty('--input-level', '0')
    stagePanel.current?.style.setProperty('--input-level', '0')
    settleClock()
    const cancelCapture = active?.cancel()
    stopping.current = Promise.allSettled([
      stopping.current,
      stopVoice(),
      closeBuffered ? Promise.resolve(cancelCapture).finally(closeBufferedSpeech) : cancelCapture,
      ending ?? (starting || mic ? Promise.resolve(starting).catch(() => {}).then(cancelRecording) : undefined),
    ])
  }, [settleClock])
  const pause = useCallback(() => {
    if (stageRef.current === 'completed' || stageRef.current === 'paused') return
    stop()
    move('paused')
  }, [move, stop])

  useEffect(() => {
    const suspend = () => {
      if (!requestingPermission.current && (activeStages.includes(stageRef.current) || stageRef.current === 'review' || bufferedMic.current)) pause()
    }
    const onHidden = () => { if (document.hidden) suspend() }
    const listener = native ? NativeApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) suspend() }) : undefined
    const activeUrls = urls.current
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      void listener?.then(handle => handle.remove()).catch(() => {})
      stop()
      cancelPreload()
      activeUrls.forEach(URL.revokeObjectURL)
      activeUrls.clear()
    }
  }, [pause, stop])
  useEffect(() => {
    if (parked) return
    const start = setTimeout(() => reenter.current(), 0)
    return () => clearTimeout(start)
  }, [parked])
  useEffect(() => {
    if (shadow || !activeStages.includes(stage)) return
    const tick = setInterval(() => {
      if (turnClock.current !== null) setRemaining(Math.max(0, Math.ceil(remainingRef.current - (performance.now() - turnClock.current) / 1000)))
    }, 250)
    return () => clearInterval(tick)
  }, [stage, shadow])
  useEffect(() => {
    if (parked) return
    setBack(() => {
      if (exit) setExit(false)
      else if (stageRef.current === 'completed') onClose()
      else { pause(); setExit(true) }
    })
    return () => setBack(null)
  }, [setBack, parked, exit, pause, onClose])

  useEffect(() => {
    if (parked || stage === 'completed' || journey?.challenge) return
    onPresented(item)
  }, [journey?.challenge, item, parked, stage, onPresented])

  useEffect(() => {
    const upcoming = items[index + 1]
    if (parked || stage === 'paused' || stage === 'completed') { cancelPreload(); return }
    if (!upcoming || !shadow) return
    const controller = new AbortController()
    void preloadNarration(upcoming.text, config.voice, config.accent, controller.signal, isJourney)
    return () => controller.abort()
  }, [index, items, parked, shadow, isJourney, config.voice, config.accent, stage === 'paused' || stage === 'completed'])

  function delay(milliseconds: number) {
    return new Promise<void>(resolve => {
      const done = () => {
        clearTimeout(timeout)
        cancelDelay.current = null
        resolve()
      }
      const timeout = setTimeout(done, milliseconds)
      cancelDelay.current = done
    })
  }
  function resetTurn() {
    promptSpeech.current = ''
    promptSeconds.current = 0
    promptFinal.current = true
    pendingRef.current = null
    remainingRef.current = config.minutes * 60
    narratorDone.current = false
    setPending(null)
    setHintOpen(false)
    setRemaining(config.minutes * 60)
    setWordCount(0)
    setLiveSpeech('')
    setError('')
  }
  function recordProgress(finished: boolean, pendingAttempt?: Attempt) {
    const today = dayKey()
    const totals = { ...totalsRef.current, days: { ...totalsRef.current.days } }
    // An accepted attempt can be saved before automatic advance, while the same
    // sentence can still be retried. Append it to durable totals only on advance.
    if (pendingAttempt) countPractice(totals, pendingAttempt, today)
    if (!totals.completed) return
    onComplete({
      id, mode: config.mode, date: today,
      planned: unlimited ? attemptsRef.current.length + Number(!!pendingAttempt) : itemsRef.current.length,
      completed: totals.completed, finished, days: totals.days, seconds: totals.seconds,
      ...(totals.scored ? { score: Math.round(totals.scores / totals.scored) } : {}),
    })
  }
  function finishSession(results: Attempt[]) {
    if (stageRef.current === 'completed') return
    stop()
    move('completed')
    waitingForBatch.current = false
    setExit(false)
    setAttempts(results)
    recordProgress(unlimited || results.length >= itemsRef.current.length,
      results.length > attemptsRef.current.length ? results.at(-1) : undefined)
    if (results.some(result => result.speech || result.recorded)) tap(settings.haptics)
  }
  function forgetRecording(result: Attempt | null) {
    if (!result?.recording) return
    URL.revokeObjectURL(result.recording)
    urls.current.delete(result.recording)
    result.recording = undefined
  }
  async function refill() {
    if (!waitingForBatch.current || !onRefill || !['ready', 'paused'].includes(stageRef.current)) return
    move('refilling')
    const token = operation.current
    const controller = new AbortController()
    upload.current = controller
    try {
      await stopping.current
      if (token !== operation.current) return
      const fresh = await onRefill(controller.signal)
      if (token !== operation.current) return
      if (!fresh.length) throw new Error('No fresh sentences remain for this selection.')
      const extended = [...itemsRef.current, ...fresh]
      itemsRef.current = extended
      setItems(extended)
      waitingForBatch.current = false
      indexRef.current++
      setIndex(indexRef.current)
      move('ready')
      void run(extended[indexRef.current])
    } catch (failure) {
      if (token !== operation.current) return
      setEndNotice(failure instanceof Error && !(failure instanceof TypeError)
        ? failure.message : 'Fresh sentences are unavailable right now. Choose another topic to continue.')
      finishSession(attemptsRef.current)
    } finally {
      if (upload.current === controller) upload.current = null
    }
  }
  function advance(result: Attempt, continueAutomatically = config.auto || config.mode === 'free') {
    if (stageRef.current === 'completed' || waitingForBatch.current || itemsRef.current[indexRef.current].id !== result.item.id) return
    const updated = attemptsRef.current
    updated.push(result)
    countPractice(totalsRef.current, result, dayKey())
    if (indexRef.current + 1 >= itemsRef.current.length) {
      if (!unlimited || !onRefill) {
        if (unlimited) setEndNotice('You’ve reached the end of the fresh sentences in this selection. Choose another topic to keep going.')
        finishSession(updated)
        return
      }
      recordProgress(false)
      stop()
      resetTurn()
      waitingForBatch.current = true
      move('ready')
      void refill()
      return
    }
    recordProgress(false)
    stop(true)
    indexRef.current++
    setIndex(indexRef.current)
    resetTurn()
    move('ready')
    if (continueAutomatically) void run(itemsRef.current[indexRef.current])
  }
  const unfinishedShadow = (result: Attempt) => shadow && (result.finalTranscript === false || result.incompleteSentence)

  async function confirm(result: Attempt) {
    settleClock()
    setContinuingSentence(false)
    if (shadow && result.evaluated && !result.incompleteSentence && shouldContinueShadowing(result.item.text, result.speech)) {
      result.incompleteSentence = true
    }
    result.day ??= dayKey()
    const firstConfirmation = pendingRef.current !== result
    pendingRef.current = result
    setPending(result)
    if ((journey || unlimited) && firstConfirmation && !result.skipped && (words(result.speech).length > 0 || result.recorded)) {
      journey?.onAccepted(result.item.id)
      recordProgress(false, result)
    }
    const needsReview = result.finalTranscript === false || (result.evaluated?.score ?? 100) < 100
    if (firstConfirmation && !result.skipped && !needsReview) {
      comboRef.current++
      const combo = comboRef.current
      const text = combo >= 5 ? `${combo} in a row!` : combo === 3 ? '3 in a row!' : praisePool[(combo - 1) % praisePool.length]
      setCoachPop(text)
      playDing(settings.sound !== false)
    } else if (result.skipped || needsReview) {
      comboRef.current = 0
      setCoachPop('')
    }
    move('review')
    // Give the learner a deliberate choice after the bounded tail recovery expires.
    if (unfinishedShadow(result) || (!config.auto && config.mode !== 'free')) return
    const token = operation.current
    // Comfortable human pace: let the green check, ding, and +1 register before advancing.
    await delay(shadow ? needsReview ? 1800 : 720 : 620)
    if (operation.current === token && stageRef.current === 'review') advance(result)
  }
  const attemptFor = (turn: LessonItem): Attempt => ({
    item: turn, speech: promptSpeech.current, seconds: promptSeconds.current, evaluated: null, finalTranscript: promptFinal.current,
  })
  function secondsLeft() {
    const elapsed = turnClock.current === null ? 0 : (performance.now() - turnClock.current) / 1000
    return Math.max(0, remainingRef.current - elapsed)
  }
  async function prepare(useCloud: boolean, valid: () => boolean) {
    // A parked lesson can resume after the learner changes Android recognition settings.
    // Wait for any permission prompt to finish before resolving the current choices.
    while (preflight.current) await preflight.current.catch(() => {})
    if (!valid()) return
    const recordingOnly = useCloud || along
    const { locale, network } = settings
    const cached = nativeTarget.current
    if (recordingOnly ? recordingAllowed.current : cached?.locale === locale && cached.network === network) return
    requestingPermission.current = true
    preflight.current = (recordingOnly
      ? prepareRecording().then(() => { recordingAllowed.current = true })
      : prepareSpeech(locale, network).then(resolution => {
        nativeTarget.current = { locale, network, resolution }
        setSpeechNotice(resolution.mode === 'system' ? 'Using Android system recognition'
          : resolution.mode === 'offline-fallback' ? `Using the installed ${resolution.locale} offline pack` : '')
      }))
      .finally(() => { requestingPermission.current = false; preflight.current = null })
    await preflight.current
  }
  async function recordTurn(turn: LessonItem, useCloud: boolean, valid: () => boolean, playNarrator: () => Promise<void>) {
    recorderStart.current = beginRecording(useCloud)
    await recorderStart.current
    if (!valid()) return
    recorderStart.current = null
    recording.current = true
    let samples = 0
    let audibleSamples = 0
    let timer: ReturnType<typeof setTimeout>
    let metering = true
    const meter = async () => {
      try {
        const { value } = await recordingLevel()
        if (!metering || !valid()) return
        samples++
        if (value >= .006) audibleSamples++
        level.current?.style.setProperty('--input-level', String(Math.sqrt(value)))
        controlsRef.current?.style.setProperty('--input-level', String(Math.sqrt(value)))
        stagePanel.current?.style.setProperty('--input-level', String(Math.sqrt(value)))
        timer = setTimeout(() => void meter(), 180)
      } catch {
        // The recording status still works if audio levels are unavailable.
      }
    }
    const stopMeter = () => {
      metering = false
      clearTimeout(timer)
      if (cancelMeter.current === stopMeter) cancelMeter.current = null
    }
    cancelMeter.current = stopMeter
    void meter()
    try {
      if (along) {
        await playNarrator()
      } else {
        if (!shadow && turnClock.current === null) turnClock.current = performance.now()
        move('listening')
        await new Promise<void>(resolve => {
          const done = () => {
            clearTimeout(timeout)
            finishRecording.current = null
            resolve()
          }
          const timeout = setTimeout(done, (shadow ? 25 : Math.min(60, secondsLeft())) * 1000)
          finishRecording.current = done
        })
      }
    } finally {
      stopMeter()
    }
    if (!valid()) return
    move('processing')
    recorderEnd.current = endRecording()
    const data = await recorderEnd.current
    if (!valid()) return
    recorderEnd.current = null
    recording.current = false
    settleClock()
    if (!useCloud) {
      const url = URL.createObjectURL(data.blob)
      urls.current.add(url)
      await confirm({ item: turn, speech: '', seconds: data.seconds, recording: url, recorded: true, evaluated: null })
      return
    }
    if (data.seconds < 10) throw new Error('Cloud transcription needs at least 10 seconds of recording. For shorter replies, use Android recognition.')
    if (samples >= 10 && audibleSamples < 2) throw new NoSpeech()
    const controller = new AbortController()
    upload.current = controller
    const { transcribe } = await import('../../services/coach')
    if (!valid()) return
    const text = await transcribe(settings.coach, data.blob, data.seconds, controller.signal)
    if (!valid()) return
    upload.current = null
    if (!text) throw new NoSpeech()
    await confirm({ item: turn, speech: text, seconds: data.seconds, recordingWindow: true, evaluated: shadow ? align(turn.text, text) : null })
  }
  async function run(turn: LessonItem, replayOnly = false, forceNative = false) {
    if (!['ready', 'error', 'paused', 'review'].includes(stageRef.current)) return
    const previous = stageRef.current
    const token = ++operation.current
    const valid = () => operation.current === token
    const useCloud = cloud && !forceNative
    const timing = native && !replayOnly ? beginVoiceTiming() : undefined
    const playNarrator = async () => {
      setLoadingNarration(true)
      stagePanel.current?.style.setProperty('--narrator-progress', '0')
      try {
        await say(turn.text, voices, config.voice, config.rate, {
          ...narration,
          onMediaPlaying: playing => { if (valid()) setMediaPlaying(playing) },
          onMediaProgress: share => {
            if (valid()) stagePanel.current?.style.setProperty('--narrator-progress', String(share))
          },
          onPlayback: () => {
            if (valid()) {
              timing?.mark('audioStarted')
              setLoadingNarration(false)
              move('playing')
            }
          },
        })
        if (valid()) timing?.mark('audioEnded')
      } finally {
        if (valid()) { setLoadingNarration(false); setMediaPlaying(false) }
      }
    }
    const meter = (value: number) => {
      if (!valid()) return
      const v = String(value)
      level.current?.style.setProperty('--input-level', v)
      controlsRef.current?.style.setProperty('--input-level', v)
      stagePanel.current?.style.setProperty('--input-level', v)
    }
    setError('')
    setLiveSpeech('')
    finishRequested.current = false
    if (!replayOnly) {
      forgetRecording(pendingRef.current)
      pendingRef.current = null
      setPending(null)
    }
    move('preparing')
    try {
      await stopping.current
      if (!valid()) return
      if (!native) throw new Error('Open the Android app to use narration and the microphone.')
      if (replayOnly) {
        await playNarrator()
        if (valid()) {
          narratorDone.current = true
          move(previous === 'review' ? 'review' : 'ready')
        }
        return
      }
      let micError: unknown = null
      try {
        await prepare(useCloud, valid)
      } catch (failure) {
        micError = failure
      }
      if (!valid()) return
      if (document.hidden || !(await NativeApp.getState()).isActive) { if (valid()) pause(); return }
      if (!valid()) return
      const target = nativeTarget.current?.resolution
      const warmingMic = !micError && !along && !useCloud && target?.offline
        ? (bufferedMic.current ??= openBufferedSpeech(target.locale))
        : null
      if (!countedDown.current && !micError) {
        move('countdown')
        await delay(450)
        if (!valid()) return
        countedDown.current = true
        move('preparing')
      }
      let buffered = warmingMic ? await warmingMic : false
      if (!valid()) return
      if (buffered) timing?.mark('bufferingAvailable')
      const playback = !along && !narratorDone.current && (shadow || config.narrate)
        ? playNarrator().then(() => {
          if (!valid()) return
          narratorDone.current = true
          move('preparing')
        })
        : undefined
      if (micError || along || useCloud) {
        await playback
        if (!valid()) return
        if (micError) throw micError
        await recordTurn(turn, useCloud, valid, playNarrator)
        return
      }
      // Subscriptions can be installed during narration, with the audio gate still closed.
      void playback?.catch(() => {})

      let recoveries = 0
      let shadowText = ''
      let shadowSeconds = 0
      let shadowFinal = true
      let startAfter = playback
      while (valid()) {
        if (finishRequested.current || (!shadow && secondsLeft() < .5)) {
          if (promptSpeech.current) { await confirm(attemptFor(turn)); return }
          throw new NoSpeech()
        }
        const turns = 'wordCount' in turn ? turn.wordCount : 0
        const limit = shadow ? Math.max(20, Math.min(48, Math.round(14 + turns * 1.4))) : Math.max(1, Math.min(60, secondsLeft()))
        move('preparing')
        setLiveSpeech(shadowText)
        timing?.route(buffered ? 'buffered' : target?.offline ? 'on-device' : 'system')
        const current = listen(target?.locale ?? settings.locale, target?.offline === true, limit, () => {
          if (!valid() || finishRequested.current) return
          if (!shadow && turnClock.current === null) turnClock.current = performance.now()
          // Cue only when this turn has audio input.
          if (!shadowText) tap(settings.haptics)
          move('listening')
        }, meter, {
          buffered,
          startAfter,
          targetText: shadow ? turn.text : undefined,
          previousText: shadowText,
          noSpeechMs: shadowText ? 3000 : undefined,
          onTiming: (event, nativeMs) => {
            if (!valid()) return
            timing?.mark(event, nativeMs)
            if (event === 'drainRequested' && stageRef.current === 'listening') move('processing')
          },
          onPartial: text => {
            if (!valid()) return
            setLiveSpeech(joinSpeechTurns(shadowText, text))
            if (!shadow) setWordCount(words([promptSpeech.current, text].filter(Boolean).join(' ')).length)
          },
        })
        startAfter = undefined
        capture.current = current
        try {
          const result = await current.result
          if (!valid()) return
          capture.current = null
          if (shadow) {
            const speech = joinSpeechTurns(shadowText, result.text)
            if (!words(speech).length) throw new NoSpeech()
            setLiveSpeech(speech)
            if (!shadowText && result.endedNaturally && shouldContinueShadowing(turn.text, speech)) {
              shadowText = speech
              shadowSeconds = result.seconds
              shadowFinal = result.final
              setContinuingSentence(true)
              continue
            }
            await confirm({ item: turn, speech, seconds: shadowSeconds + result.seconds,
              evaluated: align(turn.text, speech), finalTranscript: shadowFinal && result.final })
            return
          }
          setLiveSpeech('')
          promptSpeech.current = [promptSpeech.current, result.text].filter(Boolean).join(' ')
          promptSeconds.current += result.seconds
          promptFinal.current &&= result.final
          setWordCount(words(promptSpeech.current).length)
        } catch (failure) {
          if (!valid()) return
          capture.current = null
          if (failure instanceof BufferedSpeechUnavailable && buffered) {
            buffered = false
            await playback
            await closeBufferedSpeech()
            if (!valid()) return
            bufferedMic.current = Promise.resolve(false)
            continue
          }
          if (failure instanceof CaptureSuspended) {
            nativeTarget.current = null
            pause()
            setError(failure.message)
            return
          }
          if (!(failure instanceof NoSpeech)) {
            if (failure instanceof RecognitionInterrupted && recoveries++ === 0 && !finishRequested.current) {
              await playback
              if (!valid()) return
              continue
            }
            throw failure
          }
          if (shadowText) {
            await confirm({ item: turn, speech: shadowText, seconds: shadowSeconds,
              evaluated: align(turn.text, shadowText), finalTranscript: shadowFinal })
            return
          }
          if (finishRequested.current || (!shadow && secondsLeft() < .5)) {
            if (promptSpeech.current) { await confirm(attemptFor(turn)); return }
            throw failure
          }
          // Never replay narration automatically on silence — pause calmly and let the user tap Start or Replay.
          if (config.mode === 'interview' && promptSpeech.current) { await confirm(attemptFor(turn)); return }
          pause()
          setError(promptSpeech.current
            ? 'Take your time. Tap Resume when you’re ready to continue.'
            : shadow
              ? 'Didn’t catch anything. Tap Resume to try again, or Replay to hear it.'
              : 'Didn’t catch anything. Tap Resume when you’re ready.')
          return
        }
        if (finishRequested.current && promptSpeech.current) { await confirm(attemptFor(turn)); return }
      }
    } catch (failure) {
      if (!valid()) return
      if (failure instanceof NarrationInterrupted) {
        pause()
        setError(failure.message)
        return
      }
      stop()
      setError(failure instanceof Error ? failure.message : 'Audio was interrupted. Try again.')
      move('error')
    }
  }

  function finishPrompt() {
    if (stageRef.current === 'listening') {
      if (finishRecording.current) { finishRecording.current(); return }
      if (capture.current && !shadow) {
        finishRequested.current = true
        move('processing')
        capture.current.finish()
        return
      }
    }
    if (promptSpeech.current) {
      stop()
      void confirm(attemptFor(item))
    }
  }

  function resume() {
    if (waitingForBatch.current) { void refill(); return }
    if (pendingRef.current) {
      move('review')
      void confirm(pendingRef.current)
      return
    }
    void run(itemsRef.current[indexRef.current])
  }
  reenter.current = resume
  const busy = activeStages.includes(stage)
  const accent = modeInfo[config.mode].accent
  const topic = topics.find(entry => entry.id === config.topic) ?? topics.find(entry => entry.id === item.topic)
  const leave = () => { pause(); setExit(true) }
  const showText = !shadow || config.subtitles
  const phrases = shadow ? item.text.split(/(?<=[,;])\s+/u) : []
  const transcript = stage === 'review' ? pending?.speech ?? '' : liveSpeech
  const liveProgress = shadow && ['preparing', 'listening', 'processing', 'review'].includes(stage) && transcript
    ? sentenceProgress(item.text, transcript) : null
  const reviewNeedsAttention = stage === 'review' && !!pending &&
    (pending.finalTranscript === false || pending.incompleteSentence || (pending.evaluated?.score ?? 100) < 100)
  const finalReview = stage === 'review' && pending?.finalTranscript !== false && !pending?.incompleteSentence
  const renderLiveText = () => {
    if (!showText) return 'Listen for the full sentence'
    if (!shadow) return item.text
    let wordIndex = 0
    return phrases.map((phrase, pIdx) => (
      <span key={pIdx}>
        {pIdx > 0 && <>{' '}<span className="journey-phrase-divider" aria-hidden hidden={!phraseGuides} /></>}
        {phrase.split(/(\s+)/).map((chunk, cIdx) => {
          if (/^\s+$/.test(chunk)) return chunk
          const tokenCount = words(chunk).length
          const states = liveProgress?.states.slice(wordIndex, wordIndex + tokenCount)
          const status = !states?.length ? '' : states.every(state => state === 'exact')
            ? finalReview ? ' matched' : ' heard-live'
            : states.includes('tentative') ? ' heard-uncertain'
              : finalReview || (stage !== 'review' && wordIndex < (liveProgress?.lastTarget ?? -1)) ? ' heard-different' : ''
          wordIndex += tokenCount
          return <span key={cIdx} className={`live-word${status}`}>{chunk}</span>
        })}
      </span>
    ))
  }
  const savingTurn = waitingForBatch.current || ((isJourney || unlimited) && !!pending)
  const dot = stage === 'listening' || (along && stage === 'playing')
  const reviewGood = stage === 'review' && !reviewNeedsAttention
  const pose = stage === 'playing' ? 'narrating' : stage === 'listening' ? 'listening'
    : stage === 'processing' ? 'processing' : reviewGood ? 'success'
      : stage === 'error' || reviewNeedsAttention || (stage === 'paused' && error) ? 'retry'
        : stage === 'paused' ? 'paused' : busy ? 'preparing' : 'idle'
  const canReplay = native && shadow && !along && config.replay !== false && !busy && !waitingForBatch.current
  const cueAvailable = 'hint' in item || (showText && phrases.length > 1)
  const cueOpen = 'hint' in item ? hintOpen : phraseGuides
  const replayReference = () => { if (canReplay) void run(item, true) }
  const status = along && stage === 'playing' ? 'Speak along'
    : cloud && stage === 'listening' ? 'Transcribing with your coach'
      : stage === 'listening' && continuingSentence ? 'Continue the sentence'
      : loadingNarration ? 'Loading the example'
        : stage === 'review' && reviewNeedsAttention ? 'Take another look'
          : stage === 'review' && coachPop ? coachPop : stageCopy[stage]
  const micAction = stage === 'paused' ? 'Resume practice' : busy ? 'Pause practice' : stage === 'review' ? 'Next item' : 'Start practice'
  const micCaption = stage === 'paused' ? 'Resume' : busy ? 'Pause' : stage === 'review' ? 'Next' : 'Start'
  const controlVisual = stage === 'review' ? reviewGood ? 'complete' : 'next'
    : stage === 'listening' ? 'listening'
      : mediaPlaying ? 'playing'
        : busy ? 'working' : 'ready'
  const note = error || (!native ? 'Open the Android app to practise aloud.'
    : along ? 'Headphones recommended' : cloud && stage === 'listening' ? 'Speak for at least 10 seconds, then finish.'
      : stage === 'review' && pending?.finalTranscript === false ? 'Android returned a partial transcript.'
        : stage === 'review' && pending?.incompleteSentence ? 'Sentence unfinished. Word match is unscored.'
        : stage === 'review' && pending?.evaluated ? `${pending.evaluated.score}% transcript match`
          : stage === 'listening' && liveProgress ? `${liveProgress.matched} of ${liveProgress.total} words matched so far`
            : wordCount ? `${wordCount} recognised words` : speechNotice)


  return <section className={`session-view session-${accent}`} hidden={parked}>
    {stage === 'completed' ? <Report config={config} attempts={attempts} planned={unlimited ? attempts.length : items.length} endNotice={endNotice} voices={voices} coach={focusedReview ? undefined : settings.coach} name={settings.name}
      journey={journey} reduced={settings.reduced} sound={settings.sound !== false} onDone={onClose} onAgain={onAgain} onNew={focusedReview ? undefined : onNew} onFocusPractice={onFocusPractice} /> : <>
      <header className="session-header"><IconButton label="Leave practice" onClick={leave}><ArrowLeft size={23} aria-hidden /></IconButton>
        <div><strong>{isJourney ? 'Fluency Journey' : focusedReview ? 'Focused practice' : unlimited ? 'Unlimited practice' : modeInfo[config.mode].title}</strong><small>{journey ? `Level ${journey.level.number}${journey.challenge ? ' · Speaking challenge' : ''}` : topic?.short ?? (config.topic === 'custom' ? 'Custom topic' : '')}</small></div>
        <span aria-label={unlimited ? `Sentence ${index + 1}` : `Exercise ${index + 1} of ${items.length}`}>{unlimited ? `#${index + 1}` : `${index + 1}/${items.length}`}</span>
      </header>
      <div className="unit-track" role="progressbar" aria-label="Practice progress" aria-valuemin={0} aria-valuemax={unlimited ? undefined : items.length} aria-valuenow={index} aria-valuetext={unlimited ? `Sentence ${index + 1}` : `${index} of ${items.length} completed`}>{(unlimited ? items.slice(index - index % 8, index - index % 8 + 8) : items).map((entry, offset) => {
        const i = unlimited ? index - index % 8 + offset : offset
        return <m.span key={entry.id} className={`${i < index && (!isJourney || !attemptsRef.current[i]?.skipped) ? 'filled' : i === index ? 'filled current' : ''}`}
        initial={false} animate={{ scaleX: i <= index ? 1 : .98, opacity: i === index ? .92 : 1 }} transition={spring} />
      })}</div>
      <div className="speaking-stage" ref={stagePanel} data-pose={pose}>
        <div className="stage-topline">
          <p className="listen-state" role="status">{dot && <i aria-hidden />}{status}</p>
          {along && <Headphones size={18} aria-hidden />}
          {!shadow && <p className="speaking-clock" aria-label="Speaking time remaining">{timeLabel(remaining)}</p>}
        </div>
        <SpeakingScene
          topic={topic?.id ?? item.topic}
          text={item.text}
          pose={pose}
          mediaPlaying={mediaPlaying}
          heard={!!liveProgress?.matched || wordCount > 0}
          transcript={transcript}
          showWords={showText}
          tier={mascotTier(journey ? journey.level.number - 1 + (journey.completed === 10 ? 1 : 0) : 0)}
          onReplay={canReplay ? replayReference : undefined}
          cueOpen={cueOpen}
          onCue={cueAvailable && !busy ? () => 'hint' in item ? setHintOpen(value => !value) : setPhraseGuides(value => !value) : undefined}
        />
        <div key={item.id} className={`sentence-card${reviewGood ? ' card-complete' : ''}`}
          data-long={words(item.text).length >= 17 || undefined}>
          <div className="narrator-track" data-on={mediaPlaying} aria-hidden><span /></div>
          <h1 id="practice-sentence">{renderLiveText()}</h1>
          {'hint' in item && <details open={hintOpen} onToggle={event => setHintOpen(event.currentTarget.open)}>
            <summary><Lightbulb size={16} aria-hidden /> Speaking hints</summary><p>{item.hint}</p>
          </details>}
        </div>
        {shadow && showText && (isJourney || phrases.length > 1) && <Button className="text-button journey-phrase-toggle"
          aria-controls="practice-sentence" aria-pressed={phraseGuides} onClick={() => setPhraseGuides(value => !value)}>Phrase pauses</Button>}
        <div className={`audio-controls ${stage}`} data-control={controlVisual} ref={controlsRef}>
          <div className="stage-controls">
            {shadow && !along && config.replay !== false && <Button className="stage-side-action" disabled={!canReplay} onClick={replayReference}>
              <Volume2 size={20} aria-hidden /> Replay
            </Button>}
            <div className="stage-primary-action">
              <div className="audio-orbit">
                <span className="orbit-ring" aria-hidden />
                <span className="orbit-level" ref={level} aria-hidden />
                {reviewGood && <SparkBurst count={4} />}
                <m.button type="button" className="microphone" aria-label={micAction}
                  whileTap={{ scale: .95 }} transition={spring} onClick={() => {
                    if (stage === 'paused') resume()
                    else if (busy) pause()
                    else if (stage === 'review' && pending) advance(pending)
                    else void run(item)
                  }}>
                  <span key={controlVisual} className="feedback-icon" data-working={controlVisual === 'working' || undefined} aria-hidden>
                    {controlVisual === 'complete' ? <Check size={30} /> :
                      controlVisual === 'next' ? <ArrowRight size={29} /> :
                        controlVisual === 'playing' ? <AudioLines size={30} /> :
                          controlVisual === 'listening' ? <Mic size={30} /> :
                            controlVisual === 'working' ? <Loader size={26} /> : <Play size={26} fill="currentColor" />}
                  </span>
                </m.button>
              </div>
              <span aria-hidden>{micCaption}</span>
            </div>
            <Button className="stage-side-action stage-skip" disabled={savingTurn} onClick={() => {
              forgetRecording(pendingRef.current)
              advance({ item, speech: '', seconds: 0, evaluated: null, skipped: true })
            }}><SkipForward size={19} aria-hidden /> Skip</Button>
          </div>
          <VoiceWave mode={stage === 'listening' ? 'listening' : mediaPlaying ? 'playing' : 'idle'} />
          {note && <p className="supporting control-note" role={error ? 'status' : undefined}>{note}</p>}
        </div>
      </div>
      <div className="session-actions">
        {stage === 'review' && config.auto && pending && !unfinishedShadow(pending) && <Button className="secondary" onClick={pause}><Pause size={17} aria-hidden /> Pause before next</Button>}
        {(!shadow || cloud) && stage !== 'review' && <Button className="secondary"
          disabled={stage === 'processing' || (stage !== 'listening' && !wordCount)} onClick={finishPrompt}>Finish answer</Button>}
        {stage === 'review' && pending && !config.auto && <Button className="primary" onClick={() => advance(pending)}>{index + 1 >= items.length ? 'See report' : 'Next'} <ArrowRight size={17} aria-hidden /></Button>}
        {stage === 'review' && pending && (!config.auto || reviewNeedsAttention) && <Button className="secondary" onClick={() => { stop(); forgetRecording(pending); resetTurn(); move('ready'); void run(item) }}><RotateCcw size={17} aria-hidden /> Retry</Button>}
        {stage === 'error' && cloud && <Button className="secondary" onClick={() => { setNativeOverride(true); void run(item, false, true) }}>Use Android recognition</Button>}
      </div>
      <Button className="text-button full end-session" onClick={leave}>Finish session</Button>
    </>}
    {exit && <Sheet title="Leave this practice?" onClose={() => setExit(false)}>
      <p className="sheet-note">Continue from Home while this app stays open, or finish to save your results. Practice recordings are available until you close the session.</p>
      <div className="dialog-actions"><Button className="secondary" onClick={() => {
        setExit(false)
        onPark()
      }}>Continue later</Button>
        <Button className="primary" onClick={() => finishSession([...attemptsRef.current, ...(pendingRef.current ? [pendingRef.current] :
          promptSpeech.current ? [attemptFor(item)] : [])])}>Finish session</Button></div>
      <Button className="text-button full" onClick={() => { setExit(false); resume() }}>Keep practising</Button>
    </Sheet>}
  </section>
}
