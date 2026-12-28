import { Preferences } from '@capacitor/preferences'
import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import type { Filters, Mode } from '../data/content'

export interface Settings {
  name: string
  goal: number
  minutes: number
  voice: string
  rate: number
  subtitles: boolean
  auto: boolean
  theme: 'light' | 'dark' | 'system'
  haptics: boolean
  reduced: boolean
  network: boolean
  locale: string
  interests: string[]
  practiceVersion: number
  coach: { endpoint: string; token: string; feedback: boolean; transcription: boolean }
}
export interface SessionConfig extends Filters {
  minutes: number
  count: number
  approach: 'guided' | 'along'
  voice: string
  rate: number
  subtitles: boolean
  auto: boolean
  narrate?: boolean
  replay?: boolean
  durationMode?: 'time' | 'count'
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
}
export const defaults: Settings = {
  name: '', goal: 5, minutes: 5, voice: '', rate: 1, subtitles: true, auto: true,
  theme: 'system', haptics: true, reduced: false, network: false, locale: 'en-IN',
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
export function streak(entries: Aggregate[]) {
  const dates = new Set(entries.filter(entry => entry.seconds > 0).map(entry => entry.date))
  const date = new Date()
  if (!dates.has(dayKey(date))) date.setDate(date.getDate() - 1)
  let count = 0
  while (dates.has(dayKey(date))) {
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
