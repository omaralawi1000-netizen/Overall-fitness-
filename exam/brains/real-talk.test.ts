// Omar's one paid try of the real Coach (his yes, 29 Dec 2026): 40 messages the way people talk, through the app's own chat, model and
// food helper. What is right stands beside each message in real-talk.txt, pushed before the run. Code reads the log after every
// message; a person reads the words.
//   AVEN_ANTHROPIC_KEY set, then:  REAL=1 npx vitest run --config exam/vitest.config.ts exam/brains/real-talk.test.ts
//   DRY=1 instead of REAL=1: free, no request leaves the computer; shows what the phone answers by itself.
// - One message first, with every tool on. Refused, unreadable or too dear: it stops there. Then the rest, one at a time.
// - Stops by itself at $3, counted from the tokens each answer says it used, kept in ~/.aven-real-talk across starts: before a request
//   the most it could cost is set aside, so the line can't be crossed. A talk that was begun is never played again.
// - The key goes in the request's header and nowhere else: not on the screen, not in a file.
import { it } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { cardText, coachChat, type Kept } from '../../src/coach/chat';
import { claudeAsk, claudeQuick, costOf, looksLikeClaudeKey, WEB_PRICES } from '../../src/coach/claude-web';
import { Engine } from '../../src/engine/engine';
import type { AnyRecord } from '../../src/engine/model';
import { lookupFoods } from '../../src/food/for-coach';
import { at, judge, person, pullRunning, TODAY, TZ, wantOf } from './said-lib';

const CAP = 3;
interface Line { time: string; say: string; want: string; right: string }
interface Talk { id: string; lang: 'en' | 'da'; open: boolean; lines: Line[] }
interface Call { id: string; usd: number; model?: string; input?: number; cached?: number; written?: number; output?: number; status?: number; guess?: true }
interface Row { talk: string; say: string; right: string; how: 'right' | 'asked' | 'wrong' | 'failed'; code: string[]; answer: string; log: string[]; by: string; first: number; done: number; calls: Call[]; usd: number }

function read(): Talk[] {
  const talks: Talk[] = [];
  for (const line of readFileSync(new URL('real-talk.txt', import.meta.url), 'utf8').split(/\r?\n---\r?\n/u)[1].split(/\r?\n/u)) {
    if (line.startsWith('#')) { const [id, ...flags] = line.slice(1).trim().split(/\s+/u); talks.push({ id, lang: flags.includes('da') ? 'da' : 'en', open: flags.includes('open'), lines: [] }); continue; }
    if (!line.trim()) continue;
    // a pattern may hold a | of its own: the time and the words stand first, what is right last
    const parts = line.split(' | '), [time, say] = parts, want = parts.slice(2, -1).join(' | '), right = parts.at(-1)!;
    if (parts.length < 4 || !/^\d\d:\d\d$/u.test(time)) throw new Error(`four parts needed: ${line}`);
    want.split(';').forEach((w) => wantOf(w.trim()));
    talks.at(-1)!.lines.push({ time, say, want, right });
  }
  return talks;
}

const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
/** what a record says, for the reader */
function told(r: AnyRecord, all: AnyRecord[]): string {
  const way = r.deleted ? 'GONE ' : '', name = (slot: string) => (all.find((x) => x.id === slot) as { exerciseId?: string } | undefined)?.exerciseId;
  if (r.kind === 'food') return `${way}food ${r.name}, ${r.portion.amount} ${r.portion.unit}${r.grams ? ` (${r.grams} g)` : ''}, ${Math.round(r.nutrients.kcal ?? 0)} kcal, ${r.meal}, ${r.day} ${clock(r.at)}`;
  if (r.kind === 'set') return `${way}set ${name(r.slotId)} ${r.done ? `${r.done.kg ?? 0} kg x ${r.done.reps ?? r.done.durationSec}` : 'not done'}`;
  if (r.kind === 'session') return `${way}workout ${r.name}, ${r.state}${r.startedAt ? `, ${clock(r.startedAt)} to ${r.endedAt ? clock(r.endedAt) : 'now'}` : ''}`;
  if (r.kind === 'activity') return `${way}sport ${r.name ?? r.type}, ${(r.durationSec ?? 0) / 60} min${r.startAt ? `, from ${clock(r.startAt)}` : ''}`;
  if (r.kind === 'water') return `${way}water ${r.ml} ml`;
  if (r.kind === 'bodyweight') return `${way}weight ${r.kg} kg`;
  if (r.kind === 'sleep') return `${way}sleep ${clock(r.start)} to ${clock(r.end)}`;
  if (r.kind === 'memory') return `${way}note "${r.text}"`;
  if (r.kind === 'healthDay') return `${way}day in numbers ${r.day}${r.sleepMin ? `, sleep ${r.sleepMin} min` : ''}`;
  // whatever else changed is shown as it is: a kept trial was once taken for nothing saved
  return `${way}${r.kind} ${JSON.stringify(r).slice(0, 200)}`;
}

