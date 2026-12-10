import { Suspense, cache } from 'react'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { getAllWorlds, getDiscovererAvatars, getLatestWorldCovers } from '@/lib/actions/worlds'
import { SectionTracker } from '@/components/section-tracker'
import { WorldFeed } from '@/components/world-feed'
import { getFirstObservers, getWorldReportStats } from '@/lib/actions/world-reports'
import { orderFeed } from '@/lib/world-feed-order'
import { isFuzzyWorld, isOfficialWorld, worldByline, worldTags } from '@/lib/world-presentation'
import { WorldsSectionTabs } from '@/components/worlds-section-tabs'
import { ArchiveCard } from '@/components/archive-card'
import { RootBrandHeader } from '@/components/root-brand-header'
import { stillImage } from '@/lib/dashboard-media'
import WorldsLivePage from './live/page'
import { loadExploreShareCard } from '@/lib/explore-share-image'
import { exploreShareDescription, exploreShareImagePath, exploreVotePath, isShareTaskId } from '@/lib/explore-share-card'

export const dynamic = 'force-dynamic'

// Per-request memoised loaders, so sections that share a query don't re-run it
// (React.cache dedupes within a single render). Each section awaits only what it
// needs and streams in independently via <Suspense>, so the slow Signal Tuning
// covers can't block — or blank — the rest of the page.
const loadWorlds = cache(getAllWorlds)

// ─── Observe feed: established worlds ─────────────────────────────────────────

async function ObserveFeed() {
  // Newest first (the loader returns oldest first).
  const worlds = [...(await loadWorlds())].reverse()
  if (!worlds.length) return <div className="archive-empty-state">NO WORLDS TO OBSERVE YET</div>
  const ids = worlds.map((w) => w.id)
  const [avatars, stats, observers, signals] = await Promise.all([
    getDiscovererAvatars(worlds.map((w) => w.discoverer_id ?? '')).catch(() => ({} as Record<string, string>)),
    getWorldReportStats(ids).catch(() => ({} as Awaited<ReturnType<typeof getWorldReportStats>>)),
    getFirstObservers(ids).catch(() => ({} as Awaited<ReturnType<typeof getFirstObservers>>)),
    getLatestWorldCovers(ids).catch(() => null),
  ])
  const feed = worlds.filter(w => !w.submitted_by || !signals || !!signals[w.id]).map((w) => {
    const observer = observers[w.id] ?? null
    const byline = worldByline(w, observer)
    const signal = signals?.[w.id]
    return {
      id: w.id,
      name: w.name_en || w.name,
      cover: signal?.cover ?? stillImage('image', w.image_path) ?? stillImage('image', observer?.image) ?? null,
      byline,
      avatar: isOfficialWorld(w.id) ? observer?.avatar ?? null : byline.profileId ? avatars[byline.profileId] ?? null : null,
      tags: worldTags(w, isFuzzyWorld(w.id, observer)),
      seen: stats[w.id]?.seen ?? 0,
      anomalies: stats[w.id]?.anomalies ?? 0,
      featured: false,
    }
  })
  // The newest world that has a photo leads (stand-in for a real "featured" flag).
  const ordered = orderFeed(feed, (w) => !!w.cover)
  if (ordered[0]?.cover) ordered[0].featured = true
  return <WorldFeed worlds={ordered} />
}

function FeedSkeleton() {
  return (
    <div className="worlds-feed">
      {Array.from({ length: 4 }).map((_, i) => (
        <ArchiveCard key={i} className="wr-skeleton archive-poster-skeleton" />
      ))}
    </div>
  )
}

// ─── Share previews ───────────────────────────────────────────────────────────

/** A shared Explore vote link unfurls as its round's card on Facebook, Instagram DMs and messengers. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ vote?: string | string[] }> }): Promise<Metadata> {
  const { vote } = await searchParams
  if (!isShareTaskId(vote)) return {}
  const card = await loadExploreShareCard(vote).catch(() => null)
  if (!card) return {}
  const head = await headers()
  const host = head.get('x-forwarded-host') ?? head.get('host')
  const origin = host ? `${head.get('x-forwarded-proto') ?? 'https'}://${host}` : (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://multiverseco.org')
  const title = `${card.title} · Round ${card.round} — Multiverse Collective`
  const description = exploreShareDescription(card)
  const image = { url: `${origin}${exploreShareImagePath(card.taskId, 'og')}`, width: 1200, height: 630, alt: description }
  return {
    title, description,
    openGraph: { type: 'website', siteName: 'Multiverse Collective', title, description, url: `${origin}${exploreVotePath(card.taskId)}`, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  }
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function WorldsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; submitted?: string; report?: string | string[]; vote?: string | string[]; observation?: string | string[]; focus?: string | string[] }>
}) {
  const params = await searchParams
  const submittedName = params.submitted
  if (params.section !== 'observe' && !submittedName) return <WorldsLivePage searchParams={searchParams} />

  return (
    <main className="main pilot-archive-page archive-collection-page worlds-page">
      <SectionTracker section="worlds" />

      <style>{`@keyframes wrPulse{0%,100%{opacity:.45}50%{opacity:.85}}.wr-skeleton{animation:wrPulse 1.2s ease-in-out infinite}`}</style>

      {submittedName && (
        <div className="archive-form-message is-success archive-success-banner">
          <span style={{ color: 'var(--color-ok)', fontSize: '1rem', flexShrink: 0 }}>✓</span>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', color: 'var(--color-ok)', letterSpacing: '0.15em', marginBottom: '0.125rem' }}>
              SIGHTING FILED
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', color: 'var(--color-star-dim)', letterSpacing: '0.04em' }}>
              &ldquo;{decodeURIComponent(submittedName)}&rdquo; has entered the pipeline for Architect review.
            </div>
          </div>
        </div>
      )}

      <h1 className="sr-only">Worlds</h1>
      <RootBrandHeader />
      <WorldsSectionTabs active="observe" />

      <Suspense fallback={<FeedSkeleton />}>
        <ObserveFeed />
      </Suspense>

    </main>
  )
}
