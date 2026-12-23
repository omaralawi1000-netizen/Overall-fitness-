// Frames per second and slow frames (over 1.5× the 120 Hz budget) in the last 5 seconds, counted on the UI thread.
// A tool for building, not part of any design: it shows in the placeholder screen only.
import { useState } from 'react';
import { Text, type TextStyle } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export function FrameMeter({ style }: { style?: TextStyle }) {
  const [text, setText] = useState('…');
  const win = useSharedValue<number[]>([]);
  const sinceShown = useSharedValue(0);
  useFrameCallback((f) => {
    const dt = f.timeSincePreviousFrame;
    if (dt == null) return;
    const a = win.value;
    a.push(dt);
    let sum = 0;
    for (const d of a) sum += d;
    while (sum > 5000 && a.length > 1) sum -= a.shift()!;
    sinceShown.value += dt;
    if (sinceShown.value > 500) {
      sinceShown.value = 0;
      let slow = 0;
      for (const d of a) if (d > (1000 / 120) * 1.5) slow++;
      scheduleOnRN(setText, `${Math.round((a.length * 1000) / sum)} fps · ${slow} slow / 5 s`);
    }
  });
  return <Text style={style}>{text}</Text>;
}
