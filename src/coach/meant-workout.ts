/**
 * The workout itself in everyday words: "squats now", "skip bench, my shoulder feels weird", "ah the bar just got free, put
 * pull ups back", "add a set of bench", "keep it at ninety for the other two", "what do I have left?". The same changes the
 * Coach makes with change_plan, each with one Undo, and only in the workout that is open.
 */
import { mergeDecimals, mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';
import { exerciseInfo, exerciseName, nextSet } from '../engine/training';
import { fmtNum } from '../engine/units';
import { after } from '../engine/week';
import { setsOf } from '../engine/workout';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { localInApp } from './local-in-app';
import { say, type LocalContext } from './local-log';
import { currentSlot } from './own-log';
import { findExercise, type PlanStep } from './plan-words';
import { inWords } from './set-log';
import { currentWorkouts } from './short-workout';

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])', re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);
const LEFT = re("whats (?:left|next|missing|coming(?: up)?)|what (?:is|sets are|exercises are) (?:left|next)|what(?: else)? (?:do|have) i (?:have |got |still have )?(?:left|to do)|what have i got left|how many (?:\\p{L}+ )?(?:sets|exercises) (?:\\p{L}+ )?(?:do i have |have i got |are |have i |i have |i got )?(?:left|to go)|what am i missing|hvad (?:mangler (?:jeg|der)|er der tilbage|har jeg tilbage|er det næste|kommer nu|er næste)|hvor mange (?:sæt|øvelser) (?:mangler jeg|har jeg tilbage|er der tilbage)");
const GO = re("now|next|first|switch(?:ing)? to|moving (?:on )?to|move on to|go(?:ing)? (?:to|back to)|gone back to|back (?:to|on)|im on|im at|im doing|start with|on to|over to|instead|nu|først|videre til|over til|over på|er på|går til|tilbage til|så er det|så tager jeg|lad mig|tager|begynder med|bagefter|alligevel");
const SKIP = re('skip|skipping|leave out|leaving out|drop|cancel|no|not doing|cant do|wont do|remove|spring|springer|dropper|drop|gider ikke|ikke|undlad|fjern'), TAKEN = /^ (?:is |are |er |s )?(?:still |stadig )?(?:taken|busy|full|occupied|in use|optaget|i brug)/u, NO_LIFT = /^(?:back|next|first|light|bar|stang|alone|ned|øvelse|rest|the|free|(?:the|my|on|back|to|for|and|og|now|nu|lig?e|put|do|just) .*)$/u;
const BACK = re('put|bring|add|sæt|læg|tag|tage');
const NUMBER = (w: string) => (/^\d/u.test(w) ? Number(w) : NUMBER_WORDS[w]);

