import { Activity, ArrowRight, CalendarDays, ChevronRight } from 'lucide-react'
import { Button, Heading, ModeIcon, modeInfo } from '../components/ui'
import { dayKey, streak, timeLabel, type Aggregate } from '../services/storage'
import { modes } from './Home'
import { m } from 'motion/react'

export function Progress({ entries, onPractice }: { entries: Aggregate[]; onPractice: () => void }) {
  const total = entries.reduce((sum, entry) => sum + entry.seconds, 0)
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - i))
    const key = dayKey(date)
    return {
      key, label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      seconds: entries.filter(entry => entry.date === key).reduce((sum, entry) => sum + entry.seconds, 0),
    }
  })
  const maximum = Math.max(1, ...week.map(day => day.seconds))
  return <>
    <Heading title="Progress" subtitle="Every time you speak, it adds up." />
    <section className="progress-summary" aria-label="Practice totals">
      <div><small>Total speaking</small><strong>{timeLabel(total)}</strong></div>
      <div><small>Completed sessions</small><strong>{entries.filter(entry => entry.finished ?? entry.completed === entry.planned).length}</strong></div>
      <div><small>Day streak</small><strong>{streak(entries)}</strong></div>
    </section>
    {!entries.length && <section className="empty card">
      <span className="mode-icon teal"><Activity aria-hidden size={25} /></span>
      <h2>Make your first move</h2><p>Finish a session to start tracking your speaking time and practice streak.</p>
      <Button className="primary" onClick={onPractice}>Explore practice <ArrowRight size={17} aria-hidden /></Button>
    </section>}
    <section className="card section">
      <h2><CalendarDays size={20} aria-hidden /> Last 7 days</h2>
      <div className="week" role="list" aria-label="Daily speaking time">
        {week.map(day => <div className="week-day" key={day.key} role="listitem" aria-label={`${day.label}, ${timeLabel(day.seconds)}`}>
          <div className="week-rail"><m.span initial={{ scaleY: 0 }} animate={{ scaleY: day.seconds / maximum }} /></div><small>{day.label}</small>
        </div>)}
      </div>
    </section>
    {entries.length > 0 && <>
      <section className="card section"><h2>Practice mix</h2>
        <div className="mix">{modes.map(mode => {
          const count = entries.filter(entry => entry.mode === mode).length
          return <div key={mode}><ModeIcon mode={mode} /><span>{modeInfo[mode].title}</span><strong>{count}</strong></div>
        })}</div>
      </section>
      <section className="section"><h2>Recent sessions</h2>
        <div className="mode-list">{entries.slice(0, 8).map(entry => <div className="mode-row history" key={entry.id}><ModeIcon mode={entry.mode} />
          <span><strong>{modeInfo[entry.mode].title}</strong><small>{new Date(`${entry.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {entry.completed}/{entry.planned} attempted</small></span>
          <span className="history-time">{timeLabel(entry.seconds)}</span><ChevronRight size={15} aria-hidden className="history-mark" />
        </div>)}</div>
      </section>
    </>}
  </>
}
