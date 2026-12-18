// Written-tags list: every tag written so far, with status + UID. Tap a row to
// mark it dead (it's struck in the export; the next write rolls to a spare).
// Export shares the updated manifest CSV out via the share sheet.
import { useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFactory, type Row } from './store'
import { COLORS, MONO, MONO_BOLD } from './theme'

function shortTime(iso?: string): string {
  if (!iso) return ''
  return iso.slice(5, 16).replace('T', ' ') // MM-DD HH:MM
}

function statusOf(r: Row): { label: string; color: string } {
  if (r.dead) return { label: 'DEAD', color: COLORS.err }
  // wifi is never locked — written is its finished state
  if (r.type === 'wifi') return { label: r.written ? 'written' : '', color: COLORS.ok }
  if (r.locked && r.verified) return { label: 'locked ✓', color: COLORS.ok }
  if (r.locked) return { label: 'locked · recheck', color: COLORS.accent } // locked, unconfirmed
  if (r.written) return { label: 'NO LOCK · re-tap', color: COLORS.err } // written, lock pending
  return { label: '', color: COLORS.dim }
}

export function WrittenList({ onBack }: { onBack: () => void }) {
  const f = useFactory()
  const [exporting, setExporting] = useState(false)
  // newest first
  const rows = f.writtenRows().slice().sort((a, b) => (b.written ?? '').localeCompare(a.written ?? ''))

  const confirmDead = (r: Row) => {
    Alert.alert(
      'Mark tag dead?',
      `${r.serial || r.type} (${r.uid ?? 'no UID'}) will be struck in the export. Its serial is retired — the next write of this type uses a spare.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark dead', style: 'destructive', onPress: () => void f.markDead(r.id) },
      ],
    )
  }

  const doExport = async () => {
    setExporting(true)
    try {
      await f.exportCsv()
    } catch {
      Alert.alert('Export failed', 'Could not share the CSV. Try again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Pressable onPress={doExport} hitSlop={12} disabled={exporting}>
          <Text style={styles.export}>{exporting ? 'Exporting…' : 'Export CSV'}</Text>
        </Pressable>
      </View>
      <Text style={styles.title}>Written tags ({rows.length})</Text>

      <ScrollView style={styles.list} contentContainerStyle={styles.listInner}>
        {rows.length === 0 ? (
          <Text style={styles.empty}>Nothing written yet.</Text>
        ) : (
          rows.map((r) => {
            const st = statusOf(r)
            return (
              <Pressable key={r.id} style={styles.row} onPress={() => !r.dead && confirmDead(r)}>
                <View style={styles.rowMain}>
                  <Text style={styles.serial}>{r.serial || 'WiFi'}</Text>
                  <Text style={[styles.status, { color: st.color }]}>{st.label}</Text>
                </View>
                <Text style={styles.uid}>{r.uid ?? '— no UID —'}</Text>
                <Text style={styles.time}>{shortTime(r.written)}</Text>
              </Pressable>
            )
          })
        )}
      </ScrollView>
      <Text style={styles.hint}>Tap a tag to mark it dead. Export when done — that file is the record.</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg, padding: 16 },
  topbar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  back: { color: COLORS.dim, fontFamily: MONO, fontSize: 15 },
  export: { color: COLORS.accent, fontFamily: MONO_BOLD, fontSize: 15 },
  title: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 20, marginTop: 12, marginBottom: 8 },
  list: { flex: 1 },
  listInner: { paddingBottom: 16 },
  empty: { color: COLORS.dim, fontFamily: MONO, fontSize: 14, marginTop: 20 },
  row: { borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingVertical: 10 },
  rowMain: { flexDirection: 'row', justifyContent: 'space-between' },
  serial: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 16 },
  status: { fontFamily: MONO_BOLD, fontSize: 13 },
  uid: { color: COLORS.dim, fontFamily: MONO, fontSize: 13, marginTop: 2 },
  time: { color: COLORS.border, fontFamily: MONO, fontSize: 12, marginTop: 2 },
  hint: { color: COLORS.dim, fontFamily: MONO, fontSize: 12, textAlign: 'center', paddingTop: 8 },
})
