import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { countPractice, practiceTotals } from '../src/lib/practice-totals.ts'
import { align, words } from '../src/lib/scoring.ts'
import { COMPLETE_TRANSCRIPT_CAP_MS, NO_SPEECH_TIMEOUT_MS, adaptiveVoiceThresholds, endpointSilenceMs, isSentenceLikelyComplete, resolveSpeechMode, sentenceProgress, shouldContinueShadowing, joinSpeechTurns } from '../src/lib/speech-endpoint.ts'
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

test('Fluency Journey contains its complete authored curriculum and valid metadata', () => {
  const { version, chapters } = data('journey')
  const grammar = data('journey-grammar')
  assert.equal(version, 1)
  assert.equal(chapters.length, 10)
  assert.equal(new Set(chapters.map(chapter => chapter.id)).size, 10)
  const levels = new Set()
  const ids = new Set()
  const used = new Set()
  const normalise = text => words(text).join(' ')
  const texts = new Set([
    ...[...sentences, ...prompts, ...data('conversation')].map(item => normalise(item.text)),
    ...data('connected').flatMap(lesson => lesson.lines.map(([text]) => normalise(text))),
  ])
  const word = text => typeof text === 'string' && text.trim().length > 0
  for (const [chapterOffset, chapter] of chapters.entries()) {
    assert.ok(word(chapter.title) && word(chapter.note))
    assert.equal(chapter.levels.length, 10)
    for (const [levelOffset, level] of chapter.levels.entries()) {
      const number = 10 * chapterOffset + levelOffset + 1
      assert.equal(level.number, number)
      assert.equal(level.id, `journey-${String(number).padStart(3, '0')}`)
      assert.ok(!levels.has(level.id), level.id)
      levels.add(level.id)
      assert.ok([level.title, level.objective, level.articulation, level.speakingChallenge].every(word), level.id)
      assert.ok(['casual', 'neutral', 'professional'].includes(level.register), level.id)
      assert.ok(level.grammarFocus.length >= 1 && level.grammarFocus.length <= 3, level.id)
      assert.ok(level.expressions.length >= 2 && level.expressions.length <= 3 && level.expressions.every(word), level.id)
      for (const key of level.grammarFocus) {
        assert.ok(Object.hasOwn(grammar, key), key)
        used.add(key)
      }
      assert.equal(level.sentences.length, 10)
      for (const [index, sentence] of level.sentences.entries()) {
        assert.equal(sentence.id, `${level.id}-${String(index + 1).padStart(2, '0')}`)
        assert.ok(!ids.has(sentence.id), sentence.id)
        ids.add(sentence.id)
        assert.match(sentence.text, /^[A-Z].+[.!?]$/u)
        const tokens = words(sentence.text)
        assert.ok(tokens.length >= 8 && tokens.length <= 32 && !sentence.text.includes('/'), sentence.id)
        const text = normalise(sentence.text)
        assert.ok(!texts.has(text), sentence.id)
        texts.add(text)
      }
    }
  }
  assert.equal(levels.size, 100)
  assert.equal(ids.size, 1000)
  for (const time of ['present', 'past', 'future']) {
    for (const aspect of ['simple', 'continuous', 'perfect', 'perfect_continuous']) {
      assert.ok(used.has(`${time}_${aspect}`), `${time}_${aspect}`)
    }
  }
})

