// Adding food, in the app's sheet (nav.openSheet): search → amount → logged, with the scanner, your own food and a
// recipe as further pages. Pages slide in from the right and back on the sheet's spring; the sheet follows the finger.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { useSharedValue, withSpring, type EntryAnimationsValues, type ExitAnimationsValues } from 'react-native-reanimated';
import type { AnyRecord, FoodItem, FoodLog } from '../../../engine/model';
import { addOwnFood, addRecipe, changeItem, itemFood, itemFoods, logMeal, removeItem, savedItems } from '../../../food/items';
import { changeFood, logFoods, removeFoods, type LogItem, type Quantity } from '../../../food/log';
import { foodById, loggedName } from '../../../food/library';
import { preview, settingsOf, startQty, todayKey } from '../../../food/day';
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
  | { kind: 'amount'; food: Food; qty?: Quantity; meal?: string }
  | { kind: 'edit'; rec: FoodLog; food: Food; rebuilt: boolean }
  | { kind: 'scan'; pick?: boolean }
  | { kind: 'own'; name?: string; barcode?: string; item?: FoodItem; pick?: boolean }
  | { kind: 'recipe' }
  | { kind: 'pickSearch' }
  | { kind: 'pickAmount'; food: Food };

const TITLES: Record<Page['kind'], string> = {
  search: 'Add food', amount: 'How much', edit: 'Change', scan: 'Scan a barcode', own: 'Your own food', recipe: 'New recipe', pickSearch: 'Add an ingredient', pickAmount: 'How much',
};

/** A logged food back as the food it came from, to change its amount on the dial. `rebuilt` when it was worked out
 *  from the log itself (gone from the library, or changed since so the logged amount no longer fits it, like an own
 *  food switched from grams to millilitres): changeFood is then handed that food. */
function foodOfLog(rec: FoodLog, records: AnyRecord[]): { food: Food; rebuilt: boolean } | null {
  if (rec.foodRef) {
    const own = savedItems(records).find((i) => i.id === rec.foodRef);
    const f = own ? itemFood(own) : foodById(rec.foodRef);
    const q = f && qtyOfLog(rec, f);
    if (f && q && preview(f, q)) return { food: f, rebuilt: false };
  }
  // gone from the library (an old import, an AI estimate): its numbers per 100 from what was logged, when grams are known
  const amount = rec.grams ?? rec.ml;
  if (!amount) return null;
  const per100 = Object.fromEntries(Object.entries(rec.nutrients).map(([k, v]) => [k, Math.round(((v as number) * 100 / amount) * 10) / 10]));
  const food: Food = { id: rec.foodRef ?? `log:${rec.id}`, name: rec.name, source: rec.dataSource === 'off' ? 'product' : 'own', basis: rec.grams !== undefined ? 'g' : 'ml', per100, portions: [], ...(rec.estimated ? { estimated: true } : {}) };
  return { food, rebuilt: true };
}
/** What's on the dial for a logged food: grams as logged, or its portion; null when the food's own unit wasn't logged. */
function qtyOfLog(rec: FoodLog, food: Food): Quantity | null {
  const p = rec.portion;
  if (p.unit === 'g' || p.unit === 'ml') return { amount: p.amount, unit: p.unit };
  const match = food.portions.find((x) => (x.labelDa ?? x.label) === p.label || x.label === p.label);
  if (p.unit === 'portion' && match) return { amount: p.amount, unit: 'portion', portionId: match.id };
  // the amount in the food's own unit (an ml food's logged ml, never its grams labelled as ml)
  const amount = food.basis === 'ml' ? rec.ml : rec.grams;
  return amount && amount > 0 ? { amount, unit: food.basis } : null;
}

/** Where a food logged on another day is placed in time: the meal's usual hour that day. */
const MEAL_HOUR: Record<string, number> = { breakfast: 8, lunch: 12, snack: 15, dinner: 18 };

/** Open the add-food sheet: on a meal, on a day (today when none), at a page (search when none). */
export function openAddFood(o: { meal: string; day?: string; first?: Page }) {
  // tall: the whole height at once, and it stays put when the keyboard opens (the keyboard covers its lower part)
  openSheet((close) => <AddFood first={o.first ?? { kind: 'search' }} meal={o.meal} day={o.day} close={close} />, { tall: true });
}

/** Open a logged food to change it, from Food or from a day in Your log. */
export function openLoggedFood(rec: FoodLog, day: string, records: AnyRecord[]) {
  const found = foodOfLog(rec, records);
  if (found) openAddFood({ meal: rec.meal, day, first: { kind: 'edit', rec, ...found } });
  else said(`${loggedName(rec)} can't be changed here: it was logged without grams`);
}

/** A change was made: say it, with Undo when there is one (the app's note above the tab bar). */
export const said = (label: string, undo?: () => void, key?: string) => { toast(label, undo, 'Undo', { key }); if (undo) haptic.tap(); };

