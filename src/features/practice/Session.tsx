import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, Check, Headphones, Lightbulb, Mic, Pause, Play, RotateCcw, SkipForward, Volume2 } from 'lucide-react'
import { m } from 'motion/react'
import { Button, IconButton, Sheet, modeInfo, spring } from '../../components/ui'
import { topics, type Sentence, type Prompt } from '../../data/content'
import { align } from '../../lib/scoring'
import { beginRecording, cancelRecording, endRecording, native, say, stopVoice, type Voice } from '../../services/audio'
import { listen, prepareSpeech, type Capture } from '../../services/speech'
import { dayKey, tap, timeLabel, type Aggregate, type SessionConfig, type Settings } from '../../services/storage'
import { Report, type Attempt } from '../reports/Report'
import { nextStage, type Stage } from './state'

const stageCopy: Record<Stage, string> = {
  ready: 'Ready when you are', playing: 'Narrator speaking', preparing: 'Preparing microphone…',
  listening: 'Listening', processing: 'Preparing your result…', paused: 'Practice paused',
  review: 'Attempt captured', completed: 'Session complete', error: 'Ready to try again?',
}
type Item = Sentence | Prompt

export function Session({ id, config, items, settings, voices, parked, onPark, onClose, onAgain, onComplete, setBack }: {
  id: string; config: SessionConfig; items: Item[]; settings: Settings; voices: Voice[]; parked: boolean
  onPark: () => void; onClose: () => void; onAgain: () => void
  onComplete: (entry: Aggregate) => void; setBack: (handler: (() => void) | null) => void
}) {
  const [stage, setStage] = useState<Stage>('ready')
  const stageRef = useRef<Stage>('ready')
  const [index, setIndex] = useState(0)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [pending, setPending] = useState<Attempt | null>(null)
  const [error, setError] = useState('')
  const [exit, setExit] = useState(false)
  const [remaining, setRemaining] = useState(config.minutes * 60)
  const [spoken, setSpoken] = useState('')
  const attemptsRef = useRef<Attempt[]>([])
  const remainingRef = useRef(config.minutes * 60)
  const segmentStarted = useRef(0)
  const promptSpeech = useRef('')
  const promptSeconds = useRef(0)
  const pendingRef = useRef<Attempt | null>(null)
  const indexRef = useRef(0)
  const operation = useRef(0)
  const capture = useRef<Capture | null>(null)
  const recorderStart = useRef<Promise<void> | null>(null)
  const recording = useRef(false)
  const stopping = useRef<Promise<unknown>>(Promise.resolve())
  const urls = useRef(new Set<string>())
  const level = useRef<HTMLSpanElement>(null)
  const shadow = config.mode === 'shadowing'
  const along = shadow && config.approach === 'along'
  const item = items[index]
  const move = useCallback((next: Stage) => {
    const updated = nextStage(stageRef.current, next)
    stageRef.current = updated
    setStage(updated)
  }, [])
  const settleClock = useCallback(() => {
    if (!segmentStarted.current) return
    remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - segmentStarted.current) / 1000)
    segmentStarted.current = 0
    setRemaining(Math.ceil(remainingRef.current))
  }, [])
  const stop = useCallback(() => {
    operation.current++
    const active = capture.current
    const starting = recorderStart.current
    const mic = recording.current
    capture.current = null
    recorderStart.current = null
    recording.current = false
    settleClock()
    stopping.current = Promise.allSettled([
      stopping.current,
      stopVoice(),
      active?.cancel(),
      starting || mic ? Promise.resolve(starting).catch(() => {}).then(cancelRecording) : undefined,
    ])
  }, [settleClock])
  const pause = useCallback(() => {
    if (stageRef.current === 'completed' || stageRef.current === 'paused') return
    stop()
    move('paused')
  }, [move, stop])
  useEffect(() => {
    const onHidden = () => { if (document.hidden && ['playing', 'preparing', 'listening', 'processing'].includes(stageRef.current)) pause() }
    const activeUrls = urls.current
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      stop()
      activeUrls.forEach(URL.revokeObjectURL)
      activeUrls.clear()
    }
  }, [pause, stop])

  useEffect(() => {
    if (shadow || stage !== 'listening') return
    const tick = setInterval(() => {
      if (segmentStarted.current) setRemaining(Math.max(0, Math.ceil(remainingRef.current - (performance.now() - segmentStarted.current) / 1000)))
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

  function resetTurn() {
    promptSpeech.current = ''
    promptSeconds.current = 0
    pendingRef.current = null
    remainingRef.current = config.minutes * 60
    setPending(null)
    setRemaining(config.minutes * 60)
    setSpoken('')
    setError('')
  }

  function finishSession(results: Attempt[]) {
    if (stageRef.current === 'completed') return
    stop()
    move('completed')
    setExit(false)
    setAttempts(results)
    const practiced = results.filter(result => !result.skipped && (result.speech || result.recording))
    if (practiced.length) {
      const scores = practiced.flatMap(result => result.evaluated ? [result.evaluated.score] : [])
      onComplete({
        id, mode: config.mode, date: dayKey(), planned: items.length, completed: practiced.length, finished: practiced.length === items.length,
        seconds: practiced.reduce((sum, result) => sum + result.seconds, 0),
        ...(scores.length ? { score: Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) } : {}),
      })
      tap(settings.haptics)
    }
  }

  function advance(result: Attempt) {
    if (stageRef.current === 'completed' || items[indexRef.current].id !== result.item.id) return
    stop()
    const updated = [...attemptsRef.current, result]
    attemptsRef.current = updated
    if (indexRef.current + 1 >= items.length) { finishSession(updated); return }
    indexRef.current++
    setIndex(indexRef.current)
    resetTurn()
    move('ready')
    if (config.auto && !result.skipped) void run(items[indexRef.current])
  }

  function accept(result: Attempt) {
    pendingRef.current = result
    setPending(result)
    move('review')
    if (config.auto || config.mode === 'free') advance(result)
  }

  async function run(turn: Item, narrationOnly = false) {
    if (!['ready', 'error', 'paused', 'review'].includes(stageRef.current)) return
    const previous = stageRef.current
    const token = ++operation.current
    const valid = () => operation.current === token
    const meter = (value: number) => { if (valid()) level.current?.style.setProperty('--input-level', String(value)) }
    setError('')
    if (!narrationOnly) { pendingRef.current = null; setPending(null) }
    move(shadow && !along || narrationOnly ? 'playing' : 'preparing')
    tap(settings.haptics)
    try {
      await stopping.current
      if (!valid()) return
      if (!native) throw new Error('Narration and microphone capture are available in the Android app.')
      if (narrationOnly || (shadow && !along)) {
        await say(turn.text, voices, config.voice, config.rate)
        if (!valid()) return
        if (narrationOnly) { move(previous === 'review' ? 'review' : 'ready'); return }
        move('preparing')
      }
      if (along) {
        recorderStart.current = beginRecording(valid)
        await recorderStart.current
        if (!valid()) return
        recorderStart.current = null
        recording.current = true
        move('playing')
        await say(turn.text, voices, config.voice, config.rate)
        if (!valid()) return
        move('processing')
        const data = await endRecording()
        if (!valid()) { URL.revokeObjectURL(data.url); return }
        recording.current = false
        urls.current.add(data.url)
        accept({ item: turn, speech: '', seconds: data.seconds, recording: data.url, evaluated: null })
        return
      }
      const offline = await prepareSpeech(settings.locale, settings.network)
      if (!valid()) return
      const speechLimit = shadow ? 25 : Math.min(50, Math.max(1, Math.ceil(remainingRef.current)))
      const currentCapture = listen(settings.locale, offline, speechLimit, () => {
        if (!valid()) return
        if (!shadow) segmentStarted.current = performance.now()
        move('listening')
      }, meter)
      capture.current = currentCapture
      const result = await currentCapture.result
      if (!valid()) return
      capture.current = null
      settleClock()
      if (!result.text) throw new Error('No speech was recognised. Try again when you’re ready.')
      if (shadow) {
        move('processing')
        accept({ item: turn, speech: result.text, seconds: result.seconds, evaluated: align(turn.text, result.text) })
      } else {
        promptSpeech.current = [promptSpeech.current, result.text].filter(Boolean).join(' ')
        promptSeconds.current += result.seconds
        setSpoken(promptSpeech.current)
        if (stageRef.current === 'processing' || remainingRef.current <= 1) {
          accept({ item: turn, speech: promptSpeech.current, seconds: promptSeconds.current, evaluated: null })
        } else {
          move('ready')
        }
      }
    } catch (failure) {
      if (!valid()) return
      stop()
      setError(failure instanceof Error ? failure.message : 'Audio was interrupted. Try again.')
      move('error')
    }
  }

  function finishPrompt() {
    if (stageRef.current === 'listening' && capture.current) {
      move('processing')
      capture.current.finish()
    } else if (promptSpeech.current) {
      accept({ item, speech: promptSpeech.current, seconds: promptSeconds.current, evaluated: null })
    }
  }

  function resume() {
    if (pendingRef.current) move('review')
    else move('ready')
  }
  const busy = ['playing', 'preparing', 'listening', 'processing'].includes(stage)
  const accent = modeInfo[config.mode].accent
  const topic = topics.find(entry => entry.id === item.topic)
  const leave = () => { pause(); setExit(true) }
  const showText = !shadow || config.subtitles
  const dot = stage === 'listening' || (along && stage === 'playing')

  return <section className={`session-view session-${accent}`} hidden={parked}>
    {stage === 'completed' ? <Report config={config} attempts={attempts} planned={items.length} voices={voices}
      reduced={settings.reduced} onDone={onClose} onAgain={onAgain} /> : <>
      <header className="session-header"><IconButton label="Leave practice" onClick={leave}><ArrowLeft size={23} aria-hidden /></IconButton>
        <div><strong>{modeInfo[config.mode].title}</strong><small>{topic?.short}</small></div>
        <span>{index + 1}/{items.length}</span>
      </header>
      <div className="unit-track" aria-hidden>{items.map((entry, i) => <m.span key={entry.id} className={i <= index ? 'filled' : ''}
        initial={false} animate={{ opacity: i < index ? 1 : i === index ? .73 : 1 }} />)}</div>
      <m.div key={item.id} className="sentence-card" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
        <p>{shadow ? config.approach === 'along' ? 'Speak just behind the narrator' : 'Listen, then say it back' : config.mode === 'interview' ? 'Interview question' : 'Your speaking prompt'}</p>
        <h1>{showText ? item.text : 'Listen for the full sentence'}</h1>
        {'hint' in item && <details><summary><Lightbulb size={16} aria-hidden /> Speaking hints</summary><p>{item.hint}</p></details>}
      </m.div>
      {!shadow && <p className="speaking-clock" aria-label="Speaking time remaining">{timeLabel(remaining)} <small>remaining</small></p>}
      <div className={`audio-controls ${stage}`}>
        <div className="audio-orbit">
          <span className="orbit-ring" aria-hidden />
          <span className="orbit-level" ref={level} aria-hidden />
          <m.button type="button" className="microphone" aria-label={stage === 'paused' ? 'Resume practice' : busy ? 'Pause practice' : stage === 'review' ? 'Next item' : shadow ? 'Start narration' : 'Start listening'}
            whileTap={{ scale: .91 }} transition={spring} onClick={() => {
              if (stage === 'paused') resume()
              else if (busy) pause()
              else if (stage === 'review' && pending) advance(pending)
              else void run(item)
            }}>
            {stage === 'review' ? <Check size={37} aria-hidden /> : stage === 'paused' ? <Play size={33} fill="currentColor" aria-hidden /> :
              stage === 'playing' ? <AudioLines size={39} aria-hidden /> : stage === 'listening' ? <Mic size={38} aria-hidden /> :
                stage === 'preparing' || stage === 'processing' ? <Pause size={32} aria-hidden /> :
                  shadow ? <Play size={34} fill="currentColor" aria-hidden /> : <Mic size={38} aria-hidden />}
          </m.button>
        </div>
        <p className="listen-state" role="status">{dot && <i aria-hidden />}{along && stage === 'playing' ? 'Recording while narrator speaks' : stage === 'ready' && spoken ? 'Segment saved. Continue or finish.' : stageCopy[stage]}</p>
        <p className="supporting control-note">{error || (!native ? 'Open the Android app to use audio and the microphone.' : along ? 'Headphones recommended' : stage === 'listening' ? 'Speak naturally. Pause whenever you need to.' : '')}</p>
        {spoken && <details className="live-transcript"><summary>{spoken.split(/\s+/).length} recognised words</summary><p>{spoken}</p></details>}
      </div>
      <div className="session-actions">
        {shadow && !along && <Button className="secondary" disabled={busy || stage === 'paused' || !native} onClick={() => void run(item, true)}><Volume2 size={18} aria-hidden /> Replay</Button>}
        {along && <span className="headphone-note"><Headphones size={20} aria-hidden /> Speak along</span>}
        {stage === 'review' && <Button className="secondary" onClick={() => { resetTurn(); move('ready'); void run(item) }}><RotateCcw size={17} aria-hidden /> Retry</Button>}
        <Button className="secondary" disabled={stage === 'processing'} onClick={() => {
          if (stage === 'paused') resume()
          else if (busy) pause()
          else advance({ item, speech: '', seconds: 0, evaluated: null, skipped: true })
        }}>{busy ? <Pause size={17} aria-hidden /> : <SkipForward size={17} aria-hidden />}{stage === 'paused' ? 'Resume' : busy ? 'Pause' : 'Skip'}</Button>
        {!shadow && stage !== 'review' && <Button className="primary" disabled={stage !== 'listening' && !spoken} onClick={finishPrompt}>Finish <Check size={18} aria-hidden /></Button>}
        {stage === 'review' && pending && <Button className="primary" onClick={() => advance(pending)}>{index + 1 >= items.length ? 'See report' : 'Next'} <ArrowRight size={17} aria-hidden /></Button>}
      </div>
    </>}
    {exit && <Sheet title="Leave this practice?" onClose={() => setExit(false)}>
      <p className="sheet-note">Continue from Home while this app stays open, or finish with the attempts you’ve made.</p>
      <div className="dialog-actions"><Button className="secondary" onClick={() => { setExit(false); onPark() }}>Continue later</Button>
        <Button className="primary" onClick={() => finishSession([...attemptsRef.current, ...(pendingRef.current ? [pendingRef.current] :
          promptSpeech.current ? [{ item, speech: promptSpeech.current, seconds: promptSeconds.current, evaluated: null }] : [])])}>Finish session</Button></div>
      <Button className="text-button full" onClick={() => { setExit(false); resume() }}>Keep practising</Button>
    </Sheet>}
  </section>
}
