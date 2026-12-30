import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { ArrowRight, Check, Headphones, Mic, RotateCcw, Volume2 } from 'lucide-react'
import { m, useReducedMotion } from 'motion/react'
import { Button, modeInfo } from '../../components/ui'
import { ConfettiRain, FlyingSky, Illustration, ScoreRing, SparkBurst } from '../../components/Illustration'
import type { SessionConfig, Settings } from '../../services/storage'
import { timeLabel } from '../../services/storage'
import type { Sentence, Prompt } from '../../data/content'
import { words, type align } from '../../lib/scoring'
import { native, say, stopVoice, type Voice } from '../../services/audio'
import { chapterFor, type JourneyLevel } from '../../data/journey'
import { LessonNotes } from '../journey/LessonNotes'
import { playComplete } from '../../services/sfx'

export interface Attempt {
  item: Sentence | Prompt
  day?: string
  speech: string
  seconds: number
  evaluated: ReturnType<typeof align>
  finalTranscript?: boolean
  incompleteSentence?: boolean
  recording?: string
  recorded?: boolean
  recordingWindow?: boolean
  skipped?: boolean
}
export interface JourneyResult {
  level: JourneyLevel
  completed: number
  milestone: boolean
  challenge: boolean
  nextNumber?: number
  onChallenge: () => void
  onChapters: () => void
}

