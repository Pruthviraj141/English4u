import { Activity, ArrowRight, CalendarDays, ChevronRight, Flame, Target } from 'lucide-react'
import { Button, Heading, ModeIcon, modeInfo } from '../components/ui'
import { sentences } from '../data/content'
import { activityByDay, dayKey, streak, timeLabel, type Aggregate } from '../services/storage'
import { modes } from './Home'
import { m } from 'motion/react'

export function Progress({ entries, goal, seen, onPractice }: { entries: Aggregate[]; goal: number; seen: ReadonlySet<string>; onPractice: () => void }) {
  const total = entries.reduce((sum, entry) => sum + entry.seconds, 0)
  const activity = activityByDay(entries)
  const coverage = sentences.filter(item => seen.has(item.id)).length
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - i))
    const key = dayKey(date)
    return {
      key, label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      seconds: activity[key]?.seconds ?? 0,
    }
  })
  const today = week.at(-1)?.seconds ?? 0
  const fraction = Math.min(1, today / (goal * 60))
  const currentStreak = streak(entries)
  const maximum = Math.max(1, ...week.map(day => day.seconds))
  return <>
    <Heading title="Progress" subtitle="Every time you speak, it adds up." />
    <section className="daily-progress card stagger-in" style={{ '--i': 0 } as React.CSSProperties} aria-label="Today's progress">
      <div className="daily-ring" role="img" aria-label={`${Math.round(fraction * 100)} percent of daily goal`}>
        <svg viewBox="0 0 64 64" aria-hidden>
          <circle cx="32" cy="32" r="26" fill="none" stroke="var(--line)" strokeWidth="6" />
          <m.circle cx="32" cy="32" r="26" fill="none" stroke="var(--green)" strokeWidth="6" strokeLinecap="round"
            transform="rotate(-90 32 32)" initial={false} animate={{ pathLength: fraction, opacity: fraction > 0 ? 1 : 0 }} transition={{ duration: .3 }} />
        </svg>
        <Target size={21} aria-hidden />
      </div>
      <div><h2>Today’s goal</h2><p><strong>{timeLabel(today)}</strong> of {goal} min</p></div>
      <span className={`streak-mark${currentStreak > 0 ? ' streak-live' : ''}`}><Flame size={19} aria-hidden /> {currentStreak} {currentStreak === 1 ? 'day' : 'days'}</span>
    </section>
    <section className="progress-summary stagger-in" style={{ '--i': 1 } as React.CSSProperties} aria-label="Practice totals">
      <div><small>Total speaking</small><strong>{timeLabel(total)}</strong></div>
      <div><small>Completed sessions</small><strong>{entries.filter(entry => entry.finished ?? entry.completed === entry.planned).length}</strong></div>
      <div><small>Sentences completed</small><strong>{entries.filter(entry => entry.mode === 'shadowing').reduce((sum, entry) => sum + entry.completed, 0)}</strong></div>
      <div><small>Longest streak</small><strong>{streak(entries, true)} days</strong></div>
    </section>
    <section className="card section stagger-in" style={{ '--i': 2 } as React.CSSProperties}><h2>Sentence coverage</h2>
      <p className="supporting">{coverage} of {sentences.length} curated sentences presented</p>
      <div className="goal-track" role="progressbar" aria-label="Sentence coverage" aria-valuemin={0} aria-valuemax={sentences.length} aria-valuenow={coverage}>
        <m.span initial={false} animate={{ scaleX: coverage / sentences.length }} />
      </div>
    </section>
    {!entries.length && <section className="empty card">
      <span className="mode-icon teal"><Activity aria-hidden size={25} /></span>
      <h2>Make your first move</h2><p>Finish a session to start tracking your speaking time and practice streak.</p>
      <Button className="primary" onClick={onPractice}>Explore practice <ArrowRight size={17} aria-hidden /></Button>
    </section>}
    <section className="card section">
      <h2><CalendarDays size={20} aria-hidden /> Last 7 days</h2>
      <div className="week" role="list" aria-label="Daily speaking time">
        {week.map((day, idx) => <div className="week-day" key={day.key} role="listitem" aria-label={`${day.label}, ${timeLabel(day.seconds)}`}>
          <div className="week-rail"><m.span initial={{ scaleY: 0 }} animate={{ scaleY: day.seconds / maximum }}
            transition={{ type: 'spring', stiffness: 320, damping: 24, delay: idx * .05 }} /></div><small>{day.label}</small>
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
