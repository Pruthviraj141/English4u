import { useEffect, useRef, useState } from 'react'
import { Check, Headphones, RotateCcw, Volume2 } from 'lucide-react'
import { m, useReducedMotion } from 'motion/react'
import { Button, modeInfo } from '../../components/ui'
import type { SessionConfig } from '../../services/storage'
import { timeLabel } from '../../services/storage'
import type { Sentence, Prompt } from '../../data/content'
import { words, type align } from '../../lib/scoring'
import { native, say, stopVoice, type Voice } from '../../services/audio'

export interface Attempt {
  item: Sentence | Prompt
  speech: string
  seconds: number
  evaluated: ReturnType<typeof align>
  recording?: string
  skipped?: boolean
}
const colours = ['#eac16e', '#72caaa', '#ee9c83', '#9ca7e8']
function CountUp({ value, display = String, reduced = false }: { value: number; display?: (value: number) => string; reduced?: boolean }) {
  const prefersReduced = useReducedMotion()
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (prefersReduced || reduced || value === 0) return
    let frame = 0
    const start = performance.now()
    const draw = (timestamp: number) => {
      const progress = Math.min(1, (timestamp - start) / 500)
      setShown(Math.round(value * (1 - (1 - progress) ** 2)))
      if (progress < 1) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [value, prefersReduced, reduced])
  return <span aria-label={display(value)}>{display(prefersReduced || reduced ? value : shown)}</span>
}
export function Report({ config, attempts, planned, voices, reduced, onDone, onAgain }: {
  config: SessionConfig; attempts: Attempt[]; planned: number; voices: Voice[]; reduced: boolean; onDone: () => void; onAgain: () => void
}) {
  const reducedMotion = useReducedMotion()
  const [playing, setPlaying] = useState('')
  const [message, setMessage] = useState('')
  const media = useRef<HTMLAudioElement>(null)
  const playbackId = useRef(0)
  const completed = attempts.filter(attempt => !attempt.skipped)
  const seconds = completed.reduce((sum, attempt) => sum + attempt.seconds, 0)
  const timedWords = completed.filter(attempt => attempt.seconds >= 1).reduce((sum, attempt) => sum + words(attempt.speech).length, 0)
  const timedSeconds = completed.filter(attempt => attempt.seconds >= 1).reduce((sum, attempt) => sum + attempt.seconds, 0)
  const scoreList = completed.flatMap(attempt => attempt.evaluated ? [attempt.evaluated.score] : [])
  const score = scoreList.length ? Math.round(scoreList.reduce((sum, value) => sum + value, 0) / scoreList.length) : null
  const hasSpeaking = completed.some(attempt => !!attempt.speech || !!attempt.recording)
  const wpm = timedSeconds >= 10 && timedWords > 0 ? Math.round(timedWords * 60 / timedSeconds) : null
  const guided = config.mode === 'shadowing' && config.approach === 'guided'
  const complete = hasSpeaking && completed.length >= planned

  useEffect(() => {
    const player = media.current
    return () => { playbackId.current++; player?.pause(); void stopVoice().catch(() => {}) }
  }, [])
  async function playback(attempt: Attempt, recording = false) {
    const id = ++playbackId.current
    media.current?.pause()
    setMessage('')
    await stopVoice().catch(() => {})
    if (id !== playbackId.current) return
    const key = `${attempt.item.id}-${recording}`
    if (playing === key) { setPlaying(''); return }
    setPlaying(key)
    try {
      if (recording && media.current && attempt.recording) {
        media.current.src = attempt.recording
        await media.current.play()
        return
      }
      await say(attempt.item.text, voices, config.voice, config.rate)
    } catch {
      if (id === playbackId.current) setMessage('Audio couldn’t play. Try again.')
    }
    if (id === playbackId.current) setPlaying('')
  }

  return <div className="report">
    <section className="report-hero">
      {hasSpeaking && !reduced && !reducedMotion && <div className="confetti" aria-hidden>{Array.from({ length: 16 }, (_, index) =>
        <m.i key={index} style={{ background: colours[index % colours.length] }} initial={{ x: 0, y: 0, opacity: 0, rotate: 0 }}
          animate={{ x: (index % 8 - 3.5) * (index < 8 ? 24 : 32), y: [0, -45 - (index % 3) * 14, 46], opacity: [0, 1, 0], rotate: index * 51 }}
          transition={{ duration: 1.1, delay: .12 }} />)}</div>}
      <m.span className="report-mark" initial={reduced ? false : { scale: .8, opacity: .45 }} animate={{ scale: 1, opacity: 1 }}><Check size={33} aria-hidden /></m.span>
      <p>{modeInfo[config.mode].title}</p>
      <h1>{complete ? 'Session complete' : hasSpeaking ? 'Practice saved' : 'Session ended'}</h1>
      <p>{hasSpeaking ? 'You made time to use your voice today.' : 'You can start a new practice whenever you’re ready.'}</p>
    </section>
    <m.section className="report-metrics" aria-label="Session metrics" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : .12 }}>
      <div><small>{guided ? 'Sentences completed' : config.mode === 'interview' ? 'Questions attempted' : 'Recognised words'}</small>
        <strong><CountUp value={config.mode === 'free' ? completed.reduce((sum, attempt) => sum + words(attempt.speech).length, 0) : completed.length} reduced={reduced} /></strong></div>
      <div><small>{config.mode === 'shadowing' && config.approach === 'along' ? 'Recording time' : 'Est. speaking time'}</small><strong>{seconds > 0 ? <CountUp value={seconds} display={timeLabel} reduced={reduced} /> : '—'}</strong></div>
      {(guided || config.mode === 'free') && <div><small>{guided ? 'Avg. word match' : 'Approx. words/min'}</small>
        <strong>{guided && score !== null ? <CountUp value={score} display={value => `${value}%`} reduced={reduced} /> : !guided && wpm !== null ? <CountUp value={wpm} reduced={reduced} /> : '—'}</strong></div>}
    </m.section>
    <div className="report-actions"><Button className="primary" onClick={onDone}>Done</Button><Button className="secondary" onClick={onAgain}><RotateCcw size={17} aria-hidden /> Practise again</Button></div>
    <section className="section"><h2>{guided ? 'Sentence review' : config.mode === 'free' ? 'Your transcript' : 'Review your practice'}</h2>
      <p className="supporting">{guided ? 'Word match compares your recognised transcript with the reference. This measures which words were recognised.' : 'Transcripts are temporary. AI grammar and meaning feedback are planned for Phase 2.'}</p>
      {!attempts.length && <p className="supporting">No attempts were captured.</p>}
      {attempts.map((attempt, index) => <article className="card review-card" key={attempt.item.id}>
        <header><h3>{index + 1}. {attempt.item.text}</h3>{config.mode === 'shadowing' && <Button className="icon-button" aria-label="Play reference" disabled={!native} onClick={() => void playback(attempt)}><Volume2 size={19} aria-hidden /></Button>}</header>
        {attempt.recording && <Button className="secondary" onClick={() => void playback(attempt, true)}><Headphones size={17} aria-hidden />{playing === `${attempt.item.id}-true` ? 'Stop playback' : 'Play my attempt'}</Button>}
        {attempt.evaluated ? <>
          <p className="match-label">{attempt.evaluated.score}% word match</p>
          <div className="word-edits">
            {attempt.evaluated.edits.map((edit, i) => <span key={i} className={`word ${edit.kind}`} aria-label={edit.kind === 'match' ? edit.expected : `${edit.kind}: ${edit.expected ?? ''} ${edit.heard ?? ''}`}>
              {edit.kind === 'extra' ? `+ ${edit.heard}` : edit.kind === 'missing' ? `− ${edit.expected}` : edit.kind === 'substitution' ? `${edit.expected} → ${edit.heard}` : edit.expected}
            </span>)}
          </div>
          <p className="supporting">− Missing · + Additional · → Recognised as</p>
        </> : guided && <p className="supporting">{attempt.skipped ? 'Skipped · unevaluated' : 'No recognised words · unevaluated'}</p>}
        {config.mode !== 'shadowing' && <p className="transcript">{attempt.speech || (attempt.skipped ? 'Skipped' : 'No transcript captured.')}</p>}
        {'outline' in attempt.item && attempt.item.outline && <details><summary>Reference answer outline</summary><p>{attempt.item.outline}</p></details>}
        {'sourceUrl' in attempt.item && attempt.item.sourceUrl && <a className="source-link" href={attempt.item.sourceUrl} target="_blank" rel="noreferrer">Tatoeba · {attempt.item.contributor} · {attempt.item.license}</a>}
      </article>)}
      <p role="status" className="supporting">{message}</p>
      <audio ref={media} onEnded={() => setPlaying('')} />
    </section>
  </div>
}
