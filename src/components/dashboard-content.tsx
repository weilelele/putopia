'use client'
import { PublisherIdentity } from './news-content'
import { useRef, useState } from 'react'
import { WorldObservationLink } from './world-observation-link'
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react'
import SmartImage from './smart-image'
import { ExploreSignalStill } from './explore-signal-still'
import { ExploreSignalMosaic } from './explore-signal-mosaic'
import { ArchiveButton } from './archive-button'
import { ArchiveLinkButton } from './archive-link-button'
import type { DashboardUpdate, DashboardEvent } from '@/lib/dashboard-model'
export function UpdateTimeline({ updates, actions }: { updates: DashboardUpdate[]; actions?: Readonly<Record<string, () => void>> }) {
  const [failedImages, setFailedImages] = useState<string[]>([])
  return <ol className="update-timeline">{updates.map(item => {
    const images = (item.locked ? [] : item.images?.length ? item.images : item.image ? [item.image] : []).filter(src => src && !failedImages.includes(src))
    return <li key={item.id} className="update-row">
      <div className="update-time"><span aria-hidden className="update-node" /><time dateTime={item.occurredAt} title={new Date(item.occurredAt).toISOString()}>{new Date(item.occurredAt).toISOString().slice(5,10).replace('-','/')}</time></div>
      <WorldObservationLink className={`update-content update-content--compact${images.length ? '' : ' update-content--text'}`} href={item.href} scroll={false} aria-haspopup={actions?.[item.id] ? 'dialog' : undefined} onClick={actions?.[item.id] ? event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); actions[item.id]() } : undefined}>
        {images[0] && <span className="update-thumbnail">
          <>{item.category === 'Established world' ? <ExploreSignalStill src={images[0]} sizes="120px" /> : <SmartImage src={images[0]} alt="" width={120} height={96} sizes="(max-width: 359px) 72px, (max-width: 767px) 88px, 120px" className="update-image" onError={() => setFailedImages(current => [...current, images[0]])} />}</>
          {images.length > 1 && <span className="update-image-count" aria-label={`${images.length} images`}>+{images.length - 1}</span>}
        </span>}
        <div className="update-copy"><span className="update-category">{item.category}</span><h3>{item.title}</h3>{!item.locked && item.authorName && <PublisherIdentity name={item.authorName} avatar={item.authorAvatar} />}{item.locked ? <p>Restricted · sign in with eligible access</p> : item.description && <p>{item.description}</p>}</div>
      </WorldObservationLink>
    </li>
  })}</ol>
}
export function EventRail({ events, onOpenVote }: { events: DashboardEvent[]; onOpenVote?: (event: DashboardEvent, opener: HTMLButtonElement) => void }) {
  const rail = useRef<HTMLUListElement>(null)
  const [position, setPosition] = useState(0)
  const move = (direction: number) => {
    const next = Math.max(0, Math.min(events.length - 1, position + direction))
    const el = rail.current; const card = el?.children[next] as HTMLElement | undefined
    if (el && card) { el.scrollTo({ left: card.offsetLeft - (el.firstElementChild as HTMLElement).offsetLeft, behavior: 'instant' }); setPosition(next) }
  }
  return <div className="event-rail-wrap">
    {events.length > 1 && <div className="event-rail-controls"><ArchiveButton variant="ghost" size="compact" aria-label="Previous vote" disabled={position === 0} onClick={() => move(-1)}><ChevronLeft aria-hidden size={20} /></ArchiveButton><span aria-live="polite">{position + 1} / {events.length}</span><ArchiveButton variant="ghost" size="compact" aria-label="Next vote" disabled={position === events.length - 1} onClick={() => move(1)}><ChevronRight aria-hidden size={20} /></ArchiveButton></div>}
    <ul className="event-rail" ref={rail} onScroll={() => { const el=rail.current; if(!el) return; const cards=[...el.children] as HTMLElement[]; let nearest=0; cards.forEach((card,i)=>{if(Math.abs(card.offsetLeft-cards[0].offsetLeft-el.scrollLeft)<Math.abs(cards[nearest].offsetLeft-cards[0].offsetLeft-el.scrollLeft)) nearest=i});setPosition(el.scrollLeft >= el.scrollWidth - el.clientWidth - 2 ? events.length - 1 : nearest) }}>
      {events.map(event => <li className="event-card" key={event.id}>
        {event.images?.length ? <ExploreSignalMosaic images={event.images} sizes="(min-width: 768px) 176px, 40vw" className="event-signal-cover" />
          : event.image && (['Explore vote', 'Signal Tuning'].includes(event.kind)
          ? <span className="event-signal-cover"><ExploreSignalStill src={event.image} sizes="320px" /></span>
          : <SmartImage src={event.image} alt="" width={480} height={270} sizes="(min-width:768px) 340px, 85vw" />)}
        <div className="event-copy"><span className="update-category">{event.kind}</span><h3>{event.title}</h3><p>{event.description}</p>{event.endsAt && <time dateTime={event.endsAt}>Closes {new Date(event.endsAt).toISOString().slice(0,16).replace('T',' ')} UTC</time>}
          {event.voteTaskId && onOpenVote ? <ArchiveButton variant="primary" fullWidth aria-haspopup="dialog"
            onClick={click => onOpenVote(event, click.currentTarget)}>{event.action}<ArrowRight aria-hidden size={18} /></ArchiveButton>
            : <ArchiveLinkButton href={event.href} variant="primary" fullWidth>{event.action}<ArrowRight aria-hidden size={18} /></ArchiveLinkButton>}
        </div>
      </li>)}
    </ul>
  </div>
}
