'use client'

import { Suspense, use, type ComponentProps } from 'react'
import type { DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import { DreamcatcherLiveVideo } from './dreamcatcher-live-video'

type VideoProps = Omit<ComponentProps<typeof DreamcatcherLiveVideo>, 'library'>
type Library = DreamcatcherLiveVideoLibrary | null

function ResolvedVideo({ library, ...props }: VideoProps & { library: Promise<Library> }) {
  const resolved = use(library)
  return <DreamcatcherLiveVideo {...props} library={resolved} />
}

/** Keep the existing room image visible while optional video metadata streams. */
export function DeferredDreamcatcherLiveVideo({ library, ...props }: VideoProps & { library: Library | Promise<Library> }) {
  if (!library || !('then' in library)) return <DreamcatcherLiveVideo {...props} library={library} />
  return (
    <Suspense fallback={<DreamcatcherLiveVideo {...props} library={null} />}>
      <ResolvedVideo {...props} library={library} />
    </Suspense>
  )
}
