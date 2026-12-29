/**
 * The Coach's model call from the phone: Claude's Messages API, straight from the browser with the key the person pasted
 * (it stays on the phone, docs/BRIEF.md). The request is the exam's (exam/providers.ts `toClaude`): the reply schema as
 * structured output, the brain's effort, room for thinking, and the prompt cached in the parts every message shares.
 * For a public release the key would live on a small server instead (docs/coach/IN-APP.md).
 */
import { readReply, type CoachRequest, type REPLY_SCHEMA } from './coach';
import { OFFLINE, QUICK_LOG_MODEL, type Effort } from './brains';
import type { QuickAsk } from './quick-log';
import { NOTHING_NEW } from './plan-words';
import type { Ask, Asked } from './send';

/** $ per million tokens, for the spend meter only (exam/providers.ts PRICES, checked 22 Nov and 1 Dec 2026). */
export const WEB_PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.2, cacheWrite: 10 },
};

/** What a pasted Claude API key looks like, checked before it is saved. */
export const looksLikeClaudeKey = (k: string) => /^sk-ant-[\w-]{20,}$/.test(k);

/** Gemini-style schema words (OBJECT, propertyOrdering, maxItems) as the plain JSON Schema Claude takes (= `toJsonSchema`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function jsonSchema(s: any): any {
  if (Array.isArray(s)) return s.map(jsonSchema);
  if (!s || typeof s !== 'object') return s;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (['nullable', 'minimum', 'maximum', 'minItems', 'maxItems', 'format', 'propertyOrdering'].includes(k)) continue;
    if (k === 'type') out.type = String(v).toLowerCase();
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v as object).map(([pk, pv]) => [pk, jsonSchema(pv)]));
    else out[k] = jsonSchema(v);
  }
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

/**
 * The cached parts: rules and knowledge, then this person's facts; this message's cards are never cached. The rules (and the tools
 * before them) are kept an hour: read anew they cost 4 to 5 seconds, and people rarely say two things within five minutes (paid test, 29 Dec).
 */
