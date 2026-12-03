/**
 * One way to call Gemini or Claude for the Coach exam, with a spend guard (E2 plan v2).
 *
 * The exam harness speaks Gemini's request shape (old Aven's Coach was built for it). `call(model, body)` sends that body
 * to Gemini as it is, or turns it into a Claude request when the model is a `claude-*` one, and always answers in
 * Gemini's response shape, so the rest of the harness does not change.
 *
 * Money: every call is priced BEFORE it is sent (a safe upper guess) and refused if it could cross the cap; the real cost
 * from the reply's token counts is then written to a ledger (one JSON line per call). A model with no price, or a price
 * past its "until" date, refuses to run: prices change, so the guard fails closed.
 *
 * Keys: never read from code. Gemini: the GEMINI_API_KEY environment variable as a header, or none when a proxy adds it.
 * Claude: AVEN_ANTHROPIC_KEY (Omar's PC) or ANTHROPIC_API_KEY. Nothing here prints a key or a header.
 */
import Anthropic from '@anthropic-ai/sdk';
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// ── prices ──
export interface Price {
  /** US dollars per million tokens */
  in: number; out: number; cacheRead: number;
  /** per web search or grounded request */
  search: number;
  /** last day this price is known to hold (YYYY-MM-DD) */
  until: string;
}
/**
 * Checked 3 Nov 2026 against the official pages (aistudio.google.com/docs/pricing; the Claude API pricing table).
 * Gemini's output price includes thinking tokens; so does Claude's (thinking is billed as output). Search fees are a safe
 * upper guess: Claude web search is $10 per 1,000; Gemini grounding is billed per grounded prompt.
 */
export const PRICES: Record<string, Price> = {
  'gemini-3.8-flash': { in: 0.75, out: 3.75, cacheRead: 0.075, search: 0.035, until: '2026-12-31' },
  // Gemini 4 (22 Nov 2026, aistudio.google.com/docs/pricing, Standard paid tier; output includes thinking)
  'gemini-4-neon': { in: 3, out: 15, cacheRead: 0.15, search: 0.014, until: '2026-12-31' },
  'gemini-4-hydrogen': { in: 1.5, out: 7.5, cacheRead: 0.075, search: 0.014, until: '2026-12-31' },
  'gemini-4-argon': { in: 2, out: 10, cacheRead: 0.1, search: 0.035, until: '2026-11-30' },
  // the yardstick's second checker (12 Nov 2026, ai.google.dev pricing page): the cloud key reaches it on the free tier
  'gemini-3-flash-preview': { in: 0.5, out: 3, cacheRead: 0.05, search: 0.035, until: '2026-12-31' },
  // Sonnet 5.5 reads its cache at 0.05x input (the claude-api prompt-caching reference, 22 Nov)
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, search: 0.01, until: '2026-12-31' },
  // Haiku 5.5 (22 Nov 2026, the claude-api reference table): $0.10 / $0.50 for prompts up to 100K tokens; cache read is assumed at the usual 10 % of input
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, search: 0.01, until: '2026-12-31' },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, search: 0.01, until: '2026-12-31' },
  // Fable 5.2 (9 Nov, the claude-api reference table dated 3 Nov): 4x Sonnet per token; check again before 31 Dec
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.2, search: 0.01, until: '2026-12-31' },
  // OpenAI (22 Nov 2026; developers.openai.com/api/docs/models/gpt-6.2-sol and the pricing page; short-context rates).
  // Reasoning tokens are billed as output and come inside completion_tokens, so costOf needs no extra term.
  'gpt-6.2-sol': { in: 2, out: 10, cacheRead: 0.1, search: 0, until: '2026-12-15' },
  // gpt-6.2-astra (1 Dec 2026, developers.openai.com/api/docs/models/gpt-6.2-astra.md): the premium tier, used as the
  // blind judge between two Claude brains. Its $10 cache writes are not counted, so the ledger can read up to 25 % low on input.
  'gpt-6.2-astra': { in: 8, out: 40, cacheRead: 0.4, search: 0, until: '2026-12-15' },
  'gpt-5.4-mini': { in: 0.75, out: 4.5, cacheRead: 0.075, search: 0, until: '2026-12-15' },
  'gpt-6-luna': { in: 0.1, out: 0.5, cacheRead: 0.01, search: 0, until: '2026-12-15' },
};

export class SpendCapError extends Error {}
/** status: the HTTP status; 0 = the model answered but refused or was cut off (usage then holds its bill); -1 = network; -2 = unreadable; -3 = missing. */
export class CallError extends Error { usd = 0; constructor(public status: number, msg: string, public usage?: Usage) { super(msg); } }

/**
 * Today by the real clock. The exam fakes Date to each conversation's "now" (Oct/Nov 2026), so the price check must not
 * read Date: performance is never faked.
 */
export const realToday = () => new Date(performance.timeOrigin + performance.now()).toISOString().slice(0, 10);

export function priceOf(model: string, today = realToday()): Price {
  const p = PRICES[model];
  if (!p) throw new SpendCapError(`no price for ${model}: add it to PRICES (checked against the official page) before running`);
  if (today > p.until) throw new SpendCapError(`the price of ${model} was checked until ${p.until}: check it again before running`);
  return p;
}

