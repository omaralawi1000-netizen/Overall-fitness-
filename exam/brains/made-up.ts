// A made-up person's autumn, and the screen's own conversation code around them: shared by tour.test.ts and life.test.ts.
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { claudeAsk } from '../../src/coach/claude-web';
import { coachChat, type Kept } from '../../src/coach/chat';
import { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { addDays, diffDays, weekdayOf } from '../../src/engine/time';

/** the voice test's server takes requests from its own page only */
const fromPage: typeof fetch = (u, o) => fetch(u, { ...o, headers: { ...(o?.headers as Record<string, string>), origin: new URL(String(u)).origin } });

export const TZ = 'Europe/Copenhagen', TODAY = '2026-12-18';
export const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
/** 1 September to `until`, whose breakfast is logged. Logs nothing on Mondays, nor from 23 to 29 November; benches on Wednesdays, deadlifts every other Friday until 6 November. */
export function person(lang: 'en' | 'da', until = TODAY): NewRecord[] {
  const out: Record<string, unknown>[] = [{ id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2800, protein: 160 } }];
  const food = (day: string, n: number, meal: string, name: string, grams: number, kcal: number, protein: number) => out.push({ id: `f${day}${n}`, kind: 'food', day, at: at(day), name, meal, dataSource: 'custom', portion: { amount: grams, unit: 'g' }, grams, estimated: false, nutrients: { kcal, protein, carbs: Math.round(kcal / 9), fat: Math.round(kcal / 40) } });
  const workout = (day: string, name: string, lifts: [string, [number, number][]][]) => {
    const id = `w${day}`, start = at(day, '16:00');
    out.push({ id, kind: 'session', day, at: start, name, state: 'finished', events: [], pausedMs: 0, startedAt: start, endedAt: start + 3600_000 });
    lifts.forEach(([exerciseId, sets], i) => {
      out.push({ id: `${id}x${i}`, kind: 'slot', day, at: start, sessionId: id, exerciseId, order: i });
      sets.forEach(([kg, reps], j) => out.push({ id: `${id}x${i}s${j}`, kind: 'set', day, at: start, sessionId: id, slotId: `${id}x${i}`, order: j, type: 'working', done: { kg, reps, at: start } }));
    });
  };
  for (let day = '2026-09-01'; day <= until; day = addDays(day, 1)) {
    const n = diffDays(day, '2026-09-01'), wd = weekdayOf(day), away = day >= '2026-11-23' && day <= '2026-11-29';
    if (wd !== 1 && !away) {
      const later = day >= '2026-11-01';
      food(day, 1, 'breakfast', 'Skyr med müsli', 350, 420, 34);
      if (day < until) {
        if (wd === 2) food(day, 2, 'dinner', 'Lasagne', 500, 780, 41); else food(day, 2, 'dinner', 'Kylling og ris', 600, 760, later ? 72 : 52);
        food(day, 3, 'lunch', 'Rugbrød med makrel', 220, 510, 27);
        food(day, 4, 'snack', 'Proteinshake', 300, 240, 30);
        if (wd !== 6) out.push({ id: `n${day}`, kind: 'dayNote', day, at: at(day), foodComplete: true });
      }
    }
    if (!away && wd === 3) { const w = Math.floor(n / 7); workout(day, 'Push', [['bench-press', [[80 + w, 6], [80 + w, 5]]], ['overhead-press', [[45, 8]]]]); }
    if (!away && wd === 5 && n % 14 === 10 && day <= '2026-11-06') workout(day, 'Pull', [['deadlift', [[130 + (n - 10) / 7, 5]]]]);
    if (!away && (wd === 2 || wd === 4)) out.push({ id: `a${day}`, kind: 'activity', type: 'wrestling', day, at: at(day, '19:00'), startAt: at(day, '19:00'), durationSec: 5400 });
    if (wd === 0) out.push({ id: `k${day}`, kind: 'bodyweight', day, at: at(day, '08:00'), kg: Math.round((84 - n * 0.025) * 10) / 10 });
    if (wd !== 6) out.push({ id: `s${day}`, kind: 'sleep', day, at: at(day, '06:45'), start: at(addDays(day, -1), '23:15'), end: at(day, '06:45'), minutes: 420 - (wd === 2 ? 60 : 0), source: 'watch' });
  }
  const items = (xs: [string, number, number, number][]) => xs.map(([exerciseId, workingSets, repMin, repMax], i) => ({ id: `i${exerciseId}${i}`, exerciseId, warmupSets: 0, workingSets, repMin, repMax, restSec: 150 }));
  out.push({ id: 'r-push', kind: 'routine', name: 'Push', items: items([['bench-press', 3, 5, 8], ['overhead-press', 3, 6, 10], ['incline-db-press', 3, 8, 12], ['db-bench-press', 3, 8, 12]]) }, { id: 'r-pull', kind: 'routine', name: 'Pull', items: items([['deadlift', 3, 4, 6], ['barbell-row', 3, 6, 10], ['lat-pulldown', 3, 8, 12]]) });
  out.push({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 3: 'r-push', 5: 'r-pull' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: { 2: ['wrestling'], 4: ['wrestling'] } });
  return out as unknown as NewRecord[];
}

