/**
 * The Coach's model call from the phone: Claude's Messages API, straight from the browser with the key the person pasted
 * (it stays on the phone, docs/BRIEF.md). The request is the exam's (exam/providers.ts `toClaude`): the reply schema as
 * structured output, the brain's effort, room for thinking, and the prompt cached in the parts every message shares.
 * For a public release the key would live on a small server instead (docs/coach/IN-APP.md).
 */
import { readReply, type CoachRequest, type REPLY_SCHEMA } from './coach';
import type { Effort } from './brains';
import type { Ask, Asked } from './send';

/** $ per million tokens, for the spend meter only (exam/providers.ts PRICES, checked 22 Nov and 1 Dec 2026). */
export const WEB_PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.2, cacheWrite: 10 },
};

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

/** The cached parts (= `systemBlocks`): rules and knowledge, then this person's facts; this message's cards and evidence (off by default) are never cached. */
export function systemBlocks(system: string) {
  const parts: string[] = [];
  let rest = system;
  // the cards and the evidence entries both change with every message, so they form one uncached tail
  for (const cut of [/\n\nFACTS \(computed/, /\n\n(?:PLAYBOOKS|EVIDENCE) \(/]) {
    const i = rest.search(cut);
    if (i > 0) { parts.push(rest.slice(0, i)); rest = rest.slice(i); }
  }
  parts.push(rest);
  const cards = parts.length > 1 && /^\n\n(?:PLAYBOOKS|EVIDENCE) \(/.test(parts.at(-1)!);
  return parts.map((text, i) => (cards && i === parts.length - 1 ? { type: 'text', text } : { type: 'text', text, cache_control: { type: 'ephemeral' } }));
}

export function claudeBody(model: string, req: CoachRequest, effort: Effort) {
  const messages = req.turns.map((t) => ({ role: t.role === 'model' ? 'assistant' : 'user', content: t.text || '…' }));
  if (messages[0]?.role !== 'user') messages.unshift({ role: 'user', content: '…' });
  return { model, max_tokens: 1200 + 6000, system: systemBlocks(req.system), messages, output_config: { effort, format: { type: 'json_schema', schema: jsonSchema(req.schema as typeof REPLY_SCHEMA) } } };
}

interface Usage { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
export function costOf(model: string, u: Usage): number {
  const p = WEB_PRICES[model];
  if (!p) return 0;
  return (u.input_tokens * p.in + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite + u.output_tokens * p.out) / 1e6;
}

/** What went wrong, in words the person can act on (never the raw API message). */
function why(status: number, lang: 'en' | 'da'): string {
  const da = lang === 'da';
  if (status === 401 || status === 403) return da ? 'Nøglen virker ikke. Tjek den under Nøgle.' : "The key doesn't work. Check it under Key.";
  if (status === 429 || status === 529 || status >= 500) return da ? 'Claude har travlt lige nu. Prøv igen om lidt.' : 'Claude is busy right now. Try again in a moment.';
  if (status === -1) return da ? 'Ingen forbindelse. Prøv igen.' : 'No connection. Try again.';
  return da ? 'Svaret kom ikke igennem. Prøv igen.' : "The answer didn't come through. Try again.";
}

/** An `Ask` that calls Claude from the browser with the person's own key. */
export function claudeAsk(key: () => string, o: { lang: () => 'en' | 'da'; fetchFn?: typeof fetch; base?: string } = { lang: () => 'en' }): Ask {
  return async (model, req, effort): Promise<Asked> => {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    let res: Response;
    try {
      res = await (o.fetchFn ?? fetch)(`${o.base ?? 'https://api.anthropic.com'}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify(claudeBody(model, req, effort)),
      });
    } catch { return { error: why(-1, o.lang()), usd: 0, ms: ms() }; }
    if (!res.ok) return { error: why(res.status, o.lang()), usd: 0, ms: ms() };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let msg: any;
    // the body can still fail after the headers came (a dropped connection): an error to retry, never a hang (Codex, PR #144)
    try { msg = await res.json(); } catch { return { error: why(-1, o.lang()), usd: 0, ms: ms() }; }
    const usd = msg.usage ? costOf(model, msg.usage) : 0;
    if (msg.stop_reason === 'refusal' || msg.stop_reason === 'max_tokens') return { error: why(0, o.lang()), usd, ms: ms() };
    const text = (msg.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return { error: why(0, o.lang()), usd, ms: ms() }; }
    const read = readReply(raw);
    return 'error' in read ? { error: why(0, o.lang()), usd, ms: ms() } : { reply: read.reply, usd, ms: ms() };
  };
}
