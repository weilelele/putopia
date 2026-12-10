'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'
import { worldIdFromLegacyHref, worldObservationHref } from '@/lib/worlds-navigation'
import { useOpenObservation } from './world-observation-provider'

/** Internal world links open in place, with a shareable destination for new tabs. */
export function WorldObservationLink({ href, worldId, title, onClick, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & {
  href?: string; worldId?: string; title?: string
}) {
  const open = useOpenObservation()
  const legacyId = worldIdFromLegacyHref(href)
  const id = worldId ?? legacyId
  const destination = id && (!href || legacyId) ? worldObservationHref(id) : href ?? '#'
  return <Link {...props} href={destination} title={title}
    aria-haspopup={id && open ? 'dialog' : props['aria-haspopup']}
    onClick={event => {
      onClick?.(event)
      if (!id || !open || event.defaultPrevented || props.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      open({ worldId: id, title }, event.currentTarget)
    }} />
}
