/** The week of the first talk, and all it led to, as rows (coach/first-week.ts): a day or a word on the left, what it is on the right. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TalkCard } from '../../coach/first-week';
import { asShown } from '../../coach/words';
import { F, type Ink } from '../home/look';
import { Dotted } from '../ui/Dotted';

function Line({ k, ink, first, children }: { k: string; ink: Ink; first: boolean; children: ReactNode }) {
  return (
    <View style={[st.line, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.track }]}>
      <Text style={[st.k, { color: ink.soft }]}>{k}</Text>
      <View style={{ flex: 1, gap: 6 }}>{children}</View>
    </View>
  );
}

export function TalkRows({ card, ink, lang }: { card: TalkCard; ink: Ink; lang: 'en' | 'da' }) {
  return (
    <View style={{ gap: 12 }}>
      {!!card.week && (
        <View>
          {card.week.map((d, i) => (
            <Line key={d.day} k={d.day} ink={ink} first={!i}>
              {d.items.map((x) => (
                <View key={x.name} style={{ gap: 2 }}>
                  <Text style={[st.v, { color: ink.ink }]}>{x.name}{x.time ? `  ${x.time}` : ''}</Text>
                  {!!x.more && <Dotted style={[st.small, { color: ink.soft }]}>{x.more}</Dotted>}
                </View>
              ))}
            </Line>
          ))}
        </View>
      )}
      {!!card.why?.length && <View style={{ gap: 6 }}>{card.why.map((w) => <Text key={w} style={[st.small, { color: ink.ink }]}>{w}</Text>)}</View>}
      {!!card.rows?.length && (
        <View style={!!card.week && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.track }}>
          {card.rows.map((r, i) => <Line key={r.k} k={r.k} ink={ink} first={!i}><Dotted style={[st.v, { color: ink.ink }]}>{asShown(r.v, lang)}</Dotted></Line>)}
        </View>
      )}
      {!!card.end && <Text style={[st.end, { color: ink.ink }]}>{card.end}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  line: { flexDirection: 'row', gap: 12, paddingVertical: 9 },
  k: { width: 92, fontFamily: F.medium, fontSize: 14, lineHeight: 21 },
  v: { fontFamily: F.medium, fontSize: 15.5, lineHeight: 21 },
  small: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 },
  end: { fontFamily: F.regular, fontSize: 16, lineHeight: 23 },
});
