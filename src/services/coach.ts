import { parseFeedback, parseLesson, shortText, object, type FeedbackSample, type LessonRequest } from '../lib/coach-contract'
import type { Settings } from './storage'

type Coach = Settings['coach']
const lessonRetryKey = 'english4u.lesson.retryAfter'

export function coachOrigin(endpoint: string) {
  try {
    const url = new URL(endpoint.trim())
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/'
      ? url.origin : ''
  } catch {
    return ''
  }
}

async function request(config: Coach, path: string, payload: object | FormData, signal: AbortSignal) {
  const origin = coachOrigin(config.endpoint)
  if (!origin || !config.token.trim()) throw new Error('Connect the AI coach in Settings first.')
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 23500)
  const headers = new Headers({ Authorization: `Bearer ${config.token.trim()}` })
  if (!(payload instanceof FormData)) headers.set('Content-Type', 'application/json')
  try {
    const response = await fetch(`${origin}/api/${path}`, {
      method: 'POST', headers, body: payload instanceof FormData ? payload : JSON.stringify(payload),
      signal: controller.signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
    })
    if (response.status === 429) {
      if (path === 'lesson') {
        const header = response.headers.get('Retry-After')
        const seconds = header ? Number(header) : NaN
        const date = header && !Number.isFinite(seconds) ? Date.parse(header) : NaN
        const retryAt = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : date
        localStorage.setItem(lessonRetryKey, String(Math.max(Date.now() + 1000, Number.isFinite(retryAt) ? retryAt : Date.now() + 60_000)))
      }
      throw new Error('The shared AI limit has been reached. Try again later or choose another local topic.')
    }
    if (response.status === 401 || response.status === 403) throw new Error('Check the private access token and Worker address in Settings.')
    if (!response.ok) throw new Error('The AI coach couldn’t complete this request. Local practice is still available.')
    return await response.json() as unknown
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
export async function generateLesson(config: Coach, lesson: LessonRequest, signal: AbortSignal) {
  if (Number(localStorage.getItem(lessonRetryKey)) > Date.now()) throw new Error('The AI coach is cooling down. Try again later or choose another local topic.')
  if (navigator.onLine === false) throw new Error('You’re offline. Choose another local topic or reconnect for fresh AI sentences.')
  return parseLesson(await request(config, 'lesson', lesson, signal), lesson)
}
export async function getFeedback(config: Coach, mode: LessonRequest['mode'], samples: FeedbackSample[], signal: AbortSignal) {
  return parseFeedback(await request(config, 'feedback', { mode, samples }, signal), samples, mode)
}
export async function transcribe(config: Coach, audio: Blob, seconds: number, signal: AbortSignal) {
  if (seconds < 10 || audio.size > 1_650_000) throw new Error('Use a 10 to 60 second recording for cloud transcription.')
  const form = new FormData()
  form.set('audio', audio, 'attempt.m4a')
  form.set('seconds', String(Math.round(seconds)))
  const value = await request(config, 'transcribe', form, signal)
  if (!object(value) || typeof value.text !== 'string' || (value.text.trim() && !shortText(value.text, 4500))) {
    throw new Error('Cloud transcription did not return usable text.')
  }
  return value.text.trim()
}
