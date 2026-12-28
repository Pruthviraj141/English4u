import { m } from 'motion/react'

type Expression = 'idle' | 'listen' | 'speak' | 'interview' | 'celebrate' | 'cheer' | 'think'
const burstColours = ['var(--sky)', 'var(--gold)', 'var(--green)', 'var(--bright-coral)', 'var(--purple)']

export function Illustration({ expression = 'idle', className = '', reveal = false, float = false }: {
  expression?: Expression; className?: string; reveal?: boolean; float?: boolean
}) {
  const listening = expression === 'listen'
  const speaking = expression === 'speak'
  const interview = expression === 'interview'
  const celebrate = expression === 'celebrate' || expression === 'cheer'
  const thinking = expression === 'think'
  return <m.span className={`illustration mascot-${expression}${float ? ' mascot-float' : ''} ${className}`} aria-hidden
    initial={reveal ? { opacity: 0, y: 12, scale: .92, rotate: -6 } : false}
    animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
    transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
    <svg viewBox="0 0 180 158" fill="none" focusable="false">
      <ellipse className="mascot-shadow" cx="86" cy="142" rx="55" ry="6.5" fill="var(--art-shadow)" />
      <g className="mascot-body">
        {/* Cute little side wing / ear buds */}
        <path className="mascot-wing-l" d="M18 82c-10 4-13 18-3 25 5 3 10 1 11-5" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path className="mascot-wing-r" d="M135 80c12-1 18 11 11 22-4 6-11 6-14 0" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {/* Little tuft on top */}
        <path d="M74 39c-2-10 5-17 13-13 2-6 10-8 14-1 2 5-1 11-6 14" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        {/* Back speech layer */}
        <path d="M27 50h112c10 0 17 7 17 17v41c0 10-7 17-17 17h-13l-17 14-4-14H67" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
        {/* Face bubble */}
        <path d="M35 39c-11 0-20 9-20 20v40c0 11 9 20 20 20h9l-5 18 24-18h53c11 0 20-9 20-20V59c0-11-9-20-20-20H35Z" fill="var(--art-face)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M32 62v-3c0-5 4-9 9-9h30" stroke="var(--art-shine)" strokeWidth="5" strokeLinecap="round" />
        {/* Eyes with subtle blink */}
        <g className="mascot-eyes">
          {listening || celebrate ? (
            <path d="M52 80q7-9 14 0m20 0q7-9 14 0" stroke="var(--art-line)" strokeWidth="3.8" strokeLinecap="round" />
          ) : thinking ? (
            <>
              <circle cx="59" cy="75" r="4.1" fill="var(--art-line)" />
              <circle cx="92" cy="75" r="4.1" fill="var(--art-line)" />
              <circle cx="60.5" cy="73.5" r="1.4" fill="#fff" />
              <circle cx="93.5" cy="73.5" r="1.4" fill="#fff" />
            </>
          ) : (
            <>
              <circle cx="59" cy="78" r="4.6" fill="var(--art-line)" />
              <circle cx="92" cy="78" r="4.6" fill="var(--art-line)" />
              <circle cx="60.6" cy="76.2" r="1.6" fill="#fff" />
              <circle cx="93.6" cy="76.2" r="1.6" fill="#fff" />
            </>
          )}
        </g>
        {/* Rosy cheeks */}
        <ellipse cx="47" cy="90" rx="6.5" ry="3.3" fill="var(--art-cheek)" opacity=".88" />
        <ellipse cx="104" cy="90" rx="6.5" ry="3.3" fill="var(--art-cheek)" opacity=".88" />
        {/* Mouth */}
        {speaking ? (
          <ellipse className="mascot-mouth" cx="76" cy="93" rx="7.5" ry="8.5" fill="var(--art-line)" />
        ) : celebrate ? (
          <path d="M64 90q12 18 24 0Z" fill="var(--art-cheek)" stroke="var(--art-line)" strokeWidth="3" strokeLinejoin="round" />
        ) : thinking ? (
          <path d="M69 95q7-4 14 0" stroke="var(--art-line)" strokeWidth="3.3" strokeLinecap="round" />
        ) : (
          <path d="M67 91q9 13 18 0" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" />
        )}
        {/* Headphones while listening to narrator */}
        {listening && <>
          <path d="M19 75V62a57 47 0 0 1 114 0v13" stroke="var(--art-line)" strokeWidth="7" strokeLinecap="round" />
          <rect x="12" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
          <rect x="126" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
          <path className="mascot-note" d="M148 44v-16l10-3v14" stroke="var(--sky)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle className="mascot-note" cx="145" cy="45" r="3.5" fill="var(--sky)" />
          <circle className="mascot-note" cx="155" cy="40" r="3.5" fill="var(--sky)" />
        </>}
        {/* Mic + flying sound rays when speaking */}
        {speaking && <g stroke="var(--art-line)" strokeWidth="3" strokeLinecap="round">
          <rect x="119" y="70" width="21" height="36" rx="10" fill="var(--art-gold)" />
          <path d="M113 88v8a17 17 0 0 0 34 0v-8m-17 25v12m-10 0h20m-16-43h9m-9 7h9" />
          <path className="mascot-ray" d="M150 67l10-7m-4 18h13m-18 14l9 6" stroke="var(--sky)" strokeWidth="3.5" />
        </g>}
        {/* Briefcase in interview mode */}
        {interview && <g stroke="var(--art-line)" strokeWidth="3" strokeLinejoin="round">
          <path d="M130 97v-6h17v6" />
          <rect x="116" y="97" width="45" height="29" rx="7" fill="var(--art-gold)" />
          <path d="M116 108q22 12 45 0m-22 4v6" />
        </g>}
        {/* Sparkles */}
        {(celebrate || expression === 'idle') && <>
          <path className="mascot-spark" d="M141 19v20m-10-10h20" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />
          <path className="mascot-spark mascot-spark-b" d="M28 13v13m-6-6h12" stroke="var(--sky)" strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="160" cy="50" r="4" fill="var(--art-cheek)" />
          {celebrate && <path className="mascot-rays" d="M62 21 58 9m22 11 2-12m17 15 8-10m42 116 10 6m-128-2-9 5" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />}
        </>}
      </g>
    </svg>
  </m.span>
}

