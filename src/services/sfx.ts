// Lightweight synthesized UI sound effects via Web Audio API (zero audio assets).
let ctx: AudioContext | undefined

function context(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!ctx) ctx = new AudioCtx()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  } catch {
    return null
  }
}

function tone(audio: AudioContext, freq: number, start: number, duration: number, volume = .06, type: OscillatorType = 'triangle') {
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  gain.gain.setValueAtTime(.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + .012)
  gain.gain.exponentialRampToValueAtTime(.0001, start + duration)
  osc.connect(gain)
  gain.connect(audio.destination)
  osc.start(start)
  osc.stop(start + duration + .02)
}

export function playTap(enabled = true) {
  if (!enabled) return
  const audio = context()
  if (!audio) return
  const t = audio.currentTime
  tone(audio, 480, t, .055, .028, 'sine')
}

export function playDing(enabled = true) {
  if (!enabled) return
  const audio = context()
  if (!audio) return
  const t = audio.currentTime
  tone(audio, 587.33, t, .11, .055, 'triangle')
  tone(audio, 880, t + .065, .19, .065, 'sine')
}

export function playComplete(enabled = true) {
  if (!enabled) return
  const audio = context()
  if (!audio) return
  const t = audio.currentTime
  tone(audio, 523.25, t, .14, .055, 'triangle')
  tone(audio, 659.25, t + .08, .15, .055, 'triangle')
  tone(audio, 783.99, t + .16, .18, .06, 'sine')
  tone(audio, 1046.5, t + .24, .34, .065, 'sine')
}

