// Adding food, in the app's sheet (nav.openSheet): search → amount → logged, with the scanner, your own food and a
// recipe as further pages. Pages slide in from the right and back on the sheet's spring; the sheet follows the finger.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type EntryAnimationsValues, type ExitAnimationsValues } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AnyRecord, FoodItem, FoodLog } from '../../../engine/model';
import { dayKeyAt } from '../../../engine/time';
import { addOwnFood, addRecipe, changeItem, itemFood, itemFoods, logMeal, removeItem, savedItems } from '../../../food/items';
import { changeFood, logFoods, removeFoods, type LogItem, type Quantity } from '../../../food/log';
import { foodById } from '../../../food/library';
import { startQty } from '../../../food/day';
import type { Food } from '../../../food/types';
import { springs } from '../../../motion/tokens';
import { openSheet, toast } from '../../nav';
import { haptic } from '../../ui/haptics';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/ModalSheet';
import { Press } from '../../ui/Press';
import { Amount } from './Amount';
import { cookedGrams, emptyRecipe, OwnFood, Recipe, type RecipeDraft } from './Forms';
import { lastError, run, tz, useFoodData, useSearchContext } from './data';
import { Scan } from './Scan';
import { Search } from './Search';
import { useFoodLook } from './look';

export type Page =
  | { kind: 'search' }
  | { kind: 'amount'; food: Food; qty?: Quantity }
  | { kind: 'edit'; rec: FoodLog; food: Food }
  | { kind: 'scan' }
  | { kind: 'own'; name?: string; barcode?: string; item?: FoodItem }
  | { kind: 'recipe' }
  | { kind: 'pickSearch' }
  | { kind: 'pickAmount'; food: Food };

const TITLES: Record<Page['kind'], string> = {
  search: 'Add food', amount: 'How much', edit: 'Change', scan: 'Scan a barcode', own: 'Your own food', recipe: 'New recipe', pickSearch: 'Add an ingredient', pickAmount: 'How much',
};

/** A logged food back as the library food it came from, to change its amount on the dial. */
export function foodOfLog(rec: FoodLog, records: AnyRecord[]): Food | null {
  if (rec.foodRef) {
    const own = savedItems(records).find((i) => i.id === rec.foodRef);
    const f = own ? itemFood(own) : foodById(rec.foodRef);
    if (f) return f;
  }
  // gone from the library (an old import, an AI estimate): its numbers per 100 from what was logged, when grams are known
  const amount = rec.grams ?? rec.ml;
  if (!amount) return null;
  const per100 = Object.fromEntries(Object.entries(rec.nutrients).map(([k, v]) => [k, Math.round(((v as number) * 100 / amount) * 10) / 10]));
  return { id: rec.foodRef ?? `log:${rec.id}`, name: rec.name, source: rec.dataSource === 'off' ? 'product' : 'own', basis: rec.grams !== undefined ? 'g' : 'ml', per100, portions: [], ...(rec.estimated ? { estimated: true } : {}) };
}
/** What's on the dial for a logged food: grams as logged, or its portion. */
function qtyOfLog(rec: FoodLog, food: Food): Quantity {
  const p = rec.portion;
  if (p.unit === 'g' || p.unit === 'ml') return { amount: p.amount, unit: p.unit };
  const match = food.portions.find((x) => (x.labelDa ?? x.label) === p.label || x.label === p.label);
  if (p.unit === 'portion' && match) return { amount: p.amount, unit: 'portion', portionId: match.id };
  return { amount: rec.grams ?? rec.ml ?? 100, unit: food.basis };
}

/** Where a food logged on another day is placed in time: the meal's usual hour that day. */
const MEAL_HOUR: Record<string, number> = { breakfast: 8, lunch: 12, snack: 15, dinner: 18 };

/** Open the add-food sheet: on a meal, on a day (today when none), at a page (search when none). */
export function openAddFood(o: { meal: string; day?: string; first?: Page }) {
  openSheet((close) => <AddFood first={o.first ?? { kind: 'search' }} meal={o.meal} day={o.day} close={close} />);
}

