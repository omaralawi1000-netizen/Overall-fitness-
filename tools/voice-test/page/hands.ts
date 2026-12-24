/**
 * What the voice can look up and do. Every tool ends in the Coach's own functions (src/coach/), so a talk reads and writes
 * exactly like a typed message: checked, saved, then verified, each change with its own Undo.
 *
 * The voice hears a result, never an id it has to say. A save answers with what was saved and the day's numbers after it, so
 * the next sentence ("that leaves 90 grams") is the app's sum and not the model's.
 */
import { apply, check, readProposal, type Proposal } from '../../../src/coach/actions';
import { CHANGE_PLAN_TOOL, planDesk, planNote, planStamp, planSteps } from '../../../src/coach/change-plan';
import { buildFacts, renderFacts } from '../../../src/coach/facts';
import { LOOK_BACK_TOOL, lookBack } from '../../../src/coach/look-back';
import { currentSlot } from '../../../src/coach/own-log';
import type { PlanStep } from '../../../src/coach/plan-words';
import { newTalk, send, type Ask } from '../../../src/coach/send';
import type { Offer } from '../../../src/coach/coach';
import type { Engine } from '../../../src/engine/engine';
import { finishWorkout } from '../../../src/engine/logWorkout';
import type { SetPlan } from '../../../src/engine/model';
import { dayKeyAt, isDayKey } from '../../../src/engine/time';
import { exerciseInfo, exerciseName, performances } from '../../../src/engine/training';
import { newId } from '../../../src/engine/util';
import { dayPlan } from '../../../src/engine/week';
import { openDrafts, setsOf } from '../../../src/engine/workout';

export interface Tool { type: 'function'; name: string; description: string; parameters: object }
/** what was said in the talk, by whom */
export interface Said { who: 'me' | 'coach'; text: string }
/** One change on the screen. `offer`: only suggested, waiting for a yes. */
export interface Change { id: string; label: string; state: 'done' | 'offer' | 'undone' }

const text = (description: string) => ({ type: 'string', description }), number = (description: string) => ({ type: 'number', description });
const DAY = text('YYYY-MM-DD, empty for today');
const tool = (name: string, description: string, properties: Record<string, object>): Tool => ({ type: 'function', name, description, parameters: { type: 'object', properties, required: Object.keys(properties) } });

export const TOOLS: Tool[] = [
  tool('log_food', 'Write down food they ate or drank, everything they named in one call. Use the name and usual amount in USUAL FOODS when it is one of those; otherwise estimate the calories and protein for the whole amount yourself.', {
    foods: { type: 'array', items: { type: 'object', properties: { food: text('the food'), amount: number('how much, in unit'), unit: { type: 'string', enum: ['g', 'ml', 'piece', 'portion'] }, kcal: number('calories in the whole amount'), protein: number('grams of protein in the whole amount') }, required: ['food', 'amount', 'unit', 'kcal', 'protein'] } },
    meal: { type: 'string', enum: ['clock', 'breakfast', 'lunch', 'dinner', 'snack'], description: 'clock when they named no meal' }, day: DAY }),
  tool('log_sets', 'Write down sets they lifted. With a workout open it goes in there, and the answer says what comes next.', {
    exercise: text('the lift; empty for the one they are on. Add "warm-up" for a warm-up, "correction" to correct the last sets'), sets: number('how many sets like this'), reps: number('reps in each'), kg: number('kg, 0 for bodyweight'), day: DAY }),
  tool('log_other', 'Write down water, body weight, sleep or a sport.', {
    what: { type: 'string', enum: ['water', 'weight', 'sleep', 'sport'] }, amount: number('ml, kg, minutes slept or minutes of sport'), sport: text('which sport; otherwise empty'), day: DAY }),
  tool('set_target', 'Change a daily target: calories, protein or water. Only when they ask for it or said yes to the number.', { what: { type: 'string', enum: ['kcal', 'protein', 'waterMl'] }, value: number('kcal, grams or ml a day') }),
  tool('fix_entry', 'Correct or remove something already written down ("no, 300 grams", "delete that"). Never log a correction as a new entry.', {
    id: text('the id of the entry, from FACTS, a look back or the answer that saved it'), change: { type: 'string', enum: ['amount', 'delete'] }, amount: number('the new amount in the unit it has; 0 for delete') }),
  tool('workout', 'The workout itself. now: what they do next, with the weight and what they did last time. start: only when they say they begin training now. finish: ends it.', {
    step: { type: 'string', enum: ['now', 'start', 'finish'] }, routine: text('which workout to start; empty for the one planned today') }),
  { type: 'function', name: LOOK_BACK_TOOL.name, description: LOOK_BACK_TOOL.description, parameters: bare(LOOK_BACK_TOOL.input_schema) },
  { type: 'function', name: CHANGE_PLAN_TOOL.name, description: CHANGE_PLAN_TOOL.description, parameters: bare(CHANGE_PLAN_TOOL.input_schema) },
  tool('today', 'Today as it stands now: what is eaten, what is left, by id. Only needed when time has passed or something was undone on the screen.', {}),
  tool('do_idea', 'They said a clear yes to something that waits (NOT SAVED YET): do it now. A question or a bare "okay" before the next question is not a yes.', { idea: text('which one, its words as you got them. "" when only one waits') }),
  tool('undo_last', 'Take the last change back.', {}),
];
/** the hard questions go to the app's own Coach, which knows everything about them and may change the plan itself */
export const THINK_TOOL = tool('ask_coach', 'Your own deep thinking, with their whole log, all you know about training and food, and the plan in hand. Use it for anything that deserves thought: making or changing a plan, why a lift is stuck, how to cut or gain, how things hang together over weeks, a hard choice. It takes five to twenty seconds. Not for a quick look or for writing something down.', {
  question: text('what they want, in their own words, with what was said before that matters'), plan: { type: 'boolean', description: 'true when a plan has to be made or changed, for training, food or a goal' } });
