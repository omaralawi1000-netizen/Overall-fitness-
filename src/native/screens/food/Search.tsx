// Finding a food: type a name or brand (offline, instant), say several at once ("200 g skyr og to æg"), scan a
// barcode, or pick from your usual foods, your own foods and recipes, and your saved meals. Nothing logs by itself
// except the "+" on a usual food, which logs the amount you had last time (one Undo). Up to three whole meals stand on top; a
// tap opens one, ready to log (docs/learning.md).
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import type { AnyRecord, FoodItem, Lesson } from '../../../engine/model';
import { itemFood, savedItems, recipeNumbers } from '../../../food/items';
import { lentSlice, readFood, readyItems, type FoodPick, type LogItem } from '../../../food/log';
import { searchOnline } from '../../../food/online';
import { searchFoods, withoutAmount } from '../../../food/search';
import type { Usual } from '../../../food/recent';
import { quantityLabel, sourceBadge, startQty } from '../../../food/day';
import { foodName } from '../../../food/library';
import type { Food } from '../../../food/types';
import { APP_LANG } from '../../lang';
import { countOf } from '../../../engine/units';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Button, Chip } from './parts';
import { F, type FoodLook } from './look';
import { Scrolls } from '../../ui/scroll';
import { mealName, type UsualMeal } from '../../../home/usual';
import { mealLine } from './ReadyMeal';

type Tab = 'usual' | 'mine' | 'meals';
type Online = { state: 'idle' | 'busy' | 'done'; foods: Food[]; note?: string };

/** How a search was left, for when Back returns to it. */
export interface Left { q: string; tab: Tab; online: Online }

export interface SearchCtx { usual: Usual[]; boost: (f: Food) => number; extra: Food[] }

