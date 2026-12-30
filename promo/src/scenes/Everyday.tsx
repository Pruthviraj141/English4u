import {useCurrentFrame} from 'remotion';
import {EdgeWipe, Reveal, Stage} from '../components/Visuals';

const topics = [
  {name: 'Everyday conversations', line: 'The weather is supposed to be nice.', color: '#e4f8d8', icon: 'chat'},
  {name: 'Friends and college', line: 'I’ve asked a senior which parts of the syllabus come up most often in the viva.', color: '#fff2bf', icon: 'book'},
  {name: 'Workplace English', line: 'My calendar is free after three if you’d like to discuss the handover.', color: '#e6f7ff', icon: 'case'},
  {name: 'Technical discussions', line: 'We can keep a running total instead of adding the same values again.', color: '#eeeaff', icon: 'code'},
  {name: 'Interview preparation', line: 'Tell me about yourself and what kind of role you’re looking for.', color: '#ffeae5', icon: 'mic'},
];

function Icon({name}: {name: string}) {
  const art = {
    chat: <><path d="M9 12h34a10 10 0 0 1 10 10v11a10 10 0 0 1-10 10H25l-13 9 2-9H9a7 7 0 0 1-7-7V19a7 7 0 0 1 7-7Z"/><path d="M14 24h26m-26 9h17"/></>,
    book: <><path d="M7 12q12-7 23 0 12-7 23 0v34q-12-4-23 1-11-5-23-1Z"/><path d="M30 12v35M14 22h10m-10 8h10m13-8h10m-10 8h10"/></>,
    case: <><rect x="5" y="18" width="50" height="32" rx="7"/><path d="M21 18v-7h18v7M6 30q24 14 48 0M30 35v6"/></>,
    code: <><rect x="4" y="10" width="52" height="38" rx="7"/><path d="m20 22-7 7 7 7m20-14 7 7-7 7m-7-15-6 16"/></>,
    mic: <><rect x="22" y="7" width="16" height="29" rx="8"/><path d="M15 27v4a15 15 0 0 0 30 0v-4m-15 19v8m-10 0h20"/></>,
  };
  return <svg viewBox="0 0 60 60" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{art[name as keyof typeof art]}</svg>;
}

export function Everyday() {
  const f = useCurrentFrame();
  const featured = f < 31 ? 0 : f < 59 ? 1 : f < 89 ? 2 : f < 121 ? 3 : 4;
  return <Stage tone="paper" index="04" title="English for real life">
    <Reveal at={3} className="topics-title">
      <div className="kicker">CONTEMPORARY INDIAN ENGLISH</div>
      <h1>From the canteen<br/>to the interview.</h1>
    </Reveal>
    <div className="topics">
      {topics.map((topic,i) => <Reveal key={topic.name} at={16+i*9} className="topic" style={{background:topic.color}}>
        <Icon name={topic.icon} />
        <div><strong>{topic.name}</strong><p>{topic.line}</p></div>
        <div className="topic-indicator" data-active={i === featured} aria-hidden />
      </Reveal>)}
    </div>
    <EdgeWipe color="#e4f8d8" />
  </Stage>;
}