/** inTokens counts every input token, cached (read) and cache-written ones included. */
export interface Usage { inTokens: number; cachedTokens: number; outTokens: number; searches: number; cacheWriteTokens?: number }
/** Claude bills writing the 5-minute cache at 1.25× the input price (Gemini's implicit cache has no write fee). */
export const CACHE_WRITE = 1.25;
export const costOf = (p: Price, u: Usage) => {
  const w = u.cacheWriteTokens ?? 0;
  return ((u.inTokens - u.cachedTokens - w) * p.in + w * p.in * CACHE_WRITE + u.cachedTokens * p.cacheRead + u.outTokens * p.out) / 1e6 + u.searches * p.search;
};

/** A safe upper guess before a call: about 3 characters a token (real text is closer to 4), and every output token used. */
export function estimate(model: string, body: GeminiBody, maxOut: number): number {
  const chars = JSON.stringify(body.systemInstruction ?? '').length + JSON.stringify(body.contents ?? '').length + JSON.stringify(body.generationConfig?.responseSchema ?? '').length;
  const inTokens = Math.ceil(chars / 3);
  return costOf(priceOf(model), { inTokens, cachedTokens: 0, cacheWriteTokens: model.startsWith('claude-') ? inTokens : 0, outTokens: maxOut, searches: body.tools ? 3 : 0 });
}

// ── the ledger ──
/** key: set on a batch answer (`<batch>|<id>`), so collecting the same batch twice never bills an answer twice */
export interface LedgerEntry { at: string; model: string; purpose: string; usd: number; usage: Usage; ok: boolean; key?: string }
type Balance = { spent: number; keys: Map<string, LedgerEntry> };
export class Ledger {
  readonly file: string;
  constructor(file: string, public capUsd: number) {
    if (!(capUsd > 0) || !Number.isFinite(capUsd)) throw new SpendCapError('a finite spend cap is required');
    this.file = existsSync(file) ? realpathSync(file) : join(realpathSync(dirname(file)), basename(file));
  }
  /** The OS releases SQLite's lock even if a process dies. JSONL remains the portable, authoritative ledger. */
  private locked<T>(work: (balance: Balance) => T): T {
    const lock = new DatabaseSync(this.file + '.lock.sqlite');
    try {
      lock.exec('PRAGMA busy_timeout=10000; BEGIN IMMEDIATE;');
      const balance: Balance = { spent: 0, keys: new Map() };
      const rows = existsSync(this.file) ? readFileSync(this.file, 'utf8') : '';
      for (const line of rows.split('\n')) {
        if (!line.trim()) continue;
        const row = JSON.parse(line) as LedgerEntry;
        if (!Number.isFinite(row.usd)) throw new SpendCapError('invalid spend entry in ledger');
        balance.spent += row.usd;
        if (row.key) balance.keys.set(row.key, row);
      }
      if (balance.spent < -1e-8) throw new SpendCapError('ledger has a negative balance; reconcile its reservations first');
      balance.spent = Math.max(0, balance.spent);
      const result = work(balance);
      lock.exec('COMMIT;');
      return result;
    } finally { lock.close(); }
  }
  private append(rows: LedgerEntry[]) {
    for (const row of rows) if (!Number.isFinite(row.usd)) throw new SpendCapError('invalid ledger charge');
    appendFileSync(this.file, rows.map(row => JSON.stringify(row) + '\n').join(''), { flush: true });
  }
  private requireFunds(spent: number, usd: number, what: string): void {
    if (!Number.isFinite(usd) || usd < 0 || spent + usd > this.capUsd)
      throw new SpendCapError(`stopped before ${what}: $${spent.toFixed(2)} spent, this call could cost up to $${usd.toFixed(3)}, cap $${this.capUsd}`);
  }
  get spent(): number { return this.locked(b => b.spent); }
  has(key: string): boolean { return this.locked(b => b.keys.has(key)); }
  check(usd: number, what: string): void { this.locked(b => this.requireFunds(b.spent, usd, what)); }
  record(e: LedgerEntry): void {
    if (e.usd < 0) throw new SpendCapError('release the corresponding reservation to credit a ledger');
    this.locked(b => { if (!e.key || !b.keys.has(e.key)) this.append([e]); });
  }
  reserve(e: LedgerEntry, key: string): void {
    this.locked(b => {
      if (b.keys.has(key)) throw new SpendCapError('this reservation already exists');
      this.requireFunds(b.spent, e.usd, e.purpose);
      this.append([{ ...e, key }]);
    });
  }
  verifyReservation(key: string, usd: number): void {
    this.locked(b => { if (b.keys.get(key)?.usd !== usd) throw new SpendCapError('this ledger does not hold the pending batch reservation'); });
  }
  /** Release only a reservation on this ledger. A real charge and its release are appended under one lock. */
  settle(key: string, actual?: LedgerEntry): void {
    if (actual && (!Number.isFinite(actual.usd) || actual.usd < 0)) throw new SpendCapError('invalid provider charge; worst-case reservation retained');
    this.locked(b => {
      const hold = b.keys.get(key), releaseKey = key.replace(/\|reserve$/, '|release');
      if (!hold || key === releaseKey) throw new SpendCapError('missing ledger reservation');
      if (b.keys.has(releaseKey)) return;
      const release = { ...hold, at: new Date().toISOString(), purpose: hold.purpose + ' released', usd: -hold.usd, key: releaseKey };
      this.append(actual ? [actual, release] : [release]);
    });
  }
}

