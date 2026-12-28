import { ArrowRight, SlidersHorizontal } from 'lucide-react'
import { Heading, Button, modeInfo } from '../components/ui'
import { Illustration } from '../components/Illustration'
import { JourneyCard } from '../features/journey/Journey'
import type { JourneyProgress } from '../features/journey/progress'
import type { Mode } from '../data/content'

export function Practice({ onMode, resume, onResume, journey, onJourney }: { journey: JourneyProgress; onJourney: () => void; onMode: (mode: Mode) => void; resume: boolean; onResume: () => void }) {
  return <>
    <Heading title="Practice" subtitle="Choose how you want to use your voice today." />
    {resume && <Button className="primary full" onClick={onResume}>Continue practice <ArrowRight size={18} aria-hidden /></Button>}
    <div className="practice-grid">
      <button className="practice-card practice-shadowing stagger-in" style={{ '--i': 0 } as React.CSSProperties} onClick={() => onMode('shadowing')}>
        <div className="practice-art" aria-hidden><Illustration expression="listen" float /></div>
        <span className="practice-copy"><small>Listen and repeat</small><strong>{modeInfo.shadowing.title}</strong><span>Borrow a rhythm, then make it yours.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
      <div className="stagger-in" style={{ '--i': 1 } as React.CSSProperties}><JourneyCard progress={journey} onOpen={onJourney} /></div>
      <button className="practice-card practice-free stagger-in" style={{ '--i': 2 } as React.CSSProperties} onClick={() => onMode('free')}>
        <div className="practice-art" aria-hidden><Illustration expression="speak" float /></div>
        <span className="practice-copy"><small>Speak in your own words</small><strong>{modeInfo.free.title}</strong><span>Take a real prompt and see where it leads.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
      <button className="practice-card practice-interview stagger-in" style={{ '--i': 3 } as React.CSSProperties} onClick={() => onMode('interview')}>
        <div className="practice-art" aria-hidden><Illustration expression="interview" float /></div>
        <span className="practice-copy"><small>Prepare for the conversation</small><strong>{modeInfo.interview.title}</strong><span>Practise HR and technical questions aloud.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
    </div>
    <p className="supporting practice-foot"><SlidersHorizontal size={17} aria-hidden /> Fine-tune your topic, level and practice length before you start.</p>
  </>
}
