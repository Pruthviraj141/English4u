import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { align, words } from '../src/lib/scoring.ts'
import { nextStage } from '../src/features/practice/state.ts'

const data = name => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url)))
const sentences = data('sentences')
const prompts = data('prompts')
const topics = data('topics')
const levels = new Set(['beginner', 'intermediate', 'advanced'])

test('lesson data has unique text, usable length filters and verified source fields', () => {
  const ids = new Set()
  const texts = new Set()
  for (const item of [...sentences, ...prompts]) {
    assert.ok(item.id && !ids.has(item.id), item.id)
    ids.add(item.id)
    assert.ok(topics.some(topic => topic.id === item.topic), item.id)
    assert.ok(levels.has(item.difficulty), item.id)
    const tokens = words(item.text)
    const text = tokens.join(' ')
    assert.ok(text && !texts.has(text), item.id)
    texts.add(text)
    if (item.mode) {
      assert.ok(item.hint?.trim())
      if (item.mode === 'interview') assert.ok(item.outline?.trim())
      continue
    }
    assert.equal(item.wordCount, tokens.length, item.id)
    assert.ok(tokens.length >= 4 && tokens.length <= 28, item.id)
    assert.equal(item.length, tokens.length <= 8 ? 'short' : tokens.length <= 15 ? 'medium' : 'long')
    assert.ok(item.tags?.length, item.id)
    if (item.source === 'corpus') {
      assert.match(item.sourceId, /^\d+$/)
      assert.equal(item.sourceUrl, `https://tatoeba.org/en/sentences/show/${item.sourceId}`)
      assert.equal(item.license, 'CC0 1.0')
      assert.ok(item.contributor?.trim())
    } else assert.equal(item.source, 'original')
  }
  assert.equal(topics.length, 12)
  assert.ok(sentences.filter(item => item.source === 'corpus').length >= 144)
  for (const topic of topics) {
    for (const level of levels) {
      const subset = sentences.filter(item => item.topic === topic.id && item.difficulty === level)
      assert.equal(subset.length, 8, `${topic.id}, ${level}`)
      assert.equal(new Set(subset.map(item => item.length)).size, 3, `${topic.id}, ${level}`)
      assert.equal(prompts.filter(item => item.mode === 'free' && item.topic === topic.id && item.difficulty === level).length, 1)
    }
  }
  for (const topic of ['hr', 'technical']) {
    assert.equal(prompts.filter(item => item.mode === 'interview' && item.topic === topic).length, 18)
  }
})

test('word alignment preserves negation and reports real edit operations', () => {
  assert.equal(align('I won’t need two tickets.', 'i will not need 2 tickets').score, 100)
  assert.equal(align('I did not go.', 'I did go.').edits.find(edit => edit.kind === 'missing').expected, 'not')
  assert.equal(align('Please wait here.', 'Please wait there today.').score, 33)
  assert.equal(align('Please wait here.', 'Please wait there today.').edits.filter(edit => edit.kind === 'extra').length, 1)
  assert.equal(align('Go.', 'You should stay right here.').score, 0)
  assert.equal(align('Please try again.', ''), null)
  assert.throws(() => align('', 'hello'))
})

test('session transitions keep terminal states and reject duplicate mic starts', () => {
  assert.equal(nextStage('ready', 'listening'), 'ready')
  assert.equal(nextStage('playing', 'preparing'), 'preparing')
  assert.equal(nextStage('preparing', 'listening'), 'listening')
  assert.equal(nextStage('listening', 'preparing'), 'preparing')
  assert.equal(nextStage('ready', 'countdown'), 'countdown')
  assert.equal(nextStage('listening', 'paused'), 'paused')
  assert.equal(nextStage('processing', 'review'), 'review')
  assert.equal(nextStage('review', 'completed'), 'completed')
  assert.equal(nextStage('completed', 'ready'), 'completed')
})
