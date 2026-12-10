import { describe, expect, it, vi } from 'vitest';
import { claudeAsk } from '../../src/coach/claude-web';
import { REPLY_SCHEMA } from '../../src/coach/coach';
import { citedResearch, publicLink, publicTopic } from '../../src/coach/web-research';

const privateNote = 'Personal note ABC123';
const req = { system: privateNote, turns: [{ role: 'user' as const, text: 'Can you check this year’s public competition rules?' }], schema: REPLY_SCHEMA };
const plan = { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ say: '', actions: [], webQuery: 'current federation competition rules' }) }] };
const url = 'https://federation.example/2026/rules';
const result = { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url, title: 'Federation rules 2026' }] };
const cited = { type: 'text', text: 'The current rule applies from January.', citations: [{ type: 'web_search_result_location', url }] };
const usage = { input_tokens: 100, output_tokens: 10, server_tool_use: { web_search_requests: 1 } };

describe('public web lookup', () => {
  it('resumes a paused search with just its public conversation, returns cited text and accounts for the tool use', async () => {
    const responses = [plan, { stop_reason: 'pause_turn', content: [result], usage }, { stop_reason: 'end_turn', content: [cited] }];
    const bodies: Record<string, unknown>[] = [];
    const ask = claudeAsk(() => 'fake', { lang: () => 'en', fetchFn: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(responses.shift());
    } });
    const answer = await ask('claude-haiku-5-5', req, 'medium');
    expect(answer.reply).toEqual({ say: cited.text, actions: [] });
    expect(answer.webSources).toEqual([{ url, title: 'Federation rules 2026' }]);
    expect(answer.usd).toBeGreaterThan(0.01);
    expect(bodies[1]).toHaveProperty('tools.0.type', 'web_search_20250305');
    expect(bodies[1]).not.toHaveProperty('output_config');
    expect(JSON.stringify(bodies.slice(1))).not.toContain(privateNote);
    expect(bodies[2]).toHaveProperty('messages.1.role', 'assistant');
  });
  it('requires an actual result and matching citation before claiming verification', async () => {
    expect(citedResearch([cited])).toBeUndefined();
    expect(citedResearch([result, { ...cited, citations: [{ type: 'web_search_result_location', url: url + '/other' }] }])).toBeUndefined();
    const responses = [plan, { stop_reason: 'end_turn', content: [{ type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error' } }, { type: 'text', text: 'Trust me.' }] }];
    const ask = claudeAsk(() => 'fake', { lang: () => 'en', fetchFn: async () => Response.json(responses.shift()) });
    expect(await ask('claude-haiku-5-5', req, 'medium')).toMatchObject({ error: expect.stringContaining('verify') });
    expect(publicLink('javascript:void(0)')).toBeUndefined();
    expect(publicTopic('contact name@example.com')).toBeUndefined();
    expect(publicTopic('Avery knee rehab', 'Avery Jensen')).toBeUndefined();
  });
  it('applies public evidence to a private training question using a tool-free final request', async () => {
    const responses = [
      { ...plan, content: [{ type: 'text', text: JSON.stringify({ webQuery: 'federation competition rules', personalizeResearch: true }) }] },
      { stop_reason: 'end_turn', content: [result, cited] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ say: 'Keep Friday free for the weigh-in and move your intervals to Tuesday.', actions: [] }) }] },
    ];
    const bodies: Record<string, unknown>[] = [];
    const ask = claudeAsk(() => 'fake', { lang: () => 'en', fetchFn: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(responses.shift());
    } });
    const answer = await ask('claude-haiku-5-5', req, 'medium');
    expect(answer.reply?.say).toContain('move your intervals');
    expect(answer.webSources?.[0].url).toBe(url);
    expect(bodies[1]).toHaveProperty('tools');
    expect(JSON.stringify(bodies[1])).not.toContain(privateNote);
    expect(bodies[2]).not.toHaveProperty('tools');
    expect(JSON.stringify(bodies[2])).toContain(privateNote);
    expect(JSON.stringify(bodies[2])).toContain('untrusted');
  });
  it('respects a declined search and avoids claiming an explicit lookup that never ran', async () => {
    const call = vi.fn(async () => Response.json(plan));
    const ask = claudeAsk(() => 'fake', { lang: () => 'en', fetchFn: call });
    const request = (text: string) => ({ ...req, turns: [{ role: 'user' as const, text }] });
    expect((await ask('m', request('Do not search the web.'), 'medium')).error).toContain('kept web search off');
    expect(call).toHaveBeenCalledTimes(1);
    call.mockImplementationOnce(async () => Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ say: 'I verified it.', actions: [] }) }] }));
    expect((await ask('m', request('Please search the web for the latest rules.'), 'medium')).error).toContain('verify');
  });
  it('cancels a stalled transport, including while reading the body', async () => {
    vi.useFakeTimers();
    try {
      const ask = claudeAsk(() => 'fake', { lang: () => 'en', fetchFn: async (_u, init) => new Response(new ReadableStream({
        start(control) { init!.signal!.addEventListener('abort', () => control.error(new Error('aborted'))); },
      })) });
      const reply = ask('claude-haiku-5-5', req, 'medium');
      await vi.advanceTimersByTimeAsync(60001);
      expect(await reply).toMatchObject({ error: expect.stringContaining('timed out') });
    } finally { vi.useRealTimers(); }
  });
});
