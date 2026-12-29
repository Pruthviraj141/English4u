import { Capacitor } from '@capacitor/core'
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { CapacitorAudioRecorder } from '@capgo/capacitor-audio-recorder'
import { Filesystem } from '@capacitor/filesystem'
import type { Settings } from './storage'

export const native = Capacitor.getPlatform() === 'android'
export async function getVoices() {
  if (!native) return []
  const { voices } = await TextToSpeech.getSupportedVoices()
  return voices.map((voice, index) => ({ ...voice, index })).filter(voice => /^en([-_]|$)/i.test(voice.lang))
}
export type Voice = Awaited<ReturnType<typeof getVoices>>[number]
let cancelVoice: (() => void) | undefined
function speakNative(text: string, voices: Voice[], key: string, rate: number, accent: string, onPlayback?: () => void) {
  if (!native) return Promise.reject(new Error('Narration is available in the Android app.'))
  const voice = voices.find(item => item.voiceURI === key) ?? voices.find(item => item.localService && item.lang.replace('_', '-').toLowerCase() === `en-${accent}`) ?? voices.find(item => item.localService)
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(deadline)
      if (cancelVoice === cancel) cancelVoice = undefined
      if (error) reject(error)
      else resolve()
    }
    const cancel = () => finish(new Error('Narration stopped.'))
    const deadline = setTimeout(() => {
      void TextToSpeech.stop().catch(() => {})
      finish(new Error('Narration did not finish. Try another system voice.'))
    }, 45000)
    cancelVoice?.()
    cancelVoice = cancel
    onPlayback?.()
    void TextToSpeech.speak({ text, lang: voice?.lang ?? 'en-US', voice: voice?.index, rate })
      .then(() => finish(), error => finish(error))
  })
}
type Accent = NonNullable<Settings['accent']>
type Narration = {
  accent?: Accent; coach?: Settings['coach']; journey?: boolean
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
    audio.addEventListener('error', failed, { once: true })
    void audio.play().catch(failed)
  })
}

export async function say(text: string, voices: Voice[], key: string, rate: number, options: Narration = {}) {
  const previous = active
  previous?.abort()
  const controller = new AbortController()
  active = controller
  const { signal } = controller
  const speed = Math.max(1, Math.min(2, rate || 1))
  const accent = getAccent(key, options.accent)
  try {
    if (previous && cancelVoice) {
      cancelVoice()
      await TextToSpeech.stop().catch(() => {})
    }
    const automatic = !voices.some(voice => voice.voiceURI === key)
    if (automatic && accent !== 'in') {
      const attempts = options.journey && accent === 'gb' ? ['gb', 'us'] as const : [accent]
      for (const pack of attempts) {
        if (signal.aborted) break
        const url = await bundled(text, pack)
        if (url && !signal.aborted) {
          try { await playClip(url, speed, signal, options); return } catch { /* Continue with the next narration source. */ }
        }
      }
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
        } catch { /* A cloud failure never blocks offline narration. */ }
      }
    }
    if (signal.aborted) throw new Error('Narration stopped.')
    await speakNative(text, voices, key, speed, accent, options.onPlayback)
  } finally {
    if (active === controller) active = undefined
  }
}
export function stopVoice() {
  active?.abort()
  active = undefined
  cancelVoice?.()
  return native ? TextToSpeech.stop() : Promise.resolve()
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
