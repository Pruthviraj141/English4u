import { ArrowRight, ArrowUpRight, Clock3, Flame, Play, Target } from 'lucide-react'
import { Fragment } from 'react'
import { m } from 'motion/react'
import { Button, ModeIcon, modeInfo, spring } from '../components/ui'
import { topics, type Mode } from '../data/content'
import { activityByDay, dayKey, streak, timeLabel, type Aggregate, type Settings } from '../services/storage'
import { JourneyCard } from '../features/journey/Journey'
import { completedCount, type JourneyProgress } from '../features/journey/progress'
import { FlyingSky, Illustration, mascotLabel, mascotTier } from '../components/Illustration'

export const modes = ['shadowing', 'free', 'interview'] as const
export function Home({ settings, entries, resume, onResume, onStart, onChange, onMode, journey, onJourney }: {
  settings: Settings; entries: Aggregate[]; resume: boolean; onResume: () => void; onStart: () => void; onChange: () => void; onMode: (mode: Mode, topic?: string) => void; journey: JourneyProgress; onJourney: () => void
}) {
  const seconds = activityByDay(entries)[dayKey()]?.seconds ?? 0
  const goal = settings.goal * 60
  const currentStreak = streak(entries)
  const completedLevels = completedCount(journey)
  const buddyTier = mascotTier(completedLevels, currentStreak)
  const interests = topics.filter(topic => settings.interests.includes(topic.id))
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return <>
    <header className="home-greeting stagger-in" style={{ '--i': 0 } as React.CSSProperties}>
      <div><p className="brand brand-lockup"><Illustration /> English4u</p>
        <h1>{greeting}{settings.name.trim() ? `, ${settings.name.trim()}` : ''}!</h1>
        <p>A little practice makes speaking feel easier.</p></div>
      <span className="avatar" aria-hidden>{settings.name.trim().slice(0, 1).toUpperCase() || 'E'}</span>
    </header>
    <div className="today stagger-in" style={{ '--i': 1 } as React.CSSProperties}>
      <div><span className="today-icon"><Target size={18} aria-hidden /></span><div><strong>{timeLabel(seconds)}</strong><small>of {settings.goal} min today</small></div></div>
      <div><span className={`today-icon amber${currentStreak > 0 ? ' streak-live' : ''}`}><Flame size={18} aria-hidden /></span><div><strong>{currentStreak} {currentStreak === 1 ? 'day' : 'days'}</strong><small>Current streak</small></div></div>
      <div className={`goal-track${seconds >= goal ? ' goal-complete' : ''}`} role="progressbar" aria-label="Daily speaking goal" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.floor(Math.min(seconds, goal))}>
        <m.span initial={false} animate={{ scaleX: Math.min(1, seconds / goal) }} transition={spring} />
      </div>
    </div>
    <section className="daily stagger-in" style={{ '--i': 2 } as React.CSSProperties}>
      <FlyingSky variant="home" />
      <div className="daily-mascot">
        <Illustration expression={currentStreak > 1 ? 'celebrate' : 'listen'} tier={buddyTier} reveal float />
        <span className="character-tier">{mascotLabel(buddyTier)}</span>
      </div>
      <div className="daily-copy">
        <p><Clock3 size={15} aria-hidden /> {resume ? 'In progress' : 'Quick practice'}</p>
        <h2>{resume ? 'Pick up where you left off' : 'Say it out loud'}</h2>
        <p>{resume ? 'Your session is ready when you are.' : 'Warm up with phrases you can use today.'}</p>
        <Button className="daily-button" onClick={resume ? onResume : onStart}>
          <Play size={16} fill="currentColor" aria-hidden />{resume ? 'Continue practice' : 'Start practice'}
        </Button>
        <Button className="daily-change" onClick={onChange}>Change practice <ArrowRight size={15} aria-hidden /></Button>
      </div>
    </section>
    <section className="section stagger-in" style={{ '--i': 3 } as React.CSSProperties}>
      <h2>Find your practice</h2>
      <div className="mode-list">{modes.map(mode => <Fragment key={mode}>
        <button className={`mode-row ${mode}`} onClick={() => onMode(mode)}>
          <ModeIcon mode={mode} /><span><strong>{modeInfo[mode].title}</strong><small>{modeInfo[mode].note}</small></span>
          <ArrowUpRight size={19} aria-hidden />
        </button>
        {mode === 'shadowing' && <JourneyCard progress={journey} onOpen={onJourney} />}
      </Fragment>)}</div>
    </section>
    {interests.length > 0 && <section className="section">
      <h2>Topics for you</h2>
      <div className="chips">{interests.map(topic => <Button key={topic.id} onClick={() => onMode('shadowing', topic.id)}>{topic.short}<ArrowRight size={15} aria-hidden /></Button>)}</div>
    </section>}
  </>
}
