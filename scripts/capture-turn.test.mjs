import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferedSpeechUnavailable, NoSpeech, startCapture } from '../src/lib/capture-turn.ts'

function fixture() {
  const listeners = new Map()
  const events = []
  const emit = (name, payload) => listeners.get(name)?.forEach(handler => handler(payload))
  let id
  let buffered
  const bridge = {
    async addListener(name, handler) {
      if (!listeners.has(name)) listeners.set(name, new Set())
      listeners.get(name).add(handler)
      return { async remove() { listeners.get(name).delete(handler) } }
    },
    async arm(options) {
      id = options.turnId
      buffered = options.buffered
      events.push('arm')
      state('armed')
      if (buffered) state('recognizerReady')
    },
    async openGate() {
      events.push('gate')
      state('gateOpened')
    },
    async stop() { events.push('stop') },
    async cancel({ turnId }) {
      events.push('cancel')
      emit('listeningState', { state: 'stopped', reason: 'forceStop', turnId })
    },
  }
  function state(state, fields = {}, turnId = id) {
    emit('listeningState', { ...fields, state, turnId })
  }
  return {
    bridge, events, state, get id() { return id },
    words(text, final = false, turnId = id) { emit('transcript', { turnId, text, final }) },
    level(level, turnId = id) { emit('audioLevel', { level, turnId }) },
    get listenerCount() { return [...listeners.values()].reduce((sum, group) => sum + group.size, 0) },
  }
}
const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let end; const startAfter = new Promise(resolve => { end = resolve }); return { startAfter, end } }

test('arms before playback ends, gates immediately, and keeps the first and final words', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let time = 0
  t.mock.method(performance, 'now', () => time)
  const f = fixture()
  const narration = deferred()
  const trace = []
  const partial = []
  let ready
  let endedAt
  const round = startCapture(f.bridge, 'en-IN', true, 20, () => { ready = time }, () => {}, {
    buffered: true, startAfter: narration.startAfter, targetText: 'Please wait for me.',
    onPartial: text => partial.push(text), onTiming: event => trace.push([event, time]),
  })
  await flush()
  assert.deepEqual(f.events, ['arm'])
  f.words('Narration leak')
  assert.equal(ready, undefined)
  assert.deepEqual(partial, [])
  time = endedAt = 1100
  narration.end()
  await flush()
  assert.deepEqual(f.events, ['arm', 'gate'])
  assert.equal(ready, undefined)
  time += 5
  f.state('captureAccepted')
  f.words('Please')
  f.words('Please wait for')
  f.words('Please wait for me')
  assert.equal(ready - endedAt, 5)
  assert.deepEqual(partial, ['Please', 'Please wait for', 'Please wait for me'])
  round.finish()
  assert.equal(f.events.at(-1), 'stop')
  f.words('Please wait for me.', true)
  f.state('stopped', { reason: 'userStop' })
  assert.deepEqual(await round.result, { text: 'Please wait for me.', seconds: .4, endedNaturally: false, final: true })
  assert.equal(f.listenerCount, 0)
  assert.ok(trace.some(([event]) => event === 'providerFinal'))
  t.diagnostic('Deterministic fixture: playback end → gate dispatch 0 ms, playback end → first accepted PCM 5 ms.')
})

test('steady energy without words still reaches the 6.5 s no-speech drain', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = fixture()
  const capture = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {}, { buffered: true })
  await flush()
  f.state('captureAccepted')
  for (let tick = 0; tick < 65; tick++) {
    t.mock.timers.tick(99)
    f.level(.37)
  }
  assert.ok(!f.events.includes('stop'))
  t.mock.timers.tick(65)
  assert.ok(f.events.includes('stop'))
  const quiet = assert.rejects(capture.result, NoSpeech)
  f.state('stopped', { reason: 'userStop' })
  await quiet
  assert.equal(f.listenerCount, 0)
})

test('a mid-sentence pause remains open, then a complete tail drains and accepts corrections', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let time = 1
  t.mock.method(performance, 'now', () => time)
  const f = fixture()
  const round = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {}, {
    buffered: true, targetText: 'I will send the file after lunch.',
  })
  await flush()
  f.state('captureAccepted')
  f.words('I will send')
  time += 3500
  t.mock.timers.tick(3500)
  assert.ok(!f.events.includes('stop'))
  f.words('I will send the file after lunch')
  time += 640
  t.mock.timers.tick(640)
  f.words('I will send the file after lunch.')
  assert.ok(!f.events.includes('stop'))
  time += 10
  t.mock.timers.tick(10)
  assert.ok(f.events.includes('stop'))
  f.words('I will send the file after dinner.', true)
  f.state('stopped', { reason: 'userStop' })
  assert.equal((await round.result).text, 'I will send the file after dinner.')
})

