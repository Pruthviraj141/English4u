import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { composeScene, sceneTermObserved } from '../src/lib/scene-catalog.ts'

test('sentence objects follow actual wording before broad topic defaults', () => {
  assert.equal(composeScene('My cat sleeps beside the notebook.', 'travel').scene, 'nature')
  assert.deepEqual(composeScene('The dog waits beside the train.', 'food').objects.map(item => item.kind), ['dog', 'train'])
  assert.equal(sceneTermObserved(['train'], 'I missed the training'), false)
  assert.equal(sceneTermObserved(['train'], 'I missed the train'), true)
  const trainAfterVerb = composeScene('I train to the train station.', 'everyday')
  assert.equal(trainAfterVerb.objects.find(object => object.kind === 'train')?.position, 4)
})

test('every bundled sentence and prompt receives bounded deterministic picture cues', t => {
  const read = name => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url)))
  const texts = [...read('sentences'), ...read('conversation'), ...read('prompts'),
    ...read('connected').flatMap(item => item.lines.map(([text]) => ({ text, topic: item.topic }))),
    ...Object.entries(read('daily')).flatMap(([topic, texts]) => texts.map(text => ({ topic, text }))),
    ...read('journey').chapters.flatMap(chapter => chapter.levels.flatMap(level => level.sentences))]
  let contextual = 0
  const kinds = new Set()
  for (const item of texts) {
    const scene = composeScene(item.text, item.topic || '')
    assert.deepEqual(scene, composeScene(item.text, item.topic || ''))
    assert.ok(scene.objects.length >= 1 && scene.objects.length <= 3)
    contextual += Number(scene.contextual)
    scene.objects.forEach(object => kinds.add(object.kind))
  }
  t.diagnostic(`${texts.length} entries covered; ${contextual} explicit vocabulary compositions; ${texts.length - contextual} context fallbacks; ${kinds.size} object kinds.`)
})

test('ambiguous everyday verbs do not invent literal objects or affirmative actions', () => {
  for (const text of ['I left the job.', 'They train every day.', 'Check whether these values match.', 'Call it a day.', 'The keys to success.', 'This could be a game changer.']) {
    const result = composeScene(text, 'everyday')
    assert.ok(!result.objects.some(object => ['train', 'map', 'phone', 'ball', 'house'].includes(object.kind)), text)
  }
  assert.equal(composeScene('The dog is not running.', 'everyday').motionAllowed, false)
  assert.equal(composeScene('My bicycle is beside the door.', 'travel').objects[0].kind, 'bicycle')
})

test('new pictures describe concrete sentence wording and preserve negation', () => {
  for (const [text, kind] of [
    ['We missed the last bus.', 'bus'], ['Can I exchange this shirt?', 'shirt'],
    ['The weather is supposed to be nice.', 'sun'], ['My mother was a student.', 'family'],
    ['Have you been sleeping better?', 'bed'],
  ]) assert.equal(composeScene(text, 'everyday').objects[0].kind, kind)
  assert.ok(!composeScene('She is busy with her career.', 'work').objects.some(object => object.kind === 'bus'))
  assert.equal(composeScene('The bus is not moving.', 'travel').motionAllowed, false)
  assert.equal(composeScene('Could you open the window?', 'everyday').objects[0].kind, 'window')
  assert.equal(composeScene('I want to buy a new chair.', 'shopping').objects[0].kind, 'chair')
  const specificAfterGeneric = composeScene('I have an idea to buy a chair.', 'shopping')
  assert.equal(specificAfterGeneric.scene, 'conversation')
  assert.equal(specificAfterGeneric.focal, 'chair')
  assert.deepEqual(specificAfterGeneric.objects.map(object => object.kind), ['idea', 'chair'])
  const fallback = composeScene('I would like to practice today.', 'shopping')
  assert.equal(fallback.scene, 'travel')
  assert.equal(fallback.focal, undefined)
  assert.equal(fallback.objects[0].kind, 'bag')
  assert.equal(composeScene('There is little room for error.', 'everyday').objects[0].kind, 'people')
  assert.ok(!composeScene('The Windows update needs a restart.', 'technology').objects.some(object => object.kind === 'window'))
  assert.ok(!composeScene('This is a window of opportunity.', 'everyday').objects.some(object => object.kind === 'window'))
})
