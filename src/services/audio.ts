import { Capacitor } from '@capacitor/core'
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { CapacitorAudioRecorder } from '@capgo/capacitor-audio-recorder'
import { Filesystem } from '@capacitor/filesystem'

export const native = Capacitor.getPlatform() === 'android'
export async function getVoices() {
  if (!native) return []
  const { voices } = await TextToSpeech.getSupportedVoices()
  return voices.map((voice, index) => ({ ...voice, index })).filter(voice => /^en([-_]|$)/i.test(voice.lang))
}
export type Voice = Awaited<ReturnType<typeof getVoices>>[number]
let cancelVoice: (() => void) | undefined
export function say(text: string, voices: Voice[], key: string, rate: number) {
  if (!native) return Promise.reject(new Error('Narration is available in the Android app.'))
  const voice = voices.find(item => item.voiceURI === key) ?? voices.find(item => item.localService)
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
    void TextToSpeech.speak({ text, lang: voice?.lang ?? 'en-US', voice: voice?.index, rate })
      .then(() => finish(), error => finish(error))
  })
}
export function stopVoice() {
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
