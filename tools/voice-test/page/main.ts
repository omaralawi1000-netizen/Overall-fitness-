/** The page of the voice test: the person's day at the top (Omar's own log, or a made-up person with ?made-up), the talk and what it changed in the middle, one button. */
import { Engine } from '../../../src/engine/engine';
import { buildFacts } from '../../../src/coach/facts';
import { dayKeyAt } from '../../../src/engine/time';
import { dayPlan } from '../../../src/engine/week';
import { openDrafts } from '../../../src/engine/workout';
import { claudeAsk } from '../../../src/coach/claude-web';
import { cardText, coachChat, CHAT_KEYS, type Kept } from '../../../src/coach/chat';
import { forVoice, liveTalk } from '../../../src/coach/live-talk';
import type { Ask } from '../../../src/coach/send';
import { hands, SEARCH_TOOL, THINK_TOOL, TOOLS, type Change } from './hands';
import { asItStood, bringMine, withThen, type Backup } from './mine';
import { hush, names, read, record, shortLine, words, type Recording } from './once';
import { person } from './person';
import { open as openVoice, VOICES, type Route, type Session, type Talk } from './voice';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = $('log'), state = $('state'), button = $<HTMLButtonElement>('talk'), sound = $<HTMLAudioElement>('sound'), ring = $('ring');
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone, now = () => Date.now(), DB = 'a2.voice-test';
/** nobody has said a word for this long: the talk ends by itself, since an open line costs money; one that sleeps costs less */
const QUIET_MS = 2 * 60_000, ASLEEP_MS = 6 * 60_000;

// a fresh copy every time the page opens
await new Promise<void>((res) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
const e = await Engine.open({ name: DB, now, tz: () => tz });
const own = location.search.includes('made-up') ? [] : (await fetch('/mine').then((r) => r.json()) as { files: Backup[] }).files, isMine = own.length > 0;
const until = isMine ? await bringMine(e, own) : undefined, then = asItStood(e.allRecords(), until, now(), tz);
if (!isMine) await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: person(now(), tz).map((record) => ({ op: 'create' as const, record })) });
if (isMine) $('whose').textContent = `It knows your own log from old Aven${until ? `, with training and food up to ${new Date(`${until}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}. This is a copy: what you change here changes nothing in your app.`;
if (then) $('sleep').textContent = '“How was I sleeping back then?”';
$('other').hidden = !isMine;

const post = async <T,>(path: string, body: object, keepalive = false): Promise<T> => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive });
  const said = await r.json();
  if (!r.ok) throw new Error(said.error ?? 'Something went wrong on the PC.');
  return said;
};

// ── what is on the screen ────────────────────────────────

const el = (tag: string, cls = '', words = '') => { const x = document.createElement(tag); x.className = cls; x.textContent = words; return x; };
const bottom = () => log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
const put = (x: HTMLElement) => { $('hello')?.remove(); log.append(x); bottom(); return x; };

function today() {
  const records = e.allRecords(), s = buildFacts(records, { now: now(), tz }), day = dayKeyAt(now(), tz), open = openDrafts(records)[0];
  const fact = (id: string) => s.today.food.find((f) => f.id === `today.${id}`)?.value ?? 0, aim = (id: string) => s.person.targets.find((f) => f.id === `target.${id}`)?.value ?? 0;
  const n = (x: number) => Math.round(x).toLocaleString('en-GB');
  const plan = dayPlan(records, day, day).items.map((i) => i.routine?.name ?? 'Wrestling').join(' + ') || 'Rest';
  $('today').replaceChildren(...[['Eaten', `${n(fact('kcal'))} of ${n(aim('kcal'))} kcal`], ['Protein', `${n(fact('protein'))} of ${n(aim('protein'))} g`], ['Today', open ? `${open.name}, started` : plan]]
    .map(([name, value]) => { const d = el('div'); d.append(el('dt', '', name), el('dd', '', value)); return d; }));
}

