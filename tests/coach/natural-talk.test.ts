// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { Op } from '../../src/engine/plan';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

/**
 * Omar, 29 Dec: talking to the Coach must feel natural, "and it's not only this, many examples that I haven't thought of".
 * These lines were written by a helper that had not seen the code, as people talk: half sentences, misheard words, changes of
 * mind. Each says what must be in the log afterwards. Without a key the phone does it all itself; with a key it does only what
 * is plain and leaves the rest to the Coach, so there the log is either right or untouched.
 */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });

const DAY = '2026-11-03', planned = (n: number, p: { kg?: number; reps: number }) => Array.from({ length: n }, () => ({ planned: p }));

/** One person on a Tuesday at 12:30: yesterday's food, a weight, Legs on Wednesday and Push on Friday; W, WS and G with Push open. */
async function person(where: string, key = false) {
  const { e, c } = await fresh(); engines.push(e);
  const lang = where.endsWith('da') ? 'da' as const : 'en' as const, kind = where.replace(/da$/u, ''), t0 = Date.parse(`${DAY}T12:30:00+01:00`);
  const item = (id: string, exerciseId: string, kg: number) => ({ id, exerciseId, sets: 3, reps: [8, 8], kg, restSec: 120 });
  await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [
    { op: 'create', record: { id: 'push', kind: 'routine', name: 'Push', items: [item('p1', 'bench-press', 80)] } }, { op: 'create', record: { id: 'legs', kind: 'routine', name: 'Legs', items: [item('l1', 'back-squat', 100)] } },
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 3: 'legs', 5: 'push' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} } }] as unknown as Op[] });
  let asked = 0, talk = newTalk();
  const say = async (text: string, o: { key?: boolean; lang?: 'en' | 'da' } = {}) => {
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang: o.lang ?? lang, noKey: !(o.key ?? key), ask: async () => { asked++; return { error: 'the Coach', usd: 0, ms: 0 }; } });
    c.tick(60_000);
    return r.ok ? r.answer.shown.text : '';
  };
  for (const [at, text] of [['2026-10-27T08:00', 'I weigh 82 kg'], ['2026-11-02T08:00', '200 g skyr and 60 g oats for breakfast'], ['2026-11-02T12:30', '200 g chicken and 200 g rice for lunch'], ['2026-11-02T18:30', '300 g pasta for dinner']] as const) {
    c.set(Date.parse(`${at}:00+01:00`)); await say(text, { key: false, lang: 'en' });
  }
  c.set(t0); talk = newTalk();
  if (kind === 'W' || kind === 'WS' || kind === 'G') await e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: c.now(), day: DAY, name: 'Push', slots: [
    { exerciseId: 'bench-press', restSec: 90, sets: planned(3, { kg: 80, reps: 8 }) }, { exerciseId: 'back-squat', restSec: 90, sets: planned(3, { kg: 100, reps: 5 }) }, { exerciseId: 'pull-up', restSec: 90, sets: planned(3, { reps: 8 }) }] }).ops });
  c.tick(60_000);
  if (kind === 'FM') talk.convo.push({ role: 'person', text: lang === 'da' ? 'hvor meget protein er der i 200 g kylling?' : 'how much protein is in 200 g chicken?' }, { role: 'coach', text: '62 g.' });
  for (const x of kind === 'WS' ? ['80 x 8'] : kind === 'FB' ? ['a latte', '200 g skyr'] : kind === 'WA' ? ['500 ml water'] : []) await say(x, { key: false });
  asked = 0;
  /** what the log holds of today, and of what was said today */
  const log = () => {
    const all = e.allRecords().filter((r) => !r.deleted), of = <K extends (typeof all)[number]['kind']>(k: K) => all.filter((r): r is Extract<(typeof all)[number], { kind: K }> => r.kind === k), plan = of('plan')[0].overrides ?? [];
    return [
      ...of('set').filter((s) => s.done).sort((a, b) => a.done!.at - b.done!.at || a.order - b.order).map((s) => `${e.get<'slot'>(s.slotId)!.exerciseId.replace('-press', '')}${s.type === 'warmup' ? '(w)' : ''} ${s.done!.kg ?? '-'}x${s.done!.reps}${s.done!.rpe ? `@${s.done!.rpe}` : ''}`),
      ...of('food').filter((f) => f.day === DAY || f.at > t0).map((f) => `${f.name.split(/[ ,]/u)[0].toLowerCase()} ${f.grams ?? f.ml} ${f.meal?.[0]}${(f.day ?? DAY) < DAY ? ' yday' : ''}`),
      ...of('water').map((w) => `water ${w.ml}`), ...of('bodyweight').filter((w) => w.at > t0).map((w) => `kg ${w.kg}`), ...of('healthDay').map((h) => `slept ${h.sleepMin}`),
      ...of('activity').map((a) => ['run', a.durationSec && a.durationSec / 60, a.distanceM].filter(Boolean).join(' ')),
      ...(plan.length ? [`plan ${plan.map((o) => `${o.routineId} ${o.date.slice(8)}`).join(', ')}`] : []),
    ].join(' + ') || '-';
  };
  return { say, log, asked: () => asked };
}

