/**
 * Someone who has just installed the app: what the Coach wants to know from them, for the prompt, and their first
 * calorie and protein targets worked out by the app (docs/coach/IN-APP.md "The first talk", docs/COACH.md §6).
 * No form and no step counter: what is known is read from the records, so it can stop and go on on any day.
 */
import type { AnyRecord, Plan, Settings } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { defaultSettings, TARGET_RANGE } from '../engine/settings';
import { fmtNum } from '../engine/units';
import { newId } from '../engine/util';
import { sportText } from '../engine/week-words';
import { weekPlan } from '../engine/week';
import { buildFacts } from './facts';
import type { Env, Tried } from './plan-words';

const live = (records: AnyRecord[]) => records.filter((r) => !r.deleted);
/** Nothing trained yet, or barely: a few workouts in, the Coach knows them from their log. */
const isNew = (records: AnyRecord[]) => live(records).filter((r) => (r.kind === 'session' && r.state === 'finished') || r.kind === 'activity').length < 3 && live(records).filter((r) => r.kind === 'food').length < 20;
/** Never opened before: nothing in it at all but the settings. */
export const isEmpty = (records: AnyRecord[]) => live(records).every((r) => r.kind === 'settings');

/** What the app knows of someone new by now; undefined for everyone who trains already, and once it is all there. */
export function learned(records: AnyRecord[]): { goal: boolean; week: boolean; food: boolean; sports: string[] } | undefined {
  if (!isNew(records)) return;
  const rs = live(records), plan = rs.find((r): r is Plan => r.kind === 'plan'), targets = rs.find((r): r is Settings => r.kind === 'settings')?.targets;
  const goal = rs.some((r) => r.kind === 'memory' && r.topic === 'goal' && !r.validUntil), week = !!plan && (Object.values(plan.weekly).some(Boolean) || plan.rotation.order.length > 0), food = !!(targets?.kcal ?? targets?.protein);
  return goal && week && food ? undefined : { goal, week, food, sports: [...new Set(Object.values(plan?.activities ?? {}).flat())].map((s) => sportText(s, 'en')) };
}
/** For the prompt: what is still to learn, in the order a coach asks. */
export function firstTalkNote(records: AnyRecord[]): string {
  const l = learned(records);
  if (!l) return '';
  const { goal, week, food, sports } = l;
  const learn = [
    ...(goal ? [] : ['what they are after (save it with do_in_app goal; without a number it is a goal in words)']),
    ...(week ? [] : [`what they train or play now and on which days${sports.length ? ` (saved: ${sports.join(', ')})` : ' (sport goes in the week with change_plan also, told yes the moment they say it: it is how their week is)'}; a program they follow can be pasted or sent as a photo and becomes their routines`,
      'which days they can train, about how long, and where: a gym, or what they have at home', 'how long they have trained, and anything that hurts or that they will not do']),
    ...(food ? [] : ['after the week, and only if food matters for what they are after: do_in_app food_targets, which says what it needs to know; told yes once they gave you those numbers for it']),
  ];
  return [`FIRST TALK: they are new, so this is you getting to know them, and you do ask. One short question a message, answerable in one sentence, after a few words about what they just said. Never a list of questions, and never "nothing is logged yet". Still to learn, in this order:`,
    ...learn.map((x) => `- ${x}`),
    `Leave out what stands in MEMORY, what they said in this talk and what they wave away. Save each thing the moment you hear it: how they live, train, eat and want to be coached with remember.`,
    ...(week ? [] : ['Once you know what they are after, the days and the place, stop asking and make their first week with change_plan (new for each workout, then week), told no: it waits behind a button, and you say in two lines what it is. Never trained before: two or three times the same kind of full body, five exercises at most.']),
    'A question of theirs, food they ate or a workout right now always goes first.'].join('\n');
}

