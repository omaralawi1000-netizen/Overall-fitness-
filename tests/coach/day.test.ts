/** Home as the Coach writes it (src/coach/day): the figures by name, the check, when it thinks, what it costs, the no's. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { costOf } from '../../src/coach/claude-web';
import { factsOf, signsOf } from '../../src/coach/day/facts';
import { allow, CEILING, counts, dayState, due, forget, holds, modelFor, noteOpening, opened, OPENS_KEY, seen, spend, standing, stood, strike, thought, turnOn, update, type Held } from '../../src/coach/day/keep';
import { checkAnswer, coached, fill, handWritten, HOLDS, LINE, Names, readAnswer, saidNow, sentences, stoodOf, type Page, type Written } from '../../src/coach/day/pages';
import { message } from '../../src/coach/day/prompt';
import { think } from '../../src/coach/day/think';
import { homeOf } from '../../src/home/home';
import { readDay, type Clock } from '../../src/home/today';
import { toldOf } from '../../src/home/told';
import type { AnyRecord } from '../../src/engine/model';
import type { DayEvent } from '../../src/engine/phone';
import { at, DAYS, food, night, rec, TZ, underWay, workout } from '../home/log';

const store = () => { const m = new Map<string, string>(); return { get: <T>(k: string, d: T): T => (m.has(k) ? JSON.parse(m.get(k)!) as T : d), put: (k: string, v: unknown) => { m.set(k, JSON.stringify(v)); } }; };
const day = (name: string, more: Partial<Clock> = {}, extra: AnyRecord[] = []) => { const x = DAYS[name]; return readDay([...x.records, ...extra], { now: x.now, tz: TZ, lang: 'en', alarm: x.alarm, ...more }); };
const page = (p: Partial<Written> = {}): Written => ({ from: '07:00', to: '10:00', until: '', line: '{slept} asleep, a good one.', brief: '', more: '', number: '', button: '', top: '', about: 'the night', why: 'The longest in weeks.', ...p });
const check = (d: ReturnType<typeof readDay>, pages: Written[], o: { events?: DayEvent[]; known?: string[] } = {}) => { const facts = factsOf(d, o.events); return checkAnswer({ pages, quiet: false, notebook: [] }, { facts, names: new Names(facts.list).all, lang: d.lang, known: o.known, id: 'x' }); };
const woke = day('wakes'), fact = (d: ReturnType<typeof readDay>, n: string, e?: DayEvent[]) => factsOf(d, e).list.find((f) => f.name === n)?.value;

/** A Claude that gives these answers, one a call. */
function claude(answers: (object | 'offline' | 503)[]) {
  const sent: { model: string; messages: { role: string; content: unknown }[] }[] = [];
  const fetchFn = (async (_: string, init: RequestInit) => {
    const a = answers[sent.length]; sent.push(JSON.parse(init.body as string));
    if (a === 'offline' || a === undefined) throw new Error('offline');
    if (a === 503) return { ok: false, status: 503 };
    const look = 'look' in a, usage = { input_tokens: 3000, output_tokens: 800 };
    return { ok: true, json: async () => ({ usage, stop_reason: look ? 'tool_use' : 'end_turn', content: look ? [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: `t${sent.length}`, name: 'look_back', input: (a as { look: object }).look }] : [{ type: 'text', text: JSON.stringify(a) }] }) };
  }) as unknown as typeof fetch;
  return { fetchFn, sent };
}
const answer = (...pages: Written[]) => ({ pages, quiet: !pages.length, notebook: ['Short and dry works.'] });