// ── request and response shapes (Gemini's, as old Aven sends them) ──
export interface GeminiPart { text?: string; thought?: boolean }
export interface GeminiBody {
  systemInstruction?: { parts: GeminiPart[] };
  contents: { role: string; parts: GeminiPart[] }[];
  generationConfig?: { temperature?: number; responseMimeType?: string; responseSchema?: unknown; maxOutputTokens?: number; thinkingConfig?: { thinkingBudget?: number; thinkingLevel?: 'low' | 'medium' | 'high' | 'xhigh' } };
  tools?: unknown[];
}
export interface GeminiReply {
  candidates: { content: { parts: GeminiPart[] }; groundingMetadata?: { groundingChunks: { web: { uri: string; title: string } }[] } }[];
  usage: Usage; usd: number;
}

/** Gemini's OpenAPI-style schema ("OBJECT", nullable) as the JSON Schema Claude's structured output takes. */
export function toJsonSchema(s: any): any {
  if (Array.isArray(s)) return s.map(toJsonSchema);
  if (!s || typeof s !== 'object') return s;
  const out: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'nullable' || k === 'minimum' || k === 'maximum' || k === 'minItems' || k === 'maxItems' || k === 'format' || k === 'propertyOrdering') continue;
    if (k === 'type') out.type = String(v).toLowerCase();
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v as object).map(([pk, pv]) => [pk, toJsonSchema(pv)]));
    else out[k] = toJsonSchema(v);
  }
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

/**
 * Claude's structured output takes at most 24 optional properties and 16 union-typed ones per request (official docs,
 * 3 Nov 2026); more is a 400. Old Aven's AGENT_SCHEMA has 122 optional properties, so for Claude the harness uses the
 * app's own plain-JSON mode (schema written into the system prompt), as old Aven does when a model refuses its schema.
 */
export const CLAUDE_SCHEMA_LIMITS = { optional: 24, unions: 16 };
export function schemaSize(s: any): { optional: number; unions: number } {
  let optional = 0, unions = 0;
  const walk = (x: any): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (Array.isArray(x.type) || x.anyOf) unions++;
    if (x.properties) {
      const req = new Set<string>(x.required ?? []);
      for (const [k, v] of Object.entries(x.properties)) { if (!req.has(k)) optional++; walk(v); }
    }
    for (const [k, v] of Object.entries(x)) if (k !== 'properties') walk(v);
  };
  walk(s);
  return { optional, unions };
}

/**
 * Where old Aven's system prompt stops being the same from call to call: look-up results, the self-check's re-ask and the
 * plain-JSON answer format are added at its end. Everything before the first of them is cached (Claude's prompt cache,
 * 5 minutes), so a conversation's second round and its second run read it at a tenth of the price.
 */
const SYSTEM_TAIL = /\n\n(?:LOOKUP RESULTS|No look-ups now|No more look-ups|ANSWER FORMAT:)/;
export function splitSystem(system: string): [string, string] {
  const i = system.search(SYSTEM_TAIL);
  return i > 0 ? [system.slice(0, i), system.slice(i)] : [system, ''];
}

/** Old Aven's Gemini request as a Claude Messages request. Exported for the offline test. */
export function toClaude(model: string, body: GeminiBody, effort: 'low' | 'medium' | 'high'): Anthropic.MessageCreateParamsNonStreaming {
  const schema = body.generationConfig?.responseSchema ? toJsonSchema(body.generationConfig.responseSchema) : null;
  if (schema) {
    const n = schemaSize(schema);
    // refused here, free, with the same 400 the API would give: the harness then switches to plain JSON mode
    if (n.optional > CLAUDE_SCHEMA_LIMITS.optional || n.unions > CLAUDE_SCHEMA_LIMITS.unions) throw new CallError(400, `schema too complex for Claude structured output (${n.optional} optional, ${n.unions} unions)`);
  }
  const text = (parts: GeminiPart[]) => parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  const messages: Anthropic.MessageParam[] = body.contents.map((c) => ({ role: c.role === 'model' ? 'assistant' : 'user', content: text(c.parts) || '…' }));
  if (messages[0]?.role !== 'user') messages.unshift({ role: 'user', content: '…' });
  const g = body.generationConfig ?? {};
  // Claude thinks before it answers and thinking counts toward max_tokens: give it room on top of the answer's own limit
  const maxOut = (g.maxOutputTokens ?? 2048) + 6000;
  return {
    model, max_tokens: maxOut, messages,
    ...(body.systemInstruction ? { system: systemBlocks(text(body.systemInstruction.parts)) } : {}),
    // temperature is left out: Claude Sonnet 5.5 and Opus 5.5 refuse anything but the default
    output_config: { effort, ...(schema ? { format: { type: 'json_schema' as const, schema } } : {}) },
    ...(body.tools ? { tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 } as Anthropic.WebSearchTool20260209] } : {}),
  };
}

