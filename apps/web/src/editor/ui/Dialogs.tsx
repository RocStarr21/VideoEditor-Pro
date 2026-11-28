import { Clapperboard, Copy, Download, Film, FolderOpen, Keyboard, LoaderCircle, Plus, Redo2, RotateCcw, Send, Share2, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CANVAS_RATIOS } from '../model/defaults'
import { clipEnd, projectDuration } from '../model/timeline'
import type { ExportFormat, ExportQuality, ExportResult, ExportSettings } from '../engine/export'
import type { ProjectSummary } from '../engine/persistence'
import {
  PLATFORM_LABELS,
  PLATFORM_ORDER,
  deleteSocialGroup,
  getSocialGroups,
  getSocialStatus,
  postVideo,
  saveSocialGroup,
  uploadForPost,
  type AccountGroup,
  type PostRequest,
  type PostResult,
  type SocialStatus,
} from '../engine/social'
import { deleteProjectById, duplicateProject, loadBlob, loadLut, newProject, openProject, renameProject, selectedClips } from '../state/actions'
import { ACTIONS, comboFromEvent, isModifierOnly, loadBindings, prettyCombo, rebind, resetBindings, type Bindings } from '../state/keybindings'
import { getEditorStore, useEditor } from '../state/store'
import { Button, Row, Segmented, Select, Toggle, cx, formatDuration } from './controls'

const store = () => getEditorStore()

// ── Top bar ─────────────────────────────────────────────────────────────────

