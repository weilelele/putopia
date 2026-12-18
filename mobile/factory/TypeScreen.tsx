// Per-type writing screen: shows the next serial to write (retail) and a big
// tap-to-write button. One tap = read-first guard -> write -> verify -> lock
// (retail). Clear result/error; a button opens the written-tags list.
import { useCallback, useState } from 'react'
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { typeOf } from './antennaTypes'
import { NfcOpError, writeRetailTag, writeWifiTag } from './nfc'
import { useFactory, type Family } from './store'
import { COLORS, MONO, MONO_BOLD } from './theme'

function errorText(e: NfcOpError): string {
  switch (e.code) {
    case 'locked':
      return 'Tag is already locked — skipped. No serial used.'
    case 'not-blank':
      return 'Tag already holds different data — skipped. Use a blank tag.'
    case 'already-done':
      return 'This tag was already written — skipped.'
    case 'verify-failed':
      return 'Could not confirm write/lock — tag NOT finalized. Try again.'
    default:
      return 'NFC error — try again.'
  }
}

export function TypeScreen({
  family,
  onBack,
  onOpenList,
}: {
  family: Family
  onBack: () => void
  onOpenList: () => void
}) {
  const f = useFactory()
  const t = typeOf(family)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const next = f.nextRow(family)
  const stats = f.familyStats(family)

  const onTap = useCallback(async () => {
    if (busy) return
    const row = f.nextRow(family)
    if (!row) {
      setMsg({ ok: false, text: 'All tags for this type are written.' })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      if (family === 'wifi') {
        const { uid } = await writeWifiTag(row.tagText, f.isWifiUidDone, (u) =>
          f.recordWritten(row.id, u),
        )
        await f.finalize(row.id, { verified: true })
        setMsg({ ok: true, text: `WiFi tag written ✓   UID ${uid ?? '—'}` })
      } else {
        const { uid, locked, verified } = await writeRetailTag(row.tagText, (u) =>
          f.recordWritten(row.id, u),
        )
        await f.finalize(row.id, { locked, verified })
        if (locked && verified) {
          setMsg({ ok: true, text: `${row.serial} written & locked ✓   UID ${uid ?? '—'}` })
        } else if (locked) {
          setMsg({
            ok: true,
            text: `${row.serial} locked ✓ — but verify didn't confirm. Set THIS tag aside to re-check.`,
          })
        } else {
          setMsg({
            ok: false,
            text: `${row.serial} written but NOT locked. Re-tap the SAME tag to finish locking it.`,
          })
        }
      }
    } catch (e) {
      if (e instanceof NfcOpError) {
        setMsg({ ok: false, text: errorText(e) })
      } else {
        const s = String((e as { message?: string })?.message ?? e).toLowerCase()
        const cancelled = s.includes('cancel') || s.includes('invalidat')
        setMsg({
          ok: false,
          text: cancelled ? 'Cancelled — no tag written.' : 'NFC error — hold the tag still and try again.',
        })
      }
    } finally {
      setBusy(false)
    }
  }, [busy, f, family])

  const done = next === null

  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={styles.back}>‹ Types</Text>
        </Pressable>
        <Pressable onPress={onOpenList} hitSlop={12}>
          <Text style={styles.listLink}>Written ›</Text>
        </Pressable>
      </View>

      <Image source={t.image} style={styles.icon} resizeMode="contain" />
      <Text style={styles.name}>{t.name}</Text>

      <View style={styles.nextBox}>
        {done ? (
          <Text style={styles.allDone}>All tags written</Text>
        ) : t.retail ? (
          <>
            <Text style={styles.nextLabel}>NEXT SERIAL</Text>
            <Text style={styles.nextSerial}>{next?.serial}</Text>
          </>
        ) : (
          <Text style={styles.nextSerial}>Tap to write WiFi</Text>
        )}
        <Text style={styles.stat}>
          {stats.done} written{stats.dead ? ` · ${stats.dead} dead` : ''}
        </Text>
      </View>

      <Pressable
        style={[styles.tapBtn, (busy || done) && styles.tapBtnOff]}
        onPress={onTap}
        disabled={busy || done}
      >
        {busy ? (
          <ActivityIndicator color={COLORS.bg} />
        ) : (
          <Text style={styles.tapText}>{t.retail ? `WRITE ${next?.serial ?? ''}` : 'WRITE WIFI TAG'}</Text>
        )}
      </Pressable>

      {msg ? (
        <Text style={[styles.msg, { color: msg.ok ? COLORS.ok : COLORS.err }]}>{msg.text}</Text>
      ) : (
        <Text style={styles.hint}>Hold a blank tag to the top of the phone after tapping.</Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg, padding: 16 },
  topbar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  back: { color: COLORS.dim, fontFamily: MONO, fontSize: 15 },
  listLink: { color: COLORS.accent, fontFamily: MONO_BOLD, fontSize: 15 },
  icon: { width: 120, height: 120, alignSelf: 'center', marginTop: 16 },
  name: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 24, textAlign: 'center', marginTop: 8 },
  nextBox: { alignItems: 'center', marginTop: 28, marginBottom: 28 },
  nextLabel: { color: COLORS.dim, fontFamily: MONO, fontSize: 13, letterSpacing: 2 },
  nextSerial: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 34, marginTop: 6 },
  allDone: { color: COLORS.ok, fontFamily: MONO_BOLD, fontSize: 26 },
  stat: { color: COLORS.dim, fontFamily: MONO, fontSize: 13, marginTop: 12 },
  tapBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 20,
    borderRadius: 4,
    alignItems: 'center',
  },
  tapBtnOff: { opacity: 0.4 },
  tapText: { color: COLORS.bg, fontFamily: MONO_BOLD, fontSize: 18 },
  msg: { fontFamily: MONO_BOLD, fontSize: 15, marginTop: 20, textAlign: 'center' },
  hint: { color: COLORS.dim, fontFamily: MONO, fontSize: 13, marginTop: 20, textAlign: 'center' },
})