/** Where the cached part is cut again: before the person's facts (rules and knowledge are the same for everyone) and before this message's cards. */
const CACHE_CUTS = [/\n\nFACTS \(computed/, /\n\nPLAYBOOKS \(/];
export function systemBlocks(system: string): Anthropic.TextBlockParam[] {
  const [stable, tail] = splitSystem(system);
  const parts: string[] = [];
  let rest = stable;
  for (const cut of CACHE_CUTS) {
    const i = rest.search(cut);
    if (i > 0) { parts.push(rest.slice(0, i)); rest = rest.slice(i); }
  }
  parts.push(rest);
  // a breakpoint after each shared part (at most 4 in all); the cards change with every message, so they are never cached alone
  const cards = parts.length > 1 && /^\n\nPLAYBOOKS \(/.test(parts.at(-1)!);
  return [
    ...parts.map((text, i) => (cards && i === parts.length - 1 ? { type: 'text' as const, text } : { type: 'text' as const, text, cache_control: { type: 'ephemeral' as const } })),
    ...(tail ? [{ type: 'text' as const, text: tail }] : []),
  ];
}

// ── the call ──
export interface CallOpts { ledger: Ledger; purpose: string; dry?: (model: string, body: GeminiBody) => GeminiReply; effort?: 'low' | 'medium' | 'high'; fetchFn?: typeof fetch; dispatcher?: unknown; /** for the offline tests */ client?: Pick<Anthropic, 'messages'> }

let claude: Anthropic | null = null;
/** OpenAI models (gpt-*): called on Chat Completions with OPENAI_API_KEY from the environment, never from a file */
export const isGpt = (model: string) => model.startsWith('gpt-');
const API = 'https://generativelanguage.googleapis.com/v1beta';
const maxOutOf = (model: string, body: GeminiBody) =>
  (body.generationConfig?.maxOutputTokens ?? 2048) + (model.startsWith('claude-') || isGpt(model) ? 6000 : body.generationConfig?.thinkingConfig?.thinkingLevel ? 0 : body.generationConfig?.thinkingConfig?.thinkingBudget ?? 8192);
const entry = (model: string, purpose: string, usd: number, usage: Usage, ok: boolean): LedgerEntry => ({ at: new Date().toISOString(), model, purpose, usd, usage, ok });
/**
 * A failure after which the provider may still have done (and billed) the work: the connection dropped or timed out, or a
 * 5xx came back. 503 and 529 (unavailable, overloaded) and every 4xx mean nothing was done.
 */
const maybeBilled = (e: unknown): e is CallError => e instanceof CallError && !e.usage && (e.status === -1 || (e.status >= 500 && e.status !== 503 && e.status !== 529));

export async function call(model: string, body: GeminiBody, o: CallOpts): Promise<GeminiReply> {
  const maxOut = maxOutOf(model, body);
  const price = priceOf(model);
  let worst = estimate(model, body, maxOut);
  // built before a dry run too, so a schema Claude would refuse shows up (free) in the dry run
  const req = model.startsWith('claude-') ? toClaude(model, body, o.effort ?? 'medium') : null;
  if (o.dry) { o.ledger.check(worst, `${o.purpose} on ${model}`); return o.dry(model, body); }
  let reservation: string | undefined;
  const reserve = (why: string) => {
    const key = `${randomUUID()}|reserve`;
    o.ledger.reserve(entry(model, why, worst, NO_USAGE, true), key);
    reservation = key;
  };
  const settle = (charge?: LedgerEntry) => {
    if (reservation) { o.ledger.settle(reservation, charge); reservation = undefined; }
  };
  reserve(`${o.purpose} on ${model}`);
  let reply: GeminiReply;
  let paused = 0;
  try {
    if (req) {
      // a long web search can pause the turn (stop_reason pause_turn): the paused content is sent back unchanged so Claude
      // finishes it (Anthropic's stop-reason docs). Each page is billed as it comes; at most 3 continuations.
      const c = o.client ?? claudeClient();
      let msg = await c.messages.create(req).catch(apiError);
      for (let n = 0; msg.stop_reason === 'pause_turn'; n++) {
        const u = claudeUsage(msg);
        paused += costOf(price, u);
        settle(entry(model, `${o.purpose} (paused, page ${n + 1})`, costOf(price, u), u, true));
        if (n >= 3) throw new CallError(0, 'the web search was still paused after 3 continuations');
        req.messages = [...req.messages, { role: 'assistant', content: msg.content as Anthropic.ContentBlockParam[] }];
        // (priced as the request that is really sent: the original plus every paused page and its search results)
        const grown: GeminiBody = { ...body, contents: [...body.contents, { role: 'model', parts: [{ text: JSON.stringify(req.messages.slice(-(n + 1))) }] }] };
        worst = estimate(model, grown, maxOut);
        reserve(`${o.purpose} on ${model} (continuing a paused search)`);
        msg = await c.messages.create(req).catch(apiError);
      }
      reply = claudeReply(msg);
    } else if (isGpt(model)) {
      reply = openaiReply(await openaiPost(toOpenAI(model, body, o.effort ?? 'medium'), o));
    } else reply = geminiReply(await geminiPost(`models/${encodeURIComponent(model)}:generateContent`, body, o));
  } catch (e) {
    // a refused or cut-off Claude answer is still billed: its real token counts ride on the error
    if (e instanceof CallError && e.usage) settle(entry(model, o.purpose, costOf(price, e.usage), e.usage, false));
    // (an answer lost on the way back may still be billed: its worst case is counted, so retries can never pass the cap)
    else if (maybeBilled(e)) settle(entry(model, `${o.purpose}: no answer (${(e as Error).message.slice(0, 80)}), may still be billed: worst case counted`, worst, NO_USAGE, false));
    else settle();
    if (e instanceof CallError) e.usd = paused + (e.usage ? costOf(price, e.usage) : maybeBilled(e) ? worst : 0);
    throw e;
  }
  reply.usd = costOf(price, reply.usage);
  settle(entry(model, o.purpose, reply.usd, reply.usage, true));
  reply.usd += paused;
  return reply;
}

function claudeClient(): Anthropic {
  const apiKey = process.env.AVEN_ANTHROPIC_KEY ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new CallError(401, 'no Anthropic key in AVEN_ANTHROPIC_KEY or ANTHROPIC_API_KEY');
  // (the harness does its own paced retries; old Aven's exam runs under jsdom, which looks like a browser to the SDK, so it
  // must be allowed: the key comes from the PC's environment and never reaches a real browser)
  return (claude ??= new Anthropic({ apiKey, maxRetries: 0, timeout: 180_000, dangerouslyAllowBrowser: true }));
}
function apiError(e: unknown): never {
  if (e instanceof Anthropic.APIError) throw new CallError(e.status ?? -1, `${e.status} ${e.message.slice(0, 200)}`);
  throw new CallError(-1, String((e as Error)?.message ?? e).slice(0, 200));
}

/** Gemini-shaped request as an OpenAI Chat Completions request. The schema goes in non-strict, because strict wants every property required. */
export function toOpenAI(model: string, body: GeminiBody, effort: 'low' | 'medium' | 'high') {
  const text = (parts: GeminiPart[]) => parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  const schema = body.generationConfig?.responseSchema ? toJsonSchema(body.generationConfig.responseSchema) : null;
  const messages = [
    ...(body.systemInstruction ? [{ role: 'system', content: text(body.systemInstruction.parts) }] : []),
    ...body.contents.map((c) => ({ role: c.role === 'model' ? 'assistant' : 'user', content: text(c.parts) || '…' })),
  ];
  return {
    model, messages, reasoning_effort: effort,
    max_completion_tokens: (body.generationConfig?.maxOutputTokens ?? 2048) + 6000,
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'coach', strict: false, schema } } } : { response_format: { type: 'json_object' } }),
  };
}
/** a key (or the masked copy OpenAI echoes in an error) never reaches a message, a ledger line or a log */
const scrubKey = (t: string) => t.replace(/sk-[A-Za-z0-9_*.-]+/g, 'sk-…').replace(/(?:AIza|AQ\.)[A-Za-z0-9_.-]+/g, '[key]');
async function openaiPost(body: unknown, o: Pick<CallOpts, 'fetchFn' | 'dispatcher'>): Promise<any> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new CallError(401, 'no OpenAI key in OPENAI_API_KEY');
  const f = o.fetchFn ?? fetch;
  const res: any = await f('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body), ...(o.dispatcher ? { dispatcher: o.dispatcher } : {}), signal: AbortSignal.timeout(180_000) } as RequestInit)
    .catch((e: unknown) => { throw new CallError(-1, scrubKey(`network: ${String((e as Error)?.message ?? e).slice(0, 200)}`)); });
  // a body that breaks off after a 200 is a network failure that may still be billed, never an empty answer (Codex, PR #136)
  const data: any = await res.json().catch(() => (res.status === 200 ? undefined : null));
  if (data === undefined) throw new CallError(-1, 'network: the reply body broke off after a 200');
  if (res.status !== 200) throw new CallError(res.status, scrubKey(`${res.status} ${String(data?.error?.message ?? '').slice(0, 200)}`));
  return data;
}
export function openaiReply(data: any): GeminiReply {
  const u = data?.usage ?? {};
  const usage: Usage = { inTokens: u.prompt_tokens ?? 0, cachedTokens: u.prompt_tokens_details?.cached_tokens ?? 0, outTokens: u.completion_tokens ?? 0, searches: 0 };
  const ch = data?.choices?.[0];
  if (ch?.finish_reason === 'length') throw new CallError(0, 'cut off at the token limit', usage);
  if (ch?.message?.refusal) throw new CallError(0, 'refusal', usage);
  return { candidates: [{ content: { parts: [{ text: ch?.message?.content ?? '' }] } }], usage, usd: 0 };
}

