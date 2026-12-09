'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { publishInitiationContent } from '@/lib/actions/initiation-updates'
import type { InitiationUpdateSection } from '@/lib/initiation-updates'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveInput, ArchiveSelect, ArchiveTextarea } from '@/components/archive-input'
import styles from './updates.module.css'

export function InitiationUpdateEditor({ publish = publishInitiationContent }: { publish?: typeof publishInitiationContent }) {
  const router = useRouter()
  const [revision, setRevision] = useState('')
  const [section, setSection] = useState<InitiationUpdateSection>('intro')
  const [summary, setSummary] = useState('')
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [published, setPublished] = useState(false)
  const changed = () => { setPublished(false); setError('') }
  return <form className={styles.editor} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await publish({ revision, section, summary, detail })
      if (result.error) setError(result.error)
      else { setPublished(true); router.refresh() }
    } catch { setError('Publication could not be confirmed. Retry with the same Release ID and text.') }
    finally { setBusy(false) }
  }}>
    <label htmlFor="release-id">Release ID</label><ArchiveInput id="release-id" value={revision} required maxLength={120} disabled={busy} onChange={event => { setRevision(event.target.value); changed() }} aria-describedby="release-id-help" />
    <p id="release-id-help">Use a unique name for each update. Retrying the same release and text will not publish twice.</p>
    <label htmlFor="update-section">Where users view this update</label><ArchiveSelect id="update-section" value={section} disabled={busy} onChange={event => { setSection(event.target.value as InitiationUpdateSection); changed() }}>
      <option value="intro">Initiation overview</option><option value="pack_1">Package 1</option><option value="pack_2">Package 2</option><option value="pack_3">Package 3 · Console</option><option value="pack_4">Package 4</option>
    </ArchiveSelect>
    <label htmlFor="update-summary">Reminder summary</label><ArchiveInput id="update-summary" value={summary} required maxLength={80} disabled={busy} onChange={event => { setSummary(event.target.value); changed() }} />
    <label htmlFor="update-detail">Update text</label><ArchiveTextarea id="update-detail" value={detail} required maxLength={2000} disabled={busy} rows={6} onChange={event => { setDetail(event.target.value); changed() }} />
    <p>This text appears in the selected section. Its reminder clears after the user views it.</p>
    {error && <p role="alert">{error}</p>}
    {published && <p role="status">Published. The update is now available to registered users.</p>}
    <ArchiveButton type="submit" loading={busy} disabled={published || !revision.trim() || !summary.trim() || !detail.trim()}>Publish update</ArchiveButton>
  </form>
}
