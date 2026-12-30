import type {CSSProperties, ReactNode} from 'react';
import {AbsoluteFill, Img, Easing, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export function Reveal({children, at = 0, className = '', style}: {
  children: ReactNode; at?: number; className?: string; style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const up = spring({frame: frame - at, fps, config: {stiffness: 160, damping: 26, mass: 0.9}});
  return <div className={className} style={{
    opacity: interpolate(frame, [at, at + 9], [0, 1], clamp),
    translate: `0 ${(1 - up) * 40}px`,
    ...style,
  }}>{children}</div>;
}

export function Stage({children, tone, index, title}: {
  children: ReactNode; tone: 'paper' | 'mint' | 'ink'; index: string; title: string;
}) {
  return <AbsoluteFill className={`stage ${tone}`}>
    <div className="masthead"><Wordmark /><span>{index} / {title}</span></div>
    {children}
  </AbsoluteFill>;
}

// The buddy uses the original speech bubble silhouettes and expressions in Illustration.tsx.
export function Buddy({expression = 'speak', className = ''}: {
  expression?: 'think' | 'speak' | 'celebrate'; className?: string;
}) {
  return <svg className={className} viewBox="0 0 180 158" fill="none" aria-hidden="true">
    <ellipse cx="86" cy="140" rx="57" ry="7" fill="#25352a24"/>
    <path d="M27 50h112c10 0 17 7 17 17v41c0 10-7 17-17 17h-13l-17 14-4-14H67" fill="#39bdf8" stroke="#202124" strokeWidth="3.5" strokeLinejoin="round"/>
    <path d="M35 39c-11 0-20 9-20 20v40c0 11 9 20 20 20h9l-5 18 24-18h53c11 0 20-9 20-20V59c0-11-9-20-20-20H35Z" fill="#b8ef83" stroke="#202124" strokeWidth="3.5" strokeLinejoin="round"/>
    <path d="M32 62v-3c0-5 4-6 9-6h30" stroke="#eeffd3" strokeWidth="5" strokeLinecap="round"/>
    <g fill="#202124"><circle cx="59" cy="78" r="4"/><circle cx="92" cy="78" r="4"/></g>
    <g fill="#ff785e"><ellipse cx="48" cy="90" rx="6" ry="3"/><ellipse cx="103" cy="90" rx="6" ry="3"/></g>
    {expression === 'speak' ? <ellipse cx="76" cy="93" rx="7" ry="8" fill="#202124"/>
      : <path d={expression === 'think' ? 'M73 94h7' : 'M67 92q9 13 18 0'} stroke="#202124" strokeWidth="3.5" strokeLinecap="round"/>}
    {expression === 'celebrate' && <path d="M141 19v20m-10-10h20M28 13v13m-6-6h12" stroke="#ffc83d" strokeWidth="4" strokeLinecap="round"/>}
  </svg>;
}

export function Wordmark() {
  return <div className="wordmark"><svg width="38" height="37" viewBox="0 0 38 37" aria-hidden="true">
    <path d="M9 5h21a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-3l-6 4v-4H9Z" fill="#39bdf8"/>
    <path d="M3 4h24a6 6 0 0 1 6 6v13a6 6 0 0 1-6 6H13l-8 5v-5a5 5 0 0 1-4-5V10a6 6 0 0 1 2-6Z" fill="#b8ef83" stroke="#202124" strokeWidth="2"/>
    <path d="M10 14v3m12-3v3m-10 4q4 4 8 0" stroke="#202124" strokeWidth="2" fill="none" strokeLinecap="round"/>
  </svg><b>English<span>4u</span></b></div>;
}

export function Phone({screen, previous, start, pose, className = ''}: {
  screen: string; previous?: string; start?: number; pose?: CSSProperties; className?: string;
}) {
  const frame = useCurrentFrame();
  const fade = start === undefined ? 1 : interpolate(frame, [start, start + 6], [0, 1], clamp);
  return <div className={`phone ${className}`} style={pose}>
    <div className="phone-screen">
      {previous && <Img src={staticFile(`assets/${previous}.png`)} className="phone-image" data-screen={previous} />}
      <Img src={staticFile(`assets/${screen}.png`)} className="phone-image" data-screen={screen} style={{opacity: fade}} />
    </div>
  </div>;
}

export function Wave({active}: {active: boolean}) {
  const frame = useCurrentFrame();
  return <div className="wave" aria-hidden="true">
    {[0.24, 0.55, 0.83, 0.50, 1, 0.66, 0.38, 0.19, 0.35, 0.62, 0.33, 0.18].map((height, i) =>
      <i key={i} style={{scale: `1 ${active ? 0.18 + height * (0.55 + 0.4 * Math.sin(frame * .25 + i * 1.17)) : .16}`}} />)}
  </div>;
}

export function EdgeWipe({color}: {color: string}) {
  const frame = useCurrentFrame();
  const x = interpolate(frame, [0, 12], [0, -1080], {...clamp, easing: Easing.bezier(.63, .14, .2, 1)});
  return <AbsoluteFill style={{background: color, translate: `${x}px 0`, pointerEvents: 'none'}} />;
}
