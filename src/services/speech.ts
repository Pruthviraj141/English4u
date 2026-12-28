import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { native } from './audio'

const InstalledSpeech = registerPlugin<{ languages(options: { locale: string }): Promise<{ languages: string[] }> }>('InstalledSpeech')
const normalizedLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()

export async function speechStatus(locale: string) {
  if (!native) return { available: false, offline: false, permission: 'Android only', languages: [] as string[], systemLanguages: [] as string[] }
  const [{ available }, { speechRecognition }, installed, system] = await Promise.all([
    SpeechRecognition.available(),
    SpeechRecognition.checkPermissions(),
    InstalledSpeech.languages({ locale }).catch(() => ({ languages: [] as string[] })),
    SpeechRecognition.getSupportedLanguages().catch(() => ({ languages: [] as string[] })),
  ])
  const offline = installed.languages.some(language => normalizedLocale(language) === normalizedLocale(locale))
  const languages = [...new Set([...installed.languages, ...system.languages])]
  return { available, offline, permission: speechRecognition, languages, systemLanguages: system.languages }
}
export async function prepareSpeech(locale: string, allowNetwork: boolean) {
  const status = await speechStatus(locale)
  if (!status.available) throw new Error(native ? 'Android speech recognition is unavailable.' : 'Use the Android app for microphone practice.')
  if (!status.offline && !allowNetwork) throw new Error('Offline recognition is unavailable for this language. Enable system recognition in Settings or install an offline language pack.')
  if (!status.offline && status.systemLanguages.length && !status.systemLanguages.some(language => normalizedLocale(language) === normalizedLocale(locale) || normalizedLocale(language) === 'en')) {
    throw new Error('Choose a recognition language supported by your system in Settings.')
  }
  let permission = status.permission
  if (permission === 'prompt' || permission === 'prompt-with-rationale') {
    permission = (await SpeechRecognition.requestPermissions()).speechRecognition
  }
  if (permission !== 'granted') throw new Error('Allow microphone access in Android app settings and try again.')
  return status.offline
}
export interface Capture {
  result: Promise<{ text: string; seconds: number }>
  finish: () => void
  cancel: () => Promise<void>
}
export function listen(locale: string, offline: boolean, seconds: number, ready: () => void, meter: (level: number) => void): Capture {
  const handles: PluginListenerHandle[] = []
  let closed = false
  let started = false
  let voicedMs = 0
  let lastLevelAt = 0
  let lastWasVoiced = false
  let timer: ReturnType<typeof setTimeout>
  let stopDeadline: ReturnType<typeof setTimeout>
  let resolve!: (data: { text: string; seconds: number }) => void
  let reject!: (error: Error) => void
  const result = new Promise<{ text: string; seconds: number }>((ok, fail) => { resolve = ok; reject = fail })
  const clean = async () => {
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    await Promise.allSettled(handles.splice(0).map(handle => handle.remove()))
    meter(0)
  }
  const fail = (message: string) => {
    if (closed) return
    closed = true
    void clean()
    reject(new Error(message))
  }
  const cancel = async () => {
    if (closed) return
    fail('Listening stopped.')
    if (started) await SpeechRecognition.forceStop().catch(() => {})
  }
  const finish = () => {
    if (closed || !started) return
    clearTimeout(timer)
    clearTimeout(stopDeadline)
    stopDeadline = setTimeout(() => {
      fail('The speech service stopped responding. Try again.')
      void SpeechRecognition.forceStop().catch(() => {})
    }, 4500)
    void SpeechRecognition.stop().catch(() => {
      fail('The speech service was interrupted. Try again.')
      void SpeechRecognition.forceStop().catch(() => {})
    })
  }
  const add = async (registration: Promise<PluginListenerHandle>) => {
    const handle = await registration
    if (closed) await handle.remove()
    else handles.push(handle)
  }
  void (async () => {
    try {
      await Promise.all([
        add(SpeechRecognition.addListener('listeningState', event => {
          if (!closed && event.state === 'started') {
            clearTimeout(timer)
            timer = setTimeout(finish, seconds * 1000)
            ready()
          }
        })),
        add(SpeechRecognition.addListener('audioLevel', ({ level }) => {
          if (closed) return
          const now = performance.now()
          if (lastWasVoiced && lastLevelAt) voicedMs += Math.min(180, now - lastLevelAt)
          lastWasVoiced = level >= .34
          lastLevelAt = now
          meter(level)
        })),
      ])
      if (closed) return
      started = true
      timer = setTimeout(() => {
        fail('The microphone did not start. Try again.')
        void SpeechRecognition.forceStop().catch(() => {})
      }, 12000)
      const { matches } = await SpeechRecognition.start({
        language: locale, maxResults: 1, popup: false, partialResults: false,
        useOnDeviceRecognition: offline,
      })
      if (closed) return
      closed = true
      await clean()
      resolve({ text: matches?.[0]?.trim() ?? '', seconds: voicedMs / 1000 })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      fail(/match|speech.timeout|no speech/i.test(message)
        ? 'No speech was recognised. Try again when you’re ready.'
        : 'The speech service could not finish. Check the language and microphone, then try again.')
    }
  })()
  return { result, cancel, finish }
}