describe('the facts', () => {
  it('gives each figure a name and says which way it goes', () => {
    expect([fact(woke, 'slept'), fact(woke, 'slept_diff'), fact(woke, 'today_lift'), fact(woke, 'today_lift_last'), fact(woke, 'weight_to_go')]).toEqual(['7:40', '55 min', '64.5 kg x 8', '62 kg x 10', '1.9 kg']);
    expect(factsOf(woke).list.find((f) => f.name === 'slept_diff')!.means).toContain('MORE');
    expect(factsOf(woke).also.join(' ')).toContain('Planned today, no time set: Pull.');
  });
  it('writes them as this person reads them', () => {
    const da = day('just trained', { lang: 'da' });
    expect([fact(da, 'did_lift'), fact(da, 'kcal_yesterday'), fact(da, 'days_to_next')]).toEqual(['64,5 kg x 8', '2.280 kcal', '2 dage']);
  });
  it('says nothing about sleep to somebody without a watch, or food to somebody who logs none', () => {
    const d = day('plan, no food or sleep'), names = factsOf(d).list.map((f) => f.name);
    expect(names.some((n) => /slept|sleep|kcal|protein/.test(n))).toBe(false);
  });
  it('has the calendar only when it may be seen', () => {
    const events = [{ id: 'a', title: 'Statistics exam', start: '2026-12-17T09:00', end: '2026-12-17T12:00' }, { id: 'b', title: 'Mum', start: '2026-12-22', end: '2026-12-22' }] as DayEvent[];
    expect([fact(woke, 'cal1_from'), fact(woke, 'cal1_from', events), fact(woke, 'days_to_ev1', events)]).toEqual([undefined, '09:00', '5 days']);
  });
  it('holds for a day with nothing in it at all', () => { expect(factsOf(day('nothing at all')).list.map((f) => f.name)).toEqual(['week_done']); });
});

describe('figures by name', () => {
  it('names every figure in what it looks up, dates and ids left as they are', () => {
    const n = new Names([]), s = n.mark('Thursday 2026-12-03: Pull, 52 min, 15:00 to 15:52: Barbell Row 62.5 kg × 10, average 6 h 48 min, 2,280 kcal [id f12]');
    expect(s).toBe('Thursday 2026-12-03: Pull, {r1=52 min}, {r2=15:00} to {r3=15:52}: Barbell Row {r4=62.5 kg × 10}, average {r5=6 h 48 min}, {r6=2,280 kcal} [id f12]');
    expect(fill('Up from {r4}. {r5=6 h 48 min} asleep.', n.all)).toBe('Up from 62.5 kg × 10. 6 h 48 min asleep.');
  });
  it('finds one written by hand, in both languages, and lets words be words', () => {
    expect([handWritten('{slept} asleep, 40 min more', 'en'), handWritten('three to go', 'en'), handWritten('one session left', 'en'), handWritten('Fire pas i dag', 'da')]).toEqual(['40', 'three', 'one session left', 'Fire']);
    expect([handWritten('Best in four weeks, one for the books', 'en'), handWritten('5x5 today', 'en', ['5x5']), handWritten('Godt gået', 'da')]).toEqual([undefined, undefined, undefined]);
  });
});

