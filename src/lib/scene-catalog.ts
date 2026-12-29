import { words } from './scoring.ts'

export type Scene = 'travel' | 'food' | 'study' | 'work' | 'nature' | 'conversation'
export type ObjectKind = 'train' | 'plane' | 'dog' | 'cat' | 'bird' | 'clock' | 'book' | 'cup' | 'phone' | 'house' | 'tree' | 'letter' | 'bag' | 'ball' | 'idea' | 'people' | 'checklist' | 'calendar' | 'map' | 'computer'
interface ObjectRule { kind: ObjectKind; scene: Scene; terms: string[]; cue: string }
const rule = (kind: ObjectKind, scene: Scene, terms: string, cue: string): ObjectRule =>
  ({ kind, scene, terms: terms.split(' '), cue })

export const sceneObjects = [
  rule('train', 'travel', 'train trains railway station platform metro bus buses', 'Picture the journey as you say the sentence.'),
  rule('plane', 'travel', 'plane planes flight flights airport boarding passport abroad', 'Imagine where the journey begins and ends.'),
  rule('dog', 'nature', 'dog dogs puppy puppies pet pets', 'Picture who is doing the action.'),
  rule('cat', 'nature', 'cat cats kitten kittens', 'Follow the action in the sentence.'),
  rule('bird', 'nature', 'bird birds flying flew wings', 'Imagine the movement as you speak.'),
  rule('clock', 'conversation', 'time clock clocks hour hours minute minutes early late earlier later morning evening', 'Pay attention to when the action happens.'),
  rule('book', 'study', 'book books notebook notes study studying college lecture exam lesson read reading library', 'Try the sentence in natural groups of words.'),
  rule('cup', 'food', 'tea coffee cup cups drink drinks breakfast lunch dinner restaurant meal food cooking kitchen', 'Picture yourself ordering or sharing a meal.'),
  rule('phone', 'work', 'phone phones call calls calling message messages mobile screen app online internet', 'Imagine saying this to the person on the call.'),
  rule('house', 'conversation', 'house houses home room rooms apartment door keys neighbour neighbors family', 'Picture the place and the people there.'),
  rule('tree', 'nature', 'tree trees garden gardens park forest rain weather outdoors walk walking', 'Imagine the place as you speak.'),
  rule('letter', 'work', 'email emails letter letters report reports document documents form forms file files send sent', 'Notice what is being sent and to whom.'),
  rule('bag', 'travel', 'bag bags shopping shop store buy bought price cost costs budget spend payment receipt refund money ticket tickets suitcase luggage', 'Imagine the exchange as you speak.'),
  rule('ball', 'nature', 'ball football cricket game games sport sports team match play playing', 'Picture who is playing and what happens.'),
  rule('idea', 'work', 'idea ideas think thought suggest suggestion solution problem decide decision explain reason', 'Pause briefly between your point and your reason.'),
  rule('checklist', 'work', 'check checked checking checklist list task tasks steps process project projects test tests plan plans requirements feedback', 'Identify the task or the detail being checked.'),
  rule('calendar', 'conversation', 'calendar date dates week weeks month months yesterday tomorrow appointment schedule scheduled deadline deadlines monday tuesday wednesday thursday friday saturday sunday', 'Picture when it happens.'),
  rule('map', 'travel', 'map maps directions route road roads street streets address corner left nearby distance arrive destination entrance exit', 'Picture the location or route as you say it.'),
  rule('computer', 'work', 'computer computers laptop laptops keyboard software code coding programming database data version system input server servers download upload website websites design', 'Picture the tool and what it is used for.'),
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
    const matched = tokens.filter(token => entry.terms.includes(token))
    return matched.length ? [{ kind: entry.kind, terms: [...new Set(matched)], cue: entry.cue, scene: entry.scene,
      position: tokens.findIndex(token => entry.terms.includes(token)) }] : []
  }).sort((a, b) => a.position - b.position).slice(0, 3)
  const specific = objects.find(object => !['clock', 'calendar', 'idea', 'people'].includes(object.kind))
  const scene = specific?.scene ?? objects[0]?.scene ?? (Object.hasOwn(topicScenes, topic) ? topicScenes[topic] : 'conversation')
  const contextual = objects.length > 0
  if (!contextual) {
    const kind = fallback[scene]
    const entry = sceneObjects.find(item => item.kind === kind)!
    objects.push({ kind, terms: [], cue: entry.cue, scene, position: -1 })
  }
  return { scene, objects, contextual }
}

export function sceneTermObserved(terms: readonly string[], transcript: string) {
  const actual = new Set(words(transcript))
  return terms.some(term => actual.has(term))
}
