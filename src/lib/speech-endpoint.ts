import { align, words, type WordState } from './scoring.ts'

export function sentenceProgress(target: string, spoken: string) {
  const total = words(target).length
  const result = total ? align(target, spoken) : null
  const states = result?.states ?? new Array<WordState>(total).fill('missing')
  const matched = states.filter(state => state === 'exact').length
  const ratio = total ? matched / total : 0
  const reachedEnd = result?.reachedEnd ?? false
  const isComplete = reachedEnd && result?.wer === 0
  const lastTarget = result?.lastTarget ?? -1
  const clearOpening = states[0] === 'exact' && states[1] === 'exact'
  const awaitingTail = matched >= 2 && (clearOpening || ratio >= .2) && lastTarget < total - 1
  return { states, matched, total, spoken: words(spoken).length, ratio, reachedEnd, isComplete,
    lastTarget, awaitingTail, isInstantDone: isComplete }
}

export function isSentenceLikelyComplete(target: string, spoken: string): boolean {
  return sentenceProgress(target, spoken).isComplete
}

export const NO_SPEECH_TIMEOUT_MS = 6500
export const SHADOW_NATIVE_SILENCE_MS = 4200
/**
 * Maximum time (ms) to keep listening after the last NEW transcript word once the
 * target sentence is complete, so ambient room noise never traps the mic open.
 */
export const COMPLETE_TRANSCRIPT_CAP_MS = 1150

// Responsive human-paced timing: keep natural pauses open, close promptly after completion.
export function endpointSilenceMs(hasTarget: boolean, spokenWordCount: number, complete: boolean, ratio = complete ? 1 : 0, awaitingTail = false): number {
  if (!hasTarget) return 2900
  if (complete) return ratio >= .94 ? 650 : 950
  if (awaitingTail) return SHADOW_NATIVE_SILENCE_MS
  if (spokenWordCount < 2) return 3200
  return ratio >= .78 ? 1800 : 2400
}

// Native engines can stop mid-sentence even when a longer pause was requested.
export function shouldContinueShadowing(target: string, transcript: string) {
  // A substitution at the end is evidence to review, not an absent tail.
  return sentenceProgress(target, transcript).awaitingTail
}

export function joinSpeechTurns(first: string, next: string) {
  return [first.trim(), next.trim()].filter(Boolean).join(' ')
}

export function adaptiveVoiceThresholds(noiseFloor: number): { on: number; hold: number } {
  const clamped = Math.max(0.04, Math.min(0.35, noiseFloor))
  return {
    on: Math.min(0.42, Math.max(0.18, clamped + 0.12)),
    hold: Math.min(0.34, Math.max(0.14, clamped + 0.08)),
  }
}

export type SpeechResolutionMode = 'offline' | 'offline-fallback' | 'system'

export interface SpeechResolution {
  offline: boolean
  locale: string
  mode: SpeechResolutionMode
}

const preferredEnglishLocales = ['en-in', 'en-us', 'en-gb', 'en-au', 'en-ca']
const normLocale = (locale: string) => locale.replaceAll('_', '-').toLowerCase()
const isEnglishLocale = (locale: string) => /^en(-|$)/i.test(normLocale(locale))

function pickEnglishLocale(candidates: readonly string[], requested: string): string | null {
  const target = normLocale(requested)
  const exact = candidates.find(item => normLocale(item) === target)
  if (exact) return exact.replaceAll('_', '-')
  for (const preferred of preferredEnglishLocales) {
    const match = candidates.find(item => normLocale(item) === preferred)
    if (match) return match.replaceAll('_', '-')
  }
  const anyEnglish = candidates.find(isEnglishLocale)
  return anyEnglish ? anyEnglish.replaceAll('_', '-') : null
}

/**
 * Resolves the best speech recognition mode for the current device without changing
 * behavior on devices that already have the requested offline pack installed.
 */
export function resolveSpeechMode(input: {
  requestedLocale: string
  available: boolean
  installedLanguages: readonly string[]
  systemLanguages: readonly string[]
  allowNetwork: boolean
}): SpeechResolution {
  const requested = input.requestedLocale.replaceAll('_', '-')
  const installed = input.installedLanguages
  const system = input.systemLanguages
  const requestedOffline = installed.some(item => normLocale(item) === normLocale(requested))

  // 1. Exact requested offline pack installed (zero change on devices that already work).
  if (requestedOffline) {
    return { offline: true, locale: requested, mode: 'offline' }
  }

  // 2. Another offline English pack is installed (stays 100% offline, avoids hard block).
  const fallbackOffline = pickEnglishLocale(installed, requested)
  if (fallbackOffline) {
    return { offline: true, locale: fallbackOffline, mode: 'offline-fallback' }
  }

  // System recognizers can ignore EXTRA_PREFER_OFFLINE. Use one only with opt-in.
  if (!input.allowNetwork && (input.available || system.some(isEnglishLocale))) {
    throw new Error('Android could not verify an offline English speech pack. Install one for offline practice, or enable Allow system recognition in Settings.')
  }

  if (input.available || system.some(isEnglishLocale)) {
    const systemMatch = system.length ? pickEnglishLocale(system, requested) : requested
    return { offline: false, locale: systemMatch ?? requested, mode: 'system' }
  }

  throw new Error('Android speech recognition is unavailable on this device. You can still listen to all sentences offline.')
}
