import {AbsoluteFill, Audio, Composition, Sequence, Still, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import captions from '../public/generated/captions.json';
import {Hook} from './scenes/Hook';
import {ProductReveal} from './scenes/Reveal';
import {Shadowing} from './scenes/Shadowing';
import {Everyday} from './scenes/Everyday';
import {Journey} from './scenes/Journey';
import {Closing, Cover} from './scenes/Closing';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/dm-sans';
import './video.css';

const accentWords = new Set(['read', 'write', 'blank', 'english4u', 'speaking', 'repeat', 'match', 'interview', 'unlocked', 'speak']);

function Captions() {
  const time = useCurrentFrame() / useVideoConfig().fps;
  const cue = captions.find(({start, end}) => time >= start && time < end);
  // The closing headline carries the exact closing line at display size.
  if (!cue || time >= 26) return null;
  return <div className="caption">
    {cue.text.split(/(\s+)/).map((word,i) => accentWords.has(word.toLowerCase().replace(/[.,!?]/g,'')) ? <strong key={i}>{word}</strong> : word)}
  </div>;
}

function Launch() {
  const {fps} = useVideoConfig();
  return <AbsoluteFill>
    <Sequence from={0} durationInFrames={4*fps} name="The hook"><Hook /></Sequence>
    <Sequence from={4*fps} durationInFrames={4*fps} name="English4u reveal"><ProductReveal /></Sequence>
    <Sequence from={8*fps} durationInFrames={7*fps} name="Listen and repeat"><Shadowing /></Sequence>
    <Sequence from={15*fps} durationInFrames={6*fps} name="Practical English"><Everyday /></Sequence>
    <Sequence from={21*fps} durationInFrames={5*fps} name="Fluency Journey"><Journey /></Sequence>
    <Sequence from={26*fps} durationInFrames={4*fps} name="Closing"><Closing /></Sequence>
    <Audio src={staticFile('generated/voice.wav')} />
    <Captions />
  </AbsoluteFill>;
}

export function Root() {
  return <>
    <Composition id="Launch" component={Launch} fps={30} width={1080} height={1920} durationInFrames={900}/>
    <Still id="Cover" component={Cover} width={1080} height={1920}/>
  </>;
}
