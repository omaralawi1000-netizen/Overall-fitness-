// How much of a food: pick grams or one of its portions, slide the dial, see what it adds up to as it changes, pick
// the meal, log. The same panel changes an amount already logged (with Remove) and picks an ingredient for a recipe.
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Quantity } from '../../../food/log';
import { dialFor, preview, sourceBadge, MEALS, mealName } from '../../../food/day';
import { foodName, portionName, portionUnit } from '../../../food/library';
import type { Food } from '../../../food/types';
import { APP_LANG } from '../../lang';
import { Press } from '../../ui/Press';
import { Dial } from './Dial';
import { Button, Chip, Num } from './parts';
import { F, type FoodLook } from './look';
import { Scrolls } from '../../ui/scroll';

export type AmountMode = 'log' | 'edit' | 'pick';

export function Amount({ food, initial, meal: firstMeal, mode, pickLabel = 'Add to recipe', look, onDone, onRemove, onEdit }: {
  food: Food; initial: Quantity; meal: string; mode: AmountMode; pickLabel?: string; look: FoodLook;
  onDone: (qty: Quantity, meal: string) => void; onRemove?: () => void;
  /** your own food: change its numbers (gets the amount and meal chosen so far, to come back to them) */
  onEdit?: (qty: Quantity, meal: string) => void;
}) {
  const ink = look.ink;
  const [qty, setQty] = useState<Quantity>(initial);
  const [meal, setMeal] = useState(firstMeal);
  const dial = useMemo(() => dialFor(qty), [qty.unit, qty.unit === 'portion' ? qty.portionId : '']); // eslint-disable-line react-hooks/exhaustive-deps
  const p = preview(food, qty), name = foodName(food, APP_LANG);
  const portion = qty.unit === 'portion' ? food.portions.find((x) => x.id === qty.portionId) : undefined;
  const unitLabel = portion ? shortPortion(portionUnit(portionName(portion, APP_LANG))) : qty.unit;
  const typical = food.source === 'approx' || food.estimated || (portion && !portion.verified);

  // switching units keeps the amount you had: 2 eggs (110 g) become 110 g, never 2 g
  const toBasis = () => {
    if (qty.unit !== 'portion') return;
    // the food's own unit: a millilitre food's 200 ml stays 200 ml (not its 206 g)
    const amount = (food.basis === 'ml' ? p?.ml ?? p?.grams : p?.grams ?? p?.ml) ?? 100;
    setQty({ amount: Math.max(5, Math.round(amount / 5) * 5), unit: food.basis });
  };

  // the button stays at the bottom of the sheet; on a short screen the rest scrolls above it
  return (
    <View style={{ flex: 1 }}>
    <Scrolls>{(moves) => <ScrollView {...moves} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.badgeRow}>
        <Text style={[styles.badge, { color: ink.soft }]}>{sourceBadge(food, typical)}</Text>
        {onEdit ? <Press label="Edit your food" onPress={() => onEdit(qty, meal)}><Text style={[styles.badge, styles.edit, { color: ink.ink }]}>Edit</Text></Press> : null}
      </View>
      {/* a long name goes smaller, never cut: it pushed the calories out of sight (OnePlus, 31 Dec) */}
      <Text style={[styles.name, name.length > 34 && styles.longName, { color: ink.ink }]}>{name}</Text>
      {/* its other name: the Danish one is what the pack in the shop says */}
      {food.nameEn && food.nameEn !== food.name ? <Text numberOfLines={name.length > 34 ? 1 : undefined} style={[styles.en, { color: ink.soft }]}>{foodName(food, APP_LANG === 'en' ? 'da' : 'en')}</Text> : null}

      <View style={styles.chips}>
        <Chip label={food.basis === 'ml' ? 'ml' : 'grams'} on={qty.unit !== 'portion'} onPress={toBasis} ink={ink} />
        {food.portions.map((x) => (
          <Chip key={x.id} label={shortPortion(portionName(x, APP_LANG))} on={qty.unit === 'portion' && qty.portionId === x.id}
            onPress={() => setQty({ amount: 1, unit: 'portion', portionId: x.id })} ink={ink} />
        ))}
      </View>

      <View style={{ marginTop: 18 }}>
        <Dial dial={dial} value={qty.amount} unitLabel={unitLabel} ink={ink} accent={look.meter.under}
          onChange={(v) => setQty((q) => ({ ...q, amount: v }))} />
        <Text style={[styles.grams, { color: ink.soft }]}>
          {portion && p ? (food.basis === 'ml' && p.ml ? `about ${Math.round(p.ml)} ml` : p.grams ? `about ${Math.round(p.grams)} g` : ' ') : ' '}
        </Text>
      </View>

      <View style={[styles.sum, { borderColor: ink.track }]}>
        <View style={{ flex: 1.3 }}>
          <Num value={p?.nutrients.kcal ?? null} style={[styles.kcal, { color: ink.ink }]} />
          <Text style={[styles.small, { color: ink.soft }]}>kcal</Text>
        </View>
        {(['protein', 'carbs', 'fat'] as const).map((k) => (
          <View key={k} style={{ flex: 1 }}>
            <Num value={p ? p.nutrients[k] ?? null : null} decimals={0} suffix=" g" style={[styles.macro, { color: ink.ink }]} />
            <View style={styles.macroRow}>
              <View style={[styles.dot, { backgroundColor: look.macro[k] }]} />
              <Text style={[styles.small, { color: ink.soft }]}>{k === 'protein' ? 'Protein' : k === 'carbs' ? 'Carbs' : 'Fat'}</Text>
            </View>
          </View>
        ))}
      </View>
      {!p ? <Text style={[styles.small, { color: look.danger, marginTop: 8 }]}>This amount can't be worked out for this food. Pick grams.</Text> : null}

      <Text style={[styles.per, { color: ink.soft }]}>
        Per 100 {food.basis}: {food.per100.kcal !== undefined ? `${Math.round(food.per100.kcal)} kcal` : 'kcal unknown'}
        {food.per100.protein !== undefined ? ` · ${Math.round(food.per100.protein * 10) / 10} g protein` : ''}
      </Text>
    </ScrollView>}</Scrolls>
    <View style={styles.foot}>
      {/* the meal stands with the button: a long name pushed the chosen one half out of sight (OnePlus, 31 Dec) */}
      {mode !== 'pick' && (
        <View style={[styles.chips, { marginTop: 0 }]}>
          {MEALS.map((m) => <Chip key={m} label={mealName(m)} on={meal === m} onPress={() => setMeal(m)} ink={ink} />)}
        </View>
      )}
      <Button ink={ink} disabled={!p}
        label={mode === 'pick' ? pickLabel : `${mode === 'edit' ? 'Save' : 'Log'}${p?.nutrients.kcal !== undefined ? ` · ${Math.round(p.nutrients.kcal)} kcal` : ''}`}
        onPress={() => onDone(qty, meal)} />
      {mode === 'edit' && onRemove ? (
        <Button ink={{ ...ink, button: 'transparent', buttonInk: look.danger }} label="Remove" onPress={onRemove} style={{ marginTop: 4 }} />
      ) : null}
    </View>
    </View>
  );
}

/** "1 æg ~55 g" stays; "1 skive (40 g)" is fine; a very long pack label is cut. */
function shortPortion(s: string) { return s.length > 26 ? `${s.slice(0, 25)}…` : s; }

const styles = StyleSheet.create({
  foot: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  badgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  edit: { paddingVertical: 6, paddingLeft: 16 },
  badge: { fontFamily: F.medium, fontSize: 13, letterSpacing: 0.3, marginTop: 4 },
  name: { fontFamily: F.semibold, fontSize: 24, marginTop: 4 },
  longName: { fontSize: 18, lineHeight: 23 },
  en: { fontFamily: F.regular, fontSize: 15, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16 },
  grams: { fontFamily: F.regular, fontSize: 14, textAlign: 'center', marginTop: 2 },
  sum: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, marginTop: 10 },
  kcal: { fontFamily: F.light, fontSize: 34, fontVariant: ['tabular-nums'] },
  macro: { fontFamily: F.regular, fontSize: 18, fontVariant: ['tabular-nums'] },
  macroRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 5 },
  small: { fontFamily: F.regular, fontSize: 13 },
  per: { fontFamily: F.regular, fontSize: 12, textAlign: 'center', marginTop: 14 },
});
