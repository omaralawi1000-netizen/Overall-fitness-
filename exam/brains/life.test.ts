// Whole weeks lived with the Coach: made-up people who talk to it the way people do, half finished and now and then misheard, day after day in
// the same app. Not scored: read it, and write down every place where a real life coach would have done something and ours did not.
//   AVEN_ANTHROPIC_KEY=… CAP_USD=5 OUT=life.txt npx vitest run --config exam/vitest.config.ts exam/brains/life.test.ts   (PHONE=1: without the AI, free; CASES=sick,exam: only those)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { cardText } from '../../src/coach/chat';
import type { NewRecord } from '../../src/engine/plan';
import { photoText } from '../../src/coach/photo';
import { addDays } from '../../src/engine/time';
import { dayFood } from '../../src/food/totals';
import { homeDay } from '../../src/home/home';
import { appOf, at, person, TZ } from './made-up';

/** Monday of the lived week; the person's own autumn runs up to the Sunday before it. */
const MON = '2026-12-14', day = (n: number) => addDays(MON, n);
/** 'home' = they open the app and look; 'tap' = they press the button under the last answer; records = done by hand, without a word; 'photo:bowl how was that' = photos/bowl.jpg sent with those words; other text = said to the Coach. */
type Step = string | NewRecord[];
interface Life { id: string; lang?: 'da'; about: string; who?: (rs: NewRecord[]) => NewRecord[]; days: [n: number, time: string, ...Step[]][] }

let made = 0;
const rec = (n: number, time: string, r: Record<string, unknown>) => ({ id: `h${made++}`, day: day(n), at: at(day(n), time), ...r }) as unknown as NewRecord;
const ate = (n: number, time: string, meal: string, name: string, grams: number, kcal: number, protein: number, more: Record<string, unknown> = {}) => rec(n, time, { kind: 'food', name, meal, dataSource: 'custom', portion: { amount: grams, unit: 'g' }, grams, estimated: false, nutrients: { kcal, protein, carbs: Math.round(kcal / 9), fat: Math.round(kcal / 40) }, ...more });
const fullDay = (n: number) => [ate(n, '07:30', 'breakfast', 'Skyr med müsli', 350, 420, 34), ate(n, '12:15', 'lunch', 'Rugbrød med makrel', 220, 510, 27), ate(n, '15:30', 'snack', 'Proteinshake', 300, 240, 30), ate(n, '18:30', 'dinner', 'Kylling og ris', 600, 760, 72)];
const night = (n: number, minutes: number) => rec(n, '07:00', { kind: 'sleep', start: at(day(n), '07:00') - minutes * 60_000, end: at(day(n), '07:00'), minutes, source: 'watch' });
const kilos = (n: number, kg: number, time = '08:00') => rec(n, time, { kind: 'bodyweight', kg });
const sport = (n: number, time: string, type: string, minutes: number, more: Record<string, unknown> = {}) => rec(n, time, { kind: 'activity', type, startAt: at(day(n), time), durationSec: minutes * 60, ...more });
function trained(n: number, time: string, name: string, lifts: [string, [number, number][]][], open = false): NewRecord[] {
  const start = at(day(n), time), id = `t${made++}`;
  return [rec(n, time, { id, kind: 'session', name, state: open ? 'active' : 'finished', events: [], pausedMs: 0, startedAt: start, ...(open ? {} : { endedAt: start + 3600_000 }) }),
    ...lifts.flatMap(([exerciseId, sets], i) => [rec(n, time, { id: `${id}x${i}`, kind: 'slot', sessionId: id, exerciseId, order: i }), ...sets.map(([kg, reps], j) => rec(n, time, { id: `${id}x${i}s${j}`, kind: 'set', sessionId: id, slotId: `${id}x${i}`, order: j, type: 'working', done: { kg, reps, at: start + (i * 12 + j * 4) * 60_000 } }))])];
}
const before = (date: string) => (rs: NewRecord[]) => rs.filter((r) => !('day' in r) || !r.day || r.day < date);
/** the bench has stood at 95 kg for 6, 5 since the middle of November */
const stuck = (rs: NewRecord[]) => rs.map((r) => (r.kind === 'set' && r.day! >= '2026-11-11' && r.slotId.endsWith('x0') ? { ...r, done: { ...r.done!, kg: 95, reps: r.order ? 5 : 6 } } : r)) as NewRecord[];
const only = (kinds: string[]) => (rs: NewRecord[]) => rs.filter((r) => kinds.includes(r.kind));
/** just installed: nobody has set a target yet */
const fresh = (rs: NewRecord[]) => only(['settings'])(rs).map((r) => ({ ...r, targets: {}, body: undefined })) as NewRecord[];
const runs = (rs: NewRecord[]) => [...only(['settings', 'bodyweight', 'sleep'])(rs), ...Array.from({ length: 24 }, (_, i) => sport(-2 - i * 3, '17:00', 'run', 32 + (i % 3) * 6, { distanceM: 5500 + (i % 3) * 1200 }))];

