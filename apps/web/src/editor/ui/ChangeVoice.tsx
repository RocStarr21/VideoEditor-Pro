import { LoaderCircle, Mic, Pause, Play, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { MediaClip } from '../model/types'
import { getVoiceEngines, sampleOf, speakText, type VoiceEngine } from '../engine/voice'
import { replaceClipVoice, transcribeClipSpeech, type ClipScript } from '../state/actions'
import { Button, Row, Section, Select, Toggle, cx, formatDuration } from './controls'

/** The engine and voice last used, so the next clip starts from the same choice. */
const CHOICE = 've-voice-choice'
interface Choice {
  engine?: string
  voice?: string
}
function readChoice(): Choice {
  try {
    return JSON.parse(localStorage.getItem(CHOICE) ?? '{}') as Choice
  } catch {
    return {}
  }
}
function writeChoice(choice: Choice) {
  try {
    localStorage.setItem(CHOICE, JSON.stringify(choice))
  } catch {
    /* storage is off: the choice just is not remembered */
  }
}

/** The engine list changes rarely; one answer serves every clip for a minute. */
let enginesCache: { at: number; list: Promise<VoiceEngine[]> } | null = null
function loadEngines(fresh = false): Promise<VoiceEngine[]> {
  if (fresh || !enginesCache || Date.now() - enginesCache.at > 60_000) {
    const list = getVoiceEngines()
    enginesCache = { at: Date.now(), list }
    list.catch(() => {
      enginesCache = null
    })
  }
  return enginesCache.list
}

const words = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)

/**
 * Change voice: the clip's own words, spoken in another voice. The clip is
 * transcribed on this computer, the script can be corrected, and the new take is
 * placed where the talking was. The original audio is muted, not removed.
 */
