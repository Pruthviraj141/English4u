import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, BookOpen, BriefcaseBusiness, Check, ChevronDown, Clock3, Code2, Compass, GraduationCap, HeartHandshake, House, Map, MessageCircle, MessagesSquare, Mic, Sparkles } from 'lucide-react'
import { m, useInView, useReducedMotion } from 'motion/react'
import { FlyingSky, Illustration, mascotLabel, mascotTier } from '../../components/Illustration'
import { Button, IconButton, Sheet, spring } from '../../components/ui'
import { chapterFor, chapters, type JourneyLevel } from '../../data/journey'
import { hasBritishNarration } from '../../services/audio'
import { LessonNotes } from './LessonNotes'
import { completedCount, levelCount, suggestedLevel, type JourneyProgress } from './progress'
import './journey.css'

const chapterIcons = [House, MessagesSquare, HeartHandshake, GraduationCap, Compass, MessageCircle, BriefcaseBusiness, Code2, Mic, Sparkles]
type LevelAction = (level: JourneyLevel, challenge?: boolean) => void

function JourneyMeter({ value, max }: { value: number; max: number }) {
  return <div className="journey-meter" role="progressbar" aria-label={max === 100 ? 'Journey levels completed' : 'Chapter levels completed'} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
    <m.span initial={false} animate={{ scaleX: value / max }} transition={spring} />
  </div>
}

export function JourneyCard({ progress, onOpen, className = '', style }: {
  progress: JourneyProgress; onOpen: () => void; className?: string; style?: React.CSSProperties
}) {
  const card = useRef<HTMLButtonElement>(null)
  const visible = useInView(card, { amount: .15 })
  const completed = completedCount(progress)
  const tier = mascotTier(completed)
  const suggested = suggestedLevel(progress)
  const started = !!progress.lastLevel
  return <m.button ref={card} className={`journey-promo${className ? ` ${className}` : ''}`} style={style} type="button" onClick={onOpen} whileTap={{ scale: .98 }} transition={spring}>
    <FlyingSky variant="journey" active={visible} />
    <span className="journey-promo-copy">
      <span className="journey-promo-label"><Map size={16} aria-hidden /> 100-level course</span>
      <strong>Fluency Journey</strong>
      <span className="journey-promo-description">{!suggested ? 'Every chapter complete' : started
        ? `${chapterFor(suggested).title} · Level ${suggested.number}`
        : 'Everyday conversations to confident interviews'}</span>
      <span className="journey-promo-action">{!suggested ? 'Revisit your journey' : started ? 'Continue your journey' : 'Start your journey'} <ArrowRight size={17} aria-hidden /></span>
    </span>
    <span className="journey-promo-art" aria-hidden>
      <Illustration expression={completed === 100 ? 'celebrate' : 'speak'} tier={tier} float />
      <span className="character-tier">{mascotLabel(tier)}</span>
    </span>
    <span className="journey-promo-progress"><span aria-hidden><m.i initial={false} animate={{ scaleX: completed / 100 }} transition={spring} /></span>{completed}/100 levels</span>
  </m.button>
}