/** Every request passes here: what it may cost is set aside first, and the tokens the answer says it used take its place. */
function meter(folder: string) {
  const file = join(folder, 'spent.jsonl'), calls = new Map<string, Call>();
  if (existsSync(file)) for (const line of readFileSync(file, 'utf8').split('\n')) if (line.trim()) { const c = JSON.parse(line) as Call; calls.set(c.id, c); }
  const put = (c: Call) => { calls.set(c.id, c); appendFileSync(file, `${JSON.stringify(c)}\n`); };
  const spent = () => [...calls.values()].reduce((s, c) => s + c.usd, 0);
  let made: Call[] = [], open: Promise<void>[] = [], stop = '';
  const fetchFn = (async (url: string, init: RequestInit) => {
    if (stop) throw new Error(stop);
    const { model, max_tokens } = JSON.parse(init.body as string) as { model: string; max_tokens: number }, p = WEB_PRICES[model];
    if (!p) throw new Error((stop = `no price for ${model}`));
    const id = `${Date.now()}-${calls.size}`, most = (Buffer.byteLength(init.body as string) / 2.5 * Math.max(p.in, p.cacheWrite) + max_tokens * p.out) / 1e6;
    if (spent() + most > CAP) throw new Error((stop = `stopped: $${spent().toFixed(3)} spent, the next request could cost $${most.toFixed(3)}, the limit is $${CAP}`));
    put({ id, usd: most, model, guess: true });
    const res = await fetch(url, init);
    if (!res.ok) { const c = { id, usd: 0, model, status: res.status }; put(c); made.push(c); if (res.status === 401 || res.status === 403) stop = `the key was refused (${res.status})`; return res; }
    const copy = res.clone();
    open.push((async () => {
      try {
        const text = await copy.text(), u: Record<string, number> = {};
        const take = (x?: Record<string, unknown>) => { for (const [k, v] of Object.entries(x ?? {})) if (typeof v === 'number') u[k] = v; };
        if (text.trimStart().startsWith('{')) take(JSON.parse(text).usage);
        else for (const line of text.split('\n')) if (line.startsWith('data:')) { const ev = JSON.parse(line.slice(5)); take(ev.message?.usage); take(ev.usage); }
        if (u.input_tokens === undefined) throw new Error('no tokens told');
        const c = { id, usd: costOf(model, { ...u, input_tokens: u.input_tokens, output_tokens: u.output_tokens ?? 0 }), model, input: u.input_tokens, cached: u.cache_read_input_tokens ?? 0, written: u.cache_creation_input_tokens ?? 0, output: u.output_tokens ?? 0, status: res.status };
        put(c); made.push(c);
      } catch { made.push(calls.get(id)!); } // cut off: the most it could have cost stands
    })());
    return res;
  }) as unknown as typeof fetch;
  return { fetchFn, spent, stopped: () => stop, /** the requests since last asked */ taken: async () => { await Promise.all(open); open = []; return made.splice(0); } };
}