/** A change was made: say it, with Undo when there is one (the app's note above the tab bar). */
export const said = (label: string, undo?: () => void) => { toast(label, undo); if (undo) haptic.tap(); };

function AddFood({ first, meal, day, close }: { first: Page; meal: string; day?: string; close: () => void }) {
  const look = useFoodLook();
  const ink = look.ink;
  const { engine, records } = useFoodData();
  const onUndoable = said;
  const onClose = close;
  const [stack, setStack] = useState<Page[]>([first]);
  const dirSV = useSharedValue(1);
  const setDir = (d: 1 | -1) => { dirSV.value = d; };
  const [recipe, setRecipe] = useState<RecipeDraft>(emptyRecipe);
  const ctx = useSearchContext(records);
  const page = stack[stack.length - 1];
  const [error, setError] = useState('');
  const when = useCallback(() => {
    const now = Date.now();
    if (!day || day === dayKeyAt(now, tz())) return { at: now, tz: tz() };
    const [y, m, d] = day.split('-').map(Number);
    return { at: new Date(y, m - 1, d, MEAL_HOUR[meal] ?? 12).getTime(), tz: tz() };
  }, [day, meal]);

  const push = (p: Page) => { setError(''); setDir(1); setStack((s) => [...s, p]); };
  const back = useCallback(() => { setError(''); if (stack.length > 1) { setDir(-1); setStack((s) => s.slice(0, -1)); } else onClose(); }, [stack.length, onClose]);
  /** back to a page of this kind, dropping everything above it */
  const backTo = (kind: Page['kind']) => { setDir(-1); setStack((s) => { const i = s.map((p) => p.kind).lastIndexOf(kind); return i >= 0 ? s.slice(0, i + 1) : s; }); };
  // Android's back steps back a page first (registered after the app's own, so it is asked first)
  useEffect(() => {
    if (stack.length < 2) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
  }, [stack.length, back]);

  // The sheet rides up with the keyboard; this page rides down by the same amount, so it stays where it is and the
  // keyboard simply covers its lower part (the sheet reads as full-screen while typing). Transform only.
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const kb = useReanimatedKeyboardAnimation();
  const stay = useAnimatedStyle(() => ({ transform: [{ translateY: -kb.height.value }] }));
  const tall = height - insets.top - insets.bottom - 24 - 8 - 22 - 6;

  const done = (ok: boolean) => { if (ok) onClose(); else setError(lastError); };
  const log = (items: LogItem[]) => done(run(engine, logFoods(items, when()), onUndoable));

  // Pages slide like pushed screens. The direction is read when each slide starts (a shared value set before the
  // stack changes), because a page that leaves keeps the exit it was given when it last rendered.
  const enter = useMemo(() => (values: EntryAnimationsValues) => {
    'worklet';
    const d = dirSV.value;
    return { initialValues: { transform: [{ translateX: d * values.targetWidth }] }, animations: { transform: [{ translateX: withSpring(0, springs.push) }] } };
  }, [dirSV]);
  const exit = useMemo(() => (values: ExitAnimationsValues) => {
    'worklet';
    const d = dirSV.value;
    return { initialValues: { transform: [{ translateX: 0 }] }, animations: { transform: [{ translateX: withSpring(-d * values.currentWidth, { ...springs.push, overshootClamping: true }) }] } };
  }, [dirSV]);

  const header = (
    <SheetHeader title={TITLES[page.kind]} onClose={onClose} right={stack.length > 1 ? (
      <Press label="Back" onPress={back} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ink.track, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" color={ink.ink} size={22} />
      </Press>
    ) : undefined} />
  );

  const body = (() => {
    switch (page.kind) {
      case 'search':
      case 'pickSearch': {
        const pick = page.kind === 'pickSearch';
        return (
          <Search look={look} records={records} ctx={ctx} pickOnly={pick}
            onPick={(f) => push(pick ? { kind: 'pickAmount', food: f } : { kind: 'amount', food: f })}
            onQuickLog={(f) => { if (!run(engine, logFoods([{ food: f, qty: startQty(f, records), meal }], when()), onUndoable)) setError(lastError); }}
            onLogWords={(items) => log(items.map((i) => ({ ...i, meal: i.meal ?? meal })))}
            onLogMeal={(m) => done(run(engine, logMeal(m, { ...when(), meal }), onUndoable))}
            onScan={() => push({ kind: 'scan' })}
            onNewFood={(name) => push({ kind: 'own', ...(name ? { name } : {}) })}
            onNewRecipe={() => push({ kind: 'recipe' })}
            onRemoveItem={(it) => run(engine, removeItem(it), onUndoable)} />
        );
      }
      case 'amount':
        return <Amount food={page.food} initial={page.qty ?? startQty(page.food, records)} meal={meal} mode="log" look={look}
          onEdit={page.food.source === 'own' ? () => { const it = savedItems(records).find((i) => i.id === page.food.id); if (it) push({ kind: 'own', item: it }); } : undefined}
          onDone={(qty, m) => log([{ food: page.food, qty, meal: m }])} />;
      case 'edit':
        return <Amount food={page.food} initial={qtyOfLog(page.rec, page.food)} meal={page.rec.meal} mode="edit" look={look}
          onRemove={() => done(run(engine, removeFoods([page.rec]), onUndoable))}
          onDone={(qty, m) => {
            const same = qty.amount === page.rec.portion.amount && qty.unit === page.rec.portion.unit && m === page.rec.meal;
            if (same) { onClose(); return; }
            // a food rebuilt from the log (no longer in the library) is passed in; any other is found again by changeFood
            const rebuilt = page.food.id.startsWith('log:');
            done(run(engine, changeFood(page.rec, { qty, meal: m, ...(rebuilt ? { food: page.food } : {}) }, { foods: itemFoods(records) }), onUndoable));
          }} />;
      case 'scan':
        return <Scan look={look} own={itemFoods(records)} onFound={(f) => push({ kind: 'amount', food: f })} onAddOwn={(code) => push({ kind: 'own', barcode: code })}
          onSettings={() => { void Linking.openSettings(); }} />;
      case 'own':
        return <OwnFood look={look} initial={page.item} name={page.name} barcode={page.barcode} onSave={(input) => {
          if (page.item) {
            const r = changeItem(page.item, input);
            if ('error' in r) return r.error;
            run(engine, r.action, onUndoable);
            back();
            return;
          }
          const r = addOwnFood(input);
          if ('error' in r) return r.error;
          run(engine, r.action, onUndoable);
          // straight on to logging it: the new food as the library will show it
          const f = itemFood({ id: r.id, kind: 'foodItem', type: 'own', ...(r.action.ops[0] as { record: object }).record } as FoodItem);
          if (f) { setDir(1); setStack((s) => [...s.slice(0, -1), { kind: 'amount', food: f }]); } else back();
        }} />;
      case 'recipe':
        return <Recipe look={look} draft={recipe} setDraft={setRecipe} onAddIngredient={() => push({ kind: 'pickSearch' })} onSave={() => {
          const r = addRecipe(recipe.name, recipe.items, { servings: recipe.servings, ...(cookedGrams(recipe) ? { cookedGrams: cookedGrams(recipe) } : {}) });
          if ('error' in r) return r.error;
          run(engine, r.action, onUndoable);
          setRecipe(emptyRecipe());
          back();
        }} />;
      case 'pickAmount':
        return <Amount food={page.food} initial={startQty(page.food, records)} meal={meal} mode="pick" look={look}
          onDone={(qty) => { setRecipe((d) => ({ ...d, items: [...d.items, { food: page.food, qty }] })); backTo('recipe'); }} />;
    }
  })();

  return (
    <Animated.View style={[{ height: tall }, stay]}>
      {header}
      {error ? <Text style={[styles.error, { color: look.danger }]} numberOfLines={2}>{error}</Text> : null}
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View key={`${stack.length}:${page.kind}`} entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
          {body}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  error: { textAlign: 'center', fontSize: 13, paddingHorizontal: 20, paddingBottom: 6 },
});
