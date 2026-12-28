import { words } from './scoring'

export type CoachMode = 'shadowing' | 'free' | 'interview'
export type CoachLevel = 'beginner' | 'intermediate' | 'advanced'
export type CoachLength = 'short' | 'medium' | 'long' | 'any'
export interface LessonRequest {
  topic: string
  mode: CoachMode
  difficulty: CoachLevel
  length: CoachLength
  count: number
  minWords?: number
  maxWords?: number
}
export interface GeneratedItem { text: string; hint: string; outline: string }
export interface FeedbackSample {
  prompt: string
  transcript: string
  match?: { score: number; missing: string[]; substitutions: string[]; additions: string[] }
}
export interface CoachFeedback {
  summary: string
  strengths: string[]
  corrections: { original: string; improved: string; reason: string; kind: 'language' | 'technical' }[]
  activity: string
}

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export function shortText(value: unknown, maximum: number, minimum = 1): value is string {
  return typeof value === 'string' && value.trim().length >= minimum && value.length <= maximum
}
const excluded = new Set('about advice answers better conversation describing discuss discussing example explain explaining improve learning people practice preparing project situation speaking talk talking topic using want work working would your what with this that from have into more friends'.split(' '))

export function sentenceFingerprint(text: string) {
  const tokens = words(text)
  const hash = (value: string) => {
    let result = 2166136261
    for (const letter of value) result = Math.imul(result ^ letter.charCodeAt(0), 16777619)
    return (result >>> 0).toString(36)
  }
  const grams = tokens.slice(0, -1).map((word, index) => hash(`${word} ${tokens[index + 1]}`))
  return { id: hash(tokens.join(' ')), grams: [...new Set(grams)] }
}

export function similarFingerprint(left: ReturnType<typeof sentenceFingerprint>, right: ReturnType<typeof sentenceFingerprint>) {
  if (left.id === right.id) return true
  if (Math.min(left.grams.length, right.grams.length) < 3) return false
  const common = left.grams.filter(value => right.grams.includes(value)).length
  return common / (left.grams.length + right.grams.length - common) >= .66
}

export function parseLesson(value: unknown, request: LessonRequest): GeneratedItem[] {
  if (!object(value) || !Array.isArray(value.items) || value.items.length !== request.count) throw new Error('The AI returned an incomplete lesson.')
  const seen: ReturnType<typeof sentenceFingerprint>[] = []
  const items = value.items.map(candidate => {
    if (!object(candidate) || !shortText(candidate.text, 300, 9) || typeof candidate.hint !== 'string' || candidate.hint.length > 240
      || typeof candidate.outline !== 'string' || candidate.outline.length > 400) throw new Error('The AI returned an invalid exercise.')
    const text = candidate.text.trim()
    const tokens = words(text)
    const fingerprint = sentenceFingerprint(text)
    const n = tokens.length
    const wrongLength = request.mode === 'shadowing' && (n < (request.minWords ?? 4) || n > (request.maxWords ?? 28) ||
      (request.length === 'short' && n > 8) || (request.length === 'medium' && (n < 9 || n > 15)) ||
      (request.length === 'long' && n < 16))
    if (n < 4 || n > 40 || wrongLength || seen.some(previous => similarFingerprint(previous, fingerprint)) || !/[.?!]$/.test(text)
      || !/[a-z]{2}/i.test(text) || /(?:https?:\/\/|<[^>]+>|\b(\w+)\s+\1\s+\1\b)/i.test(text)
      || (request.mode !== 'shadowing' && !candidate.hint.trim())
      || (request.mode === 'interview' && !candidate.outline.trim())) throw new Error('The AI returned an exercise that didn’t fit the lesson.')
    seen.push(fingerprint)
    return { text, hint: candidate.hint.trim(), outline: candidate.outline.trim() }
  })
  // A recognisable subject term in the lesson anchors the otherwise varied dialogue.
  const anchors = words(request.topic).filter(word => word.length >= 3 && !excluded.has(word))
  const content = words(items.map(item => item.text).join(' '))
  if (anchors.length && !anchors.some(anchor => content.some(word => word === anchor ||
    (anchor.length >= 5 && (word.startsWith(anchor) || (word.length >= 5 && anchor.startsWith(word))))))) {
    throw new Error('The AI lesson did not stay on the selected topic.')
  }
  return items
}

export function parseFeedback(value: unknown, samples: FeedbackSample[], mode: CoachMode): CoachFeedback {
  if (!object(value) || !shortText(value.summary, 420) || !shortText(value.activity, 240)
    || !Array.isArray(value.strengths) || value.strengths.length > 3 || !value.strengths.every(item => shortText(item, 180))
    || !Array.isArray(value.corrections) || value.corrections.length > 5) throw new Error('The AI returned incomplete feedback.')
  const corrections: CoachFeedback['corrections'] = []
  const seen = new Set<string>()
  for (const item of value.corrections) {
    if (!object(item) || !shortText(item.original, 320) || !shortText(item.improved, 390) || !shortText(item.reason, 250)
      || (item.kind !== 'language' && item.kind !== 'technical')) throw new Error('The AI returned an invalid correction.')
    const original = item.original.trim()
    if (original.includes('[private]') || seen.has(original) || (item.kind === 'technical' && mode !== 'interview')
      || !samples.some(sample => sample.transcript.includes(original))) continue
    seen.add(original)
    corrections.push({ original, improved: item.improved.trim(), reason: item.reason.trim(), kind: item.kind })
  }
  return { summary: value.summary.trim(), activity: value.activity.trim(), strengths: value.strengths.map(item => item.trim()), corrections }
}
