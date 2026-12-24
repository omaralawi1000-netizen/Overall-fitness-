#!/usr/bin/env node
// The voice test's helper on Omar's PC (docs/coach/MODELS-AND-SEARCH.md, "The Coach you talk to"). It holds the keys. GPT-Live
// starts at OpenAI from here, and the sound then goes straight between phone and OpenAI. With an OpenRouter key the other voices
// go through OpenRouter: the page's line runs through here, which only adds the key. Without one, Gemini starts at Google and
// the page gets a token good for that one talk. It listens on this PC only: a phone reaches it over the test cable's own tunnel (adb reverse), never over the net.
//   node tools/voice-test/server.mjs          CAP_USD=8 PORT=8787
// Kept in the folder .aven-voice-test in his user folder, never in the repo: what was spent, and the text of each talk. Not in
// %APPDATA%: Windows gives a program started by the Claude app its own copy of that, and the money stop would count twice.
import { execFileSync } from 'node:child_process';
import { createServer, request as plain } from 'node:http';
import { request as secure } from 'node:https';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';

const PORT = Number(process.env.PORT ?? 8787), CAP = Number(process.env.CAP_USD ?? 8), LONGEST_SEC = 20 * 60;
const GOOGLE = process.env.GOOGLE_BASE ?? 'https://generativelanguage.googleapis.com/v1beta';
const OPENAI = process.env.OPENAI_BASE ?? 'https://api.openai.com/v1';
const ROUTER = process.env.ROUTER_BASE ?? 'https://openrouter.ai';
/** THROUGH_PC=1: GPT-Live's sound runs through here too, for a place that lets no direct sound line out (the cloud). It can't sleep then */
const THROUGH = !!process.env.THROUGH_PC;
const APPDATA = process.env.APPDATA ?? join(homedir(), '.config'), DIR = process.env.VOICE_DIR ?? join(homedir(), '.aven-voice-test');
const PAGE = join(import.meta.dirname, '../../dist/voice-test');
mkdirSync(DIR, { recursive: true });

const key = () => {
  try { const k = readFileSync(join(APPDATA, 'Aven', 'gemini.key'), 'utf8').trim(); if (k) return k; } catch { /* no file: the environment */ }
  return process.env.GEMINI_API_KEY ?? '';
};
/** read again each time, so a key saved while this runs counts at once; openrouter-key.bat saves the first */
const saved = (file, or) => { try { return readFileSync(join(homedir(), '.aven-voice-test', file), 'utf8').trim() || (or ?? ''); } catch { return or ?? ''; } };
const routerKey = () => saved('openrouter.key', process.env.OPENROUTER_API_KEY), openaiKey = () => saved('openai.key', process.env.OPENAI_API_KEY);
const claudeKey = () => process.env.AVEN_ANTHROPIC_KEY ?? '';

// ── the voices and what they cost (USD, looked up 24 Dec 2026: ai.google.dev/gemini-api/docs/pricing, openrouter.ai, developers.openai.com/api/docs/pricing) ──
const M = 1e-6;
const VOICES = {
  'gemini-live-1': {
    router: 'google/gemini-live-1', way: 'realtime', voice: 'Fola', config: { thinking_level: 'low' }, perMinute: 0.023,
    used: (u) => {
      const by = (list, kind) => (list ?? []).filter((x) => (String(x.modality).toLowerCase() === 'audio') === (kind === 'audio')).reduce((n, x) => n + (x.tokens ?? 0), 0);
      const [inA, inT] = ['audio', 'text'].map((k) => by(u.input_tokens_by_modality, k) + by(u.tool_use_tokens_by_modality, k)), [hitA, hitT] = ['audio', 'text'].map((k) => by(u.cached_tokens_by_modality, k));
      return (inA - hitA) * 3 * M + hitA * 0.15 * M + (inT - hitT) * 0.75 * M + hitT * 0.0375 * M + by(u.output_tokens_by_modality, 'audio') * 12 * M + (by(u.output_tokens_by_modality, 'text') + (u.total_thought_tokens ?? 0)) * 4.5 * M;
    },
  },
  'gemini-live-duplex-1': {
    router: 'google/gemini-live-duplex-1', way: 'realtime', voice: 'Fola', config: { thinking_level: 'low' }, perMinute: 0.09,
    // it takes no typed first turn, so it is told here to speak first
    extra: '\n\nWhen the talk opens, say hello in a few words and let them speak.',
    used: (u) => (u.total_audio_seconds ?? 0) / 60 * 0.09 + ((u.total_input_tokens ?? 0) - (u.total_cached_tokens ?? 0)) * 1.5 * M + (u.total_cached_tokens ?? 0) * 0.075 * M + ((u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0)) * 7.5 * M,
  },
  'gpt-realtime-2.1': { router: 'openai/gpt-realtime-2.1', way: 'realtime', voice: 'cedar', perMinute: 0.06 },
  // straight from OpenAI: OpenRouter refuses it on Omar's account. Asleep it costs less than half
  'gpt-live-1.2': { way: 'live', voice: 'meridian', perMinute: 0.05, used: (u) => ((u.active_seconds ?? u.seconds ?? 0) * 0.05 + (u.paused_seconds ?? 0) * 0.02) / 60 },
};

