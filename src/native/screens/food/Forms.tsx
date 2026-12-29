// Your own food (from the pack's label) and a recipe (ingredients, servings, cooked weight). Both save as one action
// with Undo. Numbers take a comma or a point ("4,5").
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import type { FoodItem, Nutrients } from '../../../engine/model';
import type { LogItem } from '../../../food/log';
import type { OwnFoodInput } from '../../../food/items';
import { preview } from '../../../food/day';
import { foodName, portionName } from '../../../food/library';
import { APP_LANG } from '../../lang';
import { springs } from '../../../motion/tokens';
import { Press } from '../../ui/Press';
import { Button, Chip, SwipeRow } from './parts';
import { F, type FoodLook } from './look';
import { Scrolls } from '../../ui/scroll';

const num = (s: string) => { const v = Number(s.replace(',', '.').trim()); return s.trim() && Number.isFinite(v) ? v : undefined; };
const txt = (v: number | undefined) => (v === undefined ? '' : String(v));

function Field({ label, value, onChange, look, numeric, placeholder, autoFocus }: {
  label: string; value: string; onChange: (s: string) => void; look: FoodLook; numeric?: boolean; placeholder?: string; autoFocus?: boolean;
}) {
  const ink = look.ink;
  return (
    <View style={[styles.field, { borderColor: ink.track }]}>
      <Text style={[styles.label, { color: ink.soft }]}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType={numeric ? 'decimal-pad' : 'default'} autoFocus={autoFocus}
        placeholder={placeholder} placeholderTextColor={ink.track} style={[styles.input, { color: ink.ink }]} />
    </View>
  );
}

export interface OwnDraft { name: string; brand: string; basis: 'g' | 'ml'; n: Record<'kcal' | 'protein' | 'carbs' | 'fat' | 'sugar' | 'fibre', string>; portion: { label: string; amount: string }; code: string }

