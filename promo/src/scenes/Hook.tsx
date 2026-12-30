import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {Reveal, Stage, Wave} from '../components/Visuals';

export function Hook() {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return <Stage tone="paper" index="01" title="The gap">
    <div className="hook">
      <Reveal>
        <div className="kicker">YOU CAN</div>
        <h1>Read English.</h1>
      </Reveal>
      <Reveal at={Math.round(1.73 * fps)}>
        <div className="kicker">YOU CAN</div>
        <h1>Write English.</h1>
      </Reveal>
      <Reveal at={Math.round(2.76 * fps)} className="hook-question">
        <div className="hook-rule" style={{scale: `${interpolate(f, [83, 104], [0, 1], {extrapolateLeft:'clamp', extrapolateRight:'clamp'})} 1`}}/>
        <strong>But can you <em>speak</em><br/>confidently?</strong>
        <Wave active={false} />
      </Reveal>
    </div>
  </Stage>;
}
