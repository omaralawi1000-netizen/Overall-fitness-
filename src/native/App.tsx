// PLACEHOLDER, NOT A DESIGN. This screen only proves the foundation works on the phone: live glass over moving content,
// a press that answers on the next frame, a sheet with Apple's physics, and a frame meter. Plain greys on purpose.
// The real look waits for Omar's wallpapers and his yes on a rough version (docs/native-app.md).
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { Glass, GlassBackdrop } from './ui/Glass';
import { Press } from './ui/Press';
import { Sheet } from './ui/Sheet';
import { FrameMeter } from './ui/FrameMeter';
import { dataSelfTest, throwaway } from './data/selfTest';
import { coachCheck } from '../coach/selfCheck';
import { PlaceholderData } from './PlaceholderData';
import { Home } from './home/Home';
import { CoachLayer } from './coach/CoachScreen';
import { openCoach } from './coach/open';
import { useAutoBackup } from './data/autoBackup';

const Page = '#E6E6E6';
const Ink = '#1A1A1A';
const Soft = '#6B6B6B';

export default function App() {
  // a copy of the data once a day, a few seconds after the app opens (src/native/data/autoBackup.ts)
  useAutoBackup();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* the app draws under the status and navigation bars (edge to edge); the keyboard follows that */}
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <StatusBar style="dark" />
          <Home lab={<Placeholder />} />
          {/* the Coach slides up over everything, from any screen that calls openCoach() */}
          <CoachLayer />
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Placeholder() {
  const insets = useSafeAreaInsets();
  // its own height, not the window's: it sits under the layout switcher (home/Home.tsx). The sheet waits for it.
  const [height, setHeight] = useState(0);
  const [taps, setTaps] = useState(0);
  const [data, setData] = useState('Data check: running…');
  useEffect(() => {
    void (async () => {
      const d = await dataSelfTest();
      // the Coach on its own throwaway file too, with a scripted answer: no key, no network (src/coach/selfCheck.ts)
      const c = await coachCheck(() => throwaway('a2-coachcheck.db', 'a2.coachcheck'));
      setData([`Data check: ${d.ok && c.ok ? 'passed' : 'FAILED'}`, ...d.lines, ...c.lines].join('\n'));
    })();
  }, []);
  const barTop = 8;
  const listTop = barTop + 56 + 12;
  const sheetStops = [listTop, height - insets.bottom - 380, height - insets.bottom - 200];

  return (
    <View style={{ flex: 1 }} onLayout={(ev) => setHeight(ev.nativeEvent.layout.height)}>
      {height > 0 && <GlassBackdrop
        background={Page}
        glass={
          <>
            <Glass tint="rgba(255,255,255,0.4)" style={[styles.bar, { top: barTop }]}>
              <Text style={styles.barText}>Placeholder · not a design</Text>
              <FrameMeter style={styles.small} />
            </Glass>
            <Sheet stops={sheetStops} style={{ height: height - listTop, marginHorizontal: 12 }}>
              <Glass tint="rgba(255,255,255,0.4)" style={{ flex: 1, padding: 20 }}>
                <View style={styles.grip} />
                <Text style={styles.h}>A sheet with Apple's physics</Text>
                <Text style={styles.small}>Drag it, flick it, catch it mid-flight, pull it past its ends.</Text>
                <Press label="Count a tap" onPress={() => setTaps((t) => t + 1)} style={styles.button}>
                  <Text style={styles.buttonText}>Tap · {taps}</Text>
                </Press>
                <Text style={[styles.small, { marginTop: 20 }]} testID="data-check">{data}</Text>
              </Glass>
            </Sheet>
          </>
        }
      >
        <ScrollView contentContainerStyle={{ paddingTop: listTop, paddingBottom: 320, paddingHorizontal: 16, gap: 12 }}>
          {/* first thing on the page: inside the sheet it sat below the fold and Omar couldn't find it (3 Dec) */}
          <Press label="Talk to the Coach" onPress={openCoach} style={styles.coach}>
            <Text style={styles.buttonText}>Talk to the Coach</Text>
          </Press>
          <Press label="Coach preview with made-up answers" onPress={() => openCoach(true)} style={[styles.coach, { backgroundColor: '#FFFFFF' }]}>
            <Text style={[styles.buttonText, { color: Ink }]}>Coach preview · made-up answers</Text>
          </Press>
          <View style={styles.dataCard}><PlaceholderData /></View>
          {Array.from({ length: 40 }, (_, i) => (
            <View key={i} style={[styles.card, { backgroundColor: i % 3 === 0 ? '#BDBDBD' : i % 3 === 1 ? '#FFFFFF' : '#8C8C8C' }]}>
              <Text style={[styles.h, { color: i % 3 === 2 ? '#FFFFFF' : Ink }]}>Row {i + 1}</Text>
              <Text style={[styles.small, { color: i % 3 === 2 ? '#F0F0F0' : Soft }]}>Text under the glass should blur, never show through sharp.</Text>
            </View>
          ))}
        </ScrollView>
      </GlassBackdrop>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 12, right: 12, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  barText: { color: Ink, fontSize: 15, fontWeight: '600' },
  small: { color: Soft, fontSize: 13 },
  h: { color: Ink, fontSize: 18, fontWeight: '600', marginBottom: 4 },
  card: { height: 96, borderRadius: 20, padding: 18, justifyContent: 'flex-end' },
  dataCard: { borderRadius: 20, padding: 18, paddingTop: 0, backgroundColor: '#FFFFFF' },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.25)', marginBottom: 16 },
  button: { marginTop: 20, height: 64, borderRadius: 32, backgroundColor: Ink, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
  coach: { height: 64, borderRadius: 32, backgroundColor: Ink, alignItems: 'center', justifyContent: 'center' },
});