export function Search({ look, records, ctx, three, was, onLeft, pickOnly, onPick, onQuickLog, onLogWords, onLogMeal, onScan, onNewFood, onNewRecipe, onRemoveItem }: {
  look: FoodLook; records: AnyRecord[]; ctx: SearchCtx;
  /** whole meals to pick from, on top of the usual foods: a tap opens one, ready to log */
  three?: Offers;
  was?: Left; onLeft: (l: Left) => void;
  /** picking an ingredient for a recipe or a food for a meal: no meals, no quick log, no words */
  pickOnly?: 'an ingredient' | 'a food';
  onPick: (f: Food) => void; onQuickLog: (f: Food) => void; onLogWords: (items: LogItem[]) => void; onLogMeal: (m: FoodItem) => void;
  onScan: () => void; onNewFood: (name?: string) => void; onNewRecipe: () => void; onRemoveItem: (it: FoodItem) => void;
}) {
  const ink = look.ink;
  const [q, type] = useState(was?.q ?? '');
  const [tab, setTab] = useState<Tab>(was?.tab ?? 'usual');
  const [online, setOnline] = useState<Online>(was?.online ?? { state: 'idle', foods: [] });
  const abort = useRef<AbortController | null>(null);
  // other words: what was found online for the old ones goes
  const setQ = (s: string) => { type(s); abort.current?.abort(); setOnline({ state: 'idle', foods: [] }); };
  useEffect(() => { onLeft({ q, tab, online: online.state === 'busy' ? { state: 'idle', foods: [] } : online }); }, [q, tab, online]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => abort.current?.abort(), []);

  const query = q.trim();
  // several foods or an amount in what was typed: read it as words and offer to log them together
  const words = useMemo(() => (!pickOnly && /\d|\b(og|and|to|tre|two|three|en|et|a|an)\b|,/i.test(query) ? heard(query, ctx) : null), [query, ctx, pickOnly]);
  const ready = words ? readyItems(words) : [];
  const showWords = !!words && words.picks.length > 0 && (words.picks.length + words.unread.length > 1 || words.picks.some((p) => p.qty || p.problem === 'needsGrams'));
  // the list looks for the food, not for its amount: "200 g skyr" also found a gin and a salmon called "200 G"
  const name = withoutAmount(query);
  const hits = useMemo(() => (name ? searchFoods(name, { boost: ctx.boost, extra: ctx.extra, limit: 40 }).map((h) => h.food) : []), [name, ctx]);

  const lookOnline = () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setOnline({ state: 'busy', foods: [] });
    void searchOnline(name, { fetch, signal: ctl.signal }).then((r) => {
      if (ctl.signal.aborted) return;
      const note = r.status === 'offline' ? 'No internet right now.' : r.status === 'busy' ? 'Open Food Facts is busy. Try again in a minute.'
        : r.status === 'failed' ? 'That didn\'t work. Try again.' : r.foods.length ? undefined : 'Nothing found online either.';
      setOnline({ state: 'done', foods: r.foods, ...(note ? { note } : {}) });
    });
  };

  const usualIds = useMemo(() => new Set(ctx.usual.map((u) => u.food.id)), [ctx.usual]);
  const mine = useMemo(() => savedItems(records).filter((it) => it.type !== 'meal'), [records]);
  const meals = useMemo(() => savedItems(records, 'meal'), [records]);

  type Item = { key: string; kind: 'food'; food: Food; usual: boolean } | { key: string; kind: 'item'; item: FoodItem };
  // several foods read from words: the card is the answer, a search for the whole sentence is only noise
  const several = showWords && words!.picks.length + words!.unread.length > 1;
  const data: Item[] = several ? [] : query
    ? [...hits, ...online.foods.filter((f) => !hits.some((h) => h.id === f.id))].map((food) => ({ key: food.id, kind: 'food' as const, food, usual: usualIds.has(food.id) }))
    : tab === 'usual' ? ctx.usual.slice(0, 40).map((u) => ({ key: u.food.id, kind: 'food' as const, food: u.food, usual: true }))
      : tab === 'mine' ? mine.map((item) => ({ key: item.id, kind: 'item' as const, item }))
        : meals.map((item) => ({ key: item.id, kind: 'item' as const, item }));

  const empty = query ? null : tab === 'usual' ? 'Foods you log show up here, so the next time is one tap.'
    : tab === 'mine' ? 'Foods you add and recipes you save live here.' : 'Save a meal you often eat from its menu on the food page, then log it in one go.';

  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.field, { backgroundColor: ink.track }]}>
        <TextInput value={q} onChangeText={setQ} autoFocus={!was} placeholder={pickOnly ? `Find ${pickOnly}` : 'Search, or say "200 g skyr"'}
          placeholderTextColor={ink.soft} style={[styles.input, { color: ink.ink }]} returnKeyType="search" autoCorrect={false} />
        {q ? (
          <Press on="fixed" label="Clear" onPress={() => setQ('')} style={styles.fieldBtn}><Text style={[styles.fieldBtnText, { color: ink.soft }]}>×</Text></Press>
        ) : null}
        <Press on="fixed" label="Scan a barcode" onPress={onScan} style={styles.fieldBtn}><ScanMark color={ink.ink} /></Press>
      </View>

      {!query && (
        <View style={styles.tabs}>
          <Chip label="Usual" on={tab === 'usual'} onPress={() => setTab('usual')} ink={ink} />
          <Chip label="Mine" on={tab === 'mine'} onPress={() => setTab('mine')} ink={ink} />
          {!pickOnly && <Chip label="Meals" on={tab === 'meals'} onPress={() => setTab('meals')} ink={ink} />}
        </View>
      )}

      <Scrolls>{(moves) => <FlatList {...moves}
        data={data}
        keyExtractor={(i) => i.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 120 }}
        ListHeaderComponent={showWords ? <Words picks={words!.picks} unread={words!.unread} ready={ready} look={look} onLog={() => onLogWords(ready)} onPick={onPick} onLookFor={setQ} />
          : !query && tab === 'usual' && three?.meals.length ? <Three meals={three.meals} onOpen={three.onOpen} look={look} /> : undefined}
        ListEmptyComponent={empty ? <Text style={[styles.empty, { color: ink.soft }]}>{empty}</Text> : undefined}
        renderItem={({ item }) => item.kind === 'food'
          ? <FoodRow food={item.food} look={look} onPress={() => onPick(item.food)} onAdd={item.usual && !pickOnly ? () => onQuickLog(item.food) : undefined} records={records} />
          : <ItemRow item={item.item} look={look} onPress={() => {
            if (item.item.type === 'meal') onLogMeal(item.item);
            else { const f = itemFood(item.item); if (f) onPick(f); }
          }} onLongPress={() => onRemoveItem(item.item)} />}
        ListFooterComponent={
          several ? undefined : query ? (
            <View style={{ paddingHorizontal: 8, paddingTop: 8 }}>
              {online.state === 'idle' && query.length >= 3 && !several && (
                <Press label="Look online" onPress={lookOnline} style={[styles.ghost, { borderColor: ink.track }]}>
                  <Text style={[styles.ghostText, { color: ink.ink }]}>{hits.length ? 'Not here? Look on Open Food Facts' : 'Look on Open Food Facts'}</Text>
                </Press>
              )}
              {online.state === 'busy' && <Text style={[styles.empty, { color: ink.soft }]}>Looking online…</Text>}
              {online.note ? <Text style={[styles.empty, { color: ink.soft }]}>{online.note}</Text> : null}
              <Press label="Add it as your own food" onPress={() => onNewFood(name)} style={[styles.ghost, { borderColor: ink.track }]}>
                <Text style={[styles.ghostText, { color: ink.ink }]}>Add “{name}” as your own food</Text>
              </Press>
            </View>
          ) : tab === 'mine' ? (
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingTop: 12 }}>
              <Press label="New food" onPress={() => onNewFood()} style={[styles.ghost, { flex: 1, borderColor: ink.track }]}><Text style={[styles.ghostText, { color: ink.ink }]}>New food</Text></Press>
              {!pickOnly && <Press label="New recipe" onPress={onNewRecipe} style={[styles.ghost, { flex: 1, borderColor: ink.track }]}><Text style={[styles.ghostText, { color: ink.ink }]}>New recipe</Text></Press>}
            </View>
          ) : tab === 'usual' && three?.refused.length ? <Refused refused={three.refused} onAgain={three.onAgain} look={look} /> : undefined
        }
      />}</Scrolls>
    </View>
  );
}

