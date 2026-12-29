type CaptureEvent = 'armRequested' | 'armed' | 'prewarmEnded' | 'gateRequested' | 'gateOpened'
  | 'captureAccepted' | 'recognizerReady' | 'firstPartial' | 'lastContent' | 'providerFinal'
  | 'finalTranscript' | 'partialUsed' | 'drainRequested' | 'recognizerStopped'
export type CaptureTiming = (event: CaptureEvent, nativeMs?: number) => void
type VoiceEvent = CaptureEvent | 'audioStarted' | 'audioEnded' | 'nextAudioStarted' | 'bufferingAvailable'
interface TimingPoint { event: VoiceEvent; appMs: number; nativeMs?: number }
interface TimingTurn { route: 'buffered' | 'on-device' | 'system' | 'alternate'; events: TimingPoint[] }

const recent: TimingTurn[] = []
const MAX_TURNS = 10
const MAX_EVENTS = 45

export function beginVoiceTiming(now = performance.now()) {
  const previous = recent.at(-1)
  const current: TimingTurn = { route: 'alternate', events: [] }
  recent.push(current)
  if (recent.length > MAX_TURNS) recent.shift()
  const mark = (event: VoiceEvent, nativeMs?: number) => {
    const appMs = Math.round(performance.now() - now)
    const point = { event, appMs, ...(nativeMs === undefined ? {} : { nativeMs }) }
    if (event === 'lastContent') {
      const prior = current.events.findIndex(item => item.event === event)
      if (prior !== -1) current.events.splice(prior, 1)
    }
    if (current.events.length < MAX_EVENTS) current.events.push(point)
    if (event === 'audioStarted' && previous?.events.length && previous.events.length < MAX_EVENTS) {
      const previousStart = starts.get(previous)
      if (previousStart !== undefined && !previous.events.some(item => item.event === 'nextAudioStarted')) {
        previous.events.push({ event: 'nextAudioStarted', appMs: Math.round(performance.now() - previousStart) })
      }
    }
  }
  starts.set(current, now)
  return { mark, route(value: TimingTurn['route']) { current.route = value } }
}
const starts = new WeakMap<TimingTurn, number>()

// Diagnostics stay in memory and can be viewed locally. They contain no text, PCM, or profile data.
export function voiceTimingSnapshot() {
  return recent.map(turn => ({
    route: turn.route,
    events: turn.events.map(point => ({ ...point })),
  }))
}
