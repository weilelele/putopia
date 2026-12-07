'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import posthog from 'posthog-js'
import { OnboardingSuccessScreen } from '@/components/onboarding-success-screen'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveInput } from '@/components/archive-input'
import { ArchiveField } from '@/components/archive-field'
import { ONBOARDING_SUCCESS_STORAGE_KEY, type OnboardingSuccessVariant } from '@/lib/onboarding-success-experiment'
import s from './preview.module.css'

/** Current email flow plus a historical B reference; local state only, no email or enrollment writes. */
export function OnboardingSuccessPreview({ variant, presentation = false }: { variant: OnboardingSuccessVariant; presentation?: boolean }) {
  const router = useRouter()
  const [email, setEmail] = useState('voyager@gmail.com')
  const [editing, setEditing] = useState(false)
  const [replay, setReplay] = useState(0)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEmail(email.trim().toLowerCase())
    setEditing(false)
  }
  function returningVisit() {
    localStorage.setItem('putopia_pending_email', email)
    localStorage.setItem(ONBOARDING_SUCCESS_STORAGE_KEY, JSON.stringify({ variant, deviceId: posthog.get_property('$device_id') ?? 'preview-browser' }))
    window.location.assign('/new?qa=1')
  }
  return <main className={s.preview}>
    {!presentation && <aside className={s.toolbar} aria-label="Preview controls">
      <span>Preview · No email is sent · No experiment enrollment</span>
      <nav aria-label="Compare variants">
        <Link href="?variant=test" aria-current={variant === 'test' ? 'page' : undefined}>Historical B reference</Link>
        <Link href="?variant=control" aria-current={variant === 'control' ? 'page' : undefined}>Email activation</Link>
        <ArchiveButton type="button" variant="ghost" size="compact" onClick={returningVisit}>Test returning visit</ArchiveButton>
        <ArchiveButton type="button" variant="ghost" size="compact" onClick={() => setReplay(value => value + 1)}>Replay entrance</ArchiveButton>
        <Link href={`?variant=${variant}&presentation=1`}>Full-screen preview</Link>
      </nav>
    </aside>}
    <div className={!editing ? s.invitationStage : s.stage}><div className={!editing ? s.invitationShell : s.shell}>
      {editing ? <form className={s.form} onSubmit={submit}>
        <ArchiveField htmlFor="preview-email" label="YOUR EMAIL">
          <ArchiveInput id="preview-email" type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} />
        </ArchiveField>
        <ArchiveButton type="submit" fullWidth>Confirm email</ArchiveButton>
      </form> : <OnboardingSuccessScreen key={replay} email={email} variant={variant} onStartOver={() => setEditing(true)}
        onInitiation={() => window.location.assign('/dev/voyager-initiation?state=guest&briefing=1&qa=1')}
        onEnter={() => router.push('/console?qa=1')} />}
    </div></div>
  </main>
}
