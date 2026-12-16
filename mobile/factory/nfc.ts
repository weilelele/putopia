// Factory NFC operations — the real tool's write layer.
//
// Built on the spike's proven sequence (device-verified): a TAG session
// (NfcTech.MifareIOS / NFCTagReaderSession — the iOS 26 SDK disallows the old
// NDEF reader session) does write -> read-back verify -> permanent lock. The
// bytes on the tag are a standard NDEF Text record, exactly what firmware reads.
//
// Every op reads the tag FIRST and routes on its state, so we never attempt a
// doomed write (e.g. onto a locked tag) and surface a clear reason instead of a
// generic failure.

import NfcManager, { Ndef, NfcTech, NdefStatus } from 'react-native-nfc-manager'

export type NfcErrorCode =
  | 'locked' //  tag is already permanently locked
  | 'not-blank' //  tag holds unexpected content (foreign / mis-sorted)
  | 'verify-failed' //  wrote but read-back / lock didn't confirm
  | 'already-done' //  this UID was already written (wifi dedup)
  | 'nfc' //  hardware / session error

export class NfcOpError extends Error {
  code: NfcErrorCode
  constructor(code: NfcErrorCode, message: string) {
    super(message)
    this.code = code
    this.name = 'NfcOpError'
  }
}

let started = false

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

async function openSession(message: string): Promise<void> {
  await NfcManager.requestTechnology(NfcTech.MifareIOS, { alertMessage: message })
}

type Current = { uid: string | null; text: string | null; locked: boolean }

async function readCurrent(): Promise<Current> {
  const tag = await NfcManager.getTag()
  const uid = tag?.id ?? null
  let text: string | null = null
  try {
    text = decodeFirstText(await NfcManager.ndefHandler.getNdefMessage())
  } catch {
    // A pristine (never-NDEF-formatted) tag errors on readNDEF — it has no
    // message yet. That's "blank", not a failure: fall through and write it.
    text = null
  }
  let locked = false
  try {
    const status = (await NfcManager.ndefHandler.getNdefStatus())?.status
    locked = status === NdefStatus.ReadOnly
  } catch {
    // status probe failing isn't fatal; treat as unknown-but-not-locked
  }
  return { uid, text, locked }
}

async function readBackText(): Promise<string | null> {
  return decodeFirstText(await NfcManager.ndefHandler.getNdefMessage())
}

async function writeText(text: string): Promise<void> {
  const bytes = Ndef.encodeMessage([Ndef.textRecord(text)])
  if (!bytes) throw new NfcOpError('nfc', 'Failed to encode NDEF message')
  await NfcManager.ndefHandler.writeNdefMessage(bytes)
}

/**
 * Retail: write `expectedText`, verify, then PERMANENTLY lock. One tap.
 * Read-first routing:
 *  - locked              -> 'locked' (already finalized; nothing done)
 *  - holds other content -> 'not-blank' (foreign / mis-sorted; nothing done)
 *  - already holds expectedText, unlocked -> recover: just lock it
 *  - blank               -> write + verify, then lock
 * A serial is "consumed" by the caller only when this resolves — a bad write
 * never reaches the lock, and the tag stays reusable.
 */
export async function writeRetailTag(expectedText: string): Promise<{ uid: string | null }> {
  try {
    await openSession('Hold the antenna tag to the top of the phone — keep still')
    const cur = await readCurrent()
    if (cur.locked) throw new NfcOpError('locked', 'Tag is already locked')
    if (cur.text && cur.text !== expectedText) {
      throw new NfcOpError('not-blank', 'Tag already holds different data')
    }
    if (!cur.text) {
      await writeText(expectedText)
      if ((await readBackText()) !== expectedText) {
        throw new NfcOpError('verify-failed', 'Write did not read back correctly (not locked)')
      }
    }
    // content now matches expectedText (fresh write or recovered half-write) — lock it
    await NfcManager.ndefHandler.makeReadOnly()
    const status = (await NfcManager.ndefHandler.getNdefStatus())?.status
    if (status !== NdefStatus.ReadOnly) {
      throw new NfcOpError('verify-failed', 'Lock did not take (tag not read-only)')
    }
    if ((await readBackText()) !== expectedText) {
      throw new NfcOpError('verify-failed', 'Post-lock read mismatch')
    }
    return { uid: cur.uid }
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}

/**
 * Wifi: write `wifiText` (same string for all), verify, NEVER lock. One tap.
 * Dedup is by UID (content is identical across all wifi tags): if `isDoneUid`
 * returns true for this tag's UID, it's already been written -> 'already-done'.
 */
export async function writeWifiTag(
  wifiText: string,
  isDoneUid: (uid: string) => boolean,
): Promise<{ uid: string | null }> {
  try {
    await openSession('Hold the WiFi antenna tag to the top of the phone')
    const cur = await readCurrent()
    if (cur.uid && isDoneUid(cur.uid)) {
      throw new NfcOpError('already-done', 'This tag was already written')
    }
    if (cur.locked) throw new NfcOpError('locked', 'Tag is locked (unexpected for WiFi)')
    if (cur.text && cur.text !== wifiText) {
      throw new NfcOpError('not-blank', 'Tag already holds different data')
    }
    if (cur.text !== wifiText) {
      await writeText(wifiText)
      if ((await readBackText()) !== wifiText) {
        throw new NfcOpError('verify-failed', 'Write did not read back correctly')
      }
    }
    return { uid: cur.uid }
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}
