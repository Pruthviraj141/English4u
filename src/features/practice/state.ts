export type Stage = 'ready' | 'playing' | 'preparing' | 'listening' | 'processing' | 'paused' | 'review' | 'completed' | 'error'
const transitions: Record<Stage, Stage[]> = {
  ready: ['playing', 'preparing', 'paused', 'review', 'completed'],
  playing: ['preparing', 'processing', 'ready', 'review', 'paused', 'error', 'completed'],
  preparing: ['playing', 'listening', 'ready', 'paused', 'error', 'completed'],
  listening: ['processing', 'review', 'ready', 'paused', 'error', 'completed'],
  processing: ['review', 'ready', 'paused', 'error', 'completed'],
  paused: ['ready', 'preparing', 'playing', 'review', 'completed'],
  review: ['ready', 'playing', 'preparing', 'paused', 'completed'],
  completed: [],
  error: ['ready', 'playing', 'preparing', 'paused', 'review', 'completed'],
}
export function nextStage(current: Stage, next: Stage): Stage {
  return transitions[current].includes(next) ? next : current
}