function AddFood({ first, meal, day, close }: { first: Page; meal: string; day?: string; close: () => void }) {
  const look = useFoodLook();
  const ink = look.ink;
  const { engine, records } = useFoodData();
  const onUndoable = said;
  // once it is closing nothing more is logged: two quick taps on Log are one food
  const shut = useRef(false);
  const onClose = useCallback(() => { shut.current = true; close(); }, [close]);
  const [stack, setStack] = useState<Page[]>([first]);
  // 0 for the first page: it comes up with the sheet and doesn't slide in from the side as well
  const dirSV = useSharedValue(0);
  const setDir = (d: 1 | -1) => { dirSV.value = d; };
  const [recipe, setRecipe] = useState<RecipeDraft>(emptyRecipe);
  const ctx = useSearchContext(records);
  const page = stack[stack.length - 1];
  const [error, setError] = useState('');
  // when a food is logged: now on today (by the day start in settings, so 02:00 with a 04:00 start is still
  // yesterday), else the meal's usual hour on the chosen day
  const dayStartHour = settingsOf(records)?.dayStartHour ?? 0;
  const when = useCallback(() => {
    const now = Date.now();
    if (!day || day === todayKey(now, tz(), records)) return { at: now, tz: tz(), dayStartHour };
    const [y, m, d] = day.split('-').map(Number);
    return { at: new Date(y, m - 1, d, Math.max(MEAL_HOUR[meal] ?? 12, dayStartHour)).getTime(), tz: tz(), dayStartHour };
  }, [day, meal, records, dayStartHour]);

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

  const done = (ok: boolean) => { if (ok) onClose(); else setError(lastError); };
  const log = (items: LogItem[]) => shut.current || done(run(engine, logFoods(items, when()), onUndoable));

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
    <SheetHeader title={TITLES[page.kind]} onClose={onClose} left={stack.length > 1 ? (
      <Press on="fixed" label="Back" onPress={back} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ink.track, alignItems: 'center', justifyContent: 'center' }}>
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
            onQuickLog={(usual) => {
              // your own food or recipe with its numbers as they are now (the usual row is built from the log)
              const f = itemFoods(records).find((x) => x.id === usual.id) ?? usual;
              if (!run(engine, logFoods([{ food: f, qty: startQty(f, records), meal }], when()), onUndoable)) setError(lastError);
            }}
            onLogWords={(items) => log(items.map((i) => ({ ...i, meal: i.meal ?? meal })))}
            onLogMeal={(m) => shut.current || done(run(engine, logMeal(m, { ...when(), meal }), onUndoable))}
            onScan={() => push({ kind: 'scan', pick })}
            onNewFood={(name) => push({ kind: 'own', pick, ...(name ? { name } : {}) })}
            onNewRecipe={() => push({ kind: 'recipe' })}
            onRemoveItem={(it) => run(engine, removeItem(it), onUndoable)} />
        );
      }
      case 'amount': {
        // your own food as it is now (it may have just been edited from this page)
        const food = page.food.source === 'own' ? itemFoods(records).find((f) => f.id === page.food.id) ?? page.food : page.food;
        // back from editing it: the amount and meal you had chosen, if the changed food can still measure that amount
        const initial = page.qty && preview(food, page.qty) ? page.qty : startQty(food, records);
        return <Amount food={food} initial={initial} meal={page.meal ?? meal} mode="log" look={look}
          onEdit={food.source === 'own' ? (q, m) => {
            const it = savedItems(records).find((i) => i.id === food.id);
            if (!it) return;
            setError(''); setDir(1);
            setStack((s) => [...s.slice(0, -1), { ...page, qty: q, meal: m }, { kind: 'own', item: it }]);
          } : undefined}
          onDone={(qty, m) => log([{ food, qty, meal: m }])} />;
      }
      case 'edit': {
        const initial = qtyOfLog(page.rec, page.food) ?? { amount: 100, unit: page.food.basis };
        return <Amount food={page.food} initial={initial} meal={page.rec.meal} mode="edit" look={look}
          onRemove={() => done(run(engine, removeFoods([page.rec]), onUndoable))}
          onDone={(qty, m) => {
            const sameQty = qty.amount === initial.amount && qty.unit === initial.unit && (qty.unit === 'portion' ? qty.portionId : '') === (initial.unit === 'portion' ? initial.portionId : '');
            if (sameQty && m === page.rec.meal) { onClose(); return; }
            // only the meal moved: the logged numbers stay exactly as they were
            if (sameQty) { done(run(engine, changeFood(page.rec, { meal: m }), onUndoable)); return; }
            // a food rebuilt from the log (an old import, an online product, an own food changed since) is passed in
            done(run(engine, changeFood(page.rec, { qty, meal: m, ...(page.rebuilt ? { food: page.food } : {}) }, { foods: itemFoods(records) }), onUndoable));
          }} />;
      }
      case 'scan':
        return <Scan look={look} own={itemFoods(records)} onFound={(f) => push(page.pick ? { kind: 'pickAmount', food: f } : { kind: 'amount', food: f })}
          onAddOwn={(code) => push({ kind: 'own', barcode: code, pick: page.pick })}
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
          if (f) { setDir(1); setStack((s) => [...s.slice(0, -1), page.pick ? { kind: 'pickAmount', food: f } : { kind: 'amount', food: f }]); } else back();
        }} />;
      case 'recipe':
        return <Recipe look={look} draft={recipe} setDraft={setRecipe} onAddIngredient={() => push({ kind: 'pickSearch' })} onSave={() => {
          const r = addRecipe(recipe.name, recipe.items, { servings: recipe.servings, ...(cookedGrams(recipe) ? { cookedGrams: cookedGrams(recipe) } : {}) });
          if ('error' in r) return r.error;
          // it must be loggable afterwards: an ingredient in ml without a known weight needs the cooked weight
          if (!itemFood((r.action.ops[0] as { record: FoodItem }).record)) return 'weigh the finished dish and type its cooked weight, so it can be logged';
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
    <View style={{ flex: 1 }}>
      {header}
      {error ? <Text style={[styles.error, { color: look.danger }]} numberOfLines={2}>{error}</Text> : null}
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View key={`${stack.length}:${page.kind}`} entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
          {body}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  error: { textAlign: 'center', fontSize: 13, paddingHorizontal: 20, paddingBottom: 6 },
});
