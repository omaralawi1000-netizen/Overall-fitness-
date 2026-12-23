// Scan a barcode: the offline pack and your own foods first, then Open Food Facts. A product that isn't found, or whose
// numbers don't add up, is never logged as a guess: you can add it as your own food with the barcode filled in.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, Easing, FadeIn } from 'react-native-reanimated';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { lookupBarcode } from '../../../food/online';
import type { Food } from '../../../food/types';
import { Button } from './parts';
import { F, type FoodLook } from './look';

type State = { kind: 'looking' } | { kind: 'checking'; code: string } | { kind: 'missing'; code: string; why: string };

export function Scan({ look, own, onFound, onAddOwn, onSettings }: { look: FoodLook; own: Food[]; onFound: (f: Food) => void; onAddOwn: (barcode: string) => void; onSettings: () => void }) {
  const ink = look.ink;
  const [perm, ask] = useCameraPermissions();
  const [state, setState] = useState<State>({ kind: 'looking' });
  const busy = useRef(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  // the line sweeps while it looks, slowly, like a breath; it stops while a code is being checked
  const sweep = useSharedValue(0);
  useEffect(() => {
    sweep.value = state.kind === 'looking' ? withRepeat(withSequence(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.sin) })), -1) : withTiming(0.5, { duration: 200 });
  }, [state.kind, sweep]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateY: (sweep.value - 0.5) * 120 }] }));

  const scanned = (code: string) => {
    if (busy.current) return;
    busy.current = true;
    setState({ kind: 'checking', code });
    const ctl = new AbortController();
    abort.current = ctl;
    void lookupBarcode(code, { fetch, signal: ctl.signal, own }).then((r) => {
      if (ctl.signal.aborted) return;
      if (r.food) { onFound(r.food); return; }
      const why = r.status === 'offline' ? 'It isn\'t in the offline list and there\'s no internet.'
        : r.status === 'busy' ? 'Open Food Facts is busy. Try again in a minute.'
          : r.status === 'badData' ? 'Open Food Facts has it, but its numbers don\'t add up.'
            : r.status === 'failed' ? 'The lookup failed. Try again.' : 'Not in the offline list or on Open Food Facts.';
      setState({ kind: 'missing', code, why });
    });
  };
  const again = () => { busy.current = false; setState({ kind: 'looking' }); };

  if (!perm) return <View style={{ flex: 1 }} />;
  if (!perm.granted) {
    return (
      <View style={styles.center}>
        <Text style={[styles.title, { color: ink.ink }]}>The camera reads barcodes</Text>
        <Text style={[styles.body, { color: ink.soft }]}>It's only used while this is open. Nothing is recorded.</Text>
        <Button ink={ink} label={perm.canAskAgain ? 'Allow the camera' : 'Open settings to allow it'} onPress={() => { if (perm.canAskAgain) void ask(); else onSettings(); }} style={{ alignSelf: 'stretch', marginTop: 20 }} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <View style={styles.frame}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" active={state.kind === 'looking'}
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={state.kind === 'looking' ? (r) => scanned(r.data) : undefined} />
        <Animated.View pointerEvents="none" style={[styles.line, { backgroundColor: look.meter.under }, line]} />
      </View>
      {state.kind === 'looking' && <Text style={[styles.body, { color: ink.soft }]}>Hold the barcode inside the frame.</Text>}
      {state.kind === 'checking' && <Text style={[styles.body, { color: ink.soft }]}>Looking up {state.code}…</Text>}
      {state.kind === 'missing' && (
        <Animated.View entering={FadeIn.duration(200)}>
          <Text style={[styles.title, { color: ink.ink, marginTop: 16 }]}>Not found</Text>
          <Text style={[styles.body, { color: ink.soft }]}>{state.why}</Text>
          <Button ink={ink} label="Add it as your own food" onPress={() => onAddOwn(state.code)} style={{ marginTop: 16 }} />
          <Button ink={{ ...ink, button: 'transparent', buttonInk: ink.ink }} label="Scan again" onPress={again} style={{ marginTop: 4 }} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  frame: { height: 260, borderRadius: 24, overflow: 'hidden', marginTop: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  line: { position: 'absolute', left: 28, right: 28, height: 2, borderRadius: 1 },
  title: { fontFamily: F.semibold, fontSize: 20, textAlign: 'center' },
  body: { fontFamily: F.regular, fontSize: 15, textAlign: 'center', marginTop: 10, lineHeight: 21 },
});
