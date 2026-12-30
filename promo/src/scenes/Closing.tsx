import {Buddy, EdgeWipe, Phone, Wordmark} from '../components/Visuals';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';

function ClosingArt({animated}: {animated: boolean}) {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const arrive = animated ? spring({fps,frame:f-5,config:{stiffness:135,damping:23}}) : 1;
  return <AbsoluteFill className="stage closing">
    <div className="close-masthead"><Wordmark /></div>
    <div className="close-copy">
      <div className="kicker">SPEAKING PRACTICE</div>
      <h1>Turn the English<br/>you <span>know</span> into the<br/>English you <em>speak.</em></h1>
      <div className="close-rule" style={{scale:`${arrive} 1`}}/>
    </div>
    <div className="closing-art" style={{translate:`0 ${(1-arrive)*39}px`}}>
      <Buddy expression="celebrate" className="close-buddy"/>
      <Phone screen="practice" className="close-phone" />
    </div>
    <div className="close-tagline">Listen. Repeat. Speak.</div>
  </AbsoluteFill>;
}

export function Closing() {
  return <><ClosingArt animated /><EdgeWipe color="#152319" /></>;
}

export function Cover() {
  return <ClosingArt animated={false} />;
}
