import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { CapacitorAudioRecorder } from '@capgo/capacitor-audio-recorder'
import { Filesystem } from '@capacitor/filesystem'
import type { Settings } from './storage'

export const native = Capacitor.getPlatform() === 'android'
export type Voice = { voiceURI: string; lang: string }
const DeviceNarrator = registerPlugin<{
  getVoices(): Promise<{ voices: Voice[]; ready: boolean }>
  speak(options: { id: string; voiceId: string; text: string; rate: number }): Promise<void>
  stop(options: { id: string }): Promise<void>
  addListener(event: 'started', listener: (event: { id: string }) => void): Promise<PluginListenerHandle>
  addListener(event: 'engineReady', listener: () => void): Promise<PluginListenerHandle>
}>('DeviceNarrator')

export const voicePreviewText = 'Can we look at the first example together after class?'

export async function getVoices(): Promise<Voice[]> {
  if (!native) return []
  const result = await DeviceNarrator.getVoices()
  if (!result.ready) throw new Error('Android is still loading voices.')
  return result.voices
}

export const onDeviceVoicesReady = (refresh: () => void) => DeviceNarrator.addListener('engineReady', refresh)

export class NarrationInterrupted extends Error {
  constructor() { super('Narration was interrupted. Tap Resume to hear the example again.') }
}

let nativeStop = Promise.resolve()
function narratorStopped() { return new Error('Narration stopped.') }

async function speakNative(text: string, voice: Voice, rate: number, signal: AbortSignal, { onPlayback, onMediaPlaying }: Narration) {
  const id = crypto.randomUUID()
  let settled = false
  let started = false
  const listener = await DeviceNarrator.addListener('started', event => {
    if (event.id !== id || settled || signal.aborted) return
    started = true
    onMediaPlaying?.(true)
    onPlayback?.()
  })
  let deadline: ReturnType<typeof setTimeout> | undefined
  let abort: (() => void) | undefined
  try {
    if (signal.aborted) throw narratorStopped()
    const interrupted = new Promise<never>((_, reject) => {
      const stop = (error: Error) => {
        nativeStop = DeviceNarrator.stop({ id }).catch(() => {})
        reject(error)
      }
      abort = () => stop(narratorStopped())
      signal.addEventListener('abort', abort, { once: true })
      deadline = setTimeout(() => stop(new Error('Android narration did not finish.')), 45000)
    })
    await Promise.race([DeviceNarrator.speak({ id, voiceId: voice.voiceURI, text, rate }), interrupted])
  } catch (failure) {
    const code = failure && typeof failure === 'object' && 'code' in failure ? failure.code : undefined
    if (code === 'NARRATION_INTERRUPTED' || (started && !signal.aborted)) {
      throw new NarrationInterrupted()
    }
    throw failure
  } finally {
    settled = true
    if (started) onMediaPlaying?.(false)
    clearTimeout(deadline)
    if (abort) signal.removeEventListener('abort', abort)
    void listener.remove().catch(() => {})
  }
}

type Accent = NonNullable<Settings['accent']>
type Narration = {
  accent?: Accent; coach?: Settings['coach']; journey?: boolean; preview?: boolean
  onPlayback?: () => void
  onMediaPlaying?: (playing: boolean) => void
  onMediaProgress?: (progress: number) => void
}
export const studioVoices = [
  { key: 'kokoro:us', label: 'Kokoro · American English' },
  { key: 'kokoro:gb', label: 'Kokoro · British English' },
] as const
export type StudioVoice = (typeof studioVoices)[number]
let availableStudio: Promise<StudioVoice[]> | undefined
export function getAvailableStudioVoices(): Promise<StudioVoice[]> {
  if (!availableStudio) {
    availableStudio = Promise.all(studioVoices.map(async voice => {
      const accent = voice.key.split(':')[1]
      try {
        const res = await fetch(new URL(`narration/${accent}/index.json`, document.baseURI))
        if (!res.ok) return null
        const data = await res.json() as Record<string, string>
        return Object.keys(data).length > 0 ? voice : null
      } catch {
        return null
      }
    })).then(list => list.filter((voice): voice is StudioVoice => voice !== null))
  }
  return availableStudio
}
export function selectedVoice(key: string, voices: Voice[], available: readonly StudioVoice[] = studioVoices) {
  return available.some(voice => voice.key === key) || voices.some(voice => voice.voiceURI === key) ? key : ''
}
function getAccent(key: string, accent?: Accent) {
  if (key === 'kokoro:us') return 'us'
  if (key === 'kokoro:gb') return 'gb'
  return accent && accent !== 'auto' ? accent : 'us'
}
const indexes = new Map<string, Promise<Record<string, string>>>()
let active: AbortController | undefined
const warming = new Map<string, HTMLAudioElement>()

