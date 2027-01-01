// A meal the app offers, opened with its foods and amounts ready. Theirs are usually alike and seldom the same, so nothing in it
// is logged before the one button at the bottom: a tick takes a food out or in, a tap on it changes its amount. The foods they
// also have at that meal stand under it. Last, why it is offered and the two ways to be rid of it.
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { amountLabel } from '../../../food/day';
import { loggedName } from '../../../food/library';
import { whyMeal, type Line, type UsualMeal } from '../../../home/usual';
import type { FoodLog, Lesson } from '../../../engine/model';
import { fmtNum } from '../../../engine/units';
import { APP_LANG } from '../../lang';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Scrolls } from '../../ui/scroll';
import { F, type FoodLook } from './look';
import { Button } from './parts';

/** What is in it, on its row: "240 kcal · Skyr 250 g, Blueberries 100 g". The calories stand first, so they are never cut off. */
export function mealLine(m: UsualMeal): string {
  const foods = m.foods.length === 1 ? amountLabel(m.foods[0], APP_LANG) : m.foods.map((f) => `${loggedName(f, APP_LANG).split(',')[0]} ${amountLabel(f, APP_LANG)}`).join(', ');
  return `${m.kcal === undefined ? '' : `${fmtNum(m.kcal, APP_LANG)} kcal · `}${foods}`;
}

export function ReadyMeal({ m, mine, also, today, look, onToggle, onAmount, onAdd, onLog, onNo }: {
  m: UsualMeal; mine: Line[]; also: Line[]; today: string; look: FoodLook;
  onToggle: (food: FoodLog) => void; onAmount: (food: FoodLog) => void; onAdd: () => void; onLog: () => void; onNo: (no: Lesson['no']) => void;
}) {
  const ink = look.ink, meal = m.slot === 'snack' ? 'a snack' : m.slot;
  const on = [...mine, ...also].filter((l) => l.on), kcal = on.reduce((n, l) => n + (l.food.nutrients.kcal ?? 0), 0), all = on.every((l) => l.food.nutrients.kcal !== undefined);
  const row = (l: Line) => { const name = loggedName(l.food, APP_LANG), { kcal: k } = l.food.nutrients; return (
    <View key={l.food.id} style={styles.row}>
      <Press label={`${name}, change the amount`} onPress={() => onAmount(l.food)} style={styles.main}>
        <Text numberOfLines={1} style={[styles.name, { color: l.on ? ink.ink : ink.soft }]}>{name}</Text>
        <Text numberOfLines={1} style={[styles.sub, { color: ink.soft }]}>{amountLabel(l.food, APP_LANG)} · {k === undefined ? 'no calories' : `${fmtNum(Math.round(k), APP_LANG)} kcal`}</Text>
      </Press>
      <Press label={l.on ? `Take out ${name}` : `Put in ${name}`} onPress={() => onToggle(l.food)} style={[styles.tick, { backgroundColor: l.on ? look.meter.under : ink.track }]}>
        <Icon name={l.on ? 'check' : 'plus'} color={l.on ? '#FFFFFF' : ink.ink} size={20} />
      </Press>
    </View>
  ); };
  return (
    <View style={{ flex: 1 }}>
      <Scrolls>{(moves) => <ScrollView {...moves} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}>
        {mine.map(row)}
        {also.length ? <Text style={[styles.section, { color: ink.soft }]}>{m.slot === 'snack' ? 'Also as a snack' : `Also at ${m.slot}`}</Text> : null}
        {also.map(row)}
        <Press label="Add another food" onPress={onAdd} style={[styles.ghost, { borderColor: ink.track, marginTop: 12 }]}>
          <Text style={[styles.ghostText, { color: ink.ink }]}>+ Add another food</Text>
        </Press>
        <Text style={[styles.section, { color: ink.soft }]}>Why this one</Text>
        <Text style={[styles.why, { color: ink.ink }]}>{whyMeal(m, today, APP_LANG)}</Text>
        <Press label="Not any more" onPress={() => onNo('now')} style={[styles.ghost, { borderColor: ink.track, marginTop: 12 }]}>
          <Text style={[styles.ghostText, { color: ink.ink }]}>Not any more</Text>
        </Press>
        <Text style={[styles.sub, styles.note, { color: ink.soft }]}>It comes back once you have had it twice again.</Text>
        <Press label={`Never suggest it for ${meal}`} onPress={() => onNo('ever')} style={[styles.ghost, { borderColor: ink.track, marginTop: 12 }]}>
          <Text style={[styles.ghostText, { color: ink.ink }]}>Never suggest it for {meal}</Text>
        </Press>
      </ScrollView>}</Scrolls>
      <View style={styles.foot}>
        <Button ink={ink} disabled={!on.length} label={`Log${on.length && all ? ` · ${fmtNum(Math.round(kcal), APP_LANG)} kcal` : ''}`} onPress={onLog} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // the rows, plus and button of Search and Amount, so it is one sheet
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  main: { flex: 1, paddingHorizontal: 8, paddingVertical: 10, justifyContent: 'center' },
  name: { fontFamily: F.medium, fontSize: 16 },
  sub: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  tick: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  section: { fontFamily: F.medium, fontSize: 13, letterSpacing: 0.3, marginTop: 18, marginBottom: 2, paddingHorizontal: 8 },
  why: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, paddingHorizontal: 8, marginTop: 2 },
  ghost: { height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 },
  ghostText: { fontFamily: F.medium, fontSize: 15 },
  note: { textAlign: 'center', marginTop: 6 },
  foot: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
});