async function geminiPost(path: string, body: unknown, o: Pick<CallOpts, 'fetchFn' | 'dispatcher'>, method = 'POST'): Promise<any> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  // a key set for this session goes in the query: a proxy that adds its own key header would otherwise replace it (22 Nov)
  const key = process.env.GEMINI_API_KEY;
  const q = key ? `${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}` : '';
  const f = o.fetchFn ?? fetch;
  // (a dropped connection or a timeout is a CallError(-1) like any other network failure, so the callers' retries apply)
  const res: any = await f(`${API}/${path}${q}`, { method, headers, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}), ...(o.dispatcher ? { dispatcher: o.dispatcher } : {}), signal: AbortSignal.timeout(120_000) } as RequestInit)
    .catch((e: unknown) => { throw new CallError(-1, scrubKey(`network: ${String((e as Error)?.message ?? e).slice(0, 200)}`)); });
  const data = await res.json().catch(() => null);
  if (res.status === 200 && (!data || typeof data !== 'object' || Array.isArray(data)))
    throw new CallError(-1, 'network: Gemini returned an unreadable HTTP 200 response');
  if (res.status !== 200) throw new CallError(res.status, scrubKey(`${res.status} ${String(data?.error?.message ?? '').slice(0, 200)}`));
  return data;
}
function geminiReply(data: any): GeminiReply {
  const m = data?.usageMetadata ?? {};
  const grounded = (data?.candidates?.[0]?.groundingMetadata?.webSearchQueries ?? []).length;
  return { candidates: data?.candidates ?? [], usage: { inTokens: m.promptTokenCount ?? 0, cachedTokens: m.cachedContentTokenCount ?? 0, outTokens: (m.candidatesTokenCount ?? 0) + (m.thoughtsTokenCount ?? 0), searches: grounded ? 1 : 0 }, usd: 0 };
}

