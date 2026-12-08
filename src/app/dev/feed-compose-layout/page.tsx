import { notFound } from 'next/navigation'
import { FeedComposeLayoutPreview } from './preview'
export default function Page() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <FeedComposeLayoutPreview />
}