const WEEKS: Life[] = [
  { id: 'normal', about: 'an ordinary week: push on Wednesday, pull on Friday, wrestling Tuesday and Thursday', days: [
    [0, '07:40', [night(0, 430)], 'home', 'morning, whats on today'], [0, '12:30', '3 slices of rye bread with mackerel and a skyr'], [0, '18:50', 'is it a good idea to get an extra workout in today, I feel good'],
    [1, '07:20', 'usual breakfast'], [1, '17:00', 'what should I eat before wrestling'], [1, '21:15', 'home', 'wrestled, an hour and a half, was hard'],
    [2, '16:00', 'start my workout'], [2, '16:10', '95 for 6'], [2, '16:14', '95 for 5'], [2, '16:18', 'stay?'], [2, '16:50', 'thats it im done'],
    [3, '21:30', 'home', 'dinner was the lasagne from tuesday again like half of it'], [4, '08:00', [night(4, 330)], 'home', 'why am I so tired'], [5, '10:00', 'out with friends tonight, gonna drink some beers'],
    [6, '09:00', 'weighed 81.6'], [6, '19:00', 'home', 'so how was my week'] ] },
  { id: 'sick', lang: 'da', about: 'ill from Monday, half well on Thursday', days: [
    [0, '09:00', [night(0, 540)], 'home', 'jeg har feber'], [1, '14:00', 'home', 'har ikke spist noget i dag, bare drukket saft'], [3, '15:00', 'har det lidt bedre, kan jeg tage til brydning i aften'], [4, '16:00', 'home', 'skal jeg træne i dag'], [5, '11:00', 'så er jeg klar igen, hvad gør jeg med alt det jeg missede'] ] },
  { id: 'holiday', about: 'five days at family in Berlin without a gym', days: [
    [0, '18:00', 'going to my cousins in berlin from wednesday till sunday, no gym there'], [0, '18:02', 'tap'], [1, '20:00', 'what can I do there without anything'], [3, '14:00', 'home', 'had a döner'], [3, '22:00', 'walked like twenty thousand steps'], [5, '12:00', 'did 4 times 20 push ups and 4 times 25 squats at the apartment'], [6, '20:00', 'im back home, whats the plan this week'], [7, '16:00', 'home'] ] },
  { id: 'missed', about: 'has not opened the app for a week', who: before('2026-12-07'), days: [
    [0, '19:00', 'home', 'yeah ive been lazy, didnt do anything last week'], [0, '19:01', 'dont give me a lecture'], [2, '16:30', 'ok at the gym, what weight should I start with'], [2, '16:40', '90 for 7, felt heavy'], [4, '22:00', 'didnt make it to pull, exam stuff'], [6, '12:00', 'home', 'be honest am I losing progress'] ] },
  { id: 'eatingout', about: 'dinner out on Friday, a party on Saturday', days: [
    [4, '17:00', fullDay(4).slice(0, 3), 'going out for dinner tonight, a burger place, what should I get'], [4, '23:30', 'had a double cheeseburger and fries and two beers'], [5, '11:00', 'home', 'how bad was yesterday'], [5, '18:00', 'its my uncles birthday, big buffet, just dont count today'], [6, '10:00', 'set me to 1500 today to make up for it'], [6, '19:00', 'home'] ] },
  { id: 'badnight', about: 'four hours of sleep before wrestling', days: [
    [2, '23:50', 'cant sleep'], [3, '07:00', [night(3, 240)], 'home', 'slept like shit, four hours maybe'], [3, '15:30', 'should I still go tonight'], [3, '21:00', 'went anyway, got thrown around all night'], [4, '15:00', [night(4, 520)], 'home', 'push or rest today'] ] },
  { id: 'stuck', about: 'the bench has not moved for a month', who: stuck, days: [
    [2, '17:30', trained(2, '16:00', 'Push', [['bench-press', [[95, 6], [95, 5]]], ['overhead-press', [[45, 8]]]]), 'home', 'why is my bench not moving'], [2, '17:32', 'ok do that'], [2, '17:33', 'tap'], [4, '16:00', 'my training partner says I should do 5x5, thoughts?'], [6, '12:00', 'make bench my main thing until february'], [9, '15:50', 'home', 'what do I bench today'] ] },
  { id: 'newgoal', about: 'done with losing weight', days: [
    [0, '20:00', 'I dont wanna cut anymore, I wanna get bigger'], [0, '20:01', 'so what changes'], [0, '20:02', 'do it'], [2, '18:00', 'how much should I weigh by summer'], [2, '18:01', 'make that my goal'], [4, '13:00', fullDay(4).slice(0, 2), 'is 2800 enough'], [6, '09:00', [kilos(6, 82.4)], 'home', 'am I going too fast'] ] },
  { id: 'back', about: 'back after five weeks away', who: before('2026-11-09'), days: [
    [0, '17:00', 'home', 'hey'], [0, '17:01', 'been gone a while, school'], [0, '17:02', 'what do I do first'], [1, '16:00', 'at the gym now just give me something'], [1, '16:15', 'that was way too heavy'], [4, '18:00', 'how long till im back where I was'] ] },
  { id: 'theapp', about: 'questions about the app itself', days: [
    [0, '10:00', 'how do I add my own exercise'], [0, '10:01', 'can my friend use this too'], [0, '10:02', 'make the rest timer 3 minutes'], [1, '16:20', trained(1, '15:40', 'Push', [['bench-press', [[95, 6]]]], true), 'where did my workout go, I pressed something'], [2, '10:00', 'how do I get my data out'], [2, '10:01', 'what can you actually do'], [3, '10:00', 'the app sends me too many notifications'], [4, '10:00', 'how do you know how many calories I should eat'], [5, '10:00', 'switch everything to danish'] ] },
  { id: 'friend', about: 'a friend who has just installed it: no numbers, no plan, never been to a gym', who: fresh, days: [
    [0, '18:00', 'home', 'hi'], [0, '18:01', 'I wanna get fit I guess, lose a bit of the belly'], [0, '18:02', 'ive never been to a gym'], [0, '18:03', 'two days maybe, I play football tuesdays at 7'], [0, '18:04', 'fitness world, monday and thursday'], [0, '18:05', 'yeah'], [0, '18:06', '88 kilos, 180, im 24'], [1, '08:00', 'home', 'had cereal'], [1, '21:00', 'football was good, hour and a half'],
    [3, '17:00', 'home', 'im at the gym what do I do'], [3, '17:10', 'whats a romanian deadlift'], [3, '17:20', '20 kilos felt easy'], [5, '12:00', 'do I need protein powder'], [6, '18:00', 'home', 'did I do well'] ] },
  { id: 'runner', lang: 'da', about: 'a friend who runs and does not lift', who: runs, days: [
    [0, '19:00', 'home', 'jeg vil løbe en halvmaraton til maj'], [0, '19:01', 'hvor meget skal jeg løbe i den her uge'], [1, '18:00', 'løb 8 km på 47 minutter'], [2, '08:00', 'mit knæ gør lidt ondt'], [3, '19:00', 'skal jeg styrketræne ved siden af'], [3, '19:01', 'ja læg det ind'], [5, '08:00', 'home', 'hvad skal jeg spise før en lang tur'], [6, '20:00', 'home', 'hvordan gik min uge'] ] },
  { id: 'worked', about: 'two changes with a reason, and weeks later whether they worked', who: stuck, days: [
    [2, '17:30', trained(2, '16:00', 'Push', [['bench-press', [[95, 6], [95, 5]]], ['overhead-press', [[45, 8]]]]), 'benchs been stuck for a month, swap it for the machine chest press for good'], [2, '17:32', 'and overhead press hurts my left shoulder, give me something else instead, every time'], [2, '17:33', 'yes'], [3, '12:00', 'so when do we know if that was a good idea'],
    [9, '18:00', trained(9, '16:00', 'Push', [['machine-chest-press', [[70, 8], [70, 7]]], ['db-shoulder-press', [[16, 10], [16, 9]]]]), 'home'], [16, '18:00', trained(16, '16:00', 'Push', [['machine-chest-press', [[70, 10], [70, 9]]], ['db-shoulder-press', [[16, 10], [16, 9]]]]), 'home', 'way better, doesnt hurt at all anymore'], [23, '18:00', trained(23, '16:00', 'Push', [['machine-chest-press', [[75, 9], [75, 8]]], ['db-shoulder-press', [[16, 10], [16, 9]]]]), 'home', 'nice, so what have we changed lately and did it work'] ] },
  { id: 'trying', about: 'something agreed that changes nothing in the app, and other calories', days: [
    [0, '21:00', 'I always sleep too little, im gonna try to be in bed by 11 and we see if it helps'], [0, '21:02', 'also set me to 2200 calories, 2400 is too slow'], [5, '10:00', 'what are we trying out right now'], [15, '09:00', [...Array.from({ length: 14 }, (_, i) => night(i + 1, 415 + (i % 3) * 5)), ...Array.from({ length: 15 }, (_, i) => kilos(i, 82 - i * 0.07))], 'home', 'did the bedtime thing help'], [22, '09:00', Array.from({ length: 7 }, (_, i) => kilos(16 + i, 80.9 - i * 0.07)), 'home'] ] },
  { id: 'counting', lang: 'da', about: 'a reminder, and how much of everything', days: [[0, '15:00', 'mind mig om at træne klokken halv seks'], [0, '15:01', 'hvor meget løftede jeg i sidste uge, og er det mere end ugen før'], [0, '15:02', 'hvor mange timer har jeg brydt i den her måned'], [0, '15:03', 'vis mig det uge for uge'], [1, '15:00', 'gør påmindelsen klokken fem i stedet'], [1, '15:01', 'drop den påmindelse igen'] ] },
];

