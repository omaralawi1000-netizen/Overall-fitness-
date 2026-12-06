// Adding food, in one sheet: search → amount → logged, with the scanner, your own food and a recipe as further pages.
// Pages slide in from the right and back out on the same spring as the sheet; the sheet itself follows the finger.
import { useCallback, useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import type { Engine } from '../../../engine/engine';
import type { AnyRecord, FoodItem, FoodLog } from '../../../engine/model';
import { addOwnFood, addRecipe, changeItem, itemFood, itemFoods, logMeal, removeItem, savedItems } from '../../../food/items';
import { changeFood, logFoods, removeFoods, type LogItem, type Quantity } from '../../../food/log';
import { foodById } from '../../../food/library';
import { startQty } from '../../../food/day';
import type { Food } from '../../../food/types';
import { springs } from '../../../motion/tokens';
import { Press } from '../../ui/Press';
import { Amount } from './Amount';
import { cookedGrams, emptyRecipe, OwnFood, Recipe, type RecipeDraft } from './Forms';
import { lastError, run, useSearchContext } from './data';
import { Scan } from './Scan';
import { Search } from './Search';
import { Sheet } from './parts';
import { F, type FoodLook } from './look';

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

export function AddFood({ open, first, onClose, look, engine, records, meal, when, onUndoable }: {
  open: boolean; first: Page; onClose: () => void; look: FoodLook; engine: Engine | null; records: AnyRecord[];
  meal: string; when: () => { at: number; tz: string };
  onUndoable: (label: string, undo?: () => void) => void;
}) {
  const ink = look.ink;
  const [stack, setStack] = useState<Page[]>([first]);
  const [dir, setDir] = useState<1 | -1>(1);
  const [recipe, setRecipe] = useState<RecipeDraft>(emptyRecipe);
  const ctx = useSearchContext(records);
  const page = stack[stack.length - 1];

  // a fresh start each time it opens
  const [opened, setOpened] = useState(open);
  if (open !== opened) { setOpened(open); if (open) { setStack([first]); setDir(1); setRecipe(emptyRecipe()); } }

  const push = (p: Page) => { setError(''); setDir(1); setStack((s) => [...s, p]); };
  const back = useCallback(() => { setError(''); if (stack.length > 1) { setDir(-1); setStack((s) => s.slice(0, -1)); } else onClose(); }, [stack.length, onClose]);
  /** back to a page of this kind, dropping everything above it */
  const backTo = (kind: Page['kind']) => { setDir(-1); setStack((s) => { const i = s.map((p) => p.kind).lastIndexOf(kind); return i >= 0 ? s.slice(0, i + 1) : s; }); };

  const [error, setError] = useState('');
  const done = (ok: boolean) => { if (ok) onClose(); else setError(lastError); };
  const log = (items: LogItem[]) => done(run(engine, logFoods(items, when()), onUndoable));

  const enter = useMemo(() => (dir > 0 ? SlideInRight : SlideInLeft).springify().stiffness(springs.sheet.stiffness).damping(springs.sheet.damping).mass(1), [dir]);
  const exit = useMemo(() => (dir > 0 ? SlideOutLeft : SlideOutRight).springify().stiffness(springs.sheet.stiffness).damping(springs.sheet.damping).mass(1), [dir]);

  const header = (
    <View style={styles.header}>
      <Press label={stack.length > 1 ? 'Back' : 'Close'} onPress={back} style={styles.headBtn}>
        <Text style={[styles.headBtnText, { color: ink.ink }]}>{stack.length > 1 ? '‹' : '×'}</Text>
      </Press>
      <Text style={[styles.title, { color: ink.ink }]}>{TITLES[page.kind]}</Text>
      <View style={styles.headBtn} />
      {error ? <Text style={[styles.error, { color: look.danger }]} numberOfLines={2}>{error}</Text> : null}
    </View>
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
    <Sheet visible={open} onClose={onClose} onBack={back} header={header} look={look}>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View key={`${stack.length}:${page.kind}`} entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
          {body}
        </Animated.View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 48 },
  headBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headBtnText: { fontFamily: F.light, fontSize: 30, lineHeight: 34 },
  error: { position: 'absolute', left: 56, right: 56, top: 40, textAlign: 'center', fontFamily: F.regular, fontSize: 13 },
  title: { flex: 1, textAlign: 'center', fontFamily: F.semibold, fontSize: 17 },
});
