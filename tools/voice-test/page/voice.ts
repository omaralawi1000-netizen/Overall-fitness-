/**
 * The voices, all behind one door: `open` takes the talk the server started, the microphone and a place to play, and tells
 * what happens. Another voice (gpt-live-1.2) is one more `Open` here and one more line in server.mjs; the page, the data and
 * the tools stay the same.
 */
export interface Session { id: string; token: string; model: string }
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
    const r = await fetch(`${GOOGLE}/${encodeURIComponent(s.id)}:webrtc?auth_token=${encodeURIComponent(s.token)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ offer_sdp: pc.localDescription!.sdp }) });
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

export const VOICES: { id: string; name: string; open: Open }[] = [
  { id: 'gemini-live-1', name: 'Gemini Live 1', open: google },
  { id: 'gemini-live-duplex-1', name: 'Gemini Duplex 1', open: google },
];