test('sentence-aware speech endpointing prevents premature mid-sentence cutoff', () => {
  const target = 'I really enjoy walking in the park after work every evening.'
  assert.equal(NO_SPEECH_TIMEOUT_MS, 6500)
  assert.equal(COMPLETE_TRANSCRIPT_CAP_MS, 1150)
  // Mid-sentence pause keeps comfortable human breathing room.
  assert.equal(isSentenceLikelyComplete(target, 'I really enjoy'), false)
  assert.equal(endpointSilenceMs(true, 3, false, 0.3), 2400)
  assert.equal(endpointSilenceMs(true, 1, false, 0.1), 3200)
  assert.equal(endpointSilenceMs(true, 6, false, 0.55), 2400)
  assert.equal(endpointSilenceMs(true, 9, false, 0.8), 1800)
  // A complete tail waits briefly. Near-complete partial results keep listening.
  assert.equal(sentenceProgress(target, 'I really enjoy walking in the park after work every evening').isInstantDone, true)
  assert.equal(sentenceProgress(target, 'I really enjoy walking in park after work every evenin').isInstantDone, false)
  assert.equal(isSentenceLikelyComplete(target, 'I really enjoy walking in park after work every evening'), false)
  assert.equal(endpointSilenceMs(true, 11, true, 1), 650)
  assert.equal(endpointSilenceMs(true, 10, true, .86), 950)
  assert.equal(isSentenceLikelyComplete(target, 'I really enjoy walking in the park after work every'), false)
  assert.equal(isSentenceLikelyComplete('The report is on the desk near my other desk.', 'The report is on the desk'), false)
  assert.equal(shouldContinueShadowing(target, 'I really enjoy walking in the park'), true)
  assert.equal(shouldContinueShadowing('I really enjoy taking a long walk in the park after work every evening.', 'I really'), true)
  assert.equal(shouldContinueShadowing(target, 'I really enjoy walking in the park after work every'), true)
  assert.equal(shouldContinueShadowing(target, 'I really enjoy walking in the park after work every morning'), false)
  assert.equal(shouldContinueShadowing(target, 'I really enjoy walking in the park after work every evening'), false)
  assert.equal(joinSpeechTurns('I will send', 'the file after lunch.'), 'I will send the file after lunch.')
  assert.equal(joinSpeechTurns('I will send', 'I will send the file shortly.'), 'I will send I will send the file shortly.')
  assert.equal(align('Go go now', joinSpeechTurns('Go', 'go now')).score, 100)
  // Short sentences require full completion.
  assert.equal(isSentenceLikelyComplete('Good morning.', 'Good'), false)
  assert.equal(sentenceProgress('Good morning.', 'Good morning').isInstantDone, true)
  // Free speaking stays generous during thinking pauses.
  assert.equal(endpointSilenceMs(false, 8, false), 2900)
  // Adaptive noise floor catches soft openings while staying above ambient noise.
  const quiet = adaptiveVoiceThresholds(0.05)
  const noisy = adaptiveVoiceThresholds(0.24)
  assert.ok(noisy.on > quiet.on && noisy.hold > quiet.hold)
  assert.ok(quiet.on >= 0.18 && noisy.on <= 0.42)

})

test('live and final word alignment share ordered evidence without upgrading near matches', () => {
  assert.deepEqual(sentenceProgress('I like warm tea', 'i like tea').states, ['exact', 'exact', 'missing', 'exact'])
  assert.deepEqual(sentenceProgress("I've got two files", 'I have got 2 files').states, Array(4).fill('exact'))
  assert.equal(align("I can’t go", 'I can not go').score, 100)
  assert.equal(align('I can go', 'I cannot go').score < 100, true)
  assert.equal(isSentenceLikelyComplete('I can go', 'I cannot go'), false)
  assert.equal(align('We would take the metro', "we'd take the metro").score, 100)
  assert.equal(align('I would read it', "I'd read it").states[1], 'tentative')
  assert.equal(align('I forgot the weather', 'I forgot the whether').states.at(-1), 'tentative')
  assert.equal(align('I forgot the weather', 'I forgot the whether').score, 75)
  assert.ok(align('Bring twenty-one files', 'Bring 21 files').score === 100)
  assert.equal(align('Raise it by twenty percent', 'Raise it by 20%').score, 100)
  assert.notEqual(align('The temperature is minus five', 'The temperature is 5').score, 100)
  assert.deepEqual(sentenceProgress('Please send the correct form', 'please send the form').states,
    ['exact', 'exact', 'exact', 'missing', 'exact'])
  assert.equal(align('I will wait', "I won't — I will wait").edits.filter(edit => edit.kind === 'extra').length, 3)
  assert.equal(align('Go go now', 'go now').edits.filter(edit => edit.kind === 'missing').length, 1)
  assert.deepEqual(align('Please wait here', 'wait').states, ['missing', 'exact', 'missing'])
  assert.equal(isSentenceLikelyComplete('Please wait here', 'wait here'), false)
  assert.equal(isSentenceLikelyComplete('Please wait here', 'please wait'), false)
  const longReference = Array(220).fill('word').join(' ')
  assert.equal(align(longReference, `not ${longReference}`).score, 99)
  assert.notEqual(align('She walked home', 'She walks home').score, 100)
})

test('resolveSpeechMode preserves offline en-IN and falls back gracefully on other devices', () => {
  // Devices with en-IN installed offline behave identically to before.
  assert.deepEqual(resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: true,
    installedLanguages: ['en-IN', 'en-US'],
    systemLanguages: ['en-IN', 'en-US'],
    allowNetwork: false,
  }), { offline: true, locale: 'en-IN', mode: 'offline' })

  // Android 13+ with another offline English pack stays 100% offline.
  assert.deepEqual(resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: true,
    installedLanguages: ['en-US'],
    systemLanguages: ['en-IN', 'en-US'],
    allowNetwork: false,
  }), { offline: true, locale: 'en-US', mode: 'offline-fallback' })

  // Android 12 or ROMs reporting no offline packs may use system recognition with opt-in.
  assert.deepEqual(resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: true,
    installedLanguages: [],
    systemLanguages: ['en-US'],
    allowNetwork: true,
  }), { offline: false, locale: 'en-US', mode: 'system' })

  assert.deepEqual(resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: true,
    installedLanguages: [],
    systemLanguages: [],
    allowNetwork: true,
  }), { offline: false, locale: 'en-IN', mode: 'system' })

  assert.throws(() => resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: true,
    installedLanguages: [],
    systemLanguages: ['en-IN', 'en-US'],
    allowNetwork: false,
  }), /could not verify an offline English speech pack/)

  // Device with no speech service at all gives a clear offline-listening message.
  assert.throws(() => resolveSpeechMode({
    requestedLocale: 'en-IN',
    available: false,
    installedLanguages: [],
    systemLanguages: [],
    allowNetwork: false,
  }), /unavailable/i)
})

