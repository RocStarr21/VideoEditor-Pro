/**
 * "Change voice": the same words in another voice. The Vite process forwards to
 * the Social Planner on this PC, which owns the voices (server/library/voice.ts).
 */
import type { SpeakRequest, VoiceEngine, VoiceOption } from '../../../server/library/voice'

export type { SpeakRequest, VoiceEngine, VoiceOption }

const BASE = '/library/voice'

export interface VoiceTake {
  blob: Blob
  seconds: number
  /** The speed the engine actually spoke at. */
  speed: number
}

export async function getVoiceEngines(): Promise<VoiceEngine[]> {
  let r: Response
  try {
    r = await fetch(`${BASE}/engines`, { headers: { Accept: 'application/json' } })
  } catch {
    throw new Error('The library server is not reachable.')
  }
  const data = (await r.json().catch(() => null)) as VoiceEngine[] | { error?: string } | null
  if (!r.ok || !Array.isArray(data)) throw new Error((data && !Array.isArray(data) && data.error) || `${r.status} ${r.statusText}`)
  return data
}

export async function speakText(request: SpeakRequest, signal?: AbortSignal): Promise<VoiceTake> {
  let r: Response
  try {
    r = await fetch(`${BASE}/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new Error('The library server is not reachable.')
  }
  if (!r.ok) {
    const data = (await r.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `The voice could not be made (${r.status}).`)
  }
  const blob = await r.blob()
  // 48 kHz mono 16-bit: 96,000 bytes a second after the 44-byte header.
  const seconds = Number(r.headers.get('X-Audio-Seconds')) || Math.max(0, (blob.size - 44) / 96000)
  return { blob: new Blob([blob], { type: 'audio/wav' }), seconds, speed: Number(r.headers.get('X-Voice-Speed')) || 1 }
}

/**
 * How fast a take of `seconds` must play to fill `span` seconds. Within 3% it is
 * left alone: a speed change that small is not worth a second take or a stretch.
 */
export function paceToFit(seconds: number, span: number): number {
  if (!(seconds > 0) || !(span > 0)) return 1
  const rate = seconds / span
  return Math.abs(rate - 1) < 0.03 ? 1 : rate
}

export const clampPace = (rate: number, min: number, max: number) => Math.min(max, Math.max(min, rate))

/** The opening of a script, cut at a sentence end where it can be: enough to judge a voice by. */
export function sampleOf(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const head = clean.slice(0, max)
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '))
  return stop > max * 0.4 ? head.slice(0, stop + 1) : `${head.slice(0, head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max)}…`
}
