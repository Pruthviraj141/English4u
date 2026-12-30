interface PracticeTotals {
  completed: number
  seconds: number
  scored: number
  scores: number
  days: Record<string, { completed: number; seconds: number }>
}

interface CountedAttempt {
  speech: string
  seconds: number
  day?: string
  recorded?: boolean
  skipped?: boolean
  evaluated: { score: number } | null
  finalTranscript?: boolean
  incompleteSentence?: boolean
}

export function practiceTotals(): PracticeTotals {
  return { completed: 0, seconds: 0, scores: 0, scored: 0, days: {} }
}

export function countPractice(totals: PracticeTotals, attempt: CountedAttempt, today: string) {
  if (attempt.skipped || (!attempt.speech && !attempt.recorded)) return
  totals.completed++
  totals.seconds += attempt.seconds
  if (attempt.evaluated && attempt.finalTranscript !== false && !attempt.incompleteSentence) {
    totals.scored++
    totals.scores += attempt.evaluated.score
  }
  const date = attempt.day ?? today
  const existing = totals.days[date]
  totals.days[date] = {
    completed: (existing?.completed ?? 0) + 1,
    seconds: (existing?.seconds ?? 0) + attempt.seconds,
  }
}