export function systemBlocks(system: string) {
  const parts: string[] = [];
  let rest = system;
  for (const cut of [/\n\nFACTS \(computed/, /\n\nPLAYBOOKS \(/]) {
    const i = rest.search(cut);
    if (i > 0) { parts.push(rest.slice(0, i)); rest = rest.slice(i); }
  }
  parts.push(rest);
  const cards = parts.length > 1 && /^\n\nPLAYBOOKS \(/.test(parts.at(-1)!);
  return parts.map((text, i) => (cards && i === parts.length - 1 ? { type: 'text', text } : { type: 'text', text, cache_control: { type: 'ephemeral', ...(i === 0 && parts.length > 1 ? { ttl: '1h' } : {}) } }));
}

export function claudeBody(model: string, req: CoachRequest, effort: Effort) {
  const messages = req.turns.map((t) => ({ role: t.role === 'model' ? 'assistant' : 'user', content: t.photo ? [{ type: 'image', source: { type: 'base64', media_type: t.photo.type, data: t.photo.data } }, { type: 'text', text: t.text || '…' }] : t.text || '…' }));
  if (messages[0]?.role !== 'user') messages.unshift({ role: 'user', content: '…' });
  return { model, max_tokens: 1200 + 6000, system: systemBlocks(req.system), messages, output_config: { effort, format: { type: 'json_schema', schema: jsonSchema(req.schema as typeof REPLY_SCHEMA) } } };
}

export interface Usage { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number; /** of those, what is kept an hour: written at twice the input price */ cache_creation?: { ephemeral_1h_input_tokens?: number } | null }
export function costOf(model: string, u: Usage): number {
  const p = WEB_PRICES[model];
  if (!p) return 0;
  const written = u.cache_creation_input_tokens ?? 0, hour = Math.min(written, u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
  return (u.input_tokens * p.in + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (written - hour) * p.cacheWrite + hour * p.in * 2 + u.output_tokens * p.out) / 1e6;
}

/** What went wrong, in words the person can act on (never the raw API message). */
function why(status: number, lang: 'en' | 'da'): string {
  const da = lang === 'da';
  if (status === 401 || status === 403) return da ? 'Nøglen virker ikke. Tjek den under Nøgle.' : "The key doesn't work. Check it under Key.";
  if (status === 429 || status === 529 || status >= 500) return da ? 'Claude har travlt lige nu. Prøv igen om lidt.' : 'Claude is busy right now. Try again in a moment.';
  if (status === -1) return da ? 'Ingen forbindelse. Prøv igen.' : 'No connection. Try again.';
  return da ? 'Svaret kom ikke igennem. Prøv igen.' : "The answer didn't come through. Try again.";
}

/**
 * The "say" text of a reply that is still arriving: the JSON so far, cut wherever the stream is. The reply schema puts
 * "say" first, so the answer can be shown while the rest of the reply (actions, chips) is still being written.
 */
export function partialSay(json: string): string {
  const m = /"say"\s*:\s*"/.exec(json);
  if (!m) return '';
  let out = '';
  for (let i = m.index + m[0].length; i < json.length; i++) {
    const c = json[i];
    if (c === '"') break;
    if (c !== '\\') { out += c; continue; }
    const n = json[i + 1];
    if (n === undefined) break;
    if (n === 'u') { if (i + 5 >= json.length) break; out += String.fromCharCode(parseInt(json.slice(i + 2, i + 6), 16)); i += 5; }
    else { out += ({ n: '\n', t: '\t', r: '', b: '', f: '' } as Record<string, string>)[n] ?? n; i += 1; }
  }
  return out;
}

/** The `search` tool the Coach can call on a turn with search (docs/coach/MODELS-AND-SEARCH.md §4, route B). */
const SEARCH_TOOL = {
  name: 'search',
  description: 'Search the web (Denmark). Returns numbered passages with their addresses.',
  input_schema: { type: 'object', properties: { query: { type: 'string', description: "a short public query, never the person's name or numbers" }, deep: { type: 'boolean', description: 'true for a research question that needs more of each page (studies, evidence, how something works); leave out for a quick fact' }, fresh: { type: 'boolean', description: 'true for something that changes (a record, a rule or list, an event, a price, the newest research): pages from the last year only' } }, required: ['query'], additionalProperties: false },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * Read one streamed reply (server-sent events) into its blocks; `onText` gets the reply's text as it grows. React Native's
 * own fetch has no readable body: there the same events are read once they are all in.
 */
async function readStream(res: Response, onText: (delta: string) => void): Promise<{ blocks: Json[]; stop: string; usage: Json; error?: string }> {
  const blocks: Json[] = [];
  const partial: Record<number, string> = {};
  let usage: Json = {};
  let stop = '';
  let error: string | undefined;
  let buf = '';
  const event = (chunk: string) => {
    const line = chunk.split('\n').find((l) => l.startsWith('data: '));
    if (!line) return;
    let ev: Json;
    try { ev = JSON.parse(line.slice(6)); } catch { return; }
    if (ev.type === 'message_start') usage = { ...ev.message?.usage };
    else if (ev.type === 'content_block_start') { blocks[ev.index] = JSON.parse(JSON.stringify(ev.content_block)); if (ev.content_block.type === 'text') blocks[ev.index].text ??= ''; }
    else if (ev.type === 'content_block_delta') {
      const b = blocks[ev.index];
      if (!b) return;
      if (ev.delta.type === 'text_delta') { b.text += ev.delta.text; onText(ev.delta.text); }
      else if (ev.delta.type === 'input_json_delta') partial[ev.index] = (partial[ev.index] ?? '') + ev.delta.partial_json;
      // thinking goes back to the API unchanged on the next round (the Brave test's run 1 got two 400s without it)
      else if (ev.delta.type === 'thinking_delta') b.thinking = (b.thinking ?? '') + ev.delta.thinking;
      else if (ev.delta.type === 'signature_delta') b.signature = (b.signature ?? '') + ev.delta.signature;
    } else if (ev.type === 'content_block_stop') {
      const b = blocks[ev.index];
      if (b?.type === 'tool_use') { try { b.input = JSON.parse(partial[ev.index] ?? '{}'); } catch { b.input = {}; } }
    } else if (ev.type === 'message_delta') { usage = { ...usage, ...ev.usage }; stop = ev.delta?.stop_reason ?? stop; }
    else if (ev.type === 'error') error = String(ev.error?.type ?? 'error');
  };
  const take = () => { for (let cut; (cut = buf.indexOf('\n\n')) >= 0;) { event(buf.slice(0, cut)); buf = buf.slice(cut + 2); } };
  if (!res.body) { buf = (await res.text()).replace(/\r\n/g, '\n'); take(); }
  else {
    const dec = new TextDecoder();
    const reader = res.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      take();
    }
  }
  if (buf.trim()) event(buf);
  return { blocks: blocks.filter(Boolean), stop, usage, error };
}

/** The answer in what came back, or why there is none. */
function readAnswer(blocks: Json[], stop: string): { reply: NonNullable<Asked['reply']> } | { cause: string } {
  if (stop === 'refusal' || stop === 'max_tokens') return { cause: stop };
  const text = blocks.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
  // after a search the reply can carry a word or two before its JSON: read from the first brace
  try {
    const read = readReply(JSON.parse(text.slice(Math.max(0, text.indexOf('{')))));
    return 'error' in read ? { cause: `${read.error}: ${text.slice(0, 200)}` } : { reply: read.reply };
  } catch { return { cause: `not readable (${stop}): ${text.slice(0, 200)}` }; }
}

const post = (key: () => string, o: { fetchFn?: typeof fetch; base?: string }, body: Json, signal: AbortSignal) => (o.fetchFn ?? fetch)(`${o.base ?? 'https://api.anthropic.com'}/v1/messages`, {
  method: 'POST', signal,
  headers: { 'content-type': 'application/json', 'x-api-key': key(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
  body: JSON.stringify(body),
});

/** longer than this and the line goes to the Coach, who reads it the long way */
const QUICK_MS = 4000;
/** The silent food helper's call (quick-log.ts): one short question, no tools and no thinking, a few rows back. */
export function claudeQuick(key: () => string, o: { fetchFn?: typeof fetch; base?: string } = {}): QuickAsk {
  return async ({ system, user }, signal) => {
    const t0 = performance.now(), ms = () => Math.round(performance.now() - t0), controller = new AbortController(), cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const late = setTimeout(cancel, QUICK_MS);
    try {
      const res = await post(key, o, { model: QUICK_LOG_MODEL, max_tokens: 400, system, messages: [{ role: 'user', content: user }], thinking: { type: 'between_tools' }, output_config: { effort: 'low' } }, controller.signal);
      if (!res.ok) return { usd: 0, ms: ms() };
      const msg: Json = await res.json(), usd = msg.usage ? costOf(QUICK_LOG_MODEL, msg.usage) : 0;
      const text = msg.stop_reason === 'end_turn' ? (msg.content ?? []).filter((b: Json) => b.type === 'text').map((b: Json) => b.text).join('').trim() : '';
      return { ...(text ? { text } : {}), usd, ms: ms() };
    } catch { return { ...(controller.signal.aborted ? {} : { offline: true as const }), usd: 0, ms: ms() }; } finally { clearTimeout(late); signal?.removeEventListener('abort', cancel); }
  };
}

/** a call that came back empty-handed: the words around it may never say that it is done (paid test, 29 Dec: "Rettet til fire kopper" over nothing) */
const NOT_DONE = /^(?:NOT POSSIBLE|Limit reached)/u;
const NEXT_TRY = 'What says NOT POSSIBLE is not done. What they told you or asked for still has to happen: put that call right, or use an action of your reply for it. If neither can, say in plain words that it is not saved. The rest counts as it is.';
/** no new search after this long, and no new look: a look costs only the round, a search its own wait too */
const SEARCH_MS = 12_000, LOOK_MS = 35_000;

/** An `Ask` that calls Claude from the browser with the person's own key. The reply streams; a turn with tools may loop. */
export function claudeAsk(key: () => string, o: { lang: () => 'en' | 'da'; fetchFn?: typeof fetch; base?: string } = { lang: () => 'en' }): Ask {
  return async (model, req, effort, turn): Promise<Asked> => {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    // a stopped or stalled answer ends here, never a spinner without end: Stop, or 60 s
    const controller = new AbortController();
    const cancel = () => controller.abort();
    turn?.signal?.addEventListener('abort', cancel, { once: true });
    if (turn?.signal?.aborted) cancel();
    let deadline = setTimeout(cancel, 60_000);
    const lost = () => (controller.signal.aborted
      ? (o.lang() === 'da' ? 'Svaret tog for lang tid eller blev afbrudt. Prøv igen.' : 'The reply timed out or was interrupted. Try again.')
      : why(-1, o.lang()));
    try {
    const body: Json = claudeBody(model, req, effort);
    const look = turn?.look, plan = turn?.plan, search = turn?.search;
    // their records first: that tool is there on every message, so the cached start of the prompt stays the same
    if (look || plan || search) {
      body.system = [...body.system, { type: 'text', text: [look?.note, plan?.note, search?.note].filter(Boolean).map((n) => `\n\n${n}`).join('') }];
      body.tools = [...(look ? [look.tool] : []), ...(plan?.tools ?? []), ...(search ? [SEARCH_TOOL] : [])];
    }
    const mayLook = () => !!look?.left() && ms() < LOOK_MS, mayPlan = () => !!plan?.left() && ms() < LOOK_MS, maySearch = () => !!search?.left() && ms() < SEARCH_MS;
    /** answered on the phone, at once */
    const hand = (name: string) => !!plan?.tools.some((x) => x.name === name), own = (name: string) => name === look?.tool.name || hand(name);
    let inTurn = true;
    let usd = 0;
    let stop = '';
    let missed: string | undefined;
    // at most 4 requests: the answer, or a search, a second search and then the answer (code allows two searches); one more
    // when the records can be read too, and one when the plan can be changed (stand-ins, the change, another try)
    const rounds = 4 + (look ? 1 : 0) + (plan ? 1 : 0);
    for (let round = 0; round < rounds; round++) {
      let res: Response;
      try {
        res = await post(key, o, { ...body, stream: true }, controller.signal);
      } catch { return { error: lost(), ...(controller.signal.aborted || round ? {} : { cause: OFFLINE }), usd, ms: ms() }; }
      if (!res.ok) return { error: why(res.status, o.lang()), cause: `${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`, usd, ms: ms() };
      let blocks: Json[], usage: Json;
      // the body can still fail after the headers came (a dropped connection): an error to retry, never a hang (Codex, PR #144)
      try {
        if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
          let text = '';
          const r = await readStream(res, (d) => { text += d; if (turn?.onSay) { const s = partialSay(text); if (s) turn.onSay(s); } });
          if (r.error) return { error: why(r.error === 'overloaded_error' ? 529 : 0, o.lang()), usd: usd + (r.usage ? costOf(model, { input_tokens: 0, output_tokens: 0, ...r.usage }) : 0), ms: ms() };
          ({ blocks, usage } = r); stop = r.stop;
        } else {
          const msg = await res.json();
          blocks = msg.content ?? []; usage = msg.usage; stop = msg.stop_reason ?? '';
        }
      } catch { return { error: lost(), usd, ms: ms() }; }
      usd += usage ? costOf(model, { input_tokens: 0, output_tokens: 0, ...usage }) : 0;
      if (stop !== 'tool_use' || !(look || plan || search)) {
        const read = readAnswer(blocks, stop);
        if (!('cause' in read)) return { reply: read.reply, usd, ms: ms() };
        // nothing readable came back (1 of 35 talks, 24 Dec): the same question once more, straight to the answer
        if (missed || stop === 'refusal' || controller.signal.aborted) return { error: why(0, o.lang()), cause: [missed, read.cause].filter(Boolean).join('; then '), usd, ms: ms() };
        missed = read.cause;
        if (body.tools) body.tool_choice = { type: 'none' };
        clearTimeout(deadline); deadline = setTimeout(cancel, 60_000);
        continue;
      }
      const results: Json[] = [];
      let served = false;
      const uses = blocks.filter((x) => x.type === 'tool_use');
      for (const b of uses) {
        const mine = !!look && b.name === look.tool.name && mayLook(), change = !!plan && hand(b.name) && mayPlan(), web = !!search && b.name === 'search' && maySearch();
        served ||= mine || change || web;
        if (change) await plan!.ready?.(b.input);
        const content = mine ? look.run(b.input)
          : change ? plan!.run(b.name, b.input)
          : web ? await search.run(String(b.input?.query ?? ''), b.input?.deep === true, b.input?.fresh === true)
            : 'Limit reached: answer now with what you have, and say what you could not confirm.';
        results.push({ type: 'tool_result', tool_use_id: b.id, content });
      }
      // one clear order, and it is ready: the app's own line with its Undo is the answer, and nobody waits for words around it
      if (uses.every((b) => hand(b.name)) && plan?.enough?.()) return { reply: { say: '', actions: [] }, usd, ms: ms() };
      // the first search's passages go back inside his turn, as fresh text, not as a tool result: after a tool result the
      // answer came all at once at the end (first words 6.4 s), in his turn it streams (2.4 s; search test diag-fresh,
      // 14 Dec). A second search, or a reply that already said something, keeps the tool round. Looks in the records go the
      // same way, a second one too
      const quiet = !blocks.some((x) => x.type === 'text' && String(x.text ?? '').trim());
      if (inTurn && quiet && results.length && (round === 0 || uses.every((b) => own(b.name)))) {
        const last = body.messages.at(-1);
        // said last, so that it reads the calls as made: without it "yeah" to a new plan prepared the same plan five times (24 Dec, 14.9 s)
        const found = `${uses.map((b, i) => `${b.name === 'search' ? `Web search for "${String(b.input?.query ?? '')}" (the search you asked for)` : hand(b.name) ? `${b.name} ${JSON.stringify(b.input)} (you called this)` : `Their records, ${JSON.stringify(b.input)} (the look you asked for)`}:\n${results[i].content}`).join('\n\n')}\n\n(${results.some((r) => NOT_DONE.test(r.content)) ? NEXT_TRY : 'What you called above is done and counts; the same call again changes nothing. Write your answer now, unless something else is still missing.'})`;
        const had = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content;
        body.messages = [...body.messages.slice(0, -1), { ...last, content: [...had, { type: 'text', text: found }] }];
      } else { inTurn = false; body.messages = [...body.messages, { role: 'assistant', content: blocks.filter((x) => x.type !== 'text' || String(x.text ?? '').trim()) }, { role: 'user', content: results }]; } // Claude refuses an empty text block sent back
      // out of searches, looks, time or rounds, or asking only for what is used up: the next request may only answer (the Brave test's run 1 looped without an answer)
      if (!served || results.every((r) => String(r.content).startsWith(NOTHING_NEW)) || !(mayLook() || mayPlan() || maySearch()) || round >= rounds - 2) body.tool_choice = { type: 'none' };
      // a look is instant but the answer after it is a whole new one: it gets its own time
      if (uses.some((b) => own(b.name))) { clearTimeout(deadline); deadline = setTimeout(cancel, 60_000); }
    }
    return { error: why(0, o.lang()), cause: missed ?? 'still asking for tools', usd, ms: ms() };
    } finally { clearTimeout(deadline); turn?.signal?.removeEventListener('abort', cancel); }
  };
}