export function FlyingSky({ variant = 'home', active = true }: {
  variant?: 'splash' | 'home' | 'session'; active?: boolean
}) {
  if (!active) return null
  const sprites = variant === 'session'
    ? [
      { id: 'b1', kind: 'bird', top: '12%', delay: '0s', dur: '7.5s', size: 22 },
      { id: 'p1', kind: 'spark', top: '28%', delay: '-2.1s', dur: '5.6s', size: 15 },
      { id: 'n1', kind: 'note', top: '58%', delay: '-3.8s', dur: '6.4s', size: 16 },
      { id: 'b2', kind: 'bird', top: '76%', delay: '-1.3s', dur: '8.4s', size: 18 },
      { id: 's1', kind: 'plane', top: '42%', delay: '-4.2s', dur: '7.2s', size: 20 },
    ]
    : variant === 'splash'
      ? [
        { id: 'b1', kind: 'bird', top: '18%', delay: '0s', dur: '3.6s', size: 26 },
        { id: 'p1', kind: 'plane', top: '30%', delay: '-1.4s', dur: '3.9s', size: 22 },
        { id: 's1', kind: 'spark', top: '68%', delay: '-0.8s', dur: '3.2s', size: 16 },
        { id: 'b2', kind: 'bird', top: '76%', delay: '-2.1s', dur: '4.1s', size: 20 },
      ]
      : [
        { id: 'b1', kind: 'bird', top: '16%', delay: '0s', dur: '9.5s', size: 20 },
        { id: 'p1', kind: 'plane', top: '64%', delay: '-4.3s', dur: '11s', size: 18 },
        { id: 's1', kind: 'spark', top: '40%', delay: '-2.7s', dur: '7.4s', size: 13 },
      ]
  return <div className={`flying-sky flying-${variant}`} aria-hidden>
    {sprites.map(sprite => (
      <span key={sprite.id} className={`flyer flyer-${sprite.kind}`}
        style={{ top: sprite.top, animationDelay: sprite.delay, animationDuration: sprite.dur, width: sprite.size, height: sprite.size }}>
        {sprite.kind === 'bird' && (
          <svg viewBox="0 0 28 20" fill="none">
            <path d="M2 12c5-8 10-8 12-2 2-6 7-6 12 2" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="19" cy="11" r="1.5" fill="currentColor" />
          </svg>
        )}
        {sprite.kind === 'plane' && (
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M2 12 22 4l-6 16-4-6-10-2Z" fill="currentColor" opacity=".88" />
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
          <svg viewBox="0 0 20 20" fill="none">
            <path d="M10 1 12.2 7.8 19 10l-6.8 2.2L10 19l-2.2-6.8L1 10l6.8-2.2L10 1Z" fill="currentColor" />
          </svg>
        )}
      </span>
    ))}
  </div>
}

export function SparkBurst({ count = 12, className = '' }: { count?: number; className?: string }) {
  return <div className={`spark-burst ${className}`} aria-hidden>
    {Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2
      const distance = 44 + (index % 3) * 18
      const x = Math.round(Math.cos(angle) * distance)
      const y = Math.round(Math.sin(angle) * distance)
      return <m.i key={index}
        style={{ background: burstColours[index % burstColours.length] }}
        initial={{ x: 0, y: 0, scale: .4, opacity: 0, rotate: 0 }}
        animate={{ x, y: [0, y - 10, y + 8], scale: [.4, 1.15, 0], opacity: [0, 1, 0], rotate: index * 48 }}
        transition={{ duration: .72, ease: 'easeOut', delay: (index % 4) * .03 }} />
    })}
  </div>
}
