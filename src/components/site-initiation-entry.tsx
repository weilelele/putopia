'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { hasGlobalNavigation, ownerTab } from '@/lib/ui-navigation'
import { FloatingInitiationEntry } from './floating-initiation-entry'
import { useInitiationPayment } from './initiation-updates-provider'

/** Show the unpaid invitation on browsing routes, including direct arrivals. */
export function SiteInitiationEntry() {
  const { user } = useAuth()
  const pathname = usePathname()
  return <InitiationEntry key={user.id ?? 'guest'} pathname={pathname} />
}

export function InitiationEntry({ pathname }: { pathname: string }) {
  const hasPaid = useInitiationPayment()
  const [sourceVisible, setSourceVisible] = useState(false)

  useEffect(() => {
    let source: Element | null = null
    let intersection: IntersectionObserver | null = null
    const bindSource = () => {
      const next = document.querySelector('[data-initiation-source]')
      if (next === source) return
      intersection?.disconnect()
      source = next
      if (!source) {
        setSourceVisible(false)
        return
      }
      intersection = new IntersectionObserver(([entry]) => {
        if (entry.target !== source) return
        setSourceVisible(entry.isIntersecting)
      })
      // The viewport root also clips against the phone/desktop scroll containers.
      intersection.observe(source)
    }
    const mutations = new MutationObserver(bindSource)
    mutations.observe(document.querySelector('.app-shell') ?? document.body, { childList: true, subtree: true })
    bindSource()
    return () => { mutations.disconnect(); intersection?.disconnect() }
  }, [])

  const browsing = ownerTab(pathname) !== null && hasGlobalNavigation(pathname)
  if (hasPaid !== false || !browsing || pathname.startsWith('/voyager-initiation') || (pathname === '/console' && sourceVisible)) return null

  return <FloatingInitiationEntry attention />
}
