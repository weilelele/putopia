// Phase 1 NFC spike screen — shown only when EXPO_PUBLIC_FACTORY=1.
//
// Not the real factory UI. Its only job is to prove the write → verify →
// lock → verify cycle works on a real NTAG215 before we build the manifest
// workflow on top of it. Dummy payload in the real envelope shape so any
// corruption is visible; nothing here touches the manifest or crypto.

import { useFonts } from 'expo-font'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { ensureNfc, readTag, writeVerifyLockVerify } from './nfc/spike'

// Envelope-shaped dummy (##1<base64url>.) — repeating so corruption shows.
const DUMMY = '##1SPIKEtest0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ-_.'

export function FactorySpikeScreen() {
  useFonts({
    CourierPrime: require('./assets/fonts/CourierPrime-regular.ttf'),
    CourierPrimeBold: require('./assets/fonts/CourierPrime-bold.ttf'),
  })
  const [lines, setLines] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [nfcOk, setNfcOk] = useState<boolean | null>(null)
  const scroller = useRef<ScrollView>(null)

  const log = useCallback((line: string) => {
    setLines((prev) => [...prev, line])
  }, [])

  useEffect(() => {
    ensureNfc()
      .then((ok) => {
        setNfcOk(ok)
        if (!ok) log('NFC not supported on this device.')
      })
      .catch((e) => {
        setNfcOk(false)
        log(`NFC init failed: ${String(e)}`)
      })
  }, [log])

  useEffect(() => {
    scroller.current?.scrollToEnd({ animated: true })
  }, [lines])

  const run = useCallback(
    async (fn: () => Promise<unknown>, label: string) => {
      if (busy) return
      setBusy(true)
      log(`\n— ${label} —`)
      try {
        await fn()
      } catch {
        // errors already logged by the ops
      } finally {
        setBusy(false)
      }
    },
    [busy, log],
  )

  return (
    <SafeAreaView style={styles.root}>
      <Text style={styles.title}>NFC FACTORY SPIKE</Text>
      <Text style={styles.sub}>
        NFC: {nfcOk === null ? 'checking…' : nfcOk ? 'ready' : 'unavailable'}
      </Text>

      <View style={styles.buttons}>
        <Button
          label="Write → verify → LOCK → verify (retail)"
          disabled={!nfcOk || busy}
          onPress={() => run(() => writeVerifyLockVerify(DUMMY, true, log), 'retail cycle')}
        />
        <Button
          label="Write → verify (no lock, wifi)"
          disabled={!nfcOk || busy}
          onPress={() => run(() => writeVerifyLockVerify(DUMMY, false, log), 'wifi write')}
        />
        <Button
          label="Read tag (UID + text + lock status)"
          disabled={!nfcOk || busy}
          onPress={() => run(() => readTag(log), 'read')}
        />
        <Button label="Clear log" disabled={busy} onPress={() => setLines([])} muted />
      </View>

      {busy ? <ActivityIndicator color="#ff7a1a" style={styles.spinner} /> : null}

      <ScrollView ref={scroller} style={styles.log} contentContainerStyle={styles.logInner}>
        {lines.map((line, i) => (
          <Text key={i} style={styles.line}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

function Button({
  label,
  onPress,
  disabled,
  muted,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  muted?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, muted && styles.btnMuted, disabled && styles.btnDisabled]}
    >
      <Text style={[styles.btnText, muted && styles.btnMutedText]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0e1a', paddingHorizontal: 16 },
  title: { color: '#f5f1e6', fontFamily: 'CourierPrimeBold', fontSize: 20, marginTop: 12 },
  sub: { color: '#9aa3b8', fontFamily: 'CourierPrime', fontSize: 13, marginBottom: 12 },
  buttons: { gap: 8 },
  btn: {
    backgroundColor: '#ff7a1a',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 2,
  },
  btnMuted: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#2a3350' },
  btnDisabled: { opacity: 0.4 },
  btnText: { color: '#0a0e1a', fontFamily: 'CourierPrimeBold', fontSize: 14 },
  btnMutedText: { color: '#9aa3b8' },
  spinner: { marginTop: 12 },
  log: { flex: 1, marginTop: 16 },
  logInner: { paddingBottom: 24 },
  line: { color: '#cfe3d0', fontFamily: 'CourierPrime', fontSize: 13, lineHeight: 18 },
})
