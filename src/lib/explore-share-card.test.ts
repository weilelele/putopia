import { describe, expect, it } from 'vitest'
import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import { buildExploreShareCard, exploreShareHeadline, exploreShareImagePath, isShareTaskId, parseShareFormat } from './explore-share-card'

const TASK = '11111111-2222-3333-4444-555555555555'
type Task = PublicInvestigation['days'][number]['task']

function investigation(task: Partial<Task>, assetCount = 4): PublicInvestigation {
  const assets = Array.from({ length: assetCount }, (_, i) => ({
    id: `a${i}`, media: 'video', processed_url: `https://x.supabase.co/v${i}.mp4`, display_url: `https://x.supabase.co/s${i}.webp`,
    asset_role: 'option', display_order: i,
  }))
  return {
    id: 'thread', worldId: 'world', title: 'The Acoustic Lattice', type: 'visual_match', voteScope: 'all',
    canParticipate: false, lockReason: null, searching: null, discovererName: null, roundBased: true,
    originalSubmitter: { profileId: 'p', name: 'Vizzika', avatar: null },
    days: [{
      dayIndex: 0, revealAt: null, revealed: true,
      task: { id: TASK, type: 'visual_match', prompt: null, assets, participantCount: 0, mySelection: null, distribution: null,
        closed: false, closeAt: null, thread: null, roundNumber: 1, canRespond: false, initiatorOnly: false, ...task } as Task,
    }],
  }
}

describe('buildExploreShareCard', () => {
  it('describes an open round with every published candidate and no counts', () => {
    const card = buildExploreShareCard(investigation({}), TASK)
    expect(card).toMatchObject({ status: 'open', round: 1, submitter: 'Vizzika', winner: null })
    expect(card?.candidates).toEqual(['https://x.supabase.co/s0.webp', 'https://x.supabase.co/s1.webp', 'https://x.supabase.co/s2.webp', 'https://x.supabase.co/s3.webp'])
    expect(exploreShareHeadline(card!)).toBe('Which signal is real?')
  })

  it('confirms the most-voted final signal and breaks ties by ballot order', () => {
    const card = buildExploreShareCard(investigation({ roundNumber: 3, closed: true, distribution: { a0: 2, a1: 2 } }, 2), TASK)
    expect(card).toMatchObject({ status: 'confirmed', winner: 0 })
    expect(exploreShareHeadline(card!)).toBe('World confirmed')
  })

  it('refuses rounds that are paused for the author or lack a still', () => {
    expect(buildExploreShareCard(investigation({ initiatorOnly: true }), TASK)).toBeNull()
    const missing = investigation({})
    missing.days[0].task.assets[0] = { ...missing.days[0].task.assets[0], display_url: null }
    expect(buildExploreShareCard(missing, TASK)).toBeNull()
    expect(buildExploreShareCard(investigation({}), 'other')).toBeNull()
  })
})

describe('share card helpers', () => {
  it('validates ids and formats', () => {
    expect(isShareTaskId(TASK)).toBe(true)
    expect(isShareTaskId('../etc')).toBe(false)
    expect(parseShareFormat('story')).toBe('story')
    expect(parseShareFormat('huge')).toBe('og')
    expect(exploreShareImagePath(TASK, 'og')).toBe(`/api/share/explore/${TASK}`)
    expect(exploreShareImagePath(TASK, 'post')).toBe(`/api/share/explore/${TASK}?format=post`)
  })
})
