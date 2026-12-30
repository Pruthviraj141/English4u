const contractions: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "they'll": 'they will',
  "he'll": 'he will', "she'll": 'she will', "it'll": 'it will', "that'll": 'that will',
  "could've": 'could have', "should've": 'should have', "would've": 'would have',
  "can't": 'can not', cannot: 'can not', "won't": 'will not', "don't": 'do not', "doesn't": 'does not',
  "didn't": 'did not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not',
  "weren't": 'were not', "couldn't": 'could not', "shouldn't": 'should not',
  "wouldn't": 'would not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "mustn't": 'must not', "let's": 'let us', ok: 'okay',
}
const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const decades = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const differentBaseVerbs = new Set('take go be have do see eat give bring make write speak drive know get tell come find leave run begin buy think meet choose drink send build keep feel hear hold stand sit'.split(' '))
const clearParticiples = new Set('taken gone been had done seen eaten given brought made written spoken driven known told found left begun bought thought met chosen drunk sent built kept felt heard held stood sat'.split(' '))
const soundAlikes = [
  ['their', 'there'], ['weather', 'whether'], ['hear', 'here'], ['weak', 'week'],
  ['break', 'brake'], ['right', 'write'], ['weight', 'wait'], ['to', 'too', 'two'], ['four', 'for'],
  ['buy', 'by', 'bye'], ['sea', 'see'], ['one', 'won'], ['no', 'know'], ['our', 'hour'],
  ['new', 'knew'], ['peace', 'piece'], ['plain', 'plane'],
]
export const words = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
  .match(/(?<![\p{L}\p{N}])[-+−]?\d+(?:,\d{3})*(?:\.\d+)?%?(?![\p{L}\p{N}])|[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*/gu) ?? []

function numberWords(value: number): string[] {
  if (value < 20) return [units[value]]
  if (value < 100) return value % 10 ? [decades[Math.floor(value / 10)], units[value % 10]] : [decades[value / 10]]
  const scale = value < 1000 ? 100 : 1000
  const rest = value % scale
  return [...numberWords(Math.floor(value / scale)), scale === 100 ? 'hundred' : 'thousand',
    ...(rest ? numberWords(rest) : [])]
}

function expandNumber(token: string): string[] | undefined {
  const match = /^([-+−]?)(\d{1,4})(?:\.(\d{1,5}))?(%?)$/.exec(token.replaceAll(',', ''))
  if (!match) return
  const [, sign, integer, fraction, percent] = match
  const whole = /^0\d/.test(integer) ? [...integer].map(digit => units[Number(digit)]) : numberWords(Number(integer))
  return [...(sign ? [sign === '+' ? 'plus' : 'minus'] : []), ...whole,
    ...(fraction ? ['point', ...[...fraction].map(digit => units[Number(digit)])] : []),
    ...(percent ? ['percent'] : [])]
}

type Token = { text: string; source: number; alternatives?: readonly string[] }
function normalize(input: string[]): Token[] {
  return input.flatMap((word, source) => {
    const plain = Object.hasOwn(contractions, word) ? contractions[word].split(' ') : expandNumber(word)
    if (plain) return plain.map(text => ({ text, source }))
    const short = /^(i|you|we|they|he|she|it|there|that|what|who)'([ds])$/.exec(word)
    if (!short) return [{ text: word, source }]
    const [, subject, ending] = short
    const next = input[source + 1] ?? ''
    const candidates = ending === 'd' ? ['would', 'had'] : ['is', 'has']
    const resolved = ending === 'd'
      ? differentBaseVerbs.has(next) ? 'would' : clearParticiples.has(next) ? 'had' : ''
      : next === 'been' ? 'has' : /ing$/.test(next) && next !== 'thing' ? 'is' : ''
    return [{ text: subject, source }, resolved ? { text: resolved, source }
      : { text: word, source, alternatives: candidates }]
  })
}

export interface WordEdit {
  kind: 'match' | 'substitution' | 'tentative' | 'missing' | 'extra'
  expected?: string
  heard?: string
}
export type WordState = 'exact' | 'tentative' | 'different' | 'missing'

function relation(target: Token, actual: Token): WordState {
  if (target.text === actual.text) return 'exact'
  if (target.alternatives?.includes(actual.text) || actual.alternatives?.includes(target.text) ||
      soundAlikes.some(group => group.includes(target.text) && group.includes(actual.text))) return 'tentative'
  return 'different'
}

export function align(reference: string, transcript: string) {
  const referenceWords = words(reference)
  const expected = normalize(referenceWords)
  const heard = normalize(words(transcript))
  if (!expected.length) throw new Error('A reference sentence is required.')
  if (!heard.length) return null
  const width = heard.length + 1
  const editCost = expected.length + heard.length + 1
  // Weighted costs preserve exact words under ties without making uncertain words
  // count as correct. The reported error rate below uses full edit counts.
  const matrix = new Uint32Array((expected.length + 1) * width)
  const moves = new Uint8Array(matrix.length)
  for (let row = expected.length; row >= 0; row--) {
    for (let col = heard.length; col >= 0; col--) {
      const index = row * width + col
      if (row === expected.length && col === heard.length) continue
      const expectedToken = expected[row]
      const heardToken = heard[col]
      const match = expectedToken && heardToken ? relation(expectedToken, heardToken) : 'different'
      const diagonal = expectedToken && heardToken
        ? matrix[index + width + 1] + (match === 'exact' ? 0 : editCost + Number(match === 'different')) : Infinity
      const missing = expectedToken ? matrix[index + width] + editCost : Infinity
      const extra = heardToken ? matrix[index + 1] + editCost : Infinity
      const best = Math.min(diagonal, missing, extra)
      matrix[index] = best
      if (diagonal === best) moves[index] = 1
      else moves[index] = missing === best ? 2 : 3
    }
  }
  const states = new Array<WordState>(referenceWords.length).fill('exact')
  const edits: WordEdit[] = []
  const rank = { exact: 0, tentative: 1, different: 2, missing: 3 }
  let lastTarget = -1
  let lastExactHeard = -1
  for (let row = 0, col = 0; row < expected.length || col < heard.length;) {
    const move = moves[row * width + col]
    if (move === 3) {
      edits.push({ kind: 'extra', heard: heard[col++].text })
      continue
    }
    const wanted = expected[row++]
    const actual = move === 1 ? heard[col++] : undefined
    const state = actual ? relation(wanted, actual) : 'missing'
    if (rank[state] > rank[states[wanted.source]]) states[wanted.source] = state
    if (actual) {
      lastTarget = wanted.source
      if (row === expected.length && state === 'exact') lastExactHeard = col - 1
    }
    const label = wanted.alternatives ? wanted.alternatives.join('/') : wanted.text
    edits.push(state === 'missing' ? { kind: 'missing', expected: label }
      : { kind: state === 'exact' ? 'match' : state === 'tentative' ? 'tentative' : 'substitution',
          expected: label, heard: actual?.text })
  }
  const wer = edits.filter(edit => edit.kind !== 'match').length / expected.length
  const score = wer === 0 ? 100 : Math.max(0, Math.min(99, Math.round(100 * (1 - wer))))
  return {
    wer, score, edits, states, lastTarget,
    reachedEnd: lastExactHeard >= 0 && lastExactHeard >= heard.length - 2,
  }
}
