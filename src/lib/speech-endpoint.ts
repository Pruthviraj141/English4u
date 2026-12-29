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
  // Common English / Indian-English speech-to-text homophones
  whether: 'weather',
  weather: 'whether',
  their: 'there',
  there: 'their',
  hear: 'here',
  here: 'hear',
  weak: 'week',
  week: 'weak',
  brake: 'break',
  break: 'brake',
  write: 'right',
  right: 'write',
  weight: 'wait',
  wait: 'weight',
  two: 'to',
  four: 'for',
  buy: 'by',
  by: 'buy',
  know: 'no',
  sea: 'see',
  see: 'sea',
}

/**
 * Picks the highest-matching transcription hypothesis against the target sentence
 * (helps significantly for Indian-English accents and homophones when candidate #2/#3
 * has the exact words).
 */
export function pickBestCandidate(target: string, matches?: readonly string[]): string {
  if (!matches?.length) return ''
  const cleaned = matches.map(m => m?.trim() ?? '').filter(Boolean)
  if (!cleaned.length) return ''
  if (cleaned.length === 1 || !target.trim()) return cleaned[0]
  const expected = words(target)
  let best = cleaned[0]
  let bestScore = -1
  for (let i = 0; i < cleaned.length; i++) {
    const candidate = cleaned[i]
    const actual = words(candidate)
    const progress = sentenceProgress(target, candidate)
    let exactCount = 0
    const used = new Set<number>()
    for (const token of actual) {
      const idx = expected.findIndex((exp, j) => !used.has(j) && canonical(exp) === canonical(token))
      if (idx >= 0) {
        used.add(idx)
        exactCount++
      }
    }
    const score = exactCount * 10 + progress.matched * 3 + progress.ratio * 4 - i * 0.25
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}

/**
 * Combines accumulated Android segmented speech text with the latest partial or final match.
 */
export function combineTranscript(
  accumulated: string,
  matches?: readonly string[],
  accumulatedText?: string,
  targetText?: string,
): { accumulated: string; text: string } {
  const finalCombined = accumulatedText?.trim()
  if (finalCombined) {
    return { accumulated: finalCombined, text: finalCombined }
  }
  const current = targetText ? pickBestCandidate(targetText, matches) : (matches?.[0]?.trim() ?? '')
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

const expansions: Record<string, string[]> = {
  "i'm": ['i am'], "you're": ['you are'], "we're": ['we are'], "they're": ['they are'],
  "i've": ['i have'], "you've": ['you have'], "we've": ['we have'], "they've": ['they have'],
  "i'll": ['i will'], "you'll": ['you will'], "we'll": ['we will'], "they'll": ['they will'],
  "i'd": ['i would', 'i had'], "you'd": ['you would', 'you had'], "we'd": ['we would', 'we had'],
  "they'd": ['they would', 'they had'], "he'd": ['he would', 'he had'], "she'd": ['she would', 'she had'],
  "it's": ['it is', 'it has'], "that's": ['that is', 'that has'], "there's": ['there is', 'there has'],
  "isn't": ['is not'], "aren't": ['are not'], "wasn't": ['was not'], "weren't": ['were not'],
  "don't": ['do not'], "doesn't": ['does not'], "didn't": ['did not'],
  "can't": ['can not'], cannot: ['can not'], "won't": ['will not'],
  "wouldn't": ['would not'], "couldn't": ['could not'], "shouldn't": ['should not'],
  "haven't": ['have not'], "hasn't": ['has not'], "hadn't": ['had not'],
}
const numberWords = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
const canonical = (token: string) => numberWords[Number(token)] ?? token

// Align ordered words. Exact matches and equivalent contractions outrank fuzzy matches farther along.
function alignLive(expected: string[], heard: string[]) {
  const flags = new Array<boolean>(expected.length).fill(false)
  const width = heard.length + 1
  const scores = new Int32Array((expected.length + 1) * width)
  const moves = new Uint8Array(scores.length)
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = heard.length - 1; j >= 0; j--) {
      const position = i * width + j
      const target = expected[i]
      const actual = heard[j]
      let score = scores[position + 1]
      let move = 1
      if (scores[position + width] > score) {
        score = scores[position + width]
        move = 2
      }
      const exact = canonical(target) === canonical(actual)
      const equivalent = expansions[target]?.some(phrase => expansions[actual]?.includes(phrase))
      const weight = exact || equivalent ? 4 : fuzzyTokenMatch(target, actual) ? 1 : 0
      const single = scores[position + width + 1] + weight
      if (weight && single >= score) { score = single; move = 3 }
      if (expansions[target]?.includes(`${actual} ${heard[j + 1] ?? ''}`)) {
        const expansion = scores[position + width + 2] + 6
        if (expansion >= score) { score = expansion; move = 4 }
      }
      if (expansions[actual]?.includes(`${target} ${expected[i + 1] ?? ''}`)) {
        const contraction = scores[position + width * 2 + 1] + 8
        if (contraction >= score) { score = contraction; move = 5 }
      }
      scores[position] = score
      moves[position] = move
    }
  }
  let tailIndex = -1
  for (let i = 0, j = 0; i < expected.length && j < heard.length;) {
    const move = moves[i * width + j]
    if (move === 1) { j++; continue }
    if (move === 2) { i++; continue }
    flags[i++] = true
    if (move === 5) flags[i++] = true
    j += move === 4 ? 2 : 1
    if (i === expected.length) tailIndex = j - 1
  }
  return { flags, tailIndex }
}

