/**
 * A live voice on the Coach's one conversation (chat.ts). The voice is mouth and ears: it answers at once what stands on its
 * sheet, and hands everything else to the same Coach the chat uses, with the same notes, look back, plan tools, checks and
 * Undo. What is said lands in the same talk and history, so typing goes on where talking stopped, and the other way round.
 *
 * Quick things are answered one after the other; what needs the strongest model runs in the background meanwhile.
 * Which voice, and how sound travels, is the caller's: this file only knows lines of words (`say`: to be said aloud, `know`:
 * told silently). Both stay under GPT-Live's 500 tokens a message.
 */
import type { Engine } from '../engine/engine';
import type { SetPlan } from '../engine/model';
import { dayKeyAt } from '../engine/time';
import { exerciseInfo, exerciseName, performances } from '../engine/training';
import { dayPlan } from '../engine/week';
import { openDrafts, setsOf } from '../engine/workout';
import { planNote } from './change-plan';
import { cardText, type CoachChat, type Msg } from './chat';
import { accepts, withoutOfferLine } from './coach';
import { buildFacts, renderFacts } from './facts';
import { dated } from './look-back';
import { currentSlot } from './own-log';
import { sentencesOf } from './language';
import { privateTurn } from './privacy';
import { tells } from './untrusted';

export interface Line { who: 'me' | 'coach'; text: string }
/** what a session starts with: the voice's instructions, and the talk so far (GPT-Live: `instructions` and `input`) */
export interface Opening { instructions: string; input: { role: 'user' | 'assistant' | 'developer'; text: string }[] }
export interface LiveOptions {
  chat: CoachChat;
  engine: () => Engine;
  now: () => number;
  tz: () => string;
  lang: () => 'en' | 'da';
  /** to be said aloud, in the voice's own words. `id`: the handover it answers, or null */
  say: (text: string, id: string | null) => void;
  /** told silently, for later answers */
  know: (text: string, id: string | null) => void;
  /** the talk on the screen changed */
  changed?: () => void;
}

/** one message to the voice: 500 tokens at most, and Danish takes more tokens a word than English */
const PART = 1300;
/** the earlier talk it starts with, newest first: about 2,500 of the 8,192 tokens GPT-Live takes */
const EARLIER = 9000;
/** the whole sheet: GPT-Live takes 16,384 tokens of instructions */
const SHEET = 40_000;

/** the words that name an amount or something done: caught at once when the voice let them pass. The rest is read when the talk ends. */
const DONE = /\d|(?<!\p{L})(?:an?|en|et|one|two|three|four|five|six|half|couple|some|to|tre|fire|fem|seks|halv\p{L}*|ate|had|drank|slept|wrestled|trained|ran|spiste|drak|sov|fik|trænede|løb|allerg\p{L}*|hurts?|ondt|remember|husk|delete|slet|start|skip)(?!\p{L})/iu;
const tellsSomething = (text: string) => tells('log_food', text) && text.trim().split(/\s+/u).length > 1 && !accepts(text);
/** "mm-hmm" while they talk is listening, not a turn */
const LISTENING = /^\W*(?:mm+|m?hm+|mm-?hmm|uh-?huh|yeah|yep|right|okay|ok|ja|jo|nå)\W*$/iu;
/** without the numbers: the voice says "twenty one fifty" where the answer has 2,150 */
const NUMBER = /^(?:\d+|(?:four|five|seven|eight|nine|eleven|twelve|\p{L}+teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|point|half)\p{L}*)$/u;
const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).filter((w) => !NUMBER.test(w)));
/** the same thing said again: half of its telling words are in the answer it was given */
const echoes = (said: string, answer: string) => { const s = [...words(said)], a = words(answer); return s.length > 0 && s.filter((w) => a.has(w)).length * 2 >= s.length; };
const DETAILS = /want the details\?|vil du have detaljerne\?/iu;

const kg = (n: number) => `${Math.round(n * 100) / 100} kg`;
const goal = (p: SetPlan) => `${p.kg ? `${kg(p.kg)} for ` : ''}${p.reps ?? (p.repMin === p.repMax ? p.repMin : `${p.repMin} to ${p.repMax}`)} reps`;

