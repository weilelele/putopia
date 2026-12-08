'use client'

import { INITIATION_PRICES, initiationPriceLabel } from '@/lib/initiation-pricing'
import { ANTENNA } from '@/lib/antenna-copy'
import { PARALLAX_ARRAY } from '@/lib/parallax-array'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, CircleAlert } from 'lucide-react'
import SmartImage from '@/components/smart-image'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { MemberStrip } from './member-strip'
import { ConsoleCarousel } from './console-carousel'
import type { InitiationPublicMember, InitiationSnapshot } from '@/lib/initiation-types'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveSheet } from '@/components/archive-sheet'
import type { VoyagerQuizServices } from '@/components/voyager-profile-quiz'
import { PostPaymentCalibration } from './post-payment-calibration'
import { CheckoutSignIn, type CheckoutSignInServices, type EmailCheckoutStep } from './checkout-sign-in'
import styles from './initiation.module.css'
import { INITIATION_FAQ_GROUPS, MEMBERSHIP_FAQ_GROUPS } from './faq'
import { MembershipPurchase, type MembershipPreview } from './membership-purchase'
import { membershipOffers, type MembershipTarget } from '@/lib/voyager-membership-offers'
import { PACK_ONE_MEDIA } from './pack-one-media'
import { deviceSourcePath, initiationLoginPath } from './navigation'
import { useInitiationEngagement } from './use-initiation-engagement'
import { useInitiationAnalytics } from './use-initiation-analytics'
import { initiationNextStep } from '@/lib/initiation-analytics'
import { initiationCheckoutProvider, requestInitiationCheckout, type InitiationCheckoutInput, type InitiationCheckoutResult } from '@/lib/initiation-checkout-request'
import { initiationPackProgress } from '@/lib/initiation-pack-progress'
import type { InitiationUpdate } from '@/lib/initiation-updates'
import { InitiationUpdateNotice, type InitiationReadAction } from '@/components/initiation-update-notice'
import { useInitiationUpdates } from '@/components/initiation-updates-provider'
import { INITIATION_DISPATCH_LABELS, INITIATION_DISPATCH_SUMMARY } from '@/lib/initiation-shipping'
import { checkShopifyBundlePilotPayment } from '@/lib/actions/shopify-bundle-pilot'
import { InitiationBriefing } from './briefing/initiation-briefing'
import { BRIEFING_STORAGE_KEY, briefingAudience, briefingLinkOpens, briefingRecord, shouldAutoOpenBriefing, type BriefingOutcome, type BriefingRegion } from '@/lib/initiation-briefing'

const SOURCE_KEY = 'mc:initiation:device-source'
const subscribeToSource = () => () => {}
function readDeviceSource() {
  try { return deviceSourcePath(sessionStorage.getItem(SOURCE_KEY)) } catch { return null }
}
const emptyDeviceSource = () => null
// '' = nothing stored yet; 'server' and 'unavailable' never auto-open (no way to remember a dismissal).
function readBriefingStore() {
  try { return localStorage.getItem(BRIEFING_STORAGE_KEY) ?? '' } catch { return 'unavailable' }
}
const serverBriefingStore = () => 'server'
function writeBriefingStore(outcome: BriefingOutcome, page: number) {
  try { localStorage.setItem(BRIEFING_STORAGE_KEY, briefingRecord(outcome, page)) } catch { /* Storage is a convenience only. */ }
}


const paymentMessages: Partial<Record<InitiationSnapshot['paymentStatus'], string>> = {
  pending: 'Payment is being processed. Membership and deliveries unlock only after payment is confirmed. Refresh to check the latest status.',
  payment_failed: 'Payment was not completed. You can retry when checkout is available.',
  refunded: 'Your Initiation payment was refunded. Previous delivery records remain visible; an active Console claim is not implied.',
  disputed: 'Your payment is under review. Entitlements may be paused until the review is complete.',
  payment_review: 'Your payment needs review. Initiation is not confirmed yet.',
}

const packs = [
  { title: 'Initial Voyager Pack', ...PACK_ONE_MEDIA, description: 'A welcome letter and exclusive Voyager badge.' },
  { title: ANTENNA.firstMention, image: ANTENNA.image, alt: ANTENNA.imageAlt, description: ANTENNA.packDescription },
  { title: 'Multiverse Console', image: '/assets/voyager-initiation/console-multiview-portrait.png', alt: 'Multiverse Console in the Kyoto workshop: front, rear, side display and control dial views', featured: true, description: 'Your own device for exploring and interacting with parallel worlds.' },
  { title: 'A Fourth Delivery', image: '/assets/voyager-initiation/fourth-delivery.png', alt: 'A sealed envelope awaiting its reveal', description: 'Contents to be announced.', planned: true },
]

// Mission briefings are one of the four digital Membership benefits.
const missionImage = { image: '/assets/voyager-initiation/mission-board-v10.png', alt: 'Mission Board displayed on a phone', crop: [1536, 1024, 650, 120, 850] } as const

