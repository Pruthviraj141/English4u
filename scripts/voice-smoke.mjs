import { readFileSync } from 'node:fs'
import { composeScene } from '../src/lib/scene-catalog.ts'
import { mkdir } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const output = 'test-results/mobile'
const url = 'http://127.0.0.1:4173'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.ENGLISH4U_CHROMIUM_PATH })

// A quiet, deterministic WAV reaches the production Audio.play()/ended path.
// All recognizer data comes from the injected bridge below.
const rate = 16000
const fixtureAudio = Buffer.alloc(44 + rate * 2)
fixtureAudio.write('RIFF', 0)
fixtureAudio.writeUInt32LE(fixtureAudio.length - 8, 4)
fixtureAudio.write('WAVEfmt ', 8)
fixtureAudio.writeUInt32LE(16, 16)
fixtureAudio.writeUInt16LE(1, 20)
fixtureAudio.writeUInt16LE(1, 22)
fixtureAudio.writeUInt32LE(rate, 24)
fixtureAudio.writeUInt32LE(rate * 2, 28)
fixtureAudio.writeUInt16LE(2, 32)
fixtureAudio.writeUInt16LE(16, 34)
fixtureAudio.write('data', 36)
fixtureAudio.writeUInt32LE(rate * 2, 40)
for (let frame = 0; frame < rate; frame++) {
  const sample = Math.sin(frame * 2 * Math.PI * 234 / rate) * Math.sin(frame * Math.PI / rate) ** 2
  fixtureAudio.writeInt16LE(Math.round(sample * 250), 44 + frame * 2)
}

