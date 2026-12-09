import { getInitiationPublicationHistory } from '@/lib/actions/initiation-updates'
import { InitiationUpdateEditor } from './update-editor'
import styles from './updates.module.css'

export default async function Page() {
  const result = await getInitiationPublicationHistory()
  if (!result.allowed) return <p>{result.unavailable ? 'Publishing is unavailable right now. Please reload to try again.' : 'Human Architect access is required.'}</p>
  return <div className={styles.page}>
    <h1>Initiation updates</h1>
    <p>Publish new Initiation information for registered users. Package status and tracking reminders are created automatically from shipment records.</p>
    {!result.unavailable && <InitiationUpdateEditor />}
    <section><h2>Published updates</h2>
      {result.unavailable ? <p role="alert">Publication history is unavailable. Reload before publishing to check for duplicates.</p>
        : result.publications.length ? <ol className={styles.history}>{result.publications.map(item => <li key={item.id}><strong>{item.summary}</strong><p>{item.detail}</p><small>{item.revision} · {item.section} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toISOString().replace('T', ' ').slice(0, 16)} UTC</time></small></li>)}</ol>
          : <p>No content updates have been published.</p>}
    </section>
  </div>
}
