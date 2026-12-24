/**
 * The voices, all behind one door: `open` takes the talk the server started, the microphone and a place to play, and tells
 * what happens. Gemini and GPT come through OpenRouter (the PC passes the line on and adds the key), Gemini straight from Google
 * when there is no OpenRouter key. The page, the data and the tools are the same for all of them.
 */
import { packed, soundLine, unpacked, type Sound } from './sound';
import type { Tool } from './hands';

export type Route = 'google' | 'realtime' | 'live';
export interface Session { id: string; token?: string; model: string; voice: string; route: Route; instruction: string; tools: Tool[] }
export interface Heard { id: string; who: 'me' | 'coach'; text: string }
export interface Listener {
  /** more words of a line that is being said */
  heard(h: Heard): void;
  /** the voice asks for a tool; the answer goes back to it as text */
  call(name: string, args: Record<string, unknown>): Promise<string>;
  /** the coach was cut off */
  cut(): void;
  /** what the provider says was used, as it says it */
  usage(kind: 'more' | 'total', usage: object): void;
  /** the line is gone; `why` when it wasn't us */
  closed(why?: string): void;
}
export interface Talk { end(): void }
export type Open = (s: Session, mic: MediaStream, play: HTMLAudioElement, on: Listener) => Promise<Talk>;

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta/interactions';