/** Whole meals to pick from, and the ones they said no to, which can be taken back. */
interface Offers { meals: UsualMeal[]; onOpen: (m: UsualMeal) => void; refused: Lesson[]; onAgain: (no: Lesson) => void }

/** The meals to pick from, as rows like the foods under them: the whole row is the button. */
function Three({ meals, onOpen, look }: Pick<Offers, 'meals' | 'onOpen'> & { look: FoodLook }) {
  const ink = look.ink;
  return (
    <View style={[styles.three, { borderColor: ink.track }]}>
      {meals.map((m) => { const name = mealName(m.foods, APP_LANG); return (
        <Press key={m.refs.join()} label={`Open ${name}`} onPress={() => onOpen(m)} style={styles.row}>
          <View style={styles.rowMain}>
            <Text numberOfLines={1} style={[styles.rowName, { color: ink.ink }]}>{name}</Text>
            <Text numberOfLines={2} style={[styles.rowSub, { color: ink.soft }]}>{mealLine(m)}</Text>
          </View>
          <View style={styles.more}><Icon name="back" flip color={ink.soft} size={18} /></View>
        </Press>
      ); })}
    </View>
  );
}

const FOR = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'a snack' } as const;
/** The ones they said no to, last on the page: seldom wanted, and never in front of the foods. */
function Refused({ refused, onAgain, look }: Pick<Offers, 'refused' | 'onAgain'> & { look: FoodLook }) {
  const ink = look.ink, [open, setOpen] = useState(false), many = refused.length;
  return (
    <View style={{ paddingTop: 12 }}>
      <Press label={`${many} ${many === 1 ? 'meal' : 'meals'} you said no to, ${open ? 'hide' : 'show'}`} onPress={() => setOpen(!open)} style={styles.row}>
        <View style={styles.rowMain}><Text style={[styles.rowSub, { color: ink.soft }]}>{`${many} ${many === 1 ? 'meal' : 'meals'} you said no to`}</Text></View>
        <View style={[styles.more, { transform: [{ rotate: open ? '90deg' : '0deg' }] }]}><Icon name="back" flip color={ink.soft} size={18} /></View>
      </Press>
      {open ? refused.map((no) => (
        <View key={no.id} style={styles.row}>
          <View style={styles.rowMain}>
            <Text numberOfLines={1} style={[styles.rowName, { color: ink.ink }]}>{no.name}</Text>
            <Text style={[styles.rowSub, { color: ink.soft }]}>{no.no === 'ever' ? `Never suggested for ${FOR[no.meal]}` : 'Back once you have had it twice again'}</Text>
          </View>
          <Press label={`Suggest ${no.name} again`} onPress={() => onAgain(no)} style={styles.again}><Text style={[styles.ghostText, { color: ink.ink }]}>Suggest again</Text></Press>
        </View>
      )) : null}
    </View>
  );
}

