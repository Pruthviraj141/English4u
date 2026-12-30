import { useEffect, useId, useState } from 'react'
import { ArrowRight, Headphones, Loader } from 'lucide-react'
import { m } from 'motion/react'
import { Button, Segments, Sheet, modeInfo, selectionGlide } from '../../components/ui'
import { availableItems, topics, type Mode, type Sentence } from '../../data/content'
import { interviewAreas } from '../../data/interview-areas'
import { normalizeRate, rates, voiceName } from '../../screens/Settings'
import { getAvailableStudioVoices, selectedVoice, type StudioVoice, type Voice } from '../../services/audio'
import type { SessionConfig } from '../../services/storage'

const levels = [
  { id: 'beginner', title: 'Beginner', note: 'Everyday phrases' },
  { id: 'intermediate', title: 'Intermediate', note: 'More detail' },
  { id: 'advanced', title: 'Advanced', note: 'Explain ideas' },
] as const
const lengths = [{ value: 'any', label: 'Mixed' }, { value: 'short', label: 'Short' }, { value: 'medium', label: 'Medium' }, { value: 'long', label: 'Long' }] as const

export function Configure({ config, setConfig, voices, seen, cached, aiReady, busy, error, onClose, onStart }: {
  config: SessionConfig; setConfig: (patch: Partial<SessionConfig>) => void; voices: Voice[];
  seen: ReadonlySet<string>; cached: readonly Sentence[]; aiReady: boolean; busy: boolean; error: string; onClose: () => void; onStart: () => void
}) {
  const [availableVoices, setAvailableVoices] = useState<StudioVoice[]>([])
  useEffect(() => {
    let active = true
    void getAvailableStudioVoices().then(list => { if (active) setAvailableVoices(list) })
    return () => { active = false }
  }, [])
  const { mode } = config
  const custom = config.topic === 'custom'
  const unlimited = mode === 'shadowing' && !custom && config.durationMode === 'unlimited'
  const refill = unlimited && aiReady && !!config.refillWithAI
  const matching = availableItems(config, cached)
  const unseen = matching.filter(item => !seen.has(item.id))
  const revision = !!config.revision && !unlimited
  const eligible = revision ? matching : unseen
  const topicOptions = mode === 'interview' ? topics.filter(topic => topic.id === 'hr' || topic.id === 'technical') : topics
  const areas = interviewAreas.filter(area => config.topic === 'any' || area.kind === config.topic)
  const timed = mode !== 'shadowing' || (!unlimited && config.durationMode !== 'count')
  const count = mode === 'free' ? 1 : mode === 'shadowing' && timed ? config.minutes * 2 : config.count
  const canStart = custom ? aiReady && (config.customTopic?.trim().length ?? 0) >= 2 && config.difficulty !== 'any' : eligible.length > 0 || refill
  const preview = eligible.find(item => 'sequence' in item && item.sequence && config.patterns) ?? eligible[0]
  const difficultyIndicator = useId()
  return <Sheet title="Choose your lesson" onClose={onClose}>
    <div className="lesson-picker" aria-busy={busy}>
      <Segments<Mode> label="Practice mode" value={mode} onChange={mode => setConfig({ mode, topic: 'any', area: '', revision: undefined, durationMode: 'time', count: mode === 'interview' ? 2 : 8 })}
        values={([{ value: 'shadowing', label: 'Shadowing' }, { value: 'free', label: 'Free speaking' }, { value: 'interview', label: 'Interview' }] as const)} />
      <fieldset className="picker-group">
        <legend>Topic</legend>
        <div className="picker-topics">
          {[{ id: 'any', short: 'Any topic' }, ...topicOptions, { id: 'custom', short: 'Custom topic' }].map(topic =>
            <Button key={topic.id} disabled={busy} aria-pressed={config.topic === topic.id}
              onClick={() => setConfig({ topic: topic.id, area: '', revision: undefined,
                ...(topic.id === 'custom' && unlimited ? { durationMode: 'time' } : {}) })}>{topic.short}</Button>)}
        </div>
        {custom && <label className="field">What would you like to talk about?
          <input name="custom-topic" maxLength={160} autoComplete="off" placeholder="Explaining a project, for example…"
            value={config.customTopic ?? ''} onChange={event => setConfig({ customTopic: event.target.value })} />
          <small>{aiReady ? 'Only this topic and your lesson choices go to the AI coach.' : 'Connect the AI coach in Settings to create a custom lesson.'}</small>
        </label>}
        {mode === 'interview' && !custom && <label className="field">Interview area
          <select value={config.area ?? ''} onChange={event => setConfig({ area: event.target.value })}>
            <option value="">Any interview area</option>
            {areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
        </label>}
      </fieldset>
      <fieldset className="picker-group">
        <legend>Difficulty</legend>
        <div className="level-grid">{levels.map(level =>
          <Button key={level.id} aria-pressed={config.difficulty === level.id} onClick={() => setConfig({ difficulty: level.id })}>
            {config.difficulty === level.id && <m.span aria-hidden layoutId={difficultyIndicator} className="difficulty-thumb" transition={selectionGlide} />}
            <span>{level.title}</span><small>{level.note}</small>
          </Button>)}</div>
        {config.difficulty === 'any' && <small>{custom ? 'Choose a difficulty for the custom lesson.' : 'Your previous setting includes all levels.'}</small>}
      </fieldset>
      {mode === 'shadowing' && <fieldset className="picker-group"><legend>Sentence length</legend>
        <Segments<SessionConfig['length']> label="Sentence length" value={config.length} values={lengths} onChange={length => setConfig({ length, minWords: undefined, maxWords: undefined })} />
        <details>
          <summary>Custom word range</summary>
          <div className="field-grid">
            <label className="field">Minimum words<input type="number" min={4} max={config.maxWords ?? 28} value={config.minWords ?? 4}
              onChange={event => setConfig({ length: 'any', minWords: Math.min(config.maxWords ?? 28, Math.max(4, event.target.valueAsNumber || 4)) })} /></label>
            <label className="field">Maximum words<input type="number" min={config.minWords ?? 4} max={28} value={config.maxWords ?? 28}
              onChange={event => setConfig({ length: 'any', maxWords: Math.max(config.minWords ?? 4, Math.min(28, event.target.valueAsNumber || 28)) })} /></label>
          </div>
        </details>
      </fieldset>}
      <fieldset className="picker-group">
        <legend>{mode === 'interview' ? 'Time per answer' : 'Session length'}</legend>
        {mode === 'shadowing' && <Segments<'time' | 'count' | 'unlimited'> label="Session length type" value={unlimited ? 'unlimited' : timed ? 'time' : 'count'}
          values={[{ value: 'time', label: 'By time' }, { value: 'count', label: 'By count' },
            ...(!custom ? [{ value: 'unlimited' as const, label: 'Unlimited' }] : [])]}
          onChange={durationMode => setConfig({ durationMode, revision: undefined })} />}
        {timed && <>
          <Segments<'5' | '10' | '15' | 'custom'> label="Duration" value={config.minutes === 5 ? '5' : config.minutes === 10 ? '10' : config.minutes === 15 ? '15' : 'custom'}
            values={[{ value: '5', label: '5 min' }, { value: '10', label: '10 min' }, { value: '15', label: '15 min' }, { value: 'custom', label: 'Custom' }]}
            onChange={preset => setConfig({ minutes: preset === 'custom' ? 2 : Number(preset) })} />
          {![5, 10, 15].includes(config.minutes) && <label className="field">Minutes
            <input name="minutes" type="number" inputMode="numeric" min={1} max={30} key={mode} defaultValue={config.minutes}
              onBlur={event => { const minutes = Math.max(1, Math.min(30, Math.round(event.target.valueAsNumber || config.minutes))); event.target.value = String(minutes); setConfig({ minutes }) }} />
          </label>}
        </>}
        {((!timed && !unlimited) || mode === 'interview') && <label className="field">{mode === 'interview' ? 'Questions' : 'Sentences'}
          <input name="item-count" type="number" inputMode="numeric" min={1} max={mode === 'interview' ? 18 : 40} key={mode} defaultValue={config.count}
            onBlur={event => { const count = Math.max(1, Math.min(mode === 'interview' ? 18 : 40, Math.round(event.target.valueAsNumber || config.count))); event.target.value = String(count); setConfig({ count }) }} />
        </label>}
        {unlimited && <>
          <small>Advance automatically until you stop or run out of fresh sentences.</small>
          {aiReady && <label className="toggle-row"><strong>Add fresh AI sentences when needed</strong>
            <input type="checkbox" role="switch" checked={refill} onChange={event => setConfig({ refillWithAI: event.target.checked })} />
          </label>}
        </>}
        {mode === 'shadowing' && !unlimited && <small>Speaking pace, replays and pauses change the actual time.</small>}
      </fieldset>
      {preview && <div className="lesson-preview"><p>From your selection</p><p>{preview.text}</p></div>}
      {!matching.length && !custom && !unlimited && <p className="inline-note">No lessons match. Try Any topic, another interview area, or a different sentence length. Your difficulty stays selected.</p>}
      {unlimited && !unseen.length && !refill && <p className="inline-note">No fresh sentences match. Choose another topic, change the filters, or switch to a timed or counted revision round.</p>}
      {!custom && !unlimited && matching.length > unseen.length && <div className="revision-choice">
        {!unseen.length && <p className="supporting">You’ve seen every exercise here. Choose another topic, a custom lesson, or revise this selection.</p>}
        <label className="toggle-row"><strong>Revision round</strong>
          <input type="checkbox" role="switch" checked={!!config.revision} onChange={event => setConfig({ revision: event.target.checked })} /></label>
      </div>}
      <details className="picker-details"><summary>Practice settings</summary>
        <div className="config-fields">
          <label className="field">Narrator voice<select value={selectedVoice(config.voice, voices, availableVoices)} onChange={event => setConfig({ voice: event.target.value })}>
            <option value="">Automatic voice</option>{availableVoices.map(voice => <option key={voice.key} value={voice.key}>{voice.label}</option>)}{voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceName(voice)}</option>)}
          </select></label>
          <label className="field">Narration speed<select value={normalizeRate(config.rate)} onChange={event => setConfig({ rate: Number(event.target.value) })}>
            {rates.map(rate => <option key={rate.value} value={rate.value}>{rate.label}</option>)}
          </select></label>
          {mode === 'shadowing' ? <>
            <Segments<'guided' | 'along'> label="Shadowing approach" value={config.approach} onChange={approach => setConfig({ approach })}
              values={[{ value: 'guided', label: 'Listen and repeat' }, { value: 'along', label: 'Speak along' }]} />
            {config.approach === 'along' && <p className="inline-note"><Headphones size={18} aria-hidden /> Use headphones to keep narrator audio out of your recording.</p>}
            <label className="toggle-row"><strong>Show subtitles</strong><input type="checkbox" role="switch" checked={config.subtitles} onChange={event => setConfig({ subtitles: event.target.checked })} /></label>
            <label className="toggle-row"><strong>Show replay control</strong><input type="checkbox" role="switch" checked={config.replay !== false} onChange={event => setConfig({ replay: event.target.checked })} /></label>
            <label className="toggle-row"><strong>Prefer connected phrases</strong><input type="checkbox" role="switch" checked={!!config.patterns} onChange={event => setConfig({ patterns: event.target.checked })} /></label>
          </> : <label className="toggle-row"><strong>Read prompts aloud</strong><input type="checkbox" role="switch" checked={!!config.narrate} onChange={event => setConfig({ narrate: event.target.checked })} /></label>}
          {mode !== 'free' && !unlimited && <label className="toggle-row"><strong>Advance automatically</strong><input type="checkbox" role="switch" checked={config.auto} onChange={event => setConfig({ auto: event.target.checked })} /></label>}
        </div>
      </details>
      <footer className="picker-start">
        {error && <p className="supporting" role="alert">{error}</p>}
        {!custom && eligible.length > 0 && <p className="supporting" role="status">{eligible.length} {revision ? 'revision' : 'new'} {mode === 'shadowing' ? 'sentences' : 'prompts'} available{!unlimited && ` · ${Math.min(count, eligible.length)} in this lesson`}</p>}
        <Button className="primary full" disabled={busy || !canStart} onClick={onStart}>{busy ? 'Creating lesson…' : unlimited ? 'Start unlimited practice' : `Start ${modeInfo[mode].title.toLowerCase()}`} <span key={String(busy)} className="feedback-icon" data-working={busy || undefined} aria-hidden>{busy ? <Loader size={18} /> : <ArrowRight size={18} />}</span></Button>
      </footer>
    </div>
  </Sheet>
}
