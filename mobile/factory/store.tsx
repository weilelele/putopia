// Factory data store — the bundled manifest + her progress, persisted locally.
//
// The SEED (bundled, frozen) is the structural truth: id / type / serial /
// tagText. Her progress (written/locked/verified/uid/dead) is an overlay keyed
// by row id, persisted to the document directory after every change and merged
// back onto SEED on load. So a manifest update can add rows without wiping
// progress, and nothing depends on a server.

import * as FileSystem from 'expo-file-system/legacy'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Share } from 'react-native'
import { SEED, type SeedRow } from './manifestSeed'

export type Progress = {
  written?: string // ISO timestamp
  locked?: string // ISO timestamp (retail only)
  verified?: string // ISO timestamp
  uid?: string
  dead?: boolean
}
export type Row = SeedRow & Progress
type Overlay = Record<number, Progress>

export const RETAIL_FAMILIES = ['facet', 'sector', 'quadrant', 'paradox'] as const
export type Family = (typeof RETAIL_FAMILIES)[number] | 'wifi'

const PROGRESS_FILE = `${FileSystem.documentDirectory ?? ''}factory-progress-v1.json`
const now = () => new Date().toISOString()

function rowsFrom(overlay: Overlay): Row[] {
  return SEED.map((s) => ({ ...s, ...(overlay[s.id] ?? {}) }))
}

type FactoryApi = {
  loading: boolean
  rows: Row[]
  nextRow: (family: Family) => Row | null
  familyStats: (family: Family) => { done: number; dead: number; total: number }
  isWifiUidDone: (uid: string) => boolean
  recordRetail: (id: number, uid: string | null) => Promise<void>
  recordWifi: (id: number, uid: string | null) => Promise<void>
  markDead: (id: number) => Promise<void>
  writtenRows: () => Row[]
  exportCsv: () => Promise<void>
}

const Ctx = createContext<FactoryApi | null>(null)

export function FactoryProvider({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<Overlay>({})
  const [loading, setLoading] = useState(true)
  const overlayRef = useRef<Overlay>({})

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const info = await FileSystem.getInfoAsync(PROGRESS_FILE)
        if (info.exists) {
          const raw = await FileSystem.readAsStringAsync(PROGRESS_FILE)
          const parsed = JSON.parse(raw) as Overlay
          if (active) {
            overlayRef.current = parsed
            setOverlay(parsed)
          }
        }
      } catch {
        // corrupt/missing progress file -> start clean rather than crash
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const persist = useCallback(async (next: Overlay) => {
    overlayRef.current = next
    setOverlay(next)
    try {
      await FileSystem.writeAsStringAsync(PROGRESS_FILE, JSON.stringify(next))
    } catch {
      // best-effort; state stays in memory even if the write fails
    }
  }, [])

  const update = useCallback(
    (id: number, patch: Progress) =>
      persist({ ...overlayRef.current, [id]: { ...overlayRef.current[id], ...patch } }),
    [persist],
  )

  const rows = useMemo(() => rowsFrom(overlay), [overlay])

  const nextRow = useCallback(
    (family: Family): Row | null =>
      rows.find((r) => r.type === family && !r.written && !r.dead) ?? null,
    [rows],
  )

  const familyStats = useCallback(
    (family: Family) => {
      const inFamily = rows.filter((r) => r.type === family)
      return {
        done: inFamily.filter((r) => r.written && !r.dead).length,
        dead: inFamily.filter((r) => r.dead).length,
        total: inFamily.length,
      }
    },
    [rows],
  )

  const isWifiUidDone = useCallback(
    (uid: string) => rows.some((r) => r.type === 'wifi' && r.uid === uid),
    [rows],
  )

  const recordRetail = useCallback(
    (id: number, uid: string | null) => {
      const t = now()
      return update(id, { written: t, locked: t, verified: t, uid: uid ?? undefined })
    },
    [update],
  )

  const recordWifi = useCallback(
    (id: number, uid: string | null) => {
      const t = now()
      return update(id, { written: t, verified: t, uid: uid ?? undefined })
    },
    [update],
  )

  const markDead = useCallback((id: number) => update(id, { dead: true }), [update])

  const writtenRows = useCallback(() => rows.filter((r) => r.written), [rows])

  const exportCsv = useCallback(async () => {
    const header = 'id,type,serial,tag_text,written,locked,verified,uid'
    const lines = rows.map((r) => {
      const verified = r.dead ? 'DEAD' : (r.verified ?? '')
      return [r.id, r.type, r.serial, r.tagText, r.written ?? '', r.locked ?? '', verified, r.uid ?? ''].join(',')
    })
    const csv = [header, ...lines].join('\n')
    const outFile = `${FileSystem.documentDirectory ?? ''}manifest-export.csv`
    await FileSystem.writeAsStringAsync(outFile, csv)
    await Share.share({ url: outFile, title: 'manifest-export.csv' })
  }, [rows])

  const api: FactoryApi = {
    loading,
    rows,
    nextRow,
    familyStats,
    isWifiUidDone,
    recordRetail,
    recordWifi,
    markDead,
    writtenRows,
    exportCsv,
  }

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useFactory(): FactoryApi {
  const api = useContext(Ctx)
  if (!api) throw new Error('useFactory must be used within FactoryProvider')
  return api
}