describe('the check', () => {
  it('lets a good page through and remembers what it rests on', () => {
    const { wrong, pages } = check(woke, [page({ number: 'slept', button: 'log breakfast', until: 'breakfast logged', top: 'sleep' })]);
    expect(wrong).toEqual([]);
    expect(pages[0]).toMatchObject({ from: 7, to: 10, rests: { slept: '7:40' }, until: 'breakfast logged', number: 'slept', button: 'log breakfast', top: 'sleep' });
  });
  it.each([
    ['a name that does not exist', { line: '{sleep} asleep.' }, 'no figure called {sleep}'], ['a figure by hand', { line: 'Seven hours. 64 kg today.' }, '64'], ['a long line', { line: 'x '.repeat(50) }, '56 at most'], ['a brief off the screen', { brief: 'x '.repeat(80) }, '180 at most'], ['a figure by hand in the brief', { brief: 'You did it twice last week.' }, 'brief: "twice"'],
    ['an end nobody sees', { until: 'he is home' }, "can't see"], ['a number that is none', { number: 'cal1_from' }, "can't be the big number"], ['a button that is none', { button: 'dance' }, 'no button'], ['no subject', { about: '' }, 'about'], ['a backwards one', { from: '12:00', to: '11:00' }, 'ends before'],
  ])('sends back %s', (_, p, says) => { const c = check(woke, [page(p)]); expect(c.pages).toEqual([]); expect(c.wrong.join(' ')).toContain(says); });
  it('leaves out only the page that is wrong, and one that lies over another', () => {
    const c = check(woke, [page(), page({ from: '09:00', to: '11:00' }), page({ from: '11:00', to: '12:00', line: 'Good luck today.' })]);
    expect([c.pages.map((p) => p.from), c.wrong.length]).toEqual([[7, 11], 1]);
  });
  it('writes no page past the training that is planned at a time', () => {
    const d = day('plan, no food or sleep');
    expect(factsOf(d).training).toBe(18.5);
    expect(check(d, [page({ from: '20:30', to: '22:00', line: 'How was the mat?' })]).wrong[0]).toContain("after today's training at 18:30");
  });
  it('lets the Coach say as much or as little as it wants, up to the edge of the screen', () => {
    const long = 'Take the first set slow, {today_lift_last} was last time. '.repeat(2), c = check(woke, [page(), page({ from: '10:00', to: '11:00', brief: 'Eat first.' }), page({ from: '11:00', to: '12:00', brief: long })]);
    expect([c.wrong, c.pages.map((p) => p.brief)]).toEqual([[], [undefined, 'Eat first.', long]]);
    expect([c.pages[2].rests.today_lift_last, saidNow(c.pages[2], factsOf(woke))!.brief.slice(0, 48), saidNow(c.pages[0], factsOf(woke))!.brief]).toEqual(['62 kg x 10', 'Take the first set slow, 62 kg x 10 was last tim', '']);
  });
  it('takes a page that runs past midnight', () => { expect(check(woke, [page({ from: '22:00', to: '01:00', line: 'Sleep well.' })]).pages[0].to).toBe(25); });
  it('reads an answer with a dash in it as plain words, and rubbish as nothing', () => {
    expect(readAnswer('{"pages":[{"line":"Pull today — take it easy"}]}')!.pages[0].line).toBe('Pull today, take it easy');
    expect(readAnswer('Sorry, no.')).toBeUndefined();
  });
});

describe('on Home', () => {
  const stand = (d: ReturnType<typeof readDay>, p: Partial<Written>) => { const c = check(d, [page(p)]); expect(c.wrong).toEqual([]); return coached(homeOf(d), d, c.pages[0], factsOf(d)); };
  it('puts the line, the number and the button there, and leaves the rest', () => {
    const h = homeOf(woke), out = stand(woke, { number: 'today_lift', button: 'start the workout' }), m = out.moments[out.now];
    expect(m.say).toEqual(['7:40 asleep, a good one.']);
    expect([m.n, m.u, m.pill?.b?.act]).toEqual(['64.5', 'kg', 'start']);
    expect(out.moments.filter((_, i) => i !== out.now)).toEqual(h.moments.filter((_, i) => i !== h.now));
    expect(toldOf(out, woke).moments[out.now].page).toBe('lift');
  });
  it('keeps the app\'s own number and button where the Coach chose none, or one that is done', () => {
    const d = day('noon'), h = homeOf(d), out = stand(d, { from: '10:00', to: '15:00', line: 'Pull later.', button: 'log breakfast' });
    expect({ ...out.moments[out.now], say: 0 }).toEqual({ ...h.moments[h.now], say: 0, coach: true });
  });
  it('lets the rest follow in the same breath, sentence by sentence, for the screen to stop where its room ends', () => {
    const out = stand(woke, { brief: 'Lunch soon, ca. {kcal_left} to go. Pull after that? Yes.', more: 'The rest.' }), m = out.moments[out.now];
    expect(m.then).toHaveLength(3); expect(m.then![0]).toMatch(/^Lunch soon, ca\. .* to go\.$/); expect(toldOf(out, woke).moments[out.now].then).toHaveLength(3);
    expect(homeOf(woke).moments.every((x) => x.then === undefined)).toBe(true);
  });
  it('cuts between sentences, not after a shortened word or inside a number', () => {
    expect(sentences('Du spiser kl. 18.00. Så er der ro. ”Sov godt.” Nemlig!')).toEqual(['Du spiser kl. 18.00.', 'Så er der ro.', '”Sov godt.”', 'Nemlig!']);
    expect(sentences('Rows at 62.5 kg, ca. 8 reps. 65 is next… Go!')).toEqual(['Rows at 62.5 kg, ca. 8 reps.', '65 is next…', 'Go!']); expect(sentences('')).toEqual([]);
    expect([stoodOf('One. Two. Three.', 'One. Two.'), stoodOf('One. Two.', ''), stoodOf('One. Two.', 'Other.'), stoodOf('Rows at 65 kg. Then rest.', 'Rows at 65\u00a0kg.')]).toEqual([2, 0, 0, 1]);
  });
  it('is silent when the Coach is', () => { const h = homeOf(woke), out = coached(h, woke, null, factsOf(woke)); expect([out.moments[out.now].say, out.moments[out.now].n]).toEqual([[''], h.moments[h.now].n]); });
  it('stays away from a workout under way, and from somebody new', () => {
    for (const n of ['training', 'nothing at all']) { const d = day(n), h = homeOf(d); expect(coached(h, d, null, factsOf(d))).toBe(h); }
  });
});