/** What is about right to eat, from their own log when it can tell, else from their body: an estimate either way. */
export function foodTargets(records: AnyRecord[], aim: string, said: string, env: Env): Tried {
  const da = env.lang === 'da', rs = live(records), settings = rs.find((r): r is Settings => r.kind === 'settings'), text = `${said} ${aim}`.toLowerCase();
  const n = (re: RegExp) => { const m = re.exec(text)?.[1]; return m ? Number(m.replace(',', '.')) : undefined; };
  const lb = n(/(\d{2,3}(?:[.,]\d)?)\s*(?:lbs?|pounds?|pund)(?!\p{L})/u), told = n(/(\d{2,3}(?:[.,]\d)?)\s*(?:kg|kilos?)(?!\p{L})/u) ?? (lb ? Math.round(lb * 4.5359237) / 10 : undefined);
  const metres = n(/(?<!\d)([12][.,]\d{2})(?!\d)/u), cm = n(/(?<!\d)(1\d{2}|2[0-3]\d)\s*(?:cm|centimet)/u) ?? (metres ? Math.round(metres * 100) : undefined) ?? settings?.body?.heightCm;
  const year = Number(env.today.slice(0, 4)), age = n(/(?<!\d)(\d{2})\s*(?:years?|yrs?|yo|y\/o|år)(?!\p{L})/u), born = n(/(?:born|født)\D{0,8}((?:19|20)\d{2})/u) ?? (age ? year - age : undefined) ?? settings?.body?.birthYear;
  const sex = /(?<!\p{L})(?:female|woman|girl|kvinde|pige)(?!\p{L})/u.test(text) ? 'female' as const : /(?<!\p{L})(?:male|man|boy|guy|mand|dreng|fyr)(?!\p{L})/u.test(text) ? 'male' as const : settings?.body?.sex;
  const last = rs.flatMap((r) => (r.kind === 'bodyweight' ? [r] : [])).sort((a, b) => ((a.day ?? '') < (b.day ?? '') || (a.day === b.day && a.at < b.at) ? -1 : 1)).at(-1), kg = told ?? last?.kg;
  const way = /(?<!\p{L})(?:los|cut|lean|fat|down|tab|slank|ned|fedt|vægttab)/u.test(aim.toLowerCase()) ? 'lose' : /(?<!\p{L})(?:gain|bulk|up|bigger|muscle|mass|tag|op(?!\p{L})|større|muskl|masse)/u.test(aim.toLowerCase()) ? 'gain' : 'keep';
  // two to three weeks of their own food and scale say more than any formula
  const own = buildFacts(records, { now: env.now, tz: env.tz }).food28.facts.find((f) => f.id === 'food28.maintenanceKcal')?.value;
  const missing = [...(kg ? [] : ['weight']), ...(cm || own ? [] : ['height']), ...(born || own ? [] : ['age'])];
  if (missing.length) return { why: `it needs their ${missing.join(', ')}: ask for ${missing.length === 1 ? 'that' : 'those'} in one question, then call again with the answer in to` };
  const week = weekPlan(records, env.today, env.today, 7).filter((d) => d.items.some((i) => i.routine || i.sport)).length, times = week >= 6 ? 1.7 : week >= 4 ? 1.6 : week >= 2 ? 1.5 : 1.4;
  const rest = own ? 0 : 10 * kg! + 6.25 * cm! - 5 * (year - born!) + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78), hold = typeof own === 'number' ? own : rest * times;
  const [lo, hi] = TARGET_RANGE.kcal, kcal = Math.min(hi, Math.max(lo, Math.round((hold + (way === 'lose' ? -Math.min(500, hold * 0.17) : way === 'gain' ? Math.min(300, hold * 0.1) : 0)) / 50) * 50));
  // by the weight that needs feeding: a lot of body fat doesn't
  const lean = cm ? Math.min(kg!, 27 * (cm / 100) ** 2) : kg!, protein = Math.round((lean * (way === 'lose' ? 2 : 1.8)) / 5) * 5;
  const was = settings?.targets, body = { ...settings?.body, ...(cm ? { heightCm: cm } : {}), ...(born ? { birthYear: born } : {}), ...(sex ? { sex } : {}) };
  const sameBody = JSON.stringify(Object.entries(body).sort()) === JSON.stringify(Object.entries(settings?.body ?? {}).sort());
  const weighed: Op[] = told && last?.kg !== told ? [{ op: 'create', record: { id: newId('bw'), kind: 'bodyweight', day: env.today, kg: told } as NewRecord }] : [];
  if (was?.kcal === kcal && was.protein === protein && sameBody) return weighed.length ? { ops: weighed, label: `${da ? 'Vejning' : 'Weigh-in'}: ${fmtNum(told!, env.lang, 1)} kg`, says: ` Their targets of ${kcal} kcal and ${protein} g protein still fit that weight, so those stay.` } : { why: `their targets are ${kcal} kcal and ${protein} g protein already, and that fits` };
  const ops: Op[] = settings ? [{ op: 'update', id: settings.id, set: sameBody ? {} : { body }, target: { key: 'kcal', before: was?.kcal, value: kcal } }, { op: 'update', id: settings.id, set: {}, target: { key: 'protein', before: was?.protein, value: protein } }]
    : [{ op: 'create', record: { id: 'settings', kind: 'settings', ...defaultSettings(), body, targets: { kcal, protein } } as NewRecord }];
  ops.push(...weighed);
  const pace = way === 'lose' ? ', less to lose fat' : way === 'gain' ? ', more to gain' : '';
  return { ops, label: da ? `Dagens mål: ${kcal} kcal og ${protein} g protein` : `Daily targets: ${kcal} kcal and ${protein} g protein`,
    says: ` ${own ? `From their own log: about ${own} kcal holds their weight` : `An estimate from their body and ${week} training ${week === 1 ? 'day' : 'days'} a week: about ${Math.round(hold / 50) * 50} kcal holds their weight`}${pace}. Say it is a start: after two or three weeks of logged food and a few weigh-ins it is worked out from their own numbers.${told && last?.kg !== told ? ` Their weight, ${told} kg, is logged with it.` : ''}` };
}
