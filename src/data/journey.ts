import catalog from './journey.json'
import notes from './journey-grammar.json'
import { sentenceLength, type Sentence } from './content'
import { words } from '../lib/scoring'

export type JourneyChapter = typeof catalog.chapters[number]
export type JourneyLevel = JourneyChapter['levels'][number]
export const chapters = catalog.chapters
export const journeyLevels = chapters.flatMap(chapter => chapter.levels)
export const chapterFor = (level: JourneyLevel) => chapters[Math.floor((level.number - 1) / 10)]

export const grammarNotes: Record<string, string> = notes

export function journeyItems(level: JourneyLevel, completed: readonly string[]): Sentence[] {
  const remaining = level.sentences.filter(sentence => !completed.includes(sentence.id))
  // A deliberately revisited level starts from the first sentence.
  return (remaining.length ? remaining : level.sentences).map(sentence => {
    const wordCount = words(sentence.text).length
    return {
      ...sentence, wordCount, length: sentenceLength(wordCount),
      topic: chapterFor(level).id, difficulty: wordCount >= 21 ? 'advanced' : 'intermediate',
      tags: level.grammarFocus, source: 'original',
    }
  })
}