// ── the hard stop: every beat of a talk is on disk at once; past the cap no talk starts and a running one is told to end ──
const LEDGER = join(DIR, 'spent.json'), talks = new Map();
const read = () => { try { return JSON.parse(readFileSync(LEDGER, 'utf8')); } catch { return { usd: 0, minutes: 0, talks: 0 }; } };
/** the dearer of the two: what the provider reported and what the minutes cost by its price list */
function count(t, seconds, usage) {
  const v = VOICES[t.voice];
  if (usage) { t.reported = t.router ? usage.line ?? 0 : v.used(usage); t.asleep = Math.max(t.asleep, usage.paused_seconds ?? 0); t.extra = Math.max(t.extra, usage.extra ?? 0); }
  const long = Math.max(t.seconds, seconds), usd = Math.max(t.usd, Math.max(t.reported, (long - t.asleep) / 60 * v.perMinute) + t.extra), l = read();
  writeFileSync(LEDGER, JSON.stringify({ usd: l.usd + usd - t.usd, minutes: l.minutes + (long - t.seconds) / 60, talks: l.talks + (t.seconds ? 0 : 1) }));
  Object.assign(t, { seconds: long, usd });
}
/** what was not part of a talk: one message heard, answered or read aloud */
const pay = (usd) => { const l = read(); writeFileSync(LEDGER, JSON.stringify({ ...l, usd: l.usd + (Number(usd) || 0) })); };
/** money and key for one thing at OpenAI, or why not */
const mayAsk = () => {
  if (!openaiKey()) throw Object.assign(new Error('There is no OpenAI key on this PC yet.'), { status: 503 });
  if (read().usd >= CAP) throw Object.assign(new Error(`The test's limit of $${CAP} is used up.`), { status: 402 });
};
/** why a talk has to end now, if it does */
const full = (t) => (read().usd >= CAP ? `The test's limit of $${CAP} is used up.` : t.seconds >= LONGEST_SEC ? 'Twenty minutes is the longest a test talk runs.' : '');
// a page that went away without a word: its talk is counted to the last sign of it, plus the minute Google may keep it open
setInterval(() => { for (const [id, t] of talks) if (Date.now() - t.seen > 60_000) { count(t, t.seconds + (t.router ? 0 : 60)); t.cut?.(); talks.delete(id); } }, 10_000).unref();
// a line that runs through here is timed here, and cut here when the money or the time is up
setInterval(() => { for (const t of talks.values()) if (t.cut && t.began) { count(t, (Date.now() - t.began) / 1000); t.why = full(t); if (t.why) t.cut(); } }, 1000).unref();

