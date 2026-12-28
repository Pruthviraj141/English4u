import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { m } from 'motion/react'
import type { CoachFeedback, FeedbackSample } from '../../lib/coach-contract'
import type { Mode } from '../../data/content'
import type { Settings } from '../../services/storage'
import type { Attempt } from './Report'

function privateText(text: string, name: string) {
  let redacted = text.replace(/\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[private]')
    .replace(/(?:\+\d{1,3}[ -]?)?(?:\d[ -]?){9,}\d/g, '[private]')
  const names = new Set([name.trim(), ...name.trim().split(/\s+/).filter(part => part.length >= 3)])
  for (const part of names) {
    if (!part) continue
    const literal = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    redacted = redacted.replace(new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'giu'), '[private]')
  }
  return redacted
}
function samplesFor(attempts: Attempt[], name: string): FeedbackSample[] {
  const usable = attempts.filter(attempt => !attempt.skipped && attempt.speech.trim()).slice(0, 40)
  const perAttempt = Math.min(5500, Math.floor(12500 / Math.max(1, usable.length)))
  return usable.map(({ item, speech, evaluated }) => {
    const sample: FeedbackSample = {
      prompt: privateText(item.text, name).slice(0, 300),
      transcript: privateText(speech, name).slice(0, perAttempt).trim(),
    }
    if (evaluated) {
      const quote = (value: string) => privateText(value, name).slice(0, 72)
      sample.match = {
        score: evaluated.score,
        missing: evaluated.edits.flatMap(edit => edit.kind === 'missing' && edit.expected ? [quote(edit.expected)] : []).slice(0, 5),
        substitutions: evaluated.edits.flatMap(edit => edit.kind === 'substitution' ? [quote(`${edit.expected} → ${edit.heard}`)] : []).slice(0, 5),
        additions: evaluated.edits.flatMap(edit => edit.kind === 'extra' && edit.heard ? [quote(edit.heard)] : []).slice(0, 5),
      }
    }
    return sample
  })
}
export default function CoachFeedbackCard({ coach, mode, attempts, name }: {
  coach: Settings['coach']; mode: Mode; attempts: Attempt[]; name: string
}) {
  const [feedback, setFeedback] = useState<CoachFeedback>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const start = setTimeout(() => {
      const samples = samplesFor(attempts, name)
      if (!samples.length) return
      void import('../../services/coach')
        .then(({ getFeedback }) => getFeedback(coach, mode, samples, controller.signal))
        .then(result => { if (!controller.signal.aborted) setFeedback(result) })
        .catch(failure => {
          if (controller.signal.aborted) return
          setError(failure instanceof Error && failure.name !== 'AbortError' && failure.name !== 'TypeError' ? failure.message : 'The AI coach is unavailable. Your local report is ready.')
        })
    }, 0)
    return () => { clearTimeout(start); controller.abort() }
  }, [coach, mode, attempts, name])
  return <m.section className="card coach-card section" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
    <h2><Sparkles size={21} aria-hidden /> AI coach</h2>
    {!feedback && <p className="supporting" role="status">{error || 'Preparing your feedback…'}</p>}
    {feedback && <>
      <p>{feedback.summary}</p>
      {feedback.strengths.length > 0 && <ul>{feedback.strengths.map((strength, index) => <li key={index}>{strength}</li>)}</ul>}
      {feedback.corrections.map(correction => <article className="coach-example" key={correction.original}>
        <h3>{correction.kind === 'technical' ? 'Technical accuracy' : 'Natural phrasing'}</h3>
        <small>What the recogniser heard</small><p>{correction.original}</p>
        <small>{correction.kind === 'technical' ? 'A more accurate answer' : 'Natural improvement'}</small><p><strong>{correction.improved}</strong></p>
        <small>{correction.reason}</small>
      </article>)}
      <div className="coach-example"><h3>Try next</h3><p>{feedback.activity}</p></div>
    </>}
  </m.section>
}
