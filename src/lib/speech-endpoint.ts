import { words } from './scoring.ts'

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
 * Greedy forward alignment returning which target words have been spoken so far.
 * Fast enough to run on every Android partialResults event.
 */
export function matchedWordFlags(target: string, spoken: string): boolean[] {
  const expected = words(target)
  const actual = words(spoken)
  const flags = new Array<boolean>(expected.length).fill(false)
  if (!expected.length || !actual.length) return flags
  let cursor = 0
  for (const token of actual) {
    const limit = Math.min(expected.length, cursor + 4)
    for (let i = cursor; i < limit; i++) {
      if (expected[i] === token) {
        flags[i] = true
        cursor = i + 1
        break
      }
    }
  }
  return flags
}

/**
 * Returns true when the spoken partial/final transcript appears to have reached
 * the end of the target sentence, so endpointing can finish promptly instead of
 * cutting off mid-sentence during breaths or pauses.
 */
export function isSentenceLikelyComplete(target: string, spoken: string): boolean {
  const expected = words(target)
  const actual = words(spoken)
  if (!expected.length || !actual.length) return false
  if (actual.length >= expected.length) return true

  const flags = matchedWordFlags(target, spoken)
  const matched = flags.filter(Boolean).length
  const ratio = matched / expected.length

  if (expected.length <= 3) {
    return matched >= expected.length
  }
  if (ratio >= 0.92) return true

  const lastTarget = expected[expected.length - 1]
  const tail = actual.slice(-2)
  const reachedEnd = flags[expected.length - 1] || tail.includes(lastTarget)
  return reachedEnd && ratio >= 0.72
}

/**
 * Computes the silence duration (ms) to wait before closing the microphone.
 */
export function endpointSilenceMs(hasTarget: boolean, spokenWordCount: number, complete: boolean): number {
  if (!hasTarget) return 3400
  if (complete) return 950
  if (spokenWordCount < 2) return 3600
  return 3200
}