async function google(path, body) {
  const r = await fetch(`${GOOGLE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key() }, body: JSON.stringify(body) });
  const said = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 402 ? 'The Google account has no credit left.' : `Google said ${r.status}: ${said.error?.message ?? 'no reason given'}`), { status: 502 });
  return said;
}

async function router(path, body) {
  if (read().usd >= CAP) throw Object.assign(new Error(`The test's limit of $${CAP} is used up.`), { status: 402 });
  const r = await fetch(`${ROUTER}/api/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${routerKey()}` }, body: JSON.stringify(body) });
  if (!r.ok) { console.error(path, r.status, (await r.text()).slice(0, 300)); throw Object.assign(new Error(`OpenRouter said ${r.status}.`), { status: 502 }); }
  return r;
}
/** 'yes' once OpenAI takes the key and the account has credit; asked again until then, which is free */
let paid = '';
async function credit() {
  if (!openaiKey() || paid === openaiKey()) return !!paid && paid === openaiKey();
  const r = await fetch(`${OPENAI}/responses`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${openaiKey()}` }, body: JSON.stringify({ model: 'gpt-6-luna', input: 'Say ok.', max_output_tokens: 16, store: false }), signal: AbortSignal.timeout(8000) }).catch(() => undefined);
  if (r?.ok) paid = openaiKey(); else console.log('GPT-Live is not open yet:', r ? `${r.status} ${(await r.text()).slice(0, 200).replace(/\s+/gu, ' ')}` : 'OpenAI could not be reached');
  return !!r?.ok;
}
/** Opens the page's line to OpenRouter (or OpenAI) and lets it run: only the key is added and the asking for its cost, what is said is not looked at. */
function pass(q, socket, head) {
  const at = new URL(q.url, 'http://x'), t = talks.get(at.searchParams.get('talk'));
  if (!ours(q) || q.headers.origin !== `http://${q.headers.host}` || at.pathname !== '/live' || !(t?.router || t?.through) || t.began) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  t.began = Date.now(); socket.on('error', () => t.cut?.());
  const refuse = (why) => { t.why = why; socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); };
  const take = (name) => (q.headers[name] ? { [name]: q.headers[name] } : {});
  const to = new URL(t.through ? `${OPENAI}/live/sessions` : `${ROUTER}/api/alpha/realtime?model=${encodeURIComponent(VOICES[t.voice].router)}`), name = t.through ? 'OpenAI' : 'OpenRouter';
  const up = (to.protocol === 'http:' ? plain : secure)(to, { headers: { connection: 'Upgrade', upgrade: 'websocket', authorization: `Bearer ${t.through ? openaiKey() : routerKey()}`, ...take('sec-websocket-key'), ...take('sec-websocket-version'), ...(t.through ? {} : { 'sec-websocket-protocol': 'openrouter-events' }), ...take('sec-websocket-extensions') } });
  up.on('upgrade', (r, far, first) => {
    const give = Object.entries(r.headers).filter(([k]) => /^(?:upgrade|connection|sec-websocket-(?!protocol).*)$/u.test(k)).map(([k, v]) => `${k}: ${v}\r\n`).join('');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${give}\r\n`); if (first.length) socket.write(first); if (head.length) far.write(head);
    for (const s of [socket, far]) { s.setNoDelay?.(true); s.setTimeout(0); }
    t.began = Date.now();
    t.cut = () => { if (!t.cut) return; count(t, (Date.now() - t.began) / 1000); t.cut = undefined; far.destroy(); socket.destroy(); };
    socket.pipe(far).pipe(socket);
    far.on('error', () => t.cut?.());
    for (const s of [socket, far]) s.on('close', () => t.cut?.());
  });
  up.on('response', async (r) => {
    let text = ''; for await (const c of r) text += c;
    let said = ''; try { said = JSON.parse(text).error?.message ?? ''; } catch { /* not JSON */ }
    refuse(r.statusCode === 402 ? `There is not enough credit on ${name}.` : r.statusCode === 401 ? `${name} does not know that key.` : `${name} said ${r.statusCode}: ${said || 'no reason given'}`);
  });
  up.on('error', (x) => refuse(`${name} could not be reached (${x.code ?? x.message}).`));
  up.end();
}

/** The Coach's own brain, for the hard questions: the app's own request, passed on with a key. */
async function think(q, r, text) {
  if (read().usd >= CAP) return r.writeHead(402, { 'content-type': 'application/json' }).end('{}');
  const body = JSON.parse(text), own = claudeKey(), t0 = Date.now();
  // claude-opus-5-5 is anthropic/claude-opus-5.5 there
  // always the same provider there, or what it kept of the rulebook is lost and read again
  if (!own) Object.assign(body, { model: `anthropic/${body.model.replace(/-(\d+)-(\d+)$/u, '-$1.$2')}`, provider: { order: ['anthropic'], allow_fallbacks: false } });
  const far = await fetch(own ? 'https://api.anthropic.com/v1/messages' : `${ROUTER}/api/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...(own ? { 'x-api-key': own } : { authorization: `Bearer ${routerKey()}` }) }, body: JSON.stringify(body) });
  if (!far.ok) { const why = await far.text(); console.error('the Coach\'s brain:', far.status, why.slice(0, 300)); return r.writeHead(far.status, { 'content-type': 'application/json' }).end(why); }
  r.writeHead(200, { 'content-type': far.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' });
  const answer = Readable.fromWeb(far.body);
  // how long each request took and what it read, to find out why an answer is slow
  let seen = '', first = 0;
  answer.on('data', (c) => { first ||= Date.now() - t0; seen += c; });
  answer.on('end', () => {
    const last = (name) => Number([...seen.matchAll(new RegExp(`"${name}":\\s*(\\d+)`, 'gu'))].at(-1)?.[1] ?? 0);
    console.log(`brain ${body.model} ${body.output_config?.effort ?? ''}: ${Date.now() - t0} ms, began after ${first}; read ${last('cache_read_input_tokens')} kept, ${last('cache_creation_input_tokens')} newly kept, ${last('input_tokens')} new; wrote ${last('output_tokens')}${seen.includes('"tool_use"') ? ', asked for a tool' : ''}`);
  });
  answer.on('error', () => r.destroy()).pipe(r);
}

/** One spoken message to text (developers.openai.com/api/docs/guides/speech-to-text, 24 Dec 2026: gpt-transcribe, $0.0045 a minute). `words`: names it should know. */
async function hear(q, body) {
  mayAsk();
  const got = await new Response(body, { headers: { 'content-type': q.headers['content-type'] ?? '' } }).formData(), ask = new FormData(), t0 = Date.now();
  ask.set('model', 'gpt-transcribe'); ask.set('file', got.get('file'), got.get('file').name);
  for (const l of ['en', 'da']) ask.append('languages[]', l);
  for (const w of JSON.parse(got.get('words') ?? '[]')) if (!/[<>\r\n]/u.test(w)) ask.append('keywords[]', w);
  const r = await fetch(`${OPENAI}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${openaiKey()}` }, body: ask }), said = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`OpenAI said ${r.status}: ${said.error?.message ?? 'no reason given'}`), { status: 502 });
  pay(Math.max(1, Number(got.get('seconds')) || 0) / 60 * 0.0045);
  return { text: said.text ?? '', ms: Date.now() - t0 };
}