/** How long the tick stands after a tap on the plus. Until then another tap adds nothing: two quick ones logged it twice. */
const ADDED_MS = 1400;
/** A row of a food: name, where it's from and its calories for a usual amount. */
function FoodRow({ food, look, onPress, onAdd, records }: { food: Food; look: FoodLook; onPress: () => void; onAdd?: () => void; records: AnyRecord[] }) {
  const ink = look.ink;
  const kcal = food.per100.kcal, name = foodName(food, APP_LANG);
  const sub = [food.brand && food.source !== 'product' ? food.brand : sourceBadge(food), kcal !== undefined ? `${Math.round(kcal)} kcal / 100 ${food.basis}` : 'no calories'].join(' · ');
  const [added, setAdded] = useState(false), at = useRef(0);
  useEffect(() => { if (!added) return; const t = setTimeout(() => setAdded(false), ADDED_MS); return () => clearTimeout(t); }, [added]);
  const last = onAdd ? startQty(food, records) : null;
  return (
    <View style={styles.row}>
      <Press label={name} onPress={onPress} style={styles.rowMain}>
        <Text numberOfLines={1} style={[styles.rowName, { color: ink.ink }]}>{name}</Text>
        <Text numberOfLines={1} style={[styles.rowSub, { color: ink.soft }]}>{sub}</Text>
      </Press>
      {onAdd && last ? (
        <Press label={`Log ${name} again`} onPress={() => { if (Date.now() - at.current < ADDED_MS) return; at.current = Date.now(); onAdd(); setAdded(true); }} style={[styles.add, { backgroundColor: added ? look.meter.under : ink.track }]}>
          {added
            ? <Animated.Text entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} style={[styles.addText, { color: '#FFFFFF' }]}>✓</Animated.Text>
            : <Text style={[styles.addText, { color: ink.ink }]}>+</Text>}
        </Press>
      ) : null}
    </View>
  );
}

function ItemRow({ item, look, onPress, onLongPress }: { item: FoodItem; look: FoodLook; onPress: () => void; onLongPress: () => void }) {
  const ink = look.ink;
  const n = item.type === 'own' ? null : recipeNumbers(item);
  const sub = item.type === 'own'
    ? `Your food · ${item.per100?.kcal !== undefined ? `${Math.round(item.per100.kcal)} kcal / 100 ${item.basis ?? 'g'}` : ''}`
    : item.type === 'recipe' ? `Recipe · ${n?.perServing.kcal !== undefined ? `${Math.round(n.perServing.kcal)} kcal a serving` : 'weight unknown'}`
      : `${countOf(item.parts?.length ?? 0, 'food')} · ${n?.total.kcal !== undefined ? `${Math.round(n.total.kcal)} kcal` : ''} · tap to log`;
  return (
    <Press label={item.name} onPress={onPress} onLongPress={onLongPress} style={styles.rowAlone}>
      <Text numberOfLines={1} style={[styles.rowName, { color: ink.ink }]}>{item.name}</Text>
      <Text numberOfLines={1} style={[styles.rowSub, { color: ink.soft }]}>{sub}</Text>
    </Press>
  );
}

const heard = (query: string, ctx: SearchCtx) => {
  const r = readFood(query, { boost: ctx.boost, extra: ctx.extra });
  return { ...r, picks: r.picks.map(lentSlice) };
};

