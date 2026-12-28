import { coachOrigin } from './coach'
import type { Settings } from './storage'

const cooldownKey = 'english4u.orpheus.retryAfter'
const cacheName = 'english4u-orpheus-hannah-v1'
let cooldown = 0
let lastFailure = 0

export function clauses(text: string) {
  let remainder = text.trim()
  const chunks: string[] = []
  while (remainder.length > 200) {
    const window = remainder.slice(0, 200)
    const punctuation = [...window.matchAll(/[.!?;,:](?=\s)/g)].at(-1)
    const conjunction = [...window.matchAll(/\s(?:and|but|because|although|so|while)\b/gi)].at(-1)
    const boundary = punctuation && punctuation.index >= 75 ? punctuation.index + 1
      : conjunction && conjunction.index >= 75 ? conjunction.index : window.lastIndexOf(' ')
    const split = boundary > 0 ? boundary : 200
    chunks.push(remainder.slice(0, split).trim())
    remainder = remainder.slice(split).trim()
  }
  if (remainder) chunks.push(remainder)
  return chunks
}

export async function orpheusClips(text: string, coach: Settings['coach'] | undefined, signal: AbortSignal) {
  const parts = clauses(text)
  if (!parts.length || parts.length > 3) return []
  const cache = await globalThis.caches?.open(cacheName).catch(() => undefined)
  const origin = coach ? coachOrigin(coach.endpoint) : ''
  const output: Blob[] = []
  for (const part of parts) {
    if (signal.aborted) return []
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(part))
    const id = Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('')
    const key = new URL(`./narration-cache/${id}`, document.baseURI).href
    const hit = await cache?.match(key).catch(() => undefined)
    if (hit) { output.push(await hit.blob()); continue }
    if (!coach?.narration || !origin || !coach.token || signal.aborted) return []
    try { cooldown = Math.max(cooldown, Number(localStorage.getItem(cooldownKey)) || 0) } catch { /* Memory cooldown remains active. */ }
    if (Date.now() < Math.max(cooldown, lastFailure)) return []
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    const timer = setTimeout(abort, 5500)
    try {
      const response = await fetch(`${origin}/api/narrate`, {
        method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: { Authorization: `Bearer ${coach.token.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: part }),
      })
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After')) || 120
        cooldown = Date.now() + Math.max(1, seconds) * 1000
        try { localStorage.setItem(cooldownKey, String(cooldown)) } catch { /* Memory cooldown remains active. */ }
        return []
      }
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('audio/wav')) {
        lastFailure = Date.now() + 5 * 60_000
        return []
      }
      const blob = await response.blob()
      if (blob.size < 44 || blob.size > 1_500_000 || signal.aborted) return []
      output.push(blob)
      if (cache) {
        try {
          await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/wav' } }))
          const stored = await cache.keys()
          await Promise.all(stored.slice(0, Math.max(0, stored.length - 32)).map(clip => cache.delete(clip)))
        } catch { /* Storage pressure must not interrupt playback. */ }
      }
    } catch {
      if (!signal.aborted) lastFailure = Date.now() + 60_000
      return []
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }
  return output
}
