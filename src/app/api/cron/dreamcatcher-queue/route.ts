import { syncDreamcatcherCosmo } from '@/lib/signal/dreamcatcher-cosmo-sync'
import { syncDreamcatcherWorldLab } from '@/lib/signal/dreamcatcher-worldlab'
import { advanceDreamcatcherRounds } from '@/lib/dreamcatcher-rounds'
import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!isCronAuthorized(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (process.env.VERCEL_ENV === 'preview') return NextResponse.json({ ok: true, reason: 'Preview queue disabled' })
  if (process.env.PARALLAX_GENERATION_ENABLED !== 'true') return NextResponse.json({ ok: true, reason: 'Parallax generation paused' })
  const token = process.env.DREAMCATCHER_WORLDLAB_TOKEN?.trim()
  if (process.env.PARALLAX_GENERATION_PROVIDER !== 'worldlab' || !token) {
    return NextResponse.json({ ok: false, reason: 'WorldLab configuration incomplete' }, { status: 503 })
  }

  await advanceDreamcatcherRounds()
  const [cosmo, generation] = await Promise.all([
    syncDreamcatcherCosmo(true),
    syncDreamcatcherWorldLab(token),
  ])
  await advanceDreamcatcherRounds()
  return NextResponse.json({ ok: true, cosmo, worldlab: generation })
}
