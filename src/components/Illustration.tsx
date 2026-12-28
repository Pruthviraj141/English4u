import { m } from 'motion/react'

type Expression = 'idle' | 'listen' | 'speak' | 'interview' | 'celebrate'
export function Illustration({ expression = 'idle', className = '', reveal = false }: {
  expression?: Expression; className?: string; reveal?: boolean
}) {
  const listening = expression === 'listen'
  const speaking = expression === 'speak'
  const interview = expression === 'interview'
  const celebrate = expression === 'celebrate'
  return <m.span className={`illustration ${className}`} aria-hidden
    initial={reveal ? { opacity: 0, y: 9, rotate: -5 } : false}
    animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 230, damping: 21 }}>
    <svg viewBox="0 0 180 158" fill="none" focusable="false">
      <ellipse cx="86" cy="140" rx="57" ry="7" fill="var(--art-shadow)" />
      <path d="M27 50h112c10 0 17 7 17 17v41c0 10-7 17-17 17h-13l-17 14-4-14H67" fill="var(--art-back)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M35 39c-11 0-20 9-20 20v40c0 11 9 20 20 20h9l-5 18 24-18h53c11 0 20-9 20-20V59c0-11-9-20-20-20H35Z" fill="var(--art-face)" stroke="var(--art-line)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M32 62v-3c0-5 4-9 9-9h30" stroke="var(--art-shine)" strokeWidth="5" strokeLinecap="round" />
      {listening ? <path d="M54 80q6 8 12 0m20 0q6 8 12 0" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" /> :
        <><circle cx="59" cy="78" r="4.1" fill="var(--art-line)" /><circle cx="92" cy="78" r="4.1" fill="var(--art-line)" /></>}
      <ellipse cx="48" cy="90" rx="6" ry="3" fill="var(--art-cheek)" />
      <ellipse cx="103" cy="90" rx="6" ry="3" fill="var(--art-cheek)" />
      {speaking ? <ellipse cx="76" cy="93" rx="7" ry="8" fill="var(--art-line)" /> :
        <path d="M67 92q9 13 18 0" stroke="var(--art-line)" strokeWidth="3.5" strokeLinecap="round" />}
      {listening && <>
        <path d="M19 75V62a57 47 0 0 1 114 0v13" stroke="var(--art-line)" strokeWidth="7" strokeLinecap="round" />
        <rect x="12" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
        <rect x="126" y="67" width="15" height="27" rx="7" fill="var(--art-gold)" stroke="var(--art-line)" strokeWidth="3" />
      </>}
      {speaking && <g stroke="var(--art-line)" strokeWidth="3" strokeLinecap="round">
        <rect x="119" y="70" width="21" height="36" rx="10" fill="var(--art-gold)" />
        <path d="M113 88v8a17 17 0 0 0 34 0v-8m-17 25v12m-10 0h20m-16-43h9m-9 7h9" />
        <path d="M149 67l9-6m-4 17h12" />
      </g>}
      {interview && <g stroke="var(--art-line)" strokeWidth="3" strokeLinejoin="round">
        <path d="M130 97v-6h17v6" />
        <rect x="116" y="97" width="45" height="29" rx="7" fill="var(--art-gold)" />
        <path d="M116 108q22 12 45 0m-22 4v6" />
      </g>}
      {(celebrate || expression === 'idle') && <>
        <path d="M141 19v20m-10-10h20M28 13v13m-6-6h12" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="160" cy="50" r="4" fill="var(--art-cheek)" />
        {celebrate && <path d="M62 21 58 9m22 11 2-12m17 15 8-10m42 116 10 6m-128-2-9 5" stroke="var(--art-gold)" strokeWidth="4" strokeLinecap="round" />}
      </>}
    </svg>
  </m.span>
}