const cards = new Map<string, HTMLElement>();
function changes(list: Change[]) {
  for (const [id, card] of cards) if (!list.some((c) => c.id === id)) { card.remove(); cards.delete(id); }
  for (const c of list) {
    const old = cards.get(c.id), card = old ?? el('div');
    if (!old) { card.append(el('p', '', c.label), el('button')); cards.set(c.id, card); }
    card.className = `change ${c.state}`;
    const b = card.querySelector('button')!;
    b.type = 'button'; b.hidden = c.state === 'undone'; b.textContent = c.state === 'offer' ? 'Yes, do it' : 'Undo';
    b.onclick = async () => { b.disabled = true; if (c.state === 'offer') await yes(c.id); else if (!await undo(c.id)) put(el('p', 'note', "Something was changed after that, so it can't be undone on its own.")); b.disabled = false; };
    // filled first, so the page scrolls far enough to show all of it
    if (!old) put(card);
  }
}
/** which voices this PC can start and by which road, and whether the Coach's own brain and web search can be reached */
const can = await fetch('/what').then((r) => r.json()) as { roads: Record<string, Route>; brain: boolean; search: boolean };
// his own log goes to OpenAI's voice and to our own Coach, which is what he said yes to, and to no other voice
if (isMine) can.roads = Object.fromEntries(Object.entries(can.roads).filter(([, road]) => road === 'live'));
const ask: Ask | undefined = can.brain ? claudeAsk(() => 'on the PC', { lang: () => 'en', base: `${location.origin}/coach` }) : undefined;
/** what the thinking and the searches cost since the page opened, besides the voice */
let spentHere = 0;
const extra = () => spentHere + kept.get(CHAT_KEYS.spend, { usd: 0 }).usd;
const search = (query: string) => post<{ text: string; url: string; usd: number }>('/search', { query }).then((r) => { spentHere += r.usd; return r; });
const redraw = () => { changes([...coach.changes(), ...inTalk()]); today(); };

/** the voices with tools */
const coach = hands(e, { now, tz, changed: redraw, spent: (usd) => { spentHere += usd; }, ...(ask ? { ask } : {}), ...(can.search ? { search: (q) => search(q).then((r) => r.text, () => 'The search did not work.') } : {}) });

/** GPT-Live is one more screen on the app's own conversation, which goes on when the talk is started again */
const memory = new Map<string, string>(), kept: Kept = { get: <T,>(k: string, or: T) => (memory.has(k) ? JSON.parse(memory.get(k)!) as T : or), put: (k, v) => { memory.set(k, JSON.stringify(v)); } };
const chat = coachChat({ engine: () => e, kept, lang: () => 'en', tz: () => tz, now, ask: ask ?? (async () => ({ error: 'The thinking needs a key on the PC.', usd: 0, ms: 0 })),
  ...(can.search ? { search: { on: () => true, searcher: async (q) => { const t0 = now(); return search(q).then((r) => ({ passages: [{ n: 1, url: r.url, title: 'What the web says', text: r.text }], ms: now() - t0 }), () => ({ passages: [], ms: now() - t0, error: 'search' })); } } } : {}) });
let onLine: Pick<Talk, 'say' | 'know'> | undefined;
const live = liveTalk({ chat, engine: () => e, now, tz: () => tz, lang: () => 'en', say: (text, id) => onLine?.say?.(text, id), know: (text, id) => onLine?.know?.(text, id), changed: redraw });
const inTalk = (): Change[] => chat.msgs.flatMap(({ a }) => [...(a?.did.map((d) => ({ id: d.actionId, label: d.label, state: d.undone ? 'undone' as const : 'done' as const })) ?? []), ...(a?.offer && !a.offer.applied ? [{ id: a.offer.id, label: a.offer.label, state: 'offer' as const }] : [])]);
async function yes(id: string) { const m = chat.msgs.find((x) => x.a?.offer?.id === id); if (m) await chat.apply(m.id); else await coach.accept(id); redraw(); }
async function undo(id: string) { const m = chat.msgs.find((x) => x.a?.did.some((d) => d.actionId === id)), ok = await (m ? chat.undo(m.id, id) : coach.undo(id)); redraw(); return ok; }
today();