/** A Claude message in Gemini's reply shape. A refusal or a cut-off answer is an error that still carries its bill. */
const claudeUsage = ({ usage: u }: Anthropic.Message): Usage => ({ inTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cachedTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0, outTokens: u.output_tokens, searches: u.server_tool_use?.web_search_requests ?? 0 });
export function claudeReply(msg: Anthropic.Message): GeminiReply {
  const usage = claudeUsage(msg);
  if (msg.stop_reason === 'pause_turn') throw new CallError(0, 'paused turn (pause_turn) handed over as an answer', usage);
  if (msg.stop_reason === 'refusal') throw new CallError(0, `refusal${msg.stop_details && 'category' in msg.stop_details ? ` (${msg.stop_details.category})` : ''}`, usage);
  if (msg.stop_reason === 'max_tokens') throw new CallError(0, 'cut off at max_tokens', usage);
  const all = msg.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  // (in plain JSON mode Claude may wrap, break or skip the object: the text is passed on as it came, so the caller can
  // read it and count the format failure; see checks/agent-json.ts)
  const text = all;
  const chunks = msg.content.flatMap((b: any) => (b.type === 'web_search_tool_result' && Array.isArray(b.content) ? b.content : []))
    .map((r: any) => ({ web: { uri: String(r.url), title: String(r.title ?? 'source') } }));
  return { candidates: [{ content: { parts: [{ text }] }, ...(chunks.length ? { groundingMetadata: { groundingChunks: chunks } } : {}) }], usage, usd: 0 };
}

// ── batches (the judges): half price, answers within minutes to hours ──
/** Both batch APIs bill half the normal price (official pricing pages, 3 Nov 2026). */
export const BATCH_DISCOUNT = 0.5;
export interface BatchOpts extends CallOpts {
  pollMs?: number; maxWaitMs?: number; onPoll?: (state: string) => void; sleep?: (ms: number) => Promise<void>;
  /** where a sent batch's handle is kept until its answers are in, so a stopped run collects it instead of paying again */
  jobDir?: string;
}
const NO_USAGE: Usage = { inTokens: 0, cachedTokens: 0, outTokens: 0, searches: 0 };
const transient = (e: unknown) => e instanceof CallError && (e.status === -1 || e.status === 429 || e.status === 529 || e.status >= 500);
export type BatchResult = Map<string, GeminiReply | CallError>;

/** A sent batch whose answers are not in yet: its handle, its reservation and the exact items it holds. */
export interface PendingBatch { ledgerFile?: string; reservationKey?: string; model: string; handle: string; reservedUsd: number; fingerprint: string; ids: string[]; purpose: string; at: string }
const batchFingerprint = (model: string, xs: { id: string; sent: unknown }[]) =>
  createHash('sha256').update(JSON.stringify([model, ...[...xs].sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => [x.id, x.sent])])).digest('hex');

/**
 * How to split work into batches when a stopped run left some out: each pending batch first, with exactly its own items
 * (so it is collected, never re-sent under a new id set), then the rest in batches of `size`. A pending batch holding
 * items this run does not ask for is returned apart (its reservation stays; nothing is sent for it).
 */
export function planBatches<T extends { id: string }>(xs: T[], pending: PendingBatch[], size = 100): { chunks: T[][]; orphans: PendingBatch[] } {
  const byId = new Map(xs.map((x) => [x.id, x]));
  const chunks: T[][] = [], orphans: PendingBatch[] = [];
  for (const p of pending) {
    const mine = p.ids.map((id) => byId.get(id));
    if (mine.length && mine.every(Boolean)) { chunks.push(mine as T[]); for (const id of p.ids) byId.delete(id); }
    else orphans.push(p);
  }
  const rest = [...byId.values()];
  for (let i = 0; i < rest.length; i += size) chunks.push(rest.slice(i, i + size));
  return { chunks, orphans };
}

/**
 * The batches a stopped run left out for this model, with the items each holds. The caller sends each one's exact items
 * to callBatch FIRST (before splitting the rest of the work into new batches), so it is collected, never sent again.
 */
export function pendingBatches(model: string, jobDir: string): PendingBatch[] {
  if (!existsSync(jobDir)) return [];
  return readdirSync(jobDir).filter((f) => f.startsWith(`batch-${model}-`) && f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(`${jobDir}/${f}`, 'utf8')) as PendingBatch).filter((p) => Array.isArray(p.ids));
}

/**
 * Sends every request as one batch and waits for all answers. The whole batch's worst case is checked against the cap
 * and reserved in the shared ledger before dispatch; each answer's real (discounted) cost is
 * written as it is read, then the reservation is released. So a run that stops while a batch is out still counts that
 * batch against the cap. With `jobDir`, the handle is kept on disk and the same batch (same model, same ids) is collected
 * on the next run instead of sent again. A poll that fails on the network or a 429/5xx is tried again until the wait
 * limit. An answer that failed is a CallError in the map (the caller decides to retry it), never a guess.
 */
