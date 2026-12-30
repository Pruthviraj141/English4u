import { words } from './scoring.ts'

export type Scene = 'travel' | 'food' | 'study' | 'work' | 'nature' | 'conversation'
export type ObjectKind = 'train' | 'plane' | 'dog' | 'cat' | 'bird' | 'clock' | 'book' | 'cup' | 'phone' | 'house' | 'tree' | 'letter' | 'bag' | 'ball' | 'idea' | 'people' | 'checklist' | 'calendar' | 'map' | 'computer' | 'umbrella' | 'bicycle' | 'camera' | 'music' | 'bus' | 'shirt' | 'sun' | 'bed' | 'family' | 'window' | 'chair'
interface ObjectRule { kind: ObjectKind; scene: Scene; terms: string[]; cue: string }
const rule = (kind: ObjectKind, scene: Scene, terms: string, cue: string): ObjectRule =>
  ({ kind, scene, terms: terms.split(' '), cue })

export const sceneObjects = [
  rule('window', 'conversation', 'window windows', 'Picture the place where you are making the request.'),
  rule('chair', 'conversation', 'chair chairs seat seats sofa sofas couch couches', 'Picture the place being offered or discussed.'),
  rule('bus', 'travel', 'bus buses taxi taxis', 'Picture the passengers, stop, and destination.'),
  rule('shirt', 'conversation', 'shirt shirts clothes clothing jacket jackets trousers shoes', 'Picture the clothing and the detail being described.'),
  rule('sun', 'nature', 'weather sunny sunshine sunrise sunset', 'Imagine the weather or time of day described.'),
  rule('bed', 'conversation', 'bed beds bedroom sleeping asleep', 'Picture the room and the person resting.'),
  rule('family', 'conversation', 'mother father sister brother parents grandparents grandmother grandfather', 'Imagine saying this to someone in your family.'),
  rule('train', 'travel', 'train trains railway metro', 'Picture the journey as you say the sentence.'),
  rule('plane', 'travel', 'plane planes flight flights airport boarding passport abroad', 'Imagine where the journey begins and ends.'),
  rule('dog', 'nature', 'dog dogs puppy puppies pet pets', 'Picture who is doing the action.'),
  rule('cat', 'nature', 'cat cats kitten kittens', 'Follow the action in the sentence.'),
  rule('bird', 'nature', 'bird birds sparrow parrot wings', 'Imagine the movement as you speak.'),
  rule('clock', 'conversation', 'time clock clocks hour hours minute minutes early late earlier later morning evening', 'Pay attention to when the action happens.'),
  rule('book', 'study', 'book books notebook textbooks textbook college lecture exam lesson library classroom campus syllabus', 'Try the sentence in natural groups of words.'),
  rule('cup', 'food', 'tea coffee cup cups drink drinks breakfast lunch dinner restaurant meal food cooking kitchen', 'Picture yourself ordering or sharing a meal.'),
  rule('phone', 'work', 'phone phones smartphone mobile voicemail', 'Imagine saying this to the person on the call.'),
  rule('house', 'conversation', 'house houses home apartment door neighbour neighbors family', 'Picture the place and the people there.'),
  rule('tree', 'nature', 'tree trees garden gardens park forest outdoors', 'Imagine the place as you speak.'),
  rule('letter', 'work', 'email emails letter letters report reports document documents form forms file files', 'Notice what is being sent and to whom.'),
  rule('bag', 'travel', 'bag bags shopping shop store price cost costs budget spend payment receipt refund money ticket tickets suitcase luggage', 'Imagine the exchange as you speak.'),
  rule('ball', 'nature', 'ball football cricket soccer tennis basketball sport sports', 'Picture who is playing and what happens.'),
  rule('idea', 'work', 'idea ideas think thought suggest suggestion solution problem decide decision explain reason', 'Pause briefly between your point and your reason.'),
  rule('checklist', 'work', 'check checked checking checklist list task tasks steps process project projects test tests plan plans requirements feedback', 'Identify the task or the detail being checked.'),
  rule('calendar', 'conversation', 'calendar date dates week weeks month months yesterday tomorrow appointment schedule scheduled deadline deadlines monday tuesday wednesday thursday friday saturday sunday', 'Picture when it happens.'),
  rule('map', 'travel', 'map maps directions route road roads street streets destination entrance exit', 'Picture the location or route as you say it.'),
  rule('computer', 'work', 'computer computers laptop laptops keyboard software coding programming database server servers website websites', 'Picture the tool and what it is used for.'),
  rule('umbrella', 'nature', 'rain rainy raining umbrella umbrellas storm storms drizzle', 'Picture the weather and what you need for it.'),
  rule('bicycle', 'travel', 'bike bikes bicycle bicycles cycling cyclist cyclists', 'Picture the journey and its pace.'),
  rule('camera', 'conversation', 'camera cameras photo photos photograph photographs photography picture pictures', 'Imagine the moment being captured.'),
  rule('music', 'conversation', 'music song songs guitar piano singing singer concert concerts', 'Picture the sound or performance described.'),
  rule('people', 'conversation', 'friend friends meet meeting together discuss conversation talk talking people introduce', 'Imagine a friendly person listening to you.'),
] as const
const topicScenes: Record<string, Scene> = {
  travel: 'travel', shopping: 'travel', food: 'food', college: 'study', workplace: 'work', technology: 'work', hr: 'work', technical: 'work',
}
const fallback: Record<Scene, ObjectKind> = {
  travel: 'bag', food: 'cup', study: 'book', work: 'idea', nature: 'tree', conversation: 'people',
}