test('Android timeout with words preserves the unfinished transcript for continuation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = fixture()
  const round = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {}, {
    targetText: 'I will wait here.',
  })
  await flush()
  f.state('recognizerReady')
  f.words('I will wait')
  f.state('stopped', { reason: 'error', errorCode: 'ERROR_SPEECH_TIMEOUT' })
  assert.deepEqual(await round.result, { text: 'I will wait', seconds: .4, endedNaturally: true, final: false })
  assert.equal(f.listenerCount, 0)
})

test('a failed arm waits for playback; direct recognition uses its actual readiness event', async () => {
  const failed = fixture()
  failed.bridge.arm = async () => { throw new Error('no pipe') }
  const narration = deferred()
  const attempt = startCapture(failed.bridge, 'en-IN', true, 20, () => {}, () => {},
    { buffered: true, startAfter: narration.startAfter })
  let failedEarly = false
  const rejected = attempt.result.catch(error => { failedEarly = true; return error })
  await flush()
  assert.equal(failedEarly, false)
  narration.end()
  assert.ok(await rejected instanceof BufferedSpeechUnavailable)
  assert.equal(failed.listenerCount, 0)

  const direct = fixture()
  const nextNarration = deferred()
  let ready = false
  const next = startCapture(direct.bridge, 'en-IN', true, 20, () => { ready = true }, () => {}, {
    startAfter: nextNarration.startAfter,
  })
  await flush()
  assert.deepEqual(direct.events, ['arm'])
  assert.equal(ready, false)
  nextNarration.end()
  await flush()
  assert.equal(ready, false)
  direct.state('recognizerReady')
  assert.equal(ready, true)
  direct.words('My answer', true)
  direct.state('stopped', { reason: 'results' })
  assert.equal((await next.result).text, 'My answer')
})

test('twenty-five successive turns ignore stale events, preserve corrections, and release listeners', async () => {
  const f = fixture()
  let oldId
  for (let turn = 0; turn < 25; turn++) {
    const partials = []
    const capture = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {},
      { buffered: true, onPartial: text => partials.push(text) })
    await flush()
    if (oldId !== undefined) {
      f.words('old turn', true, oldId)
      f.state('stopped', { reason: 'results' }, oldId)
      f.level(1, oldId)
    }
    f.state('captureAccepted')
    f.words('I can make it')
    f.words("I can't make it", true)
    f.state('stopped', { reason: 'results' })
    assert.equal((await capture.result).text, "I can't make it")
    assert.deepEqual(partials, ['I can make it', "I can't make it"])
    assert.equal(f.listenerCount, 0)
    oldId = f.id
  }
})

test('pause/background cancellation before playback end cannot open a late gate', async () => {
  const f = fixture()
  const narration = deferred()
  let ready = false
  const capture = startCapture(f.bridge, 'en-IN', true, 20, () => { ready = true }, () => {},
    { buffered: true, startAfter: narration.startAfter })
  await flush()
  const stopped = assert.rejects(capture.result, /stopped/)
  await capture.cancel()
  await stopped
  narration.end()
  await flush()
  assert.equal(ready, false)
  assert.ok(!f.events.includes('gate'))
  assert.equal(f.listenerCount, 0)
})

test('meter and empty transcript events cannot signal readiness, and focus loss discards speech', async () => {
  const f = fixture()
  let ready = false
  const capture = startCapture(f.bridge, 'en-IN', true, 20, () => { ready = true }, () => {})
  const interrupted = assert.rejects(capture.result, /Audio was interrupted/)
  await flush()
  f.level(.75)
  f.words('…')
  assert.equal(ready, false)
  f.state('recognizerReady')
  assert.equal(ready, true)
  f.words('Some unconfirmed words')
  f.state('stopped', { reason: 'error', errorCode: 'AUDIO_FOCUS_LOST' })
  f.words('New words from an interrupted recognizer', true)
  await interrupted
  assert.equal(f.listenerCount, 0)
})


test('permission denial while arming cancels the turn before the example ends', async () => {
  const f = fixture()
  const narration = deferred()
  f.bridge.arm = async () => { throw Object.assign(new Error(), { code: 'MIC_PERMISSION_LOST' }) }
  const capture = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {},
    { buffered: true, startAfter: narration.startAfter })
  await assert.rejects(capture.result, /Microphone access was lost/)
  assert.equal(f.listenerCount, 0)
  narration.end()
  await flush()
  assert.ok(!f.events.includes('gate'))
})

test('a route change clears the active turn without accepting partial speech', async () => {
  const f = fixture()
  const capture = startCapture(f.bridge, 'en-IN', true, 20, () => {}, () => {}, { buffered: true })
  const interrupted = assert.rejects(capture.result, /The microphone changed/)
  await flush()
  f.state('captureAccepted')
  f.words('Some incomplete words')
  f.state('stopped', { reason: 'error', errorCode: 'MIC_ROUTE_CHANGED' })
  f.words('A late result', true)
  await interrupted
  assert.equal(f.listenerCount, 0)
})