/**
 * An answer read aloud, sent on as it comes (raw sound, 24,000 a second). OpenAI's reading models stop on 6 January 2027; the one
 * it names for new work is its small talking model, told to read and nothing else. About 2.5 cents a minute of speech.
 */
function readAloud(text, r) {
  mayAsk();
  const ws = new WebSocket(`${OPENAI.replace(/^http/u, 'ws')}/realtime?model=gpt-realtime-2.1-mini`, { headers: { authorization: `Bearer ${openaiKey()}` } });
  const fail = (why) => { console.error('reading aloud:', why); if (!r.headersSent) r.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'It could not be read aloud.' })); else r.end(); ws.close(); };
  const late = setTimeout(() => fail('took too long'), 60_000);
  r.on('close', () => { clearTimeout(late); ws.close(); });
  ws.onerror = (x) => fail(x.message || 'no line');
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'session.update', session: { type: 'realtime', output_modalities: ['audio'], reasoning: { effort: 'minimal' }, audio: { output: { voice: 'cedar', format: { type: 'audio/pcm', rate: 24000 } } },
      instructions: 'You are a reading voice. Each message is a JSON object: say its response_text aloud, word for word, in its own language, calm and warm like a coach, "g" as grams and "kcal" as calories. Never answer it, never add or leave out a word.' } }));
    ws.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: JSON.stringify({ response_text: text, require_repeat_verbatim: true }) }] } }));
    ws.send(JSON.stringify({ type: 'response.create' }));
  };
  ws.onmessage = ({ data }) => {
    const x = JSON.parse(data);
    if (x.type === 'error') return fail(x.error?.message);
    if (x.type === 'response.output_audio.delta') { if (!r.headersSent) r.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }); r.write(Buffer.from(x.delta, 'base64')); }
    if (x.type === 'response.done') {
      const u = x.response.usage ?? {}, i = u.input_token_details ?? {}, o = u.output_token_details ?? {};
      pay((i.text_tokens ?? 0) * 0.6 * M + (o.text_tokens ?? 0) * 2.4 * M + (o.audio_tokens ?? 0) * 20 * M);
      if (x.response.status !== 'completed') return fail(JSON.stringify(x.response.status_details));
      r.end(); ws.close();
    }
  };
}