/** The Coach has thought at seven: a page on the night until ten, and one on the evening. */
function thoughtful(d = woke, pages = [page({ button: 'log breakfast' }), page({ from: '16:00', to: '22:00', line: '{kcal_left} left for tonight.', about: 'food', why: 'Dinner is still to come.' })]) {
  const k = store(); turnOn(k, true, d.now);
  const c = check(d, pages); expect(c.wrong).toEqual([]);
  thought(k, d, { ok: true, pages: c.pages, notebook: [], signs: signsOf(d) });
  return k;
}
const line = (k: ReturnType<typeof store>, d: ReturnType<typeof readDay>) => { const s = standing(dayState(k), d, undefined); return !s ? 'own words' : s.page ? coached(homeOf(d), d, s.page, s.facts).moments[homeOf(d).now].say[0] : 'silent'; };
const later = (h: number, m = 0, extra: AnyRecord[] = []) => readDay([...DAYS.wakes.records, ...extra], { now: at(17, h, m), tz: TZ, lang: 'en' });

describe('what stands, and when it comes down', () => {
  it('stands for its hours, silent between them, the app\'s own words without it', () => {
    const k = thoughtful();
    expect([line(k, woke), line(k, later(12)), line(k, readDay(DAYS.wakes.records, { now: at(18, 8), tz: TZ, lang: 'en' }))]).toEqual(['7:40 asleep, a good one.', 'silent', 'own words']);
    turnOn(k, false, 0); expect(line(k, woke)).toBe('own words');
  });
  it('has the newest figure for what moves, and lets a line go whose figure is another now', () => {
    const k = thoughtful(), ate = food(17, 12, 0, 'lunch', 'Rice', 40, 900);
    expect([line(k, later(17)), line(k, later(17, 0, [ate]))]).toEqual(['2,400 kcal left for tonight.', '1,500 kcal left for tonight.']);
    expect(line(k, readDay([...DAYS.wakes.records.filter((r) => r.id !== 's17'), night(17, [22, 52], [6, 42])], { now: at(17, 8), tz: TZ, lang: 'en' }))).toBe('own words');
  });
  it('comes down at once when something real changed, never for a meal', () => {
    const k = thoughtful(), told = rec('m1', 'memory', at(17, 9), { text: 'My knee is sore', topic: 'health', scope: 'standing', validFrom: '2026-12-17', lastSeen: at(17, 9), origin: 'said' });
    expect(line(k, later(9, 30, [food(17, 8, 0, 'breakfast', 'Skyr', 30, 400)]))).toBe('7:40 asleep, a good one.');
    expect([line(k, later(9, 30, [told])), line(k, later(18, 0, workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] })))]).toEqual(['own words', 'own words']);
  });
  it('stands while the calendar is still being read, and comes down when it is another one', () => {
    const exam = [{ id: 'a', title: 'Statistics exam', start: '2026-12-17T09:00', end: '2026-12-17T12:00' }] as DayEvent[], k = store(), c = check(woke, [page()], { events: exam });
    turnOn(k, true, woke.now);
    thought(k, woke, { ok: true, pages: c.pages, signs: signsOf(woke, exam) });
    const on = (events?: DayEvent[]) => standing(dayState(k), woke, events)?.page?.about;
    expect([on(), on(exam), on([])]).toEqual(['the night', 'the night', undefined]);
  });
  it('goes when what it waited for has happened', () => {
    const k = thoughtful(woke, [page({ until: 'breakfast logged' })]);
    expect([line(k, later(9)), line(k, later(9, 0, [food(17, 8, 0, 'breakfast', 'Skyr', 30, 400)]))]).toEqual(['7:40 asleep, a good one.', 'silent']);
  });
  it('keeps a no, each kind, and gives it back on Undo', () => {
    const k = thoughtful(), p = dayState(k).pages[0], facts = factsOf(woke);
    seen(k, woke, p, facts); seen(k, woke, p, facts); opened(k, p.id, woke.now);
    const undo = strike(k, p, '7:40 asleep, a good one.', 'again', '2026-12-17');
    expect([line(k, woke), dayState(k).nos.length, dayState(k).said.length]).toEqual(['silent', 1, 1]);
    expect(counts(dayState(k), '2026-12-17')).toEqual({ days: 1, lines: 1, opened: 1, again: 1, subject: 0, wrong: 0 });
    undo(); expect([line(k, woke), dayState(k).nos, dayState(k).said[0].struck]).toEqual(['7:40 asleep, a good one.', [], undefined]);
    strike(k, { ...p, id: 'earlier', about: 'Your food' }, 'x', 'subject', '2026-12-10'); expect(line(k, later(17))).toBe('silent');
  });
});