let picked = VOICES.find((v) => can.roads[v.id]) ?? VOICES[0];
const voices = location.search.includes('all') ? VOICES : [];
$('voices').append(...voices.map((v) => {
  const b = el('button', '', v.name) as HTMLButtonElement;
  b.type = 'button'; b.role = 'radio'; b.dataset.voice = v.id; b.ariaChecked = String(v === picked);
  b.onclick = () => { picked = v; for (const x of $('voices').children) x.ariaChecked = String(x === b); };
  return b;
}));

// ── one thing, said or written ───────────────────────────

const mic = $<HTMLButtonElement>('mic'), text = $<HTMLInputElement>('text'), aloud = $<HTMLInputElement>('aloud'), loud = $('loud'), ALOUD = 'voice-test.read-aloud';
aloud.checked = localStorage.getItem(ALOUD) === 'on';
aloud.onchange = () => { localStorage.setItem(ALOUD, aloud.checked ? 'on' : 'off'); if (!aloud.checked) hush(); };
/** what is only written down needs no words back: the line with Undo says it */
const WRITTEN = /^coach\.(?:log_|fix_|delete_entry|undo)/u;
let turn = Promise.resolve(), waiting = 0, saying: Recording | undefined, starting = false;
const wait = (by: number) => { waiting += by; if (!stop && !saying) state.textContent = waiting ? 'Looking into it' : ''; };

function tell(said: string, heardIn?: number) {
  put(el('p', 'me', said)); hush();
  if (stop) return live.typed(said);
  wait(1);
  // one after the other, but what takes long thinking doesn't hold up the next thing
  turn = turn.then(async () => {
    while (chat.busy) await new Promise((r) => { setTimeout(r, 100); });
    const t0 = now(), me = chat.mine(said), long = chat.thinksLong(said);
    const run = chat.answer(said, undefined, { requestId: me.id, voice: true, ...(long ? { aside: new AbortController().signal } : {}) }).then((r) => {
      const did = r.ok ? r.msg.a?.did ?? [] : [], quiet = r.ok && did.length > 0 && !r.msg.a?.offer && !/\?/u.test(said + r.msg.text) && did.every((d) => WRITTEN.test(e.actions().find((a) => a.id === d.actionId)?.type ?? ''));
      const answer = r.ok ? cardText(r.msg) : `${r.error} Nothing was changed.`;
      if (!quiet) put(el('p', r.ok ? 'coach' : 'note', answer));
      redraw(); wait(-1); settle();
      void post('/talk', { voice: 'one thing', day: new Date().toISOString(), said, heardIn, answer, quiet, did: did.map((d) => d.label), ms: now() - t0 }).catch(() => {});
      if (aloud.checked && !stop && !saying) void read(quiet ? shortLine(did.map((d) => d.label)) : r.ok ? forVoice({ ...r.msg, text: answer, a: undefined }) : answer).catch((x: Error) => put(el('p', 'note', x.message)));
    });
    if (!long) await run;
  }).catch((x) => { console.error(x); wait(-1); put(el('p', 'note', 'Something went wrong. Say it once more.')); });
}
$<HTMLFormElement>('bar').onsubmit = (x) => { x.preventDefault(); const t = text.value.trim(); text.value = ''; if (t) tell(t); };

const quietBar = () => { document.body.classList.remove('saying'); mic.ariaLabel = 'Say one thing'; text.placeholder = 'Write, or tap the mic'; };
mic.onclick = async () => {
  if (saying) return saying.stop();
  if (starting || stop) return;
  starting = true; hush();
  try {
    const mine = saying = await record((x) => { loud.style.transform = `scale(${1 + x * 0.7})`; });
    starting = false; document.body.classList.add('saying'); mic.ariaLabel = 'Done'; text.placeholder = 'Say one thing'; state.textContent = "Listening. Tap when you're done";
    const got = await mine.done;
    saying = undefined; quietBar();
    if (stop) return;
    if (!got) { state.textContent = "I didn't hear anything."; return; }
    state.textContent = 'Writing it down';
    const t0 = now(), said = await words(got, names(e.allRecords(), now()));
    if (said) tell(said, now() - t0); else state.textContent = "I didn't catch that. Say it once more.";
  } catch (x) { saying = undefined; quietBar(); state.textContent = x instanceof Error ? x.message : String(x); } finally { starting = false; }
};