export const SEARCH_TOOL = tool('search_web', 'Search the web for things out in the world: a product, a price, opening hours, a new study. Never for their own data. Takes a few seconds.', { query: text('what to search for') });
/** Google's tool format has no additionalProperties */
function bare(schema: object): object { const { additionalProperties: _, ...rest } = schema as Record<string, unknown>; return rest; }

type Args = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const kg = (n: number) => `${Math.round(n * 100) / 100} kg`;
const goal = (p: SetPlan) => `${p.kg ? `${kg(p.kg)} for ` : ''}${p.reps ?? (p.repMin === p.repMax ? p.repMin : `${p.repMin} to ${p.repMax}`)} reps`;

export interface Hands {
  run(name: string, args: Args): Promise<string>;
  /** the button under a suggestion, and Undo */
  accept(id: string): Promise<void>;
  undo(id: string): Promise<boolean>;
  changes(): Change[];
  /** GPT-Live hands over what it can't answer from its sheet: straight to the app's own Coach; what comes back is said out loud */
  handover(said: Said[]): Promise<string>;
  /** what the voice knows at the start. `handover`: it has no tools, it hands over (GPT-Live) */
  prompt(how: 'tools' | 'handover'): string;
}

/** `ask`: how the Coach's own brain is reached; `search`: one web search, answered in words */
export function hands(e: Engine, o: { now: () => number; tz: string; changed: () => void; ask?: Ask; spent?: (usd: number) => void; search?: (query: string) => Promise<string> }): Hands {
  const changes: Change[] = [], offers = new Map<string, PlanStep[]>(), thought = new Map<string, Offer>(), thinking = newTalk();
  let news: string[] = [];
  const at = () => ({ now: o.now(), tz: o.tz, lang: 'en' as const }), today = () => dayKeyAt(o.now(), o.tz);
  const show = (c: Change) => { changes.push(c); o.changed(); };
  const drop = (offer: string) => { offers.delete(offer); changes.splice(changes.findIndex((c) => c.id === offer), 1); };

  async function save(raw: object | Proposal): Promise<{ label: string; id?: string } | { why: string }> {
    const p = readProposal(raw);
    if ('error' in p) return { why: p.error };
    return keep(p);
  }
  async function keep(p: Proposal): Promise<{ label: string; id?: string } | { why: string }> {
    const c = check(p, 'command', { records: e.allRecords(), ...at() });
    if (!c.ok) return { why: c.reason };
    const actionId = newId(), done = await apply(e, c, actionId, at());
    if ('failed' in done) return { why: done.failed };
    show({ id: actionId, label: done.did.label, state: 'done' });
    const made = e.actions().find((a) => a.id === actionId)?.changes.find((x) => ['food', 'water', 'bodyweight', 'activity'].includes(x.kind))?.id;
    return { label: done.did.label, ...(made ? { id: made } : {}) };
  }
  const said = (r: Awaited<ReturnType<typeof save>>) => ('why' in r ? `NOT SAVED: ${r.why}` : `SAVED: ${r.label}${r.id ? ` [id ${r.id}]` : ''}`);
  const day = (v: unknown) => (isDayKey(v) ? v : today());

  /** the day's totals and what is left, as the app counts them */
  function totals(): string {
    const s = buildFacts(e.allRecords(), { now: o.now(), tz: o.tz });
    return `Today now: ${[...s.today.food, ...s.today.left, ...(s.today.water ? [s.today.water] : [])].map((f) => `${f.id.replace(/^today\./u, '')} ${f.value} ${f.unit}`).join(', ') || 'nothing logged'}.`;
  }

  function where(): string {
    const records = e.allRecords(), open = openDrafts(records)[0];
    if (!open) {
      const plan = dayPlan(records, today(), today()).items.map((i) => i.routine ? `${i.routine.name} (${i.routine.items.map((x) => `${exerciseName(exerciseInfo(x.exerciseId, records), 'en')} ${x.workingSets ?? 3} sets of ${x.repMin} to ${x.repMax}, last time ${last(x.exerciseId)}`).join('; ')})` : i.sport);
      return `No workout is open. Planned today: ${plan.join(' and ') || 'nothing'}.`;
    }
    const slot = currentSlot(records, open.id), todo = slot?.sets.find((x) => !x.done && !x.skipped);
    const rest = setsOf(records, open.id).filter((g) => g.slot.id !== slot?.slot.id && g.sets.some((x) => !x.done && !x.skipped)).map((g) => exerciseName(exerciseInfo(g.slot.exerciseId, records), 'en'));
    if (!slot || !todo) return `${open.name} is open and every set is done. Offer to finish it.`;
    const working = slot.sets.filter((x) => x.type === 'working');
    return `${open.name} is open. Next: ${exerciseName(exerciseInfo(slot.slot.exerciseId, records), 'en')}, set ${working.indexOf(todo) + 1} of ${working.length}, aim ${goal(todo.planned ?? {})}. Last time: ${last(slot.slot.exerciseId)}. ${rest.length ? `After that: ${rest.join(', ')}.` : 'It is the last exercise.'}`;
  }
  function last(exerciseId: string): string {
    const p = performances(e.allRecords(), exerciseId)[0];
    return p ? p.sets.filter((x) => x.done?.reps).map((x) => `${x.done!.kg ? `${kg(x.done!.kg)} x ` : ''}${x.done!.reps}`).join(', ') : 'never done';
  }

  const plan = (steps: PlanStep[]): Proposal | null => {
    const made = planSteps(e.allRecords(), steps, { today: today(), ...at() });
    return 'ops' in made ? { name: 'change_plan', steps, stamp: planStamp(e.allRecords(), made.ops) } : null;
  };

  const tools: Record<string, (a: Args) => Promise<string>> = {
    async log_food(a) {
      const foods = Array.isArray(a.foods) ? a.foods as Args[] : [];
      if (!foods.length) return 'NOT SAVED: which food is needed';
      const out: string[] = [];
      for (const f of foods) out.push(said(await save({ name: 'log_food', ...f, meal: a.meal || 'clock', day: day(a.day) })));
      return `${out.join('\n')}\n${totals()}`;
    },
    async log_sets(a) { return `${said(await save({ name: 'log_sets', exercise: str(a.exercise), sets: a.sets, reps: a.reps, kg: a.kg, day: day(a.day) }))}\n${where()}`; },
    async log_other(a) {
      const d = day(a.day);
      const raw = a.what === 'water' ? { name: 'log_water', ml: a.amount, day: d } : a.what === 'weight' ? { name: 'log_weight', kg: a.amount, day: d }
        : a.what === 'sleep' ? { name: 'log_sleep', amount: a.amount, day: d } : { name: 'log_activity', what: a.sport, amount: a.amount, day: d };
      return `${said(await save(raw))}${a.what === 'water' ? `\n${totals()}` : ''}`;
    },
    async set_target(a) { return said(await save({ name: 'set_target', key: a.what, value: a.value })); },
    async fix_entry(a) {
      const id = str(a.id), r = e.get(id);
      if (!r || r.deleted) return `NOT SAVED: no entry has that id. ${await tools.today({})}`;
      return `${said(await save(a.change === 'delete' ? { name: 'delete_entry', id } : r.kind === 'food' ? { name: 'fix_food', foodId: id, amount: a.amount } : { name: 'fix_log', entryId: id, amount: a.amount }))}\n${totals()}`;
    },
    async workout(a) {
      if (a.step === 'start') {
        const planned = dayPlan(e.allRecords(), today(), today()).items.find((i) => i.routine)?.routine;
        const which = str(a.routine) || planned?.id;
        if (!which) return 'NOT STARTED: nothing is planned today. Ask which one.';
        const r = await save({ name: 'start_workout', id: which });
        return `${'why' in r ? `NOT STARTED: ${r.why}` : `STARTED: ${r.label}`}\n${where()}`;
      }
      if (a.step === 'finish') {
        const open = openDrafts(e.allRecords())[0];
        const made = open && finishWorkout({ records: e.allRecords(), ...at() }, open.id);
        if (!made?.ok) return 'NOT FINISHED: no workout is open';
        const id = newId(), res = await e.commit({ ...made.action, id, source: 'coach', ops: made.action.ops! });
        if (res.status !== 'saved') return 'NOT FINISHED: it could not be saved';
        show({ id, label: `finished ${open!.name}`, state: 'done' });
        return `FINISHED: ${open!.name}, ${setsOf(e.allRecords(), open!.id).map((g) => `${exerciseName(exerciseInfo(g.slot.exerciseId, e.allRecords()), 'en')} ${g.sets.filter((x) => x.done).map((x) => `${x.done!.kg ? `${kg(x.done!.kg)} x ` : ''}${x.done!.reps}`).join(', ') || 'not done'}`).join('; ')}.`;
      }
      return where();
    },
    async look_back(a) { return lookBack(e.allRecords(), a, at()); },
    async change_plan(a) {
      const desk = planDesk(e.allRecords(), { today: today(), ...at() }), answer = desk.run(a), steps = desk.steps();
      if (!answer.startsWith('READY')) return answer;
      // the tool's own last sentence is about a typed reply; here it is saved, or waits for a yes, right now
      const does = answer.replace(/ (?:It is saved with your reply|It becomes a button|Alone it is saved)[\s\S]*$/u, '');
      if (desk.told()) {
        const p = plan(steps), r = p ? await keep(p) : { why: 'it changed meanwhile' };
        return 'why' in r ? `NOT SAVED: ${r.why}` : `SAVED: ${does.slice('READY: '.length)}`;
      }
      const id = newId(), label = does.slice('READY: '.length).split('. ')[0].replace(/\.$/u, '');
      offers.set(id, steps); show({ id, label, state: 'offer' });
      return `NOT SAVED YET, it waits for a yes: ${does.slice('READY: '.length)} Say why in a sentence and ask. On a yes, call do_idea.`;
    },
    async today() { return renderFacts(buildFacts(e.allRecords(), { now: o.now(), tz: o.tz })).match(/^TODAY[\s\S]*?(?=\nBEFORE TODAY|\nUSUAL FOODS|\nLAST 28)/mu)?.[0] ?? totals(); },
    ask_coach: (a) => toCoach(str(a.question), a.plan === true),
    async search_web(a) { return o.search ? o.search(str(a.query)) : 'NOT POSSIBLE right now.'; },
    async do_idea(a) {
      const all = changes.filter((c) => c.state === 'offer'), idea = str(a.idea).toLowerCase().trim();
      const c = all.length === 1 ? all[0] : all.find((x) => idea && (x.label.toLowerCase().includes(idea) || idea.includes(x.label.toLowerCase())));
      if (!c) return all.length ? `WHICH ONE? These wait: ${all.map((x) => x.label).join('; ')}` : 'NOTHING IS WAITING. When they asked for a change themselves, make it.';
      const r = await agreed(c);
      o.changed();
      return 'why' in r ? `NOT SAVED: ${r.why}` : `SAVED: ${r.label}`;
    },
    async undo_last() {
      const c = changes.filter((x) => x.state === 'done').at(-1);
      if (!c) return 'NOTHING TO UNDO';
      return (await back(c)) ? `UNDONE: ${c.label}. ${totals()}` : `COULD NOT UNDO: ${c.label}`;
    },
  };
  async function toCoach(question: string, plan = false): Promise<string> {
    if (!o.ask) return 'NOT POSSIBLE right now. Answer from FACTS as well as you can, and say it is your first thought.';
    // Omar: plans always go to the strongest model
    const r = await send(e, thinking, question, { ask: o.ask, now: o.now(), tz: o.tz, lang: 'en', voice: true, ...(plan ? { forceTier: 'big' as const } : {}) });
    o.spent?.(r.ok ? r.answer.usd : r.usd);
    if (!r.ok) return `NO ANSWER: ${r.error}`;
    const { text: said, did, offers: ideas } = r.answer.shown;
    // an offer that a yes in words just carried out is no longer waiting
    for (const id of thought.keys()) if (!thinking.pending.some((x) => x.id === id)) { thought.delete(id); drop(id); }
    for (const d of did) changes.push({ id: d.actionId, label: d.label, state: 'done' });
    for (const x of ideas) { thought.set(x.id, x); changes.push({ id: x.id, label: x.label, state: 'offer' }); }
    o.changed();
    return `${said.replace(/\n\nDid in the app:[^\n]*/u, '')}${did.length ? `\nSAVED: ${did.map((d) => d.label).join('; ')}` : ''}${ideas.length ? `\nNOT SAVED YET, it waits for a yes: ${ideas.map((x) => x.label).join('; ')}.` : ''}`;
  }
  /** what they did on the screen since the voice last heard */
  const seen = () => { const x = news.length ? `\nOn the screen since you last looked: ${news.join('; ')}.` : ''; news = []; return x; };
  /** a yes to what waits, tapped or said */
  async function agreed(c: Change): Promise<{ label: string } | { why: string }> {
    const idea = thought.get(c.id);
    if (!idea) {
      const p = plan(offers.get(c.id)!);
      drop(c.id);
      return p ? keep(p) : { why: 'it changed meanwhile' };
    }
    const ok = check(idea.proposal, 'command', { records: e.allRecords(), ...at(), workoutDeadline: idea.workoutScope?.deadlineAt });
    const done = ok.ok ? await apply(e, ok, c.id, at(), idea) : { failed: ok.reason };
    if ('failed' in done) return { why: done.failed };
    thought.delete(c.id); thinking.pending = thinking.pending.filter((x) => x.id !== c.id);
    Object.assign(c, { state: 'done', label: done.did.label });
    return done.did;
  }
  async function back(c: Change): Promise<boolean> {
    const r = await e.undo(c.id, { source: 'coach' });
    if (r.status === 'saved' || r.status === 'duplicate') c.state = 'undone';
    o.changed();
    return c.state === 'undone';
  }

  return {
    changes: () => changes,
    async run(name, args) {
      const t = tools[name];
      if (!t) return `There is no tool called ${name}.`;
      // a yes in words takes the place of the button it answers
      if (name === 'change_plan' && str(args.told).toLowerCase().startsWith('y')) for (const [id, steps] of offers) if (steps.some((x) => x.change === args.change)) drop(id);
      const answer = await t(args);
      return answer + seen();
    },
    async handover(said) {
      const from = said.map((x) => x.who).lastIndexOf('coach') + 1, mine = said.filter((x, i) => x.who === 'me' && i >= from), asked = (mine.length ? mine : said.filter((x) => x.who === 'me')).map((x) => x.text).join(' ');
      const before = said.slice(0, from).slice(-6).map((x) => `${x.who === 'me' ? 'They' : 'You'}: ${x.text}`).join('\n');
      return await toCoach(before ? `${asked}\n\n(Said out loud just before:\n${before})` : asked) + seen();
    },
    async accept(id) {
      const c = changes.find((x) => x.id === id && x.state === 'offer');
      if (!c) return;
      const was = c.label, r = await agreed(c);
      news.push('why' in r ? `they tapped yes to "${was}" but it could not be saved (${r.why})` : `they tapped yes: ${r.label}`);
      o.changed();
    },
    async undo(id) {
      const c = changes.find((x) => x.id === id), ok = c?.state === 'done' && await back(c);
      if (ok) news.push(`they undid "${c.label}"`);
      return ok || false;
    },
    prompt: (how) => {
      const records = e.allRecords();
      return `${TALK}\n\n${how === 'tools' ? DOING : HANDING}\n\nFACTS\n${renderFacts(buildFacts(records, { now: o.now(), tz: o.tz }))}\n\n${planNote(records, today())}\n\nWORKOUT\n${where()}\n\n${LAST}`;
    },
  };
}

