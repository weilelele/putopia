import type { Metadata } from 'next'
import { ArrowDown } from 'lucide-react'
import { RootBrandHeader } from '@/components/root-brand-header'
import { DeviceViewTracker } from '@/components/device-view-tracker'
import { AntennaDemo, ConsoleDemo, ConsoleFilm, DeviceDemos, FrequencyDemo } from './_components/device-landing-interactions'
import { OpeningBatch } from './_components/opening-batch'
import styles from './device-landing.module.css'

export const metadata: Metadata = {
  title: 'Multiverse Console — A window into parallel worlds',
  description: 'Meet the Multiverse Console. Tune into parallel worlds, change your view, send Quantum Energy, and pick up new signals with an Antenna.',
}

const features = [
  { id: 'frequency', label: 'Tune in', description: 'Turn the left dial to find a signal from a parallel world.', Demo: FrequencyDemo },
  { id: 'band', label: 'Change the view', description: 'Turn the right dial to switch camera angles within the same world.' },
  { id: 'energy', label: 'Send Quantum Energy', description: 'Hold the top button for three seconds to send Quantum Energy and see what happens.' },
  { id: 'antenna', label: 'Attach an Antenna', description: 'Place an Antenna on top of the Console to receive a different kind of signal.', Demo: AntennaDemo },
] as const

function FirmwareMotion() {
  return (
    <div className={styles.firmware}>
      <span>Firmware updating</span>
      <svg className={styles.firmwareRings} viewBox="0 0 170 20" aria-hidden="true">
        <defs>
          <filter id="firmware-ring-softness" x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="0.5" />
          </filter>
        </defs>
        {Array.from({ length: 9 }, (_, index) => (
          <circle key={index} cx={8 + index * 19} cy="10" r="5.5" filter="url(#firmware-ring-softness)" style={{ animationDelay: `${index * 170}ms` }} />
        ))}
      </svg>
    </div>
  )
}

export default function DevicesPage() {
  return (
    <main className={`main ${styles.page}`} data-route-scroll>
      <DeviceViewTracker event="device_landing_viewed" properties={{ surface: 'console_landing' }} />
      <RootBrandHeader />
      <div className={styles.content}>
        <DeviceDemos>
          <header className={styles.hero}>
            <h1>Multiverse Console</h1>
            <p className={styles.introduction}>A physical device for exploring parallel worlds.</p>
            <ConsoleFilm />
          </header>

          <nav className={styles.demoNav} aria-label="Console features">
            {features.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}<ArrowDown size={16} aria-hidden /></a>)}
          </nav>

          {features.map(feature => (
            <section className={styles.feature} id={feature.id} key={feature.id} aria-labelledby={`${feature.id}-title`}>
              <div className={styles.featureCopy}>
                <h2 id={`${feature.id}-title`}>{feature.label}</h2>
                <p>{feature.description}</p>
              </div>
              {'Demo' in feature ? <feature.Demo /> : <ConsoleDemo kind={feature.id} />}
            </section>
          ))}
          <FirmwareMotion />
        </DeviceDemos>
        <OpeningBatch />
      </div>
    </main>
  )
}
