// A number whose digits roll to their new value, each on its own spring, so a change has weight and only the digits
// that changed move (80 → 82.5 rolls the 0 and grows the ".5"). Transform only: every digit 0–9 is laid out once in a
// clipped column that slides.
import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { M, NUM } from './look';

const COLUMN = '0123456789'.split('').join(String.fromCharCode(10)); // a digit per line

const Digit = memo(function Digit({ d, h, style }: { d: number; h: number; style: TextStyle }) {
  const pos = useSharedValue(d);
  useEffect(() => { pos.value = withSpring(d, M.tick); }, [d, pos]);
  const roll = useAnimatedStyle(() => ({ transform: [{ translateY: -pos.value * h }] }));
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      {/* sizes the column: tabular figures are all as wide as a 0 */}
      <Text style={[style, s.ghost, { lineHeight: h, height: h }]}>0</Text>
      {/* all ten digits in one text, a line each: one view per digit instead of ten */}
      <Animated.View style={[s.col, roll]}>
        <Text style={[style, { lineHeight: h, height: h * 10 }]}>{COLUMN}</Text>
      </Animated.View>
    </View>
  );
});

export function Rolling({ text, style, label }: { text: string; style: TextStyle; label?: string }) {
  const size = style.fontSize ?? 16;
  const h = Math.round(size * 1.18);
  const chars = text.split('');
  // one style object while the look is the same, so unchanged digits don't redraw
  const { fontSize, fontFamily, color, opacity, letterSpacing } = style;
  const st = useMemo<TextStyle>(() => ({ ...style, ...NUM, includeFontPadding: false, textAlignVertical: 'center' }), [fontSize, fontFamily, color, opacity, letterSpacing]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View accessible accessibilityLabel={label ?? text} style={s.row}>
      {chars.map((c, i) => {
        const key = chars.length - i; // counted from the right, so 9 → 10 adds a digit on the left
        return /\d/.test(c)
          ? <Digit key={key} d={Number(c)} h={h} style={st} />
          : <Text key={`${key}${c}`} style={[st, { lineHeight: h, height: h }]}>{c}</Text>;
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  ghost: { opacity: 0 },
  col: { position: 'absolute', left: 0, right: 0, top: 0 },
});