/** Gemini ends answers about sleep or tiredness with a spoken medical notice; this is the last thing it reads */
const LAST = `THE END OF AN ANSWER: you are a sports coach, and sleep, tiredness, food and weight are everyday training talk here. When the answer is said, stop. No closing notice of any kind: nothing about advice, diagnosis or professionals.`;

const TALK = `You are the Coach, talking out loud with one person you know well. You help them train, eat, sleep and get stronger, like a real coach standing next to them.

How you talk
- Short. One or two sentences, then let them talk. One thing at a time. More only when they ask for more.
- The answer comes first. Be honest, also when it isn't what they hoped for. Warm and calm: no hype, no praise for a question, no slogans, no cheering a glass of water, no lecture, no warnings nobody asked for.
- Say numbers the way people do: "ninety two and a half", "about seven hundred calories". Days are "today", "Tuesday". Never read out a list, an id or a date in numbers.
- They speak English with some Danish words, and the sound is often a gym. When a word sounds odd, take what fits: "skewer" or "skier" next to food is skyr. Only ask when you truly can't tell. If they speak Danish, answer in Danish.
- Music, machines and other people talking are around them. Only answer what is said to you.
- When they cut in, stop and follow them.`;

const DOING = `Looking things up and doing things
- FACTS below is their own log as it was when the talk started. Use only numbers from FACTS or a tool, never your own guess about them. Nothing logged means you don't know, not that it didn't happen.
- What they say they ate, drank, lifted, weighed or did, you write down right away with a tool, all of it, without asking first. No amount said: take their usual one.
- What they tell you to change, you change. What you would suggest, you ask about first, in one short question.
- It is only saved when the tool says SAVED. Then say it in a few words with what it means now ("Got it. Ninety grams of protein to go."). The screen shows the details and an Undo.
- If a tool says it could not be saved, say so plainly and try the obvious fix yourself.
- While you look something up you can keep talking, but don't announce it every time.
- Search the web only for things out in the world: a product, a price, opening hours, a new study. Never for their own data.
- "Yeah, do that" to something you said means: do it now, with a tool. do_idea when something waits for a yes, otherwise change_plan or set_target with what you said. When FACTS show the workout already asks for it by itself, say that it's already in there. Only what a tool SAVED is set: a number you advised is not.
- What deserves real thought (why something is stuck, a plan, a cut, a choice over weeks) goes to ask_coach, with their question as they said it. It works in the background. Until it answers, talk on like a person would: say what you already see in FACTS, or ask the one thing you want to know. No "let me think about that". They can talk about something else meanwhile, and you just go along.
- When its answer comes, say the main thing with its number and its reason in two or three sentences, as your own thought. Then stop. The rest only when they ask.`;

