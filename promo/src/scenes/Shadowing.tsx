import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {EdgeWipe, Phone, Reveal, Stage, Wave} from '../components/Visuals';

const steps = [
  {at: 0, screen: 'shadow-listen', step: 0},
  {at: 47, screen: 'shadow-repeat', step: 1},
  {at: 79, screen: 'shadow-words-2', step: 1},
  {at: 100, screen: 'shadow-words-4', step: 1},
  {at: 116, screen: 'shadow-words-6', step: 1},
  {at: 134, screen: 'shadow-match', step: 2},
  {at: 172, screen: 'shadow-next', step: 3},
];

export function Shadowing() {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const take = steps.findLastIndex(item => item.at <= f);
  const current = steps[take];
  const glide = spring({fps, frame:f, config:{stiffness:105,damping:23}});
  return <Stage tone="mint" index="03" title="The practice loop">
    <Reveal at={4} className="demo-title"><h1>Listen. <em>Repeat.</em></h1></Reveal>
    <Phone screen={current.screen} previous={steps[take - 1]?.screen} start={current.at} className="demo-phone"
      pose={{transform: `perspective(1700px) translateY(${(1-glide)*47}px) rotateY(${(1-glide)*11-3}deg) rotateZ(${(1-glide)*-4}deg)`}}/>
    <div className="demo-steps">
      {['Listen','Speak','See what matches','Go again'].map((label,i) =>
        <div className="demo-step" data-current={i === current.step} key={label}>
          <span>0{i + 1}</span><strong>{label}</strong>
        </div>)}
    </div>
    <div className="demo-wave">
      <Wave active={current.step <= 1} />
      <div className="loop-progress"><i style={{scale: `${interpolate(f,[0,203],[.035,1],{extrapolateRight:'clamp'})} 1`}}/></div>
      <span>Practice demo</span>
    </div>
    <EdgeWipe color="#152319" />
  </Stage>;
}
