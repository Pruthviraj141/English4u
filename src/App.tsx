import { useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Activity, House, Mic, Settings2 } from 'lucide-react'
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import { Button, ScreenMotion, Sheet } from './components/ui'
import { selectItems, type Mode } from './data/content'
import { Configure } from './features/practice/Configure'
import { Session } from './features/practice/Session'
import { Home } from './screens/Home'
import { Practice } from './screens/Practice'
import { Progress } from './screens/Progress'
import { Settings } from './screens/Settings'
import { clearInterruptedRecordings, getVoices, native, type Voice } from './services/audio'
import { dayKey, defaults, read, save, tap, type Aggregate, type SessionConfig, type Settings as Preferences } from './services/storage'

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
  items: ReturnType<typeof selectItems>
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
  const lastConfigs = useRef<Partial<Record<Mode, SessionConfig>>>({})
  const entriesRef = useRef<Aggregate[]>([])
  const sessionBack = useRef<(() => void) | null>(null)
  const settingsBack = useRef<(() => void) | null>(null)
  const back = useRef<() => void>(() => {})
  const setSessionBack = useCallback((handler: (() => void) | null) => { sessionBack.current = handler }, [])
  const setSettingsBack = useCallback((handler: (() => void) | null) => { settingsBack.current = handler }, [])

  useEffect(() => {
    let alive = true
    void Promise.all([read('settings', defaults), read<Aggregate[]>('progress', []),
      read<Partial<Record<Mode, SessionConfig>>>('configurations', {}), clearInterruptedRecordings()])
      .then(([saved, history, configurations]) => {
        if (!alive) return
        setSettings({ ...defaults, ...saved })
        entriesRef.current = history
        setEntries(history)
        lastConfigs.current = configurations
        setReady(true)
      })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.documentElement.dataset.reduced = String(settings.reduced)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#151f21' : '#f7f7ee')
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
    else if (config) setConfig(null)
    else if (active && !parked && sessionBack.current) sessionBack.current()
    else if (settingsBack.current) settingsBack.current()
    else if (page !== 'home') changePage('home')
    else void NativeApp.minimizeApp()
  }
  function changeSettings(patch: Partial<Preferences>) {
    const updated = { ...settings, ...patch }
    setSettings(updated)
    void save('settings', updated).catch(() => setMessage('Settings couldn’t be saved on this device.'))
  }

  function configuration(mode: Mode, topic?: string): SessionConfig {
    const last = lastConfigs.current[mode]
    return {
      mode, topic: topic ?? last?.topic ?? 'any',
      difficulty: last?.difficulty ?? 'any', length: last?.length ?? 'any',
      count: last?.count ?? (mode === 'interview' ? 2 : 8),
      minutes: last?.minutes ?? settings.minutes, approach: last?.approach ?? 'guided',
      voice: last?.voice ?? settings.voice, rate: last?.rate ?? settings.rate,
      subtitles: last?.subtitles ?? settings.subtitles, auto: last?.auto ?? settings.auto,
    }
  }
  function open(mode: Mode, topic?: string) {
    if (active && parked) { setReplace({ mode, topic }); return }
    setConfig(configuration(mode, topic))
  }
  function start() {
    if (!config) return
    const selected = selectItems(config, config.mode === 'free' ? 1 : config.count, dayKey())
    if (!selected.length) return
    lastConfigs.current = { ...lastConfigs.current, [config.mode]: config }
    void save('configurations', lastConfigs.current).catch(() => setMessage('Your practice choices couldn’t be saved.'))
    setActive({ id: crypto.randomUUID(), config, items: selected })
    setParked(false)
    setConfig(null)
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
  const hasResume = !!active && parked
  return <LazyMotion features={domAnimation} strict>
    <MotionConfig reducedMotion={settings.reduced ? 'always' : 'user'}>
      <div className="app-shell">
        <a className="skip-link" href="#main">Skip to content</a>
        <main id="main" tabIndex={-1} className={sessionOpen ? 'session-main' : ''}>
          {active && <Session key={active.id} {...active} settings={settings} voices={voices} parked={parked}
            onPark={park} onClose={closeSession} setBack={setSessionBack} onComplete={complete}
            onAgain={() => { const mode = active.config.mode; closeSession(); open(mode) }} />}
          {!sessionOpen && (ready ? <ScreenMotion name={page} direction={direction}>
            {page === 'home' && <Home settings={settings} entries={entries} resume={hasResume} onResume={resume} onMode={open} />}
            {page === 'practice' && <Practice onMode={open} resume={hasResume} onResume={resume} />}
            {page === 'progress' && <Progress entries={entries} onPractice={() => changePage('practice')} />}
            {page === 'settings' && <Settings settings={settings} onChange={changeSettings} voices={voices} onClear={clear} onBackDialog={setSettingsBack} />}
          </ScreenMotion> : <p className="loading" role="status">Opening English4u…</p>)}
        </main>
        {!sessionOpen && <nav className="bottom-nav" aria-label="Main navigation">{tabs.map(({ id, label, icon: Icon }) =>
          <button key={id} type="button" aria-current={id === page ? 'page' : undefined} onClick={() => changePage(id)}>
            <span className="nav-icon"><Icon size={22} strokeWidth={id === page ? 2.3 : 1.75} aria-hidden /></span><span>{label}</span>
          </button>)}</nav>}
        {config && <Configure config={config} setConfig={patch => setConfig(current => current ? { ...current, ...patch } : null)} voices={voices} onClose={() => setConfig(null)} onStart={start} />}
        {replace && <Sheet title="Start a new practice?" onClose={() => setReplace(null)}>
          <p className="sheet-note">Starting a new practice discards the unfinished session currently in memory.</p>
          <div className="dialog-actions"><Button className="secondary" onClick={() => setReplace(null)}>Cancel</Button>
            <Button className="primary" onClick={() => {
              closeSession()
              setReplace(null)
              setConfig(configuration(replace.mode, replace.topic))
            }}>New practice</Button></div>
        </Sheet>}
        {message && <div className="toast" role="status">{message}<Button onClick={() => setMessage('')}>Dismiss</Button></div>}
      </div>
    </MotionConfig>
  </LazyMotion>
}
