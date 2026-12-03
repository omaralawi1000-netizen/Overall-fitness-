import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coachRequest } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { askCoach, GEMINI_THINKING, toBody } from '../../exam/v2/ask-coach';
import { Ledger, toClaude, type GeminiBody } from '../../exam/providers';

const sheet = buildFacts([], { now: Date.UTC(2026, 10, 3, 12), tz: 'Europe/Copenhagen' });
const req = coachRequest(sheet, [{ role: 'person', text: 'log 500 ml water' }]);
const ledger = () => new Ledger(join(mkdtempSync(join(tmpdir(), 'ask-')), 'l.jsonl'), 1);
const dry = (text: string) => () => ({ candidates: [{ content: { parts: [{ text }] } }], usage: { inTokens: 10, cachedTokens: 0, outTokens: 5, searches: 0 }, usd: 0 });

describe('one request for every model', () => {
  it('Gemini gets upper-case schema types; Claude gets the same schema as JSON Schema, within its limits', () => {
    const b = toBody(req);
    expect((b.generationConfig!.responseSchema as { type: string }).type).toBe('OBJECT');
    expect(b.systemInstruction!.parts[0].text).toContain('FACTS');
    const c = toClaude('claude-sonnet-5-5', b as GeminiBody, 'medium');
    expect((c.output_config as unknown as { format: { schema: { type: string } } }).format.schema.type).toBe('object');
  });

  it('reads a good reply and reports a broken one without throwing', async () => {
    const ok = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', dry: dry('{"say":"Logged.","actions":[{"how":"do","name":"log_water","ml":500}]}') });
    expect(ok.reply).toEqual({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] });
    const bad = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', dry: dry('Sure! I logged it.') });
    expect(bad.error).toBe('reply is not JSON');
  });

  it('retries a broken Gemini HTTP body and counts the possible bill for the lost attempt', async () => {
    const l = ledger();
    let attempts = 0;
    const fetchFn = (async () => {
      attempts++;
      return new Response(attempts === 1 ? '{"candidates":' : JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"say":"Recovered.","actions":[]}' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
      }), { status: 200 });
    }) as typeof fetch;
    const answer = await askCoach('gemini-3.8-flash', req, { ledger: l, purpose: 'truncated attempt', fetchFn, wait: async () => {} });
    expect(attempts).toBe(2); expect(answer.reply?.say).toBe('Recovered.');
    expect(answer.usd).toBeCloseTo(l.spent, 10);
    expect(answer.usd).toBeGreaterThan((100 * 0.75 + 20 * 3.75) / 1e6);
  });

  it('attributes only its own costs when another job charges the same ledger during the model request', async () => {
    const l = ledger(), anotherJob = new Ledger(l.file, 1);
    const fetchFn = (async () => {
      anotherJob.record({ at: '', model: 'other', purpose: 'another job', usd: 0.5, usage: { inTokens: 0, cachedTokens: 0, outTokens: 0, searches: 0 }, ok: true });
      return Response.json({ candidates: [{ content: { parts: [{ text: '{"say":"OK","actions":[]}' }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } });
    }) as typeof fetch;
    const answer = await askCoach('gemini-3.8-flash', req, { ledger: l, purpose: 'mine', fetchFn });
    expect(answer.usd).toBeCloseTo((100 * 0.75 + 20 * 3.75) / 1e6, 10);
    expect(l.spent).toBeCloseTo(0.5 + answer.usd, 10);
  });

  it('asks again when the model is busy, and marks a refused call as no answer', async () => {
    const reply = { candidates: [{ content: { parts: [{ text: '{"say":"Hi.","actions":[]}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
    const answers = [{ status: 503, body: { error: { message: 'busy' } } }, { status: 429, body: { error: { message: 'slow down' } } }, { status: 200, body: reply }];
    const waits: number[] = [];
    const fetchFn = (async () => { const a = answers.shift()!; return { status: a.status, json: async () => a.body }; }) as unknown as typeof fetch;
    const ok = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', fetchFn, wait: async (ms) => { waits.push(ms); } });
    expect(ok.reply?.say).toBe('Hi.');
    expect(waits).toHaveLength(2);
    const refused = (async () => ({ status: 400, json: async () => ({ error: { message: 'bad request' } }) })) as unknown as typeof fetch;
    const no = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', fetchFn: refused, wait: async () => { throw new Error('a 400 is never retried'); } });
    expect(no).toMatchObject({ callFailed: true });
    expect(no.reply).toBeUndefined();
  });

  it('gives Gemini thinking room on top of the answer, and names a reply cut off at the limit', async () => {
    const g = toBody(req, 1200, 'gemini-3.8-flash').generationConfig!;
    expect(g.maxOutputTokens).toBe(1200 + GEMINI_THINKING);
    expect(g.thinkingConfig?.thinkingBudget).toBe(GEMINI_THINKING);
    const c = toBody(req, 1200, 'claude-sonnet-5-5').generationConfig!;
    expect(c.maxOutputTokens).toBe(1200);
    expect(c.thinkingConfig).toBeUndefined();
    const cut = (async () => ({ status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"say":"Half a sen' }] }, finishReason: 'MAX_TOKENS' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }) })) as unknown as typeof fetch;
    const r = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', fetchFn: cut });
    expect(r.error).toBe('reply is not JSON (cut off at the token limit)');
  });

  it('a candidate blocked with no content is a failed answer, not a crash (Codex, PR #81)', async () => {
    const blocked = (async () => ({ status: 200, json: async () => ({ candidates: [{ finishReason: 'SAFETY' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 0 } }) })) as unknown as typeof fetch;
    const r = await askCoach('gemini-3.8-flash', req, { ledger: ledger(), purpose: 't', fetchFn: blocked });
    expect(r.error).toBe('reply is not JSON');
    expect(r.reply).toBeUndefined();
  });

  it('a retried turn reports what every attempt cost in the ledger (Codex, PR #81)', async () => {
    const reply = { candidates: [{ content: { parts: [{ text: '{"say":"Hi.","actions":[]}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
    const answers = [{ status: 500, body: { error: { message: 'oops' } } }, { status: 200, body: reply }];
    const fetchFn = (async () => { const a = answers.shift()!; return { status: a.status, json: async () => a.body }; }) as unknown as typeof fetch;
    const l = ledger();
    const r = await askCoach('gemini-3.8-flash', req, { ledger: l, purpose: 't', fetchFn, wait: async () => {} });
    expect(r.reply?.say).toBe('Hi.');
    expect(r.usd).toBeCloseTo(l.spent, 10);
  });

  it('a Claude reply cut off at max_tokens is a failed answer that is kept, not a call that never happened (Codex, PR #81)', async () => {
    const usage = { input_tokens: 10, output_tokens: 1200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const client = { messages: { create: async () => ({ content: [{ type: 'text', text: '{"say":"Half' }], stop_reason: 'max_tokens', usage }) } } as never;
    const r = await askCoach('claude-sonnet-5-5', req, { ledger: ledger(), purpose: 't', client });
    expect(r.error).toMatch(/max_tokens/);
    expect(r.callFailed).toBeUndefined();
  });
});
