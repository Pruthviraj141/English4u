import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { Check, Headphones, Mic, Play, SlidersHorizontal, Sparkles, Trash2, UserRound } from 'lucide-react'
import { Button, Heading, Sheet } from '../components/ui'
import { developerCredit } from '../components/Welcome'
import { topics } from '../data/content'
import { voiceTimingSnapshot } from '../lib/voice-timing'
import { getAvailableStudioVoices, NarrationInterrupted, native, say, selectedVoice, stopVoice, voicePreviewText, type StudioVoice, type Voice } from '../services/audio'
import { speechStatus } from '../services/speech'
import type { Settings as Preferences } from '../services/storage'

const CoachSettings = lazy(() => import('./CoachSettings'))

export const rates = [1, 1.25, 1.5, 1.75, 2].map(value => ({ value, label: value === 1 ? '1.00× · Default' : `${value.toFixed(2)}×` }))
export const normalizeRate = (rate: number) => rates.some(item => item.value === rate) ? rate : 1
const englishNames: Record<string, string> = {
  'en-IN': 'Indian English', 'en-US': 'American English', 'en-GB': 'British English', 'en-AU': 'Australian English',
}
export function voiceName(voice: Voice) {
  const locale = voice.lang.replace('_', '-')
  return `${englishNames[locale] ?? locale} · ${voice.voiceURI}`
}
export function Settings({ settings, onChange, onClear, voices, onBackDialog }: {
  settings: Preferences; onChange: (patch: Partial<Preferences>) => void; onClear: () => Promise<void>; voices: Voice[];
  onBackDialog: (handler: (() => void) | null) => void
}) {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof speechStatus>>>()
  const [statusUnavailable, setStatusUnavailable] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [voiceTimings, setVoiceTimings] = useState<ReturnType<typeof voiceTimingSnapshot>>([])
  const [aiOpen, setAiOpen] = useState(false)
  const [availableVoices, setAvailableVoices] = useState<StudioVoice[]>([])
  const previewId = useRef(0)
  const locale = settings.locale
  useEffect(() => {
    let active = true
    void getAvailableStudioVoices().then(list => { if (active) setAvailableVoices(list) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    let active = true
    let request = 0
    setStatus(undefined)
    setStatusUnavailable(false)
    const refresh = async () => {
      if (document.hidden) return
      const id = ++request
      try {
        const result = await speechStatus(locale)
        if (active && id === request) { setStatus(result); setStatusUnavailable(false) }
      } catch {
        if (active && id === request) { setStatus(undefined); setStatusUnavailable(true) }
      }
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; document.removeEventListener('visibilitychange', refresh) }
  }, [locale])
  useEffect(() => {
    onBackDialog(confirm ? () => setConfirm(false) : null)
    return () => onBackDialog(null)
  }, [confirm, onBackDialog])
  useEffect(() => {
    const suspend = () => {
      previewId.current++
      setPreview(false)
      void stopVoice()
    }
    const onHidden = () => { if (document.hidden) suspend() }
    const listener = native ? NativeApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) suspend() }) : undefined
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      void listener?.then(handle => handle.remove()).catch(() => {})
      previewId.current++
      void stopVoice()
    }
  }, [])
  function changeNarration(patch: Partial<Preferences>) {
    previewId.current++
    setPreview(false)
    setMessage('')
    void stopVoice()
    onChange(patch)
  }
  const localeChoices = [...new Set([locale, ...(status?.languages.filter(language => /^en([-_]|$)/i.test(language)) ?? []).map(language => language.replace('_', '-')),
    ...Object.keys(englishNames)])]
  const hasOfflineEnglish = status?.installedLanguages.some(language => /^en([-_]|$)/i.test(language))
  const recognitionStatus = !native ? 'Android only' : statusUnavailable ? 'Couldn’t check' : !status ? 'Checking…'
    : status.offline ? 'Available' : hasOfflineEnglish ? 'Another English pack is installed' : 'No English pack found'
  const renderToggle = (name: 'auto' | 'subtitles' | 'haptics' | 'sound' | 'reduced' | 'network', label: string, hint?: string) =>
    <label className="toggle-row"><span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={name === 'sound' ? settings.sound !== false : settings[name]} onChange={event => onChange({ [name]: event.target.checked })} />
    </label>
  async function togglePreview() {
    const id = ++previewId.current
    setMessage('')
    if (preview) { setPreview(false); await stopVoice().catch(() => {}); return }
    setPreview(true)
    try { await say(voicePreviewText, voices, selectedVoice(settings.voice, voices, availableVoices), settings.rate, { accent: settings.accent, preview: true }) }
    catch (error) {
      if (id === previewId.current && error instanceof Error) {
        setMessage(error instanceof NarrationInterrupted ? 'Preview was interrupted. Tap Preview voice to try again.' : error.message)
      }
    }
    finally { if (id === previewId.current) setPreview(false) }
  }
  return <>
    <Heading title="Settings" subtitle="Make English4u feel like your own." />
    <section className="card settings-section"><h2><UserRound size={20} aria-hidden /> Your practice</h2>
      <label className="field">Display name<input name="display-name" autoComplete="given-name" placeholder="Your name…" maxLength={40} value={settings.name} onChange={event => onChange({ name: event.target.value })} /></label>
      <div className="field-grid">
        <label className="field">Daily goal<select value={settings.goal} onChange={event => onChange({ goal: Number(event.target.value) })}>{[3, 5, 10, 15, 20].map(value => <option key={value} value={value}>{value} minutes</option>)}</select></label>
        <label className="field">Default duration<select value={settings.minutes} onChange={event => onChange({ minutes: Number(event.target.value) })}>{[5, 10, 15].map(value => <option key={value} value={value}>{value} minutes</option>)}</select></label>
      </div>
      <div className="field"><span>Topics you’re interested in</span><div className="chips">{topics.map(topic => {
        const selected = settings.interests.includes(topic.id)
        return <Button key={topic.id} aria-pressed={selected} onClick={() => onChange({ interests: selected ? settings.interests.filter(id => id !== topic.id) : [...settings.interests, topic.id] })}>{selected && <Check size={14} aria-hidden />}{topic.short}</Button>
      })}</div></div>
    </section>
    <section className="card settings-section"><h2><Headphones size={20} aria-hidden /> Narrator</h2>
      <label className="field">English voice<select value={selectedVoice(settings.voice, voices, availableVoices)} onChange={event => changeNarration({ voice: event.target.value })}>
        <option value="">Automatic voice</option>
        {availableVoices.length > 0 && <optgroup label="Bundled voices">{availableVoices.map(voice => <option key={voice.key} value={voice.key}>{voice.label}</option>)}</optgroup>}
        {voices.length > 0 && <optgroup label="Installed offline Android voices">{voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceName(voice)}</option>)}</optgroup>}
      </select></label>
      <label className="field">Preferred accent<select value={settings.accent ?? 'auto'} onChange={event => changeNarration({ accent: event.target.value as Preferences['accent'], voice: '' })}>
        <option value="auto">Automatic</option><option value="us">American English</option><option value="gb">British English</option>
        {((settings.accent === 'in') || voices.some(voice => /^en[-_]IN$/i.test(voice.lang))) && <option value="in">Indian English · system voice</option>}
      </select></label>
      <label className="field">Narration speed<select value={normalizeRate(settings.rate)} onChange={event => changeNarration({ rate: Number(event.target.value) })}>{rates.map(rate => <option key={rate.value} value={rate.value}>{rate.label}</option>)}</select></label>
      <Button className="secondary" disabled={!native} onClick={() => void togglePreview()}><Play size={16} aria-hidden />{preview ? 'Stop preview' : 'Preview voice'}</Button>
      {native && !voices.length && <p className="supporting">Install an offline English voice in Android text-to-speech settings to see more choices.</p>}
      {!native && <p className="supporting">System voices are available in the Android app.</p>}
      <p className="supporting" role="status">{message}</p>
      {renderToggle('subtitles', 'Show shadowing subtitles')}
      <details><summary>Advanced practice defaults</summary>{renderToggle('auto', 'Advance automatically', 'Move to the next sentence or interview question after a successful attempt.')}</details>
    </section>
    <section className="card settings-section"><h2><Mic size={20} aria-hidden /> Microphone</h2>
      <dl className="status-list"><div><dt>Permission</dt><dd>{status?.permission === 'prompt-with-rationale' ? 'Permission needed' : status?.permission === 'prompt' ? 'Ask on first use' : status?.permission ?? (statusUnavailable ? 'Couldn’t check' : 'Checking…')}</dd></div>
        <div><dt>Offline recognition</dt><dd>{recognitionStatus}</dd></div></dl>
      <label className="field">Recognition language<select value={locale} onChange={event => onChange({ locale: event.target.value })}>
        {localeChoices.map(language => <option value={language} key={language}>{englishNames[language] ?? language}</option>)}
      </select></label>
      {native && status && !hasOfflineEnglish && <p className="supporting">For offline practice, download an English recognition pack in your Android speech provider’s settings, then return here.</p>}
      {renderToggle('network', 'Allow system recognition', 'When offline recognition is unavailable, your Android speech provider may send audio over the network.')}
      {native && <details onToggle={event => { if (event.currentTarget.open) setVoiceTimings(voiceTimingSnapshot()) }}>
        <summary>Recent voice timings</summary>
        <p className="supporting">App and Android event times use separate clocks. The app keeps the last 10 turns in memory until it closes.</p>
        {voiceTimings.length > 0
          ? <pre style={{ maxHeight: '16rem', overflow: 'auto', fontSize: '.75rem' }} tabIndex={0}>{JSON.stringify(voiceTimings, null, 2)}</pre>
          : <p className="supporting">Speak in a practice session to collect timing readings.</p>}
      </details>}
    </section>
    <section className="card settings-section"><h2><SlidersHorizontal size={20} aria-hidden /> Appearance and feedback</h2>
      <label className="field">Theme<select value={settings.theme} onChange={event => onChange({ theme: event.target.value as Preferences['theme'] })}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      {renderToggle('haptics', 'Haptic feedback')}
      {renderToggle('sound', 'Sound effects', 'Soft chimes when completing sentences and sessions.')}
      {renderToggle('reduced', 'Reduce motion')}
    </section>
    <section className="card settings-section"><h2><Sparkles size={20} aria-hidden /> AI coach</h2>
      <details onToggle={event => setAiOpen(event.currentTarget.open)}>
        <summary>{settings.coach.endpoint && settings.coach.token ? 'Manage AI connection' : 'Connect an AI coach'}</summary>
        {aiOpen && <Suspense fallback={<p className="supporting" role="status">Opening AI settings…</p>}>
          <CoachSettings coach={settings.coach} onSave={coach => onChange({ coach })} />
        </Suspense>}
      </details>
    </section>
    <section className="card settings-section"><h2><Trash2 size={20} aria-hidden /> Local data</h2>
      <Button className="danger" onClick={() => setConfirm(true)}>Clear local progress</Button>
      <p className="supporting" role="status">{message === 'Progress cleared.' ? message : ''}</p>
      <details><summary>Lesson sources</summary><p className="supporting">The library includes Tatoeba sentences released under CC0 1.0. Contributor names and sentence links appear in each guided report.</p>
        <a href="https://tatoeba.org/en/downloads" target="_blank" rel="noreferrer">Tatoeba source and license information</a></details>
    </section>
    <p className="supporting developer-credit">{developerCredit}</p>
    {confirm && <Sheet title="Clear local progress?" onClose={() => setConfirm(false)}>
      <p className="sheet-note">This resets your Journey completion, speaking time, session history and streak on this device.</p>
      <div className="dialog-actions"><Button className="secondary" onClick={() => setConfirm(false)}>Cancel</Button>
        <Button className="danger" onClick={() => { void onClear().then(() => { setMessage('Progress cleared.'); setConfirm(false) }).catch(() => setMessage('Progress could not be cleared.')) }}>Clear progress</Button></div>
      <p role="status">{message === 'Progress could not be cleared.' ? message : ''}</p>
    </Sheet>}
  </>
}
