/**
 * What the first talk leads to (docs/coach/IN-APP.md "The first talk"): the first week out of their answers, that week as
 * days to look at before the tap, the reasons in it that are theirs, and the closing card with all of it. Worked out from
 * the records, so a card never shows something that isn't saved.
 */
import { settingsIn } from '../engine/log';
import type { ActivityType, AnyRecord, Plan, Routine } from '../engine/model';
import { minutesOf } from '../engine/routines';
import { buildStarter, type StarterAnswers } from '../engine/starter';
import { WEEKDAY } from '../engine/mergeOld';
import { weekdayOf } from '../engine/time';
import { exerciseInfo, exerciseName } from '../engine/training';
import { dayWord, SPORT_WORDS } from '../engine/week-words';
import { ANY_DAY, comesIn, daysOf, daysOff, experienceIn, minutesIn, onlyNo, otherDays, painsIn, placeIn, sportSaid, UNSURE, unwanted } from './first-heard';
import { QUESTIONS } from './first-questions';
import type { Met } from './first-talk';
import type { Env, PlanStep } from './plan-words';
import { saysSport } from './untrusted';
import { homeDay } from '../home/home';
import { readDay, waitsToday } from '../home/today';

type Lang = Env['lang'];
export interface WeekDay { day: string; items: { name: string; time?: string; /** its exercises, and about how long */ more?: string }[] }
/** A week, and what it all became, drawn as rows instead of a wall of text. `lead` is said above it. */
export interface TalkCard { lead?: string; week?: WeekDay[]; why?: string[]; rows?: { k: string; v: string }[]; end?: string }