// ── a talk ───────────────────────────────────────────────

let stop: ((why?: string) => void) | undefined;
/** what was spent outside a talk is told to the PC, once; a talk tells its own */
let paid = 0;
const settle = () => { if (stop) return; const due = extra() - paid; paid += due; if (due > 0) void post('/spent', { usd: due }, true).catch(() => {}); };
button.onclick = () => { if (stop) stop(); else void start(); };

async function start() {
  saying?.cancel(); hush(); settle();
  const voice = picked, lines = new Map<string, HTMLElement>(), told: object[] = [];
  let ended = false, talk: Talk | undefined, session: Session | undefined, mic: MediaStream | undefined, screen: { release(): Promise<void> } | undefined, ear: AudioContext | undefined;
  const before = extra();
  let working = 0, asleep = false, began = 0, usage: Record<string, unknown> | undefined, beat = 0, frame = 0, missed = 0, lastWord = now();
  const seconds = () => (began ? (now() - began) / 1000 : 0);
  const used = () => ({ ...usage, extra: extra() - before });
  const note = (kind: string, x: object) => told.push({ at: Math.round(seconds() * 10) / 10, kind, ...x });

  const work = async (name: string, args: object, run: () => Promise<string>) => {
    const t0 = lastWord = now(); working++;
    try { const answer = await run(); note('tool', { name, args, answer, ms: now() - t0 }); return answer; } finally { working--; lastWord = now(); }
  };

  const finish = stop = (why) => {
    if (ended) return;
    const length = seconds();
    ended = true; stop = undefined;
    clearInterval(beat); cancelAnimationFrame(frame); ring.style.transform = '';
    talk?.end(); live.stop(); onLine = undefined; mic?.getTracks().forEach((t) => t.stop()); void ear?.close(); void screen?.release().catch(() => {});
    sound.srcObject = null;
    document.body.className = ''; button.ariaLabel = 'Start talking'; for (const b of $('voices').querySelectorAll('button')) b.disabled = false;
    if (session) {
      const { id } = session, over = (last: boolean) => {
        void post<{ usd: number }>('/beat', { id, seconds: length, usage: used(), over: last }, true).then((r) => { if (!stop) state.textContent = `${why ? `${why} ` : ''}${clock(length)}, ${cents(r.usd)}`; }).catch(() => {});
        if (last) void post('/talk', { voice: voice.id, day: new Date().toISOString(), seconds: Math.round(length), usage: used(), told }, told.length < 150).catch(() => {});
      };
      // an answer still on its way lands on the screen, and what it costs counts too
      const from = now(), end = () => { paid = extra(); over(true); };
      if (live.busy) { over(false); void live.done().then(() => { for (const m of chat.msgs) if (m.a && m.at >= from) put(el('p', 'coach', cardText(m))); redraw(); end(); }); } else end();
    }
    state.textContent = why ?? '';
  };

  document.body.className = 'opening'; button.ariaLabel = 'Stop'; state.textContent = 'Connecting…';
  for (const b of $('voices').querySelectorAll('button')) b.disabled = true;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch(() => { throw new Error('The microphone is off for this page. Allow it in Chrome and try again.'); });
    if (ended) return void mic.getTracks().forEach((t) => t.stop());
    const road = can.roads[voice.id];
    if (!road) throw new Error('No voice can start yet: the PC needs a key with credit, for OpenAI or OpenRouter.');
    // straight from Google the search is Google's own
    const start = road === 'live' ? live.start() : undefined;
    const said = start ? { instruction: withThen(start.instructions, then), input: start.input, tools: [] } : { instruction: coach.prompt(), tools: [...TOOLS, ...(can.brain ? [THINK_TOOL] : []), ...(can.search && road !== 'google' ? [SEARCH_TOOL] : [])] };
    session = { ...await post<Session>('/session', { voice: voice.id, ...said }), ...said, route: road };
    if (ended) return void post('/beat', { id: session.id, seconds: 0, over: true });
    talk = await openVoice(session, mic, sound, {
      heard({ id, who, text }) {
        lastWord = now();
        let line = lines.get(id);
        if (!line && !text.trim()) return;
        if (!line) { lines.set(id, line = put(el('p', who))); note(who, { id, text: '' }); }
        line.textContent += text; bottom();
        const t = told.find((x) => (x as { id?: string }).id === id) as { text: string }; t.text += text;
      },
      call: (name, args) => work(name, args, () => coach.run(name, args)),
      said: (lines, id) => { note('said', { lines, id }); live.heard(lines, id); },
      asleep: (is) => { asleep = is; note(is ? 'asleep' : 'awake', {}); if (!is) lastWord = now(); },
      cut: () => note('cut', {}),
      usage(kind, u) { usage = kind === 'total' ? { ...usage, ...u } : add(usage ?? {}, u as Record<string, unknown>); },
      closed: (why) => finish(why),
    });
  } catch (x) { finish(x instanceof Error ? x.message : String(x)); return; }
  if (ended) { (talk as Talk).end(); return; }
  const { say, know } = talk;
  onLine = { say: (text, id) => { note('say', { text, id }); say?.(text, id); }, know: (text, id) => { note('know', { text, id }); know?.(text, id); } };

  began = lastWord = now(); document.body.className = 'live'; button.ariaLabel = 'End the talk';
  void navigator.wakeLock?.request('screen').then((w) => { if (ended) void w.release(); else screen = w; }).catch(() => {});
  beat = window.setInterval(() => {
    if (live.busy) lastWord = now();
    if (!working && now() - lastWord > (asleep ? ASLEEP_MS : QUIET_MS)) return finish('It went quiet, so I ended the talk.');
    void post<{ stop: boolean; why: string; usd: number }>('/beat', { id: session!.id, seconds: seconds(), usage: used() }).then((r) => { missed = 0; if (ended) return; if (r.stop) finish(r.why); else spent = r.usd; }, () => { if (++missed >= 3) finish('The PC stopped answering.'); });
  }, 5000);

  // the ring moves with whoever is speaking
  let spent = 0;
  ear = new AudioContext();
  const meter = (s: MediaStream) => { const a = ear!.createAnalyser(); a.fftSize = 512; ear!.createMediaStreamSource(s).connect(a); const buf = new Float32Array(512); return () => { a.getFloatTimeDomainData(buf); return Math.sqrt(buf.reduce((n, x) => n + x * x, 0) / 512); }; };
  const mine = meter(mic), theirs = sound.srcObject ? meter(sound.srcObject as MediaStream) : () => 0;
  let size = 0;
  const draw = () => {
    const c = theirs(), level = Math.max(c, mine());
    size += (Math.min(1, level * 5) - size) * 0.25;
    ring.style.transform = `scale(${1 + size * 0.7})`;
    const words = `${c > 0.01 ? 'Coach is talking' : working || live.busy ? 'Looking into it' : asleep ? 'Resting, just speak' : 'Listening'} · ${clock(seconds())}${spent >= 0.005 ? ` · ${cents(spent)}` : ''}`;
    if (state.textContent !== words) state.textContent = words;
    frame = requestAnimationFrame(draw);
  };
  draw();
}
addEventListener('pagehide', () => { stop?.(); saying?.cancel(); hush(); });

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const cents = (usd: number) => (usd < 0.01 ? 'under 1 cent' : usd < 1 ? `about ${Math.round(usd * 100)} cent${usd < 0.015 ? '' : 's'}` : `$${usd.toFixed(2)}`);
/** token counts come turn by turn: numbers add up, the lists by kind of token too */
function add(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') out[k] = (Number(out[k]) || 0) + v;
    else if (Array.isArray(v)) out[k] = [...((out[k] as object[]) ?? []), ...v].reduce<Record<string, unknown>[]>((all, x) => { const had = all.find((y) => y.modality === x.modality && y.type === x.type); if (had) Object.assign(had, add(had, { tokens: x.tokens ?? 0 })); else all.push({ ...x }); return all; }, []);
  }
  return out;
}
