import { useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Activity, House, Mic, Settings2 } from 'lucide-react'
import { LazyMotion, MotionConfig, domLayout } from 'motion/react'
import { Button, ScreenMotion, Sheet } from './components/ui'
import { Welcome } from './components/Welcome'
import { selectItems, sentenceLength, type LessonItem, type Mode } from './data/content'
import { Configure } from './features/practice/Configure'
import { Session } from './features/practice/Session'
import { Home } from './screens/Home'
import { Practice } from './screens/Practice'
import { Progress } from './screens/Progress'
import { Settings } from './screens/Settings'
import { clearInterruptedRecordings, getVoices, native, type Voice } from './services/audio'
import { words } from './lib/scoring'
import { defaults, read, save, tap, type Aggregate, type SessionConfig, type Settings as Preferences } from './services/storage'

const tabs = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'practice', label: 'Practice', icon: Mic },
  { id: 'progress', label: 'Progress', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const
type Page = typeof tabs[number]['id']
interface ActiveSession {
  id: string
  config: SessionConfig
  items: LessonItem[]
}
export default function App() {
  const [page, setPage] = useState<Page>('home')
  const [direction, setDirection] = useState(1)
  const [settings, setSettings] = useState(defaults)
  const [entries, setEntries] = useState<Aggregate[]>([])
  const [config, setConfig] = useState<SessionConfig | null>(null)
  const [active, setActive] = useState<ActiveSession | null>(null)
  const [parked, setParked] = useState(false)
  const [replace, setReplace] = useState<{ mode: Mode; topic?: string } | null>(null)
  const [voices, setVoices] = useState<Voice[]>([])
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [intro, setIntro] = useState(true)
  const [needsName, setNeedsName] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [lessonError, setLessonError] = useState('')
  const lastMode = useRef<Mode>('shadowing')
  const lastFirst = useRef(new Map<string, string>())
  const generation = useRef<AbortController | null>(null)
  const lastConfigs = useRef<Partial<Record<Mode, SessionConfig>>>({})
  const entriesRef = useRef<Aggregate[]>([])
  const sessionBack = useRef<(() => void) | null>(null)
  const settingsBack = useRef<(() => void) | null>(null)
  const back = useRef<() => void>(() => {})
  const setSessionBack = useCallback((handler: (() => void) | null) => { sessionBack.current = handler }, [])
  const setSettingsBack = useCallback((handler: (() => void) | null) => { settingsBack.current = handler }, [])

  useEffect(() => {
    let alive = true
    const reveal = setTimeout(() => setIntro(false), 950)
    void Promise.all([read<Partial<Preferences>>('settings', {}), read<Aggregate[]>('progress', []),
      read<Partial<Record<Mode, SessionConfig>>>('configurations', {}), read<Mode>('lastMode', 'shadowing'),
      read<string>('profileId', ''), clearInterruptedRecordings()]).then(([saved, history, configurations, mode, profileId]) => {
      if (!alive) return
      const migrated = saved.practiceVersion !== defaults.practiceVersion
      const updated = { ...defaults, ...saved, coach: { ...defaults.coach, ...saved.coach } }
      if (migrated) {
        updated.auto = true
        updated.practiceVersion = defaults.practiceVersion
        for (const key of Object.keys(configurations) as Mode[]) {
          const previous = configurations[key]
          if (previous) configurations[key] = { ...previous, auto: true }
        }
        void save('settings', updated).catch(() => {})
        void save('configurations', configurations).catch(() => {})
      }
      if (!profileId) void save('profileId', crypto.randomUUID()).catch(() => {})
      setSettings(updated)
      setNeedsName(!updated.name.trim())
      entriesRef.current = history
      setEntries(history)
      lastMode.current = ['shadowing', 'free', 'interview'].includes(mode) ? mode : 'shadowing'
      lastConfigs.current = configurations
      setReady(true)
    })
    return () => { alive = false; clearTimeout(reveal); generation.current?.abort() }
  }, [])

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.documentElement.dataset.reduced = String(settings.reduced)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141D17' : '#FFFFFF')
      if (native) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {})
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme, settings.reduced])

  useEffect(() => {
    if (!native) return
    let alive = true
    const refresh = () => { void getVoices().then(result => { if (alive && result.length) setVoices(result) }).catch(() => {}) }
    refresh()
    const retry = setTimeout(refresh, 1200)
    const listener = NativeApp.addListener('appStateChange', ({ isActive }) => { if (isActive) refresh() })
    return () => { alive = false; clearTimeout(retry); void listener.then(handle => handle.remove()) }
  }, [])
  useEffect(() => {
    if (!native) return
    const listener = NativeApp.addListener('backButton', () => back.current())
    return () => { void listener.then(handle => handle.remove()) }
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [page, active, parked])

  function changePage(next: Page) {
    if (next === page) return
    tap(settings.haptics)
    setDirection(tabs.findIndex(tab => tab.id === next) > tabs.findIndex(tab => tab.id === page) ? 1 : -1)
    setPage(next)
  }
  back.current = () => {
    if (replace) setReplace(null)
    else if (config) closePicker()
    else if (active && !parked && sessionBack.current) sessionBack.current()
    else if (settingsBack.current) settingsBack.current()
    else if (needsName || intro) return
    else if (page !== 'home') changePage('home')
    else void NativeApp.minimizeApp()
  }
  function changeSettings(patch: Partial<Preferences>) {
    const updated = { ...settings, ...patch }
    const practiceKeys = ['minutes', 'voice', 'rate', 'subtitles', 'auto'] as const
    if (practiceKeys.some(key => key in patch)) {
      for (const mode of Object.keys(lastConfigs.current) as Mode[]) {
        const previous = lastConfigs.current[mode]
        if (!previous) continue
        lastConfigs.current[mode] = {
          ...previous, minutes: patch.minutes ?? previous.minutes, voice: patch.voice ?? previous.voice,
          rate: patch.rate ?? previous.rate, subtitles: patch.subtitles ?? previous.subtitles, auto: patch.auto ?? previous.auto,
        }
      }
      void save('configurations', lastConfigs.current).catch(() => setMessage('Practice choices couldn’t be saved on this device.'))
    }
    setSettings(updated)
    void save('settings', updated).catch(() => setMessage('Settings couldn’t be saved on this device.'))
  }

  function configuration(mode: Mode, topic?: string): SessionConfig {
    const last = lastConfigs.current[mode]
    return {
      mode, topic: topic ?? last?.topic ?? (mode === 'shadowing' ? 'everyday' : 'any'),
      difficulty: last?.difficulty ?? 'beginner', length: last?.length ?? 'any',
      count: last?.count ?? (mode === 'interview' ? 2 : 8),
      minutes: last?.minutes ?? settings.minutes, approach: last?.approach ?? 'guided',
      voice: last?.voice ?? settings.voice, rate: last?.rate ?? settings.rate,
      subtitles: last?.subtitles ?? settings.subtitles, auto: last?.auto ?? settings.auto,
      durationMode: last?.durationMode ?? 'time', narrate: last?.narrate ?? mode === 'interview',
      replay: last?.replay ?? true, area: topic ? '' : last?.area, patterns: last?.patterns,
    }
  }
  function open(mode: Mode, topic?: string) {
    setLessonError('')
    if (active && parked) { setReplace({ mode, topic }); return }
    setConfig(configuration(mode, topic))
  }
  function closePicker() {
    generation.current?.abort()
    generation.current = null
    setGenerating(false)
    setLessonError('')
    setConfig(null)
  }
  function begin(next: SessionConfig, id: string, selected: LessonItem[]) {
    // Remember the options without saving the prompt supplied to the AI coach.
    const savedConfig = next.topic === 'custom'
      ? { ...next, topic: lastConfigs.current[next.mode]?.topic ?? 'any', customTopic: undefined }
      : { ...next, customTopic: undefined }
    lastMode.current = next.mode
    lastConfigs.current = { ...lastConfigs.current, [next.mode]: savedConfig }
    void Promise.all([save('lastMode', next.mode), save('configurations', lastConfigs.current)])
      .catch(() => setMessage('Your practice choices couldn’t be saved.'))
    setActive({ id, config: next, items: selected })
    setParked(false)
    closePicker()
  }
  async function start(next: SessionConfig) {
    if (generation.current) return
    setLessonError('')
    const id = crypto.randomUUID()
    const count = next.mode === 'free' ? 1 : next.mode === 'shadowing' && next.durationMode === 'time' ? next.minutes * 2 : next.count
    if (next.topic !== 'custom') {
      const selectionKey = JSON.stringify([next.mode, next.topic, next.difficulty, next.length, next.area, next.patterns])
      const selected = selectItems(next, Math.min(40, count), id, lastFirst.current.get(selectionKey))
      if (!selected.length) {
        setConfig(next)
        setLessonError('This selection has no exercises. Try another topic or sentence length at the same level.')
        return
      }
      lastFirst.current.set(selectionKey, selected[0].id)
      begin(next, id, selected)
      return
    }
    if (next.difficulty === 'any') {
      setConfig(next)
      setLessonError('Choose the difficulty for your custom lesson.')
      return
    }
    const controller = new AbortController()
    generation.current = controller
    setGenerating(true)
    if (!config) setConfig(next)
    try {
      const { generateLesson } = await import('./services/coach')
      const generated = await generateLesson(settings.coach, {
        mode: next.mode, topic: next.customTopic?.trim() ?? '', difficulty: next.difficulty,
        count: Math.min(8, count), length: next.mode === 'shadowing' ? next.length : 'any',
      }, controller.signal)
      if (generation.current !== controller) return
      const difficulty = next.difficulty
      const selected: LessonItem[] = generated.map<LessonItem>((item, index) => {
        const exercise = { id: `${id}-${index + 1}`, topic: 'custom', text: item.text, difficulty }
        if (next.mode !== 'shadowing') return { ...exercise, mode: next.mode, hint: item.hint, outline: item.outline }
        const wordCount = words(item.text).length
        return { ...exercise, wordCount, length: sentenceLength(wordCount), tags: ['custom'], source: 'ai' }
      })
      begin(next, id, selected)
    } catch (failure) {
      if (generation.current === controller) {
        const note = failure instanceof Error && failure.name !== 'AbortError' && failure.name !== 'TypeError' ? failure.message : 'The AI coach is unavailable.'
        setLessonError(`${note} Choose Any topic to use the local library.`)
      }
    } finally {
      if (generation.current === controller) { generation.current = null; setGenerating(false) }
    }
  }
  const closeSession = useCallback(() => { setActive(null); setParked(false) }, [])
  const complete = useCallback((entry: Aggregate) => {
    if (entriesRef.current.some(previous => previous.id === entry.id)) return
    const updated = [entry, ...entriesRef.current]
    entriesRef.current = updated
    setEntries(updated)
    void save('progress', updated).catch(() => setMessage('This session couldn’t be saved on this device.'))
  }, [])
  async function clear() {
    await save('progress', [])
    entriesRef.current = []
    setEntries([])
  }
  function park() {
    setParked(true)
    changePage('home')
  }
  function resume() { setParked(false) }
  const sessionOpen = !!active && !parked
  const welcome = intro || !ready || needsName
  const hasResume = !!active && parked
  return <LazyMotion features={domLayout} strict>
    <MotionConfig reducedMotion={settings.reduced ? 'always' : 'user'}>
      <div className="app-shell">
        {welcome ? <main id="main"><Welcome launching={intro || !ready} onName={name => {
          changeSettings({ name })
          setNeedsName(false)
        }} /></main> : <>
        <a className="skip-link" href="#main">Skip to content</a>
        <main id="main" tabIndex={-1} className={sessionOpen ? 'session-main' : ''}>
          {active && <Session key={active.id} {...active} settings={settings} voices={voices} parked={parked}
            onPark={park} onClose={closeSession} setBack={setSessionBack} onComplete={complete}
            onAgain={() => begin(active.config, crypto.randomUUID(), active.items)}
            onNew={() => void start(active.config)} />}
          {!sessionOpen && <ScreenMotion name={page} direction={direction}>
            {page === 'home' && <Home settings={settings} entries={entries} resume={hasResume} onResume={resume} onStart={() => void start(configuration(lastMode.current))}
              onChange={() => open(lastMode.current)} onMode={open} />}
            {page === 'practice' && <Practice onMode={open} resume={hasResume} onResume={resume} />}
            {page === 'progress' && <Progress entries={entries} goal={settings.goal} onPractice={() => changePage('practice')} />}
            {page === 'settings' && <Settings settings={settings} onChange={changeSettings} voices={voices} onClear={clear} onBackDialog={setSettingsBack} />}
          </ScreenMotion>}
        </main>
        {!sessionOpen && <nav className="bottom-nav" aria-label="Main navigation">{tabs.map(({ id, label, icon: Icon }) =>
          <button key={id} type="button" aria-current={id === page ? 'page' : undefined} onClick={() => changePage(id)}>
            <span className="nav-icon"><Icon size={22} strokeWidth={id === page ? 2.3 : 1.75} aria-hidden /></span><span>{label}</span>
          </button>)}</nav>}
        {config && <Configure config={config} setConfig={patch => {
          if (generation.current) return
          setLessonError('')
          setConfig(current => current ? { ...current, ...patch } : null)
        }} voices={voices} aiReady={!!(settings.coach.endpoint && settings.coach.token)} busy={generating}
          error={lessonError} onClose={closePicker} onStart={() => void start(config)} />}
        {replace && <Sheet title="Start a new practice?" onClose={() => setReplace(null)}>
          <p className="sheet-note">Starting a new practice discards the unfinished session currently in memory.</p>
          <div className="dialog-actions"><Button className="secondary" onClick={() => setReplace(null)}>Cancel</Button>
            <Button className="primary" onClick={() => {
              closeSession()
              setReplace(null)
              setConfig(configuration(replace.mode, replace.topic))
            }}>New practice</Button></div>
        </Sheet>}
        </>}
        {message && <div className="toast" role="status">{message}<Button onClick={() => setMessage('')}>Dismiss</Button></div>}
      </div>
    </MotionConfig>
  </LazyMotion>
}