export function TopBar({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const name = useEditor((s) => s.project.name)
  const projectId = useEditor((s) => s.project.id)
  const canUndo = useEditor((s) => s.canUndo)
  const canRedo = useEditor((s) => s.canRedo)
  const updatedAt = useEditor((s) => s.project.updatedAt)

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-[#041E42] px-3 text-white">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#003594]">
          <Clapperboard size={16} />
        </div>
        <div className="leading-tight">
          <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-[#9fb0c8]">RocStarr Media</p>
          <p className="text-sm font-black">VideoEditor Pro</p>
        </div>
      </div>
      <a href="https://portal.rocstarrmedia.com/dashboard" className="hidden rounded-md border border-white/15 px-2 py-1 text-[11px] font-semibold text-white/80 hover:bg-white/10 md:block">
        ← Central Dashboard
      </a>
      <div className="mx-auto flex min-w-0 items-center gap-2">
        <input
          key={projectId}
          defaultValue={name}
          onBlur={(e) => renameProject(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          aria-label="Project name"
          className="w-56 min-w-0 truncate rounded-md bg-transparent px-2 py-1 text-center text-sm font-semibold outline-none hover:bg-white/5 focus:bg-white/10"
        />
        <SavedBadge updatedAt={updatedAt} />
      </div>
      <div className="flex items-center gap-1">
        <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={() => store().undo()} className="rounded-md p-1.5 hover:bg-white/10 disabled:opacity-30">
          <Undo2 size={16} />
        </button>
        <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={() => store().redo()} className="rounded-md p-1.5 hover:bg-white/10 disabled:opacity-30">
          <Redo2 size={16} />
        </button>
        <button type="button" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={onShowShortcuts} className="rounded-md p-1.5 hover:bg-white/10">
          <Keyboard size={16} />
        </button>
        <Button variant="outline" className="border-white/20 text-white" onClick={() => store().set({ projectsOpen: true })}>
          <FolderOpen size={14} /> Projects
        </Button>
        <Button variant="primary" className="bg-blue-500 px-4" onClick={() => store().set({ exportOpen: true })}>
          <Download size={14} /> Export
        </Button>
      </div>
    </header>
  )
}

function SavedBadge({ updatedAt }: { updatedAt: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 15000)
    return () => window.clearInterval(id)
  }, [])
  const ago = Math.max(0, Math.round((Date.now() - updatedAt) / 1000))
  return <span className="hidden text-[10px] text-white/50 sm:inline">Saved on this device · {ago < 5 ? 'just now' : ago < 60 ? `${ago}s ago` : `${Math.round(ago / 60)}m ago`}</span>
}

// ── Modal shell ─────────────────────────────────────────────────────────────

function Modal({ title, onClose, children, width = 'max-w-lg' }: { title: string; onClose: () => void; children: ReactNode; width?: string }) {
  useEffect(() => {
    // Escape closes the dialog, except while typing: there it would throw away what was typed
    // (and, in Export, the finished video), so a field just lets go of the keyboard instead.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const el = e.target as HTMLElement | null
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur()
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-full w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#171a21] text-zinc-100 shadow-2xl', width)} onKeyDown={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <h2 className="font-sans text-sm font-semibold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X size={16} />
          </button>
        </div>
        {/* Taller than the window (Export with the post panel open): the body scrolls, the title stays. */}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

// ── Export ──────────────────────────────────────────────────────────────────

const FORMATS: Array<{ value: ExportFormat; label: string; hint: string }> = [
  { value: 'mp4', label: 'Video (MP4)', hint: 'Plays everywhere — social, web, phones' },
  { value: 'webm', label: 'Video (WebM)', hint: 'Open format, good for the web' },
  { value: 'gif', label: 'GIF', hint: 'Animated, silent, small loops' },
  { value: 'wav', label: 'Audio only (WAV)', hint: 'The full mix as an audio file' },
  { value: 'png', label: 'Still frame (PNG)', hint: 'The frame at the playhead' },
  { value: 'srt', label: 'Captions (SRT)', hint: 'For YouTube, LinkedIn, players' },
  { value: 'vtt', label: 'Captions (VTT)', hint: 'For web video players' },
  { value: 'ass', label: 'Captions (ASS)', hint: 'Styled subtitles for VLC, mpv, Aegisub' },
]

const RESOLUTIONS = [
  { value: 480, label: '480p' },
  { value: 720, label: '720p' },
  { value: 1080, label: '1080p' },
  { value: 1440, label: '2K' },
  { value: 2160, label: '4K' },
]

const GIF_SIZES = [
  { value: 320, label: '320p' },
  { value: 480, label: '480p' },
  { value: 640, label: '640p' },
]

type PostType = NonNullable<PostRequest['type']>

/**
 * The last good account list, saved groups and ticked accounts, kept on this
 * computer so the panel fills in at once and still shows them when the Social
 * Planner is slow or off. A live answer always replaces it.
 */
const SOCIAL_CACHE = 've-social-accounts-v1'
interface SocialCache {
  status?: SocialStatus
  groups?: AccountGroup[]
  selected?: string[]
}
function readSocialCache(): SocialCache | null {
  try {
    const raw = localStorage.getItem(SOCIAL_CACHE)
    return raw ? (JSON.parse(raw) as SocialCache) : null
  } catch {
    return null
  }
}
function writeSocialCache(patch: SocialCache) {
  try {
    localStorage.setItem(SOCIAL_CACHE, JSON.stringify({ ...(readSocialCache() ?? {}), ...patch }))
  } catch {
    /* storage is off (private window): the panel just loads live each time */
  }
}

const FIELD_LABEL = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500'

/** Caption lengths worth a warning. Nothing is blocked: the network has the final say. */
const CAPTION_LIMITS: Record<string, number> = { twitter: 280, threads: 500, instagram: 2200, tiktok: 2200, linkedin: 3000, youtube: 5000 }

/** `datetime-local` wants local time without a zone. */
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

/**
 * Post the export to connected social accounts. The Social Planner on this PC
 * publishes through RocStarr Connect, where the accounts (several per platform)
 * are signed in once and kept, so the editor never handles a password. Preview
 * (a dry run) comes first; the real post needs a second, explicit confirm.
 */
function PostPanel({ result }: { result: ExportResult }) {
  const cached = useMemo(readSocialCache, [])
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<SocialStatus | null | undefined>(cached?.status)
  const [saved, setSaved] = useState<AccountGroup[]>(cached?.groups ?? [])
  const [stale, setStale] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>(cached?.selected ?? [])
  const [caption, setCaption] = useState('')
  const [type, setType] = useState<PostType>('post')
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [runAt, setRunAt] = useState('')
  const [stage, setStage] = useState<{ label: string; p?: number } | null>(null)
  const [upload, setUpload] = useState<{ id: string; blob: Blob } | null>(null)
  const [plan, setPlan] = useState<{ key: string; result: PostResult } | null>(null)
  const [outcome, setOutcome] = useState<PostResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Steps done in place rather than in browser pop-ups: naming a group, deleting one, confirming a post.
  const [naming, setNaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [confirmPost, setConfirmPost] = useState(false)
  const asked = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const confirmBar = useRef<HTMLDivElement>(null)

  const load = () => {
    if (!status) setStatus(undefined)
    setLoadError(null)
    Promise.all([getSocialStatus(), getSocialGroups().catch(() => [] as AccountGroup[])])
      .then(([s, g]) => {
        setStatus(s)
        setSaved(g)
        setStale(null)
        writeSocialCache({ status: s, groups: g })
      })
      .catch((err: Error) => {
        // With a saved copy on screen, keep it and say it is not live; otherwise show the error.
        if (status) setStale(err.message)
        else {
          setStatus(null)
          setLoadError(err.message)
        }
      })
  }
  useEffect(() => {
    if (!open || asked.current) return
    asked.current = true
    load()
  }, [open])
  useEffect(() => {
    setUpload(null)
    setPlan(null)
    setOutcome(null)
  }, [result])

  const accounts = status?.accounts ?? []
  // Accounts that can take a video right now; a saved selection never keeps one that cannot.
  const usable = useMemo(() => new Set((status?.accounts ?? []).filter((a) => a.platform !== 'google' && !a.expired).map((a) => a.id)), [status])
  useEffect(() => {
    if (status) setSelected((s) => (s.every((id) => usable.has(id)) ? s : s.filter((id) => usable.has(id))))
  }, [status, usable])
  useEffect(() => writeSocialCache({ selected }), [selected])

  const platforms = useMemo(() => {
    const list = status?.accounts ?? []
    const names = [...new Set(list.map((a) => a.platform))].sort((a, b) => {
      const ia = PLATFORM_ORDER.indexOf(a)
      const ib = PLATFORM_ORDER.indexOf(b)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
    })
    return names.map((p) => ({ platform: p, label: PLATFORM_LABELS[p] ?? p, accounts: list.filter((a) => a.platform === p) }))
  }, [status])

  const platformOf = (id: string) => accounts.find((a) => a.id === id)?.platform ?? ''
  const label = (p: string) => PLATFORM_LABELS[p] ?? p
  const expiredCount = accounts.filter((a) => a.expired).length
  const ext = result.filename.split('.').pop() ?? 'mp4'
  const inPast = when === 'later' && !!runAt && new Date(runAt).getTime() < Date.now()
  const scheduleIso = when === 'later' && runAt && !inPast ? new Date(runAt).toISOString() : undefined
  const settingsKey = JSON.stringify([selected, caption.trim(), type, scheduleIso ?? 'now'])
  const canPreview = selected.length > 0 && caption.trim().length > 0 && !stage && (when === 'now' || !!scheduleIso)
  const planned = plan?.key === settingsKey && plan.result.ok ? plan.result : null
  const plannedCount = planned ? planned.results.reduce((n, g) => n + (g.accounts?.length ?? g.platforms.length), 0) : 0
  const needsType = selected.some((id) => /instagram|facebook/.test(platformOf(id)))
  const overLimit = [...new Set(selected.map(platformOf))].filter((p) => CAPTION_LIMITS[p] && caption.length > CAPTION_LIMITS[p])
  const whenText = scheduleIso ? `Schedule for ${new Date(scheduleIso).toLocaleString()}` : 'Publish now'
  // Any change to what would be sent takes back a half-given confirmation.
  useEffect(() => setConfirmPost(false), [settingsKey])
  // In a short window the panel opens below the fold, and the confirm bar is its last line: bring each into view.
  // Checking, unavailable or ready: each shows different content, so each is scrolled to.
  const phase = status === undefined ? 'checking' : status === null ? 'unavailable' : 'ready'
  // After the frame that lays the new content out; an animated scroll was cut short by it.
  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(id)
  }, [open, phase])
  useEffect(() => {
    if (!confirmPost) return
    const id = requestAnimationFrame(() => confirmBar.current?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(id)
  }, [confirmPost])

  const refreshGroups = async () => {
    const g = await getSocialGroups()
    setSaved(g)
    writeSocialCache({ groups: g })
  }
  const saveGroup = async () => {
    const name = (naming ?? '').trim()
    if (!name) return
    setError(null)
    try {
      await saveSocialGroup(name, selected)
      await refreshGroups()
      setNaming(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const removeGroup = async (name: string) => {
    setDeleting(null)
    setError(null)
    try {
      await deleteSocialGroup(name)
      await refreshGroups()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const ensureUpload = async () => {
    if (upload && upload.blob === result.blob) return upload.id
    const text = 'Sending the video to the Social Planner…'
    setStage({ label: text, p: 0 })
    const u = await uploadForPost(result.blob, ext, (p) => setStage({ label: text, p }))
    setUpload({ id: u.id, blob: result.blob })
    return u.id
  }
  const payload = (file: string, dryRun: boolean): PostRequest => ({ file, summary: caption.trim(), accountIds: selected, type, runAt: scheduleIso, dryRun })

  const preview = async () => {
    setError(null)
    setOutcome(null)
    try {
      const file = await ensureUpload()
      setStage({ label: 'Checking the accounts…' })
      const r = await postVideo(payload(file, true))
      setPlan({ key: settingsKey, result: r })
      if (!r.ok) setError(r.error ?? 'Preview failed')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setStage(null)
    }
  }

  const send = async () => {
    if (!planned) return
    setConfirmPost(false)
    setError(null)
    try {
      const file = await ensureUpload()
      setStage({ label: scheduleIso ? 'Scheduling…' : 'Publishing…' })
      const r = await postVideo(payload(file, false))
      setOutcome(r)
      if (r.ok) setUpload(null)
      else setError(r.error ?? 'Posting failed')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setStage(null)
    }
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const groupLine = (g: PostResult['results'][number]) => (g.accounts?.length ? g.accounts.map((n, i) => `${label(g.platforms[i] ?? '')} · ${n}`).join(', ') : g.platforms.map(label).join(', '))
  const typeName = (t?: string) => (t === 'reel' ? 'Reel' : t === 'story' ? 'Story' : 'Post')
  const input = 'rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs text-white outline-none placeholder:text-zinc-600 focus:border-blue-500'

  return (
    <div ref={panel} className="mt-3 scroll-mt-2 border-t border-emerald-500/20 pt-2" data-testid="post-panel">
      <button type="button" data-testid="post-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded text-xs font-semibold text-zinc-100 hover:text-white">
        <Share2 size={13} className="text-emerald-300" /> Post to social
        <span className={cx('inline-block text-[10px] font-normal text-zinc-500 transition-transform', open && 'rotate-90')}>▸</span>
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          {status === undefined ? (
            <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
              <LoaderCircle size={12} className="animate-spin" /> Checking the Social Planner…
            </p>
          ) : status === null ? (
            <div className="space-y-1.5" data-testid="post-unavailable">
              <p className="text-[11px] text-red-300">{loadError}</p>
              <p className="text-[11px] leading-5 text-zinc-400">Start the Social Planner (it normally runs on its own as “RocStarr Social Command Center”), then try again.</p>
              <Button variant="outline" onClick={load}>
                Try again
              </Button>
            </div>
          ) : (
            <>
              {!status.status.ok && <p className="text-[11px] leading-5 text-amber-300">{status.status.error ?? 'RocStarr Connect is not ready to publish.'}</p>}
              {stale && (
                <p className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[11px] leading-5 text-amber-200" data-testid="post-stale">
                  Showing the accounts saved on this computer; the live list did not load ({stale}).
                </p>
              )}
              {accounts.length === 0 ? (
                <p className="text-[11px] leading-5 text-zinc-400">No accounts are connected yet. Sign in to them once in RocStarr Connect (Marketing → Social Planner → Settings → Add account), then press Refresh below.</p>
              ) : (
                <>
                  <div data-testid="post-groups">
                    <p className={cx(FIELD_LABEL, 'mb-1')}>Saved groups</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {saved.length === 0 && naming === null && <span className="text-[11px] text-zinc-500">None yet. Tick accounts, then save them as a group.</span>}
                      {saved.map((g) => {
                        const ids = g.accountIds.filter((id) => usable.has(id))
                        const on = ids.length > 0 && ids.length === selected.length && ids.every((id) => selected.includes(id))
                        const members = g.accounts.map((a) => `${label(a.platform)} · ${a.name}`).join('\n')
                        if (deleting === g.name) {
                          return (
                            <span key={g.name} className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs text-red-100">
                              Delete “{g.name}”?
                              <button type="button" data-testid="post-group-delete-yes" onClick={() => void removeGroup(g.name)} className="rounded bg-red-500/30 px-1.5 font-semibold text-red-50 hover:bg-red-500/50">
                                Yes
                              </button>
                              <button type="button" onClick={() => setDeleting(null)} className="rounded px-1.5 text-zinc-200 hover:bg-white/10">
                                No
                              </button>
                            </span>
                          )
                        }
                        return (
                          <span key={g.name} className={cx('inline-flex items-center rounded-md border text-xs', on ? 'border-emerald-400 bg-emerald-500/15 text-white' : 'border-white/10 text-zinc-300')}>
                            <button
                              type="button"
                              data-testid="post-group"
                              data-name={g.name}
                              aria-pressed={on}
                              disabled={!!stage || !ids.length}
                              title={ids.length < g.accountIds.length ? `${members}\n(${g.accountIds.length - ids.length} cannot post right now)` : members}
                              onClick={() => setSelected(on ? [] : ids)}
                              className="rounded-l-md px-2 py-1 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {g.name} <span className="text-zinc-500">{ids.length < g.accountIds.length ? `${ids.length}/${g.accountIds.length}` : ids.length}</span>
                            </button>
                            <button
                              type="button"
                              data-testid="post-group-delete"
                              title={`Delete the group "${g.name}"`}
                              aria-label={`Delete the group ${g.name}`}
                              disabled={!!stage}
                              onClick={() => setDeleting(g.name)}
                              className="rounded-r-md border-l border-white/10 px-1.5 py-1 text-zinc-500 hover:bg-white/5 hover:text-red-300"
                            >
                              <X size={11} />
                            </button>
                          </span>
                        )
                      })}
                      {naming === null ? (
                        <span data-testid="post-group-save" className="inline-flex">
                          <Button variant="outline" onClick={() => setNaming('')} disabled={!selected.length || !!stage} title={selected.length ? 'Save the ticked accounts as a named group you can pick in one click' : 'Tick at least one account first'}>
                            <Plus size={12} /> Save ticked as group
                          </Button>
                        </span>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <input
                            autoFocus
                            data-testid="post-group-name"
                            value={naming}
                            maxLength={40}
                            onChange={(e) => setNaming(e.target.value)}
                            onKeyDown={(e) => {
                              e.stopPropagation()
                              if (e.key === 'Enter') void saveGroup()
                              if (e.key === 'Escape') setNaming(null)
                            }}
                            placeholder="Group name"
                            aria-label="Group name"
                            className={cx(input, 'w-40')}
                          />
                          <span data-testid="post-group-name-save" className="inline-flex">
                            <Button variant="primary" onClick={() => void saveGroup()} disabled={!naming.trim()}>
                              {saved.some((g) => g.name.toLowerCase() === naming.trim().toLowerCase()) ? 'Replace' : 'Save'}
                            </Button>
                          </span>
                          <Button variant="ghost" onClick={() => setNaming(null)}>
                            Cancel
                          </Button>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5" data-testid="post-accounts">
                    <div className="flex items-center justify-between gap-2">
                      <p className={FIELD_LABEL}>
                        Accounts{' '}
                        <span className="font-normal normal-case tracking-normal" data-testid="post-count">
                          · {selected.length} of {usable.size} ticked{expiredCount ? ` · ${expiredCount} need${expiredCount === 1 ? 's' : ''} reconnecting` : ''}
                        </span>
                      </p>
                      <span className="flex shrink-0 gap-2 text-[10px]">
                        <button type="button" data-testid="post-select-all" className="text-blue-300 hover:underline disabled:text-zinc-600 disabled:no-underline" disabled={!!stage || selected.length === usable.size} onClick={() => setSelected([...usable])}>
                          All
                        </button>
                        <button type="button" data-testid="post-select-none" className="text-blue-300 hover:underline disabled:text-zinc-600 disabled:no-underline" disabled={!!stage || !selected.length} onClick={() => setSelected([])}>
                          None
                        </button>
                      </span>
                    </div>
                    {platforms.map((g) => (
                      <div key={g.platform} className="grid grid-cols-[5.5rem_1fr] items-start gap-2">
                        <p className="pt-1 text-[11px] text-zinc-400">{g.label}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {g.accounts.map((a) => {
                            const noVideo = a.platform === 'google'
                            const off = noVideo || !!a.expired
                            const on = selected.includes(a.id) && !off
                            return (
                              <label
                                key={a.id}
                                data-testid="post-account"
                                data-platform={a.platform}
                                title={noVideo ? 'Google Business Profile posts do not take video' : a.expired ? 'Sign-in expired. Reconnect it in RocStarr Connect, then press Refresh.' : a.name}
                                className={cx(
                                  'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs',
                                  off ? 'cursor-not-allowed border-white/5 text-zinc-500' : on ? 'cursor-pointer border-blue-400 bg-blue-500/15 text-white' : 'cursor-pointer border-white/10 text-zinc-300 hover:bg-white/5',
                                )}
                              >
                                <input type="checkbox" className="accent-blue-500" checked={on} disabled={off || !!stage} onChange={() => toggle(a.id)} />
                                {a.name}
                                {a.expired && <span className="rounded bg-amber-500/15 px-1 text-[9px] font-semibold uppercase text-amber-300">Reconnect</span>}
                                {noVideo && <span className="rounded bg-white/5 px-1 text-[9px] font-semibold uppercase text-zinc-500">No video</span>}
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div>
                <textarea
                  data-testid="post-caption"
                  aria-label="Caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Caption — what this video is about, hashtags…"
                  rows={3}
                  disabled={!!stage}
                  className={cx(input, 'w-full resize-y py-1.5')}
                />
                <div className="mt-0.5 flex justify-between gap-2 text-[10px] text-zinc-500">
                  <span className={overLimit.length ? 'text-amber-300' : undefined} data-testid="post-caption-hint">
                    {overLimit.length ? `Longer than ${overLimit.map((p) => `${label(p)} allows (${CAPTION_LIMITS[p].toLocaleString()})`).join(', ')}` : 'The same caption goes to every ticked account.'}
                  </span>
                  <span className="shrink-0">{caption.length.toLocaleString()} characters</span>
                </div>
              </div>

              {needsType && (
                <Row label="Post as" hint="Instagram and Facebook: Post, Reel or Story">
                  <Segmented
                    value={type}
                    size="xs"
                    options={[
                      { value: 'post', label: 'Post' },
                      { value: 'reel', label: 'Reel' },
                      { value: 'story', label: 'Story' },
                    ]}
                    onChange={setType}
                  />
                </Row>
              )}
              <Row label="When">
                <Segmented
                  value={when}
                  size="xs"
                  options={[
                    { value: 'now', label: 'Publish now' },
                    { value: 'later', label: 'Schedule' },
                  ]}
                  onChange={setWhen}
                />
              </Row>
              {/* On its own line, under the switch: beside it the switch wrapped onto two lines. */}
              {when === 'later' && (
                <div className="flex flex-wrap items-center gap-2 pl-[6.75rem]">
                  <input
                    type="datetime-local"
                    data-testid="post-datetime"
                    aria-label="Publish date and time"
                    aria-invalid={inPast}
                    value={runAt}
                    min={toLocalInput(new Date())}
                    onChange={(e) => setRunAt(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    className={cx(input, inPast && 'border-red-500/60')}
                  />
                  {(inPast || !runAt) && (
                    <span className={cx('text-[11px]', inPast ? 'text-red-300' : 'text-zinc-500')} data-testid="post-when-hint">
                      {inPast ? 'That time has already passed. Pick a later one.' : 'Pick the date and time to publish.'}
                    </span>
                  )}
                </div>
              )}

              {stage && (
                <div data-testid="post-progress">
                  <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                    <span>{stage.label}</span>
                    {stage.p !== undefined && <span>{Math.round(stage.p * 100)}%</span>}
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className={cx('h-full rounded-full bg-blue-500 transition-[width]', stage.p === undefined && 'animate-pulse')} style={{ width: `${stage.p === undefined ? 100 : Math.round(stage.p * 100)}%` }} />
                  </div>
                </div>
              )}
              {error && (
                <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200" data-testid="post-error">
                  {error}
                </p>
              )}
              {planned && !outcome && (
                <div className="rounded-md border border-white/10 bg-black/30 px-3 py-2 text-[11px] leading-5 text-zinc-300" data-testid="post-plan">
                  <p className="font-semibold text-zinc-100">Ready to {scheduleIso ? 'schedule' : 'publish'} · nothing has been sent yet</p>
                  {planned.results.map((g, i) => (
                    <p key={i}>
                      {typeName(g.type)} → {groupLine(g)}
                    </p>
                  ))}
                  {planned.skipped.map((s, i) => (
                    <p key={`s${i}`} className="text-amber-300">
                      Skipping {label(s.platform)} · {s.name}: {s.reason}
                    </p>
                  ))}
                </div>
              )}
              {outcome && (
                <div className={cx('rounded-md border px-3 py-2 text-[11px] leading-5', outcome.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100' : 'border-red-500/30 bg-red-500/10 text-red-100')} data-testid="post-outcome">
                  <p className="font-semibold">{outcome.ok ? (scheduleIso ? 'Scheduled' : 'Sent to RocStarr Connect') : 'Not posted'}</p>
                  {outcome.results.map((g, i) => (
                    <p key={i}>
                      {groupLine(g)}: {g.ok ? 'accepted' : g.error}
                    </p>
                  ))}
                  {outcome.ok && <p className="text-zinc-300">Each network confirms on its own. Check the result in RocStarr Connect (Marketing → Social Planner).</p>}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-[12rem] flex-1 text-[10px] leading-4 text-zinc-500">
                  More accounts: sign in to each one once in RocStarr Connect (Marketing → Social Planner → Settings → Add account). They stay signed in.{' '}
                  <button type="button" data-testid="post-refresh" className="text-blue-300 hover:underline" onClick={load}>
                    Refresh
                  </button>
                </p>
                {confirmPost && planned ? (
                  <div ref={confirmBar} className="scroll-mb-20 flex flex-wrap items-center gap-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1.5" data-testid="post-confirm">
                    <span className="text-[11px] text-amber-100">
                      {whenText} to {plannedCount} account{plannedCount === 1 ? '' : 's'}?
                    </span>
                    <span data-testid="post-confirm-yes" className="inline-flex">
                      <Button variant="primary" onClick={() => void send()}>
                        <Send size={13} /> Yes, {scheduleIso ? 'schedule' : 'post'} it
                      </Button>
                    </span>
                    <span data-testid="post-confirm-cancel" className="inline-flex">
                      <Button variant="ghost" onClick={() => setConfirmPost(false)}>
                        Cancel
                      </Button>
                    </span>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <span data-testid="post-preview" className="inline-flex">
                      <Button variant="outline" onClick={() => void preview()} disabled={!canPreview} title={canPreview ? 'Check the plan. Nothing is posted.' : !selected.length ? 'Tick at least one account' : !caption.trim() ? 'Write a caption' : undefined}>
                        Preview
                      </Button>
                    </span>
                    <span data-testid="post-send" className="inline-flex">
                      <Button variant="primary" onClick={() => setConfirmPost(true)} disabled={!planned || !!stage} title={planned ? undefined : 'Preview first'}>
                        <Send size={13} /> {scheduleIso ? 'Schedule' : 'Post now'}
                      </Button>
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function ExportDialog() {
  const open = useEditor((s) => s.exportOpen)
  if (!open) return null
  return <ExportDialogBody />
}

function ExportDialogBody() {
  const project = useEditor((s) => s.project)
  const assets = useEditor((s) => s.assets)
  const playhead = useEditor((s) => s.playhead)
  const [format, setFormat] = useState<ExportFormat>('mp4')
  const [resolution, setResolution] = useState(1080)
  const [fps, setFps] = useState(project.fps)
  const [quality, setQuality] = useState<ExportQuality>('high')
  const [codec, setCodec] = useState<ExportSettings['codec']>('auto')
  const [includeAudio, setIncludeAudio] = useState(true)
  const [range, setRange] = useState<'all' | 'selection'>('all')
  const [encoders, setEncoders] = useState<Record<string, boolean> | null>(null)
  const [progress, setProgress] = useState<{ p: number; message: string } | null>(null)
  const [result, setResult] = useState<(ExportResult & { url: string; seconds: number }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const duration = projectDuration(project)

  const sel = selectedClips()
  const selRange = sel.length ? { start: Math.min(...sel.map((c) => c.start)), end: Math.max(...sel.map(clipEnd)) } : null

  useEffect(() => {
    let alive = true
    void import('../engine/export').then(async (m) => {
      const size = m.exportSize(project, resolution)
      const r = await m.probeEncoders(size.width, size.height)
      if (alive) setEncoders(r)
    })
    return () => {
      alive = false
    }
  }, [project, resolution])

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url)
  }, [result])

  const close = () => {
    controller.current?.abort()
    store().set({ exportOpen: false })
  }

  const run = async () => {
    setError(null)
    setResult(null)
    const ctrl = new AbortController()
    controller.current = ctrl
    const started = performance.now()
    setProgress({ p: 0, message: 'Starting…' })
    try {
      const { runExport } = await import('../engine/export')
      const settings: ExportSettings = {
        format,
        resolution: format === 'gif' ? Math.min(resolution, 640) : resolution,
        fps,
        quality,
        codec,
        includeAudio,
        range: range === 'selection' && selRange ? selRange : null,
        frameTime: playhead,
      }
      const out = await runExport(
        { project, assets, loadBlob, loadLut, signal: ctrl.signal, onProgress: (p, message) => setProgress({ p, message }) },
        settings,
      )
      setResult({ ...out, url: URL.createObjectURL(out.blob), seconds: (performance.now() - started) / 1000 })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message || 'Export failed')
    } finally {
      setProgress(null)
      controller.current = null
    }
  }

  const isVideo = format === 'mp4' || format === 'webm'
  const isCaptions = format === 'srt' || format === 'vtt' || format === 'ass'
  const busy = !!progress
  const size = (() => {
    const short = Math.min(project.canvas.width, project.canvas.height)
    const s = (format === 'gif' ? Math.min(resolution, 640) : resolution) / short
    return `${Math.round((project.canvas.width * s) / 2) * 2}×${Math.round((project.canvas.height * s) / 2) * 2}`
  })()

  return (
    <Modal title="Export" onClose={close}>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-1.5">
          {FORMATS.map((f) => (
            <button
              key={f.value}
              type="button"
              disabled={busy}
              onClick={() => {
                setFormat(f.value)
                if (f.value === 'gif') setResolution(480)
                else if (resolution < 480) setResolution(1080)
              }}
              className={cx('rounded-lg border px-3 py-2 text-left', format === f.value ? 'border-blue-400 bg-blue-500/10' : 'border-white/10 hover:bg-white/5')}
            >
              <p className="text-xs font-semibold text-white">{f.label}</p>
              <p className="text-[10px] text-zinc-500">{f.hint}</p>
            </button>
          ))}
        </div>

        {(isVideo || format === 'gif' || format === 'png') && (
          <Row label="Resolution">
            <Segmented value={resolution} options={format === 'gif' ? GIF_SIZES : RESOLUTIONS} onChange={setResolution} size="xs" />
            <span className="text-[10px] text-zinc-500">{size}</span>
          </Row>
        )}
        {(isVideo || format === 'gif') && (
          <Row label="Frame rate">
            <Segmented value={fps} options={(format === 'gif' ? [10, 12, 15] : [24, 25, 30, 50, 60]).map((v) => ({ value: v, label: `${v}` }))} onChange={setFps} size="xs" />
          </Row>
        )}
        {isVideo && (
          <>
            <Row label="Quality">
              <Segmented
                value={quality}
                size="xs"
                options={[
                  { value: 'low', label: 'Lower' },
                  { value: 'medium', label: 'Good' },
                  { value: 'high', label: 'Recommended' },
                  { value: 'very_high', label: 'Higher' },
                ]}
                onChange={setQuality}
              />
            </Row>
            <Row label="Codec">
              <Select
                value={codec}
                options={[
                  { value: 'auto', label: 'Automatic (best compatible)' },
                  { value: 'avc', label: `H.264${encoders && !encoders.avc ? ' — not available' : ''}` },
                  { value: 'hevc', label: `HEVC / H.265${encoders && !encoders.hevc ? ' — not available' : ''}` },
                  { value: 'vp9', label: `VP9${encoders && !encoders.vp9 ? ' — not available' : ''}` },
                  { value: 'av1', label: `AV1${encoders && !encoders.av1 ? ' — not available' : ''}` },
                ]}
                onChange={setCodec}
              />
            </Row>
            <Row label="Audio">
              <Toggle checked={includeAudio} onChange={setIncludeAudio} />
            </Row>
          </>
        )}
        {format !== 'png' && !isCaptions && (
          <Row label="Range">
            <Segmented
              value={range}
              size="xs"
              options={[
                { value: 'all', label: `Whole timeline (${formatDuration(duration)})` },
                { value: 'selection', label: selRange ? `Selected clips (${formatDuration(selRange.end - selRange.start)})` : 'Selected clips' },
              ]}
              onChange={(v) => (v === 'selection' && !selRange ? undefined : setRange(v))}
            />
          </Row>
        )}

        {progress && (
          <div>
            <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
              <span>{progress.message}</span>
              <span>{Math.round(progress.p * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-blue-500 transition-[width]" style={{ width: `${Math.round(progress.p * 100)}%` }} />
            </div>
          </div>
        )}
        {error && <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        {result && (
          <div data-testid="export-result" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <p className="text-xs font-semibold text-emerald-200">Export complete</p>
            <p className="text-[11px] text-zinc-300">
              {result.filename} · {(result.blob.size / 1024 / 1024).toFixed(1)} MB · {result.description} · {result.seconds.toFixed(1)}s
            </p>
            <a href={result.url} download={result.filename} className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-400">
              <Download size={13} /> Save file
            </a>
            {(result.filename.endsWith('.mp4') || result.filename.endsWith('.webm')) && <PostPanel result={result} />}
          </div>
        )}
      </div>
      <div data-testid="export-footer" className="sticky bottom-0 flex justify-end gap-2 border-t border-white/[0.06] bg-[#171a21] px-4 py-3">
        {busy ? (
          <Button variant="outline" onClick={() => controller.current?.abort()}>
            Cancel export
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Close
            </Button>
            <Button variant="primary" onClick={() => void run()} disabled={format !== 'png' && !isCaptions && duration <= 0}>
              {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Download size={13} />} Export
            </Button>
          </>
        )}
      </div>
    </Modal>
  )
}

// ── Projects ────────────────────────────────────────────────────────────────

export function ProjectsDialog() {
  const open = useEditor((s) => s.projectsOpen)
  if (!open) return null
  return <ProjectsDialogBody />
}

function ProjectsDialogBody() {
  const currentId = useEditor((s) => s.project.id)
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)
  const [ratio, setRatio] = useState('16:9')

  const refresh = async () => {
    const db = await import('../engine/persistence')
    await db.saveProject(store().getState().project)
    setProjects(await db.listProjects())
    setUsage(await db.storageEstimate())
  }
  useEffect(() => {
    void refresh()
  }, [])

  return (
    <Modal title="Projects" onClose={() => store().set({ projectsOpen: false })} width="max-w-2xl">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        <Select value={ratio} options={CANVAS_RATIOS.map((r) => ({ value: r.id, label: `${r.label} · ${r.hint}` }))} onChange={setRatio} />
        <Button variant="primary" onClick={() => void newProject(ratio)}>
          <Plus size={13} /> New project
        </Button>
        {usage && (
          <span className="ml-auto text-[10px] text-zinc-500">
            Stored on this device: {(usage.usage / 1024 / 1024).toFixed(0)} MB of {(usage.quota / 1024 / 1024 / 1024).toFixed(1)} GB
          </span>
        )}
      </div>
      <div className="ve-scroll max-h-[60vh] overflow-y-auto p-2">
        {!projects ? (
          <p className="p-6 text-center text-xs text-zinc-500">Loading…</p>
        ) : (
          projects.map((p) => (
            <div key={p.id} className={cx('flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5', p.id === currentId && 'bg-blue-500/10')}>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => void openProject(p.id)}>
                <span className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-black">
                  {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover" /> : <Film size={16} className="text-zinc-600" />}
                </span>
                <span className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">
                    {p.name} {p.id === currentId && <span className="text-[10px] text-blue-300">· open</span>}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {p.width}×{p.height} · {p.fps} fps · {p.clipCount} clips{p.sceneCount > 1 ? ` · ${p.sceneCount} scenes` : ''} · {formatDuration(p.duration)}
                  </p>
                  <p className="text-[10px] text-zinc-600">
                    Created {new Date(p.createdAt).toLocaleDateString()} · edited {new Date(p.updatedAt).toLocaleString()}
                  </p>
                </span>
              </button>
              <Button title="Duplicate" onClick={() => void duplicateProject(p.id).then(refresh)}>
                <Copy size={13} />
              </Button>
              <Button
                variant="danger"
                title="Delete project"
                onClick={() => {
                  if (confirm(`Delete “${p.name}” and its media from this device? This cannot be undone.`)) void deleteProjectById(p.id).then(refresh)
                }}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          ))
        )}
      </div>
    </Modal>
  )
}

// ── Shortcuts ───────────────────────────────────────────────────────────────

/** Shortcuts list with click-to-rebind (OpenCut customizable keybindings); saved on this device. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const [bindings, setBindings] = useState<Bindings>(() => loadBindings())
  const [capturing, setCapturing] = useState<string | null>(null)

  useEffect(() => {
    if (!capturing) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (isModifierOnly(e)) return
      if (e.key === 'Escape') {
        setCapturing(null)
        return
      }
      setBindings({ ...rebind(capturing, comboFromEvent(e)) })
      setCapturing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing])

  const groups = [...new Set(ACTIONS.map((a) => a.group))]
  return (
    <Modal title="Keyboard shortcuts" onClose={capturing ? () => setCapturing(null) : onClose} width="max-w-2xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2 text-[11px] text-zinc-400">
        <span>{capturing ? 'Press the new key combination… (Esc cancels)' : 'Click a key to change it. A combination used elsewhere moves to the new action.'}</span>
        <Button
          variant="outline"
          onClick={() => {
            setBindings({ ...resetBindings() })
            setCapturing(null)
          }}
        >
          <RotateCcw size={12} /> Reset all
        </Button>
      </div>
      <div className="ve-scroll max-h-[65vh] overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{g}</p>
              <div className="space-y-1">
                {ACTIONS.filter((a) => a.group === g).map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-300">{a.label}</span>
                    <button
                      type="button"
                      onClick={() => setCapturing(a.id)}
                      className={cx('flex flex-wrap justify-end gap-1 rounded px-1 py-0.5 hover:bg-white/10', capturing === a.id && 'ring-1 ring-blue-400')}
                      title="Click to change"
                    >
                      {capturing === a.id ? (
                        <kbd className="rounded border border-blue-400 bg-blue-500/20 px-1.5 py-0.5 font-mono text-[10px] text-white">press keys…</kbd>
                      ) : (bindings[a.id] ?? []).length ? (
                        (bindings[a.id] ?? []).map((k) => (
                          <kbd key={k} className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                            {prettyCombo(k)}
                          </kbd>
                        ))
                      ) : (
                        <kbd className="rounded border border-dashed border-white/15 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">none</kbd>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

export function BusyOverlay() {
  const busy = useEditor((s) => s.busy)
  if (!busy) return null
  return (
    <div className="fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <div className="flex w-full max-w-md items-center gap-3 rounded-xl border border-white/10 bg-[#171a21] px-4 py-3 shadow-2xl">
        <LoaderCircle size={16} className="shrink-0 animate-spin text-blue-400" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-zinc-100">{busy.label}</p>
          {busy.progress !== null && (
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-blue-500 transition-[width]" style={{ width: `${Math.round(busy.progress * 100)}%` }} />
            </div>
          )}
        </div>
        {busy.cancel && (
          <Button variant="outline" onClick={busy.cancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  )
}

