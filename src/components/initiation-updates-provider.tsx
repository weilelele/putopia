'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { getInitiationUpdates } from '@/lib/actions/initiation-updates'
import { INITIATION_UPDATES_READ_EVENT, validUpdateIds, type InitiationUpdate, type InitiationUpdatesResult } from '@/lib/initiation-updates'

const UpdatesContext = createContext<{ updates: InitiationUpdate[]; hasPaid: boolean | null }>({ updates: [], hasPaid: null })
const STORAGE_KEY = 'mc:initiation:read-change'
export function useInitiationUpdates() { return useContext(UpdatesContext).updates }
export function useInitiationPayment() { return useContext(UpdatesContext).hasPaid }

export function InitiationUpdatesProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  return <InitiationUpdatesSession key={user.id ?? 'guest'} userId={loading ? null : user.id ?? null}>{children}</InitiationUpdatesSession>
}

/** Services are injectable only for the existing local, database-free QA workflow. */
export function InitiationUpdatesSession({ userId, children, load = getInitiationUpdates }: {
  userId: string | null; children: ReactNode; load?: () => Promise<InitiationUpdatesResult>
}) {
  const pathname = usePathname()
  const [updates, setUpdates] = useState<InitiationUpdate[]>([])
  const [hasPaid, setHasPaid] = useState<boolean | null>(null)
  const confirmed = useRef(new Set<string>())
  useEffect(() => {
    if (!userId) return
    let active = true
    let pending = false
    let rerun = false
    const refresh = async () => {
      if (!active || document.visibilityState !== 'visible') return
      if (pending) { rerun = true; return }
      pending = true
      try {
        const result = await load()
        if (!active) return
        if (result.status !== 'signed_out' && result.userId === userId) {
          if (result.status === 'ready') setUpdates(result.updates.filter(update => !confirmed.current.has(update.id)))
          setHasPaid(current => current === true ? true : result.hasPaid ?? null)
        }
        // An outage preserves the last confirmed unread list; it never marks read.
      } catch { /* The invitation remains usable during a notification outage. */ }
      finally {
        pending = false
        if (rerun) { rerun = false; void refresh() }
      }
    }
    const onReturn = () => { void refresh() }
    const onRead = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.userId !== userId || !validUpdateIds(detail.acknowledged)) return
      for (const id of detail.acknowledged) confirmed.current.add(id)
      setUpdates(current => current.filter(update => !confirmed.current.has(update.id)))
      void refresh()
    }
    const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) void refresh() }
    const timer = setInterval(onReturn, 60_000)
    window.addEventListener('focus', onReturn)
    window.addEventListener('pageshow', onReturn)
    window.addEventListener('storage', onStorage)
    window.addEventListener(INITIATION_UPDATES_READ_EVENT, onRead)
    document.addEventListener('visibilitychange', onReturn)
    void refresh()
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('pageshow', onReturn)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(INITIATION_UPDATES_READ_EVENT, onRead)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [userId, pathname, load])
  return <UpdatesContext.Provider value={{ updates: userId ? updates : [], hasPaid: userId ? hasPaid : null }}>{children}</UpdatesContext.Provider>
}

export function announceInitiationReads(userId: string, acknowledged: string[]) {
  if (!validUpdateIds(acknowledged)) return
  window.dispatchEvent(new CustomEvent(INITIATION_UPDATES_READ_EVENT, { detail: { userId, acknowledged } }))
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, changedAt: Date.now() })) } catch { /* Server receipts still synchronize on return. */ }
}
