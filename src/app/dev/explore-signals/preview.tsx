'use client'
import { useState } from 'react'
import { SignalVoteSheet } from '@/app/worlds/live/signal-vote-sheet'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import { ArchiveButton } from '@/components/archive-button'
import { EventRail, UpdateTimeline } from '@/components/dashboard-content'
import { WorldFeed } from '@/components/world-feed'
import type { SignalVoteReceipt } from '@/lib/signal-vote'
import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import styles from './preview.module.css'

const ids = ['vid_01d8cd5ecf89', 'vid_beefe7665327', 'vid_a24a16811032', 'vid_983902f4bc31']
const cover = (id: string) => `/dreamcatcher/signals/${id}-current-poster.webp`
// Only the explicit local storage fixture can supply playable media on this page.
const origin = 'http://127.0.0.1:4321'
const investigation: PublicInvestigation = {
  id: 'fixture', worldId: 'fixture-world', title: 'The changing forest', discovererName: 'Local fixture',
  description: 'A forest that is cold and ash like, then explodes with light and color before going grey in the morning.',
  originalSubmitter: { profileId: 'fixture', name: 'Local fixture', avatar: null },
  type: 'visual_match', voteScope: 'all', canParticipate: true, lockReason: null, searching: null, exploreRules: 2,
  days: [1, 2, 3].map(round => ({ dayIndex: round - 1, revealAt: null, revealed: true, task: {
    id: `round-${round}`, type: 'visual_match', roundNumber: round, canRespond: true, initiatorOnly: false,
    prompt: null, participantCount: 0, mySelection: null, distribution: null, closed: false, closeAt: null, thread: null,
    assets: ids.map((id, index) => ({ id: `${round}-${id}`, media: 'video', processed_url: `${origin}/storage/v1/object/public/signal-assets/worldlab/${id}/video.mp4`,
      display_url: cover(id), asset_role: 'option', display_order: index })),
  } })),
}

export function ExploreSignalFixture({ preVoteCounts = false }: { preVoteCounts?: boolean }) {
  const [open, setOpen] = useState(false), [round, setRound] = useState(0), [choice, setChoice] = useState('')
  const [localInvestigation, setLocalInvestigation] = useState(() => preVoteCounts ? { ...investigation, days: investigation.days.map(day => ({ ...day, task: { ...day.task, distribution: Object.fromEntries(day.task.assets.map((asset, index) => [asset.id, [8, 3, 0, 1][index]])) } })) } : investigation)
  const [receipts, setReceipts] = useState<Record<string, SignalVoteReceipt>>({})
  const [votePending, setVotePending] = useState(false)
  const [writes, setWrites] = useState(0)
  const current = localInvestigation.days[round]
  const showResults = (receipt: SignalVoteReceipt) => {
    setLocalInvestigation(previous => ({ ...previous, days: previous.days.map(day => day.task.id !== receipt.taskId ? day : {
      ...day, task: { ...day.task, mySelection: receipt.assetId, canRespond: false, participantCount: 13,
        distribution: Object.fromEntries(day.task.assets.map((asset, i) => [asset.id, [8, 3, 0, 1][i] + Number(asset.id === receipt.assetId)])) },
    }) }))
  }
  const confirm = async () => {
    if (!choice || votePending || current.task.mySelection || receipts[current.task.id]) return
    const receipt = { taskId: current.task.id, assetId: choice }
    setVotePending(true)
    await new Promise(resolve => setTimeout(resolve, 150))
    setWrites(value => value + 1)
    setReceipts(previous => ({ ...previous, [receipt.taskId]: receipt }))
    await new Promise(resolve => setTimeout(resolve, 650))
    if (new URLSearchParams(location.search).get('counts') !== 'error') showResults(receipt)
    setVotePending(false)
  }
  return <main className={styles.page}>
    <h1>Explore signals · local verification</h1>
    <p data-local-votes={writes}>Product components with local fixtures. Votes are kept in memory.</p>
    <ArchiveButton variant="primary" onClick={() => setOpen(true)}>Open signal vote</ArchiveButton>
    <section aria-label="Signal mosaic"><h2>Explore / Observation thumbnails</h2><div className={styles.mosaic}>{ids.map(id => <div key={id} className={styles.thumb}><ExploreSignalStill src={cover(id)} sizes="96px" /></div>)}</div></section>
    <section aria-label="Wide signal slots"><h2>Wide containers keep circular apertures</h2><div className={styles.slots}>{ids.slice(0, 2).map(id => <div key={id} className={styles.slot}><ExploreSignalStill src={cover(id)} sizes="280px" /></div>)}</div></section>
    <section aria-label="Dashboard events"><h2>Dashboard</h2><EventRail events={[{id:'fixture',kind:'Explore vote',title:'The changing forest',description:'Local fixture',href:'#',action:'Open vote',image:cover(ids[0])}]} /></section>
    <section aria-label="Established world update"><h2>Established world update</h2><UpdateTimeline updates={[{id:'fixture',occurredAt:'2026-12-09T00:00:00Z',category:'Established world',title:'The changing forest',href:'#',image:cover(ids[0])}]} /></section>
    <section aria-label="World Archive"><h2>World Archive</h2><WorldFeed worlds={[{id:'fixture-world',name:'The changing forest',cover:cover(ids[0]),byline:{name:'Local fixture',profileId:null,pending:false},avatar:null,tags:[],seen:0,anomalies:0}]} /></section>
    {open && <SignalVoteSheet investigation={localInvestigation} day={current} canUseArray pendingChoice={choice}
      onChoose={setChoice} onRound={task => { setRound(investigation.days.findIndex(day => day.task.id === task)); setChoice('') }}
      onConfirm={confirm} receipt={receipts[current.task.id]} onRefreshResults={() => { const receipt = receipts[current.task.id]; if (receipt) showResults(receipt) }} onClose={() => setOpen(false)} busy={votePending} error="" unknown={false} />}
  </main>
}
