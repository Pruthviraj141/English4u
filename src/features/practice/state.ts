export type Stage = 'countdown' | 'ready' | 'playing' | 'preparing' | 'listening' | 'processing' | 'paused' | 'review' | 'completed' | 'error'
const transitions: Record<Stage, Stage[]> = {
  countdown: ['playing', 'preparing', 'paused', 'ready', 'error', 'completed'],
  ready: ['countdown', 'playing', 'preparing', 'paused', 'review', 'completed'],
  playing: ['preparing', 'processing', 'ready', 'review', 'paused', 'error', 'completed'],
  preparing: ['countdown', 'playing', 'listening', 'ready', 'review', 'paused', 'error', 'completed'],
  listening: ['preparing', 'processing', 'review', 'ready', 'paused', 'error', 'completed'],
  processing: ['preparing', 'review', 'ready', 'paused', 'error', 'completed'],
  paused: ['countdown', 'ready', 'preparing', 'playing', 'review', 'completed'],
  review: ['ready', 'playing', 'preparing', 'paused', 'completed'],
  completed: [],
  error: ['ready', 'playing', 'preparing', 'paused', 'review', 'completed'],
}
export function nextStage(current: Stage, next: Stage): Stage {
  return transitions[current].includes(next) ? next : current
}