// Square focal regions in the source images.
const bundleImages = [
  { label: 'Membership', image: '/voyager-pack/pack-email.png', alt: 'Welcome letter in its brown Collective folio', crop: [420, 601, 95, 185, 200] },
  { label: 'Pack 1', image: PACK_ONE_MEDIA.image, alt: 'Orange Voyager badge on a desk', crop: [1448, 1086, 473, 545, 448] },
  { label: 'Pack 2', image: '/assets/voyager-initiation/antenna-still-life-v1.jpg', alt: 'Brass Antenna design study, with its full outline visible', crop: [1536, 1024, 580, -40, 650] },
  { label: 'Pack 3', image: '/assets/kyoto-one-20260910/01-warehouse-hero.png', alt: 'Multiverse Console on a workshop table', crop: [1536, 1024, 240, 0, 1056] },
  { label: 'Pack 4', image: packs[3].image, alt: 'Sealed deep-blue envelope on a desk; contents to be announced', crop: [1536, 1024, 0, -256, 1536] },
] as const

const membershipImages = [
  { ...missionImage, label: 'Mission Briefings' },
  { label: 'Parallax Array', image: '/assets/voyager-briefing/london-device.jpg', alt: 'The London Parallax Array on a workbench', crop: [720, 406, 177, 5, 366] },
  { label: 'Classified Intel', image: '/assets/voyager-initiation/intel-questions.png', alt: 'A classified file with redacted lines', crop: [1536, 1024, 905, 327, 545] },
  { label: 'Member Votes', image: '/assets/voyager-initiation/participation-questions.png', alt: 'A proposal about how many new Voyagers to admit', crop: [1536, 1024, 850, 72, 510] },
] as const

function BundleImages({ bundle }: { bundle: MembershipTarget }) {
  const images = bundle === 'membership'
    ? membershipImages
    : bundle === 'initial'
      ? bundleImages.filter(image => image.label !== 'Pack 3' && image.label !== 'Pack 4')
      : bundleImages
  const grid = bundle === 'standard' ? '' : styles.initialImages
  return <span className={`${styles.bundleImages} ${grid} ${bundle === 'membership' ? styles.membershipImages : ''}`}>
    {images.map(({ label, image, alt, crop: [width, height, left, top, size] }) => <span className={styles.bundleBenefit} key={label}>
      <span className={styles.bundleCircle}>
        <SmartImage src={image} alt={alt} width={width} height={height} sizes={`${Math.ceil(width / size * (bundle === 'standard' ? 170 : 120))}px`} style={{ position: 'absolute', width: `${width / size * 100}%`, height: `${height / size * 100}%`, left: `${-left / size * 100}%`, top: `${-top / size * 100}%`, maxWidth: 'none' }} />
      </span>
      <span>{label}</span>
    </span>)}
  </span>
}

export type InitiationViewProps = {
  updates?: InitiationUpdate[]
  onUpdateViewed?: InitiationReadAction
  initialBundle?: MembershipTarget
  membershipEnabled?: boolean
  members?: InitiationPublicMember[]
  snapshot: InitiationSnapshot
  deviceSource?: string | null
  checkoutCanceled?: boolean
  startCheckout?: (input: InitiationCheckoutInput) => Promise<InitiationCheckoutResult>
  quizServices?: VoyagerQuizServices
  /** Sign-in calls for the Pay dialog; fixtures pass fakes so no email or account is created. */
  signInServices?: CheckoutSignInServices
  /** Guest email checkout; fixtures pass a fake so no account or payment session is created. */
  startEmailCheckout?: (email: string, bundle: MembershipTarget, options?: { upgrade?: boolean }) => Promise<EmailCheckoutStep>
  paymentPlacement?: 'top' | 'bottom'
  analyticsEnvironment?: string
  regions?: BriefingRegion[]
  /** Value of `?briefing=`; `1` opens the briefing on arrival. */
  briefingParam?: string
  pilotCheckout?: 'initial' | 'standard'
  guestPilotUrl?: string
  pilotShipmentSync?: boolean
  membershipPreview?: MembershipPreview
}