test('each Daily Practice topic has at least 100 distinct selectable intermediate sentences', () => {
  const daily = data('daily')
  const links = data('daily-journey')
  const connected = data('connected')
  const conversation = data('conversation')
  const course = data('journey').chapters.flatMap(chapter => chapter.levels)
  const courseIds = new Set(course.flatMap(level => level.sentences.map(sentence => sentence.id)))
  const normal = text => words(text).join(' ')
  const seen = new Set([
    ...sentences.map(item => normal(item.text)),
    ...prompts.map(item => normal(item.text)),
    ...conversation.map(item => normal(item.text)),
    ...connected.flatMap(lesson => lesson.lines.map(([text]) => normal(text))),
    ...course.flatMap(level => level.sentences.map(item => normal(item.text))),
  ])
  const topicIds = topics.map(topic => topic.id)
  for (const [topic, texts] of Object.entries(daily)) {
    assert.ok(topicIds.includes(topic), topic)
    for (const text of texts) {
      assert.match(text, /^[A-Z].+[.!?]$/u)
      assert.ok(!seen.has(normal(text)), text)
      seen.add(normal(text))
    }
  }
  const counts = {}
  for (const topic of topicIds) {
    const link = links[topic]
    for (const number of link.levels ?? []) assert.ok(course.some(level => level.number === number), `Unknown level ${number}`)
    for (const id of link.sentences ?? []) assert.ok(courseIds.has(id), `Unknown sentence ${id}`)
    const texts = [
      ...[...sentences, ...conversation].filter(item => item.topic === topic && item.difficulty === 'intermediate' && !link.omit?.includes(item.id)).map(item => item.text),
      ...connected.filter(item => item.topic === topic && item.difficulty === 'intermediate').flatMap(item => item.lines.map(([text]) => text)),
      ...course.flatMap(level => level.sentences.filter(sentence =>
        link.levels?.includes(level.number) || link.sentences?.includes(sentence.id)).map(sentence => sentence.text)),
      ...daily[topic] ?? [],
    ]
    const cap = texts.filter(text => words(text).length >= 4 && words(text).length <= 28)
    const unique = new Set(cap.map(normal))
    assert.equal(unique.size, cap.length, topic)
    assert.ok(unique.size >= 100, `${topic} only has ${unique.size} eligible sentences`)
    counts[topic] = unique.size
  }
  console.log('Intermediate topic coverage:', counts)
})

test('unlimited refill waits without opening the microphone and can pause or finish', () => {
  assert.equal(nextStage('ready', 'refilling'), 'refilling')
  assert.equal(nextStage('refilling', 'listening'), 'refilling')
  assert.equal(nextStage('refilling', 'paused'), 'paused')
  assert.equal(nextStage('paused', 'refilling'), 'refilling')
  assert.equal(nextStage('refilling', 'ready'), 'ready')
  assert.equal(nextStage('refilling', 'completed'), 'completed')
})

test('practice totals persist effort incrementally while keeping partial results out of the score', () => {
  const totals = practiceTotals()
  for (let turn = 0; turn < 25; turn++) {
    countPractice(totals, { speech: 'Synthetic transcript', seconds: 2, evaluated: { score: 80 } }, '2026-12-30')
  }
  countPractice(totals, { speech: 'Partial transcript', seconds: 1, evaluated: { score: 25 }, finalTranscript: false }, '2026-12-31')
  countPractice(totals, { speech: 'Unfinished sentence', seconds: 1, evaluated: { score: 75 }, finalTranscript: true, incompleteSentence: true }, '2026-12-31')
  countPractice(totals, { speech: '', seconds: 0, evaluated: null, skipped: true }, '2026-12-31')
  assert.equal(totals.completed, 27)
  assert.equal(totals.seconds, 52)
  assert.equal(totals.scores / totals.scored, 80)
  assert.deepEqual(totals.days['2026-12-31'], { completed: 2, seconds: 2 })
  const snapshot = { ...totals, days: { ...totals.days } }
  countPractice(snapshot, { speech: 'Pending correction', seconds: 3, evaluated: { score: 100 } }, '2026-12-31')
  assert.equal(snapshot.completed, 28)
  assert.equal(totals.completed, 27)
  assert.equal(totals.days['2026-12-31'].completed, 2)
})

test('ordinary words that match object property names remain valid transcript tokens', () => {
  const text = 'The constructor sets the prototype.'
  assert.equal(align(text, text).score, 100)
})
