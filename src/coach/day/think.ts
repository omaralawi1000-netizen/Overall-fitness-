/**
 * One thought about Home (docs/adaptive.md): Claude gets the facts, may look back in their log a few times, and answers with
 * the pages. An answer with something wrong in it goes back once, with what is wrong; what still fails is left out. Every
 * try is counted, also one that ends in nothing.
 */
import type { DayEvent } from '../../engine/phone';
import { dayKeyAt } from '../../engine/time';
import type { Day } from '../../home/today';
import { costOf, type Usage } from '../claude-web';
import { past, type Past } from '../history';
import { LOOK_BACK_TOOL, lookBack } from '../look-back';
import { asGuest, privateTurn } from '../privacy';
import { CHAT_KEYS, type Kept } from '../chat';
import { factsOf, signsOf } from './facts';
import { dayState, mostOf, sameSubject, spend, thought, type DayState } from './keep';
import { checkAnswer, Names, readAnswer, theirNames, type Answer, type Page } from './pages';
import { ANSWER_SCHEMA, LOOKS, message, RULES } from './prompt';

const TOOL = { name: LOOK_BACK_TOOL.name, input_schema: LOOK_BACK_TOOL.input_schema,
  description: "Look in this person's own records of earlier days, as far back as they go: what they ate, workouts and every set, sport, body weight, sleep and watch data, the plan, earlier talks with you. Nothing logged means unknown, never missed. Averages, changes and bests are already worked out: never add up the lists yourself. Every figure comes with a name to use in braces." };
/** A look is read again on each round, and paid for each time. */
const LOOK_CHARS = 3000, ROUNDS = LOOKS + 3, WHOLE_MS = 150_000;
/** No internet is known at once. An answer lost after this long may have been written, so it is counted as the most a thought costs. */
const LOST_MS = 4000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
export interface ThinkEnv { kept: Kept; key: string; model: string; why: string; events?: DayEvent[]; fetchFn?: typeof fetch; now?: () => number }

/** The last things they wrote in the talk. What was said off the record, or by a guest, isn't among them. */
function wroteLately(kept: Kept, d: Day): { talks: Past[]; wrote: { day: string; text: string }[] } {
  const all = [...past(kept), ...kept.get<Past[]>(CHAT_KEYS.msgs, [])], talks = [...new Map(all.map((m) => [m.id, m])).values()].filter((m) => !privateTurn(m.text) && !asGuest(m.text)).sort((a, b) => a.at - b.at);
  return { talks, wrote: talks.filter((m) => m.role === 'me' && m.at > d.now - 5 * 86_400_000).slice(-10).map((m) => ({ day: dayKeyAt(m.at, d.tz, 5), text: m.text.slice(0, 220) })) };
}

/** Thinks, and puts what comes of it where Home finds it. False when nothing came. */
export async function think(d: Day, o: ThinkEnv): Promise<boolean> {
  const now = o.now ?? Date.now, facts = factsOf(d, o.events), signs = signsOf(d, o.events), names = new Names(facts.list), state = dayState(o.kept), { talks, wrote } = wroteLately(o.kept, d);
  let looks = 0, back = false, paid = false, asked = now(), kept: { pages: Page[]; notebook: string[] } | undefined;
  const done = (r?: { pages: Page[]; notebook: string[] }) => { thought(o.kept, { ...d, now: now() }, { ok: !!r, free: !r && !paid, pages: r?.pages ?? [], ...(r ? { notebook: r.notebook } : {}), signs }); return !!r; };
  const messages: Json[] = [{ role: 'user', content: [{ type: 'text', text: message(d, { why: o.why, facts, names, state, wrote }), cache_control: { type: 'ephemeral' } }] }];
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), WHOLE_MS);
  try {
    for (let i = 0; i < ROUNDS; i++) {
      asked = now();
      const res = await (o.fetchFn ?? fetch)('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', 'x-api-key': o.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: o.model, max_tokens: 6000, system: [{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }], messages, tools: [TOOL], output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER_SCHEMA } } }),
      });
      if (!res.ok) return done(kept);
      const msg: Json = await res.json();
      if (msg.usage) { paid = true; spend(o.kept, costOf(o.model, msg.usage as Usage), now()); }
      const calls = (msg.content ?? []).filter((b: Json) => b.type === 'tool_use');
      if (msg.stop_reason === 'tool_use' && calls.length) {
        messages.push({ role: 'assistant', content: msg.content }, { role: 'user', content: calls.map((c: Json) => ({ type: 'tool_result', tool_use_id: c.id,
          content: looks++ < LOOKS ? names.mark(lookBack(d.records, c.input, { now: d.now, tz: d.tz, lang: d.lang, talks: () => talks }, LOOK_CHARS)) : 'That was the last look. Answer now.' })) });
        continue;
      }
      if (msg.stop_reason !== 'end_turn') return done(kept);
      const a = readAnswer((msg.content ?? []).filter((b: Json) => b.type === 'text').map((b: Json) => b.text).join(''));
      const { wrong, pages } = a ? judge(a, d, o, state, facts, names) : { wrong: ['The answer is not the JSON that was asked for.'], pages: [] };
      // the better of the two stands: a second answer that is worse in another place loses nothing
      if (a && (!kept || pages.length >= kept.pages.length)) kept = pages.length || a.quiet ? { pages, notebook: a.notebook } : kept;
      if (!wrong.length || back) return done(kept);
      back = true;
      messages.push({ role: 'assistant', content: msg.content }, { role: 'user', content: `Not shown yet. Put this right and give the whole answer again:\n${wrong.map((w) => `- ${w}`).join('\n')}` });
    }
    return done(kept);
  } catch {
    if (now() - asked > LOST_MS) { paid = true; spend(o.kept, mostOf(o.model), now()); }
    return done(kept);
  } finally { clearTimeout(late); }
}
function judge(a: Answer, d: Day, o: ThinkEnv, state: DayState, facts: ReturnType<typeof factsOf>, names: Names) {
  const c = checkAnswer(a, { facts, names: names.all, lang: d.lang, known: theirNames(d, (o.events ?? []).map((e) => e.title)), id: `${d.key}.${Math.round(d.real * 60)}` });
  const no = state.nos.filter((n) => n.kind === 'subject'), off = (p: { about: string }) => no.find((n) => sameSubject(n.about, p.about));
  return { wrong: [...c.wrong, ...a.pages.flatMap((p, i) => (off(p) ? [`Page ${i + 1}: they said "Nothing more about ${off(p)!.about}". Leave it out.`] : []))], pages: c.pages.filter((p) => !off(p)) };
}
