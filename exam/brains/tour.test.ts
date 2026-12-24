// A tour of what the Coach does: one made-up person, two dozen short talks through the screen's own conversation code. Not scored: read it.
//   AVEN_ANTHROPIC_KEY=… CAP_USD=1.5 OUT=tour.txt npx vitest run --config exam/vitest.config.ts exam/brains/tour.test.ts   (PHONE=1: without the AI, free; SEARCH=1: with the search tool there, finding nothing)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { claudeAsk } from '../../src/coach/claude-web';
import { coachChat, cardText, type Kept } from '../../src/coach/chat';
import { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { addDays, diffDays, weekdayOf } from '../../src/engine/time';
const TZ = 'Europe/Copenhagen', TODAY = '2026-12-18';
const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
/** 1 September to today. Logs nothing on Mondays, nor from 23 to 29 November; benches on Wednesdays, deadlifts every other Friday until 6 November. */
function person(lang: 'en' | 'da'): NewRecord[] {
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
  for (let day = '2026-09-01'; day <= TODAY; day = addDays(day, 1)) {
    const n = diffDays(day, '2026-09-01'), wd = weekdayOf(day), away = day >= '2026-11-23' && day <= '2026-11-29';
    if (wd !== 1 && !away) {
      const later = day >= '2026-11-01';
      food(day, 1, 'breakfast', 'Skyr med müsli', 350, 420, 34);
      if (day < TODAY) {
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

const TOUR: { id: string; lang?: 'da'; say: string[] }[] = [
  { id: 'food', say: ['I ate 500 grams of skyr with 200 grams of blueberries and 30 grams of cornflakes', 'actually it was 400 grams of skyr', 'undo that'] },
  { id: 'dumplings', say: ['3 pork dumplings and a cola zero for lunch', 'how much protein do I have left today?'] },
  { id: 'mad', lang: 'da', say: ['jeg spiste to skiver rugbrød med makrel til frokost og drak en halv liter vand', 'hvad skal jeg spise til aften for at nå mit protein?'] },
  { id: 'sets', say: ['just did bench 95 kg 5 reps, 95 for 5 and 92.5 for 6', 'log 82 kg this morning'] },
  { id: 'today', say: ["what's my workout today?", 'start it'] },
  { id: 'swap', say: ['is it a good idea to swap dumbbell bench for something else on push day? I already do a lot of pressing', 'ok do the swap'] },
  { id: 'routine', say: ['add face pulls to my pull day, 3 sets of 15'] },
  { id: 'week', say: ['I want to train legs every Monday from now on, set it up'] },
  { id: 'move', say: ["I can't train today, move it to tomorrow", 'and skip wrestling next Tuesday'] },
  { id: 'sick', lang: 'da', say: ['jeg er syg, jeg træner ikke resten af ugen'] },
  { id: 'overlap', say: ['look at my week. am I training the same thing twice, and what should I swap?'] },
  { id: 'goal', say: ['my goal is to bench 110 kg by April', 'am I on track?'] },
  { id: 'review', say: ['how did my week go, honestly?'] },
  { id: 'health', say: ['how has my sleep been, and is it hurting my training?'] },
  { id: 'advice', say: ['you told me to go to bed earlier last week. did it work?'] },
  { id: 'plan', say: ['make me a 4 week plan to get stronger while losing a bit of fat, I wrestle twice a week', 'yes, set it up'] },
  { id: 'taken', say: ['start my push workout', "the overhead press rack is taken, what can I do instead?", 'ok do that', 'and only 2 sets of the last exercise today'] },
  { id: 'dumbbells', say: ["I'm at home tomorrow with only dumbbells, change my push day for that"] },
  { id: 'fit', say: ['from now on I wrestle Mondays and Wednesdays at 18:30. fix my week so my lifting fits around it'] },
  { id: 'byt', lang: 'da', say: ['byt lat pulldown ud med pull-ups fremover', 'jeg tager på ferie fra mandag til søndag'] },
  { id: 'less', say: ["my shoulders are sore every week. what would you change in my plan?", 'yes'] },
  { id: 'later', say: ['pull on thursdays from now on, not this week tho', 'no put it back like it was'] },
  { id: 'two', say: ['3 sets is too much for me on everything, do 2', 'why did you change that?'] },
  { id: 'skulder', lang: 'da', say: ['skift bænkpres ud med noget andet indtil min skulder er god igen', 'er min plan egentlig god?'] },
  { id: 'spain', say: ["I'm in Spain from Monday till the 4th, the hotel gym only has dumbbells", 'yes do that'] },
  { id: 'maybe', say: ["I'm considering swapping cable flies for the pec deck", 'ok, but only on tuesday'] },
  { id: 'calves', say: ['add something for calves and abs where it fits', 'less, that day is long enough already'] },
  { id: 'app', say: ['where do I change my calorie target?', 'just set it to 2600'] },
  { id: 'remind', say: ['remind me to take creatine at 9 tonight'] },
  { id: 'photo', say: ['can I send you a photo of my dinner?'] },
  { id: 'motivate', say: ["I don't feel like training today"] },
  { id: 'chat', say: ['lol I lost every round at wrestling yesterday'] },
  { id: 'web', say: ['is there a new study on creatine and sleep?'] },
  { id: 'correct', say: ['the lasagne on Tuesday was only 300 grams', 'and my bench on Wednesday was 97.5 not 95'] },
  { id: 'activity', say: ['wrestled for 90 minutes yesterday, pretty hard', 'slept 5 hours last night'] },
];
it('tour', async () => {
  const phone = !!process.env.PHONE, key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 1.5), picked = process.env.CASES?.split(',');
  if (!phone && !key) throw new Error('no key');
  const out: string[] = []; let usd = 0;
  const run = async (c: (typeof TOUR)[number]) => {
    if (usd >= cap) { out.push(`== ${c.id}: stopped at the cap`); return; }
    let now = at(TODAY, '14:00'); const lang = c.lang ?? 'en';
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.tour.${c.id}`, now: () => now, tz: () => TZ });
    await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: person(lang).map((record) => ({ op: 'create' as const, record })) });
    // the person reads "didn't come through"; what really went wrong goes in the report
    let cause = ''; const real = claudeAsk(() => key, { lang: () => lang }), claude: typeof real = async (...a) => { const r = await real(...a); cause = r.cause ?? ''; return r; };
    const map = new Map<string, string>();
    const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
    const chat = coachChat({ engine: () => e, hasKey: () => !phone, kept, lang: () => lang, tz: () => TZ, now: () => now, ...(process.env.SEARCH ? { search: { searcher: async () => ({ passages: [], ms: 1, error: 'no search in the tour' }), on: () => true } } : {}), ask: phone ? async () => ({ error: 'NEEDS THE AI', usd: 0, ms: 0 }) : claude, foods: async (name: string, f?: { offlineOnly?: boolean }) => (await import('../../src/food/for-coach')).lookupFoods(name, f) } as never);
    const lines = [`== ${c.id}`];
    for (const said of c.say) {
      now += 60_000; const local = chat.canAnswerLocally(said);
      chat.mine(said); const t0 = Date.now(); const r = await chat.answer(said);
      if (!r.ok) { lines.push(`ME: ${said}`, `  FAILED: ${r.error} [${cause}]`); break; }
      const a = r.msg.a!; usd += a.usd ?? 0;
      lines.push(`ME: ${said}`, `  COACH [${a.model}, ${a.tier ?? ''}, local=${local}, ${Date.now() - t0} ms, $${(a.usd ?? 0).toFixed(4)}${a.fellBack ? ', FELL BACK' : ''}]: ${cardText(r.msg)}`, `  did: ${a.did.map((d) => d.label).join(' | ') || '-'}   button: ${JSON.stringify((a as never as { offer?: unknown }).offer ?? null)}   deeper=${chat.canThinkDeeper(r.msg.id)}   chart=${JSON.stringify((a as never as { show?: unknown }).show ?? null)}`);
    }
    out.push(lines.join('\n'));
  };
  const todo = TOUR.filter((c) => !picked || picked.includes(c.id)); let n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (n < todo.length) { const c = todo[n++]; try { await run(c); } catch (x) { out.push(`== ${c.id}: CRASH ${String(x)}`); } } }));
  const text = `${out.join('\n\n')}\n\nspent $${usd.toFixed(3)}`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