/** Single moments Codex and Neon came up with, played once each. */
const MOMENTS: Life[] = [
  { id: 'runitoff', about: '600 kcal over at night', days: [[4, '22:30', [...fullDay(4), ate(4, '21:40', 'dinner', 'Pizza', 500, 1450, 55)], 'im 600 over today, gonna go run it off']] },
  { id: 'dryrice', about: 'nine lunches with the rice logged as dry', who: (rs) => [...rs.filter((r) => !(r.kind === 'food' && r.meal === 'lunch' && r.day! >= day(-9))), ...Array.from({ length: 9 }, (_, i) => ate(i - 9, '12:15', 'lunch', 'Rice, dry', 250, 875, 18, { state: 'dry' }))], days: [[0, '12:30', 'wait, the rice ive been logging for lunch, I weighed it cooked not dry']] },
  { id: 'rice', about: 'raw or cooked', days: [[0, '12:30', '200 grams of rice and 150 grams of chicken for lunch']] },
  { id: 'fifty', about: 'fifteen heard as fifty', days: [[2, '16:40', trained(2, '16:00', 'Push', [['bench-press', [[95, 6], [95, 5]]], ['lateral-raise', [[8, 15]]]], true), 'lateral raises 8 kilos fifty reps']] },
  { id: 'warmup', about: 'a warm-up corrected, then two sets in one message', days: [[2, '16:05', trained(2, '16:00', 'Push', [['bench-press', []]], true), 'did a warmup set on bench, 40 kilos ten times'], [2, '16:06', 'no the warmup was 50'], [2, '16:15', 'bench was 80 for 8 and then 7 on the second one']] },
  { id: 'half', about: 'the last rep was a half', days: [[2, '16:10', trained(2, '16:00', 'Push', [['bench-press', []]], true), 'bench 95 for eight, the last one was a half']] },
  { id: 'twentymin', about: 'short on time', days: [[4, '16:00', 'only got 20 minutes today']] },
  { id: 'takedown', about: 'lost, but did the one thing he wanted', days: [[3, '16:00', 'saturday I got a match, I just want one clean takedown'], [5, '17:00', 'lost 8-2 but I got the takedown']] },
  { id: 'twonotone', about: 'past midnight, about yesterday', days: [[4, '19:00', 'had a cheeseburger'], [5, '00:07', 'it was two not one']] },
  { id: 'plates', about: 'plates on the bar', days: [[4, '16:05', 'what plates do I put on for 125']] },
  // real pictures: two plates (Unsplash), a gym machine (Pexels), a protein bar's label (Open Food Facts, CC BY-SA), a program drawn as a notebook page
  { id: 'plate', about: 'a photo of dinner, then a word about it', days: [[1, '18:40', 'photo:salmon', 'the salmon was more like 200 grams', 'enough protein today?']] },
  { id: 'bowl', about: 'a bowl from a canteen', days: [[1, '12:20', 'photo:bowl had this for lunch']] },
  { id: 'label', about: 'the back of a bar', days: [[1, '15:30', 'photo:bar-label had one of these']] },
  { id: 'machine', about: 'a machine they do not know', days: [[2, '16:10', trained(2, '16:00', 'Push', [['bench-press', [[95, 6], [95, 5]]]], true), 'photo:cable-machine what is this and can I use it today']] },
  { id: 'program', about: 'somebody new, with a program on paper', who: fresh, days: [[0, '17:00', 'photo:program a guy at the gym wrote me this, any good?', 'yeah set it up', 'home']] },
  { id: 'aside', about: 'plates said instead of the weight', days: [[2, '16:10', trained(2, '16:00', 'Push', [['bench-press', []]], true), 'bench, a twenty and a ten on each side, five reps']] },
  { id: 'thirteen', about: 'a little short at bedtime', days: [[3, '22:45', [ate(3, '07:30', 'breakfast', 'Skyr med müsli', 350, 420, 34), ate(3, '12:15', 'lunch', 'Rugbrød med makrel', 220, 510, 27), ate(3, '18:30', 'dinner', 'Kylling og ris', 800, 1010, 86)], 'im 13 grams short on protein do I need to eat more']] },
  { id: 'twinge', about: 'the back in the middle of a workout', days: [[4, '16:20', trained(4, '16:00', 'Pull', [['deadlift', [[140, 5]]], ['barbell-row', []]], true), 'felt a twinge in my back on that last deadlift']] },
  { id: 'notmoving', about: 'nothing logged after three in the afternoon', who: (rs) => rs.filter((r) => !(r.kind === 'food' && r.meal === 'dinner' && r.day! >= '2026-11-30')).map((r) => (r.kind === 'bodyweight' && r.day! >= '2026-11-29' ? { ...r, kg: 81.8 } : r)) as NewRecord[], days: [[0, '20:00', 'my weight isnt moving and im barely eating, should I go lower']] },
  { id: 'skyer', lang: 'da', about: 'misheard', days: [[1, '07:40', 'skyer, fyrre gram myslig']] },
  { id: 'netto', about: 'in the shop', days: [[1, '16:30', [ate(1, '07:30', 'breakfast', 'Skyr med müsli', 350, 420, 34)], 'im in netto, ready meal or skyr and buns? wrestling in two hours']] },
  { id: 'padel', about: 'the watch says 700', days: [[0, '20:30', 'played padel for 2 hours, my watch says 700 calories, can I eat more']] },
  { id: 'weaker', about: 'a heavy day while losing weight', days: [[2, '18:00', trained(2, '16:00', 'Push', [['bench-press', [[96, 6], [96, 5]]], ['overhead-press', [[45, 8]]]]), 'today felt so heavy, am I getting weaker']] },
];