/** "200 g skyr og to æg": each part as it was read, with what's sure and what needs a pick. */
function Words({ picks, unread, ready, look, onLog, onPick, onLookFor }: { picks: FoodPick[]; unread: string[]; ready: LogItem[]; look: FoodLook; onLog: () => void; onPick: (f: Food) => void; onLookFor: (q: string) => void }) {
  const ink = look.ink;
  return (
    <Animated.View entering={FadeIn.duration(180)} style={[styles.words, { borderColor: ink.track }]}>
      {picks.map((p, i) => (
        <View key={i} style={styles.wordRow}>
          <Text style={[styles.rowName, { color: ink.ink, flex: 1 }]} numberOfLines={1}>
            {p.food ? foodName(p.food, APP_LANG) : p.row.query}
          </Text>
          {p.problem ? (
            // a gram amount is asked on the food itself; an unsure food shows its choices as the search
            <Press label={p.problem === 'needsGrams' ? 'Give the amount' : 'Pick the food'} onPress={() => (p.problem === 'needsGrams' && p.food ? onPick(p.food) : onLookFor(p.row.query))}>
              <Text style={[styles.rowSub, styles.ask, { color: look.meter.near }]}>{p.problem === 'needsGrams' ? 'how much?' : p.problem === 'unsure' ? 'which one?' : 'not found, search'}</Text>
            </Press>
          ) : <Text style={[styles.rowSub, { color: ink.soft }]}>{p.food && p.qty ? `${p.estimated && p.qty.unit !== 'portion' ? 'about ' : ''}${quantityLabel(p.food, p.qty, APP_LANG)}` : ''}</Text>}
        </View>
      ))}
      {/* words not read as a food ("kaffe" in "200 g skyr og kaffe"): shown, never dropped without a word */}
      {unread.map((u, i) => (
        <View key={`u${i}`} style={styles.wordRow}>
          <Text style={[styles.rowName, { color: ink.ink, flex: 1 }]} numberOfLines={1}>{u}</Text>
          <Press label={`Search for ${u}`} onPress={() => onLookFor(u)}>
            <Text style={[styles.rowSub, styles.ask, { color: look.meter.near }]}>not read, search</Text>
          </Press>
        </View>
      ))}
      {ready.length ? <Button ink={ink} label={ready.length === picks.length + unread.length ? `Log ${ready.length === 1 ? 'it' : `all ${ready.length}`}` : `Log the ${ready.length} that are sure`} onPress={onLog} style={{ marginTop: 10, height: 48 }} /> : null}
    </Animated.View>
  );
}

/** A barcode drawn in four strokes, so no icon file is needed. */
function ScanMark({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 18 }}>
      {[2, 1, 3, 1, 2].map((w, i) => <View key={i} style={{ width: w, height: 16, backgroundColor: color, marginHorizontal: 1, borderRadius: 1 }} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 6, borderRadius: 16, paddingLeft: 14, height: 50 },
  input: { flex: 1, fontFamily: F.regular, fontSize: 17, padding: 0 },
  fieldBtn: { width: 46, height: 50, alignItems: 'center', justifyContent: 'center' },
  fieldBtnText: { fontFamily: F.regular, fontSize: 24 },
  tabs: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12 },
  more: { width: 44, alignItems: 'center' },
  three: { borderBottomWidth: 1, paddingBottom: 4, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  again: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' },
  /** a row that is one button: its two lines under each other, as in the rows with a + */
  rowAlone: { minHeight: 60, paddingHorizontal: 8, paddingVertical: 10, justifyContent: 'center' },
  rowMain: { flex: 1, paddingHorizontal: 8, paddingVertical: 10, justifyContent: 'center' },
  rowName: { fontFamily: F.medium, fontSize: 16 },
  rowSub: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  add: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  addText: { fontFamily: F.medium, fontSize: 22, lineHeight: 26 },
  empty: { fontFamily: F.regular, fontSize: 15, textAlign: 'center', paddingHorizontal: 30, paddingVertical: 24, lineHeight: 21 },
  ghost: { minHeight: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  ghostText: { fontFamily: F.medium, fontSize: 15, textAlign: 'center' },
  words: { borderWidth: 1, borderRadius: 20, padding: 14, marginHorizontal: 4, marginTop: 10, marginBottom: 6 },
  ask: { paddingVertical: 6, paddingLeft: 10 },
  wordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
});