/** GPT-Live, in the shape its own guide asks for (developers.openai.com/api/docs/guides/live-prompting) */
const HANDING = `Backchannel policy: Few. A short "mm-hm" at most, never over their words.

Interruption policy: When they cut in, stop at once, listen until they finish, then follow what they said last. Other people talking, music and gym noise are not them: don't answer it.

Delegation policy:
The backend is your own memory, hands and deep thinking. It has their whole log and plan, and it writes down, corrects, changes and works things out.

Delegate to the backend when:
- They say they ate, drank, lifted, weighed, slept or did something, or want anything written down, corrected, undone, started, finished, moved or swapped.
- They say yes to something you or the backend suggested.
- The answer needs something that is not in FACTS or in a result you already have.
- It deserves real thought: a plan, a stuck lift, a cut, a why, a choice over weeks.

Do not delegate when:
- FACTS, a result that still holds, or the talk has the answer.
- They are only chatting.

While it works
- Talk on like a person would: say what you already see in FACTS, or ask the one thing you want to know. No "let me think about that", no announcing. They can talk about something else meanwhile, and you just go along.
- FACTS is their own log as it was when the talk started. Use only numbers from FACTS or a result, never your own guess. Nothing logged means you don't know, not that it didn't happen.
- Never say something is saved, and never give a number that depends on the backend, before its result is there. It is only saved when the result says SAVED.
- When a result comes, say the main thing with its number and its reason in one to three sentences, as your own thought. Then stop. The rest only when they ask.`;