type Line = [where: string, log: string, ...said: string[]];
const DOES: Line[] = [
  // a workout is open, bench 80 kg × 8 is next
  ['W', 'bench 80x8', 'log that', 'yep thats done', 'got it', 'count it', 'tick it off', 'log bench press eighty kilos ate reps', 'lock that in', 'look that set please', 'finished',
    'can you log that?', 'did what you told me to', '8', 'yeah log it', 'go ahead and log that one', 'did all eight', 'got all of them', 'that one went up easy, log it', 'nailed it',
    'log it, felt like an 8', 'save that set', 'that\'s my first set done', 'bench done'],
  ['W', 'bench 80x9', 'log it but log one more rep', 'smashed it, one extra', 'okay so um that was the eighty and I think I got nine, yeah nine', 'log it as ten no sorry nine reps',
    'put me down for nine'],
  ['W', 'bench 80x6', 'ok put that one in but i only got six', 'log it with two less', 'log this set but only 6 reps'],
  ['W', 'bench 80x10', 'uh I had two more in me so I did ten', 'I managed 10'],
  ['W', 'bench 80x7', 'failed on the last rep so seven', 'one rep short', 'my spotter helped on the last one so call it seven', 'only 7 this time, log it', 'I did one less than planned'],
  ['W', 'bench 82.5x8', 'did it with 82 and a half instead same reps', 'add two and a half kilos to that and log it', 'add it but make it 82.5'],
  ['W', 'bench 85x5', 'eighty five for five'],
  ['W', 'bench 75x8', 'log that set no wait I went down to 75 but I got all eight', 'could you mark this one as done for me, dropped five kilos though'],
  ['W', 'bench 80x8 + bench 80x8', 'done and done, both sets, same thing', 'log 2 sets'],
  ['W', 'bench 80x8 + bench 80x6', 'two sets first one eight second one six'],
  ['W', 'bench(w) 40x12', 'that was just a warm up 40 kilos for 12'],
  ['W', 'bench(w) 20x15', 'warmed up with the empty bar like fifteen times'],
  ['W', 'bench 80x5', 'couldnt finish got stuck at 5', 'same weight just 3 fewer reps than it says'],
  ['W', 'bench 80x8@7', 'easy. what it says, rpe 7'],
  ['W', 'bench 80x8 + bench 80x8 + bench 80x8', 'three sets of eight at eighty all done'],
  ['W', 'bench 80x8 + bench 60x11', 'did eight then dropped to 60 and got another eleven'],
  ['W', 'bench 77.5x8', 'log my set at 77.5'],
  ['W', 'bench 85x8', 'log that with 5 kilos more', 'log it at 85'],
  ['W', 'bench 80x10 + bench 80x10 + bench 80x10', 'log 3 sets of 10'],
  // a workout is open, bench 80 kg × 8 is next, in Danish
  ['Wda', 'bench 80x8', 'log den', 'så er den i kassen', 'log det', 'den er taget', 'log sættet', 'færdig med det sæt'],
  ['Wda', 'bench 80x9', 'skriv den ned men jeg tog lige en ekstra', 'log det, men med én rep mere', 'jeg fik ni'],
  ['Wda', 'bench 80x6', 'jeg fik kun seks denne gang', 'kun seks'],
  ['Wda', 'bench 82.5x8', 'den er taget med to en halv kilo mere på', 'skriv 82,5 i stedet'],
  ['Wda', 'bench 80x7', 'færdig, øh nej vent, der var kun syv'],
  ['Wda', 'bench 80x8 + bench 80x8', 'begge sæt er klaret, otte og otte', 'to sæt klaret'],
  ['Wda', 'bench(w) 50x10', 'bare opvarmning, halvtreds kilo ti gange'],
  ['Wda', 'bench 85x5', 'femogfirs kilo fem reps'],
  // … and one set of it is just logged
  ['WS', 'bench 80x8 + bench 80x8', 'another one', 'same again', 'next ones done too', 'again', 'next set done'],
  ['WS', 'bench 80x7', 'that was actually 7', 'you logged one rep too many', 'no not 8, 7'],
  ['WS', '-', 'scratch that', 'take that off I havent done it yet', 'delete the set I just did', 'just delete my old set', 'you know what, just delete my last set', 'remove that set',
    'delete that last one please', 'forget that one', 'undo', 'can you delete my last set'],
  ['WS', 'bench 80x9', 'make it nine', 'no, one more rep', 'I meant 9 reps'],
  ['WS', 'bench 85x8', 'the last one was heavier, 85', 'oops I meant 85 kilos'],
  ['WS', 'bench 80x8 + bench 80x5', 'and again but only got five this time'],
  ['WS', 'bench 82.5x8', 'oh I forgot, there was 2.5 more on the bar for that', 'it was actually 82.5'],
  ['WS', 'bench 70x10', 'undo that, it was 70 for 10'],
  ['WS', 'bench 80x8 + bench 80x6', 'ditto minus two reps', 'log another but with 6'],
  ['WS', 'bench 80x8 + bench 82.5x6', 'right second set, went up to eighty two point five, got six'],
  ['WS', 'bench(w) 80x8', 'that ones a warm up not a real set'],
  ['WS', 'bench 80x8 + bench 80x10', 'one more set same weight, ten reps'],
  ['WS', 'bench 36.29x8', 'wait no thats wrong it was pounds, 80 pounds'],
  ['WS', 'bench 80x9 + bench 80x7', 'fix the last one to 9 and then log this one as 7'],
  ['WS', 'bench 80x10', 'change it to 10 reps'],
  ['WS', 'bench 80x8 + bench 80x7', 'same but one rep less'],
  // … and one set of it is just logged, in Danish
  ['WSda', 'bench 80x8 + bench 80x8', 'en til', 'en gang til'],
  ['WSda', 'bench 80x8 + bench 80x7', 'samme igen men kun syv'],
  ['WSda', 'bench 80x9', 'nej der var ni'],
  ['WSda', '-', 'fjern den sidste igen', 'slet det sidste sæt', 'fortryd', 'slet mit gamle sæt', 'glem det sæt'],
  ['WSda', 'bench 85x8', 'ret den lige til femogfirs kilo', 'det var 85'],
  ['WSda', 'bench 80x7', 'nej det var kun syv'],
  ['WSda', 'bench 80x8 + bench 80x6', 'log en mere med 6'],
  // no workout, and yesterday had skyr with oats, chicken with rice, and pasta
  ['F', 'kyllingebryst 200 l + ris 200 l', 'log the same food as yesterday from lunch today', 'same lunch as yesterday', 'had the chicken and rice again',
    'repeat last nights dinner no actually repeat lunch', 'I had the same thing for lunch as yesterday'],
  ['F', 'skyr 200 b', 'yesterdays breakfast but no oats'],
  ['F', 'skyr 200 b + havregryn 60 b', 'copy breakfast over from yesterday', 'the usual sky are and oats for breakfast like yesterday',
    'can you just put in the same breakfast I had yesterday', 'same breakfast as yesterday', 'log my usual breakfast', 'repeat breakfast'],
  ['F', 'kyllingebryst 200 l + ris 100 l', 'lunch was the same as yesterday except I only ate half the rice'],
  ['F', 'pasta 300 l', 'im eating the leftover pasta from last night for lunch, put it in'],
  ['F', 'skyr 200 b + havregryn 60 b + banan 120 b', 'same breakfast plus a banana'],
  ['F', 'skyr 200 b + havregryn 60 b + kyllingebryst 200 l + ris 200 l + pasta 300 d', 'log everything I ate yesterday'],
  ['F', 'kyllingebryst 100 l + ris 100 l', 'half of yesterdays lunch'],
  ['F', 'kyllingebryst 200 l + kartoffel 200 l', 'do yesterday\'s lunch again but swap the rice for potatoes, same amount'],
  ['F', 'kyllingebryst 200 d + ris 200 d', 'yesterday lunch today as dinner please'],
  ['F', 'kyllingebryst 200 l', 'chicken like yesterday, skip the rice', 'same as yesterday for lunch but without rice'],
  ['F', 'skyr 200 b + havregryn 60 b + kyllingebryst 200 l + ris 200 l', 'breakfast and lunch identical to yesterday'],
  ['F', 'skyr 200 l + havregryn 60 l', 'had yesterday\'s breakfast for lunch, dont ask lol'],
  ['F', 'kyllingebryst 300 l + ris 200 l', 'um so lunch, yeah the chicken thing from yesterday but bigger, 300 of the chicken', 'same lunch, but 300 grams chicken'],
  ['F', 'skyr 200 b + havregryn 120 b', 'double the oats otherwise same breakfast as yesterday'],
  ['F', 'æble 150 l yday', 'I forgot to say I also had an apple yesterday with lunch, add that to yesterday'],
  ['F', 'kyllingebryst 200 l + ris 200 l + sodavand 330 l', 'yesterdays lunch and a can of coke zero with it'],
  ['F', 'pasta 600 d', 'two portions of last nights pasta'],
  ['F', 'pasta 300 d', 'log yesterday\'s dinner again', 'I ate what I had last night again'],
  ['F', 'banan 120 l', 'log a banana'],
  ['F', 'æg 110 l + kaffe 200 l', 'just had two eggs and a coffee'],
  // no workout, and yesterday had skyr with oats, chicken with rice, and pasta, in Danish
  ['Fda', 'kyllingebryst 200 l + ris 200 l', 'samme frokost som i går', 'log det samme som i går til frokost'],
  ['Fda', 'skyr 200 b', 'jeg spiste det samme til morgenmad som i går bare uden havregryn'],
  ['Fda', 'pasta 300 l', 'tag resten af pastaen fra i aftes og skriv den på som frokost'],
  ['Fda', 'kyllingebryst 200 l + ris 100 l', 'kylling og ris igen men kun det halve af risene'],
  ['Fda', 'skyr 200 b + havregryn 60 b + banan 120 b', 'kopier morgenmaden fra i går og læg en banan til'],
  ['Fda', 'kyllingebryst 200 l + ris 300 l', 'det samme som i går til frokost bare med hundrede gram ris mere'],
  ['Fda', 'skyr 200 b + havregryn 60 b', 'samme morgenmad som i går'],
  ['Fda', 'banan 120 l + æg 110 l', 'jeg har spist en banan og to æg'],
  ['Fda', 'pasta 300 d', 'aftensmad fra i går igen'],
  // a latte and 200 g skyr were just logged
  ['FB', 'café 357 l + banan 120 l', 'you know what undo that just log a banana', 'un do that and log a bananna', 'undo that and log a banana instead'],
  ['FB', 'café 357 l', 'undo', 'no no no it was greek yoghurt', 'wasnt skyr it was a protein shake', 'get rid of the skyr', 'ah I didnt eat it, my kid did',
    'instead of that do a big mac and medium fries haha', 'no wait undo that', 'delete that', 'never mind, delete it'],
  ['FB', 'café 357 l + skyr 200 l + banan 120 l', 'and a banana too'],
  ['FB', 'café 357 l + skyr 300 l', 'actually make it 300'],
  ['FB', 'café 357 l + hytteost 200 l', 'not that, I meant cottage cheese'],
  ['FB', 'café 357 l + æg 110 l', 'hmm take that away and put two eggs instead', 'take off the skyr and add 2 eggs'],
  ['FB', 'café 357 l + skyr 100 l', 'only had half of it in the end', 'make it half', 'actually only half of it', 'I ate half'],
  ['FB', 'café 357 l + skyr 200 l + granola 30 l', 'throw in 30 grams of granola'],
  ['FB', 'skyr 200 l', 'delete the latte', 'remove the latte'],
  ['FB', '-', 'undo the last two', 'delete everything I just logged', 'undo both'],
  ['FB', 'café 357 l + hvedebrød 50 l', 'scrap that im having toast, two slices'],
  ['FB', 'café 357 l + skyr 150 l', 'oops wrong one, skier was 150 not 200', 'change the skyr to 150'],
  ['FB', 'café 357 l + skyr 200 l + honning 21 l', 'cancel that and give me the same thing but with honey, like a tablespoon'],
  ['FB', 'café 357 l + skyr 200 b', 'move that to breakfast', 'that was for breakfast'],
  ['FB', 'skyr 200 l + appelsin 150 l', 'actually leave the skyr but lose the latte and add an orange'],
  ['FB', 'café 357 l + skyr 200 l', 'that but the vanilla one'],
  ['FB', 'café 357 l + banan 240 l', 'swap it for 2 bananas'],
  ['FB', 'café 357 l + skyr 200 l + havregryn 50 l + blåbær 60 l', 'plus oats 50g and blueberries maybe a handful'],
  ['FB', 'café 357 l + skyr 200 l yday', 'remove it, that was yesterday, put it on yesterday'],
  ['FB', 'café 357 l + skyr 250 l + valle 30 l', 'make that two hundred and fifty and stick a scoop of whey in'],
  ['FB', 'café 357 l + skyr 250 l', 'actually it was 250 grams'],
  ['FB', 'café 357 l + skyr 200 l + æble 150 l', 'add an apple as well', 'add an apple', 'add an apple too', 'throw an apple in too', 'also an apple'],
  ['FB', 'café 357 l + skyr 200 l + skyr 200 l', 'log that again'],
  ['FB', 'café 357 l + skyr 200 l + æg 110 l', 'oh and two eggs'],
  // a latte and 200 g skyr were just logged, in Danish
  ['FBda', 'café 357 l + banan 120 l', 'fortryd det og skriv bare en banan', 'fortryd det, log en banan i stedet'],
  ['FBda', 'café 357 l', 'nej ikke skyr, det var a38', 'slet lige den der, jeg nåede aldrig at spise den', 'byt den ud med to stykker rugbrød med ost', 'slet skyren'],
  ['FBda', 'café 357 l + skyr 200 l + banan 120 l', 'og så en banan til'],
  ['FBda', 'café 357 l + skyr 50 l', 'der var altså kun halvtreds gram'],
  ['FBda', 'café 357 l + skyr 300 l', 'gør det til tre hundrede i stedet'],
  ['FBda', 'café 357 l + skyr 150 l', 'det var 150 gram'],
  ['FBda', 'café 357 l + skyr 200 l + æble 150 l', 'og et æble'],
  ['FBda', '-', 'slet det hele'],
  // 500 ml of water was just logged
  ['WA', 'water 1000', 'make it a litre', 'had two of those actually'],
  ['WA', '-', 'undo that it was coke not water', 'take the water off again', 'undo that', 'delete the water'],
  ['WA', 'water 250', 'nah I only drank half the bottle'],
  ['WA', 'kaffe 200 l + water 500', 'and a coffee, black'],
  ['WA', 'water 500 + water 330', 'same again but 330'],
  ['WA', 'water 750', 'make that 750'],
  ['WA', 'water 500 + water 500', 'and another half liter'],
  ['WA', 'water 330', 'no it was 330'],
  // 500 ml of water was just logged, in Danish
  ['WAda', 'water 500 + water 500', 'en flaske mere'],
  ['WAda', 'water 250', 'hov det var kun en kvart liter'],
  // he just asked how much protein is in 200 g of chicken
  ['FM', 'kyllingebryst 200 l', 'log that', 'ok add it', 'perfect just had that', 'nice, put that down for lunch'],
  ['FM', 'kyllingebryst 250 l', 'cool I ate 250 of it though so log that'],
  ['FM', 'kyllingebryst 200 l + ris 150 l', 'right add that and 150 rice'],
  ['FM', 'kyllingebryst 200 d yday', 'yeah thats what I had for dinner last night, stick it in'],
  ['FM', 'kyllingebryst 100 l', 'log half that'],
  ['FMda', 'kyllingebryst 200 l', 'fint, skriv det på'],
  ['FMda', 'kyllingebryst 200 d', 'okay den tager jeg, log det til aftensmad'],
];
/** Questions, plans, other people's sets, "don't", and what is asked about first: the log stays as it was. */
const LEAVES: [where: string, ...said: string[]][] = [
  ['W', 'log it but it was a bit different this time', 'dont log that', 'should I go for one more rep on this', 'did you log that?', 'next week I wanna do this for one more rep',
    'my mate just did 80 for 8 like it was nothing', 'I\'ll log it when I\'m done hang on', 'how do I log a drop set', 'about to do it now, eighty for eight wish me luck',
    'is 80 for 8 good for someone my size', 'if I get nine do I go up in weight', 'can you remind me what I did last time', 'what weight should I use', 'not yet', 'one more set then I\'m going home',
    'is it bad if I only do 6', 'don\'t count that one', 'I almost dropped it lol', 'almost got nine', 'one more at 75'],
  ['Wda', 'skal jeg tage en til eller er det nok', 'lad være med at skrive den på, den talte ikke'],
  ['WS', 'the last one was heavier', 'do I really have to do another one', 'was that one more than last time', 'what happens if I undo a set, does it delete the whole workout',
    'tomorrow I\'m going for one more rep', 'resting, then same again', 'that set was wrong', 'forget it'],
  ['WSda', 'hvad loggede du lige'],
  ['F', 'same as yesterday', 'what did I have for lunch yesterday', 'thinking about having the same lunch as yesterday, is that boring', 'dont copy yesterday, I havent eaten anything yet',
    'my girlfriend had the same breakfast as me yesterday', 'gonna make that pasta again on friday', 'how many calories was yesterdays lunch if I leave out the rice', 'copy yesterday'],
  ['Fda', 'burde jeg spise det samme som i går'],
  ['FB', 'same again', 'undo that. no wait keep it', 'can I undo that later if I change my mind', 'would a banana have been better than that', 'is that a lot of skyr',
    'I might have a banana too later on'],
  ['FBda', 'hvor meget protein har jeg fået nu med den der'],
  ['WA', 'another one', 'how much more water do I need today', 'I\'ll have another one after training', 'that was yesterday'],
  ['FM', 'no dont add it I was only curious', 'and is that cooked or raw'], ['FMda', 'okay så ved jeg det til i morgen'],
];
/** Whole little talks: G in the workout, H outside it. A line without a log of its own leaves it as it was. */
const TALKS: [where: string, ...said: [text: string, log?: string][]][] = [
  ['G', ['ok first one done eighty for eight', 'bench 80x8'], ['same again', 'bench 80x8 + bench 80x8'], ['oh wait the first one was 75 actually', 'bench 75x8 + bench 80x8'], ['cool whats next']],
  ['G', ['shit I forgot to log all of bench I did all three like it says', 'bench 80x8 + bench 80x8 + bench 80x8'], ['well the last one I only got six', 'bench 80x8 + bench 80x8 + bench 80x6'], ['squats now yeah?']],
  ['G', ['log it but like one more rep', 'bench 80x9'], ['no hang on I counted the unrack it was eight', 'bench 80x8'], ['ok good']],
  ['G', ['bench 80 by 8', 'bench 80x8'], ['went up to 85 got five', 'bench 80x8 + bench 85x5'], ['just delete my old set'], ['the eighty', 'bench 85x5']],
  ['G', ['two sets done both eight at eighty', 'bench 80x8 + bench 80x8'], ['actually delete both that was my warm up', '-'], ['ok now the real one 80 for 7', 'bench 80x7']],
  ['G', ['just the bar for like fifteen warming up', 'bench(w) 20x15'], ['then 50 for 8 also warm up', 'bench(w) 20x15 + bench(w) 50x8'], ['alright eighty eight done', 'bench(w) 20x15 + bench(w) 50x8 + bench 80x8'], ['how many real sets have I got left']],
  ['G', ['bench is taken some guy is filming himself lol can I do squats first', '-'], ['hundred for five easy', 'back-squat 100x5'], ['ok hes gone back to bench'], ['eighty times eight', 'back-squat 100x5 + bench 80x8']],
  ['G', ['my shoulder feels weird today skip bench', '-'], ['actually no lemme try it light'], ['sixty for ten felt fine', 'bench 60x10']],
  ['G', ['swap pull ups for lat pull down the bar is full', '-'], ['did 60 kilos ten reps', 'bench 60x10'], ['ah the bar just got free put pull ups back'], ['ok eight', 'bench 60x10 + bench 80x8']],
  ['G', ['last bench set was a drop set 80 for 6 then straight down to 60 for 9', 'bench 80x6 + bench 60x9'], ['no sorry 60 for 10', 'bench 80x6 + bench 60x10'], ['nice that burned']],
  ['G', ['got seven and a half does the half count', '-'], ['ok fine call it eight then', 'bench 80x8'], ['nah be honest seven', 'bench 80x7']],
  ['G', ['done', 'bench 80x8'], ['done', 'bench 80x8 + bench 80x8'], ['undo', 'bench 80x8'], ['wait no put it back', 'bench 80x8 + bench 80x8'], ['ok third one is done too', 'bench 80x8 + bench 80x8 + bench 80x8']],
  ['G', ['log that', 'bench 80x8'], ['how long should I rest'], ['is 80 even good for my weight'], ['ok did it again but only seven', 'bench 80x8 + bench 80x7']],
  ['G', ['I think next set im gonna go 85', '-'], ['yeah got it for six', 'bench 85x6'], ['should I stay there or drop back'], ['ok back to eighty then for the rest']],
  ['G', ['umm so I did bench eighty eight and then eighty five and then seventy five for eight', 'bench 80x8 + bench 80x5 + bench 75x8'], ['the middle one was a six', 'bench 80x8 + bench 80x6 + bench 75x8'], ['perfect thanks man']],
  ['G', ['squads done one hundred five reps', 'back-squat 100x5'], ['and I did bench before that all three I just didnt say anything', 'back-squat 100x5 + bench 80x8 + bench 80x8 + bench 80x8'], ['second bench was 82 and a half', 'back-squat 100x5 + bench 80x8 + bench 82.5x8 + bench 80x8'], ['what do I have left']],
  ['G', ['eight pounds for eight', '-'], ['yeah eighty kilos obviously', 'bench 80x8'], ['haha ok']],
  ['G', ['bench eighty eight', 'bench 80x8'], ['no I mean 88 kilos', 'bench 88x8'], ['four', 'bench 88x8 + bench 80x4']],
  ['G', ['add a set of bench I feel strong', '-'], ['actually nah forget it three is enough'], ['first ones done', 'bench 80x8']],
  ['G', ['ok im on squats now', '-'], ['ninety for five knees are complaining', 'back-squat 90x5'], ['keep it at ninety for the other two'], ['done same', 'back-squat 90x5 + back-squat 90x5']],
  ['G', ['pull ups eight with ten kilos on the belt', 'pull-up 10x8'], ['next one just body weight got nine', 'pull-up 10x8 + pull-up -x9'], ['scrap the weighted one it was more like a swing', 'pull-up -x9']],
  ['G', ['did my set', 'bench 80x8'], ['oh and I had like half a liter of water', 'bench 80x8 + water 500'], ['that set was rpe nine by the way', 'bench 80x8@9 + water 500']],
  ['G', ['bench done all three as planned squat first one done too', 'bench 80x8 + back-squat 100x5 + bench 80x8 + bench 80x8'], ['no wait only two bench', 'bench 80x8 + back-squat 100x5 + bench 80x8'], ['ok now I did the third', 'bench 80x8 + back-squat 100x5 + bench 80x8 + back-squat 100x5']],
  ['G', ['eighty for eight then someone talked to me for ten minutes', 'bench 80x8'], ['so anyway second one I got nine no eight', 'bench 80x8 + bench 80x8'], ['sorry it really was nine', 'bench 80x8 + bench 80x9']],
  ['Gda', ['så den er i hus otte styk', 'bench 80x8'], ['en mere samme', 'bench 80x8 + bench 80x8'], ['nej vent den sidste var kun syv', 'bench 80x8 + bench 80x7'], ['hvad mangler jeg']],
  ['Gda', ['jeg glemte at skrive bænken ned men jeg tog alle tre', 'bench 80x8 + bench 80x8 + bench 80x8'], ['altså den første var 75', 'bench 75x8 + bench 80x8 + bench 80x8'], ['fedt så er det squat']],
  ['Gda', ['gider ikke bænk i dag spring den over', '-'], ['hundrede kilo fem gange', 'back-squat 100x5'], ['øh okay lad mig alligevel tage bænk bagefter']],
  ['Gda', ['firs gange otte', 'bench 80x8'], ['femogfirs gange fem', 'bench 80x8 + bench 85x5'], ['slet lige det gamle sæt'], ['det tunge', 'bench 80x8']],
  ['Gda', ['opvarmning fyrre kilo ti stk', 'bench(w) 40x10'], ['log det næste også men en mindre', 'bench(w) 40x10 + bench 80x7'], ['nej altså arbejdssæt firs syv gange']],
  ['G', ['im dying after bench can we stop here', '-'], ['nah just gimme two minutes'], ['ok did a squat set a hundred for five and im done done', 'back-squat 100x5']],
  ['H', ['log the same lunch as yesterday', 'kyllingebryst 200 l + ris 200 l'], ['you know what undo that just a banana', 'banan 120 l'], ['two bananas actually', 'banan 240 l']],
  ['H', ['had the usual breakfast', 'skyr 200 b + havregryn 60 b'], ['no oats today though', 'skyr 200 b'], ['oh and a coffee', 'skyr 200 b + kaffe 200 l']],
  ['H', ['I weigh 28 this morning', '-'], ['yeah lol eighty two', 'kg 82'], ['point four', 'kg 82.4']],
  ['H', ['weight is 81.6', 'kg 81.6'], ['is that good compared to last week'], ['oh wait I had shoes on just delete it ill do it tomorrow', '-']],
  ['H', ['cant do legs tomorrow move it to saturday', 'plan legs 07'], ['hmm no sunday', 'plan legs 08'], ['ah screw it leave it where it was', '-']],
  ['H', ['swap legs and push', 'plan legs 06, push 04'], ['wait undo', '-'], ['no it was right put it back', 'plan legs 06, push 04']],
  ['H', ['chicken wrap and a coke for lunch', '-'], ['coke zero']],
  ['H', ['glass of water', 'water 250'], ['and another']],
  ['H', ['im gonna have pizza tonight with the boys', '-'], ['how much room do I have']],
  ['H', ['what did I eat yesterday', '-'], ['the pasta was a huge plate like 400 grams'], ['yeah and copy the lunch to today', 'kyllingebryst 200 l + ris 200 l']],
  ['H', ['remove the rice from yesterday I had potatoes', 'kartoffel 200 l yday'], ['like 300 grams', 'kartoffel 300 l yday'], ['thanks youre a legend']],
  ['H', ['I had some of that thing from yesterday', '-'], ['pasta']],
  ['H', ['log 150 grams of skier', 'skyr 150 l'], ['with honey']],
  ['H', ['skip push this week', '-'], ['hmm maybe ill feel bad about that'], ['yeah put it back']],
  ['H', ['went for a run this morning', 'run'], ['like half an hour', 'run 30'], ['five k', 'run 30 5000'], ['no it was yesterday morning']],
  ['H', ['hey', '-'], ['not much just bored']],
  ['H', ['same breakfast as yesterday but double the skyr', 'skyr 400 b + havregryn 60 b'], ['too much I couldnt finish it say 300', 'skyr 300 b + havregryn 60 b'], ['move it to lunch its like one oclock', 'skyr 300 l + havregryn 60 b']],
  ['Hda', ['jeg har spist det samme som i går til frokost', 'kyllingebryst 200 l + ris 200 l'], ['uden ris', 'kyllingebryst 200 l'], ['nå ja og en cola']],
  ['Hda', ['jeg vejer 83', 'kg 83'], ['ej 82,3', 'kg 82.3'], ['er det mere end sidst']],
  ['Hda', ['kan vi ikke rykke bendagen til på lørdag', 'plan legs 07'], ['eller nej jeg skal til fødselsdag tag søndag', 'plan legs 08'], ['hvad har jeg så i morgen']],
  ['Hda', ['sov ad helvede til måske fem timer', 'slept 300'], ['okay fem en halv', 'slept 330'], ['skal jeg så droppe træning i morgen']],
  ['Hda', ['jeg tænker at lave laks i aften', '-'], ['hvor meget protein er der i 200 gram']],
];

