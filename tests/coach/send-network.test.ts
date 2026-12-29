// The phone's whole Coach send path (send → claudeAsk → a real HTTP request) against a local stand-in for Claude's API,
// one failure at a time: each must give plain words, no bill, no change to the data, and a talk that can be sent again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { newTalk, send } from '../../src/coach/send';
import { claudeAsk } from '../../src/coach/claude-web';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

let mode = 'ok';
let server: Server;
let base = '';
const reply = (say: string) => ({
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: JSON.stringify({ say, actions: [], webQuery: '', personalizeResearch: false }) }],
  usage: { input_tokens: 1000, output_tokens: 100 },
});

beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const json = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (mode === 'hang') return; // never answers: only the caller's stop ends it
      if (mode === 'drop') return req.socket.destroy();
      if (/^\d+$/.test(mode)) return json(Number(mode), { type: 'error', error: { type: 'x', message: 'raw provider text' } });
      if (mode === 'html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html>captive portal</html>'); }
      if (mode === 'max_tokens') return json(200, { ...reply('cut'), stop_reason: 'max_tokens' });
      if (mode === 'refusal') return json(200, { ...reply('no'), stop_reason: 'refusal' });
      if (mode === 'notjson') return json(200, { ...reply(''), content: [{ type: 'text', text: '{"say": "half' }] });
      if (mode === 'empty') return json(200, { stop_reason: 'end_turn', content: [], usage: { input_tokens: 1, output_tokens: 1 } });
      return json(200, reply('Sleep is the lever this week: aim for bed by 23:30.'));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function person() {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 160, kcal: 2800 } } as NewRecord }] });
  return f;
}
const TEXT = 'Why am I so tired this week?';

describe('the Coach send path over the network, when it fails', () => {
  it.each([
    ['401', "The key doesn't work. Check it under Key."],
    ['403', "The key doesn't work. Check it under Key."],
    ['429', 'Claude is busy right now. Try again in a moment.'],
    ['500', 'Claude is busy right now. Try again in a moment.'],
    ['529', 'Claude is busy right now. Try again in a moment.'],
    ['400', "The answer didn't come through. Try again."],
    ['drop', 'No connection. Try again.'],
    ['max_tokens', "The answer didn't come through. Try again."],
    ['refusal', "The answer didn't come through. Try again."],
    ['notjson', "The answer didn't come through. Try again."],
    ['empty', "The answer didn't come through. Try again."],
  ])('%s: plain words, no bill, nothing written, the same message can be sent again', async (m, words) => {
    mode = m;
    const f = await person();
    const before = f.e.allRecords().length;
    const talk = newTalk();
    const r = await send(f.e, talk, TEXT, { ask: claudeAsk(() => 'sk-ant-test-key-not-real-000000', { lang: () => 'en', base }), now: f.c.now(), tz: TZ, lang: 'en' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(words);
    expect(f.e.allRecords().length).toBe(before);
    expect(talk).toEqual(newTalk());
    mode = 'ok';
    const again = await send(f.e, talk, TEXT, { ask: claudeAsk(() => 'sk-ant-test-key-not-real-000000', { lang: () => 'en', base }), now: f.c.now(), tz: TZ, lang: 'en' });
    expect(again.ok).toBe(true);
    expect(talk.convo.filter((t) => t.role === 'person')).toHaveLength(1);
  });

  it('nothing listening: "No connection", in Danish too', async () => {
    const f = await person();
    const r = await send(f.e, newTalk(), 'Hvorfor er jeg så træt?', { ask: claudeAsk(() => 'k', { lang: () => 'da', base: 'http://127.0.0.1:1' }), now: f.c.now(), tz: TZ, lang: 'da' });
    expect(r).toMatchObject({ ok: false, error: 'Ingen forbindelse. Prøv igen.' });
  });

  it('a page instead of JSON (a captive Wi-Fi portal) fails cleanly', async () => {
    mode = 'html';
    const f = await person();
    const r = await send(f.e, newTalk(), TEXT, { ask: claudeAsk(() => 'k', { lang: () => 'en', base }), now: f.c.now(), tz: TZ, lang: 'en' });
    expect(r.ok).toBe(false);
    mode = 'ok';
  });

  it('a reply that never comes ends when the person stops it, with nothing written', async () => {
    mode = 'hang';
    const f = await person();
    const before = f.e.allRecords().length;
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 300);
    const t0 = Date.now();
    const r = await send(f.e, newTalk(), TEXT, { ask: claudeAsk(() => 'k', { lang: () => 'en', base }), now: f.c.now(), tz: TZ, lang: 'en', signal: stop.signal });
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r).toMatchObject({ ok: false, error: 'Stopped.' });
    expect(f.e.allRecords().length).toBe(before);
    mode = 'ok';
  });

  it('a good answer over the network is priced and shown', async () => {
    mode = 'ok';
    const f = await person();
    const r = await send(f.e, newTalk(), TEXT, { ask: claudeAsk(() => 'k', { lang: () => 'en', base }), now: f.c.now(), tz: TZ, lang: 'en' });
    expect(r.ok && r.answer.shown.text).toContain('23:30');
    expect(r.ok && r.answer.usd).toBeGreaterThan(0);
  });
});