async function bundled(text: string, accent: 'us' | 'gb') {
  const base = new URL(`narration/${accent}/`, document.baseURI)
  let index = indexes.get(accent)
  if (!index) {
    index = fetch(new URL('index.json', base)).then(async response => response.ok ? await response.json() as Record<string, string> : {}).catch(() => ({}))
    indexes.set(accent, index)
  }
  const filename = (await index)[text]
  return typeof filename === 'string' && /^[a-f0-9]{24}\.mp3$/.test(filename) ? new URL(filename, base).href : ''
}
export async function hasBritishNarration(texts: readonly string[]) {
  const clips = await Promise.all(texts.map(text => bundled(text, 'gb')))
  return clips.every(Boolean)
}
export function cancelPreload() {
  for (const audio of warming.values()) {
    audio.removeAttribute('src')
    audio.load()
  }
  warming.clear()
}
export async function preloadNarration(text: string, key: string, accent: Accent | undefined, signal: AbortSignal, journey = false) {
  if (key && !key.startsWith('kokoro:')) return
  const chosen = getAccent(key, accent)
  if (chosen === 'in') return
  const url = await bundled(text, chosen) || (journey && chosen === 'gb' ? await bundled(text, 'us') : '')
  if (!url || signal.aborted || warming.has(url)) return
  if (journey) cancelPreload()
  else if (warming.size >= 2) {
    const oldest = warming.entries().next().value
    if (oldest) {
      oldest[1].removeAttribute('src')
      oldest[1].load()
      warming.delete(oldest[0])
    }
  }
  const player = new Audio()
  player.preload = 'auto'
  player.src = url
  warming.set(url, player)
}

function playClip(source: string, rate: number, signal: AbortSignal, { onPlayback, onMediaPlaying, onMediaProgress }: Narration) {
  if (signal.aborted) return Promise.reject(new Error('Narration stopped.'))
  const audio = warming.get(source) ?? new Audio(source)
  warming.delete(source)
  // Preserve natural voice pitch across 1.00x–2.00x playback speeds.
  audio.preservesPitch = true
  ;(audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true
  audio.playbackRate = rate
  return new Promise<void>((resolve, reject) => {
    let settled = false
    let started = false
    const playing = () => {
      if (!started) { started = true; onPlayback?.() }
      onMediaPlaying?.(true)
    }
    const waiting = () => onMediaPlaying?.(false)
    const progress = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) onMediaProgress?.(audio.currentTime / audio.duration)
    }
    const ended = () => finish()
    const paused = () => {
      if (!audio.ended) finish(new NarrationInterrupted())
    }
    const failed = () => finish(new Error('Narration could not play.'))
    const stopped = () => finish(new Error('Narration stopped.'))
    const timeout = setTimeout(failed, 45000)
    function finish(error?: Error) {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      audio.removeEventListener('playing', playing)
      audio.removeEventListener('waiting', waiting)
      audio.removeEventListener('timeupdate', progress)
      audio.removeEventListener('ended', ended)
      audio.removeEventListener('pause', paused)
      audio.removeEventListener('error', failed)
      signal.removeEventListener('abort', stopped)
      waiting()
      audio.pause()
      if (error) reject(error)
      else resolve()
      // Defer heavy media teardown so audio-to-mic handoff happens immediately.
      setTimeout(() => {
        audio.removeAttribute('src')
        audio.load()
      }, 0)
    }
    signal.addEventListener('abort', stopped, { once: true })
    audio.addEventListener('playing', playing)
    audio.addEventListener('waiting', waiting)
    if (onMediaProgress) audio.addEventListener('timeupdate', progress)
    audio.addEventListener('ended', ended, { once: true })
    audio.addEventListener('pause', paused)
    audio.addEventListener('error', failed, { once: true })
    void audio.play().catch(failed)
  })
}