export function composeScene(text: string, topic: string) {
  const tokens = words(text)
  const objects = sceneObjects.flatMap(entry => {
    const matched = tokens.filter((token, index) => {
      if (!entry.terms.includes(token)) return false
      if (token === 'bus' && ['busy', 'business'].includes(tokens[index + 1])) return false
      if (token === 'train' && ['i', 'we', 'they', 'you', 'to', 'will', 'can', 'must'].includes(tokens[index - 1])) return false
      if (token === 'park' && ['to', 'will', 'can', 'please'].includes(tokens[index - 1])) return false
      if (token === 'windows' && ['microsoft', 'operating', 'system', 'update', 'updates', 'version', 'driver'].some(word => word === tokens[index - 1] || word === tokens[index + 1])) return false
      if (token === 'window' && tokens[index + 1] === 'of' && ['opportunity', 'possibility'].includes(tokens[index + 2])) return false
      return true
    })
    return matched.length ? [{ kind: entry.kind, terms: [...new Set(matched)], cue: entry.cue, scene: entry.scene,
      position: tokens.findIndex(token => token === matched[0]) }] : []
  }).sort((a, b) => a.position - b.position).slice(0, 3)
  const negated = /\b(no|not|never|without|cannot|can't|don't|doesn't|didn't|isn't|wasn't|weren't|won't)\b/i.test(text)
  const genericKinds: ObjectKind[] = ['clock', 'calendar', 'idea', 'people']
  const specific = objects.find(object => !genericKinds.includes(object.kind)) ?? objects[0]
  const scene = specific?.scene ?? objects[0]?.scene ?? (Object.hasOwn(topicScenes, topic) ? topicScenes[topic] : 'conversation')
  const contextual = objects.length > 0
  if (!contextual) {
    const kind = fallback[scene]
    const entry = sceneObjects.find(item => item.kind === kind)!
    objects.push({ kind, terms: [], cue: entry.cue, scene, position: -1 })
  }
  return { scene, objects, contextual, focal: specific?.kind, motionAllowed: !negated }
}

export function sceneTermObserved(terms: readonly string[], transcript: string) {
  const actual = new Set(words(transcript))
  return terms.some(term => actual.has(term))
}