describe('while they look', () => {
  const now = { fresh: false, may: false }, open = { fresh: true, may: true }, two = [page({ until: 'breakfast logged' }), page({ from: '10:00', to: '12:00', line: 'Pull later on.', about: 'training' })];
  const told = rec('m1', 'memory', at(17, 9), { text: 'My knee is sore', topic: 'health', scope: 'standing', validFrom: '2026-12-17', lastSeen: at(17, 9), origin: 'said' });
  const step = (k: ReturnType<typeof store>, d: ReturnType<typeof readDay>, held: Held, o: { fresh: boolean; may: boolean }) => holds(dayState(k), d, undefined, held, o);
  it('stays past its hour, and is another one when they come back', () => {
    const k = thoughtful(woke, two), first = step(k, later(9, 58), undefined, open);
    expect(first?.about).toBe('the night');
    expect([step(k, later(10, 5), first, now), step(k, later(10, 5), first, open)?.about]).toEqual([first, 'training']);
  });
  it('goes when what it waited for happens, on a no and on a real change, and nothing else takes its place', () => {
    const k = thoughtful(woke, two), first = step(k, later(9), undefined, open)!;
    expect(step(k, later(10, 5, [food(17, 8, 0, 'breakfast', 'Skyr', 30, 400)]), first, now)).toBeNull();
    expect(step(k, later(9, 10, [told]), first, now)).toBeUndefined();
    const undo = strike(k, first, 'x', 'again', '2026-12-17'); expect(step(k, later(9, 1), first, now)).toBeNull();
    undo(); expect(step(k, later(9, 1), first, now)?.id).toBe(first.id);
  });
  it('lets a late line in only where nothing stood and they have only just come', () => {
    const k = thoughtful(woke, two);
    expect([step(k, later(9), undefined, { fresh: false, may: true })?.about, step(k, later(9), undefined, now), step(k, later(10, 5), null, now)]).toEqual(['the night', undefined, null]);
    expect(step(k, later(14), undefined, { fresh: false, may: true })).toBeUndefined();
  });
  it('gives back what was taken away in Settings', () => {
    const k = thoughtful(woke, two); update(k, () => ({ book: ['a', 'b'] })); strike(k, dayState(k).pages[0], 'x', 'subject', '2026-12-17');
    const undo = allow(k, dayState(k).nos[0]); expect(dayState(k).nos).toEqual([]); undo(); expect(dayState(k).nos).toHaveLength(1);
    const back = forget(k, 'a'); expect(dayState(k).book).toEqual(['b']); back(); expect(dayState(k).book).toEqual(['b', 'a']);
  });
  it('notes what they open first, the newest four hundred', () => {
    const k = store(); for (let i = 0; i < 405; i++) noteOpening(k, { at: i, first: i % 2 ? 'sleep' : '' });
    expect([k.get<unknown[]>(OPENS_KEY, []).length, k.get<unknown[]>(OPENS_KEY, []).at(-1)]).toEqual([400, { at: 404, first: '' }]);
  });
});