/** Google's Live Interactions API over WebRTC: sound on the tracks, everything else as JSON on the "events" channel. */
const google: Open = async (s, mic, play, on) => {
  let ended = false, pc: RTCPeerConnection, moving = false;
  const speaker = new Map<string, Heard['who']>(), called = new Set<string>();
  const close = (why?: string) => { if (ended) return; ended = true; pc.close(); on.closed(why); };

  const connect = async () => {
    const mine = pc = new RTCPeerConnection();
    pc.ontrack = (e) => { if (e.track.kind === 'audio') { play.srcObject = new MediaStream([e.track]); void play.play().catch(() => {}); } };
    pc.onconnectionstatechange = () => { if (mine === pc && pc.connectionState === 'failed') close('The connection dropped.'); };
    for (const t of mic.getAudioTracks()) pc.addTrack(t, mic);
    const events = pc.createDataChannel('events');
    const send = (m: object) => { if (events.readyState === 'open') events.send(JSON.stringify(m)); };
    const open = new Promise<void>((res) => { events.onopen = () => res(); });
    // Google moves long calls to another server: the same talk goes on over a new connection
    events.onclose = () => { if (mine !== pc || ended) return; if (moving) { moving = false; void connect().catch(() => close('The connection dropped.')); } else close('Google ended the talk.'); };
    events.onmessage = async ({ data }) => {
      const m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data));
      switch (m.event_type) {
        case 'output.transcript.start': speaker.set(m.transcript_id, m.source === 'user' ? 'me' : 'coach'); break;
        case 'output.transcript.delta':
          if (m.transcription_type !== 'interim' && m.text) on.heard({ id: m.transcript_id, who: speaker.get(m.transcript_id) ?? (m.source === 'user' ? 'me' : 'coach'), text: m.text });
          break;
        case 'output.interrupted': on.cut(); break;
        case 'usage_update': on.usage('more', m.usage ?? {}); break;
        case 'interaction.status_update': if (m.usage) on.usage('total', m.usage); break;
        case 'interaction.requires_reconnection': moving = true; break;
        case 'interaction.completed': case 'interaction.cancelled': if (m.usage) on.usage('total', m.usage); close(); break;
        case 'error': console.error('voice', m.error); if (/^(?:4|5)\d\d$/u.test(String(m.error?.code))) close(`Google said: ${m.error.message}`); break;
        case 'function_call': {
          if (called.has(m.call_id)) break;
          called.add(m.call_id);
          let answer: string, failed = false;
          try { answer = await on.call(m.name, typeof m.arguments === 'string' ? JSON.parse(m.arguments || '{}') : m.arguments ?? {}); }
          catch (x) { console.error(m.name, x); failed = true; answer = 'NOT SAVED: something went wrong in the app.'; }
          send({ event_type: 'function_result', call_id: m.call_id, name: m.name, is_error: failed, result: { answer } });
        }
      }
    };
    await pc.setLocalDescription(await pc.createOffer());
    const r = await fetch(`${GOOGLE}/${encodeURIComponent(s.id)}:webrtc?auth_token=${encodeURIComponent(s.token ?? '')}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ offer_sdp: pc.localDescription!.sdp }) });
    const said = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(said.error?.message ?? `Google answered ${r.status}`);
    await pc.setRemoteDescription({ type: 'answer', sdp: said.answer_sdp });
    await Promise.race([open, new Promise((_, no) => setTimeout(() => no(new Error('The connection to Google did not open.')), 15_000))]);
    return send;
  };

  let send: Awaited<ReturnType<typeof connect>>;
  try { send = await connect(); } catch (x) { ended = true; pc!.close(); throw x; }
  // the coach says hello first; Duplex takes no typed turns, its instructions say so instead (server.mjs)
  if (s.model === 'gemini-live-1') send({ event_type: 'input', content: [{ type: 'text', text: 'The person just opened the talk. Say hello in a few words and let them speak.' }] });
  return { end: () => { if (ended) return; send({ event_type: 'interaction.complete' }); setTimeout(() => close(), 600); } };
};

type Event = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HELLO = 'The person just opened the talk. Say hello in a few words, then stop and let them speak.';

/** The line through the PC to OpenRouter: opens it, and says in words why when it didn't open. */
function line(s: Session, on: Listener, got: (m: Event) => void, gone: () => void): Promise<{ send: (m: object) => void; close: (why?: string) => void }> {
  return new Promise((yes, no) => {
    const ws = new WebSocket(`ws://${location.host}/live?talk=${encodeURIComponent(s.id)}`);
    let open = false, ended = false, trouble = '';
    const over = (why?: string) => { if (ended) return; ended = true; gone(); ws.close(); if (open) on.closed(why); else no(new Error(why)); };
    const late = setTimeout(() => over('The connection to OpenRouter did not open.'), 20_000);
    ws.onopen = () => { clearTimeout(late); open = true; yes({ send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: over }); };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(String(data)) as Event;
      if (m.type === 'error') { console.error('voice', JSON.stringify(m.error)); trouble = m.error?.message ?? ''; }
      if (m.type === 'openrouter.session.cost') on.usage('total', { line: m.cost_dollars });
      got(m);
    };
    ws.onclose = async (e) => {
      clearTimeout(late);
      if (ended) return;
      const why = await fetch('/why', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: s.id }) }).then((r) => r.json()).then((r) => r.why, () => '');
      over(why || trouble || (e.code === 1000 ? 'The talk ended at the other side.' : `The connection dropped${e.reason ? ` (${e.reason})` : ''}.`));
    };
  });
}

/** a tool call, once each; what goes back is always text */
const caller = (on: Listener) => {
  const had = new Set<string>();
  return async (id: string, name: string, args: string): Promise<string | undefined> => {
    if (had.has(id)) return undefined;
    had.add(id);
    try { return await on.call(name, JSON.parse(args || '{}')); } catch (x) { console.error(name, x); return 'NOT SAVED: something went wrong in the app.'; }
  };
};

/**
 * OpenAI's Realtime events: GPT-Realtime's own, and what OpenRouter translates Gemini into. Gemini goes on by itself after a tool;
 * GPT has to be asked for its next words, once nothing is running or being said.
 */
