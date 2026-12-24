#!/usr/bin/env node
// The voice test's helper on Omar's PC (docs/coach/MODELS-AND-SEARCH.md, "The Coach you talk to"). It holds the key, starts a
// talk at Google and hands the page a token that is good for that one talk; the sound then goes straight between phone and
// Google. It listens on this PC only: a phone reaches it over the test cable's own tunnel (adb reverse), never over the net.
//   node tools/voice-test/server.mjs          CAP_USD=4 PORT=8787
// Kept in the folder .aven-voice-test in his user folder, never in the repo: what was spent, and the text of each talk. Not in
// %APPDATA%: Windows gives a program started by the Claude app its own copy of that, and the money stop would count twice.
import { createServer } from 'node:http';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';

const PORT = Number(process.env.PORT ?? 8787), CAP = Number(process.env.CAP_USD ?? 4), LONGEST_SEC = 20 * 60;
const GOOGLE = process.env.GOOGLE_BASE ?? 'https://generativelanguage.googleapis.com/v1beta';
const APPDATA = process.env.APPDATA ?? join(homedir(), '.config'), DIR = process.env.VOICE_DIR ?? join(homedir(), '.aven-voice-test');
const PAGE = join(import.meta.dirname, '../../dist/voice-test');
mkdirSync(DIR, { recursive: true });

const key = () => {
  try { const k = readFileSync(join(APPDATA, 'Aven', 'gemini.key'), 'utf8').trim(); if (k) return k; } catch { /* no file: the environment */ }
  return process.env.GEMINI_API_KEY ?? '';
};

// ── the voices and what they cost (USD, looked up 24 Dec 2026: ai.google.dev/gemini-api/docs/pricing) ──
const M = 1e-6;
const VOICES = {
  'gemini-live-1': {
    config: { thinking_level: 'low' }, perMinute: 0.023,
    used: (u) => {
      const by = (list, kind) => (list ?? []).filter((x) => (String(x.modality).toLowerCase() === 'audio') === (kind === 'audio')).reduce((n, x) => n + (x.tokens ?? 0), 0);
      const [inA, inT] = ['audio', 'text'].map((k) => by(u.input_tokens_by_modality, k) + by(u.tool_use_tokens_by_modality, k)), [hitA, hitT] = ['audio', 'text'].map((k) => by(u.cached_tokens_by_modality, k));
      return (inA - hitA) * 3 * M + hitA * 0.15 * M + (inT - hitT) * 0.75 * M + hitT * 0.0375 * M + by(u.output_tokens_by_modality, 'audio') * 12 * M + (by(u.output_tokens_by_modality, 'text') + (u.total_thought_tokens ?? 0)) * 4.5 * M;
    },
  },
  'gemini-live-duplex-1': {
    config: { thinking_level: 'low' }, perMinute: 0.09,
    // it takes no typed first turn, so it is told here to speak first
    extra: '\n\nWhen the talk opens, say hello in a few words and let them speak.',
    used: (u) => (u.total_audio_seconds ?? 0) / 60 * 0.09 + ((u.total_input_tokens ?? 0) - (u.total_cached_tokens ?? 0)) * 1.5 * M + (u.total_cached_tokens ?? 0) * 0.075 * M + ((u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0)) * 7.5 * M,
  },
};

// ── the hard stop: every beat of a talk is on disk at once; past the cap no talk starts and a running one is told to end ──
const LEDGER = join(DIR, 'spent.json'), talks = new Map();
const read = () => { try { return JSON.parse(readFileSync(LEDGER, 'utf8')); } catch { return { usd: 0, minutes: 0, talks: 0 }; } };
/** the dearer of the two: what the provider reported and what the minutes cost by its price list */
function count(t, seconds, usage) {
  if (usage) t.reported = VOICES[t.voice].used(usage);
  const long = Math.max(t.seconds, seconds), usd = Math.max(t.usd, t.reported, long / 60 * VOICES[t.voice].perMinute), l = read();
  writeFileSync(LEDGER, JSON.stringify({ usd: l.usd + usd - t.usd, minutes: l.minutes + (long - t.seconds) / 60, talks: l.talks + (t.seconds ? 0 : 1) }));
  Object.assign(t, { seconds: long, usd });
}
// a page that went away without a word: its talk is counted to the last sign of it, plus the minute Google may keep it open
setInterval(() => { for (const [id, t] of talks) if (Date.now() - t.seen > 60_000) { count(t, t.seconds + 60); talks.delete(id); } }, 10_000).unref();