describe('when it thinks', () => {
  const no = DAYS.wakes.records.filter((r) => r.id !== 's17'), dayAt = (h: number, m = 0, records = DAYS.wakes.records) => readDay(records, { now: at(17, h, m), tz: TZ, lang: 'en' });
  const on = () => { const k = store(); turnOn(k, true, 0); return k; };
  it('never when it is off', () => { expect(due(dayState(store()), woke, undefined, true)).toBeUndefined(); });
  it('in the morning: the night in on the best model, without it on the everyday one, and not before they are up', () => {
    const s = dayState(on());
    expect(due(s, dayAt(6, 35), undefined, false)).toMatchObject({ model: 'claude-opus-5-5' });
    expect(due(s, dayAt(6, 35, no), undefined, false)).toMatchObject({ model: 'claude-sonnet-5-5', why: expect.stringContaining('NOT come in') });
    expect([due(s, dayAt(5, 30, no), undefined, false), !!due(s, dayAt(5, 30, no), undefined, true)]).toEqual([undefined, true]);
  });
  it('again when the night comes in, at once; and for a changed plan half an hour after the last', () => {
    const k = on(), early = dayAt(6, 35, no), moved = (h: number, m: number) => dayAt(h, m, DAYS.wakes.records.map((r) => (r.id === 'plan' ? { ...r, weekly: { 4: 'r-push', 6: 'r-pull' } } as AnyRecord : r)));
    thought(k, early, { ok: true, pages: [], signs: signsOf(early) });
    expect(due(dayState(k), dayAt(6, 45), undefined, false)).toMatchObject({ why: 'the night came in', model: 'claude-opus-5-5' });
    thought(k, dayAt(6, 45), { ok: true, pages: [], signs: signsOf(dayAt(6, 45)) });
    expect([due(dayState(k), dayAt(9), undefined, true), due(dayState(k), moved(7, 0), undefined, true), due(dayState(k), moved(7, 20), undefined, true)?.why]).toEqual([undefined, undefined, 'the plan changed']);
  });
  it('calls a finished workout that, and stays out of one that runs', () => {
    const k = thoughtful(), ran = readDay([...DAYS.wakes.records, ...workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] })], { now: at(17, 16), tz: TZ, lang: 'en' });
    expect(due(dayState(k), ran, undefined, false)).toEqual({ why: 'they finished a training', model: 'claude-sonnet-5-5' });
    expect(due(dayState(on()), readDay([...DAYS.wakes.records, ...underWay(1)], { now: at(17, 15, 20), tz: TZ, lang: 'en' }), undefined, true)).toBeUndefined();
  });
  it('at most four a day, not late in the evening, and slower each time it fails', () => {
    const k = on(), s = signsOf(woke), change = (h: number, m = 0) => dayAt(h, m, [...DAYS.wakes.records, rec(`m${h}`, 'memory', at(17, h), { text: 'x', topic: 'life', scope: 'standing', validFrom: '2026-12-17', lastSeen: at(17, h), origin: 'said' })]);
    for (const h of [7, 9, 11, 13]) thought(k, dayAt(h), { ok: true, pages: [], signs: s });
    expect(due(dayState(k), change(15), undefined, true)).toBeUndefined();
    const f = on(); thought(f, dayAt(7), { ok: false, pages: [], signs: s });
    expect([due(dayState(f), dayAt(7, 10), undefined, true), !!due(dayState(f), dayAt(7, 20), undefined, true)]).toEqual([undefined, true]);
    thought(f, dayAt(7, 20), { ok: false, pages: [], signs: s }); expect([due(dayState(f), dayAt(8), undefined, true), !!due(dayState(f), dayAt(8, 25), undefined, true)]).toEqual([undefined, true]);
    expect(due(dayState(on()), dayAt(22, 45), undefined, true)).toBeUndefined();
  });
});