const realtime: Open = async (s, mic, play, on) => {
  let sound: Sound | undefined, mine = 0, ready: () => void;
  const set = new Promise<void>((r) => { ready = r; }), call = caller(on), duplex = s.model.includes('duplex'), gpt = s.model.startsWith('gpt');
  // our Coach and the web take seconds: the talk goes on meanwhile, and their answer is said when it is there
  const slow = (name: string) => name === 'ask_coach' || name === 'search_web';
  let busy = false, owed = false, hearing = false, running = 0, item = '';
  // while they speak it stays silent: their last word brings the next answer by itself
  const next = () => { if (hearing) return; if (busy || running) { owed = true; return; } owed = false; l.send({ type: 'response.create' }); };
  const l = await line(s, on, async (m) => {
    switch (m.type) {
      case 'session.updated': ready(); break;
      case 'response.created': busy = true; break;
      case 'response.done': busy = false; if (owed) next(); break;
      case 'response.output_audio.delta': if (m.item_id !== item) { item = m.item_id; sound?.mark(); } sound?.say(unpacked(m.delta)); break;
      case 'response.output_audio_transcript.delta': on.heard({ id: `c${m.item_id ?? m.response_id}`, who: 'coach', text: m.delta }); break;
      case 'conversation.item.input_audio_transcription.completed': if (m.transcript?.trim()) on.heard({ id: `m${++mine}`, who: 'me', text: m.transcript.trim() }); break;
      case 'input_audio_buffer.speech_started': {
        // it made more than was heard: tell it where it was cut off, or it thinks they heard all of it
        const heard = sound?.hush();
        if (gpt && heard !== undefined) l.send({ type: 'conversation.item.truncate', item_id: item, content_index: 0, audio_end_ms: heard });
        hearing = true; on.cut(); break;
      }
      case 'input_audio_buffer.speech_stopped': hearing = false; break;
      case 'response.function_call_arguments.done': {
        if (!slow(m.name)) running++;
        const output = await call(m.call_id, m.name, m.arguments);
        if (!slow(m.name)) running--;
        if (output !== undefined) l.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: m.call_id, output: JSON.stringify({ answer: output }) } });
        if (gpt) next();
      }
    }
  }, () => sound?.close());
  l.send({ type: 'session.update', session: {
    type: 'realtime', instructions: s.instruction + (duplex ? `\n\n${HELLO}` : ''), tools: s.tools, tool_choice: 'auto', ...(duplex ? { reasoning: { effort: 'low' } } : {}),
    audio: { input: { format: { type: 'audio/pcm', rate: 24000 }, transcription: gpt ? null : {}, ...(gpt ? { noise_reduction: { type: 'near_field' }, turn_detection: { type: 'semantic_vad' } } : { turn_detection: { type: 'server_vad' } }) }, output: { voice: s.voice } } } });
  // the first update has to be in before anything else, or the talk runs on defaults without the tools
  await Promise.race([set, new Promise((r) => setTimeout(r, 4000))]);
  sound = await soundLine(mic, play, (pcm) => l.send({ type: 'input_audio_buffer.append', audio: packed(pcm) }));
  if (!duplex) { l.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: HELLO }] } }); l.send({ type: 'response.create' }); }
  return { end: () => l.close() };
};

/**
 * GPT-Live in its own events. The voice only talks; a second model behind it (OpenAI calls it delegation) uses the tools and
 * hands the result back, and what needs real thought goes on from there to our own Coach (`ask_coach`).
 */
