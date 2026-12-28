import topicData from './topics.json'
import sentenceData from './sentences.json'
import promptData from './prompts.json'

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
  source: 'original' | 'corpus'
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
}
export const sentences = sentenceData as Sentence[]
export const prompts = promptData as Prompt[]
export function availableItems({ mode, topic, difficulty, length }: Filters) {
  const pool = mode === 'shadowing' ? sentences : prompts.filter(item => item.mode === mode)
  return pool.filter(item => (topic === 'any' || item.topic === topic)
    && (difficulty === 'any' || item.difficulty === difficulty)
    && (length === 'any' || !('length' in item) || item.length === length))
}
export function selectItems(filters: Filters, count: number, day: string) {
  const pool = availableItems(filters)
  if (!pool.length) return []
  let hash = 0
  for (const letter of day) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  const offset = hash % pool.length
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, count)
}
