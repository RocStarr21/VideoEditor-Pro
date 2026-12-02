import { describe, expect, it } from 'vitest'
import { createMediaClip, createProject } from '../model/defaults'
import { addClip, mainTrack, setTransition } from '../model/timeline'
import type { Asset, MediaAssetKind, Project } from '../model/types'
import { videoClipsAt } from './preview'

const asset = (id: string, duration: number, kind: MediaAssetKind = 'video'): Asset & { kind: MediaAssetKind } => ({
  id,
  kind,
  name: `${id}.mp4`,
  mime: 'video/mp4',
  size: 1,
  duration,
  width: 480,
  height: 832,
  hasAudio: false,
  createdAt: 0,
})

/** Two 4 s clips on the main track, each with footage to spare on both sides. */
function twoClips(): Project {
  let p = createProject()
  for (const id of ['a', 'b']) {
    const clip = createMediaClip(asset(id, 10), mainTrack(p).id, 999)
    p = addClip(p, { ...clip, id, sourceIn: 3, duration: 4 }, { magnet: true })
  }
  return p
}

const ids = (p: Project, t: number) => videoClipsAt(p, t).map((c) => c.id)

describe('videoClipsAt', () => {
  it('is the one clip under the playhead, with no gap at the cut', () => {
    const p = twoClips()
    expect(ids(p, 3.999)).toEqual(['a'])
    expect(ids(p, 4)).toEqual(['b'])
  })
  it('is both clips during a transition', () => {
    const p = setTransition(twoClips(), 'a', { name: 'dissolve', duration: 0.5 }, { magnet: true })
    expect(ids(p, 3.8)).toEqual(['a', 'b'])
    expect(ids(p, 4.2)).toEqual(['a', 'b'])
    expect(ids(p, 4.3)).toEqual(['b'])
  })
  it('is empty past the end and on a hidden track', () => {
    const p = twoClips()
    expect(ids(p, 8)).toEqual([])
    expect(ids({ ...p, tracks: p.tracks.map((t) => ({ ...t, hidden: true })) }, 1)).toEqual([])
  })
})
