// Adding food, in the app's sheet (nav.openSheet): search → amount → logged, with the scanner, your own food and a
// recipe as further pages. Pages slide in from the right and back on the sheet's spring; the sheet follows the finger.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { useSharedValue, withSpring, type EntryAnimationsValues, type ExitAnimationsValues } from 'react-native-reanimated';
import type { AnyRecord, FoodItem, FoodLog } from '../../../engine/model';
import { addOwnFood, addRecipe, changeItem, itemFood, itemFoods, logMeal, removeItem, savedItems } from '../../../food/items';
import { changeFood, logFoods, removeFoods, type LogItem, type Quantity } from '../../../food/log';
import { loggedName } from '../../../food/library';
import { mealName, preview, settingsOf, startQty, todayKey } from '../../../food/day';
import { keyOf } from '../../../food/recent';
import { allowAgain, eatenFoods, lessonsIn, lineAmount, lineOf, linesOf, logAgain, refuse, saidNoTo, slotOf, threeFor, without, type Line, type UsualMeal } from '../../../home/usual';
import { foodOfLog, qtyOfLog, whenEaten } from '../../../food/again';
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
import { Search, type Left } from './Search';
import { ReadyMeal } from './ReadyMeal';
import { drafts, keep } from './drafts';
import { useFoodLook } from './look';

export type Page =
  | { kind: 'search' }
  | { kind: 'amount'; food: Food; qty?: Quantity; meal?: string }
  | { kind: 'edit'; rec: FoodLog; food: Food; rebuilt: boolean }
  | { kind: 'meal'; m: UsualMeal }
  | { kind: 'mealAmount'; rec: FoodLog; food: Food; rebuilt: boolean }
  | { kind: 'scan'; pick?: boolean }
  | { kind: 'own'; name?: string; barcode?: string; item?: FoodItem; pick?: boolean }
  | { kind: 'recipe' }
  | { kind: 'pickSearch' }
  | { kind: 'pickAmount'; food: Food };

