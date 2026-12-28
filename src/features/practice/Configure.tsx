import { ArrowRight, Headphones } from 'lucide-react'
import { Button, Segments, Sheet, modeInfo } from '../../components/ui'
import { availableItems, difficulties, lengths, topics, type Mode } from '../../data/content'
import { rates, voiceName } from '../../screens/Settings'
import type { Voice } from '../../services/audio'
import type { SessionConfig } from '../../services/storage'

export function Configure({ config, setConfig, voices, onClose, onStart }: {
  config: SessionConfig; setConfig: (patch: Partial<SessionConfig>) => void; voices: Voice[]; onClose: () => void; onStart: () => void
}) {
  const { mode } = config
  const eligible = availableItems(config).length
  const topicOptions = mode === 'interview' ? topics.filter(topic => topic.id === 'hr' || topic.id === 'technical') : topics
  const count = Math.min(config.count, eligible)
  return <Sheet title="Set up your practice" onClose={onClose}>
    <div className="config-fields">
      <label className="field">Practice mode<select value={mode} onChange={event => setConfig({ mode: event.target.value as Mode, topic: 'any' })}>
        {Object.entries(modeInfo).map(([id, item]) => <option value={id} key={id}>{item.title}</option>)}
      </select></label>
      {mode === 'shadowing' && <>
        <Segments label="Shadowing approach" value={config.approach} onChange={approach => setConfig({ approach })} values={[
          { value: 'guided', label: 'Guided repetition' }, { value: 'along', label: 'Speak along' },
        ]} />
        {config.approach === 'along' && <p className="inline-note"><Headphones size={19} aria-hidden /> Use headphones, then speak just behind the narrator. You can play back your recording during this session.</p>}
      </>}
      <div className="field-grid">
        <label className="field">Topic<select value={config.topic} onChange={event => setConfig({ topic: event.target.value })}>
          <option value="any">{mode === 'interview' ? 'HR and Technical' : 'All topics'}</option>
          {topicOptions.map(topic => <option value={topic.id} key={topic.id}>{topic.name}</option>)}
        </select></label>
        <label className="field">Difficulty<select value={config.difficulty} onChange={event => setConfig({ difficulty: event.target.value as SessionConfig['difficulty'] })}>
          <option value="any">Any level</option>{difficulties.map(level => <option value={level} key={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}
        </select></label>
      </div>
      {mode === 'shadowing' && <div className="field-grid">
        <label className="field">Sentence length<select value={config.length} onChange={event => setConfig({ length: event.target.value as SessionConfig['length'] })}>
          <option value="any">Mixed lengths</option>{lengths.map((length, index) => <option key={length} value={length}>{['Short (4–8 words)', 'Medium (9–15 words)', 'Long (16–28 words)'][index]}</option>)}
        </select></label>
        <label className="field">Sentences<input name="sentences" type="number" min={1} max={40} step={1} value={config.count}
          onChange={event => setConfig({ count: Math.min(40, Math.max(1, Math.trunc(Number(event.target.value)))) })} /></label>
      </div>}
      {mode === 'interview' && <label className="field">Questions<input name="questions" type="number" min={1} max={18} value={config.count}
        onChange={event => setConfig({ count: Math.min(18, Math.max(1, Math.trunc(Number(event.target.value)))) })} /></label>}
      {mode !== 'shadowing' && <div className="field"><span>{mode === 'interview' ? 'Time limit per question' : 'Speaking time limit'}</span>
        <Segments label="Duration preset" value={[5, 10, 15].includes(config.minutes) ? String(config.minutes) : 'custom'}
          onChange={preset => setConfig({ minutes: preset === 'custom' ? 2 : Number(preset) })}
          values={[{ value: '5', label: '5 min' }, { value: '10', label: '10 min' }, { value: '15', label: '15 min' }, { value: 'custom', label: 'Custom' }]} />
        {![5, 10, 15].includes(config.minutes) && <label className="field">Minutes<input name="minutes" type="number" min={1} max={30} value={config.minutes}
          onChange={event => setConfig({ minutes: Math.min(30, Math.max(1, Math.trunc(Number(event.target.value)))) })} /></label>}
      </div>}
      {mode === 'shadowing' && <>
        <label className="field">Narrator voice<select value={voices.some(voice => voice.voiceURI === config.voice) ? config.voice : ''} onChange={event => setConfig({ voice: event.target.value })}>
          <option value="">Automatic English voice</option>{voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceName(voice)}</option>)}
        </select></label>
        <label className="field">Narration speed<select value={config.rate} onChange={event => setConfig({ rate: Number(event.target.value) })}>
          {rates.map(rate => <option key={rate.value} value={rate.value}>{rate.label}</option>)}
        </select></label>
        <label className="toggle-row"><strong>Show subtitles</strong><input type="checkbox" role="switch" checked={config.subtitles} onChange={event => setConfig({ subtitles: event.target.checked })} /></label>
      </>}
      {mode !== 'free' && <label className="toggle-row"><strong>Advance automatically</strong><input type="checkbox" role="switch" checked={config.auto} onChange={event => setConfig({ auto: event.target.checked })} /></label>}
      <p className="supporting" role="status">{!eligible ? 'No lessons match these filters. Try another topic or level.' :
        mode === 'shadowing' ? `${count} ${count === 1 ? 'sentence' : 'sentences'} available · about ${Math.max(1, Math.round(count * .6))} min, depending on replays` :
          mode === 'free' ? 'One prompt, with optional speaking hints.' : `${count} ${count === 1 ? 'question' : 'questions'} available`}</p>
      <Button className="primary full" onClick={onStart} disabled={!eligible}>Begin session <ArrowRight size={19} aria-hidden /></Button>
    </div>
  </Sheet>
}
