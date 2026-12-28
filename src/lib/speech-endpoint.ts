import { words } from './scoring.ts'

const spokenAliases: Record<string, string> = {
  ok: 'okay',
  okay: 'ok',
  gonna: 'going',
  wanna: 'want',
  gotta: 'got',
  kinda: 'kind',
  sorta: 'sort',
  tv: 'television',
  television: 'tv',
  cos: 'because',
  cause: 'because',
  til: 'until',
  till: 'until',
  yep: 'yes',
  yeah: 'yes',
  nope: 'no',
  ya: 'you',
}

/**
 * Combines accumulated Android segmented speech text with the latest partial or final match.
 */
export function combineTranscript(
  accumulated: string,
  matches?: readonly string[],
  accumulatedText?: string,
): { accumulated: string; text: string } {
  const finalCombined = accumulatedText?.trim()
  if (finalCombined) {
    return { accumulated: finalCombined, text: finalCombined }
  }
  const current = matches?.[0]?.trim() ?? ''
  const nextAccumulated = accumulated.trim()
  if (!current) {
    return { accumulated: nextAccumulated, text: nextAccumulated }
  }
  if (!nextAccumulated) {
    return { accumulated: '', text: current }
  }
  return { accumulated: nextAccumulated, text: `${nextAccumulated} ${current}` }
}

/**
 * Lightweight bounded edit distance for fast partial-transcript matching.
 */
function withinEditDistance(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false
  let prev = new Array<number>(b.length + 1)
  let curr = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    let rowMin = curr[0]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, prev[j - 1])
      }
      curr[j] = val
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return false
    const swap = prev
    prev = curr
    curr = swap
  }
  return prev[b.length] <= maxDist
}

/**
 * True if a recognized token matches the expected token closely enough for live
 * highlighting and instant end-of-sentence detection.
 */
export function fuzzyTokenMatch(expected: string, actual: string): boolean {
  if (expected === actual) return true
  if (!expected || !actual) return false
  if (spokenAliases[actual] === expected || spokenAliases[expected] === actual) return true
  const minLen = Math.min(expected.length, actual.length)
  if (minLen >= 4) {
    let shared = 0
    while (shared < minLen && expected[shared] === actual[shared]) shared++
    if (shared >= 4 && shared / Math.max(expected.length, actual.length) >= 0.65) return true
  }
  if (minLen >= 7) return withinEditDistance(expected, actual, 2)
  if (minLen >= 4) return withinEditDistance(expected, actual, 1)
  return false
}

/**
 * Fast forward alignment returning which target words have been spoken so far.
 * Uses fuzzy matching and a generous lookahead so minor Android recognition quirks
 * never freeze the green highlight mid-sentence.
 */
export function matchedWordFlags(target: string, spoken: string): boolean[] {
  const expected = words(target)
  const actual = words(spoken)
  const flags = new Array<boolean>(expected.length).fill(false)
  if (!expected.length || !actual.length) return flags
  let cursor = 0
  for (const token of actual) {
    const limit = Math.min(expected.length, cursor + 6)
    for (let i = cursor; i < limit; i++) {
      if (fuzzyTokenMatch(expected[i], token)) {
        flags[i] = true
        cursor = i + 1
        break
      }
    }
  }
  return flags
}

export interface SentenceProgress {
  matched: number
  total: number
  spoken: number
  ratio: number
  reachedEnd: boolean
  isComplete: boolean
  isInstantDone: boolean
}

/**
 * Summarizes live progress against a target sentence for Duolingo-speed completion.
 */
export function sentenceProgress(target: string, spoken: string): SentenceProgress {
  const expected = words(target)
  const actual = words(spoken)
  const total = expected.length
  if (!total || !actual.length) {
    return { matched: 0, total, spoken: actual.length, ratio: 0, reachedEnd: false, isComplete: false, isInstantDone: false }
  }
  const flags = matchedWordFlags(target, spoken)
  const matched = flags.filter(Boolean).length
  const ratio = matched / total
  const lastTarget = expected[total - 1]
  const lastTwoTargets = expected.slice(Math.max(0, total - 2))
  const tail = actual.slice(-3)
  const reachedEnd =
    flags[total - 1] ||
    tail.some(token => fuzzyTokenMatch(lastTarget, token)) ||
    (total >= 5 && flags[total - 2] && tail.some(token => lastTwoTargets.some(t => fuzzyTokenMatch(t, token))))

  if (total <= 3) {
    const done = matched >= total || (reachedEnd && matched >= total - 1 && actual.length >= total)
    return { matched, total, spoken: actual.length, ratio, reachedEnd, isComplete: done, isInstantDone: matched >= total }
  }
  const isInstantDone =
    (reachedEnd && ratio >= 0.85) ||
    ratio >= 0.94 ||
    (actual.length >= total && ratio >= 0.72)
  const isComplete =
    isInstantDone ||
    (reachedEnd && ratio >= 0.68) ||
    ratio >= 0.84 ||
    actual.length >= total + 1
  return { matched, total, spoken: actual.length, ratio, reachedEnd, isComplete, isInstantDone }
}

/**
 * Returns true when the spoken partial/final transcript appears to have reached
 * the end of the target sentence.
 */
export function isSentenceLikelyComplete(target: string, spoken: string): boolean {
  return sentenceProgress(target, spoken).isComplete
}

export const NO_SPEECH_TIMEOUT_MS = 5000

/**
 * Human-paced silence duration (ms) before closing the microphone.
 * Leaves comfortable breathing room so neither the first nor last word is clipped.
 */
export function endpointSilenceMs(
  hasTarget: boolean,
  spokenWordCount: number,
  complete: boolean,
  ratio = complete ? 1 : 0,
): number {
  if (!hasTarget) return 3200
  if (complete) return 750
  if (ratio >= 0.78) return 1100
  if (spokenWordCount < 2) return 3200
  if (ratio >= 0.45) return 2200
  return 2600
}

/**
 * Adaptive hysteresis thresholds computed from the room's ambient noise floor
 * (Capgo's 0..1 normalized rmsdB scale) so soft first words are captured while
 * background hiss or fans never hold the microphone open indefinitely.
 */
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

  // 3. No offline English pack reported (Android <=12, unsupported ROMs, or pack missing):
  //    fall back gracefully to standard Android system recognition when available.
  if (input.available || system.some(isEnglishLocale)) {
    const systemMatch = system.length ? pickEnglishLocale(system, requested) : requested
    if (systemMatch) {
      return { offline: false, locale: systemMatch, mode: 'system' }
    }
    if (input.allowNetwork) {
      return { offline: false, locale: requested, mode: 'system' }
    }
    throw new Error('Choose an English recognition language supported by your phone in Settings.')
  }

  throw new Error('Android speech recognition is unavailable on this device. You can still listen to all sentences offline.')
}
