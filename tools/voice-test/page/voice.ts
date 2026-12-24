/**
 * The voices, all behind one door: `open` takes the talk the server started, the microphone and a place to play, and tells
 * what happens. GPT-Live comes straight from OpenAI. Gemini and GPT-Realtime come through OpenRouter (the PC passes the line on and
 * adds the key), Gemini straight from Google when there is no OpenRouter key. The page and the data are the same for all of them.
 */
import { packed, soundLine, unpacked, type Sound } from './sound';
import type { Line as Said, Opening } from '../../../src/coach/live-talk';
import type { Tool } from './hands';

export type Route = 'google' | 'realtime' | 'live';
export interface Session { id: string; token?: string; model: string; voice: string; route: Route; through?: boolean; instruction: string; tools: Tool[]; /** the talk so far, for GPT-Live */ input?: Opening['input'] }
export interface Heard { id: string; who: 'me' | 'coach'; text: string }
export interface Listener {
  /** more words of a line that is being said */
  heard(h: Heard): void;
  /** the voice asks for a tool; the answer goes back to it as text */
  call(name: string, args: Record<string, unknown>): Promise<string>;
  /** GPT-Live: what both said since the last time. With `id` the voice hands it over; without, both went silent */
  said(lines: Said[], id?: string): void;
  /** the line fell asleep in the silence, or woke up */
  asleep(is: boolean): void;
  /** the coach was cut off */
  cut(): void;
  /** what the provider says was used, as it says it */
  usage(kind: 'more' | 'total', usage: object): void;
  /** the line is gone; `why` when it wasn't us */
  closed(why?: string): void;
}
/** `say`: words for the voice to say its own way, `know`: told silently (GPT-Live only) */
export interface Talk { end(): void; say?(text: string, id: string | null): void; know?(text: string, id: string | null): void }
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