describe('what it costs', () => {
  it('counts every try, saves the best model when ahead of the month, and stops at the ceiling', () => {
    const k = store(), early = Date.UTC(2027, 0, 5), late = Date.UTC(2027, 0, 30);
    expect(modelFor(dayState(k), early, true)).toBe('claude-opus-5-5');
    spend(k, 0.6, early); expect([modelFor(dayState(k), early, true), modelFor(dayState(k), late, true)]).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5']);
    spend(k, CEILING - 0.62, late); expect(modelFor(dayState(k), late, true)).toBeUndefined();
    expect(modelFor(dayState(k), Date.UTC(2027, 1, 1), true)).toBe('claude-opus-5-5');
    expect(k.get<{ usd: number; n: number }>('a2:coach.spend', { usd: 0, n: 0 })).toMatchObject({ usd: CEILING - 0.02, n: 0 });
  });
  it('keeps what was struck out while a thought was under way', () => { const k = thoughtful(); strike(k, dayState(k).pages[0], 'x', 'wrong', '2026-12-17'); update(k, () => ({ book: ['a'] })); expect(dayState(k).nos).toHaveLength(1); });
});

describe('a thought', () => {
  const run = async (answers: Parameters<typeof claude>[0], d = woke) => { const k = store(), c = claude(answers); turnOn(k, true, 0); const ok = await think(d, { kept: k, key: 'k', model: 'claude-opus-5-5', why: 'a new day begins', fetchFn: c.fetchFn, now: () => d.now }); return { k, ok, sent: c.sent, s: dayState(k) }; };
  const one = costOf('claude-opus-5-5', { input_tokens: 3000, output_tokens: 800 });
  it('looks something up, uses its figure by name, and stands on Home', async () => {
    const r = await run([{ look: { what: 'training', from: '', to: '', words: 'row' } }, answer(page({ line: 'Pull today. You rowed {today_lift_last} last time.' }))]);
    expect([r.ok, line(r.k, woke), r.s.book]).toEqual([true, 'Pull today. You rowed 62 kg x 10 last time.', ['Short and dry works.']]);
    expect(JSON.stringify(r.sent[1].messages[2])).toMatch(/Barbell Row, Thursday 2026-12-03: \{r\d+=60 kg × 10\}/);
    expect(r.s.month.usd).toBeCloseTo(2 * one);
  });
  it('sends a wrong line back once, and leaves out what is still wrong', async () => {
    const bad = page({ line: 'You slept 7 hours.' }), r = await run([answer(bad), answer(bad, page({ from: '11:00', to: '12:00', line: 'Good luck today.' }))]);
    expect(JSON.stringify(r.sent[1].messages.at(-1))).toContain('written by hand');
    expect([r.sent.length, r.s.pages.map((p: Page) => p.line)]).toEqual([2, ['Good luck today.']]);
  });
  it('keeps the first answer when the second never comes', async () => { const r = await run([answer(page(), page({ from: '08:00', to: '09:00' })), 'offline']); expect([r.ok, r.s.pages.length]).toEqual([true, 1]); });
  it('knows silence from failure', async () => {
    const quiet = await run([answer()]), off = await run(['offline']), busy = await run([503]);
    expect([line(quiet.k, woke), line(off.k, woke), line(busy.k, woke)]).toEqual(['silent', 'own words', 'own words']);
    expect(off.s.tries[0].free).toBe(true);
    expect([due(off.s, later(7, 2), undefined, true), !!due(off.s, later(7, 6), undefined, true)]).toEqual([undefined, true]);
  });
  it('counts an answer that was lost on the way', async () => {
    const k = store(); let t = woke.now; turnOn(k, true, 0);
    await think(woke, { kept: k, key: 'k', model: 'claude-opus-5-5', why: 'x', now: () => t, fetchFn: (async () => { t += 30_000; throw new Error('gone'); }) as unknown as typeof fetch });
    expect([dayState(k).month.usd, dayState(k).tries[0].free]).toEqual([0.07, undefined]);
  });
  it('holds a no to a subject, whatever the Coach writes', async () => {
    const k = store(), c = claude([answer(page()), answer(page())]); turnOn(k, true, 0); strike(k, { id: 'old', about: 'night' } as Page, 'Short night.', 'subject', '2026-12-10');
    expect(await think(woke, { kept: k, key: 'k', model: 'claude-opus-5-5', why: 'x', fetchFn: c.fetchFn, now: () => woke.now })).toBe(false);
    expect(JSON.stringify(c.sent[0].messages)).toContain('Nothing more about night');
  });
  it('is told what it said, what came of it, and never what was off the record', () => {
    const k = thoughtful(), d = later(11, 0, [food(17, 8, 0, 'breakfast', 'Skyr', 30, 400)]), facts = factsOf(d);
    seen(k, woke, dayState(k).pages[0], factsOf(woke));
    expect(message(d, { why: 'x', facts, names: new Names(facts.list), state: dayState(k), wrote: [] })).toMatch(/07:00: "\{r\d+=7:40\} asleep, a good one\." -> they did it after/);
  });
  it('is told the brief of a line they opened', () => {
    const k = store(), p = check(woke, [page({ brief: 'Eat before you go.' })]).pages[0], facts = factsOf(woke), told = () => message(woke, { why: 'x', facts, names: new Names(facts.list), state: dayState(k), wrote: [] });
    seen(k, woke, p, facts);
    expect(told()).not.toContain('Eat before you go.');
    opened(k, p.id, woke.now);
    expect(told()).toContain('(then: "Eat before you go.") -> they opened more');
  });
  it('knows which sentences stood on the screen, and which waited behind the tap', () => {
    const k = store(), p = check(woke, [page({ brief: 'Eat before you go. Sleep after.' })]).pages[0], facts = factsOf(woke), told = () => message(woke, { why: 'x', facts, names: new Names(facts.list), state: dayState(k), wrote: [] });
    seen(k, woke, p, facts); stood(k, p.id, 1); stood(k, p.id, 0);
    expect(told()).toContain('a good one. Eat before you go."'); expect(told()).not.toContain('Sleep after.');
    opened(k, p.id, woke.now);
    expect(told()).toContain('(then: "Sleep after.")');
  });
});

describe("the phone build's own page", () => {
  it('fits on Home, so the app takes it: its check would refuse it two hours into the build', () => {
    const made = readFileSync('tools/native-app/data-proof.mjs', 'utf8'), line = /const line = '(Push is done[^']+)'/.exec(made)![1].replace('{weight}', '100.8 kg'), brief = /brief: '(Every set[^']+)'/.exec(made)![1];
    expect(line.length).toBeLessThanOrEqual(LINE);
    expect(`${line} ${brief}`.length).toBeLessThanOrEqual(HOLDS);
  });
});
