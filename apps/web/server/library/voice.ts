/**
 * Bridge to the voices the Social Planner keeps on this PC (its lib/voice-engines.js):
 * the Kokoro studio voices, Google's with the planner's own key, and Voicebox. The
 * editor holds no voice key or model; it sends a script and gets one WAV back.
 */
const PLANNER = (process.env.SOCIAL_PLANNER_URL || 'http://127.0.0.1:3005').replace(/\/$/, '')
const NOT_RUNNING = 'The Social Planner is not running on this computer (port 3005). It makes the voices.'

export interface VoiceOption {
  id: string
  label: string
}

export interface VoiceEngine {
  id: string
  label: string
  available: boolean
  /** Why it cannot be used right now. */
  reason: string | null
  /** Takes a speed, so a take can be paced to fill a set time. */
  speed: boolean
  /** The script leaves this computer. */
  external: boolean
  voices: VoiceOption[]
}

export interface SpeakRequest {
  engine: string
  voice: string
  text: string
  /** 0.7–1.3; only engines with `speed` use it. */
  speed?: number
}

async function planner(route: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${PLANNER}${route}`, init)
  } catch {
    throw Object.assign(new Error(NOT_RUNNING), { status: 503 })
  }
}

export async function voiceEngines(): Promise<VoiceEngine[]> {
  const r = await planner('/api/voice/engines')
  const data = (await r.json().catch(() => null)) as { ok?: boolean; engines?: VoiceEngine[]; error?: string } | null
  // An older Social Planner answers an unknown route with its own page, not JSON.
  if (!r.ok || !data?.engines) throw Object.assign(new Error(data?.error ?? 'The Social Planner needs a restart to offer voices.'), { status: 502 })
  return data.engines
}

export async function voiceSpeak(body: SpeakRequest): Promise<{ wav: Buffer; seconds: number; speed: number }> {
  const r = await planner('/api/voice/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) {
    const data = (await r.json().catch(() => null)) as { error?: string } | null
    throw Object.assign(new Error(data?.error ?? `The voice could not be made (${r.status}).`), { status: r.status === 400 ? 400 : 502 })
  }
  const wav = Buffer.from(await r.arrayBuffer())
  return { wav, seconds: Number(r.headers.get('x-audio-seconds')) || 0, speed: Number(r.headers.get('x-voice-speed')) || 1 }
}
