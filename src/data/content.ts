import topicData from './topics.json'
import conversationData from './conversation.json'
import sentenceData from './sentences.json'
import promptData from './prompts.json'
import connectedData from './connected.json'
import { interviewAreas } from './interview-areas'
import { words } from '../lib/scoring'

export const topics = topicData
export const difficulties = ['beginner', 'intermediate', 'advanced'] as const
export const lengths = ['short', 'medium', 'long'] as const
export type Difficulty = typeof difficulties[number]
export type Length = typeof lengths[number]
export type Mode = 'shadowing' | 'free' | 'interview'
export interface Sentence {
  id: string
  topic: string
  text: string
  difficulty: Difficulty
  length: Length
  wordCount: number
  tags: string[]
  source: 'original' | 'corpus' | 'ai'
  sequence?: string
  sourceId?: string
  sourceUrl?: string
  license?: string
  contributor?: string
  audio?: string
}
export interface Prompt {
  id: string
  mode: 'free' | 'interview'
  topic: string
  difficulty: Difficulty
  text: string
  hint: string
  outline?: string
}
export interface Filters {
  mode: Mode
  topic: string
  difficulty: Difficulty | 'any'
  length: Length | 'any'
  area?: string
  patterns?: boolean
  minWords?: number
  maxWords?: number
  revision?: boolean
}
export function sentenceLength(count: number): Length {
  return count <= 8 ? 'short' : count <= 15 ? 'medium' : 'long'
}
const connected: Sentence[] = connectedData.flatMap(lesson => lesson.lines.map(([text, tag], index) => {
  const wordCount = words(text).length
  return {
    id: `${lesson.id}-${index + 1}`, topic: lesson.topic, difficulty: lesson.difficulty as Difficulty,
    text, wordCount, length: sentenceLength(wordCount), tags: [tag], source: 'original',
    sequence: lesson.id,
  }
}))
export const sentences = [...sentenceData as Sentence[], ...connected, ...conversationData as Sentence[]]
export const prompts = promptData as Prompt[]
export function availableItems({ mode, topic, difficulty, length, area, minWords, maxWords }: Filters) {
  const pool = mode === 'shadowing' ? sentences : prompts.filter(item => item.mode === mode)
  const areaIds = mode === 'interview' ? interviewAreas.find(option => option.id === area)?.ids : undefined
  return pool.filter(item => (topic === 'any' || item.topic === topic)
    && (difficulty === 'any' || item.difficulty === difficulty)
    && (length === 'any' || !('length' in item) || item.length === length)
    && (!('wordCount' in item) || (item.wordCount >= (minWords ?? 4) && item.wordCount <= (maxWords ?? 28)))
    && (!areaIds || areaIds.includes(item.id)))
}
export type LessonItem = Sentence | Prompt

export function selectItems(filters: Filters, count: number, seed: string, seen: ReadonlySet<string> = new Set()): LessonItem[] {
  const pool = availableItems(filters).filter(item => filters.revision || !seen.has(item.id))
  if (!pool.length) return []
  // The seed changes per session. Items from one dialogue travel together in author order.
  let hash = 0
  const groups = new Map<string, LessonItem[]>()
  for (const letter of seed) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0
  for (const item of pool) {
    const key = 'sequence' in item && item.sequence ? item.sequence : item.id
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  const shuffled = [...groups.values()]
  for (let position = shuffled.length - 1; position > 0; position--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0
    const other = hash % (position + 1)
    ;[shuffled[position], shuffled[other]] = [shuffled[other], shuffled[position]]
  }
  const connectedGroups = shuffled.filter(group => group.length > 1)
  if ((filters.patterns || hash % 3 === 0) && connectedGroups.length) {
    const first = connectedGroups[0]
    return [...first, ...shuffled.filter(group => group !== first).flat()].slice(0, count)
  }
  return shuffled.flat().slice(0, count)
}