export function Journey({ progress, animateEntry, reduced, showChapters, british, onClose, onChapter, onScroll, onStart, setBack }: {
  progress: JourneyProgress
  animateEntry: boolean
  reduced: boolean
  showChapters: boolean
  british: boolean
  onClose: () => void
  onChapter: (chapter: string) => void
  onScroll: (chapter: string, scroll: number) => void
  onStart: LevelAction
  setBack: (handler: (() => void) | null) => void
}) {
  const [selected, setSelected] = useState<JourneyLevel | null>(null)
  const [chooser, setChooser] = useState(showChapters)
  const [limitedAudio, setLimitedAudio] = useState('')
  const [highlight, setHighlight] = useState(0)
  const reducedMotion = useReducedMotion()
  const chapterIndex = Math.max(0, chapters.findIndex(chapter => chapter.id === progress.selectedChapter))
  const chapter = chapters[chapterIndex]
  const Icon = chapterIcons[chapterIndex]
  const heading = useRef<HTMLHeadingElement>(null)
  const banner = useRef<HTMLDivElement>(null)
  const bannerVisible = useInView(banner, { amount: .15 })
  const scroll = useRef(progress.scroll)
  scroll.current = progress.scroll
  const hasEntered = useRef(false)
  const chapterDone = chapter.levels.filter(level => levelCount(progress, level) === 10).length
  const completed = completedCount(progress)
  const suggested = suggestedLevel(progress)
  const entrance = animateEntry && !reduced && !reducedMotion && !(progress.scroll[chapter.id] > 0)
  const selectedCount = selected ? levelCount(progress, selected) : 0

  useLayoutEffect(() => {
    if (!hasEntered.current) heading.current?.focus({ preventScroll: true })
    hasEntered.current = true
    window.scrollTo({ top: scroll.current[chapter.id] ?? 0, behavior: 'instant' })
  }, [chapter.id])
  useEffect(() => {
    let y = Math.round(window.scrollY)
    let timer: ReturnType<typeof setTimeout> | undefined
    let changed = false
    const track = () => {
      const next = Math.round(window.scrollY)
      if (next === y) return
      y = next
      changed = true
      clearTimeout(timer)
      timer = setTimeout(() => onScroll(chapter.id, y), 300)
    }
    window.addEventListener('scroll', track, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', track)
      if (changed) onScroll(chapter.id, y)
    }
  }, [chapter.id, onScroll])
  useEffect(() => {
    setBack(() => {
      if (selected) setSelected(null)
      else if (chooser) setChooser(false)
      else onClose()
    })
    return () => setBack(null)
  }, [chooser, selected, onClose, setBack])
  useEffect(() => {
    if (!highlight) return
    document.getElementById(`journey-level-${highlight}`)?.scrollIntoView({ block: 'center', behavior: 'instant' })
    setHighlight(0)
  }, [highlight])

  useEffect(() => {
    if (!british || !selected) return
    let current = true
    void hasBritishNarration(selected.sentences.map(sentence => sentence.text)).then(available => {
      if (current) setLimitedAudio(available ? '' : selected.id)
    })
    return () => { current = false }
  }, [british, selected])

  function pickChapter(id: string) {
    setChooser(false)
    onChapter(id)
  }

  function showSuggested() {
    if (!suggested) return
    onChapter(chapterFor(suggested).id)
    setHighlight(suggested.number)
    setSelected(suggested)
  }

  return <div className="journey">
    <header className="journey-top">
      <IconButton label="Back to practice options" onClick={onClose}><ArrowLeft size={23} aria-hidden /></IconButton>
      <h1 tabIndex={-1} ref={heading}>Fluency Journey</h1>
      <span className="journey-total" aria-label={`${completed} of 100 levels completed`}><Check size={15} aria-hidden /> {completed}/100</span>
    </header>
    <JourneyMeter value={completed} max={100} />
    <m.section key={chapter.id} className="journey-chapter" data-chapter={chapter.id}
      initial={entrance ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2 }}>
      <div ref={banner} className="journey-chapter-banner">
        <FlyingSky variant="journey" active={bannerVisible} />
        <div className="journey-chapter-copy">
          <p><Icon size={17} aria-hidden /> Chapter {chapterIndex + 1} of 10</p>
          <h2>{chapter.title}</h2>
          <p>{chapter.note}</p>
        </div>
        <div className="journey-banner-mascot">
          <Illustration expression={chapterDone === 10 ? 'celebrate' : chapter.id === 'interviews' ? 'interview' : 'listen'} tier={mascotTier(completed)} float reveal />
          <span className="character-tier">{mascotLabel(mascotTier(completed))}</span>
        </div>
        <div className="journey-chapter-progress">
          <JourneyMeter value={chapterDone} max={10} /><span>{chapterDone}/10 levels</span>
        </div>
      </div>
      <div className="journey-toolbar">
        <Button className="secondary" onClick={() => setChooser(true)}><BookOpen size={17} aria-hidden /> Chapters <ChevronDown size={15} aria-hidden /></Button>
        {suggested && <Button className="text-button" onClick={showSuggested}>{progress.lastLevel ? 'Continue' : 'Start level 1'} <ArrowRight size={16} aria-hidden /></Button>}
      </div>
      <ol className="journey-path" aria-label={`${chapter.title} levels`}>
        {chapter.levels.map((level, i) => {
          const done = levelCount(progress, level)
          const isSuggested = level.id === suggested?.id
          const state = done === 10 ? 'complete' : isSuggested ? 'suggested' : done > 0 ? 'partial' : 'open'
          return <m.li id={`journey-level-${level.number}`} key={level.id} className="journey-stop" data-state={state}
            initial={entrance && i < 5 ? { opacity: 0, y: 7 } : false}
            animate={{ opacity: 1, y: 0 }} transition={{ duration: .19, delay: i < 5 ? i * .045 : 0 }}>
            {i < 9 && <svg className="journey-connector" viewBox="0 0 60 100" preserveAspectRatio="none" aria-hidden="true">
              <m.path d={i % 2 === 0 ? 'M22 0 C22 50 38 50 38 100' : 'M38 0 C38 50 22 50 22 100'} vectorEffect="non-scaling-stroke"
                initial={entrance && i < 5 ? { pathLength: 0 } : false}
                animate={{ pathLength: 1 }}
                transition={{ duration: .42, ease: [.22, 1, .36, 1], delay: i < 5 ? i * .06 : 0 }} />
            </svg>}
            <m.button type="button" className="journey-node" aria-label={`Level ${level.number}, ${level.title}, ${done === 10 ? 'completed' : `${done} of 10 practised`}`}
              onClick={() => setSelected(level)} whileTap={{ scale: .98 }} transition={spring}>
              <span className="journey-node-marker" aria-hidden>{done === 10 ? <Check size={22} strokeWidth={3} /> : level.number}</span>
              <span className="journey-node-copy">
                <strong>{level.title}</strong>
                <small>{done === 10 ? 'Complete' : done > 0 ? `${done}/10 practised` : isSuggested ? 'Suggested next' : `Level ${level.number}`}</small>
              </span>
              <ArrowRight className="journey-node-arrow" size={17} aria-hidden />
            </m.button>
          </m.li>
        })}
      </ol>
      {chapters[chapterIndex + 1] && <Button className="secondary full" onClick={() => pickChapter(chapters[chapterIndex + 1].id)}>
        {chapters[chapterIndex + 1].title} <ArrowRight size={17} aria-hidden />
      </Button>}
    </m.section>
    {chooser && <Sheet title="Jump to a chapter" onClose={() => setChooser(false)}>
      <div className="journey-chapter-list">{chapters.map((entry, i) => {
        const ChapterIcon = chapterIcons[i]
        return <button type="button" key={entry.id} aria-current={entry.id === chapter.id ? 'true' : undefined} onClick={() => pickChapter(entry.id)}>
          <span className="journey-chapter-icon"><ChapterIcon size={20} aria-hidden /></span>
          <span><strong>{entry.title}</strong><small>Levels {i * 10 + 1}–{i * 10 + 10}</small></span>
          <span className="journey-chapter-count">{entry.levels.filter(level => levelCount(progress, level) === 10).length}/10</span>
        </button>
      })}</div>
    </Sheet>}
    {selected && <Sheet title={selected.title} onClose={() => setSelected(null)}>
      <div className="journey-lesson-detail">
        <p className="journey-detail-level">Level {selected.number} <span aria-hidden>·</span> <span className="journey-register">{selected.register}</span></p>
        <p>{selected.objective}</p>
        <div className="journey-detail-stats">
          <span><AudioLines size={17} aria-hidden /> 10 sentences</span>
          <span><Clock3 size={17} aria-hidden /> {selectedCount > 0 && selectedCount < 10 ? `${10 - selectedCount} remaining` : 'About 4–6 min'}</span>
        </div>
        {selectedCount > 0 && <p className="supporting">{selectedCount} of 10 sentences practised</p>}
        <Button className="primary full" onClick={() => onStart(selected)}>
          {selectedCount === 10 ? 'Practise again' : selectedCount ? 'Resume level' : 'Start level'} <ArrowRight size={17} aria-hidden />
        </Button>
        {selectedCount === 10 && <Button className="secondary full" onClick={() => onStart(selected, true)}>
          <Mic size={17} aria-hidden /> Try the speaking challenge
        </Button>}
        {british && limitedAudio === selected.id && <p className="supporting">American Kokoro plays for lines without British audio.</p>}
        <LessonNotes level={selected} />
      </div>
    </Sheet>}
  </div>
}
