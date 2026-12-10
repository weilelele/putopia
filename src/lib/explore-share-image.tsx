import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { createAdminClient } from '@/lib/supabase/server'
import { getRoundInvestigations } from '@/lib/dreamcatcher-rounds'
import { SIGNAL_STILL_SETTINGS } from '@/lib/signal-still-canvas'
import { rasterSignalStill } from '@/lib/signal-still-raster'
import {
  SHARE_CARD_SIZES, buildExploreShareCard, exploreShareHeadline, isShareTaskId,
  type ExploreShareCard, type ShareCardFormat,
} from '@/lib/explore-share-card'

const DEEP = '#080C20'
const ORANGE = '#E35205'
const WHITE = '#F5F5F5'
const DIM = 'rgba(245,245,245,0.55)'
const FAINT = 'rgba(245,245,245,0.22)'
const SITE = 'multiverseco.org/worlds'

/** The guest view of one published Explore round, or null when it is not public. */
export async function loadExploreShareCard(taskId: string): Promise<ExploreShareCard | null> {
  if (!isShareTaskId(taskId)) return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dreamcatcher_rounds is not in the generated types yet
  const admin = createAdminClient() as any
  const { data, error } = await admin.from('dreamcatcher_rounds').select('world_id').eq('task_id', taskId).limit(1).maybeSingle()
  if (error || !data?.world_id) return null
  const investigations = await getRoundInvestigations(null, data.world_id, true)
  const investigation = investigations.find(item => item.worldId === data.world_id)
  return investigation ? buildExploreShareCard(investigation, taskId) : null
}

// Courier Prime is the only registered font, so Satori uses it without a fontFamily.
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 700; style: 'normal' }[]> | undefined
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(process.cwd(), 'src/assets/fonts/CourierPrime-regular.ttf')),
    readFile(join(process.cwd(), 'src/assets/fonts/CourierPrime-bold.ttf')),
  ]).then(([regular, bold]) => [
    { name: 'Courier Prime', data: regular, weight: 400, style: 'normal' },
    { name: 'Courier Prime', data: bold, weight: 700, style: 'normal' },
  ])
  return fonts
}

/** Fetch a published still and give it the same low-pixel interference as the vote dialog. */
async function signalStill(url: string, origin: string, size: number): Promise<string | null> {
  try {
    const resolved = new URL(url, origin)
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null
    const response = await fetch(resolved, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    const { pixels } = SIGNAL_STILL_SETTINGS.vote
    const { data, info } = await sharp(Buffer.from(await response.arrayBuffer()))
      .resize(pixels, pixels, { fit: 'cover' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const treated = rasterSignalStill(data, info.width, info.height, 'vote')
    const png = await sharp(Buffer.from(treated), { raw: { width: info.width, height: info.height, channels: 4 } })
      .resize(size, size, { kernel: 'nearest' }).png().toBuffer()
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    return null
  }
}

const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text

function Circle({ src, size, label, highlight }: { src: string | null; size: number; label?: string; highlight?: boolean }) {
  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: Math.round(size * 0.06) }}>
    <div style={{
      display: 'flex', width: size, height: size, borderRadius: size, overflow: 'hidden', background: DEEP,
      border: `${highlight ? 6 : 2}px solid ${highlight ? ORANGE : FAINT}`,
    }}>
      {/* Satori clips an image by its own radius, not its parent's. */}
      {src && <img src={src} width={size} height={size} alt="" style={{ width: '100%', height: '100%', borderRadius: size }} />}
    </div>
    {label && <div style={{ display: 'flex', fontSize: Math.max(24, Math.round(size * 0.1)), fontWeight: 700, color: ORANGE }}>{label}</div>}
  </div>
}

function Candidates({ card, stills, size, gap, maxRow }: { card: ExploreShareCard; stills: (string | null)[]; size: number; gap: number; maxRow: number }) {
  if (card.winner !== null) return <Circle src={stills[card.winner]} size={Math.round(size * 1.7)} highlight />
  return <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap, width: maxRow * size + (maxRow - 1) * gap }}>
    {stills.map((src, index) => <Circle key={index} src={src} size={size} label={String(index + 1)} />)}
  </div>
}

function Kicker({ card, fontSize }: { card: ExploreShareCard; fontSize: number }) {
  const round = card.status === 'confirmed' ? `PARALLAX ARRAY · ${card.finalRound} ROUNDS` : `EXPLORE · ROUND ${card.round} OF ${card.finalRound}`
  return <div style={{ display: 'flex', fontSize, fontWeight: 700, color: ORANGE, letterSpacing: 2 }}>{round}</div>
}