const CoachFeedback = lazy(() => import('./CoachFeedback'))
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
export function Report({ config, attempts, planned, endNotice, voices, reduced, sound = true, coach, name, journey, onDone, onAgain, onNew, onFocusPractice }: {
  journey?: JourneyResult
  endNotice?: string
  config: SessionConfig; attempts: Attempt[]; planned: number; voices: Voice[]; reduced: boolean; sound?: boolean; coach?: Settings['coach']; name: string; onDone: () => void; onAgain: () => void; onNew?: () => void
  onFocusPractice: (items: (Sentence | Prompt)[]) => void
}) {
  const reducedMotion = useReducedMotion()
  const [playing, setPlaying] = useState('')
  const activePlayback = useRef('')
  const [visibleAttempts, setVisibleAttempts] = useState(40)
  const [message, setMessage] = useState('')
  const [focusOnly, setFocusOnly] = useState(false)
  const media = useRef<HTMLAudioElement>(null)
  const playbackId = useRef(0)
  const chimePlayed = useRef(false)
  const completed = attempts.filter(attempt => !attempt.skipped && (!journey || words(attempt.speech).length > 0 || attempt.recorded))
  const seconds = completed.reduce((sum, attempt) => sum + attempt.seconds, 0)
  const recognisedWords = completed.reduce((sum, attempt) => sum + words(attempt.speech).length, 0)
  const timed = completed.filter(attempt => !attempt.recordingWindow && attempt.finalTranscript !== false && !attempt.incompleteSentence && !!attempt.speech && attempt.seconds >= 1)
  const timedWords = timed.reduce((sum, attempt) => sum + words(attempt.speech).length, 0)
  const timedSeconds = timed.reduce((sum, attempt) => sum + attempt.seconds, 0)
  const scoreList = completed.flatMap(attempt => attempt.evaluated && attempt.finalTranscript !== false && !attempt.incompleteSentence ? [attempt.evaluated.score] : [])
  const score = scoreList.length ? Math.round(scoreList.reduce((sum, value) => sum + value, 0) / scoreList.length) : null
  const hasSpeaking = completed.some(attempt => !!attempt.speech || !!attempt.recorded)
  const wpm = timedSeconds >= 10 && timedWords > 0 ? Math.round(timedWords * 60 / timedSeconds) : null
  const guided = config.mode === 'shadowing' && config.approach === 'guided'
  const rows = attempts.map((attempt, index) => ({ attempt, number: index + 1 }))
  const focusAttempts = guided ? rows.filter(({ attempt }) => !attempt.skipped && (attempt.finalTranscript === false || attempt.incompleteSentence
    ? !!attempt.speech : !!attempt.evaluated && attempt.evaluated.score < 100)) : []
  const focusWords = new Set(focusAttempts.flatMap(({ attempt }) => {
    if (attempt.finalTranscript === false || attempt.incompleteSentence || !attempt.evaluated) return []
    return attempt.evaluated.edits.flatMap(edit => edit.kind !== 'match' && edit.expected ? [edit.expected] : [])
  }))
  const shownAttempts = focusOnly ? focusAttempts : rows
  const retryItems = focusAttempts.slice(0, 12).map(({ attempt }) => attempt.item)
  const unlimited = config.mode === 'shadowing' && config.durationMode === 'unlimited'
  const complete = hasSpeaking && (unlimited || completed.length >= planned)
  const levelComplete = !!journey && journey.completed === 10
  const levelReport = !!journey && !journey.challenge
  const celebration = journey?.milestone ? 'Chapter complete'
    : levelReport ? levelComplete ? 'Level complete' : hasSpeaking || journey.completed > 0 ? 'Progress saved' : 'Level paused'
    : complete ? 'Session complete' : hasSpeaking ? 'Practice saved' : 'Session ended'

  useEffect(() => {
    if (hasSpeaking && !chimePlayed.current) { chimePlayed.current = true; playComplete(sound) }
  }, [hasSpeaking, sound])
  useEffect(() => {
    const player = media.current
    const stopPlayback = () => {
      playbackId.current++
      activePlayback.current = ''
      player?.pause()
      void stopVoice()
    }
    const suspend = () => { stopPlayback(); setPlaying('') }
    const onHidden = () => { if (document.hidden) suspend() }
    const listener = native ? NativeApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) suspend() }) : undefined
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      void listener?.then(handle => handle.remove()).catch(() => {})
      stopPlayback()
    }
  }, [])
  async function playback(attempt: Attempt, recording = false) {
    const id = ++playbackId.current
    const key = `${attempt.item.id}-${recording}`
    const toggleOff = activePlayback.current === key
    activePlayback.current = toggleOff ? '' : key
    setPlaying(activePlayback.current)
    media.current?.pause()
    setMessage('')
    await stopVoice().catch(() => {})
    if (id !== playbackId.current || toggleOff) return
    try {
      if (recording && media.current && attempt.recording) {
        media.current.src = attempt.recording
        await media.current.play()
        return
      }
      await say(attempt.item.text, voices, config.voice, config.rate, { accent: config.accent, coach, journey: !!journey })
    } catch {
      if (id === playbackId.current) setMessage('Audio couldn’t play. Try again.')
    }
    if (id === playbackId.current) { activePlayback.current = ''; setPlaying('') }
  }

  return <div className="report">
    <section className="report-hero">
      {hasSpeaking && !reduced && !reducedMotion && <>
        <FlyingSky variant="home" />
        <ConfettiRain count={16} />
        <SparkBurst count={20} className="report-burst" />
      </>}
      {hasSpeaking ? <Illustration expression="celebrate" reveal float /> : <m.span className="report-mark" initial={reduced ? false : { scale: .8, opacity: .45 }} animate={{ scale: 1, opacity: 1 }}><Check size={33} aria-hidden /></m.span>}
      {hasSpeaking && <m.span className="milestone-stamp"
        initial={reduced ? false : { scale: 1.45, opacity: 0, rotate: -10 }}
        animate={{ scale: 1, opacity: 1, rotate: -2 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22, delay: .14 }}>
        {journey?.milestone ? 'Milestone' : complete ? 'Session Complete' : 'Great Practice'}
      </m.span>}
      <p>{journey ? (journey.challenge ? `Level ${journey.level.number} · Speaking challenge` : `Fluency Journey · Level ${journey.level.number}`) : unlimited ? 'Unlimited practice' : modeInfo[config.mode].title}</p>
      <h1>{celebration}</h1>
      <p>{journey?.milestone ? `10 levels completed in ${chapterFor(journey.level).title}.`
        : levelReport ? `${journey.completed} of 10 sentences practised in ${journey.level.title}.`
        : endNotice || (hasSpeaking ? 'You made time to use your voice today.' : 'You can start a new practice whenever you’re ready.')}</p>
      {hasSpeaking && (score !== null ? (
        <ScoreRing value={score / 100} label={`${score} percent average word match`} color="var(--green)" />
      ) : (
        <ScoreRing value={completed.length / Math.max(1, planned)} label={`${completed.length} of ${planned} completed`} color="var(--sky)" />
      ))}
    </section>
    <m.section className="report-metrics" aria-label="Session metrics" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : .12 }}>
      <div><small>{config.mode === 'shadowing' ? (journey ? 'Practised this session' : 'Sentences completed') : config.mode === 'interview' ? 'Questions answered' : 'Prompts completed'}</small>
        <strong><CountUp value={completed.length} reduced={reduced} /></strong></div>
      <div><small>{completed.some(attempt => attempt.recordingWindow || attempt.recorded) ? 'Recorded time' : 'Est. speaking time'}</small><strong>{seconds > 0 ? <CountUp value={seconds} display={timeLabel} reduced={reduced} /> : '—'}</strong></div>
      <div><small>Recognised words</small><strong>{recognisedWords ? <CountUp value={recognisedWords} reduced={reduced} /> : '—'}</strong></div>
      {score !== null && <div><small>Avg. word match</small><strong>{score}%</strong></div>}
      {wpm !== null && <div><small>Est. words/min</small><strong><CountUp value={wpm} reduced={reduced} /></strong></div>}
    </m.section>
    {journey ? <>
      <div className="report-actions journey-report-actions">
        {levelComplete && journey.nextNumber && <Button className="primary" onClick={onNew}>Continue to level {journey.nextNumber}<ArrowRight size={17} aria-hidden /></Button>}
        <Button className={levelComplete && journey.nextNumber ? 'secondary' : 'primary'} onClick={levelReport && !levelComplete ? onAgain : onDone}>
          {levelReport && !levelComplete ? 'Resume level' : 'Return to Journey'}
        </Button>
        {levelReport && !levelComplete && <Button className="secondary" onClick={onDone}>Return to Journey</Button>}
        {levelComplete && <Button className="secondary" onClick={onAgain}><RotateCcw size={17} aria-hidden /> {journey.challenge ? 'Try again' : 'Practise again'}</Button>}
        {journey.milestone && <Button className="secondary" onClick={journey.onChapters}>Choose another chapter</Button>}
      </div>
      {levelReport && <section className="journey-report-study" aria-label="Level practice notes">
        <LessonNotes level={journey.level} />
        {levelComplete && <div className="card">
          <h2>Say it your way</h2>
          <p>{journey.level.speakingChallenge}</p>
          <Button className="secondary" onClick={journey.onChallenge}><Mic size={17} aria-hidden /> Try a 45-second challenge</Button>
        </div>}
      </section>}
    </> : <div className="report-actions">
      {!unlimited && <Button className="secondary" onClick={onAgain}><RotateCcw size={17} aria-hidden /> Practise again</Button>}
      {onNew && <Button className="secondary" onClick={onNew}>New lesson <ArrowRight size={17} aria-hidden /></Button>}
      <Button className="primary" onClick={onDone}>Done</Button>
    </div>}
    {coach?.feedback && coach.endpoint && coach.token && recognisedWords > 0 && <Suspense fallback={<p className="supporting" role="status">Opening AI feedback…</p>}>
      <CoachFeedback coach={coach} mode={config.mode} name={name} attempts={attempts} />
    </Suspense>}
    <section className="section"><h2>{guided ? 'Sentence review' : config.mode === 'free' ? 'Your transcript' : 'Review your practice'}</h2>
      <p className="supporting">{guided ? 'Word match compares the recogniser’s transcript with the sentence. It can miss or mishear words, and it cannot assess pronunciation or accent.' : 'Transcripts are temporary. Review the words the recogniser captured.'}</p>
      {guided && focusAttempts.length > 0 && <div className="focus-review card">
        <h3>Practise these sentences again</h3>
        <p className="supporting">Tap a sentence’s speaker to hear its full example, then say it again at your own pace.</p>
        {focusWords.size > 0 && <div className="chips">{[...focusWords].slice(0, 16)
          .map(word => <span className="word tentative" key={word}>{word}</span>)}</div>}
        <div className="focus-actions">
          <Button className="primary" onClick={() => onFocusPractice(retryItems)}>Practise {retryItems.length === 1 ? 'this sentence' : `${retryItems.length} sentences`}</Button>
          <Button className="secondary" aria-pressed={focusOnly} onClick={() => {
            playbackId.current++
            activePlayback.current = ''
            setPlaying('')
            media.current?.pause()
            void stopVoice()
            setFocusOnly(value => !value)
            setVisibleAttempts(40)
          }}>
            {focusOnly ? 'Show all sentences' : `Focus on ${focusAttempts.length} ${focusAttempts.length === 1 ? 'sentence' : 'sentences'}`}
          </Button>
        </div>
      </div>}
      {!attempts.length && <p className="supporting">No attempts were captured.</p>}
      {(unlimited ? shownAttempts.slice(0, visibleAttempts) : shownAttempts).map(({ attempt, number }) => <article className="card review-card" key={attempt.item.id}>
        <header><h3>{number}. {attempt.item.text}</h3>{config.mode === 'shadowing' && <Button className="icon-button" aria-label={playing === `${attempt.item.id}-false` ? 'Stop reference' : 'Play reference'} disabled={!native} onClick={() => void playback(attempt)}><Volume2 size={19} aria-hidden /></Button>}</header>
        {attempt.recording && <Button className="secondary" onClick={() => void playback(attempt, true)}><Headphones size={17} aria-hidden />{playing === `${attempt.item.id}-true` ? 'Stop playback' : 'Play my attempt'}</Button>}
        {guided && attempt.finalTranscript === false ? <p className="supporting">Android returned a partial transcript. Word match is unscored.</p>
        : guided && attempt.incompleteSentence ? <p className="supporting">Sentence unfinished. Word match is unscored.</p>
        : attempt.evaluated ? <>
          <p className="match-label">{attempt.evaluated.score}% word match</p>
          <div className="word-edits">
            {attempt.evaluated.edits.map((edit, i) => <span key={i} className={`word ${edit.kind}`} aria-label={edit.kind === 'match' ? edit.expected : `${edit.kind}: ${edit.expected ?? ''} ${edit.heard ?? ''}`}>
              {edit.kind === 'extra' ? `+ ${edit.heard}` : edit.kind === 'missing' ? `− ${edit.expected}` : edit.kind === 'substitution' || edit.kind === 'tentative' ? `${edit.expected} → ${edit.heard}` : edit.expected}
            </span>)}
          </div>
          <p className="supporting">− Missing · + Additional · → Recognised as{attempt.evaluated.edits.some(edit => edit.kind === 'tentative') && ' · Some words sounded alike or were ambiguous'}</p>
        </> : guided && <p className="supporting">{attempt.skipped ? 'Skipped · unevaluated' : 'No recognised words · unevaluated'}</p>}
        {guided && attempt.speech && <details open={attempt.finalTranscript === false || attempt.incompleteSentence || undefined}><summary>Recognised wording</summary><p className="transcript">{attempt.speech}</p></details>}
        {config.mode !== 'shadowing' && <>
          {attempt.finalTranscript === false && <p className="supporting">Android returned a partial transcript.</p>}
          <p className="transcript">{attempt.speech || (attempt.skipped ? 'Skipped' : 'No transcript captured.')}</p>
        </>}
        {'outline' in attempt.item && attempt.item.outline && <details><summary>Reference answer outline</summary><p>{attempt.item.outline}</p></details>}
        {'sourceUrl' in attempt.item && attempt.item.sourceUrl && <a className="source-link" href={attempt.item.sourceUrl} target="_blank" rel="noreferrer">Tatoeba · {attempt.item.contributor} · {attempt.item.license}</a>}
      </article>)}
      {unlimited && shownAttempts.length > visibleAttempts && <Button className="secondary" onClick={() => setVisibleAttempts(count => count + 40)}>Show more sentences</Button>}
      <p role="status" className="supporting">{message}</p>
      <audio ref={media} onEnded={event => {
        if (event.currentTarget.ended && activePlayback.current.endsWith('-true')) {
          activePlayback.current = ''
          setPlaying('')
        }
      }} />
    </section>
  </div>
}