/** "should I add a set?", "don't swap it", "my friend said 70", "… but only next week": he talks about a change, he doesn't tell it */
const CHANGE = 'swap|switch|change|replace|skip|add|drop|remove|cut|take|put|move|lower|raise|make|do|byt|skift|spring|dropp?|tilføj|læg|tag|fjern|sæt|flyt|lav';
const ONLY_TALK = [
  re("wonder(?:ing)?|should|would it|is it|does it|is that|smart|dumb|stupid|good idea|worth it|what if|what happens|what do you think|(?:dont|do not) think|(?:im |i am )?thinking|think about|might|maybe|perhaps|if|skal jeg|skal vi|bør|burde|klogt|dumt|er det|tror du|tror ikke|synes|overvejer|tænker|måske|hvis|hvad sker"),
  re(`(?:dont|do not|didnt|not going to|not gonna|im not|i am not|wont|never|no need to|skal ikke|må ikke|vil ikke|ikke|aldrig) (?:[\\p{L}]+ ){0,2}?(?:${CHANGE})p?(?:er|e|ing)?`),
  re("(?:my|the|a|min|mit|en) (?:brother|sister|friend|mate|buddy|bro|dad|mom|wife|girlfriend|boyfriend|partner|coach|trainer|pt|bror|søster|ven|veninde|makker|far|mor|kone|kæreste|træner)|(?:he|she|they|we|you|han|hun|de|vi) (?:said|says|told|wants?|did|sagde|siger|ville|vil)"),
  re("tomorrow|next (?:week|month)|leave it|never ?mind|keep it like|nej vent|no wait|but (?:i|now|only|not)|men (?:kun|jeg|ikke)|i morgen|næste uge|næste måned|lad det være|glem det"),
];
/** The line with its small words evened out: no apostrophes, numbers as digits. */
const flat = (text: string) => mergeDecimals(mergeNumberWords(text.normalize('NFKC').toLowerCase().replace(/['’]/gu, '').replace(/[!?;:()"“”…,]|\.(?!\d)/gu, ' ').replace(/\s+/gu, ' ').trim().split(' ')).join(' '));

export function workoutTalk(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 140) return;
  const records = c.e.allRecords(), open = currentWorkouts(records, c.now).filter((s) => s.state === 'active');
  if (open.length !== 1) return;
  const t = flat(text), groups = setsOf(records, open[0].id), ids = groups.map((g) => g.slot.exerciseId), env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang };
  const left = (g: (typeof groups)[number]) => g.sets.filter((s) => !s.done && !s.skipped && !s.trimmed && s.type === 'working'), at = currentSlot(records, open[0].id);
  const name = (id: string, lang: 'en' | 'da') => exerciseName(exerciseInfo(id, records), lang), free = (id: string) => exerciseInfo(id, records).logType === 'bodyweightReps';
  const numbers = (g: (typeof groups)[number], lang: 'en' | 'da') => { const last = g.sets.filter((s) => s.done && s.type === 'working').at(-1)?.done, p = left(g)[0]?.planned; return p?.reps ? ` ${inWords({ kg: last?.kg ?? p.kg, reps: p.reps }, lang, free(g.slot.exerciseId))}` : ''; };

  if (LEFT.test(t) && !/\d/u.test(t)) {
    const now = [...groups].filter((g) => left(g).length).sort((a, b) => Number(b.slot.id === at?.slot.id) - Number(a.slot.id === at?.slot.id) || a.slot.order - b.slot.order);
    if (!now.length) return say(c, 'Nothing, every set is done. Say “I’m done” to finish.', 'Ikke noget, alle sæt er taget. Sig “jeg er færdig” for at afslutte.');
    const list = (lang: 'en' | 'da') => now.map((g) => `${left(g).length} ${lang === 'da' ? 'sæt' : left(g).length === 1 ? 'set of' : 'sets of'} ${name(g.slot.exerciseId, lang)}${numbers(g, lang)}`).join('\n');
    return say(c, `You have left:\n${list('en')}`, `Du mangler:\n${list('da')}`);
  }
  if (ONLY_TALK.some((x) => x.test(t))) return;
  const act = (steps: Omit<PlanStep, 'routine' | 'when'>[], en: string, da: string): ModelReply | undefined => {
    const full = steps.map((s): PlanStep => ({ routine: '', when: c.today, ...s })), made = planSteps(records, full, env);
    return 'ops' in made ? say(c, en, da, [{ how: 'do', name: 'change_plan', steps: full, stamp: planStamp(records, made.ops) }]) : undefined;
  };
  /** the lifts the line names, one after the other */
  const lifts = (among: string[] | undefined, fits = (_: string) => true): { id: string; words: string; at: number }[] => {
    const words = t.split(' '), got: { id: string; words: string; at: number }[] = [];
    for (let i = 0; i < words.length; i++) for (let k = Math.min(4, words.length - i); k > 0; k--) {
      const said = words.slice(i, i + k).join(' '), x = said.length > 3 && !NO_LIFT.test(said) ? findExercise(records, said, among) : undefined;
      if (x && 'id' in x && (!among || among.includes(x.id)) && fits(x.id)) { got.push({ id: x.id, words: said, at: i }); i += k - 1; break; }
    }
    return got;
  };
  // "bench is taken, can I do squats first": the one that is taken is not the one he wants
  const named = lifts(ids), wanted = named.filter((x) => !/(?:^| )(?:not|and not|instead of|ikke) (?:the )?$/u.test(` ${t.split(' ').slice(0, x.at).join(' ')} `)).filter((x) => !TAKEN.test(t.split(' ').slice(x.at).join(' ').slice(x.words.length))), here = (wanted.length ? wanted : named).at(-1), swap = /(?:swap|switch|change|replace|trade|byt|udskift|skift)(?: out)? (.+?) (?:for|to|with|ud med|til|med) (.+)/u.exec(t);
  if (swap) {
    const from = findExercise(records, swap[1].replace(/^(?:the|my|out|den|det|min) /u, ''), ids), words = swap[2].replace(/^(?:the|a|some|en|et) /u, '').split(' ').map((w) => ((NUMBER_WORDS[w] ?? 0) >= 10 ? String(NUMBER_WORDS[w]) : w));
    if (from && 'id' in from && ids.includes(from.id)) {
      // "swap bench for dumbbells": the same lift with them
      const gear = /^(dumbbells?|dbs?|barbell|cables?|machine|smith machine|håndvægte?|stang|kabel|maskine)(?=$| (?:at|with|på|med|\d))/u.exec(words.join(' '))?.[0], bare = exerciseInfo(from.id, records).name.replace(/^(?:barbell|dumbbell|cable|machine|smith machine) /iu, '');
      const same = gear ? findExercise(records, `${({ håndvægte: 'dumbbell', håndvægt: 'dumbbell', stang: 'barbell', kabel: 'cable', maskine: 'machine' } as Record<string, string>)[gear] ?? gear.replace(/s$/u, '')} ${bare}`) : undefined;
      if (gear && !(same && 'id' in same)) return;
      for (let k = Math.min(5, words.length); k > 0; k--) {
        const to = same ?? findExercise(records, words.slice(0, k).join(' '));
        if (!('id' in to) || to.id === from.id) continue;
        const left = words.slice(same ? gear!.split(' ').length : k).join(' '), kg = /^(?:(?:at|with|på|med|og) )*(\d{1,3}(?:\.\d+)?)(?: ?(?:kg|kilos?))?(?: (?:each|hver|instead|i stedet))?$/u.exec(left)?.[1];
        if (/\d/u.test(left) && !kg) return;
        return act([{ change: 'swap', exercise: from.id, to: to.id }, ...(kg ? [{ change: 'numbers', exercise: to.id, to: `${kg} kg` }] : [])], `Swapped, ${name(to.id, 'en')} instead.`, `Byttet, ${name(to.id, 'da')} i stedet.`);
      }
    }
    return;
  }
  // "put pull ups back": what was taken out or swapped a moment ago
  const gone = c.e.actions().filter((a) => !a.undoes && !a.undoneBy && a.type === 'coach.change_plan' && c.now - a.at < 3 * 3_600_000).sort((a, b) => b.at - a.at)[0];
  const out = gone ? lifts(undefined, (id) => !ids.includes(id) && gone.label.includes(name(id, c.lang)))[0] : undefined;
  if (gone && (out ? (BACK.test(t) || GO.test(t)) && !SKIP.test(t) : /^(?:actually |ok |okay |hmm |ah |faktisk )*(?:no|nah|nej|wait|vent)?\s*(?:actually )?(?:let me|lemme|ill|i will|lad mig) (?:try|do|tage|prøve) (?:it|that|den|det)(?!\p{L})/u.test(t) && c.talk.lastActions?.includes(gone.id)))
    return say(c, 'It’s back in.', 'Den er med igen.', [{ how: 'do', name: 'undo_last', actionId: gone.id, what: gone.label }]);
  const group = here && groups.find((g) => g.slot.exerciseId === here.id), bare = here ? t.replace(here.words, ' ').replace(/\s+/gu, ' ').trim() : t;
  // "add a set of bench"
  const ORDINAL: Record<string, number> = { third: 3, tredje: 3, fourth: 4, fjerde: 4, fifth: 5, femte: 5, sixth: 6, sjette: 6 };
  const nth = /(?<!\p{L})(?:add|put in|throw in|do|tilføj|læg|tag) (?:me )?(?:a |et |en )?(third|fourth|fifth|sixth|tredje|fjerde|femte|sjette) (?:sets?|sæt)(?!\p{L})/u.exec(t), of = group ?? at;
  if (nth && of && !/\d/u.test(t)) {
    const g = groups.find((x) => x.slot.id === of.slot.id)!, n = ORDINAL[nth[1]];
    if (g.sets.filter((s) => s.type === 'working' && !s.skipped).length === n - 1) return act([{ change: 'numbers', exercise: g.slot.exerciseId, to: `${n} sets` }], `${name(g.slot.exerciseId, 'en')} has ${n} sets now.`, `${name(g.slot.exerciseId, 'da')} har ${n} sæt nu.`);
  }
  // "make the pull ups five sets and knock squats down to two": each of them a change by itself
  if (/(?<!\p{L})(?:sets|sæt)(?!\p{L})/u.test(t) && /(?<!\p{L})(?:make|change|knock|take|bring|cut|drop|bump|do|set|down|up|only|lav|gør|sæt|skær|ret|kun|ned|op)(?!\p{L})/u.test(t) && !/(?<!\p{L})(?:did|done|got|log|just|tog|lavede|klaret|reps?|kg|kilos?|x|for|of|last|sidste)(?!\p{L})/u.test(t)) {
    const parts = t.split(/ (?:and|og) /u).map((x) => {
      const n = /(?<!\p{L})(\d|one|two|three|four|five|six|et|to|tre|fire|fem|seks)(?: (?:sets?|sæt))?(?: (?:instead|i stedet|today|i dag|now|nu))?$/u.exec(x), l = lifts(ids).filter((k) => x.includes(k.words));
      return n && l.length === 1 ? { id: l[0].id, n: NUMBER(n[1]) ?? 0 } : undefined;
    });
    if (parts.every((x) => x && x.n >= 1 && x.n <= 8)) return act(parts.map((x) => ({ change: 'numbers', exercise: x!.id, to: `${x!.n} sets` })), parts.map((x) => `${name(x!.id, 'en')} has ${x!.n} ${x!.n === 1 ? 'set' : 'sets'} now.`).join(' '), parts.map((x) => `${name(x!.id, 'da')} har ${x!.n} sæt nu.`).join(' '));
  }
  // "drop it to 75", "go up to 85": the sets that are left
  const change = /^(?:(?:ok|okay|lets|let me|ill|i will|im gonna|just|actually|and|so|can you|jeg|lige|vi|please) )*(?:(?:drop|lower|bump|raise|sænk|hæv|smid)(?: (?:it|that|this|the weight|the bar|den|det|vægten|\p{L}+))?(?: (?:down|up|ned|op))?|(?:go|take|bring|move|put|set|gå|går|sæt|tag|skru)(?: (?:it|this|the weight|the bar|den|det|vægten))? (?:down|up|ned|op)) (?:to|til|på) (\d{2,3}(?:\.\d+)?)(?: ?(?:kg|kilos?))?$/u.exec(t.split(' ').map((w) => ((NUMBER_WORDS[w] ?? 0) >= 20 ? String(NUMBER_WORDS[w]) : w)).join(' '));
  const lifted = group ?? at, now = lifted && left(lifted)[0]?.planned?.kg;
  if (change && lifted && now && Math.abs(Number(change[1]) - now) <= 0.6 * now) return act([{ change: 'numbers', exercise: lifted.slot.exerciseId, to: `${Number(change[1])} kg` }], `Okay, ${fmtNum(Number(change[1]), 'en', 2)} kg for ${name(lifted.slot.exerciseId, 'en')}.`, `Okay, ${fmtNum(Number(change[1]), 'da', 2)} kg i ${name(lifted.slot.exerciseId, 'da')}.`);
  const more = /(?<!\p{L})(?:add|put in|throw in|tilføj|læg) (?:me )?(?:(a|an|another|one more|1 more|et|et til|endnu et|(\d|two|three|to|tre)(?: more| mere)?) (?:extra |ekstra )?(?:sets?|sæt)(?: (?:more|mere|til))?)(?!\p{L})/u.exec(t), about = group ?? at;
  if (more && about && !/(?:\d+ ?(?:kg|kilos?|reps?|x)|(?:done|did|just|lige|tog))(?!\p{L})/u.test(t)) {
    const g = groups.find((x) => x.slot.id === about.slot.id)!, n = g.sets.filter((s) => s.type === 'working' && !s.skipped).length + (more[2] ? NUMBER(more[2]) ?? 1 : 1);
    return act([{ change: 'numbers', exercise: g.slot.exerciseId, to: `${n} sets` }], `${name(g.slot.exerciseId, 'en')} has ${n} sets now.`, `${name(g.slot.exerciseId, 'da')} har ${n} sæt nu.`);
  }
  const enough = /(?<!\p{L})(\d|one|two|three|four|five|et|to|tre|fire|fem) (?:sets? |sæt )?(?:is|are|er) (?:enough|plenty|nok|fint)(?!\p{L})/u.exec(t);
  if (enough && about) {
    const g = groups.find((x) => x.slot.id === about.slot.id)!, n = NUMBER(enough[1]) ?? 0, has = g.sets.filter((s) => s.type === 'working' && !s.skipped).length;
    return n >= 1 && n < has ? act([{ change: 'numbers', exercise: g.slot.exerciseId, to: `${n} sets` }], `${name(g.slot.exerciseId, 'en')} has ${n} sets now.`, `${name(g.slot.exerciseId, 'da')} har ${n} sæt nu.`) : undefined;
  }
  // "back to eighty for the rest", "keep it at ninety for the other two"
  const rest = /(?<![\d.])(\d{1,3}(?:\.\d+)?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|tyve|tredive|fyrre|halvtreds|tres|halvfjerds|firs|halvfems|hundrede)) ?(?:kg|kilos?)?(?: then| så)? (?:for|on|til|i|på) (?:the |de |all the |my )?(?:rest|remaining|other|others|last|next|resten|sidste|næste)(?! (?:one|time|week|set|gang))/u.exec(t);
  if (rest) {
    const done = groups.filter((g) => g.sets.some((s) => s.done)).sort((a, b) => Math.max(...b.sets.map((s) => s.done?.at ?? 0)) - Math.max(...a.sets.map((s) => s.done?.at ?? 0)))[0], g = group ?? (done && left(done).length ? done : at), kg = NUMBER(rest[1]);
    const words = g && [`Okay, ${fmtNum(kg, 'en', 2)} kg for the rest of ${name(g.slot.exerciseId, 'en')}.`, `Okay, ${fmtNum(kg, 'da', 2)} kg i resten af ${name(g.slot.exerciseId, 'da')}.`] as const;
    return g && kg && words ? act([{ change: 'numbers', exercise: g.slot.exerciseId, to: `${kg} kg` }], ...words) ?? (left(g).length ? say(c, ...words) : undefined) : undefined;
  }
  // "I'll take squats at 90 today instead of 100"
  const meant = t.split(' ').map((w) => ((NUMBER_WORDS[w] ?? 0) >= 20 ? String(NUMBER_WORDS[w]) : w)).join(' ').replace(/(?<!\p{L})(?:instead of|rather than|not|i stedet for|ikke) \d+(?:\.\d+)?(?: ?(?:kg|kilos?))?/u, '').trim(), planned = group && left(group)[0]?.planned?.kg;
  const today = meant.match(/\d+(?:\.\d+)?/gu), only = today?.length === 1 ? Number(today[0]) : 0;
  if (group && planned && only && Math.abs(only - planned) <= 0.6 * planned && /(?<!\p{L})(?:today|i dag|instead|i stedet)(?!\p{L})/u.test(t) && /(?<!\p{L})(?:with|at|to|med|på|til) \d/u.test(meant) && !/(?<!\p{L})(?:did|done|got|log|tog|lavede|klaret|reps?|sets?|sæt)(?!\p{L})/u.test(t)) return act([{ change: 'numbers', exercise: group.slot.exerciseId, to: `${only} kg` }], `Okay, ${fmtNum(only, 'en', 2)} kg for ${name(group.slot.exerciseId, 'en')}.`, `Okay, ${fmtNum(only, 'da', 2)} kg i ${name(group.slot.exerciseId, 'da')}.`);
  // "next set I'm gonna go 85": kept in the talk (meant-sets.ts spokenOf), and said back
  const next = /(?<!\p{L})(?:gonna|going to|ill|i will|want to|gonna try|vil|tager|prøver)(?!\p{L}).*?(?<![\d.])(\d{2,3}(?:\.\d+)?)(?: ?(?:kg|kilos?))?$/u.exec(t), plan = at && left(at)[0]?.planned?.kg;
  if (c.noKey && next && at && plan && Math.abs(Number(next[1]) - plan) <= 0.4 * plan && !/(?<!\p{L})(?:tomorrow|week|i morgen|uge|if|hvis)(?!\p{L})/u.test(t)) return say(c, `Okay, ${fmtNum(Number(next[1]), 'en', 2)} kg next. Tell me the reps when it’s done.`, `Okay, ${fmtNum(Number(next[1]), 'da', 2)} kg næste gang. Sig gentagelserne, når det er taget.`);
  if (c.noKey && /^(?:(?:no|nah|nej|ok|just|lige|wait|vent) )*(?:gimme|give me|i need|need|giv mig|jeg skal bruge) .*(?:min|mins|minutes?|minutter|minut|sec|seconds|sekunder|moment|øjeblik|break|pause)(?!\p{L})/u.test(t)) return say(c, 'Take your time.', 'Tag den tid, du skal bruge.');
  // "can we stop here": asked, for the sets that are left would go
  if (/^(?:(?:ok|okay|lets|just|please) )*(?:finish|end|stop) (?:it |the workout |this )?here$/u.test(t) || /(?<!\p{L})(?:can we|can i|lets|let us|i want to|i wanna|ill|i think ill|kan vi|kan jeg|lad os|jeg vil(?: gerne)?) (?:just |lige |bare )?(?:stop|finish|finish it|end it|quit|call it(?: a day)?|be done|stoppe|slutte|afslutte)(?: here| her| now| nu| there| for today| i dag| it)*$/u.test(t)) {
    const r = localInApp(c, 'finish the workout'), a = r?.actions[0];
    return a?.how === 'do' ? say(c, 'Shall I finish the workout here? The sets that are left don’t count.', 'Skal jeg afslutte træningen her? De sæt, der er tilbage, tæller ikke.', [{ ...a, how: 'offer' }]) : r;
  }
  if (!here || !group || /\d/u.test(bare) || bare.split(' ').length > 14) return;
  const onward = /(?<!\p{L})(?:done|finished|færdig|enough|nok)(?: with| of| med)?(?!\p{L})/u.test(bare) && /(?<!\p{L})(?:move on|moving on|next exercise|on to the next|videre)(?!\p{L})/u.test(bare) && group.sets.some((s) => s.done && s.type === 'working') && left(group).length > 0;
  if (onward || SKIP.test(bare) && !/(?<!\p{L})(?:no idea|no problem|ikke sikker|not sure|rest|pause)(?!\p{L})/u.test(bare) && !/(?<!\p{L})(?:should|skal jeg|burde|if|hvis|why|hvorfor|never|sorry)(?!\p{L})/u.test(bare) && (/skip|spring|leave|drop|cancel|remove|gider|cant|wont|undlad|fjern/u.test(bare) || /today|i dag/u.test(bare)) && !/(?<!\p{L})(?:set|sæt)(?!\p{L})/u.test(bare)) {
    const n = group.sets.filter((s) => s.done && s.type === 'working').length;
    const then = groups.filter((g) => g !== group && left(g).length).sort((a, b) => a.slot.order - b.slot.order)[0], next = (lang: 'en' | 'da') => (then ? ` ${lang === 'da' ? 'Næste er' : 'Next is'} ${name(then.slot.exerciseId, lang)}${numbers(then, lang)}.` : '');
    return act([n ? { change: 'numbers', exercise: here.id, to: `${n} sets` } : { change: 'remove', exercise: here.id, to: '' }], `${name(here.id, 'en')} is out for today.${next('en')}`, `${name(here.id, 'da')} er ude i dag.${next('da')}`);
  }
  // "squats now", "can I do squats first": they come up next, on the screen too
  if (GO.test(bare) && left(group).length && !SKIP.test(bare) && !/(?<!\p{L})(?:log|logged|done|did|finished|klaret|færdig|should|skal jeg|how|why|what|tomorrow|week|i morgen|uge|time|gang|weight|heavier|stronger)(?!\p{L})/u.test(bare)) {
    const say1 = (lang: 'en' | 'da') => `${name(here.id, lang)}${numbers(group, lang)}`;
    if (at?.slot.id === group.slot.id) return say(c, `Yes, ${say1('en')} is next.`, `Ja, ${say1('da')} er næste.`);
    const place = groups.filter((g) => g !== group && !left(g).length && g.slot.order < (at?.slot.order ?? 0)).length + 1;
    // with sets of another lift ticked the screen stays at that one until this one has its first: then it is only said (nextLift)
    const moved = [{ routine: '', when: c.today, change: 'order', exercise: here.id, to: String(place) }], made = planSteps(records, moved, env);
    if (!('ops' in made) || nextSet(after(records, made, c.today), open[0].id)?.slot.id !== group.slot.id) return say(c, `Okay, ${say1('en')} is next.`, `Okay, ${say1('da')} er næste.`);
    return act([{ change: 'order', exercise: here.id, to: String(place) }], `Okay, ${say1('en')} is next.`, `Okay, ${say1('da')} er næste.`);
  }
}