/** Food said between two sets is food, and never a set (found on 29 Dec: "log a banana" saved one). */
const BESIDE: [text: string, log: string][] = [
  ...['log a banana', 'add a banana', 'log a banana too', 'ate a banana', 'log the set, no wait, a banana'].map((x): [string, string] => [x, 'bench 80x8 + banan 120 l']),
  ...['log it, and a banana', 'log that and add a banana', 'log it with a banana', 'done, and i had a banana'].map((x): [string, string] => [x, 'bench 80x8 + bench 80x8 + banan 120 l']),
  ...['undo that just log a banana', 'you know what, undo that, just log a banana', 'undo that and log a banana'].map((x): [string, string] => [x, 'banan 120 l']),
  ['log two eggs', 'bench 80x8 + æg 110 l'], ['log 200 g skyr too', 'bench 80x8 + skyr 200 l'], ['log it but one more rep and add a banana', 'bench 80x8 + bench 80x9 + banan 120 l'],
  ['no, 7, and add a banana', 'bench 80x7 + banan 120 l'], ['log it then 200 g skyr', 'bench 80x8 + bench 80x8 + skyr 200 l'], ['done, and drank half a liter of water', 'bench 80x8 + bench 80x8 + water 500'],
  ['log den og en banan', 'bench 80x8 + bench 80x8 + banan 120 l'], ['slet det og skriv en banan', 'banan 120 l'], ['log a banana, no wait, log the set', 'bench 80x8 + bench 80x8'],
  // what nobody here knows, or something else of the day, isn't the set either
  ...['log lunch', 'log my run', 'log a zyn', 'log a protein bar', 'log an avocado toast'].map((x): [string, string] => [x, 'bench 80x8']),
  // and these are the set
  ...['log 8 clean', 'log an easy 8', 'log 8 with a spot', 'log it, that was a grinder', 'log a set', 'log it and move on'].map((x): [string, string] => [x, 'bench 80x8 + bench 80x8']),
];

