import { m } from 'motion/react'

type Expression = 'idle' | 'listen' | 'speak' | 'interview' | 'celebrate' | 'narrate' | 'attentive' | 'think' | 'encourage' | 'rest'
export type MascotTier = 'starter' | 'rising' | 'fluent' | 'master'
const burstColours = ['var(--sky)', 'var(--gold)', 'var(--green)', 'var(--bright-coral)', 'var(--purple)']

export function mascotTier(completedLevels: number, streakDays = 0): MascotTier {
  if (completedLevels >= 80) return 'master'
  if (completedLevels >= 40) return 'fluent'
  if (completedLevels >= 10 || streakDays >= 7) return 'rising'
  return 'starter'
}

export function mascotLabel(tier: MascotTier): string {
  switch (tier) {
    case 'master': return 'Master buddy'
    case 'fluent': return 'Fluent buddy'
    case 'rising': return 'Rising buddy'
    default: return 'Practice buddy'
  }
}

// Original Codex English4u mascot silhouette with tasteful GPU-composited motion & growth tiers.
export function Illustration({ expression = 'idle', tier = 'starter', className = '', reveal = false, float = false, peek = false }: {
  expression?: Expression; tier?: MascotTier; className?: string; reveal?: boolean; float?: boolean; peek?: boolean
}) {
  const listening = expression === 'listen'
  const speaking = expression === 'speak'
  const interview = expression === 'interview'
  const celebrate = expression === 'celebrate'
  const narrating = expression === 'narrate'
  const attentive = expression === 'attentive'
  const thinking = expression === 'think'
  const resting = expression === 'rest'
  const hasPin = tier === 'rising' || tier === 'fluent' || tier === 'master'
  const hasScarf = tier === 'fluent' || tier === 'master'
  const hasCrown = tier === 'master'
  return <m.span
    className={`illustration mascot-${expression} mascot-tier-${tier}${float ? ' mascot-float' : ''}${peek ? ' mascot-peek' : ''} ${className}`}
    aria-hidden
    initial={reveal ? (peek ? { opacity: 0, y: 18, scale: .88, rotate: -7 } : { opacity: 0, y: 10, scale: .93, rotate: -5 }) : false}
    animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
    transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
    <svg viewBox="0 0 180 158" fill="none" focusable="false">
      <ellipse className="mascot-shadow" cx="86" cy="140" rx="57" ry="7" fill="var(--art-shadow)" />
      <g className="mascot-body">
        <path d="M27 50h112c10 0 17 7 17 17v41c0 10-7 17-17 17h-13l-17 14-4-14H67" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M35 39c-11 0-20 9-20 20v40c0 11 9 20 20 20h9l-5 18 24-18h53c11 0 20-9 20-20V59c0-11-9-20-20-20H35Z" fill="var(--art-face)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M32 62v-3c0-5 4-9 9-9h30" stroke="var(--art-shine)" strokeWidth="5" strokeLinecap="round" />
        {hasScarf && <g className="mascot-scarf">
          <path d="M24 109h103c5 0 8 4 6 8l-2 2H26l-2-10Z" fill="var(--sky)" stroke="var(--art-line)" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M48 119h14l-2 11h-10l-2-11Z" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="2.4" strokeLinejoin="round" />
        </g>}
        <g className="mascot-eyes">
          {listening || resting ? <path d="M54 80q6 8 12 0m20 0q6 8 12 0" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" /> :
            <><ellipse cx={attentive ? 62 : 59} cy={thinking ? 75 : 78} rx="4.1" ry={attentive ? 6 : 4.1} fill="var(--art-line)" />
              <ellipse cx={attentive ? 95 : 92} cy={thinking ? 75 : 78} rx="4.1" ry={attentive ? 6 : 4.1} fill="var(--art-line)" /></>}
        </g>
        <ellipse cx="48" cy="90" rx="6" ry="3" fill="var(--art-cheek)" />
        <ellipse cx="103" cy="90" rx="6" ry="3" fill="var(--art-cheek)" />
        {speaking || narrating ? <ellipse className="mascot-mouth" cx="76" cy="93" rx="7" ry="8" fill="var(--art-line)" /> :
          <path d={thinking ? 'M73 94h7' : attentive ? 'M72 93q4 5 8 0' : 'M67 92q9 13 18 0'} stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" />}
        {expression === 'encourage' && <path d="M51 69q5-4 12-3m24 0q7-1 12 3" stroke="var(--art-line)" strokeWidth="2.6" strokeLinecap="round" />}
        {hasPin && <path className="mascot-pin" d="M119 49l2.6 5.2 5.7.8-4.1 4 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.1-4 5.7-.8L119 49Z" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="2" strokeLinejoin="round" />}
        {hasCrown && <g className="mascot-crown">
          <path d="M56 38l-5-18 15 11 10-16 10 16 15-11-5 18H56Z" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="76" cy="29" r="2.6" fill="var(--bright-coral)" />
        </g>}
        {listening && <>
          <path d="M19 75V62a57 47 0 0 1 114 0v13" stroke="var(--art-line)" strokeWidth="7" strokeLinecap="round" />
          <rect className="mascot-cup" x="12" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
          <rect className="mascot-cup" x="126" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
          <g className="mascot-note">
            <path d="M149 41v-15l9-2.5v13" stroke="var(--sky)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="146.5" cy="42" r="3" fill="var(--sky)" />
            <circle cx="155.5" cy="38" r="3" fill="var(--sky)" />
          </g>
        </>}
        {speaking && <g stroke="var(--art-line)" strokeWidth="3" strokeLinecap="round">
          <rect x="119" y="70" width="21" height="36" rx="10" fill="var(--art-gold)" />
          <path d="M113 88v8a17 17 0 0 0 34 0v-8m-17 25v12m-10 0h20m-16-43h9m-9 7h9" />
          <path className="mascot-ray" d="M149 67l9-6m-4 17h12" />
          <path className="mascot-ray mascot-ray-b" d="M159 54q11 18 0 36" strokeWidth="2.6" stroke="var(--sky)" fill="none" />
        </g>}
        {interview && <g className="mascot-briefcase" stroke="var(--art-line)" strokeWidth="3" strokeLinejoin="round">
          <path d="M130 97v-6h17v6" />
          <rect x="116" y="97" width="45" height="29" rx="7" fill="var(--art-gold)" />
          <path d="M116 108q22 12 45 0m-22 4v6" />
          <path className="mascot-spark" d="M148 24v12m-6-6h12" stroke="var(--art-gold)" strokeWidth="3.5" strokeLinecap="round" />
        </g>}
        {(celebrate || expression === 'idle') && <>
          <path className="mascot-spark" d="M141 19v20m-10-10h20" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />
          <path className="mascot-spark mascot-spark-b" d="M28 13v13m-6-6h12" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />
          <circle cx="160" cy="50" r="4" fill="var(--art-cheek)" />
          {celebrate && <path className="mascot-rays" d="M62 21 58 9m22 11 2-12m17 15 8-10m42 116 10 6m-128-2-9 5" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />}
        </>}
      </g>
    </svg>
  </m.span>
}

export function FlyingSky({ variant = 'home', active = true }: {
  variant?: 'splash' | 'home' | 'session' | 'journey'; active?: boolean
}) {
  if (!active) return null
  const clouds = variant === 'session'
    ? []
    : variant === 'splash'
      ? [
        { id: 'c1', top: '14%', delay: '-2s', dur: '16s', width: 92 },
        { id: 'c2', top: '76%', delay: '-9s', dur: '19s', width: 78 },
      ]
      : [
        { id: 'c1', top: '10%', delay: '-4s', dur: '22s', width: 74 },
        { id: 'c2', top: '66%', delay: '-13s', dur: '26s', width: 62 },
      ]
  const sprites = variant === 'session'
    ? [
      { id: 'b1', kind: 'bird', top: '14%', delay: '0s', dur: '7.8s', size: 20, arc: 'arc-a' },
      { id: 'n1', kind: 'note', top: '62%', delay: '-3.6s', dur: '6.8s', size: 15, arc: 'arc-b' },
      { id: 'p1', kind: 'plane', top: '34%', delay: '-2.0s', dur: '7.4s', size: 24, arc: 'arc-a' },
      { id: 's1', kind: 'spark', top: '76%', delay: '-4.8s', dur: '5.8s', size: 13, arc: 'arc-b' },
    ]
    : variant === 'journey'
      ? [
        { id: 'p1', kind: 'plane', top: '18%', delay: '-1.2s', dur: '9.2s', size: 26, arc: 'arc-a' },
        { id: 'b1', kind: 'bird', top: '44%', delay: '-3.8s', dur: '8.6s', size: 20, arc: 'arc-b' },
        { id: 's1', kind: 'spark', top: '26%', delay: '-0.6s', dur: '6.4s', size: 14, arc: 'arc-a' },
        { id: 'n1', kind: 'note', top: '72%', delay: '-4.9s', dur: '8.0s', size: 15, arc: 'arc-b' },
        { id: 's2', kind: 'spark', top: '78%', delay: '-2.4s', dur: '7.2s', size: 11, arc: 'arc-a' },
      ]
      : variant === 'splash'
        ? [
          { id: 'b1', kind: 'bird', top: '18%', delay: '0s', dur: '3.8s', size: 26, arc: 'arc-a' },
          { id: 'p1', kind: 'plane', top: '30%', delay: '-1.3s', dur: '4.1s', size: 28, arc: 'arc-b' },
          { id: 'n1', kind: 'note', top: '62%', delay: '-2.1s', dur: '4.4s', size: 18, arc: 'arc-a' },
          { id: 's1', kind: 'spark', top: '70%', delay: '-0.8s', dur: '3.4s', size: 16, arc: 'arc-b' },
          { id: 'b2', kind: 'bird', top: '80%', delay: '-2.0s', dur: '4.2s', size: 20, arc: 'arc-a' },
        ]
        : [
          { id: 'b1', kind: 'bird', top: '16%', delay: '0s', dur: '10s', size: 19, arc: 'arc-a' },
          { id: 'p1', kind: 'plane', top: '68%', delay: '-4.5s', dur: '11.5s', size: 22, arc: 'arc-b' },
          { id: 's1', kind: 'spark', top: '42%', delay: '-2.7s', dur: '7.8s', size: 13, arc: 'arc-a' },
        ]
  return <div className={`flying-sky flying-${variant}`} aria-hidden>
    {clouds.map(cloud => (
      <span key={cloud.id} className="sky-cloud"
        style={{ top: cloud.top, width: cloud.width, animationDelay: cloud.delay, animationDuration: cloud.dur }}>
        <svg viewBox="0 0 80 30" fill="none">
          <path d="M14 25h48a10 10 0 0 0 1-20 15 15 0 0 0-28-2A11 11 0 0 0 14 25Z" fill="currentColor" />
        </svg>
      </span>
    ))}
    {sprites.map(sprite => (
      <span key={sprite.id} className={`flyer flyer-${sprite.kind} flyer-${sprite.arc}`}
        style={{ top: sprite.top, animationDelay: sprite.delay, animationDuration: sprite.dur, width: sprite.size, height: sprite.size }}>
        {sprite.kind === 'bird' && (
          <svg className="bird-wings" viewBox="0 0 28 20" fill="none">
            <path d="M2 12c5-8 10-8 12-2 2-6 7-6 12 2" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {sprite.kind === 'plane' && (
          <svg viewBox="0 0 32 24" fill="none">
            <path className="plane-trail" d="M1 16c4 0 6-2 9-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="2.5 3.5" opacity=".5" />
            <path d="M10 12 30 4l-6 16-4-6-10-2Z" fill="currentColor" opacity=".88" />
          </svg>
        )}
        {sprite.kind === 'note' && (
          <svg viewBox="0 0 20 20" fill="none">
            <path d="M8 14V5l9-2v9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="6" cy="14.5" r="2.6" fill="currentColor" />
            <circle cx="15" cy="12.5" r="2.6" fill="currentColor" />
          </svg>
        )}
        {sprite.kind === 'spark' && (
          <svg className="spark-spin" viewBox="0 0 20 20" fill="none">
            <path d="M10 1 12.2 7.8 19 10l-6.8 2.2L10 19l-2.2-6.8L1 10l6.8-2.2L10 1Z" fill="currentColor" />
          </svg>
        )}
      </span>
    ))}
  </div>
}

export function SplashHalo() {
  return <div className="splash-halo" aria-hidden>
    <span />
    <span />
    <span />
  </div>
}

export function ConfettiRain({ count = 14 }: { count?: number }) {
  return <div className="confetti-rain" aria-hidden>
    {Array.from({ length: count }, (_, index) => {
      const left = 6 + ((index * 19 + (index % 3) * 7) % 88)
      const delay = ((index * 0.14) % 1.1).toFixed(2)
      const dur = (2.1 + (index % 4) * 0.35).toFixed(2)
      const shape = index % 3 === 0 ? 'ribbon' : index % 3 === 1 ? 'dot' : 'diamond'
      return <span key={index} className={`confetti-piece confetti-${shape}`}
        style={{
          left: `${left}%`,
          background: burstColours[index % burstColours.length],
          animationDelay: `${delay}s`,
          animationDuration: `${dur}s`,
        }} />
    })}
  </div>
}

export function SparkBurst({ count = 14, className = '' }: { count?: number; className?: string }) {
  return <div className={`spark-burst ${className}`} aria-hidden>
    {Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2
      const distance = 46 + (index % 3) * 18
      const x = Math.round(Math.cos(angle) * distance)
      const y = Math.round(Math.sin(angle) * distance)
      return <m.i key={index}
        style={{ background: burstColours[index % burstColours.length] }}
        initial={{ x: 0, y: 0, scale: .4, opacity: 0, rotate: 0 }}
        animate={{ x, y: [0, y - 12, y + 10], scale: [.4, 1.15, 0], opacity: [0, 1, 0], rotate: index * 48 }}
        transition={{ duration: .78, ease: 'easeOut', delay: (index % 4) * .025 }} />
    })}
  </div>
}

export function VoiceWave({ mode }: { mode: 'playing' | 'listening' | 'idle' }) {
  const weights = [.52, .85, 1, .76, 1, .85, .52]
  return <div className={`voice-wave wave-${mode}`} aria-hidden>
    {weights.map((weight, i) => (
      <span key={i} style={{ '--w': weight, animationDelay: `${i * 75}ms` } as React.CSSProperties} />
    ))}
  </div>
}

export function ScoreRing({ value, label, color = 'var(--green)' }: { value: number; label: string; color?: string }) {
  const clamped = Math.max(0, Math.min(1, value))
  const r = 34
  const c = 2 * Math.PI * r
  return <div className="score-ring" role="img" aria-label={label}>
    <svg viewBox="0 0 80 80" aria-hidden>
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--line)" strokeWidth="7" />
      <m.circle cx="40" cy="40" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - clamped) }}
        transition={{ duration: .72, ease: [.22, 1, .36, 1], delay: .1 }}
        transform="rotate(-90 40 40)" />
    </svg>
    <strong>{Math.round(clamped * 100)}%</strong>
  </div>
}