export function matchedWordFlags(target: string, spoken: string): boolean[] {
  return alignLive(words(target), words(spoken)).flags
}

export function sentenceProgress(target: string, spoken: string) {
  const expected = words(target)
  const actual = words(spoken)
  const { flags, tailIndex } = alignLive(expected, actual)
  const total = expected.length
  const matched = flags.filter(Boolean).length
  const ratio = total ? matched / total : 0
  const reachedEnd = tailIndex >= 0 && tailIndex >= actual.length - 2
  const isComplete = reachedEnd && (total <= 3 ? matched === total : ratio >= .76)
  return { flags, matched, total, spoken: actual.length, ratio, reachedEnd, isComplete,
    isInstantDone: isComplete && ratio >= .87 }
}

export function isSentenceLikelyComplete(target: string, spoken: string): boolean {
  return sentenceProgress(target, spoken).isComplete
}

export const NO_SPEECH_TIMEOUT_MS = 6500
export const SHADOW_NATIVE_SILENCE_MS = 3500
/**
 * Maximum time (ms) to keep listening after the last NEW transcript word once the
 * target sentence is complete, so ambient room noise never traps the mic open.
 */
export const COMPLETE_TRANSCRIPT_CAP_MS = 1150

// Responsive human-paced timing: keep natural pauses open, close promptly after completion.
export function endpointSilenceMs(hasTarget: boolean, spokenWordCount: number, complete: boolean, ratio = complete ? 1 : 0): number {
  if (!hasTarget) return 2900
  if (complete) return ratio >= .94 ? 650 : 950
  if (spokenWordCount < 2) return 3200
  return ratio >= .78 ? 1800 : 2400
}

// Native engines can stop mid-sentence even when a longer pause was requested.
export function shouldContinueShadowing(target: string, transcript: string) {
  const progress = sentenceProgress(target, transcript)
  const lastMatch = progress.flags.lastIndexOf(true)
  return progress.matched >= 2 && progress.ratio >= .2 && progress.total - lastMatch > 2
}

export function joinSpeechTurns(first: string, next: string) {
  const opening = words(first)
  if (opening.length >= 3) {
    const continuation = words(next)
    if (continuation.length >= opening.length + 2 && opening.every((word, index) => continuation[index] === word)) {
      return next.trim()
    }
  }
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
