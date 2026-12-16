// Factory tool entry (shown when EXPO_PUBLIC_FACTORY=1). Provider + fonts +
// NFC availability gate + a tiny screen stack: home -> type -> written list.
import { useFonts } from 'expo-font'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native'
import { FactoryHome } from './FactoryHome'
import { ensureNfc } from './nfc'
import { FactoryProvider, useFactory, type Family } from './store'
import { COLORS, MONO } from './theme'
import { TypeScreen } from './TypeScreen'
import { WrittenList } from './WrittenList'

type Nav = { screen: 'home' } | { screen: 'type'; family: Family } | { screen: 'list' }

function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>
}

function Shell() {
  const f = useFactory()
  const [nav, setNav] = useState<Nav>({ screen: 'home' })
  const prev = useRef<Nav>({ screen: 'home' })
  const [nfcOk, setNfcOk] = useState<boolean | null>(null)

  useEffect(() => {
    ensureNfc()
      .then(setNfcOk)
      .catch(() => setNfcOk(false))
  }, [])

  const go = (n: Nav) => {
    prev.current = nav
    setNav(n)
  }

  if (f.loading || nfcOk === null) {
    return (
      <Centered>
        <ActivityIndicator color={COLORS.accent} />
      </Centered>
    )
  }
  if (!nfcOk) {
    return (
      <Centered>
        <Text style={styles.warn}>NFC is unavailable on this device.</Text>
      </Centered>
    )
  }

  if (nav.screen === 'type') {
    return (
      <TypeScreen
        family={nav.family}
        onBack={() => go({ screen: 'home' })}
        onOpenList={() => go({ screen: 'list' })}
      />
    )
  }
  if (nav.screen === 'list') {
    return <WrittenList onBack={() => setNav(prev.current)} />
  }
  return <FactoryHome onSelect={(family) => go({ screen: 'type', family })} />
}

export function FactoryApp() {
  useFonts({
    CourierPrime: require('../assets/fonts/CourierPrime-regular.ttf'),
    CourierPrimeBold: require('../assets/fonts/CourierPrime-bold.ttf'),
  })
  return (
    <SafeAreaView style={styles.root}>
      <FactoryProvider>
        <Shell />
      </FactoryProvider>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
  warn: { color: COLORS.err, fontFamily: MONO, fontSize: 16, textAlign: 'center', paddingHorizontal: 24 },
})
