import { describe, expect, it } from 'vitest'
import { candidateRoundWorldIds, isPublicExploreVote, roundVoteAccess } from './dreamcatcher-round-model'
const closesAt='2026-09-28T12:00:00Z'
const input={status:'voting_open' as const,openedAt:'2026-09-27T12:00:00Z',closesAt,participantCount:0,initiatorId:'original',discovererId:'other',voteScope:'voters',viewer:{id:'member',role:'voyager'},now:Date.parse(closesAt)-1}
describe('round participation',()=>{
  it('shortlists public windows and only the eligible original submitter fallback', () => {
    const now = Date.parse(closesAt)
    const round = { world_id: 'expired', status: 'awaiting_initiator_feedback' as const,
      opened_at: input.openedAt, closes_at: closesAt, initiator_id: 'original' }
    const rounds = [round, { ...round, world_id: 'open', closes_at: new Date(now + 1000).toISOString() },
      { ...round, world_id: 'settled', status: 'settled' as const },
      { ...round, world_id: 'unpublished', opened_at: null },
      { ...round, world_id: 'future', opened_at: new Date(now + 1000).toISOString() }]
    expect([...candidateRoundWorldIds(rounds, null, now)]).toEqual(['open'])
    expect([...candidateRoundWorldIds(rounds, { id: 'original', role: 'applicant' }, now)]).toEqual(['expired', 'open'])
    expect([...candidateRoundWorldIds(rounds, { id: 'other', role: 'architect' }, now)]).toEqual(['open'])
    expect([...candidateRoundWorldIds(rounds, { id: 'original', role: 'voyager' }, now)]).toEqual(['expired', 'open'])
  })
  it('keeps a full window even after a response',()=>{
    expect(roundVoteAccess({...input,participantCount:1})).toEqual({canVote:true,initiatorOnly:false,publicOpen:true})
  })
  it('narrows at the exact deadline even before cron catches up',()=>{
    expect(roundVoteAccess({...input,now:Date.parse(closesAt)})).toEqual({canVote:false,initiatorOnly:true,publicOpen:false})
    expect(roundVoteAccess({...input,now:Date.parse(closesAt),viewer:{id:'architect',role:'architect'}}).canVote).toBe(false)
  })
  it('lets only the registered original submitter continue after zero feedback',()=>{
    const now=Date.parse(closesAt)+1
    expect(roundVoteAccess({...input,now,viewer:{id:'original',role:'voyager'}}).canVote).toBe(true)
    expect(roundVoteAccess({...input,now,viewer:{id:'original',role:'applicant'}}).canVote).toBe(true)
    expect(roundVoteAccess({...input,now,viewer:{id:'other',role:'voyager'}}).canVote).toBe(false)
    expect(roundVoteAccess({...input,now,viewer:null}).canVote).toBe(false)
    expect(roundVoteAccess({...input,now,participantCount:1,viewer:{id:'original',role:'applicant'}}).canVote).toBe(false)
  })
  it('opens public rounds to registered applicants and keeps member-only rounds restricted',()=>{
    expect(roundVoteAccess({...input,voteScope:'all',viewer:{id:'reader',role:'applicant'}}))
      .toEqual({canVote:true,initiatorOnly:false,publicOpen:true})
    expect(roundVoteAccess({...input,viewer:{id:'reader',role:'applicant'}}).canVote).toBe(false)
    expect(roundVoteAccess({...input,voteScope:'all',viewer:null}).canVote).toBe(false)
  })
  it('never reopens ended, cancelled or not-yet-published rounds',()=>{
    for (const status of ['settled','cancelled','queued','processing'] as const) {
      expect(roundVoteAccess({...input,status,viewer:{id:'original',role:'architect'},now:Date.parse(closesAt)+1}).canVote).toBe(false)
    }
    expect(roundVoteAccess({...input,openedAt:null}).canVote).toBe(false)
  })
})

it('removes a ballot from Explore Votes at its deadline, even when its owner can still vote', () => {
  const deadline = Date.parse(closesAt)
  expect(isPublicExploreVote({ closeAt: closesAt, closed: false }, deadline - 1)).toBe(true)
  expect(isPublicExploreVote({ closeAt: closesAt, closed: false }, deadline)).toBe(false)
  expect(isPublicExploreVote({ closeAt: closesAt, closed: false, initiatorOnly: true }, deadline + 1)).toBe(false)
  expect(isPublicExploreVote({ closeAt: closesAt, closed: true }, deadline - 1)).toBe(false)
})