function Wordmark({ fontSize }: { fontSize: number }) {
  return <div style={{ display: 'flex', fontSize, fontWeight: 700, color: WHITE, letterSpacing: 4 }}>MULTIVERSE COLLECTIVE</div>
}

function Cta({ card, fontSize }: { card: ExploreShareCard; fontSize: number }) {
  const action = card.status === 'open' ? `VOTE AT ${SITE.toUpperCase()}` : `OBSERVE AT ${SITE.toUpperCase()}`
  return <div style={{ display: 'flex', alignSelf: 'stretch', justifyContent: 'center', padding: `${Math.round(fontSize * 0.7)}px 24px`, background: ORANGE, color: DEEP, fontSize, fontWeight: 700, letterSpacing: 2 }}>{action}</div>
}

function CardLayout({ card, stills, format }: { card: ExploreShareCard; stills: (string | null)[]; format: ShareCardFormat }) {
  const headline = exploreShareHeadline(card).toUpperCase()
  const base = { display: 'flex', width: '100%', height: '100%', background: DEEP, color: WHITE } as const
  if (format === 'og') {
    return <div style={{ ...base, flexDirection: 'row', padding: 56, gap: 48 }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 560 }}>
        <Wordmark fontSize={24} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Kicker card={card} fontSize={24} />
          <div style={{ display: 'flex', fontSize: 54, fontWeight: 700, lineHeight: 1.08 }}>{clip(card.title, 48)}</div>
          {card.submitter && <div style={{ display: 'flex', fontSize: 26, color: DIM }}>Reported by {clip(card.submitter, 32)}</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 700 }}>{headline}</div>
          <Cta card={card} fontSize={22} />
        </div>
      </div>
      <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Candidates card={card} stills={stills} size={card.candidates.length > 2 ? 210 : 230} gap={24} maxRow={2} />
      </div>
    </div>
  }
  const story = format === 'story'
  return <div style={{ ...base, flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: story ? '140px 72px 150px' : '64px 72px' }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: story ? 28 : 16, textAlign: 'center' }}>
      <Wordmark fontSize={story ? 32 : 28} />
      <Kicker card={card} fontSize={story ? 34 : 30} />
      <div style={{ display: 'flex', fontSize: story ? 84 : 64, fontWeight: 700, lineHeight: 1.06, textAlign: 'center' }}>{clip(card.title, 48)}</div>
      {card.submitter && <div style={{ display: 'flex', fontSize: story ? 34 : 30, color: DIM }}>Reported by {clip(card.submitter, 32)}</div>}
    </div>
    <Candidates card={card} stills={stills} size={story ? 400 : card.candidates.length > 2 ? 290 : 380} gap={story ? 48 : 36} maxRow={2} />
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch', gap: story ? 40 : 28 }}>
      <div style={{ display: 'flex', fontSize: story ? 56 : 46, fontWeight: 700, textAlign: 'center' }}>{headline}</div>
      <Cta card={card} fontSize={story ? 32 : 28} />
    </div>
  </div>
}

function FallbackLayout({ format }: { format: ShareCardFormat }) {
  const scale = format === 'og' ? 1 : 1.4
  return <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 72 * scale, background: DEEP, color: WHITE }}>
    <Wordmark fontSize={28 * scale} />
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 * scale }}>
      <div style={{ display: 'flex', fontSize: 28 * scale, fontWeight: 700, color: ORANGE, letterSpacing: 2 }}>PARALLAX ARRAY · EXPLORE</div>
      <div style={{ display: 'flex', fontSize: 64 * scale, fontWeight: 700, lineHeight: 1.08 }}>Report a world you have seen. Vote on the signals that come back.</div>
    </div>
    <div style={{ display: 'flex', fontSize: 28 * scale, color: DIM }}>{SITE}</div>
  </div>
}

export async function renderExploreShareImage(card: ExploreShareCard | null, format: ShareCardFormat, origin: string) {
  const { width, height } = SHARE_CARD_SIZES[format]
  const winnerOnly = card?.winner ?? null
  const stillSize = format === 'og' ? 420 : 720
  const stills = card
    ? await Promise.all(card.candidates.map((url, index) => winnerOnly === null || winnerOnly === index ? signalStill(url, origin, stillSize) : Promise.resolve(null)))
    : []
  return new ImageResponse(card ? <CardLayout card={card} stills={stills} format={format} /> : <FallbackLayout format={format} />, {
    width, height, fonts: await loadFonts(),
    headers: { 'Cache-Control': card ? 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600' : 'public, max-age=0, s-maxage=60' },
  })
}
