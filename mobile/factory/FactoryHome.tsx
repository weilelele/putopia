// Home screen: the five antenna types as tiles. Tap one to write that family.
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { ANTENNA_TYPES } from './antennaTypes'
import { useFactory } from './store'
import { COLORS, MONO, MONO_BOLD } from './theme'

export function FactoryHome({ onSelect }: { onSelect: (key: (typeof ANTENNA_TYPES)[number]['key']) => void }) {
  const f = useFactory()
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.inner}>
      <Text style={styles.title}>ANTENNA WRITER</Text>
      <Text style={styles.sub}>Pick an antenna type</Text>
      <View style={styles.grid}>
        {ANTENNA_TYPES.map((t) => {
          const s = f.familyStats(t.key)
          return (
            <Pressable key={t.key} style={styles.tile} onPress={() => onSelect(t.key)}>
              <Image source={t.image} style={styles.icon} resizeMode="contain" />
              <Text style={styles.name}>{t.name}</Text>
              <Text style={styles.count}>
                {s.done} written{s.dead ? ` · ${s.dead} dead` : ''}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  inner: { padding: 16, paddingBottom: 40 },
  title: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 22, marginTop: 8 },
  sub: { color: COLORS.dim, fontFamily: MONO, fontSize: 14, marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    width: '47%',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 4,
    padding: 16,
    alignItems: 'center',
  },
  icon: { width: 96, height: 96, marginBottom: 10 },
  name: { color: COLORS.text, fontFamily: MONO_BOLD, fontSize: 18 },
  count: { color: COLORS.dim, fontFamily: MONO, fontSize: 12, marginTop: 4 },
})
