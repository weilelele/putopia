'use client'

import { useSyncExternalStore } from 'react'
import type { ParallaxQueueSnapshot } from './dreamcatchers'

// Share the latest confirmed snapshot with the cached Dashboard route in this
// tab. Keep personal observation data out of shared or persistent storage.
let latest: ParallaxQueueSnapshot | null = null
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function publishParallaxQueue(snapshot: ParallaxQueueSnapshot) {
  if (latest && snapshot.room.observedAt < latest.room.observedAt) return
  latest = snapshot
  for (const listener of listeners) listener()
}

export function useParallaxQueueUpdate(viewerId: string | null, observedAt: number) {
  const snapshot = useSyncExternalStore(subscribe, () => latest, () => null)
  return snapshot?.viewerId === viewerId && snapshot.room.observedAt >= observedAt ? snapshot : null
}