/** The line through the PC to OpenRouter or OpenAI: opens it, and says in words why when it didn't open. */
function line(s: Session, on: Listener, got: (m: Event) => void, gone: () => void): Promise<{ send: (m: object) => void; close: (why?: string) => void }> {
  return new Promise((yes, no) => {
    const ws = new WebSocket(`ws://${location.host}/live?talk=${encodeURIComponent(s.id)}`);
    let open = false, ended = false, trouble = '';
    const over = (why?: string) => { if (ended) return; ended = true; gone(); ws.close(); if (open) on.closed(why); else no(new Error(why)); };
    const late = setTimeout(() => over('The connection did not open.'), 20_000);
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

const pause = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

/** the talk so far, the way OpenAI takes it */
const written = (input: Session['input'] = []) => input.map((x) => ({ type: 'message', role: x.role, content: [{ type: x.role === 'assistant' ? 'output_text' : 'input_text', text: x.text }] }));

/**
 * GPT-Live straight from OpenAI over WebRTC, in its own events. The voice only talks. What needs more than its sheet it hands
 * over ("client delegation"): the event names no task, so the page gets what both said since the last time, and gives the voice
 * something to say when it has it (src/coach/live-talk.ts). The talk goes on meanwhile. After 45 silent seconds the line sleeps
 * until they speak.
 */
const live: Open = async (s, mic, play, on) => {
  const had = new Set<string>(), text = (t: string, how: string, id: string | null) => send({ type: `session.${how}.append`, delegation_id: id, content: t });
  let send: (m: object) => void = () => {}, close: (why?: string) => void = () => {}, trouble = '', done: (() => void) | undefined, mine = 0, handing = 0, quiet = 0;
  let lines: (Said & { turn: string; from: number })[] = [];
  const turn = { me: { n: 0, end: -1e9 }, coach: { n: 0, end: -1e9 } };
  const give = (n: number, id?: string) => { const out = lines.slice(0, n); lines = lines.slice(n); if (out.length || id) on.said(out.map((x) => ({ who: x.who, text: x.text.trim() })).filter((x) => x.text), id); };
  const words = (who: Heard['who'], m: Event) => {
    const x = turn[who];
    if (m.start_ms - x.end > 1200) x.n++;
    x.end = m.end_ms;
    if (who === 'me') mine = Date.now();
    // both can talk at once, and the written words of one come in between the other's
    const id = `${who}${x.n}`, had = lines.find((y) => y.turn === id);
    if (had) had.text += m.delta; else lines = [...lines, { who, text: m.delta, turn: id, from: m.start_ms }].sort((p, q) => p.from - q.from);
    on.heard({ id, who, text: m.delta });
    // both silent, and the voice handed nothing over: what was told is still written down
    clearTimeout(quiet); quiet = window.setTimeout(() => { if (!handing) give(lines.length); }, 2500);
  };
  const over = async (id: string) => {
    if (had.has(id)) return;
    had.add(id); handing++;
    // the written words come a moment after the spoken ones: wait until his have settled
    for (const end = Date.now() + 1200; Date.now() < end && (Date.now() - mine < 400 || !lines.some((x) => x.who === 'me'));) await pause(50);
    handing--;
    // what the voice says from here on belongs to the next time
    give(lines.map((x) => x.who).lastIndexOf('me') + 1, id);
  };
  const got = (m: Event) => {
    switch (m.type) {
      case 'session.input_transcript.delta': words('me', m); break;
      case 'session.output_transcript.delta': words('coach', m); break;
      case 'session.delegation.created': void over(m.delegation.id); break;
      case 'session.paused': on.asleep(true); break;
      case 'session.resumed': on.asleep(false); break;
      case 'session.usage.updated': on.usage('total', m.usage); break;
      case 'session.closed': on.usage('total', m.usage ?? {}); if (done) done(); else close(m.reason === 'expired' ? 'OpenAI ended the talk: it was too long.' : trouble || 'OpenAI ended the talk.'); break;
      case 'error': console.error('voice', JSON.stringify(m.error)); trouble = `OpenAI said: ${m.error?.message ?? 'something went wrong'}`;
    }
  };
  if (s.through) {
    let sound: Sound | undefined, began: () => void;
    const started = new Promise<void>((r) => { began = r; });
    const l = await line(s, on, (m) => { if (m.type === 'session.started') began(); else if (m.type === 'session.output_audio.delta') sound?.say(unpacked(m.delta)); else got(m); }, () => sound?.close());
    ({ send, close } = l);
    send({ type: 'session.start', session: { model: s.model, instructions: s.instruction, input: written(s.input), audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: s.voice } }, delegation: { type: 'client' } } });
    await Promise.race([started, pause(15_000).then(() => { throw new Error(trouble || 'OpenAI did not start the talk.'); })]).catch((x) => { close(x.message); throw x; });
    sound = await soundLine(mic, play, (pcm) => send({ type: 'session.input_audio.append', audio: packed(pcm) }));
  } else {
    const pc = new RTCPeerConnection(), events = pc.createDataChannel('oai-events');
    let ended = false, open = false;
    close = (why) => { if (ended) return; ended = true; pc.close(); if (open) on.closed(why); };
    send = (m) => { if (events.readyState === 'open') events.send(JSON.stringify(m)); };
    pc.ontrack = (e) => { play.srcObject = new MediaStream([e.track]); void play.play().catch(() => {}); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') close('The connection dropped.'); };
    for (const t of mic.getAudioTracks()) pc.addTrack(t, mic);
    const ready = new Promise<void>((r) => { events.onopen = () => r(); });
    events.onclose = () => close(trouble || 'OpenAI ended the talk.');
    events.onmessage = ({ data }) => got(JSON.parse(String(data)) as Event);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await Promise.race([new Promise<void>((r) => { const is = () => { if (pc.iceGatheringState === 'complete') r(); }; pc.onicegatheringstatechange = is; is(); }), pause(3000)]);
      const r = await fetch('/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: s.id, sdp: pc.localDescription!.sdp, input: written(s.input) }) }), said = await r.json();
      if (!r.ok) throw new Error(said.error);
      await pc.setRemoteDescription({ type: 'answer', sdp: said.sdp });
      await Promise.race([ready, pause(15_000).then(() => { throw new Error(trouble || 'The connection to OpenAI did not open.'); })]);
    } catch (x) { close(); throw x; }
    open = true;
  }
  return { say: (t, id) => text(t, 'commentary', id), know: (t, id) => text(t, 'thinking', id), end: () => { clearTimeout(quiet); give(lines.length); play.muted = true; done = () => { play.muted = false; close(); }; send({ type: 'session.close' }); setTimeout(() => done?.(), 3000); } };
};

const WAYS: Record<Route, Open> = { google, realtime, live };
/** Omar, 24 Dec: "just go with one. If it's not, just go with the other one." The page takes the first this PC can start; all of them with ?all */
export const VOICES: { id: string; name: string }[] = [
  { id: 'gpt-live-1.2', name: 'GPT-Live' },
  { id: 'gpt-realtime-2.1', name: 'GPT-Realtime' },
  { id: 'gemini-live-1', name: 'Gemini' },
  { id: 'gemini-live-duplex-1', name: 'Gemini Duplex' },
];
export const open: Open = (s, ...rest) => WAYS[s.route](s, ...rest);