export function ChangeVoice({ clip }: { clip: MediaClip }) {
  const [engines, setEngines] = useState<VoiceEngine[] | null | undefined>(undefined)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [choice, setChoice] = useState<Choice>(readChoice)
  const [script, setScript] = useState<ClipScript | null>(null)
  const [fit, setFit] = useState(true)
  const [working, setWorking] = useState<'script' | 'sample' | 'apply' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const sampleUrl = useRef<{ key: string; url: string } | null>(null)

  const load = (fresh = false) => {
    setLoadError(null)
    if (fresh) setEngines(undefined)
    loadEngines(fresh)
      .then(setEngines)
      .catch((err: Error) => {
        setEngines(null)
        setLoadError(err.message)
      })
  }
  useEffect(() => {
    load()
    return () => {
      audio.current?.pause()
      if (sampleUrl.current) URL.revokeObjectURL(sampleUrl.current.url)
    }
  }, [])

  const usable = (engines ?? []).filter((e) => e.available && e.voices.length > 0)
  const unusable = (engines ?? []).filter((e) => !e.available)
  const engine = usable.find((e) => e.id === choice.engine) ?? usable[0]
  const voice = engine?.voices.find((v) => v.id === choice.voice) ?? engine?.voices[0]
  const pick = (next: Choice) => {
    const merged = { ...choice, ...next }
    setChoice(merged)
    writeChoice(merged)
  }

  const stopSample = () => {
    audio.current?.pause()
    setPlaying(false)
  }

  const getScript = async () => {
    setError(null)
    setWorking('script')
    try {
      const s = await transcribeClipSpeech(clip.id)
      if (!s) return
      if (!s.text) setError('No speech was heard in this clip. You can type the script below instead.')
      setScript(s)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setWorking(null)
    }
  }

  const hearSample = async () => {
    if (!engine || !voice) return
    if (playing) return stopSample()
    setError(null)
    const text = sampleOf(script?.text.trim() || 'This is how this voice sounds. Change the voice of any clip without recording it again.')
    const key = `${engine.id}/${voice.id}/${text}`
    try {
      if (sampleUrl.current?.key !== key) {
        setWorking('sample')
        const take = await speakText({ engine: engine.id, voice: voice.id, text })
        if (sampleUrl.current) URL.revokeObjectURL(sampleUrl.current.url)
        sampleUrl.current = { key, url: URL.createObjectURL(take.blob) }
      }
      const a = new Audio(sampleUrl.current.url)
      a.onended = () => setPlaying(false)
      audio.current = a
      await a.play()
      setPlaying(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setWorking(null)
    }
  }

  const apply = async () => {
    if (!engine || !voice || !script?.text.trim()) return
    stopSample()
    setError(null)
    setWorking('apply')
    try {
      await replaceClipVoice(clip.id, { script, engine: engine.id, voice: voice.id, voiceLabel: voice.label.split(' · ')[0], canPace: engine.speed, fit })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setWorking(null)
    }
  }

  const busy = working !== null
  const ready = !!engine && !!voice
  const field = 'w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-white outline-none placeholder:text-zinc-600 focus:border-blue-500'

  return (
    <Section title="Change voice">
      <p className="text-[11px] leading-5 text-zinc-400">Says this clip’s own words in another voice. The clip is transcribed on this computer, and the original audio is muted, not removed.</p>

      {engines === undefined ? (
        <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <LoaderCircle size={12} className="animate-spin" /> Looking for voices…
        </p>
      ) : engines === null || usable.length === 0 ? (
        <div className="space-y-1.5" data-testid="voice-unavailable">
          <p className="text-[11px] leading-5 text-amber-300">{loadError ?? 'No voice can be used right now.'}</p>
          {unusable.map((e) => (
            <p key={e.id} className="text-[10px] leading-4 text-zinc-500">
              {e.label.split(' (')[0]}: {e.reason}
            </p>
          ))}
          <Button variant="outline" onClick={() => load(true)}>
            <RefreshCw size={12} /> Try again
          </Button>
        </div>
      ) : (
        <>
          <Row label="Voices from">
            <span data-testid="voice-engine" className="min-w-0 flex-1">
              <Select value={engine!.id} options={usable.map((e) => ({ value: e.id, label: e.label.split(' (')[0] }))} onChange={(id) => pick({ engine: id, voice: undefined })} />
            </span>
          </Row>
          <Row label="Voice">
            <span data-testid="voice-name" className="min-w-0 flex-1">
              <Select value={voice!.id} options={engine!.voices.map((v) => ({ value: v.id, label: v.label }))} onChange={(id) => pick({ voice: id })} />
            </span>
          </Row>
          <p className="text-[10px] leading-4 text-zinc-500" data-testid="voice-engine-note">
            {engine!.external ? 'These voices are made by Google: the script is sent to Google and uses your Gemini key.' : 'These voices are made on this computer. Nothing is sent anywhere.'}
            {unusable.length > 0 && ` Not available now: ${unusable.map((e) => e.label.split(' (')[0]).join(', ')}.`}
          </p>

          {script === null ? (
            <span data-testid="voice-get-script" className="flex">
              <Button variant="outline" className="w-full" onClick={() => void getScript()} disabled={busy}>
                {working === 'script' ? <LoaderCircle size={13} className="animate-spin" /> : <Mic size={13} />} {working === 'script' ? 'Listening…' : 'Get the script from this clip'}
              </Button>
            </span>
          ) : (
            <div>
              <textarea
                data-testid="voice-script"
                aria-label="Script"
                value={script.text}
                onChange={(e) => setScript({ ...script, text: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Type what the new voice should say"
                rows={6}
                disabled={busy}
                className={cx(field, 'resize-y leading-5')}
              />
              <div className="mt-0.5 flex justify-between gap-2 text-[10px] text-zinc-500">
                <span data-testid="voice-span">
                  {words(script.text)} words · speech from {formatDuration(script.start)} to {formatDuration(script.end)}
                </span>
                <button type="button" className="shrink-0 text-blue-300 hover:underline disabled:text-zinc-600" disabled={busy} onClick={() => void getScript()}>
                  Listen again
                </button>
              </div>
            </div>
          )}

          <div>
            <Row label="Keep timing" hint="Paces the new voice to fill the same time as the original speech">
              <Toggle checked={fit} onChange={setFit} />
            </Row>
            <p className="mt-1 text-[10px] leading-4 text-zinc-500" data-testid="voice-timing-note">
              {fit ? 'The new voice is paced to fill the same time as the original speech, so it stays in step with the picture.' : 'The new voice speaks at its natural pace, so it may run shorter or longer than the original.'}
            </p>
          </div>

          {error && (
            <p className="rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[11px] leading-4 text-red-200" data-testid="voice-error">
              {error}
            </p>
          )}

          <div className="flex gap-1">
            <span data-testid="voice-sample" className="inline-flex">
              <Button variant="outline" onClick={() => void hearSample()} disabled={!ready || (busy && working !== 'sample')} title="Hear the first sentence in this voice">
                {working === 'sample' ? <LoaderCircle size={13} className="animate-spin" /> : playing ? <Pause size={13} /> : <Play size={13} />} {playing ? 'Stop' : 'Hear it'}
              </Button>
            </span>
            <span data-testid="voice-apply" className="inline-flex flex-1">
              <Button variant="primary" className="w-full" onClick={() => void apply()} disabled={!ready || busy || !script?.text.trim()} title={script?.text.trim() ? undefined : 'Get the script first'}>
                {working === 'apply' ? <LoaderCircle size={13} className="animate-spin" /> : <Mic size={13} />} Change the voice
              </Button>
            </span>
          </div>
        </>
      )}
    </Section>
  )
}
