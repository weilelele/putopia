import { notFound } from 'next/navigation'
import { ExploreSignalFixture } from './preview'
export const dynamic = 'force-dynamic'
export default async function Page({ searchParams }: { searchParams: Promise<{ counts?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const params = await searchParams
  return <ExploreSignalFixture preVoteCounts={params.counts === 'preloaded'} />
}