async function google(path, body) {
  const r = await fetch(`${GOOGLE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key() }, body: JSON.stringify(body) });
  const said = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 402 ? 'The Google account has no credit left.' : `Google said ${r.status}: ${said.error?.message ?? 'no reason given'}`), { status: 502 });
  return said;
}

const routes = {
  async '/session'({ voice, instruction, tools }) {
    const v = Object.hasOwn(VOICES, voice) && VOICES[voice];
    if (!v || typeof instruction !== 'string' || !Array.isArray(tools)) throw Object.assign(new Error('Unknown voice.'), { status: 400 });
    if (!key()) throw Object.assign(new Error('There is no Gemini key on this PC.'), { status: 503 });
    const left = CAP - read().usd;
    if (left < v.perMinute) throw Object.assign(new Error(`The test's limit of $${CAP} is used up.`), { status: 402 });
    const { id } = await google('/interactions', { model: voice, store: false, system_instruction: instruction + (v.extra ?? ''), tools: [...tools, { type: 'google_search' }], generation_config: { ...v.config, speech_config: [{ voice: process.env.VOICE ?? 'Fola', language: 'en-US' }] } });
    const { auth_token } = await google(`/interactions/${encodeURIComponent(id)}/auth_tokens`, { expire_time: new Date(Date.now() + (LONGEST_SEC + 60) * 1000).toISOString() });
    talks.set(id, { voice, seconds: 0, usd: 0, reported: 0, seen: Date.now() });
    return { id, token: auth_token, model: voice, left };
  },
  /** every few seconds from a running talk; the answer says when to stop */
  async '/beat'({ id, seconds, usage, over }) {
    const t = talks.get(id);
    if (!t) return { stop: true, usd: 0 };
    t.seen = Date.now(); count(t, Number(seconds) || 0, usage);
    const spent = read().usd, stop = spent >= CAP || t.seconds >= LONGEST_SEC, { usd, reported } = t;
    if (over) talks.delete(id);
    return { stop, why: spent >= CAP ? `The test's limit of $${CAP} is used up.` : 'Twenty minutes is the longest a test talk runs.', usd, reported, spent };
  },
  /** the text of a talk with what it did, to see afterwards what it understood */
  async '/talk'(t) { appendFileSync(join(DIR, 'talks.jsonl'), `${JSON.stringify(t).slice(0, 400_000)}\n`); return {}; },
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  const send = (status, body, type = 'application/json') => r.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  try {
    // only our own page: another site in the same browser can't start talks on this key
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/u.test(q.headers.host ?? '')) return send(403, { error: 'Not from here.' });
    const path = new URL(q.url, 'http://x').pathname;
    if (q.method === 'POST') {
      if (q.headers.origin !== `http://${q.headers.host}` || !Object.hasOwn(routes, path)) return send(403, { error: 'Not from here.' });
      let text = ''; for await (const c of q) { text += c; if (text.length > 1e6) return send(413, { error: 'Too long.' }); }
      return send(200, await routes[path](JSON.parse(text)));
    }
    const file = normalize(join(PAGE, path === '/' ? 'index.html' : decodeURIComponent(path)));
    if (!file.startsWith(PAGE + sep)) return send(404, { error: 'Not here.' });
    let body; try { body = readFileSync(file); } catch { return send(404, { error: 'Not here.' }); }
    send(200, body, TYPES[extname(file)] ?? 'application/octet-stream');
  } catch (x) { send(x.status ?? 500, { error: x.status ? x.message : 'Something went wrong on the PC.' }); if (!x.status) console.error(x); }
}).listen(PORT, '127.0.0.1', () => console.log(`Voice test on http://localhost:${PORT} · key ${key() ? 'found' : 'MISSING'} · spent $${read().usd.toFixed(2)} of $${CAP}`));
