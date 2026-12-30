import { useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Activity, House, Mic, Settings2 } from 'lucide-react'
import { LazyMotion, MotionConfig, domLayout, m } from 'motion/react'
import { Button, ScreenMotion, Sheet, selectionGlide } from './components/ui'
import { Welcome } from './components/Welcome'
import { availableItems, selectItems, sentenceLength, sentences, prompts, topics, type LessonItem, type Mode, type Sentence } from './data/content'
import { chapterFor, journeyItems, journeyLevels, type JourneyLevel } from './data/journey'
import { Journey } from './features/journey/Journey'
import { acceptJourneySentence, emptyJourney, levelCount, suggestedLevel, type JourneyProgress } from './features/journey/progress'
import { Configure } from './features/practice/Configure'
import { Session } from './features/practice/Session'
import { Home } from './screens/Home'
import { Practice } from './screens/Practice'
import { Progress } from './screens/Progress'
import { Settings } from './screens/Settings'
import { clearInterruptedRecordings, getVoices, native, onDeviceVoicesReady, type Voice } from './services/audio'
import { sentenceFingerprint, similarFingerprint } from './lib/coach-contract'
import { words } from './lib/scoring'
import { defaults, read, save, tap, type Aggregate, type SessionConfig, type Settings as Preferences } from './services/storage'
import { playTap } from './services/sfx'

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
  focusedReview?: boolean
  journey?: { level: JourneyLevel; challenge: boolean }
}
type Replacement = { mode: Mode; topic?: string } | { level: JourneyLevel; challenge: boolean }
export default function App() {
  const [page, setPage] = useState<Page>('home')
  const [direction, setDirection] = useState(1)
  const [settings, setSettings] = useState(defaults)
  const [entries, setEntries] = useState<Aggregate[]>([])
  const [config, setConfig] = useState<SessionConfig | null>(null)
  const [active, setActive] = useState<ActiveSession | null>(null)
  const [parked, setParked] = useState(false)
  const [replace, setReplace] = useState<Replacement | null>(null)
  const [journeyOpen, setJourneyOpen] = useState(false)
  const [journey, setJourney] = useState(emptyJourney)
  const [journeyEntry, setJourneyEntry] = useState(false)
  const [chapterPicker, setChapterPicker] = useState(false)
  const [milestone, setMilestone] = useState('')
  const journeyVisited = useRef(false)
  const journeyRef = useRef(emptyJourney)
  const journeyKey = useRef('')
  const journeyBack = useRef<(() => void) | null>(null)
  const setJourneyBack = useCallback((handler: (() => void) | null) => { journeyBack.current = handler }, [])
  const [voices, setVoices] = useState<Voice[]>([])
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [intro, setIntro] = useState(true)
  const [needsName, setNeedsName] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [lessonError, setLessonError] = useState('')
  const lastMode = useRef<Mode>('shadowing')
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  const seenRef = useRef(new Set<string>())
  const generatedHistory = useRef<ReturnType<typeof sentenceFingerprint>[]>([])
  const historyKey = useRef('')
  const dailyKey = useRef('')
  const cachedSentences = useRef<Sentence[]>([])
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
    const reveal = setTimeout(() => setIntro(false), 1500)
    void Promise.all([read<Partial<Preferences>>('settings', {}), read<Aggregate[]>('progress', []),
      read<Partial<Record<Mode, SessionConfig>>>('configurations', {}), read<Mode>('lastMode', 'shadowing'),
      read<string>('profileId', ''), clearInterruptedRecordings()]).then(async ([saved, history, configurations, mode, profileId]) => {
      if (!alive) return
      const learner = profileId || crypto.randomUUID()
      const key = `presented:${learner}`
      const courseKey = `journey:${learner}`
      const cacheKey = `daily:${learner}`
      const [presented, course, cached] = profileId ? await Promise.all([
        read<{ ids: string[]; generated: ReturnType<typeof sentenceFingerprint>[] }>(key, { ids: [], generated: [] }),
        read<JourneyProgress>(courseKey, emptyJourney),
        read<Sentence[]>(cacheKey, []),
      ]) : [{ ids: [], generated: [] }, emptyJourney, []]
      if (!alive) return
      journeyKey.current = courseKey
      journeyRef.current = course
      setJourney(course)
      historyKey.current = key
      dailyKey.current = cacheKey
      cachedSentences.current = cached
      seenRef.current = new Set([...presented.ids, ...Object.values(course.sentences).flat()])
      setSeen(seenRef.current)
      generatedHistory.current = presented.generated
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
      if (!profileId) void save('profileId', learner).catch(() => {})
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
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#FFFFFF')
      if (native) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {})
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme, settings.reduced])

  useEffect(() => {
    if (!native) return
    let alive = true
    const refresh = () => { if (alive) void getVoices().then(result => { if (alive) setVoices(result) }).catch(() => {}) }
    const readyListener = onDeviceVoicesReady(refresh)
    void readyListener.then(() => { if (alive) refresh() }).catch(refresh)
    const listener = NativeApp.addListener('appStateChange', ({ isActive }) => { if (isActive) refresh() })
    return () => {
      alive = false
      void readyListener.then(handle => handle.remove()).catch(() => {})
      void listener.then(handle => handle.remove()).catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (!native) return
    const listener = NativeApp.addListener('backButton', () => back.current())
    return () => { void listener.then(handle => handle.remove()) }
  }, [])
  const sessionOpen = !!active && !parked
  useEffect(() => {
    if (sessionOpen || !journeyOpen) window.scrollTo(0, 0)
  }, [page, active, parked, journeyOpen, sessionOpen])

  function changePage(next: Page) {
    if (next === page) return
    tap(settings.haptics)
    playTap(settings.sound !== false)
    setDirection(tabs.findIndex(tab => tab.id === next) > tabs.findIndex(tab => tab.id === page) ? 1 : -1)
    setPage(next)
  }
  back.current = () => {
    if (replace) setReplace(null)
    else if (config) closePicker()
    else if (active && !parked && sessionBack.current) sessionBack.current()
    else if (journeyOpen && journeyBack.current) journeyBack.current()
    else if (settingsBack.current) settingsBack.current()
    else if (needsName || intro) return
    else if (page !== 'home') changePage('home')
    else void NativeApp.minimizeApp()
  }
  function changeSettings(patch: Partial<Preferences>) {
    const updated = { ...settings, ...patch }
    const practiceKeys = ['minutes', 'voice', 'rate', 'subtitles', 'auto', 'accent'] as const
    if (practiceKeys.some(key => key in patch)) {
      for (const mode of Object.keys(lastConfigs.current) as Mode[]) {
        const previous = lastConfigs.current[mode]
        if (!previous) continue
        lastConfigs.current[mode] = {
          ...previous, minutes: patch.minutes ?? previous.minutes, voice: patch.voice ?? previous.voice,
          rate: patch.rate ?? previous.rate, accent: patch.accent ?? previous.accent, subtitles: patch.subtitles ?? previous.subtitles, auto: patch.auto ?? previous.auto,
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
      difficulty: last?.difficulty ?? (mode === 'shadowing' ? 'intermediate' : 'beginner'), length: last?.length ?? 'any',
      count: last?.count ?? (mode === 'interview' ? 2 : 8),
      minutes: last?.minutes ?? settings.minutes, approach: last?.approach ?? 'guided',
      voice: last?.voice ?? settings.voice, accent: last?.accent ?? settings.accent, rate: last?.rate ?? settings.rate,
      subtitles: last?.subtitles ?? settings.subtitles, auto: last?.auto ?? settings.auto,
      durationMode: last?.durationMode ?? 'time', refillWithAI: last?.refillWithAI, narrate: last?.narrate ?? mode === 'interview',
      replay: last?.replay ?? true, area: topic ? '' : last?.area, patterns: last?.patterns,
      minWords: last?.minWords, maxWords: last?.maxWords,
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
      ? { ...next, topic: lastConfigs.current[next.mode]?.topic ?? 'any', customTopic: undefined, revision: undefined }
      : { ...next, customTopic: undefined, revision: undefined }
    lastMode.current = next.mode
    lastConfigs.current = { ...lastConfigs.current, [next.mode]: savedConfig }
    void Promise.all([save('lastMode', next.mode), save('configurations', lastConfigs.current)])
      .catch(() => setMessage('Your practice choices couldn’t be saved.'))
    setActive({ id, config: next, items: selected })
    setParked(false)
    closePicker()
  }
  function beginFocusedReview(previous: SessionConfig, items: LessonItem[]) {
    if (!items.length) return
    setActive({
      id: crypto.randomUUID(), items, focusedReview: true,
      config: { ...previous, mode: 'shadowing', approach: 'guided', durationMode: 'count',
        count: items.length, auto: true, refillWithAI: false },
    })
    setParked(false)
  }
  const updateJourney = useCallback((updated: JourneyProgress) => {
    if (journeyRef.current === updated) return
    journeyRef.current = updated
    setJourney(updated)
    void save(journeyKey.current, updated).catch(() => setMessage('Journey progress couldn’t be saved on this device.'))
  }, [])
  const selectChapter = useCallback((chapter: string) => {
    const current = journeyRef.current
    if (current.selectedChapter !== chapter) updateJourney({ ...current, selectedChapter: chapter })
  }, [updateJourney])
  const saveJourneyScroll = useCallback((chapter: string, y: number) => {
    const current = journeyRef.current
    if (y !== (current.scroll[chapter] ?? 0)) updateJourney({ ...current, scroll: { ...current.scroll, [chapter]: y } })
  }, [updateJourney])
  function openJourney() {
    tap(settings.haptics)
    setChapterPicker(false)
    setJourneyEntry(!journeyVisited.current)
    journeyVisited.current = true
    setJourneyOpen(true)
  }
  const closeJourney = useCallback(() => setJourneyOpen(false), [])
  function beginJourney(level: JourneyLevel, challenge = false) {
    const current = journeyRef.current
    const items: LessonItem[] = challenge
      ? [{ id: `${level.id}-challenge`, text: level.speakingChallenge, topic: chapterFor(level).id, mode: 'free',
        difficulty: 'intermediate', hint: `You can start with “${level.expressions[0]}” if it fits your answer.` }]
      : journeyItems(level, current.sentences[level.id] ?? [])
    if (!challenge) updateJourney({ ...current, selectedChapter: chapterFor(level).id, lastLevel: level.id })
    tap(settings.haptics)
    setJourneyOpen(true)
    setJourneyEntry(false)
    setChapterPicker(false)
    setActive({
      id: crypto.randomUUID(), items, journey: { level, challenge },
      config: {
        mode: challenge ? 'free' : 'shadowing', approach: 'guided', topic: chapterFor(level).id,
        difficulty: 'any', length: 'any', count: items.length, minutes: challenge ? .75 : settings.minutes,
        voice: settings.voice, accent: settings.accent, rate: settings.rate, subtitles: settings.subtitles,
        auto: true, replay: true, narrate: false,
      },
    })
    setParked(false)
  }
  function startJourney(level: JourneyLevel, challenge = false) {
    if (active && parked) { setReplace({ level, challenge }); return }
    beginJourney(level, challenge)
  }
  function acceptJourney(id: string) {
    if (!active?.journey || active.journey.challenge) return
    const { level } = active.journey
    const before = journeyRef.current
    const updated = acceptJourneySentence(before, level, id)
    if (updated === before) return
    updateJourney(updated)
    if (levelCount(updated, level) === 10 && chapterFor(level).levels.every(entry => levelCount(updated, entry) === 10)) setMilestone(active.id)
  }
  async function generateDaily(next: SessionConfig, signal: AbortSignal): Promise<Sentence[]> {
    const { generateLesson } = await import('./services/coach')
    const difficulty = next.difficulty === 'any' ? 'intermediate' : next.difficulty
    const topic = topics.find(entry => entry.id === next.topic)?.name ?? 'Everyday conversations'
    const generated = await generateLesson(settings.coach, {
      mode: 'shadowing', topic, difficulty, count: 8, length: next.length,
      minWords: next.minWords, maxWords: next.maxWords,
    }, signal)
    signal.throwIfAborted()
    const comparison = [
      ...generatedHistory.current,
      ...[...sentences, ...prompts, ...cachedSentences.current].map(item => sentenceFingerprint(item.text)),
      ...journeyLevels.flatMap(level => level.sentences.map(item => sentenceFingerprint(item.text))),
    ]
    const fresh: Sentence[] = []
    for (const item of generated) {
      const fingerprint = sentenceFingerprint(item.text)
      const id = `ai-${fingerprint.id}`
      if (seenRef.current.has(id) || comparison.some(previous => similarFingerprint(previous, fingerprint))) continue
      comparison.push(fingerprint)
      const wordCount = words(item.text).length
      fresh.push({
        id, text: item.text, topic: next.topic, difficulty, wordCount,
        length: sentenceLength(wordCount), tags: ['daily-practice'], source: 'ai',
      })
    }
    if (!fresh.length) throw new Error('The AI batch was too similar to the library. Choose another topic or try again later.')
    const cached = [...cachedSentences.current, ...fresh]
    try { await save(dailyKey.current, cached) } catch { throw new Error('Fresh sentences could not be saved on this device.') }
    cachedSentences.current = cached
    return fresh
  }
  async function start(next: SessionConfig) {
    if (generation.current) return
    setLessonError('')
    const id = crypto.randomUUID()
    const unlimited = next.mode === 'shadowing' && next.topic !== 'custom' && next.durationMode === 'unlimited'
    if (unlimited) next = { ...next, auto: true, revision: false }
    const count = next.mode === 'free' ? 1 : next.mode === 'shadowing' && next.durationMode === 'time' ? next.minutes * 2 : next.count
    if (next.topic !== 'custom') {
      const selected = selectItems(next, unlimited ? Infinity : Math.min(40, count), id, seenRef.current, cachedSentences.current)
      if (selected.length) {
        begin(next, id, selected)
        return
      }
      setConfig(next)
      if (!unlimited || !next.refillWithAI || !settings.coach.endpoint || !settings.coach.token) {
        setLessonError(availableItems(next, cachedSentences.current).length
          ? 'You’ve seen every exercise in this selection. Choose another topic, a custom lesson, or an explicit revision round.'
          : 'This selection has no exercises. Try another topic or sentence length at the same level.')
        return
      }
      const controller = new AbortController()
      generation.current = controller
      setGenerating(true)
      try {
        const fresh = await generateDaily(next, controller.signal)
        if (generation.current === controller) begin(next, id, fresh)
      } catch (failure) {
        if (generation.current === controller) setLessonError(failure instanceof Error && !(failure instanceof TypeError)
          ? failure.message : 'Fresh sentences aren’t available. Choose another topic to keep practising.')
      } finally {
        if (generation.current === controller) { generation.current = null; setGenerating(false) }
      }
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
        minWords: next.mode === 'shadowing' ? next.minWords : undefined, maxWords: next.mode === 'shadowing' ? next.maxWords : undefined,
      }, controller.signal)
      if (generation.current !== controller) return
      const difficulty = next.difficulty
      const comparison = [...generatedHistory.current, ...(next.mode === 'shadowing' ? [...sentences, ...cachedSentences.current, ...journeyLevels.flatMap(level => level.sentences)] : prompts).map(item => sentenceFingerprint(item.text))]
      const fresh = generated.filter(item => !comparison.some(previous => similarFingerprint(previous, sentenceFingerprint(item.text))))
      if (!fresh.length) throw new Error('That generated lesson was too similar to previous or curated material. Try a more specific topic.')
      if (fresh.length < generated.length) setMessage('Similar exercises were left out of this custom lesson.')
      const selected: LessonItem[] = fresh.map<LessonItem>((item) => {
        const exercise = { id: `ai-${sentenceFingerprint(item.text).id}`, topic: 'custom', text: item.text, difficulty }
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
  const presented = useCallback((item: LessonItem) => {
    if (seenRef.current.has(item.id) || !historyKey.current) return
    const updated = new Set(seenRef.current).add(item.id)
    seenRef.current = updated
    setSeen(updated)
    if (item.id.startsWith('ai-')) generatedHistory.current.push(sentenceFingerprint(item.text))
    void save(historyKey.current, { ids: [...updated], generated: generatedHistory.current })
      .catch(() => setMessage('Lesson coverage couldn’t be saved on this device.'))
  }, [])
  const closeSession = useCallback(() => { setActive(null); setParked(false) }, [])
  const complete = useCallback((entry: Aggregate) => {
    const updated = [entry, ...entriesRef.current.filter(previous => previous.id !== entry.id)]
    entriesRef.current = updated
    setEntries(updated)
    void save('progress', updated).catch(() => setMessage('This session couldn’t be saved on this device.'))
  }, [])
  async function clear() {
    await save('progress', [])
    await save(journeyKey.current, emptyJourney)
    if (active?.journey) closeSession()
    journeyRef.current = emptyJourney
    setJourney(emptyJourney)
    entriesRef.current = []
    setEntries([])
  }
  function park() {
    setParked(true)
    setJourneyOpen(false)
    changePage('home')
  }
  function resume() {
    if (active?.journey) setJourneyOpen(true)
    setParked(false)
  }
  const nextJourney = active?.journey ? suggestedLevel(journey, active.journey.level.id) : undefined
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
        <main id="main" tabIndex={-1} className={sessionOpen || journeyOpen ? 'session-main' : ''}>
          {active && <Session key={active.id} {...active} settings={settings} voices={voices} parked={parked}
            onPark={park} onClose={closeSession} setBack={setSessionBack} onComplete={complete} onPresented={presented}
            onRefill={active.config.durationMode === 'unlimited' && active.config.refillWithAI && settings.coach.endpoint && settings.coach.token
              ? signal => generateDaily(active.config, signal) : undefined}
            journey={active.journey ? {
              ...active.journey, completed: levelCount(journey, active.journey.level),
              milestone: milestone === active.id, nextNumber: nextJourney?.number, onAccepted: acceptJourney,
              onChallenge: () => { if (active.journey) beginJourney(active.journey.level, true) },
              onChapters: () => { setChapterPicker(true); closeSession() },
            } : undefined}
            onFocusPractice={items => beginFocusedReview(active.config, items)}
            onAgain={() => {
              if (active.focusedReview) beginFocusedReview(active.config, active.items)
              else if (active.journey) beginJourney(active.journey.level, active.journey.challenge)
              else if (active.config.durationMode === 'unlimited') void start(active.config)
              else begin(active.config, crypto.randomUUID(), active.items)
            }}
            onNew={() => {
              if (!active.journey) void start(active.config)
              else if (nextJourney) beginJourney(nextJourney)
              else closeSession()
            }} />}
          {!sessionOpen && journeyOpen && <Journey progress={journey} animateEntry={journeyEntry} reduced={settings.reduced} showChapters={chapterPicker}
            british={settings.voice === 'kokoro:gb' || (!settings.voice && settings.accent === 'gb')}
            onClose={closeJourney} onChapter={selectChapter} onScroll={saveJourneyScroll} onStart={startJourney} setBack={setJourneyBack} />}
          {!sessionOpen && !journeyOpen && <ScreenMotion name={page} direction={direction}>
            {page === 'home' && <Home settings={settings} entries={entries} resume={hasResume} onResume={resume} onStart={() => void start(configuration(lastMode.current))}
              onChange={() => open(lastMode.current)} onMode={open} journey={journey} onJourney={openJourney} />}
            {page === 'practice' && <Practice onMode={open} resume={hasResume} onResume={resume} journey={journey} onJourney={openJourney} />}
            {page === 'progress' && <Progress entries={entries} goal={settings.goal} seen={seen} onPractice={() => changePage('practice')} />}
            {page === 'settings' && <Settings settings={settings} onChange={changeSettings} voices={voices} onClear={clear} onBackDialog={setSettingsBack} />}
          </ScreenMotion>}
        </main>
        {!sessionOpen && !journeyOpen && <m.nav layoutRoot className="bottom-nav" aria-label="Main navigation">{tabs.map(({ id, label, icon: Icon }) =>
          <button key={id} type="button" aria-current={id === page ? 'page' : undefined} onClick={() => changePage(id)}>
            <span className="nav-icon">{id === page && <m.span className="nav-thumb" layoutId="main-navigation-selection" transition={selectionGlide} aria-hidden />}<Icon size={22} strokeWidth={id === page ? 2.3 : 1.75} aria-hidden /></span><span>{label}</span>
          </button>)}</m.nav>}
        {config && <Configure config={config} setConfig={patch => {
          if (generation.current) return
          setLessonError('')
          setConfig(current => current ? { ...current, ...patch } : null)
        }} voices={voices} seen={seen} cached={cachedSentences.current} aiReady={!!(settings.coach.endpoint && settings.coach.token)} busy={generating}
          error={lessonError} onClose={closePicker} onStart={() => void start(config)} />}
        {replace && <Sheet title="Start a new practice?" onClose={() => setReplace(null)}>
          <p className="sheet-note">Starting a new practice discards the unfinished session currently in memory.</p>
          <div className="dialog-actions"><Button className="secondary" onClick={() => setReplace(null)}>Cancel</Button>
            <Button className="primary" onClick={() => {
              closeSession()
              setReplace(null)
              if ('level' in replace) beginJourney(replace.level, replace.challenge)
              else setConfig(configuration(replace.mode, replace.topic))
            }}>New practice</Button></div>
        </Sheet>}
        </>}
        {message && <div className="toast" role="status">{message}<Button onClick={() => setMessage('')}>Dismiss</Button></div>}
      </div>
    </MotionConfig>
  </LazyMotion>
}
