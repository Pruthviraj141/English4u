const contractions: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "they'll": 'they will',
  "can't": 'cannot', "won't": 'will not', "don't": 'do not', "doesn't": 'does not',
  "didn't": 'did not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not',
  "weren't": 'were not', "couldn't": 'could not', "shouldn't": 'should not',
  "wouldn't": 'would not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "it's": 'it is', "that's": 'that is', "there's": 'there is', "what's": 'what is',
}
const digits = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
export const words = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*/gu) ?? []
const normalize = (text: string) => words(text.replace(/\bcan not\b/gi, 'cannot'))
  .flatMap(word => (contractions[word] ?? (/^(?:[0-9]|1[0-2])$/.test(word) ? digits[Number(word)] : word)).split(' '))

export interface WordEdit {
  kind: 'match' | 'substitution' | 'missing' | 'extra'
  expected?: string
  heard?: string
}
export function align(reference: string, transcript: string) {
  const expected = normalize(reference)
  const heard = normalize(transcript)
  if (!expected.length) throw new Error('A reference sentence is required.')
  if (!heard.length) return null
  const matrix = Array.from({ length: expected.length + 1 }, (_, row) =>
    Array.from({ length: heard.length + 1 }, (_, col) => row === 0 || col === 0 ? row + col : 0))
  for (let row = 1; row <= expected.length; row++) {
    for (let col = 1; col <= heard.length; col++) {
      matrix[row][col] = Math.min(matrix[row - 1][col] + 1, matrix[row][col - 1] + 1,
        matrix[row - 1][col - 1] + Number(expected[row - 1] !== heard[col - 1]))
    }
  }
  let row = expected.length
  let col = heard.length
  const wer = matrix[row][col] / row
  const edits: WordEdit[] = []
  while (row || col) {
    const same = expected[row - 1] === heard[col - 1]
    if (row && col && matrix[row][col] === matrix[row - 1][col - 1] + Number(!same)) {
      edits.push({ kind: same ? 'match' : 'substitution', expected: expected[--row], heard: heard[--col] })
    } else if (row && matrix[row][col] === matrix[row - 1][col] + 1) {
      edits.push({ kind: 'missing', expected: expected[--row] })
    } else {
      edits.push({ kind: 'extra', heard: heard[--col] })
    }
  }
  return { wer, score: Math.max(0, Math.round(100 * (1 - wer))), edits: edits.reverse() }
}
