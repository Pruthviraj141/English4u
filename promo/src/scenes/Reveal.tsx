import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Buddy, EdgeWipe, Reveal, Stage} from '../components/Visuals';

export function ProductReveal() {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const settle = spring({frame: f - Math.round(.57 * fps), fps, config:{damping:24,stiffness:120}});
  const brand = f >= 62;
  return <Stage tone="ink" index="02" title="Find your voice">
    <div className="reveal-title">
      {brand ? <Reveal at={62}><div className="kicker">MEET ENGLISH4U</div><h1>Built for<br/><em>speaking.</em></h1></Reveal>
        : <Reveal at={4}><div className="kicker">THE WORDS ARE THERE</div><h1>Then it’s<br/>your turn.</h1></Reveal>}
    </div>
    <div className="thought" style={{opacity: interpolate(f,[53,66],[1,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp'}),translate:`0 ${settle * 12}px`}}>
      <svg viewBox="0 0 850 315" aria-hidden="true"><path d="M85 4h679q80 0 80 80v111q0 80-80 80H278l-115 37 15-37H85q-80 0-80-80V84q0-80 80-80Z"
        stroke="#b8ef83" strokeWidth="3" fill="#203422" strokeDasharray={`${2800 * settle} 2800`} /></svg>
      <div className="thought-words">
        {['I', 'know', 'what', 'to', 'say.'].map((word,i)=><span key={word} style={{
          opacity: 1 - settle * (.46 + i*.105),
          translate: `${settle*(i-2)*-10}px ${settle*(i%2 ? 20 : -15)}px`,
        }}>{word}</span>)}
      </div>
      <div className="hesitate" style={{opacity:settle}}><i/><i/><i/></div>
    </div>
    {brand && <Reveal at={59} className="reveal-buddy"><Buddy expression="speak" /></Reveal>}
    <EdgeWipe color="#f7faf2" />
  </Stage>;
}
