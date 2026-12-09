import { notFound } from 'next/navigation'
import { FeedComposeLayoutPreview } from './preview'
export default async function Page({ searchParams }: { searchParams: Promise<{ screen?: string; paid?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const params = await searchParams
  return <FeedComposeLayoutPreview initialScreen={params.screen} initialPaid={params.paid === '1'} />
}