export function OwnFood({ look, initial, draft, name: firstName, barcode: firstCode, onDraft, onSave }: {
  look: FoodLook; initial?: FoodItem; name?: string; barcode?: string;
  /** a new one that wasn't finished last time; not when they came with another name or barcode */
  draft?: OwnDraft; onDraft?: (d: OwnDraft | undefined) => void;
  /** returns an error to show, or nothing when saved */
  onSave: (input: OwnFoodInput) => string | void;
}) {
  const ink = look.ink;
  const p = initial?.per100 ?? {}, was = !initial && draft && (!firstName || firstName === draft.name) && (!firstCode || firstCode === draft.code) ? draft : undefined;
  const [name, setName] = useState(was?.name ?? initial?.name ?? firstName ?? '');
  const [brand, setBrand] = useState(was?.brand ?? initial?.brand ?? '');
  const [basis, setBasis] = useState<'g' | 'ml'>(was?.basis ?? initial?.basis ?? 'g');
  const [n, setN] = useState(was?.n ?? { kcal: txt(p.kcal), protein: txt(p.protein), carbs: txt(p.carbs), fat: txt(p.fat), sugar: txt(p.sugar), fibre: txt(p.fibre) });
  const [portion, setPortion] = useState(was?.portion ?? { label: initial?.portions?.[0]?.label ?? '', amount: txt(initial?.portions?.[0]?.amount) });
  const [code, setCode] = useState(was?.code ?? initial?.barcode ?? firstCode ?? '');
  // only what they typed is a draft: opening the page and leaving it again keeps the older one
  const typed = [brand, ...Object.values(n), portion.label, portion.amount].some((s) => s.trim());
  const all: OwnDraft = { name, brand, basis, n, portion, code }, begun = !initial && (typed || name.trim() !== (firstName ?? '') || code.trim() !== (firstCode ?? ''));
  const kept = useRef(!!was);
  useEffect(() => { if (initial || !(typed || kept.current)) return; kept.current = true; onDraft?.(begun ? all : undefined); }, [name, brand, basis, n, portion, code]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Start over" empties every field at once, and its Undo fills them again
  const [gone, setGone] = useState<OwnDraft | null>(null);
  const fill = (d: OwnDraft) => { setName(d.name); setBrand(d.brand); setBasis(d.basis); setN(d.n); setPortion(d.portion); setCode(d.code); setError(''); };
  const startOver = () => { setGone(all); fill({ name: firstName ?? '', brand: '', basis: 'g', n: { kcal: '', protein: '', carbs: '', fat: '', sugar: '', fibre: '' }, portion: { label: '', amount: '' }, code: firstCode ?? '' }); };
  const [error, setError] = useState('');
  const set = (k: keyof typeof n) => (s: string) => setN((x) => ({ ...x, [k]: s }));

  const save = () => {
    // what the form doesn't show (saturated fat, salt, more portions) is kept as it was
    const per100: Nutrients = { ...p };
    for (const [k, s] of Object.entries(n) as [keyof Nutrients, string][]) { const v = num(s); if (v !== undefined) per100[k] = v; else delete per100[k]; }
    const amount = num(portion.amount);
    const portions = [...(portion.label.trim() && amount ? [{ label: portion.label, amount }] : []), ...(initial?.portions?.slice(1) ?? [])];
    // a change sends every field, empty ones too, so a cleared brand, barcode or portion is really removed
    const err = onSave(initial
      ? { name, basis, per100, brand, barcode: code, portions }
      : { name, basis, per100, ...(brand.trim() ? { brand } : {}), ...(code.trim() ? { barcode: code } : {}), ...(portions.length ? { portions } : {}) });
    if (err) setError(err.charAt(0).toUpperCase() + err.slice(1) + '.');
  };

  return (
    <Scrolls>{(moves) => <KeyboardAwareScrollView {...moves} bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Field label="Name" value={name} onChange={setName} look={look} autoFocus={!name} placeholder="Protein bar" />
      <Field label="Brand (optional)" value={brand} onChange={setBrand} look={look} />
      <View style={styles.chips}>
        <Chip label="Per 100 g" on={basis === 'g'} onPress={() => setBasis('g')} ink={ink} />
        <Chip label="Per 100 ml" on={basis === 'ml'} onPress={() => setBasis('ml')} ink={ink} />
      </View>
      <View style={styles.grid}>
        <View style={styles.cell}><Field label="kcal" value={n.kcal} onChange={set('kcal')} look={look} numeric /></View>
        <View style={styles.cell}><Field label="Protein g" value={n.protein} onChange={set('protein')} look={look} numeric /></View>
        <View style={styles.cell}><Field label="Carbs g" value={n.carbs} onChange={set('carbs')} look={look} numeric /></View>
        <View style={styles.cell}><Field label="Fat g" value={n.fat} onChange={set('fat')} look={look} numeric /></View>
        <View style={styles.cell}><Field label="Sugar g" value={n.sugar} onChange={set('sugar')} look={look} numeric /></View>
        <View style={styles.cell}><Field label="Fibre g" value={n.fibre} onChange={set('fibre')} look={look} numeric /></View>
      </View>
      <View style={styles.grid}>
        <View style={[styles.cell, { flexBasis: '60%' }]}><Field label="A portion (optional)" value={portion.label} onChange={(s) => setPortion((x) => ({ ...x, label: s }))} look={look} placeholder="1 bar" /></View>
        <View style={[styles.cell, { flexBasis: '34%' }]}><Field label={basis} value={portion.amount} onChange={(s) => setPortion((x) => ({ ...x, amount: s }))} look={look} numeric placeholder="55" /></View>
      </View>
      <Field label="Barcode (optional)" value={code} onChange={setCode} look={look} numeric />
      {error ? <Animated.Text entering={FadeIn.duration(160)} style={[styles.error, { color: look.danger }]}>{error}</Animated.Text> : null}
      <Button ink={ink} label={initial ? 'Save changes' : 'Save food'} onPress={save} style={{ marginTop: 18 }} />
      {/* an unfinished one is still here the next time, so there is a way to be rid of it */}
      {begun ? <StartOver look={look} onPress={startOver} /> : gone ? <Removed what="all of it" look={look} onUndo={() => { fill(gone); setGone(null); }} /> : null}
    </KeyboardAwareScrollView>}</Scrolls>
  );
}

const StartOver = ({ look, onPress }: { look: FoodLook; onPress: () => void }) => <Button ink={{ ...look.ink, button: 'transparent', buttonInk: look.danger }} label="Start over" onPress={onPress} style={{ marginTop: 4 }} />;

/** What was just taken away, with its Undo, where it stood. */
function Removed({ what, look, onUndo }: { what: string; look: FoodLook; onUndo: () => void }) {
  const ink = look.ink;
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} layout={LinearTransition.springify().stiffness(springs.calm.stiffness).damping(springs.calm.damping)} style={styles.gone}>
      <Text numberOfLines={1} style={[styles.ingSub, { flex: 1, marginTop: 0, color: ink.soft }]}>Removed {what}</Text>
      <Press label={`Undo, bring back ${what}`} onPress={onUndo} style={styles.back}>
        <Text style={[styles.ghostText, { color: ink.ink }]}>Undo</Text>
      </Press>
    </Animated.View>
  );
}

export interface RecipeDraft { name: string; items: LogItem[]; servings: number; cooked: string }
/** Each ingredient has a key of its own: by its place, the one under a removed one took over its row, swiped off the screen. */
const keys = new WeakMap<LogItem, number>();
let lastKey = 0;
const keyOf = (it: LogItem) => { const had = keys.get(it) ?? ++lastKey; keys.set(it, had); return had; };
export const emptyRecipe = (): RecipeDraft => ({ name: '', items: [], servings: 1, cooked: '' });

