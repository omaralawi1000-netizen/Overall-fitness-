// PLACEHOLDER, NOT A DESIGN. The Lab: proves the foundation works on the phone (live glass over moving content, a press
// that answers on the next frame, a sheet with Apple's physics, a frame meter), runs the data and Coach checks, and holds
// the data card. Plain greys on purpose. Opened from the You tab and from the home's switches.
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Glass, GlassBackdrop } from '../../ui/Glass';
import { Press } from '../../ui/Press';
import { Sheet } from '../../ui/Sheet';
import { FrameMeter } from '../../ui/FrameMeter';
import { dataSelfTest, throwaway } from '../../data/selfTest';
import { coachCheck } from '../../../coach/selfCheck';
import { openCoach } from '../../coach/open';
import { Card, useBottomRoom } from '../../ui/Screen';
import { DataCard } from './DataCard';
import { openSheet, toast } from '../../nav';
import { SheetHeader } from '../../ui/ModalSheet';
import { TYPE, useLook } from '../../ui/theme';
import { Scrolls } from '../../ui/scroll';

/** The shell's sheet, keyboard and note, to try by hand (nothing is saved). */
const testSheet = () => openSheet((close) => <TestSheet close={close} />);
function TestSheet({ close }: { close: () => void }) {
  const look = useLook();
  return (
    <View style={{ paddingBottom: 24 }}>
      <SheetHeader title="A test sheet" onClose={close} />
      <View style={{ paddingHorizontal: 20, gap: 14 }}>
        <Text style={[TYPE.body, { color: look.ink.soft }]}>Pull it down by the grip or the title: it follows the finger and a flick sends it away. Tap the field: it rides above the keyboard.</Text>
        <TextInput placeholder="Type here" placeholderTextColor={look.ink.soft} style={[TYPE.body, { height: 52, borderRadius: 16, paddingHorizontal: 16, backgroundColor: look.ink.track, color: look.ink.ink }]} />
        <Press label="Show a note with Undo" onPress={() => { close(); toast('Logged a test note', () => toast('Taken back')); }} style={[styles.coach, { backgroundColor: look.ink.button }]}>
          <Text style={[TYPE.label, { fontSize: 17, color: look.ink.buttonInk }]}>Done · show a note with Undo</Text>
        </Press>
      </View>
    </View>
  );
}

const Page = '#E6E6E6';
const Ink = '#1A1A1A';
const Soft = '#6B6B6B';

export function Lab() {
  const bottomRoom = useBottomRoom();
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
  // the lowest stop keeps its title above the tab bar
  const sheetStops = [listTop, height - bottomRoom - 300, height - bottomRoom - 110];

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
        <Scrolls>{(moves) => <ScrollView {...moves} contentContainerStyle={{ paddingTop: listTop, paddingBottom: 320, paddingHorizontal: 16, gap: 12 }}>
          {/* first thing on the page: inside the sheet it sat below the fold and Omar couldn't find it (3 Dec) */}
          <Press label="Talk to the Coach" onPress={openCoach} style={styles.coach}>
            <Text style={styles.buttonText}>Talk to the Coach</Text>
          </Press>
          <Press label="Coach preview with made-up answers" onPress={() => openCoach(true)} style={[styles.coach, { backgroundColor: '#FFFFFF' }]}>
            <Text style={[styles.buttonText, { color: Ink }]}>Coach preview · made-up answers</Text>
          </Press>
          <Press label="Open a test sheet" onPress={testSheet} style={[styles.coach, { backgroundColor: '#FFFFFF' }]}>
            <Text style={[styles.buttonText, { color: Ink }]}>Shell test · sheet and note</Text>
          </Press>
          <Card><DataCard /></Card>
          {Array.from({ length: 40 }, (_, i) => (
            <View key={i} style={[styles.card, { backgroundColor: i % 3 === 0 ? '#BDBDBD' : i % 3 === 1 ? '#FFFFFF' : '#8C8C8C' }]}>
              <Text style={[styles.h, { color: i % 3 === 2 ? '#FFFFFF' : Ink }]}>Row {i + 1}</Text>
              <Text style={[styles.small, { color: i % 3 === 2 ? '#F0F0F0' : Soft }]}>Text under the glass should blur, never show through sharp.</Text>
            </View>
          ))}
        </ScrollView>}</Scrolls>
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
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.25)', marginBottom: 16 },
  button: { marginTop: 20, height: 64, borderRadius: 32, backgroundColor: Ink, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
  coach: { height: 64, borderRadius: 32, backgroundColor: Ink, alignItems: 'center', justifyContent: 'center' },
});
