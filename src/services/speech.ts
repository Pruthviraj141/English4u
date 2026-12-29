import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { registerPlugin } from '@capacitor/core'
import { resolveSpeechMode, type SpeechResolution } from '../lib/speech-endpoint'
import { startCapture, type ListenOptions, type SpeechBridge } from '../lib/capture-turn'
import { native } from './audio'

export { BufferedSpeechUnavailable, NoSpeech, RecognitionInterrupted, type Capture } from '../lib/capture-turn'

const InstalledSpeech = registerPlugin<{ languages(options: { locale: string }): Promise<{ languages: string[] }> }>('InstalledSpeech')
const BufferedSpeech = registerPlugin<SpeechBridge & {
  checkBuffering(options: { language: string }): Promise<{ available: boolean }>
  close(): Promise<void>
}>('BufferedSpeech')
const normalizedLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()

export async function openBufferedSpeech(locale: string) {
  return (await BufferedSpeech.checkBuffering({ language: locale }).catch(() => ({ available: false }))).available
}
export const closeBufferedSpeech = () => BufferedSpeech.close()

export async function speechStatus(locale: string) {
  if (!native) return { available: false, offline: false, permission: 'Android only', languages: [] as string[], installedLanguages: [] as string[], systemLanguages: [] as string[] }
  const [{ available }, { speechRecognition }, installed, system] = await Promise.all([
    SpeechRecognition.available(),
    SpeechRecognition.checkPermissions(),
    InstalledSpeech.languages({ locale }).catch(() => ({ languages: [] as string[] })),
    SpeechRecognition.getSupportedLanguages().catch(() => ({ languages: [] as string[] })),
  ])
  const offline = installed.languages.some(language => normalizedLocale(language) === normalizedLocale(locale))
  const languages = [...new Set([...installed.languages, ...system.languages])]
  return { available: available || offline, offline, permission: speechRecognition, languages, installedLanguages: installed.languages, systemLanguages: system.languages }
}
export async function prepareSpeech(locale: string, allowNetwork: boolean): Promise<SpeechResolution> {
  const status = await speechStatus(locale)
  const resolution = resolveSpeechMode({
    requestedLocale: locale,
    available: status.available,
    installedLanguages: status.installedLanguages,
    systemLanguages: status.systemLanguages,
    allowNetwork,
  })
  let permission = status.permission
  if (permission === 'prompt' || permission === 'prompt-with-rationale') {
    permission = (await SpeechRecognition.requestPermissions()).speechRecognition
  }
  if (permission !== 'granted') throw new Error('Allow microphone access in Android app settings and try again.')
  return resolution
}
export function listen(
  locale: string, offline: boolean, seconds: number, ready: () => void,
  meter: (level: number) => void, options: ListenOptions,
) {
  return startCapture(BufferedSpeech, locale, offline, seconds, ready, meter, options)
}
