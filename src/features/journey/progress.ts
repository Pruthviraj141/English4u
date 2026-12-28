import { journeyLevels, type JourneyLevel } from '../../data/journey'

export interface JourneyProgress {
  sentences: Record<string, string[]>
  selectedChapter: string
  lastLevel: string
  scroll: Record<string, number>
}

export const emptyJourney: JourneyProgress = {
  sentences: {}, selectedChapter: 'everyday', lastLevel: '', scroll: {},
}

export function levelCount(progress: JourneyProgress, level: JourneyLevel) {
  const done = progress.sentences[level.id] ?? []
  return level.sentences.filter(sentence => done.includes(sentence.id)).length
}

export function completedCount(progress: JourneyProgress) {
  return journeyLevels.filter(level => levelCount(progress, level) === 10).length
}

export function suggestedLevel(progress: JourneyProgress, after = progress.lastLevel) {
  const index = journeyLevels.findIndex(level => level.id === after)
  const start = Math.max(0, index)
  return [...journeyLevels.slice(start), ...journeyLevels.slice(0, start)]
    .find(level => levelCount(progress, level) < 10)
}

export function acceptJourneySentence(progress: JourneyProgress, level: JourneyLevel, id: string) {
  const done = progress.sentences[level.id] ?? []
  if (done.includes(id) || !level.sentences.some(sentence => sentence.id === id)) return progress
  return { ...progress, sentences: { ...progress.sentences, [level.id]: [...done, id] } }
}