/** One request's worst case inside a batch (half price): what a batch reserves per item. */
export const batchWorstUsd = (model: string, body: GeminiBody) => estimate(model, body, maxOutOf(model, body)) * BATCH_DISCOUNT;
/** The most items a new batch may hold so its reservation still fits under the cap (1 at least: the cap then refuses it, never a silent skip). */
export const batchSizeFor = (ledger: Ledger, worstItemUsd: number, max = 100) => Math.max(1, Math.min(max, Math.floor((ledger.capUsd - ledger.spent) / worstItemUsd)));

export async function callBatch(model: string, items: { id: string; body: GeminiBody }[], o: BatchOpts): Promise<BatchResult> {
  const price = priceOf(model);
  if (new Set(items.map((x) => x.id)).size !== items.length) throw new Error('batch ids must be unique');
  const worst = items.reduce((s, x) => s + batchWorstUsd(model, x.body), 0);
  const isClaude = model.startsWith('claude-');
  const reqs = items.map((x) => ({ ...x, req: isClaude ? toClaude(model, x.body, o.effort ?? 'medium') : null }));
  // (a saved batch is reused only for exactly these requests: same ids, same bodies, same effort; anything else is a new batch)
  const fp = batchFingerprint(model, reqs.map((x) => ({ id: x.id, sent: x.req ?? x.body })));
  const jobFile = o.jobDir ? `${o.jobDir}/batch-${model}-${fp.slice(0, 16)}.json` : null;
  const saved: PendingBatch | null = !o.dry && jobFile && existsSync(jobFile) ? JSON.parse(readFileSync(jobFile, 'utf8')) : null;
  const pending = saved && saved.fingerprint === fp ? saved : null;
  const out: BatchResult = new Map();
  if (o.dry) {
    o.ledger.check(worst, `${o.purpose}: a batch of ${items.length} on ${model}`);
    for (const x of items) out.set(x.id, o.dry(model, x.body));
    return out;
  }
  if (!pending) o.ledger.check(worst, `${o.purpose}: a batch of ${items.length} on ${model}`);
  const reservationKey = pending?.reservationKey ?? (pending ? `${pending.handle}|reserve` : `${randomUUID()}|reserve`);
  if (saved && !pending) throw new SpendCapError('pending batch fingerprint differs; check the saved batch before resubmitting');
  if (pending) {
    if (pending.ledgerFile && pending.ledgerFile !== o.ledger.file) throw new SpendCapError('pending batch belongs to another ledger');
    o.ledger.verifyReservation(reservationKey, pending.reservedUsd);
    if (!pending.handle) throw new SpendCapError('batch submission is unconfirmed; reconcile the pending handle and reservation before resubmitting');
  }
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadline = Date.now() + (o.maxWaitMs ?? 6 * 3600_000);
  const job = (handle: string): PendingBatch => ({ handle, model, reservedUsd: worst, fingerprint: fp,
    ledgerFile: o.ledger.file, reservationKey, ids: items.map(x => x.id), purpose: o.purpose, at: new Date().toISOString() });
  const saveHandle = (handle: string) => {
    if (jobFile) {
      const temp = `${jobFile}.${randomUUID()}.tmp`;
      writeFileSync(temp, JSON.stringify(job(handle)), { flush: true });
      renameSync(temp, jobFile);
    }
    return handle;
  };
  const release = () => {
    o.ledger.settle(reservationKey);
    if (jobFile && existsSync(jobFile)) {
      const current = JSON.parse(readFileSync(jobFile, 'utf8')) as PendingBatch;
      if ((current.reservationKey ?? `${current.handle}|reserve`) === reservationKey) rmSync(jobFile, { force: true });
    }
  };
  const send = async <T>(go: () => Promise<T>): Promise<T> => {
    if (jobFile) writeFileSync(jobFile, JSON.stringify(job('')), { flag: 'wx', flush: true });
    try { o.ledger.reserve(entry(model, `${o.purpose}: a batch of ${items.length} on ${model}`, worst, NO_USAGE, true), reservationKey); }
    catch (e) { if (jobFile) rmSync(jobFile, { force: true }); throw e; }
    try { return await go(); }
    catch (e) {
      // A failure after dispatch can be billed even when no handle reaches this process.
      if (!maybeBilled(e)) release();
      throw e;
    }
  };
  const later = (handle: string) => `${jobFile ? 'run again to collect it (the handle is in ' + jobFile + ')' : 'collect it by hand'}; its worst case stays reserved in the ledger (${handle})`;
  async function poll<T>(get: () => Promise<T>, handle: string): Promise<T> {
    for (;;) {
      try { return await get(); }
      catch (e) {
        if (!transient(e)) throw e;
        if (Date.now() > deadline) throw new CallError(-1, `batch ${handle}: polling kept failing (${(e as Error).message.slice(0, 80)}): ${later(handle)}`);
        o.onPoll?.(`poll failed (${(e as Error).message.slice(0, 80)}), trying again`);
        await sleep(o.pollMs ?? 30_000);
      }
    }
  }
  // (keyed by batch and item: an answer read again after an interrupted download is not billed twice)
  const keep = (handle: string, id: string, read: () => GeminiReply) => {
    try {
      const r = read();
      r.usd = costOf(price, r.usage) * BATCH_DISCOUNT;
      o.ledger.record({ ...entry(model, `${o.purpose} ${id}`, r.usd, r.usage, true), key: `${handle}|${id}` });
      out.set(id, r);
    } catch (e) {
      const err = e instanceof CallError ? e : new CallError(-1, String((e as Error)?.message ?? e));
      if (err.usage) o.ledger.record({ ...entry(model, `${o.purpose} ${id}`, costOf(price, err.usage) * BATCH_DISCOUNT, err.usage, false), key: `${handle}|${id}` });
      out.set(id, err);
    }
  };
  const bodyOf = new Map(items.map((x) => [x.id, x.body]));

  if (isClaude) {
    const c = o.client ?? claudeClient();
    // custom_id must match ^[a-zA-Z0-9_-]{1,64}$ ("cal:great-protein" would be refused): a hash of the id, mapped back below
    const cid = (x: string) => createHash('sha256').update(x).digest('hex').slice(0, 32);
    const byCid = new Map(items.map((x) => [cid(x.id), x.id]));
    const id = pending?.handle ?? saveHandle((await send(() => c.messages.batches.create({ requests: reqs.map((x) => ({ custom_id: cid(x.id), params: x.req! })) }).catch(apiError))).id);
    if (pending) o.onPoll?.(`collecting batch ${id}, sent by an earlier run`);
    for (let b = await poll(() => c.messages.batches.retrieve(id).catch(apiError), id); b.processing_status !== 'ended'; b = await poll(() => c.messages.batches.retrieve(id).catch(apiError), id)) {
      if (Date.now() > deadline) throw new CallError(-1, `batch ${id} still running after the wait limit: it keeps running at Anthropic; ${later(id)}`);
      o.onPoll?.(`${b.processing_status}: ${b.request_counts.succeeded + b.request_counts.errored} of ${items.length} done`);
      await sleep(o.pollMs ?? 30_000);
    }
    for await (const r of await poll(() => c.messages.batches.results(id).catch(apiError), id)) {
      const itemId = byCid.get(r.custom_id);
      if (!itemId) continue;
      if (r.result.type === 'succeeded') { const msg = r.result.message; keep(id, itemId, () => claudeReply(msg)); }
      else out.set(itemId, new CallError(r.result.type === 'errored' ? -1 : -3, `batch item ${r.result.type}${r.result.type === 'errored' ? `: ${JSON.stringify(r.result.error).slice(0, 160)}` : ''}`));
    }
    release();
  } else {
    let job: any;
    if (pending) { o.onPoll?.(`collecting batch ${pending.handle}, sent by an earlier run`); job = await poll(() => geminiPost(pending.handle, null, o, 'GET'), pending.handle); }
    else {
      job = await send(() => geminiPost(`models/${encodeURIComponent(model)}:batchGenerateContent`, {
        batch: { display_name: o.purpose.slice(0, 100), input_config: { requests: { requests: items.map((x) => ({ request: x.body, metadata: { key: x.id } })) } } },
      }, o));
      if (!job?.name) throw new CallError(-1, 'Gemini batch: no job name in the reply');
      saveHandle(job.name);
    }
    const name: string = pending?.handle ?? job.name;
    for (;;) {
      const state = String(job?.metadata?.state ?? job?.state ?? '');
      if (job?.done || /(SUCCEEDED|FAILED|CANCELLED|EXPIRED)$/.test(state)) break;
      if (Date.now() > deadline) throw new CallError(-1, `Gemini batch ${name} still running after the wait limit: ${later(name)}`);
      o.onPoll?.(state || 'pending');
      await sleep(o.pollMs ?? 30_000);
      job = await poll(() => geminiPost(name, null, o, 'GET'), name);
    }
    const state = String(job?.metadata?.state ?? job?.state ?? '');
    if (!/SUCCEEDED$/.test(state) && !job?.response) { release(); throw new CallError(-1, `Gemini batch ${name} ended as ${state || 'unknown'}: ${JSON.stringify(job?.error ?? '').slice(0, 160)}`); }
    const list = geminiInlined(job);
    if (!list) throw new CallError(-1, `Gemini batch ${name}: no inline answers found (keys: ${Object.keys(job?.response ?? job ?? {}).join(', ')}): ${later(name)}`);
    list.forEach((r: any, i: number) => {
      // matched by our key when the answer carries it, else by position (inline answers come back in request order)
      const id = r?.metadata?.key ?? r?.key ?? items[i]?.id;
      const body = bodyOf.get(id);
      if (!body) return;
      if (r?.error || !r?.response) out.set(id, new CallError(Number(r?.error?.code) || -1, `batch item failed: ${JSON.stringify(r?.error ?? 'no response').slice(0, 160)}`));
      else keep(name, id, () => geminiReply(r.response));
    });
    release();
  }
  for (const x of items) if (!out.has(x.id)) out.set(x.id, new CallError(-3, 'no answer for this item in the batch results'));
  return out;
}

/** Google's docs show the inline answers at more than one path; accept each, and unwrap one level of nesting. */
export function geminiInlined(job: any): any[] | null {
  for (const c of [job?.response?.inlinedResponses, job?.dest?.inlinedResponses, job?.metadata?.output?.inlinedResponses, job?.response?.dest?.inlinedResponses, job?.output?.inlinedResponses]) {
    if (Array.isArray(c)) return c;
    if (Array.isArray(c?.inlinedResponses)) return c.inlinedResponses;
  }
  return null;
}