const cases = DOES.flatMap(([where, log, ...said]) => said.map((text) => [where, text, log] as const));
const quiet = LEAVES.flatMap(([where, ...said]) => said.map((text) => [where, text] as const));

describe('the way people talk', () => {
  it.each(cases)('%s: %s', async (where, text, log) => {
    const p = await person(where), before = p.log();
    await p.say(text);
    expect(p.log()).toBe(log);
    const keyed = await person(where, true);
    const said = await keyed.say(text);
    if (keyed.log() === before && log !== before) expect(keyed.asked() > 0 || said.includes('?'), said).toBe(true);
    expect([log, before]).toContain(keyed.log());
  });
  it.each(BESIDE)('in a workout: %s', async (text, log) => { const p = await person('WS'); await p.say(text); expect(p.log()).toBe(log); });
  it.each(['finished the workout', 'done training', 'training done', 'færdig med træningen'])('%s: the workout ends, and no set is logged', async (text) => {
    const p = await person('WS'), said = await p.say(text);
    expect([p.log(), /1 of 9 sets|1 af 9 sæt/u.test(said)]).toEqual(['bench 80x8', true]);
  });
  it.each(quiet)('nothing from it, %s: %s', async (where, text) => {
    for (const key of [false, true]) { const p = await person(where, key), before = p.log(); await p.say(text); expect(p.log(), key ? 'with a key' : 'without').toBe(before); }
  });
  it.each(TALKS.map((t) => [t[0], (t[1] as [string])[0], t] as const))('a talk, %s: %s …', async (where, _, talk) => {
    const p = await person(where); let log = p.log();
    for (const [text, after] of talk.slice(1) as [string, string?][]) { await p.say(text); log = after ?? log; expect(p.log(), text).toBe(log); }
  });
});

describe('Omar’s own sentences are done on the phone, with a key and without, and nobody is asked', () => {
  for (const key of [false, true]) it(key ? 'with a key' : 'without', async () => {
    const gym = await person('W', key);
    await gym.say('Log that.'); expect(gym.log()).toBe('bench 80x8');
    await gym.say('Log it, but log one more rep.'); expect(gym.log()).toBe('bench 80x8 + bench 80x9');
    await gym.say('You know what, just delete my old set.');
    // two different sets are logged, so it asks which one, by name
    expect(gym.log()).toBe('bench 80x8 + bench 80x9');
    await gym.say('80 kg × 8, set 1'); expect(gym.log()).toBe('bench 80x9');
    expect(gym.asked()).toBe(0);
    const food = await person('F', key);
    await food.say('Log the same food as yesterday from lunch today.'); expect(food.log()).toBe('kyllingebryst 200 l + ris 200 l');
    await food.say('You know what, undo that, just log a banana.'); expect(food.log()).toBe('banan 120 l');
    expect(food.asked()).toBe(0);
  });
});