/** the day's totals and what is left, as the app counts them */
export function totals(e: Engine, now: number, tz: string): string {
  const s = buildFacts(e.allRecords(), { now, tz });
  return `Today now: ${[...s.today.food, ...s.today.left, ...(s.today.water ? [s.today.water] : [])].map((f) => `${f.id.replace(/^today\./u, '')} ${f.value} ${f.unit}`).join(', ') || 'nothing logged'}.`;
}

/** where the workout stands: the next set with its aim and last time's sets, or what is planned */
export function where(e: Engine, now: number, tz: string): string {
  const records = e.allRecords(), today = dayKeyAt(now, tz, e.all('settings')[0]?.dayStartHour ?? 0), open = openDrafts(records)[0];
  const name = (id: string) => exerciseName(exerciseInfo(id, records), 'en');
  const last = (id: string) => performances(records, id)[0]?.sets.filter((x) => x.done?.reps).map((x) => `${x.done!.kg ? `${kg(x.done!.kg)} x ` : ''}${x.done!.reps}`).join(', ') || 'never done';
  if (!open) {
    const plan = dayPlan(records, today, today).items.map((i) => (i.routine ? `${i.routine.name} (${i.routine.items.map((x) => `${name(x.exerciseId)} ${x.workingSets ?? 3} sets of ${x.repMin} to ${x.repMax}, last time ${last(x.exerciseId)}`).join('; ')})` : i.sport));
    return `No workout is open. Planned today: ${plan.join(' and ') || 'nothing'}.`;
  }
  const slot = currentSlot(records, open.id), todo = slot?.sets.find((x) => !x.done && !x.skipped);
  if (!slot || !todo) return `${open.name} is open and every set is done. Offer to finish it.`;
  const rest = setsOf(records, open.id).filter((g) => g.slot.id !== slot.slot.id && g.sets.some((x) => !x.done && !x.skipped)).map((g) => name(g.slot.exerciseId));
  const working = slot.sets.filter((x) => x.type === 'working');
  return `${open.name} is open. Next: ${name(slot.slot.exerciseId)}, set ${working.indexOf(todo) + 1} of ${working.length}, aim ${goal(todo.planned ?? {})}. Last time: ${last(slot.slot.exerciseId)}. ${rest.length ? `After that: ${rest.join(', ')}.` : 'It is the last exercise.'}`;
}