it.skipIf(!process.env.REAL && !process.env.DRY)('talks to the real Coach', async () => {
  const real = !!process.env.REAL, key = process.env.AVEN_ANTHROPIC_KEY ?? '', talks = read();
  if (real && (!looksLikeClaudeKey(key) || key.length < 40)) throw new Error('AVEN_ANTHROPIC_KEY is not set to a real key here. Nothing was sent.');
  const folder = join(homedir(), real ? '.aven-real-talk' : '.aven-real-talk-dry'); if (!real) rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const lock = join(folder, 'running'), begun = join(folder, 'begun.txt'), kept = join(folder, 'answers.json');
  if (existsSync(lock)) { let alive = true; try { process.kill(Number(readFileSync(lock, 'utf8')), 0); } catch { alive = false; } if (alive) throw new Error('It is already running. Nothing was sent.'); rmSync(lock); }
  writeFileSync(lock, String(process.pid), { flag: 'wx' });
  const m = meter(folder), rows: Row[] = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : [], done = new Set(existsSync(begun) ? readFileSync(begun, 'utf8').split('\n') : []);
  const hide = (s: string) => (key ? s.replaceAll(key, '(key)') : s); let halt = '';
  const save = () => {
    const wait = (f: (r: Row) => number) => { const xs = rows.filter((r) => r.by === 'Coach' && r.how !== 'failed').map(f).sort((a, b) => a - b); return xs.length ? `usual ${xs[Math.floor(xs.length / 2)].toFixed(1)} s, longest ${xs.at(-1)!.toFixed(1)} s` : '-'; };
    const n = (how: Row['how']) => rows.filter((r) => r.how === how).length;
    writeFileSync(kept, hide(JSON.stringify(rows, null, 1)));
    const text = hide([...rows.map((r) => [`== ${r.talk}: ${r.say}`, `   RIGHT IS: ${r.right}`, `   ${r.how.toUpperCase()} by code${r.code.length ? `: ${r.code.join('; ')}` : ''}`, `   ${r.by}, first word ${r.first.toFixed(1)} s, done ${r.done.toFixed(1)} s, $${r.usd.toFixed(4)}${r.calls.map((c) => ` [${c.model} ${c.status ?? ''} in ${c.input ?? '?'} + ${c.cached ?? '?'} cached + ${c.written ?? '?'} written, out ${c.output ?? '?'}]`).join('')}`, `   ANSWER: ${r.answer.replace(/\n+/gu, ' / ')}`, ...r.log.map((x) => `   LOG: ${x}`)].join('\n')),
      `By code: ${n('right')} right, ${n('asked')} asked or on a button, ${n('wrong')} wrong, ${n('failed')} no answer, of ${rows.length} sent and ${talks.flatMap((t) => t.lines).length} written.`,
      `Answered by: ${['phone', 'helper', 'Coach'].map((b) => `${b} ${rows.filter((r) => r.by === b).length}`).join(', ')}.`,
      `First word: ${wait((r) => r.first)}. Done: ${wait((r) => r.done)}.`, `Cost: $${m.spent().toFixed(4)} in all, $${(m.spent() / Math.max(1, rows.length)).toFixed(4)} a message.${halt ? ` ${halt}` : ''}`].join('\n\n'));
    writeFileSync(join(folder, 'answers.txt'), text); return text;
  };
  const play = async (t: Talk, tools: boolean) => {
    let now = at(TODAY, t.lines[0].time);
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.real.${t.id}`, now: () => now, tz: () => TZ });
    await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: [...person({ lang: t.lang, time: t.lines[0].time }).map((record) => ({ op: 'create' as const, record })), ...(t.open ? pullRunning(now) : [])] });
    const map = new Map<string, string>(), store: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
    const chat = coachChat({ engine: () => e, hasKey: () => true, kept: store, lang: () => t.lang, tz: () => TZ, now: () => now, foods: lookupFoods,
      ask: claudeAsk(() => key, { lang: () => t.lang, fetchFn: m.fetchFn }), quick: claudeQuick(() => key, { fetchFn: m.fetchFn }),
      // web search is off in the app without its own key; it is there on the first message, so that every tool is tried at once
      ...(tools ? { search: { searcher: async () => ({ passages: [], ms: 1, error: 'no search in this test' }), on: () => true } } : {}) } as Parameters<typeof coachChat>[0]);
    for (const l of t.lines) {
      now = Math.max(now + 5_000, at(TODAY, l.time)); let t0 = 0, first = 0;
      const before = new Map(e.allRecords().map((r) => [r.id, structuredClone(r)])), since = () => (performance.now() - t0) / 1000;
      chat.mine(l.say);
      const calls: Call[] = []; let r!: Awaited<ReturnType<typeof chat.answer>>, took = 0;
      // Claude too busy to answer costs nothing: he would press Try again, twice at most, and only the last wait counts
      for (let go = 0; go < (real ? 3 : 1); go++) {
        if (go) await new Promise((x) => setTimeout(x, 20_000 * go));
        t0 = performance.now(); first = 0; r = await chat.answer(l.say, undefined, { onSay: () => { first ||= since(); } }); took = since();
        const now = await m.taken(); calls.push(...now); if (r.ok || !now.length || !now.every((c) => (c.status ?? 0) >= 429)) break;
      }
      // the sets still to come get another weight when one was easy or hard: that is the app's plan, not something logged
      const after = e.allRecords(), todo = (x?: AnyRecord) => x?.kind === 'set' && !x.done;
      const text = r.ok ? cardText(r.msg) : r.error, words = r.ok ? r.msg.text : '', offer = r.ok ? r.msg.a!.offer?.label : undefined;
      const { missing, extra } = judge(l.want.split(';').map((w) => wantOf(w.trim())), before, after.filter((x) => !(todo(x) && (!before.has(x.id) || todo(before.get(x.id))))), words), wrote = extra.length > 0;
      const how: Row['how'] = !r.ok ? 'failed' : !missing.length && !wrote ? 'right' : !wrote && offer && /\bbtn\b/u.test(l.want) ? 'right' : !wrote && (offer || /\?/u.test(words)) ? 'asked' : 'wrong';
      rows.push({ talk: t.id, say: l.say, right: l.right, how, code: [...missing.map((x) => `missing ${x}`), ...extra], answer: text + (r.ok && r.msg.a!.shown.did.length ? ` [did: ${r.msg.a!.shown.did.map((d) => d.label).join('; ')}]` : '') + (offer ? ` [button: ${offer}]` : ''), by: !calls.length ? 'phone' : calls.every((c) => /haiku/u.test(c.model ?? '')) ? 'helper' : 'Coach',
        log: after.filter((x) => { const b = before.get(x.id); return (!b && !x.deleted || b && b.rev !== x.rev) && !(todo(x) && todo(b)) && x.kind !== 'slot'; }).map((x) => told(x, after)), first: first || took, done: took, calls, usd: calls.reduce((s, c) => s + c.usd, 0) });
      save();
      if (real && (m.stopped() || (rows.length === 1 && !r.ok))) { halt = m.stopped() || `the first message got no answer: ${r.ok ? '' : `${r.error} ${r.cause ?? ''}`}`; return; }
      if (real && rows.length === 1) console.log(hide(`FIRST MESSAGE: $${m.spent().toFixed(4)}, ${took.toFixed(1)} s. ${text}`));
    }
  };
  // a dry run answers every request itself: refused, so nothing leaves the computer
  const web = globalThis.fetch; if (!real) globalThis.fetch = async () => new Response('dry', { status: 529 });
  try {
    for (const [i, t] of talks.entries()) { if (halt) break; if (done.has(t.id)) continue; 
      appendFileSync(begun, `${t.id}\n`); done.add(t.id); await play(t, i === 0);
      // stopped before it cost anything (a wrong key): the next start plays it again
      if (halt && !rows.some((r) => r.talk === t.id && r.usd > 0)) { for (let k = rows.length - 1; k >= 0; k--) if (rows[k].talk === t.id) rows.splice(k, 1); done.delete(t.id); writeFileSync(begun, [...done].map((x) => `${x}\n`).join('')); }
    }
  } finally { globalThis.fetch = web; rmSync(lock, { force: true }); console.log(`${save()}\n\nWritten to ${folder}`); }
});
