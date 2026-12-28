import { Preferences } from '@capacitor/preferences'
import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import type { Filters, Mode } from '../data/content'

export interface Settings {
  name: string
  goal: number
  minutes: number
  voice: string
  accent?: 'auto' | 'us' | 'gb' | 'in'
  rate: number
  subtitles: boolean
  auto: boolean
  theme: 'light' | 'dark' | 'system'
  haptics: boolean
  sound?: boolean
  reduced: boolean
  network: boolean
  locale: string
  interests: string[]
  practiceVersion: number
  coach: { endpoint: string; token: string; feedback: boolean; transcription: boolean; narration?: boolean }
}
export interface SessionConfig extends Filters {
  minutes: number
  count: number
  approach: 'guided' | 'along'
  voice: string
  accent?: 'auto' | 'us' | 'gb' | 'in'
  rate: number
  subtitles: boolean
  auto: boolean
  narrate?: boolean
  replay?: boolean
  durationMode?: 'time' | 'count' | 'unlimited'
  refillWithAI?: boolean
  customTopic?: string
}
export interface Aggregate {
  id: string
  mode: Mode
  date: string
  seconds: number
  completed: number
  planned: number
  finished?: boolean
  score?: number
  days?: Record<string, { seconds: number; completed: number }>
}
export const defaults: Settings = {
  name: '', goal: 5, minutes: 5, voice: '', rate: 1, subtitles: true, auto: true,
  theme: 'light', haptics: true, sound: true, reduced: false, network: false, locale: 'en-IN',
  interests: ['everyday', 'technology', 'workplace'],
  practiceVersion: 2,
  coach: { endpoint: '', token: '', feedback: false, transcription: false },
}
export const dayKey = (date = new Date()) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
export function timeLabel(seconds: number) {
  const rounded = Math.round(seconds)
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`
}
export function activityByDay(entries: Aggregate[]) {
  const days: Record<string, { seconds: number; completed: number }> = {}
  for (const entry of entries) {
    for (const [date, amount] of Object.entries(entry.days ?? { [entry.date]: entry })) {
      const day = days[date] ?? { seconds: 0, completed: 0 }
      days[date] = { seconds: day.seconds + amount.seconds, completed: day.completed + amount.completed }
    }
  }
  return days
}
export function streak(entries: Aggregate[], longest = false) {
  const days = activityByDay(entries)
  const dates = Object.keys(days).filter(key => days[key].completed > 0 || days[key].seconds > 0).sort()
  if (longest) {
    let best = 0
    let run = 0
    let previous = ''
    for (const key of dates) {
      const date = new Date(`${key}T12:00:00`)
      date.setDate(date.getDate() - 1)
      run = dayKey(date) === previous ? run + 1 : 1
      best = Math.max(best, run)
      previous = key
    }
    return best
  }
  const active = new Set(dates)
  const date = new Date()
  if (!active.has(dayKey(date))) date.setDate(date.getDate() - 1)
  let count = 0
  while (active.has(dayKey(date))) {
    count++
    date.setDate(date.getDate() - 1)
  }
  return count
}
export async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const { value } = await Preferences.get({ key })
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}
let pending = Promise.resolve()
export function save<T>(key: string, value: T) {
  const next = pending.catch(() => {}).then(() => Preferences.set({ key, value: JSON.stringify(value) }))
  pending = next
  return next
}
export function tap(enabled: boolean) {
  if (enabled && Capacitor.isNativePlatform()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
}
