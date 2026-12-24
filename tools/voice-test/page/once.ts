/**
 * Saying one thing instead of talking (Omar, 24 Dec: "It doesn't have to be a real back and forth with something like logging
 * food or asking a question"): one recording turned into words, and an answer read aloud when he wants to hear it.
 */
import { habits } from '../../../src/food/recent';
import type { AnyRecord } from '../../../src/engine/model';
import { exerciseInfo, exerciseName } from '../../../src/engine/training';
import { player } from './sound';

const LONGEST_MS = 60_000;
/** what a speech model writes when nobody spoke (docs/LESSONS.md 12) */
const JUNK = /^\W*(?:thank(?:s| you) for watching|(?:danske )?(?:under)?tekster(?: af)?|undertekster)\b.{0,40}$/iu;

/** names it should know: what he eats and lifts, and Danish food an English ear misses */
export function names(records: AnyRecord[], now: number): string[] {
  const lifts = records.flatMap((r) => (r.kind === 'routine' && !r.deleted ? r.items.map((i) => exerciseName(exerciseInfo(i.exerciseId, records), 'en')) : []));
  const danish = ['skyr', 'rugbrød', 'leverpostej', 'makrel', 'hytteost', 'havregryn', 'skummetmælk', 'letmælk', 'kylling', 'hakket oksekød', 'remoulade', 'Cheasy', 'kreatin'];
  return [...new Set([...habits(records, now, 40).map((h) => h.name), ...lifts, ...danish].map((w) => w.trim().slice(0, 60)))].filter((w) => w && !/[<>\r\n]/u.test(w)).slice(0, 90);
}

export interface Recording { /** he is done: the sound, or nothing when nobody spoke */ stop(): void; done: Promise<{ sound: Blob; seconds: number } | undefined>; /** thrown away */ cancel(): void }

/** Listens from now until he taps again. `level`: how loud he is, 0 to 1. */
export async function record(level: (x: number) => void): Promise<Recording> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch(() => { throw new Error('The microphone is off for this page. Allow it in Chrome and try again.'); });
  const rec = new MediaRecorder(mic, { audioBitsPerSecond: 48_000 }), pieces: Blob[] = [], ctx = new AudioContext(), ear = ctx.createAnalyser(), buf = new Float32Array(ear.fftSize = 512), from = performance.now();
  ctx.createMediaStreamSource(mic).connect(ear);
  let loudest = 0, thrown = false;
  const look = setInterval(() => { ear.getFloatTimeDomainData(buf); const x = Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length); loudest = Math.max(loudest, x); level(Math.min(1, x * 5)); }, 50);
  const stop = () => { if (rec.state !== 'inactive') rec.stop(); }, late = setTimeout(stop, LONGEST_MS);
  rec.ondataavailable = (x) => { if (x.data.size) pieces.push(x.data); };
  const done = new Promise<{ sound: Blob; seconds: number } | undefined>((give) => {
    rec.onstop = () => {
      const seconds = (performance.now() - from) / 1000;
      clearInterval(look); clearTimeout(late); level(0); mic.getTracks().forEach((t) => t.stop()); void ctx.close();
      // silence is never sent: a speech model makes words up from it
      give(thrown || seconds < 0.4 || loudest < 0.008 ? undefined : { sound: new Blob(pieces, { type: rec.mimeType }), seconds });
    };
  });
  rec.start();
  return { stop, done, cancel() { thrown = true; stop(); } };
}

export async function words({ sound, seconds }: { sound: Blob; seconds: number }, known: string[]): Promise<string> {
  const form = new FormData();
  form.set('file', sound, `said.${sound.type.includes('mp4') ? 'mp4' : 'webm'}`); form.set('seconds', String(seconds)); form.set('words', JSON.stringify(known));
  const r = await fetch('/hear', { method: 'POST', body: form }), said = await r.json() as { text?: string; error?: string };
  if (!r.ok) throw new Error(said.error ?? 'Something went wrong on the PC.');
  const text = (said.text ?? '').trim();
  return JUNK.test(text) || !/[\p{L}\d]/u.test(text) ? '' : text;
}

/** What was saved, as one short thing to hear with the phone in the pocket: "Logged, 500 grams of skyr". No calories. */
export function shortLine(labels: string[]): string {
  return labels.map((label) => {
    const da = /^(?:loggede|rettede|slettede|fortrød)/u.test(label);
    const said = label.replace(/\s*\([^)]*\)/gu, '').replace(/, average values|, gennemsnitstal/u, '').replace(/ · [\d.,]+ kcal(?:, [\d.,]+ g protein)?/u, '').replace(/ · /gu, ', ')
      .replace(/ → /gu, da ? ' til ' : ' to ').replace(/^loggede /u, 'logget, ').replace(/^logged /u, 'logged, ')
      .replace(/(\d) g (?=\p{L})(?!to |til )/gu, da ? '$1 gram ' : '$1 grams of ').replace(/(\d) g\b/gu, da ? '$1 gram' : '$1 grams')
      .replace(/(\d) ml (?=\p{L})/gu, da ? '$1 milliliter ' : '$1 milliliters of ').replace(/(\d) kg\b/gu, da ? '$1 kilo' : '$1 kilos');
    const parts = said.split(' + '), last = parts.pop()!;
    const line = parts.length ? `${parts.join(', ')} ${da ? 'og' : 'and'} ${last}` : last;
    return `${line[0].toUpperCase()}${line.slice(1)}.`;
  }).join(' ');
}

let hushNow: (() => void) | undefined;
export const hush = () => { hushNow?.(); hushNow = undefined; };
/** Reads it aloud from the first piece that comes. Stops when something else starts. */
export async function read(text: string): Promise<void> {
  hush();
  const stop = new AbortController(), ctx = new AudioContext({ sampleRate: 24_000 }), voice = player(ctx, ctx.destination);
  const quiet = hushNow = () => { stop.abort(); voice.hush(); void ctx.close(); };
  try {
    const r = await fetch('/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: stop.signal });
    if (!r.ok || !r.body) throw new Error('It could not be read aloud.');
    const from = r.body.getReader();
    // a piece can end in the middle of a sample
    let odd = new Uint8Array();
    for (let x = await from.read(); !x.done; x = await from.read()) {
      const all = new Uint8Array(odd.length + x.value.length); all.set(odd); all.set(x.value, odd.length);
      const even = all.length & ~1; odd = all.slice(even);
      voice.say(new Int16Array(all.slice(0, even).buffer));
    }
    await voice.over();
    if (hushNow === quiet) hush();
  } catch (x) { if (!stop.signal.aborted) { if (hushNow === quiet) hush(); throw x; } }
}