export function InitiationView({ updates = [], onUpdateViewed, initialBundle = 'initial', snapshot, members = [], deviceSource = null, checkoutCanceled = false, startCheckout = requestInitiationCheckout, quizServices, signInServices, startEmailCheckout, paymentPlacement = 'bottom', analyticsEnvironment = 'unknown', regions = [], briefingParam, pilotCheckout, guestPilotUrl, pilotShipmentSync, membershipPreview, membershipEnabled = false }: InitiationViewProps) {
  const router = useRouter()
  const pendingUpdates = useInitiationUpdates()
  const refreshedFor = useRef('')
  const faqGroups = membershipPreview || membershipEnabled ? MEMBERSHIP_FAQ_GROUPS : INITIATION_FAQ_GROUPS
  const storedSource = useSyncExternalStore(subscribeToSource, readDeviceSource, emptyDeviceSource)
  const source = deviceSourcePath(deviceSource) ?? storedSource
  useEffect(() => {
    if (deviceSourcePath(deviceSource)) {
      try { sessionStorage.setItem(SOURCE_KEY, deviceSource!) } catch { /* URL still preserves the current intent. */ }
    }
  }, [deviceSource])
  const [dialog, setDialog] = useState<'batch' | 'initiated' | 'legacy-discount' | null>(null)
  const [shipmentPosition, setShipmentPosition] = useState<number | null>(null)
  const [bundle, setBundle] = useState<MembershipTarget>(initialBundle)
  const [busy, setBusy] = useState(false)
  const [pilotMessage, setPilotMessage] = useState('')
  const [error, setError] = useState('')
  const checkoutErrorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!error) return
    checkoutErrorRef.current?.focus({ preventScroll: true })
    checkoutErrorRef.current?.scrollIntoView({ block: 'center' })
  }, [error])
  const inFlight = useRef(false)
  // A guest picks a bundle and enters an email: a new email goes straight to payment,
  // an activated account signs in with its password and then continues with that bundle.
  const [signInOpen, setSignInOpen] = useState(false)
  const [signedInHere, setSignedInHere] = useState(false)
  const pendingBundle = useRef<MembershipTarget>(initialBundle)
  const { availability, status, shipments } = snapshot
  const paymentMessage = paymentMessages[snapshot.paymentStatus]
  const initiated = status === 'initiated'
  const granted = status === 'granted'
  const legacy = status === 'legacy_pack'
  const memberView = initiated || legacy
  const progress = initiationPackProgress(snapshot)
  const selectedPack = progress.packs.find(pack => pack.position === shipmentPosition)
  const kind = legacy ? 'legacy_upgrade' : bundle
  const membershipOwnership = status === 'membership' ? 'membership' : legacy ? 'initial' : 'none'
  const selectedAmount = membershipEnabled ? membershipOffers(membershipOwnership).find(offer => offer.target === bundle)?.amount : undefined
  const storedBriefing = useSyncExternalStore(subscribeToSource, readBriefingStore, serverBriefingStore)
  const [briefing, setBriefing] = useState<'idle' | 'replay' | 'link' | 'dismissed'>(() => briefingLinkOpens(snapshot.status, briefingParam) ? 'link' : 'idle')
  const briefingAuto = !membershipPreview && !pilotCheckout && !guestPilotUrl && storedBriefing !== 'server' && storedBriefing !== 'unavailable'
    && shouldAutoOpenBriefing({ status, paymentStatus: snapshot.paymentStatus, checkoutCanceled, stored: storedBriefing || null })
  const briefingOpen = briefing === 'replay' || briefing === 'link' || (briefing === 'idle' && briefingAuto)
  const updatesBlocked = dialog !== null || shipmentPosition !== null || briefingOpen || signInOpen
  const missingUpdates = pendingUpdates.filter(update => !updates.some(rendered => rendered.id === update.id)).map(update => update.id).join(',')
  useEffect(() => {
    // A cached route or an open page must acquire the new source revision before
    // displaying and acknowledging it. Refresh at most once for each event set.
    if (!missingUpdates || !snapshot.userId || status === 'unknown' || updatesBlocked || busy || analyticsEnvironment === 'fixture' || refreshedFor.current === missingUpdates) return
    refreshedFor.current = missingUpdates
    router.refresh()
  }, [missingUpdates, snapshot.userId, status, updatesBlocked, busy, analyticsEnvironment, router])
  const updateNotices = (section: InitiationUpdate['section'], onOrange = false) => snapshot.userId && onUpdateViewed
    ? updates.filter(update => update.section === section).map(update => <InitiationUpdateNotice key={update.id} update={update} userId={snapshot.userId!} blocked={updatesBlocked} onViewed={onUpdateViewed} onOrange={onOrange} />) : null
  const packsVisible = membershipPreview?.ownership !== 'membership' && (status !== 'membership' || shipments.length > 0) && (!granted || shipments.length > 0)
  const fullyClaimed = availability.initiated !== null && availability.initiated >= availability.capacity
  const soldOut = !snapshot.ownsSeat && !snapshot.hasCheckoutReservation && (fullyClaimed || (!!snapshot.userId && availability.remaining === 0))
  const { priceRef, capture: captureAnalytics, getContext: analyticsContext } = useInitiationAnalytics({ kind, userId: snapshot.userId,
    amount: selectedAmount, internal: !!pilotCheckout || !!guestPilotUrl || snapshot.role === 'architect' || analyticsEnvironment === 'fixture', environment: analyticsEnvironment, eligible: !initiated && !granted && status !== 'unknown', modalOpen: dialog !== null || shipmentPosition !== null || briefingOpen })

  const contentRef = useInitiationEngagement(captureAnalytics, dialog !== null || shipmentPosition !== null || briefingOpen)

  async function become(chosen: MembershipTarget = bundle) {
    if (inFlight.current || initiated || granted || soldOut || status === 'unknown') return
    captureAnalytics('initiation_cta_clicked', { next_step: initiationNextStep(status), surface: 'page', bundle: legacy ? 'legacy_upgrade' : chosen })
    setError('')
    if (status === 'guest' && !signedInHere) { pendingBundle.current = chosen; setSignInOpen(true); return }
    await continueToCheckout(chosen)
  }

  async function checkPilotPayment() {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setPilotMessage('')
    try {
      const result = await checkShopifyBundlePilotPayment()
      if (result.synced) window.location.reload()
      else setPilotMessage(result.error ?? 'Payment is not confirmed yet. Complete Shopify checkout, then try again.')
    } catch {
      setPilotMessage('We could not check payment. Please try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function signedIn() {
    setSignedInHere(true)
    setSignInOpen(false)
    void continueToCheckout(pendingBundle.current, true)
  }

  async function emailCheckout(email: string, options?: { upgrade?: boolean }): Promise<EmailCheckoutStep> {
    const chosen = pendingBundle.current
    if (startEmailCheckout) return startEmailCheckout(email, chosen, options)
    const unavailable = 'Checkout is unavailable. Please try again.'
    try {
      const response = await fetch('/api/initiation-checkout/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, bundle: chosen, upgrade: options?.upgrade === true, from: source, analytics: analyticsContext() }) })
      const data = await response.json()
      if (response.ok && typeof data.url === 'string' && new URL(data.url).protocol === 'https:') {
        captureAnalytics('initiation_checkout_redirected', { payment_provider: initiationCheckoutProvider(data.url), checkout_path: 'email_first', bundle: chosen })
        window.location.assign(data.url)
        return { kind: 'redirected' }
      }
      if (response.ok && data.next === 'membership_upgrade' && [2600, 47600].includes(data.amount)) return { kind: 'membership_upgrade', amount: data.amount }
      if (response.ok && ['password', 'activation_sent', 'already_member', 'upgrade'].includes(data.next)) return { kind: data.next }
      if (response.ok && data.next === 'checkout') { signedIn(); return { kind: 'redirected' } }
      captureAnalytics('initiation_checkout_failed', { checkout_path: 'email_first', stage: 'create_checkout', http_status: response.status })
      return { kind: 'error', message: typeof data.error === 'string' ? data.error : unavailable }
    } catch {
      captureAnalytics('initiation_checkout_failed', { checkout_path: 'email_first', stage: 'request_checkout' })
      return { kind: 'error', message: unavailable }
    }
  }

  async function continueToCheckout(chosen: MembershipTarget, afterSignIn = false) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    try {
      const result = await startCheckout({ bundle: legacy ? 'standard' : chosen, from: source, analytics: analyticsContext(), afterSignIn })
      if (result.status === 'refresh') {
        window.location.reload()
      } else if (result.status === 'unauthenticated') {
        window.location.assign(initiationLoginPath(source, chosen))
      } else if (result.status === 'ready') {
        captureAnalytics('initiation_checkout_redirected', { payment_provider: initiationCheckoutProvider(result.url), checkout_path: 'signed_in', bundle: legacy ? 'legacy_upgrade' : chosen })
        window.location.assign(result.url)
      } else {
        captureAnalytics('initiation_checkout_failed', { checkout_path: 'signed_in', stage: 'create_checkout' })
        setError(result.message)
      }
    } catch {
      captureAnalytics('initiation_checkout_failed', { checkout_path: 'signed_in', stage: 'request_checkout' })
      setError('We could not check your access. Please try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  // The briefing's last page never starts checkout: "Explore" leaves for the Dashboard with the briefing still up,
  // "Get the packs" closes it and brings the payment panel into view.
  const paymentRef = useRef<HTMLDivElement>(null)
  const [paymentRequest, setPaymentRequest] = useState(0)
  // Claim on a Device page lands on the bundles, after the briefing if this browser has not seen it.
  const arrivedToClaim = deviceSourcePath(deviceSource) !== null && !initiated && !granted && storedBriefing !== 'server' && !briefingOpen
  const briefingWasShown = briefing !== 'idle'
  useEffect(() => {
    const panel = paymentRef.current
    if ((!paymentRequest && !arrivedToClaim) || !panel) return
    const target = panel.closest<HTMLElement>('section') ?? panel
    const glide = (paymentRequest || briefingWasShown) && !matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ block: 'start', behavior: glide ? 'smooth' : 'auto' })
    panel.focus({ preventScroll: true })
  }, [paymentRequest, arrivedToClaim, briefingWasShown])
  function closeBriefing(outcome: BriefingOutcome, page: number) {
    writeBriefingStore(outcome, page)
    if (outcome === 'explore_collective') return
    setBriefing('dismissed')
    if (outcome === 'view_packs') setPaymentRequest(request => request + 1)
  }

  const paymentAtBottom = (legacy || paymentPlacement === 'bottom') && !initiated && !granted
  const BenefitHeading = paymentAtBottom ? 'h3' : 'h2'
  const PackHeading = paymentAtBottom ? 'h4' : 'h3'
  const seatSummary = (
          <dl className={styles.seats} aria-label="First release seats">
            <div><dt className={styles.seatLabel}><strong>{availability.batch}</strong><span>SEAT LIMIT</span><button type="button" className={styles.batchInfo} aria-label="About batch S26" aria-haspopup="dialog" onClick={() => setDialog('batch')}><CircleAlert size={15} aria-hidden /></button></dt><dd>{availability.capacity}</dd></div>
            <div><dt className={styles.seatLabel}><span>INITIATED</span><button type="button" className={styles.batchInfo} aria-label="About initiated places" aria-haspopup="dialog" onClick={() => setDialog('initiated')}><CircleAlert size={15} aria-hidden /></button></dt><dd aria-label={availability.initiated === null ? 'Count not yet available' : undefined}>{availability.initiated ?? '—'}</dd><dd className={styles.memberQueue}><MemberStrip members={members} /></dd></div>
          </dl>
  )
  const memberSummary = <div className={styles.join}>
    <p className={styles.memberStatus}>{snapshot.ownsSeat ? `${availability.batch} · Voyager` : 'Voyager'}</p>
    <p className={styles.memberBundle}>{initiated ? `Complete Voyager Pack${snapshot.purchaseKind === 'legacy_upgrade' ? ' · Upgraded' : ''}` : 'Initial Voyager Pack'}</p>
    <p className={styles.packSummary} role="status">{progress.pending === null ? `${progress.included} packs included · Delivery progress unavailable` : `${progress.delivered} delivered · ${progress.pending} awaiting delivery`}</p>
    {legacy && progress.packs.slice(2).every(pack => pack.awaitingActivation) && <p className={styles.paymentTerms}>Packs 3–4 await activation.</p>}
    {snapshot.error && <p className={styles.notice} role="alert">{snapshot.error}</p>}
    {paymentMessage && <p className={styles.notice} role="status">{legacy && snapshot.paymentStatus === 'pending' ? 'Your upgrade payment is being confirmed. Your existing Pack access stays available.' : paymentMessage}</p>}
    {pilotShipmentSync && <>
      <ArchiveButton fullWidth variant="secondary" onClick={() => void checkPilotPayment()} loading={busy}>SYNC TEST SHIPMENTS</ArchiveButton>
      {pilotMessage && <p className={styles.notice} role="status">{pilotMessage}</p>}
    </>}
    <a className={styles.textLink} href="#packs-title">View your packs <ArrowRight size={20} aria-hidden /></a>
  </div>
  const joinPanel = membershipPreview || (membershipEnabled && !initiated && !granted) ? <div ref={paymentRef} tabIndex={-1} data-initiation-section="payment" className={styles.join}>
    <MembershipPurchase preview={membershipPreview ?? { ownership: membershipOwnership }} initialTarget={bundle}
      renderOfferImages={selection => <BundleImages bundle={selection} />}
      priceRef={priceRef} onSelect={setBundle} onCheckout={membershipPreview ? undefined : target => void become(target)} loading={busy}
      disabled={!membershipPreview && (soldOut || status === 'unknown' || (!availability.checkoutOpen && !!snapshot.userId))}
      errorRef={checkoutErrorRef} error={error} reason={!membershipPreview && !availability.checkoutOpen ? availability.reason : null} />
    {!membershipPreview && snapshot.membershipActive && paymentMessage && <p className={styles.notice} role="status">Your upgrade payment has been updated. Your original Voyager Membership remains active.</p>}
  </div> : (
        <div ref={paymentRef} tabIndex={-1} data-initiation-section="payment" className={styles.join}>
          {!memberView && snapshot.error && <p className={styles.notice} role="alert">{snapshot.error} <button className={styles.textLink} onClick={() => window.location.reload()}>Try again</button></p>}
          {!memberView && snapshot.paymentStatus !== 'pending' && paymentMessage && <p className={styles.notice} role="status">{paymentMessage}</p>}
          {granted ? <>
            <p className={styles.memberStatus}>{availability.batch} · Membership registered</p>
            <p className={styles.paymentTerms}>You have joined the Collective through a granted membership. No Initiation payment is recorded.</p>
            <p className={styles.paymentTerms}>Paid Voyager Packs are separate from this membership.</p>
            <ArchiveLinkButton href="/console" fullWidth variant="primary">RETURN TO DASHBOARD <ArrowRight size={20} aria-hidden /></ArchiveLinkButton>
          </> : initiated ? <>
            <p className={styles.memberStatus}>{availability.batch} · Initiation confirmed</p>
            <p className={styles.paymentTerms}>Your lasting membership and personal dispatch records are shown below.</p>
            <ArchiveLinkButton href="/devices" fullWidth variant="primary">EXPLORE THE CONSOLE <ArrowRight size={20} aria-hidden /></ArchiveLinkButton>
            <a className={styles.textLink} href="#packs-title">View your packs <ArrowRight size={20} aria-hidden /></a>
          </> : <>
          {!paymentAtBottom && seatSummary}
          <h2 className={styles.purchaseTitle}>{legacy ? 'Activate Packs 3–4.' : 'Choose your bundle.'}</h2>
          {legacy ? <p className={styles.paymentTerms}>Add the remaining two packs. Your existing Voyager membership stays with you.</p> : <div className={styles.sharedBenefits}>
            <p>Voyager membership + remote Array access in both.</p>
          </div>}
          <fieldset className={styles.bundleChoices} disabled={busy}>
            <legend className="sr-only">{legacy ? 'Your Voyager upgrade' : 'Choose a Voyager bundle'}</legend>
            {(legacy ? ['legacy_upgrade'] as const : ['initial', 'standard'] as const).map(option => <label className={`${styles.bundleCard} ${kind === option ? styles.bundleSelected : ''}`} key={option}>
              <input type="radio" name="voyager-bundle" value={option} aria-labelledby={`bundle-name-${option} bundle-price-${option}`} aria-describedby={kind === option && option !== 'legacy_upgrade' ? undefined : `bundle-detail-${option}${option !== 'standard' ? ` bundle-note-${option}` : ''}`} checked={kind === option} onChange={() => { if (option !== 'legacy_upgrade') setBundle(option) }} />
              <span className={styles.bundleCopy}>
                <span className={styles.bundleHeading}><span id={`bundle-name-${option}`}>{INITIATION_PRICES[option].name}</span><strong ref={kind === option ? priceRef : undefined} id={`bundle-price-${option}`}>{initiationPriceLabel(option)}</strong></span>
                {(kind !== option || option === 'legacy_upgrade') && <>
                  <span className={styles.bundleDetail} id={`bundle-detail-${option}`}>{option === 'initial' ? 'Packs 1–2' : option === 'standard' ? 'Packs 1–4 · Console included.' : 'One Multiverse Console and the fourth delivery.'}</span>
                  {option !== 'standard' && <span className={styles.bundleNote} id={`bundle-note-${option}`}>{option === 'initial' ? `Add Console + Pack 4 later for ${initiationPriceLabel('legacy_upgrade')}.` : 'For Initial Pack members, including historical $12 buyers. Your first two packs stay with you.'}</span>}
                </>}
              </span>
              {kind === option && option !== 'legacy_upgrade' && <BundleImages bundle={option} />}
            </label>)}
          </fieldset>
          <div className={styles.purchaseTerms}>
            <p>One payment. No subscription.</p>
          </div>
          {pilotCheckout ? kind === pilotCheckout && !soldOut ? <>
            <form method="post" action="/api/shopify-pilot/checkout" target="_blank" rel="noopener">
              <ArchiveButton type="submit" className={styles.become} fullWidth variant="primary">
                CONTINUE · {initiationPriceLabel(kind)} <ArrowRight size={20} aria-hidden />
              </ArchiveButton>
            </form>
            <p className={styles.paymentTerms}>Shopify opens in a new tab with your account email. Return here after checkout to confirm payment.</p>
            <ArchiveButton fullWidth variant="secondary" onClick={() => void checkPilotPayment()} loading={busy}>CONFIRM TEST PAYMENT</ArchiveButton>
            {pilotMessage && <p className={styles.notice} role="status">{pilotMessage}</p>}
          </> : <p className={styles.paymentTerms}>{soldOut ? 'FULLY CLAIMED' : `Select ${INITIATION_PRICES[pilotCheckout].name} to use Shopify test checkout.`}</p> : guestPilotUrl && !soldOut ? (
            <ArchiveLinkButton className={styles.become} fullWidth href={`${guestPilotUrl}?bundle=${bundle}`}>
              CONTINUE · {initiationPriceLabel(bundle)} <ArrowRight size={20} aria-hidden />
            </ArchiveLinkButton>
          ) : <ArchiveButton className={styles.become} fullWidth onClick={() => void become()} loading={busy} disabled={soldOut || status === 'unknown'}>
            <span>{status === 'unknown' ? 'RECORDS UNAVAILABLE' : soldOut ? 'FULLY CLAIMED' : `${legacy ? 'UPGRADE' : 'CONTINUE'} · ${initiationPriceLabel(kind)}`}</span>{!legacy && <ArrowRight size={20} aria-hidden />}
          </ArchiveButton>}
          {error && <p ref={checkoutErrorRef} className={styles.error} role="alert" tabIndex={-1}>{error}</p>}
          {legacy && !availability.checkoutOpen && !error && <p className={styles.paymentTerms}>{availability.reason ?? 'Continue Initiation checkout is not open yet.'}</p>}
          <section className={styles.delivery} aria-label="Delivery">
            <p>48 contiguous US states + DC. Shipping &amp; taxes included.</p>
            <Link className={styles.textLink} href="/terms/initiation">Delivery &amp; aftercare <ArrowRight size={18} aria-hidden /></Link>
          </section>
          {!pilotCheckout && !guestPilotUrl && !availability.checkoutOpen && !legacy && !error && <p className={styles.paymentTerms}>{availability.reason ?? 'Checkout is not open. You can browse and save your Signal Calibration.'}</p>}
          </>}
        </div>
  )

  return <main className={`main ${styles.page} ${paymentAtBottom ? styles.benefitsFirst : ''}`} data-route-scroll>
    <div ref={contentRef} className={styles.content}>
      <Link href="/console" className="archive-back-link"><ArrowLeft aria-hidden size={20} />Back to Dashboard</Link>
      <header data-initiation-section="intro" className={styles.hero}>
        <div className={styles.introduction}>
          <p className={styles.eyebrow}>{memberView || granted || (membershipPreview?.ownership === 'membership' || status === 'membership') ? 'Your membership' : 'Become a Voyager'}</p>
          <h1>Voyager<br />Initiation</h1>
          <p className={styles.lede}>One initiation. A lasting place in the Collective.</p>
          {briefingAudience(status) && <button type="button" className={styles.textLink} aria-haspopup="dialog" onClick={() => setBriefing('replay')}>Watch the briefing <ArrowRight size={18} aria-hidden /></button>}
        </div>
        {memberView && !membershipPreview ? memberSummary : paymentAtBottom ? seatSummary : joinPanel}
        {updateNotices('intro')}
      </header>

      {!packsVisible && updates.some(update => update.section !== 'intro') && <section aria-label="Initiation updates">
        {(['pack_1', 'pack_2', 'pack_3', 'pack_4'] as const).map(section => updateNotices(section))}
      </section>}

      <section aria-label={paymentAtBottom ? undefined : 'Voyager benefits'} aria-labelledby={paymentAtBottom ? 'voyager-benefits-title' : undefined}>
      {paymentAtBottom && <h2 id="voyager-benefits-title" className={styles.benefitsTitle}>{memberView ? 'Your Voyager packs.' : <>Your life as<br />a Voyager.</>}</h2>}
      {packsVisible && <section className={styles.section} aria-labelledby="packs-title">
        <div className={styles.sectionHeading}><BenefitHeading id="packs-title">{paymentAtBottom && <span className={styles.chapter}>01</span>}{paymentAtBottom ? 'Physical Voyager Packs' : 'Voyager Packs'}</BenefitHeading></div>
        <ol className={styles.packs}>
          {packs.map((pack, index) => {
            const state = progress.packs[index]
            const shipment = state.shipment
            return <li data-initiation-section={`pack_${index + 1}`} key={pack.title} className={`${styles.pack} ${index === 0 ? styles.initialPack : ''} ${index === 1 ? styles.antennaPack : ''} ${pack.featured ? styles.consolePack : ''} ${pack.planned ? styles.planned : ''} ${state.awaitingActivation ? styles.awaitingActivation : ''}`}>
              {!pack.featured && <div className={styles.packImage}><SmartImage src={pack.image} alt={pack.alt} sizes="(min-width: 1100px) 160px, (min-width: 768px) 120px, 72px" preload={index === 0} /></div>}
              <div className={styles.packCopy}>
                <p className={styles.packageNumber}>Package {index + 1}<span> · {INITIATION_DISPATCH_LABELS[index]}</span></p>
                <PackHeading>{pack.title}</PackHeading>
                {legacy && index < 2 && <p className={styles.packAccess}>Included in Initial Pack</p>}
                <p className={styles.packDescription}>{pack.description}</p>
                {(memberView || shipment) && (shipment && (shipment.trackingUrl || shipment.trackingNumber)
                  ? <button type="button" className={styles.shipmentLink} onClick={() => setShipmentPosition(index + 1)} aria-label={`${state.label}, view shipping details for Package ${index + 1}`} aria-haspopup="dialog"><span>{state.label}</span><ArrowRight size={18} aria-hidden /></button>
                  : <p className={styles.shipmentStatus}>{state.label}</p>)}
                {updateNotices(`pack_${index + 1}` as InitiationUpdate['section'], index === 2)}
                {state.awaitingActivation && <a className={styles.textLink} href="#activate-packs">Activate with upgrade <ArrowRight size={18} aria-hidden /></a>}
              </div>
              {pack.featured && <>
                <ConsoleCarousel suspended={dialog !== null || shipmentPosition !== null} />
                <Link className={styles.consoleExplore} href="/devices">Explore the Console <ArrowRight size={22} aria-hidden /></Link>
              </>}
            </li>
          })}
        </ol>
      </section>}

      <section className={styles.section} aria-labelledby="missions-title">
        <div className={styles.sectionHeading}><BenefitHeading id="missions-title">{paymentAtBottom && <span className={styles.chapter}>02</span>}Commissions</BenefitHeading></div>
        <ul className={`${styles.packs} ${styles.taskList}`}>
          <li data-initiation-section="parallax_array" className={styles.pack}>
            <div className={styles.packImage}><SmartImage src={PARALLAX_ARRAY.image} alt={PARALLAX_ARRAY.imageAlt} sizes="(min-width: 1100px) 160px, (min-width: 768px) 120px, 72px" /></div>
            <div className={styles.packCopy}>
              <PackHeading>{PARALLAX_ARRAY.name}</PackHeading>
              <p className={styles.taskDescription}>Describe a world. Refine its signals through observations and votes.</p>
              <Link className={styles.taskLink} href={PARALLAX_ARRAY.href}>Explore the Array <ArrowRight size={18} aria-hidden /></Link>
            </div>
          </li>
          <li data-initiation-section="mission_board" className={styles.pack}>
            <div className={styles.packImage}><SmartImage src="/assets/voyager-initiation/mission-board-v10.png" alt="A phone displaying the Mission Board beside a Multiverse Console on a wooden workbench" sizes="(min-width: 1100px) 160px, (min-width: 768px) 120px, 72px" /></div>
            <div className={styles.packCopy}>
              <PackHeading>Mission Board</PackHeading>
              <p className={styles.taskDescription}>Voyagers can read the weekly briefings. Carrying out a mission requires a bound Multiverse Console.</p>
              <Link className={styles.taskLink} href="/console#mission-board">View missions <ArrowRight size={18} aria-hidden /></Link>
            </div>
          </li>
        </ul>
      </section>

      <section data-initiation-section="intel" className={styles.section} aria-labelledby="intel-title">
        <div className={styles.sectionHeading}><BenefitHeading id="intel-title">{paymentAtBottom && <span className={styles.chapter}>03</span>}Classified Intel &amp; Votes</BenefitHeading></div>
        <div className={styles.benefit}>
          <div className={styles.benefitImage}><SmartImage src="/assets/voyager-initiation/intel-questions.png" alt="Archival documents asking: How long has the Collective existed? Who were the first Voyagers? What did they discover?" sizes="(min-width: 1100px) 560px, (min-width: 768px) 420px, 100vw" /></div>
          <div className={styles.benefitCopy}><h3>See what is hidden. Decide what comes next.</h3><p>Read the Collective’s classified records and field briefings, then vote on its future, with priority access to world-record activities.</p><div className={styles.benefitLinks}><Link href="/intel?tab=classified">Explore intel <ArrowRight size={20} aria-hidden /></Link><Link href="/vote?tab=classified">View votes <ArrowRight size={20} aria-hidden /></Link></div></div>
        </div>
      </section>
      </section>
      {paymentAtBottom && <section id={legacy ? 'activate-packs' : undefined} className={`${styles.section} ${styles.bottomPayment}`} aria-label={legacy ? 'Activate Packs 3–4' : 'Voyager Initiation checkout'}>{joinPanel}</section>}
      <section data-initiation-section="faq" className={styles.section} aria-labelledby="initiation-faq-title">
        <div className={styles.sectionHeading}><h2 id="initiation-faq-title">FAQ</h2></div>
        {faqGroups.map(group => <section key={group.id} className={styles.faqGroup} aria-labelledby={`faq-${group.id}`}>
          <h3 id={`faq-${group.id}`}>{group.title}</h3>
          {group.items.map(item => <details key={item.question} className={styles.faqItem}>
            <summary>{item.question}</summary>
            <p>
              {item.answer}
              {'detailsLink' in item && <> See <Link href={item.detailsLink}>Delivery &amp; aftercare</Link> for fulfillment and access rules.</>}
            </p>
            {'dispatches' in item && <ul>{item.dispatches.map(pack => <li key={pack.label}><strong>{pack.label}:</strong> {pack.month}</li>)}</ul>}
            {'paragraphs' in item && item.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </details>)}
        </section>)}
      </section>
    </div>

    {briefingOpen && <InitiationBriefing trigger={briefing === 'idle' ? 'auto' : briefing === 'link' ? 'link' : 'replay'} members={members} regions={regions}
      seats={{ batch: availability.batch, capacity: availability.capacity, initiated: availability.initiated }} legacy={legacy}
      capture={captureAnalytics} onClose={closeBriefing} />}
    {quizServices && <PostPaymentCalibration snapshot={snapshot} quizServices={quizServices} autoInvite onAnalytics={captureAnalytics} />}
    <CheckoutSignIn open={signInOpen} onClose={() => setSignInOpen(false)} onSignedIn={signedIn} onEmail={emailCheckout} capture={captureAnalytics} services={signInServices} />
    <ArchiveSheet open={!!selectedPack} onClose={() => setShipmentPosition(null)} title={`Package ${shipmentPosition} · Shipping details`}
      footer={selectedPack?.shipment?.trackingUrl ? <ArchiveLinkButton href={selectedPack.shipment.trackingUrl} target="_blank" rel="noopener noreferrer" variant="primary" fullWidth>Track delivery <ArrowRight size={18} aria-hidden /></ArchiveLinkButton> : undefined}>
      {selectedPack && <>
        <p>{packs[selectedPack.position - 1].title}</p>
        <dl className={styles.shippingDetails}>
          <div><dt>Status</dt><dd>{selectedPack.label}</dd></div>
          <div><dt>Carrier</dt><dd>{selectedPack.shipment?.carrier ?? 'Not provided'}</dd></div>
          <div><dt>Tracking number</dt><dd>{selectedPack.shipment?.trackingNumber ?? 'Not provided'}</dd></div>
        </dl>
        {!selectedPack.shipment?.trackingUrl && <p>A carrier tracking link is not available yet.</p>}
      </>}
    </ArchiveSheet>
    <ArchiveSheet open={dialog === 'legacy-discount'} onClose={() => setDialog(null)} title="Initial Pack member discount">
      <p>All Initial Pack members, including historical $12 buyers, can add Console + Pack 4 for $460.</p>
      <p>Your first two packs remain separate. The upgrade is a fixed additional payment, not a subtraction of your earlier payment.</p>
    </ArchiveSheet>
    <ArchiveSheet open={dialog === 'initiated'} onClose={() => setDialog(null)} title="Initiated places">
      <p>Includes purchased, gifted, and story-character places.</p>
    </ArchiveSheet>
    <ArchiveSheet open={dialog === 'batch'} onClose={() => setDialog(null)} title="Batch S26">
      <p>S26 is the first Voyager Initiation release, limited to 100 seats.</p>
      <p>Complete Pack includes four dispatches; Initial includes the first two. The planned S26 dispatch months are: {INITIATION_DISPATCH_SUMMARY} This schedule follows the batch, regardless of when you join.</p>
      <p>Further batches may open later with their own availability and dispatch schedules.</p>
    </ArchiveSheet>

  </main>
}