function androidFixture({ available, offline, granted, voicesReady }) {
  const events = []
  const subscriptions = new Map()
  let listenerId = 0
  let fixtureId = 0
  crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++fixtureId).padStart(12, '0')}`
  let current
  let active = true
  const mark = (event, details = {}) => events.push({ event, at: performance.now(), ...details })
  function emit(plugin, eventName, value) {
    for (const listener of subscriptions.values()) {
      if (listener.plugin === plugin && listener.eventName === eventName) listener.callback(value)
    }
  }
  const state = (state, turnId, details = {}) => emit('BufferedSpeech', 'listeningState',
    { state, turnId, nativeMs: performance.now(), ...details })
  const transcript = (text, final, turnId = current?.turnId) => emit('BufferedSpeech', 'transcript',
    { text, final, turnId, nativeMs: performance.now() })
  function finish(text, turnId = current?.turnId) {
    transcript(text, true, turnId)
    state('stopped', turnId, { reason: 'results' })
    if (current?.turnId === turnId) current = undefined
  }
  function finishPartial(text, turnId = current?.turnId) {
    transcript(text, false, turnId)
    state('stopped', turnId, { reason: 'userStop' })
    if (current?.turnId === turnId) current = undefined
  }
  function close(turnId = current?.turnId) {
    if (!current || current.turnId !== turnId) return
    mark('close', { turnId })
    current = undefined
    state('stopped', turnId, { reason: 'forceStop' })
  }

  const NativeAudio = window.Audio
  let playingClip
  window.Audio = function (source) {
    const audio = source === undefined ? new NativeAudio() : new NativeAudio(source)
    audio.addEventListener('playing', event => {
      playingClip = audio
      mark('playing', { at: event.timeStamp })
    }, { once: true })
    audio.addEventListener('ended', event => mark('ended', { at: event.timeStamp }), { once: true })
    return audio
  }
  window.Audio.prototype = NativeAudio.prototype

  const permission = granted ? 'granted' : 'denied'
  let narration
  let indiaVoiceInstalled = true
  const plugins = {
    App: { getState: () => ({ isActive: active }) },
    Preferences: {
      get: ({ key }) => ({ value: localStorage.getItem('CapacitorStorage.' + key) }),
      set: ({ key, value }) => localStorage.setItem('CapacitorStorage.' + key, value),
    },
    Haptics: { impact: () => {} },
    SystemBars: { setStyle: () => {} },
    DeviceNarrator: {
      getVoices: () => ({ ready: voicesReady, voices: voicesReady ? [
        { voiceURI: 'fixture-india-offline', lang: 'en-IN' },
        { voiceURI: 'fixture-britain-offline', lang: 'en-GB' },
      ].filter(voice => indiaVoiceInstalled || voice.lang !== 'en-IN') : [] }),
      stop: ({ id }) => {
        if (narration?.id !== id) return
        const stopped = narration
        narration = undefined
        stopped.clip.pause()
        stopped.reject(new Error('Narration stopped.'))
      },
      speak: async ({ id, voiceId }) => {
        mark('deviceVoice', { voiceId })
        if (voiceId === 'fixture-india-offline' && !indiaVoiceInstalled) {
          throw Object.assign(new Error('Voice data was removed.'), { code: 'VOICE_UNAVAILABLE' })
        }
        const clip = new Audio('/voice-fixture.mp3')
        await new Promise((resolve, reject) => {
          narration = { id, clip, reject }
          clip.addEventListener('playing', () => emit('DeviceNarrator', 'started', { id }), { once: true })
          clip.addEventListener('ended', resolve, { once: true })
          void clip.play().catch(reject)
        }).finally(() => { if (narration?.id === id) narration = undefined })
      },
    },
    SpeechRecognition: {
      available: () => ({ available: true }),
      checkPermissions: () => ({ speechRecognition: permission }),
      requestPermissions: () => ({ speechRecognition: permission }),
      getSupportedLanguages: () => ({ languages: ['en-IN', 'en-US'] }),
    },
    InstalledSpeech: { languages: () => ({ languages: offline ? ['en-IN'] : [] }) },
    BufferedSpeech: {
      checkBuffering: () => ({ available }),
      arm: options => {
        current = options
        mark('arm', options)
        state('armed', current.turnId)
        if (current.buffered) {
          state('recognizerReady', current.turnId)
          transcript('words from the example', false)
        }
      },
      openGate: ({ turnId }) => {
        if (current?.turnId !== turnId) throw new Error('Wrong turn opened')
        mark('gate', { turnId })
        state('gateOpened', turnId)
        setTimeout(() => {
          if (current?.turnId !== turnId) return
          mark('accept', { turnId })
          state(current.buffered ? 'captureAccepted' : 'recognizerReady', turnId)
        }, current.buffered ? 5 : 45)
      },
      stop: ({ turnId }) => {
        if (current?.turnId !== turnId) return
        state('stopped', turnId, { reason: 'userStop' })
        current = undefined
      },
      cancel: ({ turnId }) => close(turnId),
      close: () => close(),
    },
  }
  window.androidBridge = {}
  window.Capacitor = {
    PluginHeaders: Object.entries(plugins).map(([name, methods]) => ({
      name,
      methods: [...Object.keys(methods), 'removeListener'].map(method => ({ name: method, rtype: 'promise' }))
        .concat({ name: 'addListener', rtype: 'callback' }),
    })),
    nativeCallback: (plugin, _method, { eventName }, callback) => {
      subscriptions.set(++listenerId, { plugin, eventName, callback })
      return listenerId
    },
    nativePromise: async (plugin, method, options) => {
      if (method === 'removeListener') return subscriptions.delete(options.callbackId)
      return plugins[plugin][method](options)
    },
  }
  window.voiceFixture = {
    events, finish, finishPartial, transcript,
    get turnId() { return current?.turnId },
    get playingAudio() { return !!playingClip && !playingClip.paused && !playingClip.ended },
    back() { emit('App', 'backButton', { canGoBack: false }) },
    meter: level => emit('BufferedSpeech', 'audioLevel', { level, turnId: current?.turnId }),
    background() {
      active = false
      emit('App', 'appStateChange', { isActive: false })
    },
    interruptCapture(errorCode) {
      if (!current) return
      const id = current.turnId
      current = undefined
      state('stopped', id, { reason: 'error', errorCode })
    },
    finishVoiceLoading() {
      voicesReady = true
      emit('DeviceNarrator', 'engineReady', {})
    },
    removeIndiaVoice() { indiaVoiceInstalled = false },
    interruptVoice() {
      const stopped = narration
      if (!stopped) return
      narration = undefined
      stopped.clip.pause()
      stopped.reject(Object.assign(new Error('Narration was interrupted.'), { code: 'NARRATION_INTERRUPTED' }))
    },
    foreground() {
      active = true
      emit('App', 'appStateChange', { isActive: true })
    },
  }
}

async function launch({ width = 360, reduced = false, dark = false, available = true, offline = true, granted = true, voicesReady = true } = {}) {
  const page = await browser.newPage({
    viewport: { width, height: 820 }, isMobile: true, hasTouch: true,
    colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(10000)
  await page.route('**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: fixtureAudio }))
  await page.addInitScript(androidFixture, { available, offline, granted, voicesReady })
  await expect.poll(async () => { try { return (await page.goto(url))?.status() } catch { return 0 } }).toBe(200)
  await page.getByRole('textbox', { name: 'Your name' }).fill('Learner')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  if (dark) {
    await nav.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByLabel('Theme').selectOption('dark')
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(0, 0, 0)')
  }
  return page
}

async function startDaily(page, topic, manual = false) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Practice', exact: true }).click()
  await page.locator('.practice-shadowing').click()
  const picker = page.getByRole('dialog', { name: 'Choose your lesson' })
  await picker.getByRole('button', { name: topic, exact: true }).click()
  if (manual) {
    await picker.getByText('Practice settings', { exact: true }).click()
    await picker.getByRole('switch', { name: 'Advance automatically' }).uncheck()
  }
  await picker.getByRole('button', { name: 'Start shadowing' }).click()
  return page.locator('.speaking-stage')
}

async function shot(page, filename) {
  await page.evaluate(() => document.fonts.ready)
  const width = page.viewportSize().width
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  await page.screenshot({ path: `${output}/voice-${filename}.png`, animations: 'disabled' })
}

async function timing(page) {
  return page.evaluate(() => {
    const { events } = window.voiceFixture
    const ended = events.find(item => item.event === 'ended')
    const gate = events.find(item => item.event === 'gate')
    const accept = events.find(item => item.event === 'accept')
    const arm = events.find(item => item.event === 'arm')
    return {
      armBeforeEnd: arm.at < ended.at,
      gateMs: Math.round((gate.at - ended.at) * 10) / 10,
      acceptedMs: Math.round((accept.at - ended.at) * 10) / 10,
    }
  })
}

try {
  const samples = []
  for (const reduced of [false, true]) {
    const page = await launch({ width: 360, reduced })
    const stage = await startDaily(page, 'Travel', true)
    await expect(stage.locator('.vocabulary-object').first()).toBeVisible()
    const cueBounds = await stage.locator('.vocabulary-objects').boundingBox()
    const sentenceBounds = await stage.locator('.sentence-card').boundingBox()
    expect(cueBounds.y + cueBounds.height).toBeLessThanOrEqual(sentenceBounds.y)
    const cueLabels = stage.locator('.vocabulary-object span')
    await expect(cueLabels.first()).toBeVisible()
    expect(await cueLabels.evaluateAll(labels => labels.every(label => {
      if (/\s/.test(label.textContent.trim())) return true
      const word = document.createRange()
      word.selectNodeContents(label)
      return word.getClientRects().length === 1
    }))).toBe(true)
    await expect(stage).toHaveAttribute('data-pose', 'narrating')
    await expect(stage.locator('.mascot-narrate')).toBeVisible()
    await expect(stage.locator('.audio-controls')).toHaveAttribute('data-control', 'playing')
    if (!reduced) await shot(page, '360-travel-narrating')
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await expect(stage.locator('.mascot-attentive')).toBeVisible()
    await expect(stage.locator('.audio-controls')).toHaveAttribute('data-control', 'listening')
    await expect(stage.locator('.microphone .feedback-icon')).toHaveCSS('animation-name', reduced ? 'none' : 'feedback-enter')
    await expect(stage.locator('.heard-live')).toHaveCount(0)
    const measured = await timing(page)
    expect(measured.armBeforeEnd).toBe(true)
    expect(measured.gateMs).toBeGreaterThanOrEqual(0)
    expect(measured.gateMs).toBeLessThan(300)
    expect(measured.acceptedMs).toBeLessThan(300)
    samples.push({ reduced, ...measured })
    const sentence = await page.locator('.sentence-card h1').textContent()
    const opening = sentence.split(' ').slice(0, 3).join(' ')
    await page.evaluate(opening => { window.voiceFixture.transcript(opening, false); window.voiceFixture.meter(.61) }, opening)
    await expect(stage.locator('.heard-live').first()).toBeVisible()
    if (!reduced) await shot(page, '360-travel-listening')
    else {
      const motion = stage.locator('.scene-prop')
      await expect(motion).toHaveCSS('animation-name', 'none')
    }
    await page.evaluate(sentence => window.voiceFixture.finish('not ' + sentence), sentence)
    await expect(stage).toHaveAttribute('data-pose', 'retry')
    await expect(page.getByText(/% transcript match/)).toBeVisible()
    const matchedBeforeReplay = await stage.locator('.live-word.matched').count()
    expect(matchedBeforeReplay).toBeGreaterThan(0)
    const reviewArms = await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length)
    await page.getByRole('button', { name: 'Replay', exact: true }).click()
    await expect(stage).toHaveAttribute('data-pose', 'narrating')
    await expect(stage).toHaveAttribute('data-pose', 'retry')
    expect(await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length)).toBe(reviewArms)
    await expect(page.getByText(/% transcript match/)).toBeVisible()
    await expect(stage.locator('.live-word.matched')).toHaveCount(matchedBeforeReplay)
    const old = await page.evaluate(() => window.voiceFixture.events.find(item => item.event === 'arm').turnId)
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await page.evaluate(old => window.voiceFixture.finish('stale words', old), old)
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await page.getByRole('button', { name: 'Pause practice', exact: true }).click()
    await expect(stage).toHaveAttribute('data-pose', 'paused')
    const picture = stage.getByRole('button', { name: /Picture cue for/ }).first()
    await picture.click()
    await expect(picture).toHaveAttribute('aria-expanded', 'true')
    await expect(stage.locator('.scene-vocabulary-cue')).toBeVisible()
    await picture.click()
    await expect(stage.locator('.scene-vocabulary-cue')).toHaveCount(0)
    const arms = await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length)
    await page.getByRole('button', { name: 'Replay reference with the practice buddy' }).click()
    await expect(stage).toHaveAttribute('data-pose', 'narrating')
    await expect(stage).toHaveAttribute('data-pose', 'idle')
    if (await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length) !== arms) {
      throw new Error('Reference replay armed recognition')
    }
    await page.getByRole('button', { name: 'Start practice', exact: true }).click()
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await page.evaluate(sentence => window.voiceFixture.finish(sentence), sentence)
    await expect(stage).toHaveAttribute('data-pose', 'success')
    await expect(stage.locator('.audio-controls')).toHaveAttribute('data-control', 'complete')
    if (!reduced) {
      await shot(page, '360-travel-success')
      await page.getByRole('button', { name: 'Next item', exact: true }).click()
      await page.getByRole('button', { name: 'Start practice', exact: true }).click()
      await expect(stage).toHaveAttribute('data-pose', 'listening')
      const opening = (await stage.locator('h1').textContent()).split(' ').slice(0, 3).join(' ')
      await page.evaluate(opening => window.voiceFixture.finishPartial(opening), opening)
      await expect(stage.getByText('Android returned a partial transcript.', { exact: true })).toBeVisible()
      await expect(stage.locator('.heard-different')).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Leave practice' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
    await expect(page.getByRole('heading', { name: 'Practice saved' })).toBeVisible()
    await expect(page.getByText('100% word match', { exact: true })).toBeVisible()
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('CapacitorStorage.progress'))?.[0]?.score)).toBe(100)
    if (!reduced) {
      await page.getByRole('button', { name: 'Focus on 1 sentence', exact: true }).click()
      const card = page.locator('.review-card')
      await expect(card).toHaveCount(1)
      await expect(card.getByText(/Word match is unscored/)).toBeVisible()
      await expect(card.locator('.transcript')).toBeVisible()
      await expect(card.locator('.match-label, .word-edits')).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Session metrics' }).getByText('100%', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Practise this sentence', exact: true })).toBeEnabled()
      await shot(page, '360-partial-transcript-review')
    }
    await page.close()
  }
  console.log('Synthetic media ended → mocked Android gate and capture (ms):', JSON.stringify(samples))

  for (const variant of [
    { topic: 'Food', scene: 'food', dark: true, reduced: true, available: false },
    { topic: 'College', scene: 'study', dark: false, reduced: false, available: true },
    { topic: 'Work', scene: 'work', dark: true, reduced: false, available: true },
  ]) {
    const page = await launch({ width: 390, ...variant })
    const stage = await startDaily(page, variant.topic)
    await expect(stage.locator('.vocabulary-object').first()).toBeVisible()
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    expect(await page.evaluate(() => window.voiceFixture.events.find(item => item.event === 'arm').buffered)).toBe(variant.available)
    await shot(page, `390-${variant.scene}-listening`)
    await page.evaluate(() => window.voiceFixture.background())
    await expect(stage).toHaveAttribute('data-pose', 'paused')
    await expect.poll(() => page.evaluate(() => window.voiceFixture.turnId ?? 0)).toBe(0)
    await page.evaluate(() => window.voiceFixture.foreground())
    await expect(stage).toHaveAttribute('data-pose', 'paused')
    if (variant.available) {
      await page.getByRole('button', { name: 'Resume practice', exact: true }).click()
      await expect(stage).toHaveAttribute('data-pose', 'listening')
      const code = variant.dark ? 'MIC_ROUTE_CHANGED' : 'AUDIO_FOCUS_LOST'
      await page.evaluate(code => {
        window.voiceFixture.transcript('unfinished answer', false)
        window.voiceFixture.interruptCapture(code)
      }, code)
      const notice = variant.dark ? 'The microphone changed. Tap Resume to try this turn again.' : 'Audio was interrupted. Tap Resume when you’re ready.'
      await expect(stage.getByText(notice)).toBeVisible()
      expect(await page.evaluate(() => window.voiceFixture.turnId ?? 0)).toBe(0)
      if (variant.dark) {
        await shot(page, '390-work-input-paused')
        const reference = await stage.locator('h1').textContent()
        await page.evaluate(() => window.voiceFixture.back())
        await expect(page.getByRole('dialog', { name: 'Leave this practice?' })).toBeVisible()
        await page.evaluate(() => window.voiceFixture.back())
        await expect(page.getByRole('dialog', { name: 'Leave this practice?' })).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Resume practice', exact: true })).toBeVisible()
        await page.getByRole('button', { name: 'Leave practice' }).click()
        await page.getByRole('dialog').getByRole('button', { name: 'Continue later' }).click()
        await page.getByRole('button', { name: 'Continue practice', exact: true }).click()
        await expect(stage.locator('h1')).toHaveText(reference)
        await expect(stage).toHaveAttribute('data-pose', 'listening')
        await expect(stage.locator('.heard-live')).toHaveCount(0)
      }
    }
    await page.close()
  }

  const curriculum = JSON.parse(readFileSync(new URL('../src/data/journey.json', import.meta.url)))
  const levels = curriculum.chapters.flatMap(chapter => chapter.levels)
  // These gallery samples occur in Journey; plate coverage is asserted against its Daily Practice sentence in scene-catalog.test.
  for (const [index, kind] of ['bus', 'shirt', 'sun', 'bed', 'family', 'dog', 'dog', 'train', 'car', 'medicine', 'ticket'].entries()) {
    const matches = item => {
      const { focal, objects } = composeScene(item.text, '')
      return focal === kind && (kind !== 'train' || objects[0].kind !== kind)
    }
    const level = levels.find(level => level.sentences.some(matches))
    const target = level?.sentences.find(matches)
    if (!level || !target) throw new Error('No Journey sentence found for ' + kind)
    const reduced = index % 2 === 0
    const page = await launch({ width: 360, dark: index % 2 === 1, reduced })
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Practice', exact: true }).click()
    await page.locator('.practice-shadowing + .journey-promo').click()
    if (level.number > 10) {
      const chapter = curriculum.chapters.find(chapter => chapter.levels.some(entry => entry.number === level.number))
      await page.getByRole('button', { name: 'Chapters', exact: true }).click()
      await page.getByRole('dialog', { name: 'Jump to a chapter' }).getByRole('button').filter({ hasText: chapter.title }).click()
    }
    await page.getByRole('button', { name: new RegExp('^Level ' + level.number + ',') }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Start level' }).click()
    const stage = page.locator('.speaking-stage')
    for (let step = 0; step < level.sentences.length; step++) {
      await expect(stage).toHaveAttribute('data-pose', 'listening')
      await expect(stage.locator('.speaking-scene')).toHaveCount(1)
      if (await stage.locator('h1').textContent() === target.text) break
      await page.getByRole('button', { name: 'Skip', exact: true }).click()
    }
    await expect(stage.locator('h1')).toHaveText(target.text)
    await expect(stage.locator('.scene-prop .' + 'object-' + kind)).toBeVisible()
    await expect(stage.locator('.vocabulary-object').first()).toBeDisabled()
    const sceneShot = `360-catalogue-${kind}${kind === 'dog' && reduced ? '-reduced' : ''}`
    const dog = stage.locator('.scene-prop .object-dog')
    if (kind === 'dog') {
      await expect(dog.locator('.dog-ear')).not.toHaveCSS('transform', 'none')
      await expect(dog.locator('.dog-eyes')).toBeVisible()
      const guide = stage.getByRole('button', { name: 'Phrase pauses' })
      const marks = stage.locator('.journey-phrase-divider:visible')
      const heard = stage.locator('.heard-live')
      const prefix = target.text.split(' ').slice(0, 4).join(' ')
      const turn = await page.evaluate(() => window.voiceFixture.turnId)
      await page.evaluate(prefix => window.voiceFixture.transcript(prefix, false), prefix)
      await expect(heard).toHaveCount(4)
      await expect(guide).toHaveAttribute('aria-controls', 'practice-sentence')
      await expect(guide).toHaveAttribute('aria-pressed', 'false')
      await expect(marks).toHaveCount(0)
      await guide.focus()
      await guide.press('Space')
      await expect(guide).toHaveAttribute('aria-pressed', 'true')
      await expect(marks).toHaveCount(1)
      expect(await marks.evaluate(mark => getComputedStyle(mark, '::before').content)).toBe('"/"')
      await expect(stage.locator('h1')).toHaveAccessibleName(target.text)
      await expect(heard).toHaveCount(4)
      await shot(page, sceneShot + '-phrase-pauses')
      await guide.tap()
      await expect(marks).toHaveCount(0)
      await expect(heard).toHaveCount(4)
      expect(await page.evaluate(() => window.voiceFixture.turnId)).toBe(turn)
    }
    if (kind === 'train') {
      await expect(stage.locator('.scene-prop .object-train')).toBeVisible()
      await expect(stage.locator('.vocabulary-object').first()).toHaveText('meeting')
    }
    await shot(page, sceneShot + '-listening')
    await page.getByRole('button', { name: 'Pause practice', exact: true }).click()
    const before = await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length)
    const cue = stage.locator('.vocabulary-object').first()
    if (kind === 'train') { await cue.focus(); await cue.press('Enter') }
    else await cue.tap()
    await expect(stage.locator('.scene-vocabulary-cue')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Resume practice', exact: true })).toBeVisible()
    expect(await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm').length)).toBe(before)
    await shot(page, sceneShot + '-cue')
    await cue.tap()
    await expect(stage.locator('.scene-vocabulary-cue')).toHaveCount(0)
    if (kind === 'dog') {
      await page.getByRole('button', { name: 'Resume practice', exact: true }).tap()
      await expect(stage).toHaveAttribute('data-pose', 'listening')
      await page.evaluate(sentence => window.voiceFixture.finish('not ' + sentence), target.text)
      await expect(stage).toHaveAttribute('data-pose', 'retry')
      await expect(dog.locator('.dog-brow')).toBeVisible()
      await shot(page, sceneShot + '-retry')
      await page.getByRole('button', { name: 'Retry', exact: true }).tap()
      await expect(stage).toHaveAttribute('data-pose', 'listening')
      await page.evaluate(sentence => window.voiceFixture.finish(sentence), target.text)
      await expect(stage).toHaveAttribute('data-pose', 'success')
      await expect(dog.locator('.dog-happy')).toBeVisible()
      await expect(dog.locator('.object-tail')).toHaveCSS('animation-name', reduced ? 'none' : 'object-wag')
      await shot(page, sceneShot + '-success')
    }
    await page.close()
  }

  const silent = await launch({ available: false })
  const silentStage = await startDaily(silent, 'Food')
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  await expect(silent.getByText(/Didn’t catch anything/)).toBeVisible({ timeout: 8500 })
  await expect(silent.getByRole('button', { name: 'Resume practice', exact: true })).toBeEnabled()
  expect(await silent.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'playing').length)).toBe(1)
  await silent.getByRole('button', { name: 'Resume practice', exact: true }).click()
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  expect(await silent.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'playing').length)).toBe(1)
  const skipped = await silentStage.locator('h1').textContent()
  const skippedTurn = await silent.evaluate(() => window.voiceFixture.turnId)
  await silent.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(silentStage.locator('h1')).not.toHaveText(skipped)
  await expect(silentStage.locator('.speaking-scene')).toHaveCount(1)
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  expect(await silent.evaluate(skippedTurn => window.voiceFixture.events.some(
    event => event.event === 'close' && event.turnId === skippedTurn), skippedTurn)).toBe(true)
  const unfinished = await silentStage.locator('h1').textContent()
  const openingWords = unfinished.split(' ').slice(0, 2).join(' ')
  await silent.evaluate(opening => {
    window.voiceFixture.transcript(opening, false)
    window.voiceFixture.interruptCapture('ERROR_SPEECH_TIMEOUT')
  }, openingWords)
  await expect(silentStage.getByText('Continue the sentence')).toBeVisible()
  await expect(silentStage.getByText('Android returned a partial transcript.')).toBeVisible({ timeout: 5000 })
  // Review must still be available after the ordinary automatic advance delay.
  await silent.waitForTimeout(1900)
  await expect(silentStage.locator('h1')).toHaveText(unfinished)
  await expect(silent.getByRole('button', { name: 'Retry', exact: true })).toBeVisible()
  await silent.getByRole('button', { name: 'Next item', exact: true }).tap()
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  const nextSentence = await silentStage.locator('h1').textContent()
  await silent.evaluate(text => window.voiceFixture.finish(text.split(' ').slice(0, 2).join(' ')), nextSentence)
  await expect(silentStage.getByText('Continue the sentence')).toBeVisible()
  const continuationId = await silent.evaluate(() => window.voiceFixture.turnId)
  await silent.getByRole('button', { name: 'Skip', exact: true }).tap()
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  await expect(silentStage.locator('h1')).not.toHaveText(nextSentence)
  await silent.evaluate(id => window.voiceFixture.finish('Late words from the skipped sentence', id), continuationId)
  await expect(silentStage.locator('.heard-live')).toHaveCount(0)
  await expect(silentStage).toHaveAttribute('data-pose', 'listening')
  const finalPrefix = (await silentStage.locator('h1').textContent()).split(' ').slice(0, 2).join(' ')
  await silent.evaluate(prefix => window.voiceFixture.finish(prefix), finalPrefix)
  await expect(silentStage.getByText('Continue the sentence')).toBeVisible()
  await silent.evaluate(() => window.voiceFixture.finish(''))
  await expect(silentStage.getByText('Sentence unfinished. Word match is unscored.')).toBeVisible()
  await silent.getByRole('button', { name: 'Leave practice' }).tap()
  await silent.getByRole('dialog').getByRole('button', { name: 'Finish session' }).tap()
  const unfinishedCard = silent.locator('.review-card').filter({ hasText: 'Sentence unfinished. Word match is unscored.' })
  await expect(unfinishedCard.locator('.transcript')).toHaveText(finalPrefix)
  await expect(unfinishedCard.locator('.match-label')).toHaveCount(0)
  await silent.close()

  const journey = await launch()
  await journey.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Practice', exact: true }).click()
  await journey.locator('.practice-shadowing + .journey-promo').click()
  await journey.getByRole('button', { name: /^Level 1,/ }).click()
  await journey.getByRole('dialog').getByRole('button', { name: 'Start level' }).click()
  const journeyStage = journey.locator('.speaking-stage')
  await expect(journeyStage).toHaveAttribute('data-pose', 'listening')
  const reference = await journeyStage.locator('h1').textContent()
  const [prefix, tail] = reference.match(/^(.*)\s+(\S+)$/).slice(1)
  const firstTurn = await journey.evaluate(() => window.voiceFixture.turnId)
  await journey.evaluate(prefix => window.voiceFixture.finish(prefix), prefix)
  await expect.poll(() => journey.evaluate(previous => window.voiceFixture.turnId ?? previous, firstTurn)).not.toBe(firstTurn)
  await expect(journeyStage).toHaveAttribute('data-pose', 'listening')
  await expect(journeyStage.getByText('Continue the sentence')).toBeVisible()
  await expect(journeyStage.locator('h1')).toHaveText(reference)
  await journey.evaluate(tail => window.voiceFixture.finish(tail), tail)
  await expect(journeyStage).toHaveAttribute('data-pose', 'success')
  await expect.poll(() => journey.evaluate(() => {
    const profile = JSON.parse(localStorage.getItem('CapacitorStorage.profileId'))
    return JSON.parse(localStorage.getItem(`CapacitorStorage.journey:${profile}`))?.sentences?.['journey-001']?.length
  })).toBe(1)
  await expect(journeyStage.locator('h1')).not.toHaveText(reference)
  await expect(journeyStage).toHaveAttribute('data-pose', 'listening')
  const second = await journeyStage.locator('h1').textContent()
  await journey.evaluate(second => window.voiceFixture.finish(second.replace(/^\S+/, 'kiwifruit')), second)
  await expect(journeyStage).toHaveAttribute('data-pose', 'retry')
  await journey.getByRole('button', { name: 'Pause before next', exact: true }).click()
  await expect(journey.getByRole('button', { name: 'Resume practice', exact: true })).toBeVisible()
  await expect(journeyStage.locator('h1')).toHaveText(second)
  await journey.getByRole('button', { name: 'Leave practice' }).click()
  await journey.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
  await expect(journey.getByRole('heading', { name: 'Progress saved' })).toBeVisible()
  await expect(journey.locator('.review-card')).toHaveCount(2)
  await journey.getByRole('button', { name: 'Focus on 1 sentence', exact: true }).click()
  await expect(journey.locator('.review-card')).toHaveCount(1)
  await expect(journey.locator('.review-card h3')).toHaveText(`2. ${second}`)
  await journey.getByRole('button', { name: 'Play reference' }).click()
  await expect(journey.getByRole('button', { name: 'Stop reference' })).toBeVisible()
  await expect.poll(() => journey.evaluate(() => window.voiceFixture.playingAudio)).toBe(true)
  await journey.evaluate(() => window.voiceFixture.background())
  await expect(journey.getByRole('button', { name: 'Play reference' })).toBeEnabled()
  await journey.evaluate(() => window.voiceFixture.foreground())
  expect(await journey.evaluate(() => window.voiceFixture.playingAudio)).toBe(false)
  await journey.getByRole('button', { name: 'Show all sentences' }).click()
  await expect(journey.locator('.review-card')).toHaveCount(2)
  await shot(journey, '360-journey-progress-saved')
  await journey.getByRole('button', { name: 'Practise this sentence', exact: true }).click()
  await expect(journey.getByText('Focused practice', { exact: true })).toBeVisible()
  await expect(journeyStage.locator('h1')).toHaveText(second)
  await expect(journeyStage).toHaveAttribute('data-pose', 'listening')
  await journey.evaluate(second => window.voiceFixture.finish(second), second)
  await expect(journey.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  expect(await journey.evaluate(() => {
    const profile = JSON.parse(localStorage.getItem('CapacitorStorage.profileId'))
    return JSON.parse(localStorage.getItem(`CapacitorStorage.journey:${profile}`)).sentences['journey-001'].length
  })).toBe(2)
  await journey.close()

  for (const [mode, start] of [['free', 'Start free speaking'], ['interview', 'Start interview practice']]) {
    const page = await launch()
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Practice', exact: true }).click()
    await page.locator(`.practice-${mode}`).click()
    await page.getByRole('dialog', { name: 'Choose your lesson' }).getByRole('button', { name: start, exact: true }).click()
    const stage = page.locator('.speaking-stage')
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await page.getByRole('button', { name: 'Pause practice', exact: true }).click()
    await page.getByRole('button', { name: 'Show practice cue', exact: true }).click()
    await expect(stage.locator('details')).toHaveAttribute('open', '')
    await page.getByRole('button', { name: 'Resume practice', exact: true }).click()
    await expect(stage).toHaveAttribute('data-pose', 'listening')
    await page.evaluate(() => window.voiceFixture.transcript('Here is my practice answer.', false))
    await expect(stage.getByText('5 recognised words')).toBeVisible()
    await page.getByRole('button', { name: 'Finish answer' }).click()
    await expect(stage.getByText('Android returned a partial transcript.')).toBeVisible()
    await page.getByRole('button', { name: 'Leave practice' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
    await expect(page.getByText('Here is my practice answer.', { exact: true })).toBeVisible()
    await page.close()
  }

  const voicePage = await launch({ voicesReady: false })
  await voicePage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click()
  const recognitionLanguage = voicePage.getByLabel('Recognition language')
  await recognitionLanguage.selectOption('en-US')
  await expect(voicePage.getByText('Another English pack is installed', { exact: true })).toBeVisible()
  await recognitionLanguage.selectOption('en-IN')
  await expect(voicePage.getByText('Available', { exact: true })).toBeVisible()
  const voicePicker = voicePage.getByLabel('English voice')
  await expect(voicePicker.locator('option[value="fixture-india-offline"]')).toHaveCount(0)
  await voicePage.evaluate(() => window.voiceFixture.finishVoiceLoading())
  await expect(voicePicker.locator('option[value="fixture-india-offline"]')).toHaveCount(1)
  await voicePicker.selectOption('fixture-india-offline')
  await voicePage.getByRole('button', { name: 'Preview voice', exact: true }).click()
  await expect.poll(() => voicePage.evaluate(() => window.voiceFixture.events.find(item => item.event === 'deviceVoice')?.voiceId))
    .toBe('fixture-india-offline')
  await expect.poll(() => voicePage.evaluate(() => window.voiceFixture.playingAudio)).toBe(true)
  await voicePage.evaluate(() => window.voiceFixture.background())
  await expect(voicePage.getByRole('button', { name: 'Preview voice', exact: true })).toBeEnabled()
  await voicePage.evaluate(() => window.voiceFixture.foreground())
  expect(await voicePage.evaluate(() => window.voiceFixture.playingAudio)).toBe(false)
  await voicePicker.selectOption('kokoro:gb')
  await voicePage.getByRole('button', { name: 'Preview voice', exact: true }).click()
  await expect(voicePage.getByRole('button', { name: 'Preview voice', exact: true })).toBeEnabled()
  expect(await voicePage.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'deviceVoice').length)).toBe(1)
  await voicePicker.selectOption('fixture-india-offline')
  const voiceStage = await startDaily(voicePage, 'Travel')
  await expect(voiceStage).toHaveAttribute('data-pose', 'narrating')
  await expect(voiceStage.locator('.mascot-mouth')).toBeVisible()
  await voicePage.evaluate(() => window.voiceFixture.interruptVoice())
  await expect(voiceStage.getByText(/Narration was interrupted/)).toBeVisible()
  await expect(voiceStage.locator('.mascot-mouth')).toHaveCount(0)
  expect(await voicePage.evaluate(() => window.voiceFixture.events.some(item => item.event === 'gate'))).toBe(false)
  await voicePage.getByRole('button', { name: 'Resume practice', exact: true }).click()
  await expect(voiceStage).toHaveAttribute('data-pose', 'listening')
  const order = await voicePage.evaluate(() => window.voiceFixture.events.map(event => event.event))
  expect(order.lastIndexOf('ended')).toBeGreaterThan(order.lastIndexOf('deviceVoice'))
  expect(order.lastIndexOf('ended')).toBeLessThan(order.indexOf('gate'))
  await voicePage.getByRole('button', { name: 'Pause practice', exact: true }).click()
  await voicePage.evaluate(() => window.voiceFixture.removeIndiaVoice())
  await voicePage.getByRole('button', { name: 'Replay reference with the practice buddy' }).click()
  await expect(voiceStage).toHaveAttribute('data-pose', 'narrating')
  await expect(voiceStage).toHaveAttribute('data-pose', 'idle')
  const replayOrder = await voicePage.evaluate(() => window.voiceFixture.events.map(event => event.event))
  expect(replayOrder.lastIndexOf('deviceVoice')).toBeLessThan(replayOrder.lastIndexOf('ended'))
  expect(replayOrder.filter(event => event === 'gate')).toHaveLength(1)
  await voicePage.getByRole('button', { name: 'Start practice', exact: true }).click()
  await expect(voiceStage).toHaveAttribute('data-pose', 'listening')
  const nextOrder = await voicePage.evaluate(() => window.voiceFixture.events.map(event => event.event))
  expect(nextOrder.slice(replayOrder.length)).toEqual(['arm', 'gate', 'accept'])
  await voicePage.close()

  for (const missing of [{ offline: false, granted: true }, { offline: false, granted: false }]) {
    const page = await launch(missing)
    if (missing.granted) {
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(page.getByText('No English pack found', { exact: true })).toBeVisible()
      await expect(page.getByText(/download an English recognition pack/)).toBeVisible()
      await expect(page.getByRole('switch', { name: 'Allow system recognition' })).not.toBeChecked()
    }
    const stage = await startDaily(page, 'Food')
    await expect(stage).toHaveAttribute('data-pose', 'retry')
    await expect(page.getByText(missing.granted ? /could not verify an offline English speech pack/ : /Allow microphone access/)).toBeVisible()
    expect(await page.evaluate(() => window.voiceFixture.events.some(item => item.event === 'arm'))).toBe(false)
    if (missing.granted) {
      const nav = page.getByRole('navigation', { name: 'Main navigation' })
      const recognition = page.getByRole('switch', { name: 'Allow system recognition' })
      for (const allowSystem of [true, false]) {
        await page.getByRole('button', { name: 'Leave practice' }).tap()
        await page.getByRole('dialog').getByRole('button', { name: 'Continue later' }).tap()
        await nav.getByRole('button', { name: 'Settings', exact: true }).tap()
        await recognition.setChecked(allowSystem)
        await nav.getByRole('button', { name: 'Home', exact: true }).tap()
        await page.getByRole('button', { name: 'Continue practice', exact: true }).tap()
        await expect(stage).toHaveAttribute('data-pose', allowSystem ? 'listening' : 'retry')
      }
      await expect(stage.getByText(/could not verify an offline English speech pack/)).toBeVisible()
      expect(await page.evaluate(() => window.voiceFixture.events.filter(item => item.event === 'arm'))).toHaveLength(1)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
