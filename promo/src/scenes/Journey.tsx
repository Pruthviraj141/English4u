import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Buddy, EdgeWipe, Phone, Reveal, Stage} from '../components/Visuals';

export function Journey() {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const scale = spring({frame:f-10,fps,config:{stiffness:130,damping:24}});
  const open = f >= 97;
  return <Stage tone="ink" index="05" title="Fluency Journey">
    <Reveal at={5} className="journey-title"><div className="kicker">YOUR SPEAKING JOURNEY</div><h1><em>100</em> levels.<br/>All unlocked.</h1></Reveal>
    <div className="journey-phone-wrap" style={{translate:`0 ${(1-scale)*70}px`, opacity:scale}}>
      <Phone screen={open ? 'level' : 'journey'} previous={open ? 'journey' : undefined} start={open ? 97 : undefined} className="journey-phone" />
      {!open && <svg className="journey-line" viewBox="0 0 480 1040" aria-hidden>
        <path d="M56 538C53 565 79 591 77 620S53 667 56 700s21 58 21 81-18 50-20 77" stroke="#58cc02" strokeWidth="4" fill="none" pathLength="1"
          strokeDasharray="1" strokeDashoffset={interpolate(f,[36,94],[1,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp'})}/>
      </svg>}
    </div>
    <Reveal at={45} className="journey-cue"><Buddy expression="celebrate"/><strong>Pick any level.</strong><div className="journey-cue-line"/></Reveal>
    <EdgeWipe color="#f7faf2" />
  </Stage>;
}