const live: Open = async (s, mic, play, on) => {
  let sound: Sound | undefined, started: () => void, closed: (() => void) | undefined, backend = 0;
  const begun = new Promise<void>((r) => { started = r; }), call = caller(on), work = new Map<string, Promise<void>[]>();
  const said = { me: { n: 0, end: -1e9 }, coach: { n: 0, end: -1e9 } };
  const words = (who: Heard['who'], m: Event) => { const x = said[who]; if (m.start_ms - x.end > 1200) x.n++; x.end = m.end_ms; on.heard({ id: `${who}${x.n}`, who, text: m.delta }); };
  const behind = async (id: string, m: Event) => {
    if (m.type === 'response.output_item.done' && m.item?.type === 'function_call') {
      const { call_id, name, arguments: args } = m.item;
      work.set(id, [...work.get(id) ?? [], call(call_id, name, args).then((output) => { if (output !== undefined) l.send({ type: 'response.item.create', item: { type: 'function_call_output', call_id, output } }); })]);
    }
    if (/^response\.(?:completed|incomplete|failed|cancelled)$/u.test(m.type)) {
      const u = m.response?.usage;
      // gpt-6-luna: $0.10 in, $0.01 from the cache, $0.50 out per million tokens
      if (u) { const hit = u.input_tokens_details?.cached_tokens ?? 0; on.usage('total', { backend: backend += ((u.input_tokens - hit) * 0.1 + hit * 0.01 + u.output_tokens * 0.5) / 1e6 }); }
      const todo = work.get(id); work.delete(id);
      if (todo) { await Promise.all(todo); l.send({ type: 'response.create' }); }
    }
  };
  const l = await line(s, on, (m) => {
    switch (m.type) {
      case 'session.started': started(); break;
      case 'session.closed': on.usage('total', { seconds: m.usage?.seconds }); closed?.(); break;
      case 'session.usage.updated': on.usage('total', { seconds: m.usage?.seconds }); break;
      case 'session.output_audio.delta': sound?.say(unpacked(m.delta)); break;
      case 'session.input_transcript.delta': words('me', m); break;
      case 'session.output_transcript.delta': words('coach', m); break;
      case 'response.event': void behind(m.delegation_id, m.event);
    }
  }, () => sound?.close());
  l.send({ type: 'session.start', session: {
    instructions: `${s.instruction}\n\n${DELEGATE}`, audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: s.voice } },
    input: [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: `${HELLO} Speak English.` }] }],
    delegation: { type: 'responses', responses: { model: 'gpt-6-luna', reasoning: { effort: 'low' }, max_output_tokens: 2000, tools: s.tools.map((t) => ({ ...t, strict: false })), instructions: s.instruction.replace(/^[\s\S]*?(?=Looking things up)/u, BEHIND).slice(0, 16_000) } } } });
  await Promise.race([begun, new Promise((_, no) => setTimeout(() => no(new Error('GPT did not start the talk.')), 15_000))]).catch((x) => { l.close(x.message); throw x; });
  sound = await soundLine(mic, play, (pcm) => l.send({ type: 'session.input_audio.append', audio: packed(pcm) }));
  return { end: () => { sound?.hush(); closed = () => l.close(); l.send({ type: 'session.close' }); setTimeout(() => l.close(), 3000); } };
};
const BEHIND = `You are the hands of a Coach who is talking out loud with one person. The Coach hands you what has to be looked up, written down, changed or thought through. Do it with the tools, then answer in one to three plain sentences the Coach can say, with the numbers the tool gave you. Never claim something is saved unless the tool said SAVED.

`;
const DELEGATE = `Backchannel policy: Few. A short "mm-hm" at most, never over their words.

Interruption policy: When they cut in, stop at once, listen until they finish, then follow what they said last. Other people talking, music and gym noise are not them: don't answer it.

Delegation policy:
Backend tools: everything named above. It writes down food, sets, water, weight, sleep and sport, corrects and undoes, runs the workout, looks back in their log, changes the plan, searches the web, and thinks hard questions through (ask_coach).

Delegate to the backend when:
- They say they ate, drank, lifted, weighed, slept or did something, or want anything written down, corrected, undone, started, finished, moved or swapped.
- The answer needs something that is not in FACTS or in a result you already have.
- The question deserves real thought: a plan, a stuck lift, a cut, a why.

Do not delegate when:
- You can answer from FACTS, from a result that still holds, or from the talk.
- They are only chatting.

Never say something is saved, and never give a number that depends on the backend, before its result is there.`;

const WAYS: Record<Route, Open> = { google, realtime, live };
/** Omar, 24 Dec: "just go with one. If it's not, just go with the other one." The others with ?all in the address: Duplex costs four times as much as Live 1, and OpenRouter refuses GPT-Live on Omar's account */
export const VOICES: { id: string; name: string; extra?: true }[] = [
  { id: 'gpt-realtime-2.1', name: 'GPT' },
  { id: 'gemini-live-1', name: 'Gemini', extra: true },
  { id: 'gpt-live-1.2', name: 'GPT-Live', extra: true },
  { id: 'gemini-live-duplex-1', name: 'Gemini Duplex', extra: true },
];
export const open: Open = (s, ...rest) => WAYS[s.route](s, ...rest);
