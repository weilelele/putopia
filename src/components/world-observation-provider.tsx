'use client'

import dynamic from 'next/dynamic'
import { usePathname, useSearchParams } from 'next/navigation'
import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from 'react'
import { worldObservationHref } from '@/lib/worlds-navigation'
import type { ObservationTarget } from '@/app/worlds/live/explore-observation'

const ObservationSheet = dynamic(() => import('@/app/worlds/live/explore-observation').then(module => module.ExploreObservationSheet))
const VoteDialog = dynamic(() => import('./explore-vote-dialog').then(module => module.ExploreVoteDialog))
type OpenObservation = (target: ObservationTarget, opener?: HTMLElement) => void
const ObservationContext = createContext<OpenObservation | null>(null)

export function useOpenObservation() {
  return useContext(ObservationContext)
}

type Request = { target: ObservationTarget; opener?: HTMLElement; page: string }

export function WorldObservationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [request, setRequest] = useState<Request>()
  useEffect(() => {
    if (!request || request.page === pathname) return
    const frame = requestAnimationFrame(() => setRequest(current => current === request ? undefined : current))
    return () => cancelAnimationFrame(frame)
  }, [pathname, request])
  const open: OpenObservation = (target, opener) => setRequest({ target, opener, page: pathname })
  return <ObservationContext.Provider value={open}>
    {children}
    <Suspense fallback={null}>
      <ObservationOverlay key={pathname} pathname={pathname} request={request?.page === pathname ? request : undefined} reset={() => setRequest(undefined)} />
    </Suspense>
  </ObservationContext.Provider>
}

function ObservationOverlay({ pathname, request, reset }: { pathname: string; request?: Request; reset: () => void }) {
  const search = useSearchParams()
  const [chosen, setChosen] = useState<{ source: string; worldId: string }>()
  const [vote, setVote] = useState<{ worldId: string; taskId: string }>()
  const fromUrl = search.has('vote') || search.has('report') ? null : search.get('observation')
  const initial = request?.target ?? (fromUrl ? { worldId: fromUrl } : undefined)
  if (!initial) return null

  const target = chosen?.source === initial.worldId ? { worldId: chosen.worldId } : initial
  const base = pathname === '/worlds' && search.get('section') === 'observe' ? '/worlds?section=observe' : pathname
  function close() {
    setChosen(undefined)
    setVote(undefined)
    reset()
    if (fromUrl) {
      const url = new URL(location.href)
      url.searchParams.delete('observation')
      window.history.replaceState(null, '', url)
    }
    const opener = request?.opener
    if (opener) requestAnimationFrame(() => { if (opener.isConnected) opener.focus({ preventScroll: true }) })
  }

  if (vote?.worldId === target.worldId) return <VoteDialog key={vote.taskId} taskId={vote.taskId} returnPath={pathname} onClose={close} />
  return <ObservationSheet key={target.worldId} target={target} loginRedirect={worldObservationHref(target.worldId, base)} onClose={close}
    onOpenVote={(_, taskId) => setVote({ worldId: target.worldId, taskId })}
    onNavigate={worldId => setChosen({ source: initial.worldId, worldId })} />
}