export function Recipe({ look, draft, setDraft, onAddIngredient, onSave }: {
  look: FoodLook; draft: RecipeDraft; setDraft: (f: (d: RecipeDraft) => RecipeDraft) => void;
  onAddIngredient: () => void; onSave: () => string | void;
}) {
  const ink = look.ink;
  const [error, setError] = useState('');
  // the last one swiped away, and where it stood: brought back it is the same one in the same place
  const [gone, setGone] = useState<{ it: LogItem; at: number } | { all: RecipeDraft } | null>(null);
  const goneName = gone && ('it' in gone ? foodName(gone.it.food, APP_LANG) : 'all of it');
  const total = draft.items.reduce((s, it) => s + (preview(it.food, it.qty)?.nutrients.kcal ?? 0), 0);
  return (
    <Scrolls>{(moves) => <KeyboardAwareScrollView {...moves} bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Field label="Name" value={draft.name} onChange={(s) => setDraft((d) => ({ ...d, name: s }))} look={look} placeholder="Chili con carne" />
      <Text style={[styles.section, { color: ink.soft }]}>Ingredients{draft.items.length ? ` · ${Math.round(total)} kcal in all` : ''}</Text>
      {draft.items.map((it, i) => {
        const pv = preview(it.food, it.qty);
        return (
          <Animated.View key={keyOf(it)} layout={LinearTransition.springify().stiffness(springs.calm.stiffness).damping(springs.calm.damping)} exiting={FadeOut.duration(160)}>
            <SwipeRow label={foodName(it.food, APP_LANG)} danger={look.danger} onPress={() => {}} onRemove={() => { setGone({ it, at: i }); setDraft((d) => ({ ...d, items: d.items.filter((x) => x !== it) })); }}>
              <View style={styles.ing}>
                <Text numberOfLines={1} style={[styles.ingName, { color: ink.ink }]}>{foodName(it.food, APP_LANG)}</Text>
                <Text style={[styles.ingSub, { color: ink.soft }]}>{qtyLabel(it)} · {pv?.nutrients.kcal !== undefined ? `${Math.round(pv.nutrients.kcal)} kcal` : '?'}</Text>
              </View>
            </SwipeRow>
          </Animated.View>
        );
      })}
      {gone ? (
        <Removed what={goneName!} look={look} onUndo={() => { setGone(null); setDraft((d) => ('all' in gone ? gone.all : d.items.includes(gone.it) ? d : { ...d, items: [...d.items.slice(0, gone.at), gone.it, ...d.items.slice(gone.at)] })); }} />
      ) : null}
      <Press label="Add an ingredient" onPress={onAddIngredient} style={[styles.ghost, { borderColor: ink.track }]}>
        <Text style={[styles.ghostText, { color: ink.ink }]}>+ Add an ingredient</Text>
      </Press>
      <Text style={[styles.section, { color: ink.soft }]}>Makes</Text>
      <View style={styles.chips}>
        {[1, 2, 3, 4, 5, 6, 8].map((s) => <Chip key={s} label={s === 1 ? '1 serving' : `${s}`} on={draft.servings === s} onPress={() => setDraft((d) => ({ ...d, servings: s }))} ink={ink} />)}
      </View>
      <Field label="Cooked weight in grams (optional, makes it exact)" value={draft.cooked} onChange={(s) => setDraft((d) => ({ ...d, cooked: s }))} look={look} numeric />
      {error ? <Text style={[styles.error, { color: look.danger }]}>{error}</Text> : null}
      <Button ink={ink} label="Save recipe" onPress={() => { const e = onSave(); if (e) setError(e.charAt(0).toUpperCase() + e.slice(1) + '.'); }} style={{ marginTop: 18 }} />
      {/* an unfinished one is still here the next time, so there is a way to be rid of it */}
      {draft.items.length > 1 ? <StartOver look={look} onPress={() => { setGone({ all: draft }); setDraft(emptyRecipe); }} /> : null}
    </KeyboardAwareScrollView>}</Scrolls>
  );
}
export const cookedGrams = (d: RecipeDraft) => num(d.cooked);

function qtyLabel(it: LogItem) {
  const q = it.qty;
  if (q.unit !== 'portion') return `${q.amount} ${q.unit}`;
  const p = it.food.portions.find((x) => x.id === q.portionId);
  return `${q.amount} × ${p ? portionName(p, APP_LANG) : 'portion'}`;
}

const styles = StyleSheet.create({
  field: { borderBottomWidth: 1, paddingTop: 12, paddingBottom: 6 },
  label: { fontFamily: F.regular, fontSize: 12 },
  input: { fontFamily: F.regular, fontSize: 18, padding: 0, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  cell: { flexBasis: '47%' },
  section: { fontFamily: F.medium, fontSize: 13, letterSpacing: 0.3, marginTop: 22, marginBottom: 4 },
  ing: { paddingVertical: 10 },
  gone: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  back: { minHeight: 48, paddingLeft: 20, justifyContent: 'center' },
  ingName: { fontFamily: F.medium, fontSize: 16 },
  ingSub: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  ghost: { height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  ghostText: { fontFamily: F.medium, fontSize: 15 },
  error: { fontFamily: F.regular, fontSize: 14, marginTop: 12 },
});