const TITLES: Record<Page['kind'], string> = {
  search: 'Add food', amount: 'How much', edit: 'Change', meal: '', mealAmount: 'How much', scan: 'Scan a barcode', own: 'Your own food', recipe: 'New recipe', pickSearch: 'Add an ingredient', pickAmount: 'How much',
};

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
  const [recipe, setRecipe] = useState<RecipeDraft>(() => drafts().recipe ?? emptyRecipe());
  useEffect(() => { if (recipe !== drafts().recipe) keep({ recipe }); }, [recipe]);
  const ctx = useSearchContext(records, meal);
  const page = stack[stack.length - 1], forMeal = stack.some((p) => p.kind === 'meal');
  const [error, setError] = useState('');
  const when = useCallback((into = meal) => whenEaten(into, day, records, Date.now(), tz()), [day, meal, records]);

  // up to three whole meals to pick from. They stay as they are while the sheet is open, whatever is logged meanwhile: a row
  // that goes moves the others under the finger. Only their own no takes one out, and its Undo brings it back
  const into = day ?? todayKey(Date.now(), tz(), records), dayStart = settingsOf(records)?.dayStartHour ?? 0, nos = lessonsIn(records).length;
  const three = useMemo(() => (engine ? threeFor(records, into, meal, tz(), dayStart) : []), [engine, nos]); // eslint-disable-line react-hooks/exhaustive-deps
  const refused = useMemo(() => saidNoTo(records, into, meal, dayStart), [nos, into, meal]); // eslint-disable-line react-hooks/exhaustive-deps
  // how each search was left (its tab, its words, what was found online): Back from a page above it comes back to the same
  const left = useRef(new WeakMap<Page, Left>()).current;
  // the one that is open, as it would be logged: kept here, so it is still there after a page above it
  const [ready, setReady] = useState<{ mine: Line[]; also: Line[] }>({ mine: [], also: [] });
  const openMeal = (m: UsualMeal) => {
    // a part of it they added with a + meanwhile isn't offered twice
    const rest = m.slot === 'snack' ? m : without(m, eatenFoods(records, dayStart).filter((f) => f.day === into && slotOf(f.food) === m.slot).map((f) => f.food));
    if (!rest) { setError('You have logged all of it already.'); return; }
    setReady(linesOf(rest, records, into, dayStart));
    push({ kind: 'meal', m: rest });
  };
  /** A line of it changed; `f` gives the new one. */
  const line = (id: string, f: (l: Line) => Line) => setReady((r) => { const on = (ls: Line[]) => ls.map((l) => (l.food.id === id ? f(l) : l)); return { mine: on(r.mine), also: on(r.also) }; });
  const putIn = (food: FoodLog) => { const was = [...ready.mine, ...ready.also].find((l) => keyOf(l.food) === keyOf(food)); if (was) line(was.food.id, () => ({ food: { ...food, id: was.food.id }, on: true })); else setReady((r) => ({ ...r, mine: [...r.mine, { food, on: true }] })); };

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
  const log = (items: LogItem[]) => shut.current || done(run(engine, logFoods(items, when(items[0]?.meal)), onUndoable));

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
    <SheetHeader title={page.kind === 'meal' ? mealName(page.m.slot) : forMeal && page.kind === 'pickSearch' ? 'Add another food' : TITLES[page.kind]} onClose={onClose} left={stack.length > 1 ? (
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
          <Search look={look} records={records} ctx={ctx} pickOnly={pick ? (forMeal ? 'a food' : 'an ingredient') : undefined}
            three={pick ? undefined : { meals: three, onOpen: openMeal, refused, onAgain: (no) => { if (!run(engine, allowAgain(no, records), onUndoable)) setError(lastError); } }}
            was={left.get(page)} onLeft={(l) => left.set(page, l)}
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
      case 'meal':
        return <ReadyMeal m={page.m} {...ready} today={todayKey(Date.now(), tz(), records)} look={look}
          onToggle={(f) => line(f.id, (l) => ({ ...l, on: !l.on }))}
          // one that was logged without grams has no other amount to give it: its row is its tick
          onAmount={(f) => { const found = foodOfLog(f, records); if (found) push({ kind: 'mealAmount', rec: f, ...found }); else line(f.id, (l) => ({ ...l, on: !l.on })); }}
          onAdd={() => push({ kind: 'pickSearch' })}
          onLog={() => { if (!shut.current) done(run(engine, logAgain([...ready.mine, ...ready.also].filter((l) => l.on).map((l) => l.food), { day: into, meal }, when(), 'three', page.m.refs), onUndoable)); }}
          onNo={(no) => { if (run(engine, refuse(page.m, no), onUndoable)) back(); else setError(lastError); }} />;
      case 'mealAmount':
        return <Amount food={page.food} initial={qtyOfLog(page.rec, page.food) ?? { amount: 100, unit: page.food.basis }} meal={meal} mode="pick" pickLabel="Done" look={look}
          onDone={(qty) => {
            const food = lineAmount(page.rec, qty, { foods: itemFoods(records), ...(page.rebuilt ? { food: page.food } : {}) });
            if ('error' in food) { setError(`${food.error}.`); return; }
            line(page.rec.id, () => ({ food, on: true })); back();
          }} />;
      case 'scan':
        return <Scan look={look} own={itemFoods(records)} onFound={(f) => push(page.pick ? { kind: 'pickAmount', food: f } : { kind: 'amount', food: f })}
          onAddOwn={(code) => push({ kind: 'own', barcode: code, pick: page.pick })}
          onSettings={() => { void Linking.openSettings(); }} />;
      case 'own':
        return <OwnFood look={look} draft={drafts().own} onDraft={(own) => keep({ own })} initial={page.item} name={page.name} barcode={page.barcode} onSave={(input) => {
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
          keep({ own: undefined });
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
        return <Amount food={page.food} initial={startQty(page.food, records)} meal={meal} mode="pick" pickLabel={forMeal ? 'Add to the meal' : undefined} look={look}
          onDone={(qty) => {
            if (forMeal) { const food = lineOf({ food: page.food, qty, meal }, when()); if ('error' in food) setError(`${food.error}.`); else { putIn(food); backTo('meal'); } return; }
            setRecipe((d) => ({ ...d, items: [...d.items, { food: page.food, qty }] })); backTo('recipe');
          }} />;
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