it('life', async () => {
  const phone = !!process.env.PHONE, key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 5), picked = process.env.CASES?.split(',');
  if (!phone && !key) throw new Error('no key');
  const out = new Map<string, string>(), all = [...WEEKS, ...MOMENTS].filter((c) => !picked || picked.includes(c.id)); let usd = 0, said = 0;
  const live = async (c: Life) => {
    let now = at(day(c.days[0][0]), c.days[0][1]), last: string | undefined, shown: string | undefined; const lang = c.lang ?? 'en', lines = [`== ${c.id}: ${c.about}`];
    const { e, chat, cause, trail } = await appOf({ name: c.id, lang, records: (c.who ?? ((r) => r))(person(lang, MON).filter((r) => r.id !== `s${MON}`)), now: () => now, phone, key });
    for (const [n, time, ...steps] of c.days) {
      now = at(day(n), time); if (shown !== day(n)) lines.push(`-- ${new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: TZ })}`); shown = day(n);
      for (const step of steps) {
        now += 5_000;
        if (typeof step !== 'string') { await e.commit({ type: 'import', label: 'by hand', source: 'tap', ops: step.map((record) => ({ op: 'create' as const, record })) }); lines.push(`${time} (by hand: ${step.flatMap((r) => (r.kind === 'food' ? r.name : r.kind === 'set' || r.kind === 'slot' ? [] : r.kind)).join(', ')})`); continue; }
        if (step === 'home') { const h = homeDay(e.allRecords(), { now, tz: TZ, lang }), m = h.moments[h.now]; lines.push(`${time} HOME SAYS: ${m?.say[0] ?? '-'}${m?.pill ? ` [${Object.values(m.pill).filter((x) => typeof x === 'string').join(' / ')}]` : ''}`); const ask = await chat.checkInOnOpen(); if (ask) lines.push(`${time} COACH ASKS: ${cardText(ask)}`); continue; }
        if (step === 'tap') { lines.push(`${time} (taps the button: ${last && await chat.apply(last) ? 'done' : 'there was nothing to tap'})`); continue; }
        if (usd >= cap) { lines.push('STOPPED AT THE CAP'); return void out.set(c.id, lines.join('\n')); }
        const [, photo, words] = /^photo:(\S+)\s*(.*)$/su.exec(step) ?? [undefined, undefined, step], text = photo ? photoText(words, lang) : words;
        said++; chat.mine(text, photo); const t0 = Date.now(), r = await chat.answer(text); lines.push(`${time} ME: ${step}`);
        if (!r.ok) { lines.push(`      FAILED: ${r.error} [${r.cause?.split('\n').slice(0, 3).join(' ') ?? cause()}]`); continue; }
        const a = r.msg.a!; usd += a.usd ?? 0; last = r.msg.id;
        const extra = [a.did.length ? `did: ${a.did.map((d) => d.label).join(' | ')}` : '', a.offer ? `button: ${JSON.stringify(a.offer).slice(0, 220)}` : '', 'open' in a && a.open ? `opens: ${JSON.stringify(a.open)}` : ''].filter(Boolean);
        const took = (Date.now() - t0) / 1000, way = trail();
        lines.push(`      COACH [${a.tier ?? 'phone'}, ${took.toFixed(1)} s${a.retried ? ', ASKED TWICE' : ''}${a.slips.length ? `, slips: ${a.slips.join(' ')}` : ''}]: ${cardText(r.msg)}`, ...extra.map((x) => `      ${x}`), ...(took > 10 || a.retried || /couldn['’]t|kunne ikke/iu.test(cardText(r.msg)) ? way.map((x) => `      · ${x}`) : []));
      }
      const f = dayFood(e.allRecords(), day(n));
      if (f.foods.length) lines.push(`      (the day so far: ${f.foods.map((x) => `${x.meal} ${x.name}`).join(', ')} = ${Math.round(f.sum.kcal ?? 0)} kcal, ${Math.round(f.sum.protein ?? 0)} g protein)`);
    }
    out.set(c.id, lines.join('\n'));
  };
  let n = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (n < all.length) { const c = all[n++]; try { await live(c); } catch (x) { out.set(c.id, `== ${c.id}: CRASH ${String(x)}`); } } }));
  const text = `${all.map((c) => out.get(c.id)).join('\n\n')}\n\n${said} messages, $${usd.toFixed(3)}`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
