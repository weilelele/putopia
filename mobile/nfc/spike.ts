// NFC spike operations — Phase 1 factory tool foundation.
//
// Purpose: prove on real hardware that an iPhone can write an NDEF text
// record to an NTAG215, read it back byte-for-byte, PERMANENTLY lock it, and
// still read it after locking. The permanent-lock step (`makeReadOnly`) is the
// one genuinely unknown behavior — everything else is ordinary NDEF I/O.
//
// This is deliberately thin and heavily logged so the spike reveals exactly
// what iOS/CoreNFC does at each step. Once validated, these ops become the
// basis for the real per-antenna factory flow.

import NfcManager, { Ndef, NfcTech, NdefStatus } from 'react-native-nfc-manager'

export type Logger = (line: string) => void

export type ReadResult = {
  uid: string | null
  text: string | null
  status: 'READ_WRITE' | 'READ_ONLY' | 'NOT_SUPPORTED' | 'UNKNOWN'
}

let started = false

/** Idempotent NFC init. Returns false if the device has no NFC hardware. */
export async function ensureNfc(): Promise<boolean> {
  const supported = await NfcManager.isSupported()
  if (!supported) return false
  if (!started) {
    await NfcManager.start()
    started = true
  }
  return true
}

function decodeFirstText(input: unknown): string | null {
  // Accepts either a bare records array (tag.ndefMessage) or the
  // getNdefMessage() wrapper ({ ndefMessage: [...] }) — iOS returns the latter.
  const records = Array.isArray(input)
    ? input
    : (input as { ndefMessage?: unknown } | null)?.ndefMessage
  const list = (records ?? []) as Array<{ payload?: number[] }>
  if (!Array.isArray(list) || list.length === 0) return null
  const payload = list[0]?.payload
  if (!payload) return null
  try {
    return Ndef.text.decodePayload(Uint8Array.from(payload))
  } catch {
    return null
  }
}

function mapStatus(status: number | undefined): ReadResult['status'] {
  switch (status) {
    case NdefStatus.ReadWrite:
      return 'READ_WRITE'
    case NdefStatus.ReadOnly:
      return 'READ_ONLY'
    case NdefStatus.NotSupported:
      return 'NOT_SUPPORTED'
    default:
      return 'UNKNOWN'
  }
}

/** Read the current tag: UID, first text record, and lock status. One tap. */
export async function readTag(log: Logger): Promise<ReadResult> {
  try {
    await NfcManager.requestTechnology(NfcTech.MifareIOS, {
      alertMessage: 'Hold the antenna tag to the top of the phone',
    })
    const tag = await NfcManager.getTag()
    const uid = tag?.id ?? null
    // A TAG session doesn't auto-read NDEF (an NDEF reader session would) — read explicitly.
    const text = decodeFirstText(await NfcManager.ndefHandler.getNdefMessage())
    let status: ReadResult['status'] = 'UNKNOWN'
    try {
      const s = await NfcManager.ndefHandler.getNdefStatus()
      status = mapStatus(s?.status)
    } catch (e) {
      log(`getNdefStatus failed: ${String(e)}`)
    }
    log(`UID: ${uid ?? '(none)'}`)
    log(`Text: ${text === null ? '(none)' : JSON.stringify(text)}`)
    log(`Lock status: ${status}`)
    return { uid, text, status }
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}

/**
 * The full factory cycle in a SINGLE tap/session:
 *   write → read-back verify → permanent lock → read-back verify.
 * Logs every step and whether the lock actually took (status → READ_ONLY).
 * `lock=false` skips the lock (mirrors the wifi-row path, which never locks).
 */
export async function writeVerifyLockVerify(
  text: string,
  lock: boolean,
  log: Logger,
): Promise<void> {
  try {
    await NfcManager.requestTechnology(NfcTech.MifareIOS, {
      alertMessage: 'Hold the antenna tag to the top of the phone — keep still',
    })

    const tag = await NfcManager.getTag()
    log(`Tag detected. UID: ${tag?.id ?? '(none from tag session)'}`)

    // 1. write
    const bytes = Ndef.encodeMessage([Ndef.textRecord(text)])
    if (!bytes) throw new Error('Ndef.encodeMessage returned null')
    await NfcManager.ndefHandler.writeNdefMessage(bytes)
    log(`Wrote ${text.length} chars.`)

    // 2. read back, exact-match
    const afterWrite = await NfcManager.ndefHandler.getNdefMessage()
    const readText = decodeFirstText(afterWrite)
    log(
      readText === text
        ? 'Read-back: MATCH ✅'
        : `Read-back: MISMATCH ❌ got ${JSON.stringify(readText)}`,
    )

    if (!lock) {
      log('Lock skipped (wifi-path simulation).')
      return
    }

    // 3. permanent lock — THE unknown. On iOS this maps to CoreNFC writeLock.
    await NfcManager.ndefHandler.makeReadOnly()
    log('makeReadOnly() returned without throwing.')

    // 4. confirm it took + still readable
    const status = mapStatus((await NfcManager.ndefHandler.getNdefStatus())?.status)
    log(`Post-lock status: ${status} ${status === 'READ_ONLY' ? '✅' : '❌'}`)
    const afterLock = decodeFirstText(await NfcManager.ndefHandler.getNdefMessage())
    log(
      afterLock === text
        ? 'Post-lock read: MATCH ✅ (lock ≠ unreadable)'
        : `Post-lock read: MISMATCH ❌ got ${JSON.stringify(afterLock)}`,
    )
  } catch (e) {
    log(`ERROR: ${String(e)}`)
    throw e
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}