/** Their app, with the real Coach in it. `phone`: without the AI, free. `cause()` = what really went wrong with the last answer. */
export async function appOf(o: { name: string; lang: 'en' | 'da'; records: NewRecord[]; now: () => number; phone: boolean; key: string; /** no question is asked once this much is spent */ cap?: number }) {
  const e = await Engine.open({ idb: new IDBFactory(), name: `a2.exam.${o.name}`, now: o.now, tz: () => TZ });
  await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: o.records.map((record) => ({ op: 'create' as const, record })) });
  let cause = '', usd = 0; const real = claudeAsk(() => o.key, { lang: () => o.lang, ...(process.env.BASE ? { base: process.env.BASE, fetchFn: fromPage } : {}) }), trail: string[] = [];
  // where a slow answer lost its time: every question to the model, and every call of a tool inside it, with the seconds since the turn began
  const claude: typeof real = async (model, req, effort, turn) => {
    if (usd >= (o.cap ?? Infinity)) return { error: 'stopped at the cap', usd: 0, ms: 0 };
    const t0 = Date.now(), since = () => ((Date.now() - t0) / 1000).toFixed(1); let words = '';
    const note = <A extends unknown[]>(what: (...a: A) => string, run: (...a: A) => string) => (...a: A) => { const says = run(...a); trail.push(`${since()} s ${what(...a)}→ ${says.slice(0, 110).replace(/\s+/gu, ' ')}`); return says; };
    const r = await real(model, req, effort, turn && { ...turn, onSay: (s) => { words ||= since(); turn.onSay?.(s); },
      ...(turn.look ? { look: { ...turn.look, run: note((x: unknown) => `look ${JSON.stringify(x).slice(0, 90)}`, turn.look.run) } } : {}), ...(turn.plan ? { plan: { ...turn.plan, run: note((tool: string, x: unknown) => `${tool} ${JSON.stringify(x).slice(0, 90)}`, turn.plan.run) } } : {}) });
    usd += r.usd; trail.push(`${since()} s answered (${model} ${effort}, first words at ${words || '-'}): ${r.reply ? `${r.reply.say} ${JSON.stringify([r.reply.actions, r.reply.brokenDo]).slice(0, 400)}` : r.cause}`); cause = r.cause ?? ''; return r;
  };
  const map = new Map<string, string>();
  const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  const chat = coachChat({ engine: () => e, hasKey: () => !o.phone, kept, lang: () => o.lang, tz: () => TZ, now: o.now, readPhoto: async (name: string) => ({ data: readFileSync(new URL(`photos/${name}.jpg`, import.meta.url)).toString('base64'), type: 'image/jpeg' }), ...(process.env.SEARCH ? { search: { searcher: async () => ({ passages: [], ms: 1, error: 'no search in the exam' }), on: () => true } } : {}), ask: o.phone ? async () => ({ error: 'NEEDS THE AI', usd: 0, ms: 0 }) : claude, foods: async (name: string, f?: { offlineOnly?: boolean }) => (await import('../../src/food/for-coach')).lookupFoods(name, f) } as never);
  return { e, chat, cause: () => cause, /** what the last turn did, emptied by reading it */ trail: () => trail.splice(0), /** every question counted, also one that left no message */ spent: () => usd };
}