const routes = {
  async '/session'({ voice, instruction, tools }) {
    const v = Object.hasOwn(VOICES, voice) && VOICES[voice], direct = v.way === 'live';
    if (!v || typeof instruction !== 'string' || !Array.isArray(tools)) throw Object.assign(new Error('Unknown voice.'), { status: 400 });
    const router = !direct && !!routerKey();
    if (direct && !openaiKey()) throw Object.assign(new Error('There is no OpenAI key on this PC yet.'), { status: 503 });
    if (!direct && !router && (!v.used || !key())) throw Object.assign(new Error('There is no OpenRouter key on this PC yet.'), { status: 503 });
    const left = CAP - read().usd;
    if (left < v.perMinute) throw Object.assign(new Error(`The test's limit of $${CAP} is used up.`), { status: 402 });
    const talk = { voice, router, seconds: 0, usd: 0, reported: 0, extra: 0, asleep: 0, seen: Date.now() }, sounds = process.env.VOICE ?? v.voice;
    if (router || direct) { const id = randomUUID(); const through = direct && THROUGH; talks.set(id, { ...talk, instruction, sounds, through }); return { id, model: voice, voice: sounds, left, through }; }
    const { id } = await google('/interactions', { model: voice, store: false, system_instruction: instruction + (v.extra ?? ''), tools: [...tools, { type: 'google_search' }], generation_config: { ...v.config, speech_config: [{ voice: sounds, language: 'en-US' }] } });
    const { auth_token } = await google(`/interactions/${encodeURIComponent(id)}/auth_tokens`, { expire_time: new Date(Date.now() + (LONGEST_SEC + 60) * 1000).toISOString() });
    talks.set(id, talk);
    return { id, token: auth_token, model: voice, voice: sounds, left };
  },
  /**
   * Starts GPT-Live for a talk, with the page's end of the line. The voice only talks: what needs more than its sheet it hands
   * to the page (client delegation). It waits for them to speak first and falls asleep when both are silent.
   */
  async '/open'({ id, sdp, input = [] }) {
    const t = talks.get(id);
    if (!t?.sounds || VOICES[t.voice].way !== 'live' || t.opened || t.through || typeof sdp !== 'string') throw Object.assign(new Error('Unknown talk.'), { status: 400 });
    t.opened = true;
    const r = await fetch(`${OPENAI}/live/sessions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${openaiKey()}` }, body: JSON.stringify({
      session: { model: t.voice, instructions: t.instruction, input, audio: { output: { voice: t.sounds } }, delegation: { type: 'client' }, wake_policy: { type: 'speech' }, idle_timeout_s: 45, store: false }, transport: { type: 'webrtc', sdp } }) });
    const said = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(said.error?.code === 'billing_not_active' ? 'There is no credit on the OpenAI account yet.' : `OpenAI said ${r.status}: ${said.error?.message ?? 'no reason given'}`), { status: 502 });
    // a page that vanished can't close it: OpenAI does when the line drops, this only makes sure
    t.cut = () => { t.cut = undefined; void fetch(`${OPENAI}/live/sessions/${encodeURIComponent(said.session.id)}/hangup`, { method: 'POST', headers: { authorization: `Bearer ${openaiKey()}` } }).catch(() => {}); };
    return { sdp: said.transport.sdp };
  },
  /** every few seconds from a running talk; the answer says when to stop */
  async '/beat'({ id, seconds, usage, over }) {
    const t = talks.get(id);
    if (!t) return { stop: true, usd: 0 };
    t.seen = Date.now(); count(t, Number(seconds) || 0, usage);
    const why = full(t), { usd, reported } = t;
    if (why) t.why = why;
    if (over || why) t.cut?.();
    if (over) talks.delete(id);
    return { stop: !!why, why, usd, reported, spent: read().usd };
  },
  /** why a line did not open or was cut from here: a browser doesn't tell */
  async '/why'({ id }) { return { why: talks.get(id)?.why ?? '' }; },
  /** one web search, answered in a few sentences by a small model: OpenAI's own search, or OpenRouter's */
  async '/search'({ query }) {
    const input = `Today is ${new Date().toISOString().slice(0, 10)}. Search the web and answer in at most four plain sentences, with dates and figures only from what you found, and name the sources in words, no links. If it isn't there, say so. The person lives in Denmark. Question: ${String(query).slice(0, 400)}`;
    if (await credit()) {
      if (read().usd >= CAP) throw Object.assign(new Error(`The test's limit of $${CAP} is used up.`), { status: 402 });
      const r = await fetch(`${OPENAI}/responses`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${openaiKey()}` }, body: JSON.stringify({ model: 'gpt-6-luna', input, tools: [{ type: 'web_search' }], reasoning: { effort: 'low' }, max_output_tokens: 1500, store: false }) }), said = await r.json().catch(() => ({}));
      const parts = (said.output ?? []).flatMap((x) => x.content ?? []), text = parts.map((x) => x.text ?? '').join(' ').trim();
      if (!r.ok) console.error('search', r.status, said.error?.message);
      // a cent a search on its price list, and the few words around it
      return { text: text || 'Nothing was found.', url: parts.flatMap((x) => x.annotations ?? []).find((x) => x.url)?.url ?? '', usd: 0.01 * Math.max(1, (said.output ?? []).filter((x) => x.type === 'web_search_call').length) + 0.005 };
    }
    const said = await (await router('/chat/completions', { model: 'openai/gpt-6-luna', max_tokens: 1500, reasoning: { effort: 'low' }, tools: [{ type: 'openrouter:web_search', parameters: { engine: 'exa', max_results: 5 } }], messages: [{ role: 'user', content: input }] })).json().catch(() => ({}));
    const m = said.choices?.[0]?.message;
    return { text: m?.content || 'Nothing was found.', url: m?.annotations?.[0]?.url_citation?.url ?? '', usd: said.usage?.cost ?? 0.01 };
  },
  /** what the Coach's thinking cost for a message outside a talk */
  async '/spent'({ usd }) { pay(usd); return { spent: read().usd }; },
  /** the text of a talk with what it did, to see afterwards what it understood */
  async '/talk'(t) { appendFileSync(join(DIR, 'talks.jsonl'), `${JSON.stringify(t).slice(0, 400_000)}\n`); return {}; },
};

/**
 * Omar's old Aven backups, for a Coach that knows him (his yes, 24 Dec). Read where they lie, in Downloads and in the folders
 * talk.bat names (BACKUPS), and never changed: a newer file in Downloads counts the next time the page opens. His photos and old chats stay out.
 * Only with our own key for the Coach's thinking, so his log takes no other road.
 */
const downloads = () => {
  // Windows lets him move Downloads to another drive, and keeps where in the registry
  try { return /REG_\w+\s+(.+?)\s*$/mu.exec(execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[1].replace(/%(\w+)%/gu, (_, n) => process.env[n] ?? ''); } catch { return join(homedir(), 'Downloads'); }
};
function mine() {
  if (!claudeKey()) return [];
  const found = new Map();
  for (const dir of new Set([...(process.env.BACKUPS?.split(';').filter(Boolean) ?? []), downloads()])) {
    let names = []; try { names = readdirSync(dir).filter((n) => /aven.*\.json$/iu.test(n)); } catch { /* no such folder */ }
    for (const n of names) {
      try {
        const { app, v, exportedAt, data } = JSON.parse(readFileSync(join(dir, n), 'utf8')), at = Date.parse(exportedAt);
        if (app === 'aven' && data && at) found.set(at, { at, text: JSON.stringify({ app, v, exportedAt, data }) });
      } catch { console.log('A backup in', dir, 'could not be read and is left out.'); }
    }
  }
  console.log(`his own log: ${found.size} backup${found.size === 1 ? '' : 's'}, saved ${[...found.keys()].sort((a, b) => a - b).map((at) => new Date(at).toISOString().slice(0, 10)).join(', ') || 'never'}`);
  return [...found.values()];
}

const ours = (q) => /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/u.test(q.headers.host ?? '');
/** which voices can start, and by which road */
const what = async () => { const open = await credit(); return { roads: Object.fromEntries(Object.entries(VOICES).flatMap(([id, v]) => (v.way === 'live' ? (open ? [[id, v.way]] : []) : routerKey() ? [[id, v.way]] : key() && v.used ? [[id, 'google']] : []))), brain: !!(claudeKey() || routerKey()), search: open || !!routerKey() }; };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  const send = (status, body, type = 'application/json') => r.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  try {
    // only our own page: another site in the same browser can't start talks on this key
    if (!ours(q)) return send(403, { error: 'Not from here.' });
    const path = new URL(q.url, 'http://x').pathname;
    if (q.method === 'POST') {
      const brain = path === '/coach/v1/messages', sound = path === '/hear', aloud = path === '/read';
      if (q.headers.origin !== `http://${q.headers.host}` || (!brain && !sound && !aloud && !Object.hasOwn(routes, path))) return send(403, { error: 'Not from here.' });
      if (sound) {
        const all = []; let size = 0;
        for await (const c of q) { all.push(c); if ((size += c.length) > 8e6) return send(413, { error: 'Too long.' }); }
        return send(200, await hear(q, Buffer.concat(all)));
      }
      let text = ''; for await (const c of q) { text += c; if (text.length > 1e6) return send(413, { error: 'Too long.' }); }
      if (brain) return await think(q, r, text);
      if (aloud) return readAloud(String(JSON.parse(text).text).slice(0, 3000), r);
      return send(200, await routes[path](JSON.parse(text)));
    }
    if (path === '/what') return send(200, await what());
    if (path === '/mine') return send(200, { files: mine() });
    // what OpenRouter itself says the key has used, for the measuring
    if (path === '/used') { const k = await fetch(`${ROUTER}/api/v1/key`, { headers: { authorization: `Bearer ${routerKey()}` } }).then((x) => x.json()).catch(() => ({})); return send(200, { usd: k.data?.usage ?? null }); }
    const file = normalize(join(PAGE, path === '/' ? 'index.html' : decodeURIComponent(path)));
    if (!file.startsWith(PAGE + sep)) return send(404, { error: 'Not here.' });
    let body; try { body = readFileSync(file); } catch { return send(404, { error: 'Not here.' }); }
    send(200, body, TYPES[extname(file)] ?? 'application/octet-stream');
  } catch (x) { send(x.status ?? 500, { error: x.status ? x.message : 'Something went wrong on the PC.' }); if (!x.status) console.error(x); }
}).on('upgrade', pass).listen(PORT, '127.0.0.1', () => console.log(`Voice test on http://localhost:${PORT} · ${openaiKey() ? 'OpenAI key found' : 'no OpenAI key'} · ${routerKey() ? 'OpenRouter key found' : key() ? 'no OpenRouter key: Gemini straight from Google' : 'no OpenRouter key: run openrouter-key.bat'} · spent $${read().usd.toFixed(2)} of $${CAP}`));
