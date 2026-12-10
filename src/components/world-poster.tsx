import { WorldObservationLink } from '@/components/world-observation-link'
import type { CSSProperties, ReactNode } from 'react'
import { LazyImage } from '@/components/lazy-image'
import SmartImage from '@/components/smart-image'

// Unified world card: the chosen atmosphere color (or uploaded image) fills the
// whole card as a background; eyebrow / title / description / author sit on top.
// One layout for every surface (Raw Imagination, Signal Tuning, Established,
// console dashboard) so all world visuals read consistently.

type PosterWorld = {
  id: string
  name: string
  name_en?: string | null
  description?: string | null
  gradient_from?: string | null
  gradient_to?: string | null
  image_path?: string | null
  discoverer_name?: string | null
  discoverer_avatar_url?: string | null
}

function initialsOf(name?: string | null) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}

export function WorldPoster({
  world,
  cover,
  eyebrow,
  eyebrowColor = 'rgba(255,255,255,0.7)',
  date,
  descLines = 3,
  minHeight = 190,
  badge,
  hoverBorder = 'rgba(255,255,255,0.28)',
  eyebrowStyle,
  hideDescription = false,
  noBorder = false,
}: {
  world: PosterWorld
  cover?: string | null
  eyebrow?: string
  eyebrowColor?: string
  date?: ReactNode
  descLines?: number
  minHeight?: number
  badge?: ReactNode
  hoverBorder?: string
  orangeMask?: boolean
  eyebrowStyle?: CSSProperties
  hideDescription?: boolean
  noBorder?: boolean
}) {
  const displayName = world.name_en || world.name
  const bg = cover ?? world.image_path ?? null

  return (
    <WorldObservationLink
      worldId={world.id}
      className="world-poster"
      style={{
        display: 'block', textDecoration: 'none', position: 'relative',
        minHeight, overflow: 'hidden',
        border: noBorder ? 'none' : '1px solid rgba(255,255,255,0.08)',
        background: 'var(--bg-panel)',
        ['--poster-hover' as string]: hoverBorder,
      }}
    >
      {bg && (
        // Cover and caption occupy separate flat surfaces for consistent contrast.
        <div style={{ position: 'relative', height: 180 }}>
          <LazyImage
            src={bg}
            className="world-poster-img"
            style={{ objectFit: 'cover', display: 'block' }}
          />
        </div>
      )}
      {badge && <div style={{ position: 'absolute', top: 8, right: 8 }}>{badge}</div>}

      <div style={{ position: 'relative', padding: '16px', display: 'flex', flexDirection: 'column', minHeight, boxSizing: 'border-box' }}>
        {eyebrow && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', letterSpacing: '0.14em', color: eyebrowColor, ...eyebrowStyle }}>
            {eyebrow}
          </div>
        )}
        <div style={{ flex: 1 }} />
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--color-star)', letterSpacing: '0.02em', marginBottom: 6, lineHeight: 1.25 }}>
          {displayName}
        </div>
        {!hideDescription && world.description && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', lineHeight: 1.55, color: 'rgba(255,255,255,0.85)', marginBottom: 11, display: '-webkit-box', WebkitLineClamp: descLines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {world.description}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, paddingTop: 9, borderTop: '1px solid rgba(255,255,255,0.14)' }}>
          {world.discoverer_avatar_url ? (
            <SmartImage src={world.discoverer_avatar_url} alt="" sizes="18px" width={18} height={18} style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid rgba(255,255,255,0.25)' }} />
          ) : (
            <div style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', fontWeight: 700, background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.25)' }}>
              {initialsOf(world.discoverer_name)}
            </div>
          )}
          {world.discoverer_name && (
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', color: 'rgba(255,255,255,0.8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {world.discoverer_name}
            </span>
          )}
          {date && (
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-caption)', color: 'rgba(255,255,255,0.5)', letterSpacing: '0.04em', flexShrink: 0, marginLeft: 'auto' }}>
              {date}
            </span>
          )}
        </div>
      </div>
    </WorldObservationLink>
  )
}
