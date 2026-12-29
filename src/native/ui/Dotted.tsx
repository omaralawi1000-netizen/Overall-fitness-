/**
 * "Barbell Bench Press, set 1 · 75 kg × 8 reps" on a narrow card: where the line breaks, the break stands for the dot, so none is
 * left hanging at the end of a line (OnePlus, 28 Dec). The phone tells where it broke; only the dot goes, the lines stay as they are.
 */
import { useState } from 'react';
import { Text, type TextProps } from 'react-native';
import { dotsAtEnds, withDots } from '../../coach/words';

export function Dotted({ children, ...rest }: Omit<TextProps, 'children' | 'onTextLayout'> & { children: string }) {
  const [at, setAt] = useState<{ of: string; gone: number[] }>({ of: children, gone: [] }), gone = at.of === children ? at.gone : [], shown = withDots(children, gone);
  if (!shown.includes('·') && !gone.length) return <Text {...rest}>{shown}</Text>;
  return <Text {...rest} onTextLayout={(e) => { const more = dotsAtEnds(children, gone, e.nativeEvent.lines.map((l) => l.text)); if (more.length) setAt({ of: children, gone: [...gone, ...more] }); }}>{shown}</Text>;
}