export async function say(text: string, voices: Voice[], key: string, rate: number, options: Narration = {}) {
  active?.abort()
  const controller = new AbortController()
  active = controller
  const { signal } = controller
  const speed = Math.max(1, Math.min(2, rate || 1))
  const accent = getAccent(key, options.accent)
  const chosen = voices.find(voice => voice.voiceURI === key)
  const localAccent = voices.find(voice => voice.lang.replace('_', '-').toLowerCase() === `en-${accent}`)
  const requestedLocal = chosen ?? (accent === 'in' ? localAccent : undefined)
  try {
    await nativeStop
    if (signal.aborted) throw narratorStopped()
    if (requestedLocal) {
      try {
        await speakNative(text, requestedLocal, speed, signal, options)
        return
      } catch (failure) {
        if (signal.aborted || options.preview || failure instanceof NarrationInterrupted) throw failure
        await nativeStop
      }
    } else if (options.preview && ((key && !key.startsWith('kokoro:')) || accent === 'in')) {
      throw new Error('This offline Android voice is unavailable.')
    }

    const attempts = accent === 'in' ? ['us'] as const
      : options.journey && accent === 'gb' && !options.preview ? ['gb', 'us'] as const : [accent]
    for (const pack of attempts) {
      if (signal.aborted) throw narratorStopped()
      const url = await bundled(text, pack)
      if (url) {
        try { await playClip(url, speed, signal, options); return }
        catch (failure) { if (signal.aborted || options.preview || failure instanceof NarrationInterrupted) throw failure }
      }
    }
    if (options.preview) throw new Error('The bundled sample is unavailable.')
    if (!options.journey && accent === 'us' && !signal.aborted) {
      try {
        const { orpheusClips } = await import('./voice-cache')
        const clips = await orpheusClips(text, options.coach, signal)
        if (clips.length) {
          for (const audio of clips) {
            const source = URL.createObjectURL(audio)
            try { await playClip(source, speed, signal, options) } finally { URL.revokeObjectURL(source) }
          }
          return
        }
      } catch (failure) {
        if (failure instanceof NarrationInterrupted) throw failure
      }
    }
    if (signal.aborted) throw narratorStopped()
    const installed = await getVoices().catch(() => voices)
    if (signal.aborted) throw narratorStopped()
    const alternatives = installed.filter(voice => voice.voiceURI !== requestedLocal?.voiceURI)
    const fallback = alternatives.find(voice => voice.lang.toLowerCase() === `en-${accent}`) ?? alternatives[0]
    if (!fallback) throw new Error('This example needs an installed offline English voice. Open Android text-to-speech settings to install one.')
    await speakNative(text, fallback, speed, signal, options)
  } finally {
    if (active === controller) active = undefined
  }
}
export function stopVoice() {
  active?.abort()
  active = undefined
  return nativeStop
}

export async function prepareRecording() {
  if (!native) throw new Error('Recording is available in the Android app.')
  let { recordAudio } = await CapacitorAudioRecorder.checkPermissions()
  if (recordAudio === 'prompt' || recordAudio === 'prompt-with-rationale') {
    ;({ recordAudio } = await CapacitorAudioRecorder.requestPermissions())
  }
  if (recordAudio !== 'granted') throw new Error('Allow microphone access in Android app settings to record your voice.')
}
export const beginRecording = (compact = false) => CapacitorAudioRecorder.startRecording(compact ? { bitRate: 64000 } : undefined)

export const recordingLevel = () => CapacitorAudioRecorder.getCurrentAmplitude()

export async function endRecording() {
  const { uri, duration } = await CapacitorAudioRecorder.stopRecording()
  if (!uri) throw new Error('Your recording could not be saved. Try again.')
  try {
    const response = await fetch(Capacitor.convertFileSrc(uri))
    if (!response.ok) throw new Error('Your recording could not be opened. Try again.')
    return { blob: await response.blob(), seconds: (duration ?? 0) / 1000 }
  } finally {
    await Filesystem.deleteFile({ path: uri }).catch(() => {})
  }
}
export const cancelRecording = () => native ? CapacitorAudioRecorder.cancelRecording() : Promise.resolve()
export async function clearInterruptedRecordings() {
  if (!native) return
  const { Directory } = await import('@capacitor/filesystem')
  await Filesystem.rmdir({ path: 'capacitor-audio-recorder', directory: Directory.Cache, recursive: true }).catch(() => {})
}
