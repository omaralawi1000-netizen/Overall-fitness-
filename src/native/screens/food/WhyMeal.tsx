// Holding a meal the app offers: what is in it, why it is there (counted from the log), and the two ways to be rid of it.
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { amountLabel } from '../../../food/day';
import { loggedName } from '../../../food/library';
import { mealName, whyMeal, type UsualMeal } from '../../../home/usual';
import type { Lesson } from '../../../engine/model';
import { fmtNum } from '../../../engine/units';
import { APP_LANG } from '../../lang';
import { Press } from '../../ui/Press';
import { Scrolls } from '../../ui/scroll';
import { F, type FoodLook } from './look';
import { Button } from './parts';

/** What one tap on it logs: "240 kcal · Skyr 250 g, Blueberries 100 g". The calories stand first, so they are never cut off. */
export function mealLine(m: UsualMeal): string {
  const foods = m.foods.length === 1 ? amountLabel(m.foods[0], APP_LANG) : m.foods.map((f) => `${loggedName(f, APP_LANG).split(',')[0]} ${amountLabel(f, APP_LANG)}`).join(', ');
  return `${m.kcal === undefined ? '' : `${fmtNum(m.kcal, APP_LANG)} kcal · `}${foods}`;
}

export function WhyMeal({ m, today, look, onLog, onNo }: { m: UsualMeal; today: string; look: FoodLook; onLog: () => void; onNo: (no: Lesson['no']) => void }) {
  const ink = look.ink, soft = [styles.small, { color: ink.soft }], meal = m.slot === 'snack' ? 'a snack' : m.slot;
  return (
    <Scrolls>{(moves) => <ScrollView {...moves} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 60 }}>
      <Text style={[styles.name, { color: ink.ink }]}>{mealName(m.foods, APP_LANG)}</Text>
      <Text style={[styles.why, { color: ink.soft }]}>{whyMeal(m, today, APP_LANG)}</Text>
      <View style={[styles.foods, { borderColor: ink.track }]}>
        {m.foods.map((f) => (
          <View key={f.id} style={styles.food}>
            <Text numberOfLines={2} style={[styles.foodName, { color: ink.ink }]}>{loggedName(f, APP_LANG)}</Text>
            <Text style={soft}>{[amountLabel(f, APP_LANG), f.nutrients.kcal === undefined ? 'no calories' : `${Math.round(f.nutrients.kcal)} kcal`].join(' · ')}</Text>
          </View>
        ))}
      </View>
      <Button ink={ink} label={`Log it as ${meal}`} onPress={onLog} style={{ marginTop: 18 }} />
      <Press label="Not any more" onPress={() => onNo('now')} style={[styles.no, { borderColor: ink.track }]}>
        <Text style={[styles.noText, { color: ink.ink }]}>Not any more</Text>
      </Press>
      <Text style={[soft, styles.note]}>It comes back once you have had it twice again.</Text>
      <Press label={`Never suggest it for ${meal}`} onPress={() => onNo('ever')} style={[styles.no, { borderColor: ink.track }]}>
        <Text style={[styles.noText, { color: ink.ink }]}>Never suggest it for {meal}</Text>
      </Press>
    </ScrollView>}</Scrolls>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: F.medium, fontSize: 20 },
  why: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, marginTop: 6 },
  foods: { borderTopWidth: 1, borderBottomWidth: 1, marginTop: 16, paddingVertical: 6 },
  food: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  foodName: { flex: 1, fontFamily: F.medium, fontSize: 16 },
  small: { fontFamily: F.regular, fontSize: 13 },
  no: { height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  noText: { fontFamily: F.medium, fontSize: 15 },
  note: { textAlign: 'center', marginTop: 6 },
});