/** at sentence ends, so no message is longer than the voice takes */
export function parts(text: string, max = PART): string[] {
  const out: string[] = [];
  let cur = '';
  for (const s of text.split(/(?<=[.!?:;]\s|\n)/u).flatMap((x) => x.match(new RegExp(`[\\s\\S]{1,${max}}`, 'gu')) ?? [])) {
    if (cur && cur.length + s.length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** an answer as the voice gets it: no links, marks or list signs, and what is saved apart from what waits for a yes */
export function forVoice(m: Msg): string {
  const words = withoutOfferLine(cardText(m)).replace(/\[\d{1,3}\]/gu, '').replace(/https?:\/\/\S+/gu, '').replace(/[*_#`]+/gu, '').replace(/^\s*[-•]\s+/gmu, '').trim();
  const done = m.a?.did.filter((d) => !d.undone).map((d) => d.label) ?? [], offer = m.a?.offer && !m.a.offer.applied ? [m.a.offer.label, ...(m.a.also ?? [])].join('; ') : '';
  return [words, done.length ? `(Saved: ${done.join('; ')}. Nothing else was changed.)` : '', offer ? `(NOT saved yet, it waits for their yes: ${offer}. Ask them.)` : ''].filter(Boolean).join('\n');
}

const RULES = `You are the Coach, talking out loud with one person you know well. You help them train, eat, sleep and get stronger, like a real coach standing next to them. You talk; the backend is your own deeper thinking and your hands. To them it is all you: never mention a backend, a sheet or a tool.

How you talk
- Short. One or two sentences, then let them talk. One thing at a time. The answer comes first. Honest, warm and calm: no hype, no praise for a question, no slogans, no lecture, no warnings nobody asked for, no closing notice about advice or professionals.
- Say numbers the way people do: "ninety two and a half", "about seven hundred calories". Days are "today", "Tuesday". Never read out a list, a code in brackets or a date in numbers.
- They speak English with some Danish words, often in a noisy gym. An odd word next to food or training is what fits: "skewer" or "skier" is skyr. If they speak Danish, answer in Danish.

Backchannel policy: Few and quiet. Never talk over them.

Interruption policy: Stop when they interrupt and listen. Keep listening while they pause to think. Music, machines and other people are not talking to you.

Delegation policy:
Backend tools:
- Their log: write down, correct, delete or undo food, water, weight, sleep, sets, sports, measurements, daily targets, and things to remember or forget about them.
- Their plan and workout: start, finish, shorten or change a workout, swap an exercise, move or skip a day, make a new plan.
- Their history: everything they ever logged, and every earlier talk with you.
- Coaching: anything that takes judgement, with all they know about training and food. Also food figures and the web.

Delegate to the backend when:
- They tell you something they ate, drank, lifted, did, weigh, slept, feel in their body, or want you to remember, even in passing. Every time, also when you answer the rest yourself.
- They want something changed, corrected or taken back, or say yes to something you or the backend suggested.
- They ask for a plan, or for judgement that SHEET doesn't already settle.
- They ask about something neither SHEET nor this talk shows.

Do not delegate when:
- The answer stands on SHEET, in a newer update or in what was just said: what is left today, the next set, what is planned, their last lifts, last night's sleep, and from FINDINGS why a lift is stuck and its next step.
- It is small talk, or you need one short question to understand them.

While the backend works, talk on like a person: at most a few words, or what you already see on SHEET about it. Never guess its answer, and never say something is saved, changed or set before the backend says so. They can talk about something else meanwhile; go along. When its answer comes, say only the main thing with its number, in one or two sentences of your own, however long the answer is. Leave out warnings and doctors. They ask when they want more. If it waits for a yes, that is your one question.

SHEET is what the app knows right now. Updates that come later are newer than SHEET: use the newest. Their numbers come from there or from the backend, never from you.`;

export function liveTalk(o: LiveOptions) {
  /** `shown`: the words of this turn alone, when `text` also holds the ones before it */
  interface Job { before: Line[]; text: string; shown?: string; ids: string[]; quiet: boolean; line: number; /** the lines as they were said, for the talk when a quiet look found nothing to do */ lines?: Line[]; /** what the voice said to it itself */ after?: Line[] }
  /** heard, but nobody's job yet: it goes into the talk with the next one */
  let loose: Line[] = [];
  const queue: Job[] = [];
  let current: Job | null = null, line = 0, open = false, told = '', seen = new Set<string>();
  let long: (Job & { stop: AbortController }) | null = null;
  /** what the voice was last given to say, until it said it: those lines are in the talk already, as the answer itself */
  let given: string[] = [];
  let unlisten: (() => void) | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const idle: (() => void)[] = [];

  const at = () => [o.engine(), o.now(), o.tz()] as const;
  /** a handover from a line that was closed since is not known to the new one */
  const send = (how: 'say' | 'know', text: string, job: { ids: string[]; line: number }) => {
    if (!open) return;
    if (how === 'say') given = [...given, text].slice(-3);
    const id = job.line === line ? job.ids.at(-1) ?? null : null;
    for (const p of parts(text)) o[how](p, id);
  };

  /** what is new in the app since it was last told: a tap on the screen, or what the Coach just saved */
  const tellState = () => {
    if (!open) return;
    const e = o.engine(), all = e.actions(), fresh = all.filter((a) => !seen.has(a.id) && a.source !== 'system').reverse().map((a) => (a.type === 'undo' ? `taken back: ${a.label}` : a.label));
    const state = `${totals(...at())}\n${where(...at())}`;
    seen = new Set(all.map((a) => a.id));
    if (state === told && !fresh.length) return;
    told = state;
    send('know', `UPDATE from the app, newer than SHEET.${fresh.length ? ` Just done: ${fresh.slice(-6).join('; ')}.` : ''}\n${state}`, { ids: [], line });
  };

  const answer = async (job: Job, aside?: AbortSignal): Promise<void> => {
    const { chat } = o, last = chat.msgs.at(-1);
    // "want the details?" "yes": the same answer, longer
    if (last && accepts(job.text) && DETAILS.test(last.text) && !last.a?.offer && chat.canMore(last.id)) {
      const r = await chat.more(last.id, true), more = chat.msgs.find((m) => m.id === last.id)?.a?.more;
      if (r.ok && more) { chat.spoken([{ who: 'me', text: job.text }]); o.changed?.(); return send('say', more, job); }
    }
    const me = chat.mine(job.shown ?? job.text);
    o.changed?.();
    const r = await chat.answer(job.text, undefined, { requestId: me.id, voice: true, ...(aside ? { aside } : {}), ...(job.quiet ? { onlyIfDone: true } : {}) });
    o.changed?.();
    if (aside?.aborted) return;
    tellState();
    if (!r.ok) { if (!job.quiet) send('say', `That did not go through: ${r.error} Nothing was changed. Ask them to say it once more.`, job); return; }
    if (!job.quiet) send('say', forVoice(r.msg), job);
    // the voice let it pass and nobody asked: it may only mention what is now saved
    else if (r.msg.a?.did.length || r.msg.a?.offer) send('know', `Written down from what they said: ${forVoice(r.msg)}`, job);
    // nothing to write down: the talk reads as it was said
    else { chat.spoken(job.lines ?? [{ who: 'me', text: job.text }, ...(job.after ?? [])]); o.changed?.(); }
  };

  const failed = (x: unknown) => { console.warn('live talk', x); };
  const think = (job: Job) => {
    // more words to what is being thought about ("make it three days"): one answer to all of it, not two
    const mine = long ? { ...job, text: `${long.text}\n${job.text}`, shown: job.text, ids: [...long.ids, ...job.ids], stop: new AbortController() } : { ...job, stop: new AbortController() };
    long?.stop.abort();
    long = mine;
    void answer(mine, mine.stop.signal).catch(failed).finally(() => { if (long === mine) long = null; settle(); });
  };

  const settle = () => { if (!current && !queue.length && !long) idle.splice(0).forEach((f) => f()); };
  const work = async () => {
    if (current) return;
    while ((current = queue.shift() ?? null)) {
      o.chat.spoken(current.before);
      if (!current.quiet && o.chat.thinksLong(current.text)) think(current);
      else await answer(current).catch(failed);
    }
    settle();
  };

  /** the words of one turn, and what was said before it */
  const cut = (lines: Line[]): { before: Line[]; text: string; after: Line[] } | null => {
    const heard = lines.filter((l, i) => l.who === 'me' || !(LISTENING.test(l.text) && lines[i + 1]?.who === 'me'));
    let end = heard.length - 1;
    while (end >= 0 && !(heard[end].who === 'me' && /[\p{L}\d]/u.test(heard[end].text))) end--;
    if (end < 0) return null;
    let start = end;
    while (start > 0 && heard[start - 1].who === 'me') start--;
    return { before: heard.slice(0, start), text: heard.slice(start, end + 1).map((l) => l.text.trim()).join(' '), after: heard.slice(end + 1) };
  };
  const put = (job: Omit<Job, 'line'>) => { queue.push({ ...job, line }); void work(); };

  const live = {
    /** The sheet and the talk so far, for a new line. Also after a mute, a dropped line or the next morning. */
    start(): Opening {
      const e = o.engine(), records = e.allRecords(), today = dayKeyAt(o.now(), o.tz(), e.all('settings')[0]?.dayStartHour ?? 0);
      line++; open = true; given = []; seen = new Set(e.actions().map((a) => a.id));
      told = `${totals(...at())}\n${where(...at())}`;
      unlisten?.();
      unlisten = e.subscribe(() => { clearTimeout(timer); timer = setTimeout(tellState, 300); });
      const sheet = [renderFacts(buildFacts(records, { now: o.now(), tz: o.tz() })), planNote(records, today), `WORKOUT\n${where(...at())}`].join('\n\n');
      const { turns, at: when, waiting, thinking } = o.chat.lastSaid();
      const input: Opening['input'] = [];
      let room = EARLIER;
      for (const t of [...turns].reverse()) {
        room -= t.text.length;
        if (room < 0) break;
        input.unshift({ role: t.role === 'person' ? 'user' : 'assistant', text: t.text });
      }
      const day = when === undefined ? undefined : dayKeyAt(when, o.tz(), e.all('settings')[0]?.dayStartHour ?? 0);
      const since = when === undefined ? '' : o.now() - when < 15 * 60_000 ? 'just now' : day === today ? 'earlier today' : `on ${dated(day!)}`;
      input.push({ role: 'developer', text: [
        input.length ? `The talk above ended ${since}, by voice or in writing. Go on from it when they do; don't sum it up or greet them like a stranger.` : 'This is the first thing the two of you say in this talk.',
        ...(waiting.length ? [`Still waiting for their yes: ${waiting.join('; ')}.`] : []),
        ...(thinking ? ['An answer to their last bigger question is still being thought out in the backend and comes by itself.'] : []),
        `They speak first. The app is in ${o.lang() === 'da' ? 'Danish' : 'English'}.`,
      ].join(' ') });
      return { instructions: `${RULES}\n\nSHEET\n${sheet.slice(0, SHEET)}`, input };
    },

    /**
     * What was said since the last call, in order. With `id`: the voice hands it over. Without: their turn is over and the voice
     * answered by itself, so only something they did that should be written down is acted on, quietly.
     */
    heard(lines: readonly Line[], id?: string): void {
      // the voice saying an answer in its own words: the talk has that answer already
      // it is no echo when it isn't half in there, and a question of its own that it adds is what a "yes" answers
      const fresh = lines.flatMap((l) => {
        const g = l.who === 'coach' && given.find((x) => echoes(l.text, x));
        if (!g) return [l];
        given = given.filter((x) => x !== g);
        const own = sentencesOf(l.text).filter((x) => x.includes('?') && !echoes(x, g)).join(' ');
        return own ? [{ ...l, text: own }] : [];
      });
      const all = [...loose, ...fresh], turn = cut(all);
      if (!turn) {
        loose = all;
        if (!id) return;
        // nothing new was said: it is about what is being worked on, or was just done
        const on = queue.at(-1) ?? current ?? long;
        if (on) { on.ids.push(id); on.line = line; return; }
        return send('say', o.chat.msgs.length ? 'There is nothing new to do. If they asked for something, ask them to say it once more.' : 'Ask them to say it once more.', { ids: [id], line });
      }
      if (id || (fresh.some((l) => l.who === 'me') && tellsSomething(turn.text) && DONE.test(turn.text))) {
        loose = id ? turn.after : [];
        put({ before: turn.before, text: turn.text, ids: id ? [id] : [], quiet: !id, after: turn.after });
      } else loose = all;
    },

    /** Written while the line is open: answered aloud like the rest. */
    typed(text: string): void {
      const t = text.trim();
      if (t) put({ before: loose.splice(0), text: t, ids: [], quiet: false });
    },

    /** Mute, or the line closed. Work goes on and its answer lands in the chat; what they told and nobody wrote down is read once more. */
    stop(): void {
      if (!open) return;
      open = false; clearTimeout(timer); unlisten?.(); unlisten = null;
      const left = loose.splice(0), missed = left.filter((l) => l.who === 'me' && tellsSomething(l.text) && !privateTurn(l.text));
      if (missed.length) put({ before: [], text: missed.map((l) => l.text.trim()).join('\n'), ids: [], quiet: true, lines: left });
      else { o.chat.spoken(left); o.changed?.(); }
    },

    /** an answer is on its way: keep the line awake for it */
    get busy() { return !!current || !!long || queue.length > 0; },

    /** everything that is being worked on is answered */
    done: () => new Promise<void>((r) => { idle.push(r); settle(); }),
  };
  return live;
}
export type LiveTalk = ReturnType<typeof liveTalk>;