const list = (xs: string[], lang: Lang) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'da' ? 'og' : 'and'} ${xs.at(-1)}`);
const up = (x: string) => x.replace(/^\p{L}/u, (c) => c.toUpperCase());

export const goalWords = (records: AnyRecord[]) => records.flatMap((r) => (r.kind === 'memory' && !r.deleted && r.topic === 'goal' && !r.validUntil ? [r.text] : []));
/** Which way the food goes: stronger and less fat is still less. */
export const foodAim = (records: AnyRecord[]) => { const g = goalWords(records).join(' '); return /fat(?!i)|fedt|lose|losing|tabe|slank|lean/iu.test(g) ? 'lose' : /musc|musk|bigger|større|gain|tage på/iu.test(g) ? 'gain' : 'keep'; };

function answersFrom(records: AnyRecord[], said: Met['said'] = {}): StarterAnswers {
  const goal = goalWords(records).join(' '), hurt = said.hurt ?? '', else_ = Object.entries(said).flatMap(([t, x]) => (t === 'hurt' ? [] : [x])).join('. ');
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), sports = Object.entries(plan?.activities ?? {}).flatMap(([d, all]) => (all as ActivityType[]).map((sport) => ({ weekday: Number(d), sport })));
  const minutes = minutesIn(said.long ?? '', true), off = Object.values(said).flatMap(daysOff), asked = daysOf(said.days ?? ''), experience = experienceIn(said.level ?? '');
  const days = Array.isArray(asked) ? asked.filter((d) => !off.includes(d)) : asked && ANY_DAY.test(said.days ?? '') && experience === 'experienced' ? 4 : asked;
  // told in passing counts too: "I did deadlifts once, but they hurt my back"
  const hurts = [...new Set([...painsIn(hurt, true), ...painsIn(else_)].flatMap((p) => (p.joint ? [p.joint] : [])))], avoid = [...new Set([...unwanted(hurt, true), ...unwanted(else_)])];
  const { access, bar } = placeIn(said.place ?? '', true) ?? { access: 'fullGym' as const, bar: true };
  return {
    // "floorball tuesday", once the question was which sport: not in the week by name, but nothing else goes there
    busy: otherDays(said.now ?? ''),
    goal: /musc|musk|bigger|større/iu.test(goal) ? 'muscle' : /strong|stærk/iu.test(goal) ? 'strength' : /fat|fedt|lose|tabe/iu.test(goal) ? 'fatloss' : 'general',
    days: Array.isArray(days) && !days.length ? 2 : days ?? 2, access, sports, hurts, avoid, experience,
    // weights at home are no bar to hang from, unless they say so
    bare: access === 'bodyweight' || (access === 'homeDumbbells' && !bar), ...(minutes ? { minutes } : {}),
  };
}

/** Their first week from what they told the phone, as the Coach would prepare it. */
export function firstWeek(records: AnyRecord[], met: Met | undefined, lang: Lang, today: string): PlanStep[] {
  const made = buildStarter({ ...answersFrom(records, met?.said), from: weekdayOf(today) }), step = (change: string, routine: string, to: string): PlanStep => ({ change, routine, exercise: '', to, when: '' });
  const named = (name: string) => { const own = made.routines.length === 1 ? name.replace(/ A$/u, '') : name; return lang === 'da' ? own.replace('Full body', 'Hele kroppen').replace('Upper', 'Overkrop').replace('Lower', 'Underkrop').replace('Legs', 'Ben') : own; };
  const s = { ...made, routines: made.routines.map((r) => ({ ...r, name: named(r.name) })) };
  const items = (r: (typeof s.routines)[number]) => r.items.map((i) => `${exerciseName(exerciseInfo(i.exerciseId, records), 'en')} ${i.targetDurationSec ? `${i.workingSets}x${i.targetDurationSec}s` : `${i.workingSets}x${i.repMin}-${i.repMax}`} rest ${i.restSec}`).join(', ');
  const used = s.routines.map((r, i) => ({ r, days: Object.entries(s.weekly).flatMap(([d, n]) => (n === i ? [Number(d)] : [])) })).filter((x) => x.days.length);
  return [...used.map(({ r }) => step('new', r.name, items(r))), step('week', '', used.flatMap(({ r, days }) => days.map((d) => `${WEEKDAY[d].toLowerCase()} ${r.name}`)).join(', '))];
}

/** Which of their answers made it this week, and what was left out for them. */
export function whyThis(records: AnyRecord[], met: Met | undefined, lang: Lang): string[] {
  const L = (en: string, da: string) => (lang === 'da' ? da : en), a = answersFrom(records, met?.said), said = met?.said ?? {};
  const names = (ids: string[]) => list(ids.map((id) => exerciseName(exerciseInfo(id, records), lang).toLowerCase()), lang), used = (x: StarterAnswers) => new Set(buildStarter(x).routines.flatMap((r) => r.items.map((i) => i.exerciseId)));
  const pains = [...painsIn(said.hurt ?? '', true), ...painsIn(Object.entries(said).flatMap(([t, x]) => (t === 'hurt' ? [] : [x])).join('. '))].filter((p, i, all) => all.findIndex((x) => x.en === p.en) === i);
  const now = used(a), free = used({ ...a, hurts: [], avoid: [] }), out = [...free].filter((id) => !now.has(id)), instead = [...now].filter((id) => !free.has(id));
  const joints = pains.filter((p) => p.joint), other = pains.filter((p) => !p.joint), who = joints.length ? up(L(`for ${list(joints.map((p) => p.en), lang)}`, `for ${list(joints.map((p) => p.da), lang)}s skyld`)) : L('Because you asked', 'Fordi du bad om det');
  const off = new Set(a.sports!.map((s) => s.weekday)), sports = [...new Set(a.sports!.map((s) => sportSaid(s.sport, lang)))], lifting = Object.entries(buildStarter(a).weekly).flatMap(([d, n]) => (n === null ? [] : [Number(d)]));
  return [
    ...(out.length ? [instead.length ? L(`${who}: ${names(instead)} instead of ${names(out)}.`, `${who}: ${names(instead)} i stedet for ${names(out)}.`) : L(`${who}: no ${names(out)}.`, `${who}: ingen ${names(out)}.`)]
      : joints.length ? [L(`Nothing in it is heavy on ${list(joints.map((p) => p.en), lang)}.`, `Der er ikke noget i den, der er hårdt ved ${list(joints.map((p) => p.da), lang)}.`)] : []),
    ...(other.length ? [L(`If an exercise bothers ${list(other.map((p) => p.en), lang)}, swap it right there in the workout.`, `Hvis en øvelse generer ${list(other.map((p) => p.da), lang)}, så byt den lige der i træningen.`)] : []),
    ...(sports.length && lifting.every((d) => !off.has(d)) ? [L(`Your ${list(sports, lang)} days are left alone.`, `Dagene med ${list(sports, lang)} er holdt fri.`)] : []),
    ...(a.busy!.length && lifting.every((d) => !a.busy!.includes(d)) ? [L('The days of your sport stay free.', 'Dagene med din sport er holdt fri.')] : []),
    ...(Array.isArray(daysOf(said.days ?? '')) ? [] : [L('The days are my guess. You can move them under Train.', 'Dagene er mit gæt. Du kan flytte dem under Træn.')]),
  ];
}

/** The week as it repeats, day by day, Monday first; undefined when it has no fixed days. `short`: without what is in the workouts. */
export function weekDays(records: AnyRecord[], lang: Lang, short = false): WeekDay[] | undefined {
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  if (!plan || (plan.mode !== 'weekly' && plan.rotation.order.length)) return;
  const L = (en: string, da: string) => (lang === 'da' ? da : en), names = lang === 'da' ? ['Søndag', 'Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const days = [1, 2, 3, 4, 5, 6, 0].flatMap((d): WeekDay[] => {
    const r = records.find((x): x is Routine => x.kind === 'routine' && !x.deleted && x.id === plan.weekly[d]);
    const items = [
      ...(r ? [{ name: r.name, ...(short ? {} : { more: `${up(r.items.map((i) => exerciseName(exerciseInfo(i.exerciseId, records), lang).toLowerCase()).join(', '))}. ${L('About', 'Cirka')} ${minutesOf(r)} min.` }) }] : []),
      ...(plan.activities[d] ?? []).map((s) => { const time = plan.sportTimes?.[d]?.[s]; return { name: SPORT_WORDS[s][lang], ...(time ? { time } : {}) }; }),
    ];
    return items.length ? [{ day: names[d], items }] : [];
  });
  return days.length ? days : undefined;
}

/** The first words of the end, by name. */
export function closing(records: AnyRecord[], lang: Lang): string {
  const name = settingsIn(records)?.name, da = lang === 'da';
  return `${da ? 'Det var det hele' : 'That was the last question'}${name ? `, ${name}` : ''}. ${da ? 'Se her, hvad du har fået ud af det.' : 'Look what you made in a few minutes.'}`;
}

/** "yes, I have a match on 16 January" → "A match on 16 January"; nothing when nothing is. */
function comingUp(said = ''): string | undefined {
  if (onlyNo(said) || UNSURE.test(said) || Object.values(QUESTIONS.dates.picks!).flat().includes(said)) return;
  return up(said.trim().replace(/^(?:(?:yes|yeah|yep|ja|jo)(?!\p{L})[\s,.!]*)?(?:(?:i(?:['’]ve| have)(?: got)?|there(?:['’]s| is)|jeg har|der er)\s+)?/iu, '').replace(/[.\s]+$/u, '')) || undefined;
}

/** "Build muscle, I also wrestle" is one goal and something they do, which stands in the week above; a match they told with it stands under Coming up. */
const onlyGoal = (goals: string[]): string[] => goals.map((g) => {
  const parts = g.split(/\s*[,.;]\s*(?:(?:and|og)\s+)?|\s+(?:and|og)\s+(?=(?:i|jeg)\s)/iu).filter(Boolean), left = parts.filter((p) => !(/^(?:i|jeg)\s/iu.test(p) && (saysSport(p) || comesIn(p)) && !/(?<!\p{L})(?:want|like|need|vil|gerne|skal)(?!\p{L})/iu.test(p)));
  return left.length && left.length < parts.length ? left.join(', ') : g;
});

/** All of it, at the end: what their answers led to, from what is saved, and what comes first. */
export function became(records: AnyRecord[], met: Met | undefined, env: Env): TalkCard {
  const { lang } = env, L = (en: string, da: string) => (lang === 'da' ? da : en), s = settingsIn(records), { kcal, protein } = s?.targets ?? {}, week = weekDays(records, lang, true), said = met?.said ?? {};
  // today's training only while Home still offers it: late in the evening it is the next one, as on Home
  const home = readDay(records, env), start = waitsToday(home)?.item?.routine, next = start ? { day: home.key } : home.plan.find((d) => d.day > home.key && d.items.some((i) => i.routine && i.state === 'planned')), first = start ?? home.plan.find((d) => d.day === next?.day)?.items.find((i) => i.routine && i.state === 'planned')?.routine;
  const ready = !!start && (({ moments, now }) => moments[now].pill?.b?.act === 'start')(homeDay(records, env)), quiet = records.some((r) => r.kind === 'coachItem' && !r.deleted && r.quietTopic === 'food'), soon = comingUp(said.dates), goal = goalWords(records), pains = painsIn(said.hurt ?? '', true), talk = said.coached;
  const row = (en: string, da: string, v: string | undefined) => (v ? [{ k: L(en, da), v }] : []), when = next && dayWord(next.day, env.today, lang);
  return {
    ...(week ? { week } : {}),
    rows: [
      ...row('Goal', 'Mål', onlyGoal(goal).join(', ')),
      ...row('Food', 'Mad', kcal || protein ? `${[kcal ? `${kcal} kcal` : '', protein ? `${protein} g protein` : ''].filter(Boolean).join(L(' and ', ' og '))} ${L('a day', 'om dagen')}` : quiet ? L('Left alone, as you asked', 'Den lader jeg ligge, som du bad om') : undefined),
      ...row('I look after', 'Jeg passer på', pains.length ? up(list(pains.map((p) => (lang === 'da' ? p.da : p.en)), lang)) : undefined),
      ...row('Reminder', 'Påmindelse', s?.trainAt ? env.mute ? L(`${s.trainAt}, once you let Aven send notifications`, `${s.trainAt}, når du lader Aven sende notifikationer`) : L(`${s.trainAt} on the days you train`, `${s.trainAt} de dage, du træner`) : undefined),
      ...row('Coming up', 'Kommer snart', soon),
      ...row('How I talk', 'Sådan taler jeg', talk && !/^\W*(?:only when|kun når)/iu.test(talk) ? talk : undefined),
    ],
    // Home stands on something else by then (dinner, at half past nine in the evening): the button is under Train at any hour
    end: first && when ? (start ? L(`First up: ${first.name}, today. About ${minutesOf(first)} minutes. ${ready ? 'Tap Start on Home.' : 'It’s under Train when you’re ready.'}`, `Først: ${first.name}, i dag. Cirka ${minutesOf(first)} minutter. ${ready ? 'Tryk Start på Hjem.' : 'Den ligger under Træn, når du er klar.'}`)
      // after midnight, before the day begins
      : next!.day === env.today ? L(`First up: ${first.name}, today. About ${minutesOf(first)} minutes. It stands ready on Home in the morning.`, `Først: ${first.name}, i dag. Cirka ${minutesOf(first)} minutter. Den står klar på Hjem i morgen tidlig.`)
      : L(`First up: ${first.name}, ${/^[A-Z]/u.test(when) ? `on ${when}` : when}. About ${minutesOf(first)} minutes. It stands ready on Home that day. Until then: rest easy.`, `Først: ${first.name}, ${/^i /u.test(when) ? when : `på ${when}`}. Cirka ${minutesOf(first)} minutter. Den står klar på Hjem den dag. Indtil da: slap af.`))
      : L('Next: put your program in under Train, Routines. Then your week fills itself.', 'Nu mangler kun dit program: læg det ind under Træn, Programmer. Så fylder ugen sig selv.'),
  };
}

/** The same in plain lines, for the talk itself and for a screen that draws no cards. */
export const plain = (c: TalkCard): string => [
  ...(c.week ? [c.week.map((d) => `${d.day}: ${d.items.map((i) => `${i.name}${i.time ? ` ${i.time}` : ''}`).join(', ')}`).join('\n')] : []),
  ...(c.why?.length ? [c.why.join(' ')] : []), ...(c.rows?.length ? [c.rows.map((r) => `${r.k}: ${r.v}`).join('\n')] : []), ...(c.end ? [c.end] : []),
].join('\n\n');
