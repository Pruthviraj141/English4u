import { Lightbulb } from 'lucide-react'
import { grammarNotes, type JourneyLevel } from '../../data/journey'

export function LessonNotes({ level }: { level: JourneyLevel }) {
  return <details className="journey-notes">
    <summary><Lightbulb size={17} aria-hidden /> Language and delivery</summary>
    <div className="journey-expressions" aria-label="Useful expressions">{level.expressions.map(phrase => <span key={phrase}>{phrase}</span>)}</div>
    <ul>{level.grammarFocus.map(key => <li key={key}>{grammarNotes[key]}</li>)}</ul>
    <p>{level.articulation}</p>
    {'registerNote' in level && level.registerNote && <p>{level.registerNote}</p>}
  </details>
}
