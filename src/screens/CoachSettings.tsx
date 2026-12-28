import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui'
import { coachOrigin } from '../services/coach'
import type { Settings } from '../services/storage'

export default function CoachSettings({ coach, onSave }: { coach: Settings['coach']; onSave: (coach: Settings['coach']) => void }) {
  const [draft, setDraft] = useState(coach)
  const [message, setMessage] = useState('')
  const patch = (value: Partial<Settings['coach']>) => { setDraft(current => ({ ...current, ...value })); setMessage('') }
  function save(event: FormEvent) {
    event.preventDefault()
    const endpoint = coachOrigin(draft.endpoint)
    const token = draft.token.trim()
    if (!draft.endpoint.trim() && !token) {
      onSave({ endpoint: '', token: '', feedback: false, transcription: false })
      setDraft({ endpoint: '', token: '', feedback: false, transcription: false })
      setMessage('AI coach disconnected.')
      return
    }
    if (!endpoint || token.length < 24 || /\s/.test(token)) {
      setMessage('Enter the HTTPS Worker address and your privately shared access token.')
      return
    }
    onSave({ ...draft, endpoint, token })
    setMessage('AI settings saved on this device.')
  }
  return <form className="config-fields" onSubmit={save}>
    <p className="supporting">Connect the private English4u Worker to create custom lessons. Practice works with Android speech and local lessons by default.</p>
    <label className="field">Worker address<input name="worker-origin" type="url" value={draft.endpoint} autoComplete="off"
      spellCheck={false} placeholder="https://your-worker.workers.dev" onChange={event => patch({ endpoint: event.target.value })} /></label>
    <label className="field">Private access token<input name="worker-access-token" type="password" maxLength={256}
      autoComplete="off" value={draft.token} onChange={event => patch({ token: event.target.value })} /></label>
    <label className="toggle-row"><span><strong>Cloud feedback</strong><small>Send the exercise and recognised wording to the coach once per report.</small></span>
      <input type="checkbox" role="switch" checked={draft.feedback} onChange={event => patch({ feedback: event.target.checked })} /></label>
    <label className="toggle-row"><span><strong>Cloud transcription</strong><small>Use one temporary recording per answer instead of Android recognition. Audio goes to Groq after capture.</small></span>
      <input type="checkbox" role="switch" checked={draft.transcription} onChange={event => patch({ transcription: event.target.checked })} /></label>
    <label className="toggle-row"><span><strong>Cloud narration</strong><small>Use Groq’s American English voice when there is no bundled or cached clip.</small></span>
      <input type="checkbox" role="switch" checked={!!draft.narration} onChange={event => patch({ narration: event.target.checked })} /></label>
    {message && <p className="supporting" role="status">{message}</p>}
    <Button type="submit" className="primary">Save AI settings</Button>
  </form>
}
