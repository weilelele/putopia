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

  await advanceDreamcatcherRounds()
  const worldlab = process.env.PARALLAX_GENERATION_PROVIDER === 'worldlab'
  const token = process.env.DREAMCATCHER_WORLDLAB_TOKEN?.trim()
  const [cosmo, generation] = await Promise.all([
    syncDreamcatcherCosmo(worldlab),
    worldlab && token ? syncDreamcatcherWorldLab(token) : null,
  ])
  await advanceDreamcatcherRounds()
  if (worldlab && !token) return NextResponse.json({ ok: false, reason: 'WorldLab token is missing', cosmo }, { status: 503 })
  return NextResponse.json({ ok: true, cosmo, worldlab: generation })
}
