import { ArrowRight, Ear, MessageCircleMore, BriefcaseBusiness, SlidersHorizontal } from 'lucide-react'
import { Heading, Button, modeInfo } from '../components/ui'
import type { Mode } from '../data/content'

export function Practice({ onMode, resume, onResume }: { onMode: (mode: Mode) => void; resume: boolean; onResume: () => void }) {
  return <>
    <Heading title="Practice" subtitle="Choose how you want to use your voice today." />
    {resume && <Button className="primary full" onClick={onResume}>Continue practice <ArrowRight size={18} aria-hidden /></Button>}
    <div className="practice-grid">
      <button className="practice-card practice-shadowing" onClick={() => onMode('shadowing')}>
        <div className="practice-art" aria-hidden><Ear size={43} strokeWidth={1.65} /></div>
        <span className="practice-copy"><small>Listen and repeat</small><strong>{modeInfo.shadowing.title}</strong><span>Borrow a rhythm, then make it yours.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
      <button className="practice-card practice-free" onClick={() => onMode('free')}>
        <div className="practice-art" aria-hidden><MessageCircleMore size={40} strokeWidth={1.7} /></div>
        <span className="practice-copy"><small>Speak in your own words</small><strong>{modeInfo.free.title}</strong><span>Take a real prompt and see where it leads.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
      <button className="practice-card practice-interview" onClick={() => onMode('interview')}>
        <div className="practice-art" aria-hidden><BriefcaseBusiness size={39} strokeWidth={1.65} /></div>
        <span className="practice-copy"><small>Prepare for the conversation</small><strong>{modeInfo.interview.title}</strong><span>Practise HR and technical questions aloud.</span></span>
        <ArrowRight className="practice-arrow" size={24} aria-hidden />
      </button>
    </div>
    <p className="supporting practice-foot"><SlidersHorizontal size={17} aria-hidden /> Fine-tune your topic, level and practice length before you start.</p>
  </>
}
