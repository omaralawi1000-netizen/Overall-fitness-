/**
 * One conversation with the Coach as a screen holds it (docs/coach/IN-APP.md): the messages on screen, the talk the model
 * sees, Undo, Apply, More, thumbs and the month's spend. Moved out of the web page (src/app/coach.ts) on 3 Dec so the phone
 * app (src/native/coach/) runs the very same steps; each screen only draws it. Storage, the engine, the model call and the
 * language are passed in, so it runs in the browser, on the phone and in tests.
 */
import type { Engine } from '../engine/engine';
import { newId } from '../engine/util';
import { apply, check } from './actions';
import type { CoachTurn, Offer } from './coach';
import { renderFacts } from './facts';
import { FEEDBACK_KEY, rate, type Rating } from './feedback';
import type { Tier } from './route';
import { more, newTalk, send, type Answer, type Ask, type Talk } from './send';

/** Small saved values: the web page's localStorage, the phone's own key-value store. Reads never throw. */
export interface Kept { get<T>(k: string, d: T): T; put(k: string, v: unknown): void }

export const CHAT_KEYS = { talk: 'a2:coach.talk', msgs: 'a2:coach.msgs', spend: 'a2:coach.spend', sent: 'a2:coach.exported' } as const;

/** An answer as kept on screen and between opens: what it said, did and offered, and what a thumbs-down case needs. */
export interface Card {
  tier: Answer['tier']; model: string; said: string; earlier: CoachTurn[]; facts: string;
  did: { actionId: string; label: string; undone?: boolean; fresh?: boolean }[];
  offer?: Offer & { applied?: boolean };
  sources?: string[]; more?: string; slips: Answer['slips']; retried: boolean; fellBack: boolean; usd: number; ms: number;
  thumb?: 'up' | 'down';
}
export interface Msg { id: string; role: 'me' | 'co'; text: string; at: number; a?: Card }

/** the same change, field by field (key order ignored): a different change of the same kind must not retire an offer (Codex, PR #144) */
export function same(x: unknown, y: unknown): boolean {
  const norm = (v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, w]) => [k, norm(w)])) : Array.isArray(v) ? v.map(norm) : v);
  return JSON.stringify(norm(x)) === JSON.stringify(norm(y));
}

/** the talk keeps its newest 80 messages */
const KEEP = 80;

export interface ChatOptions {
  engine: () => Engine;
  kept: Kept;
  ask: Ask;
  lang: () => 'en' | 'da';
  tz: () => string;
  now?: () => number;
  /** messages dropped from the kept talk (the oldest past 80), so the screen drops them too and no button points at one (Codex, PR #144) */
  onPrune?: (ids: string[]) => void;
}

export type Answered = { ok: true; msg: Msg; redraw: string[] } | { ok: false; error: string };

export function coachChat(o: ChatOptions) {
  const now = o.now ?? Date.now;
  let talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk());
  let msgs = o.kept.get<Msg[]>(CHAT_KEYS.msgs, []);
  /** the newest answer as built, with its fact sheet: More needs it, so More is offered only under the newest answer this session */
  let last: { id: string; answer: Answer } | null = null;
  let busy = false;
  /** a message whose Undo, Apply or More is on its way: a second tap waits for the first (a double tap must never apply twice) */
  const working = new Set<string>();

  const keep = () => {
    const cut = msgs.length - KEEP;
    if (cut > 0) { o.onPrune?.(msgs.slice(0, cut).map((m) => m.id)); msgs = msgs.slice(cut); }
    o.kept.put(CHAT_KEYS.talk, talk); o.kept.put(CHAT_KEYS.msgs, msgs);
  };
  const card = (id: string) => msgs.find((x) => x.id === id)?.a;
  const month = () => new Date(now()).toISOString().slice(0, 7);
  const spend = (usd: number, n: number) => {
    const s = o.kept.get<{ m: string; usd: number; n: number }>(CHAT_KEYS.spend, { m: month(), usd: 0, n: 0 });
    const cur = s.m === month() ? s : { m: month(), usd: 0, n: 0 };
    o.kept.put(CHAT_KEYS.spend, { m: month(), usd: cur.usd + usd, n: cur.n + n });
  };
  /** runs one tap's work on a message unless another is still running on it */
  const once = async <R>(id: string, none: R, f: () => Promise<R>): Promise<R> => {
    if (working.has(id)) return none;
    working.add(id);
    try { return await f(); } finally { working.delete(id); }
  };

  return {
    get msgs(): readonly Msg[] { return msgs; },
    /** an answer is on its way: a new message waits, and the talk can't be cleared under it (Codex, PR #144) */
    get busy() { return busy; },
    canMore: (id: string) => last?.id === id && !card(id)?.more,

    /** the person's message, kept before the answer comes */
    mine(text: string): Msg {
      const me: Msg = { id: newId('m'), role: 'me', text, at: now() };
      msgs.push(me); keep();
      return me;
    },

    /**
     * The Coach's answer to `text` (send.ts: route → brain → checks → actions with Undo). `redraw` lists earlier answers
     * that changed: the one that loses its More button, and any whose Apply the person accepted in words.
     */
    async answer(text: string, onTier?: (tier: Tier, model: string) => void): Promise<Answered> {
      busy = true;
      const earlier = talk.convo.slice();
      const offered = talk.pending.slice();
      const lang = o.lang();
      let r: Awaited<ReturnType<typeof send>>;
      try { r = await send(o.engine(), talk, text, { ask: o.ask, now: now(), tz: o.tz(), lang, onTier }); }
      catch { r = { ok: false, error: lang === 'da' ? 'Noget gik galt. Prøv igen.' : 'Something went wrong. Try again.', usd: 0 }; }
      finally { busy = false; }
      if (!r.ok) { spend(r.usd, 0); return { ok: false, error: r.error }; }
      const a = r.answer;
      spend(a.usd, 1);
      const m: Msg = { id: newId('c'), role: 'co', text: a.shown.text, at: now(), a: {
        tier: a.tier, model: a.model, said: text, earlier, facts: renderFacts(a.sheet),
        did: a.shown.did.map((d) => ({ actionId: d.actionId, label: d.label })), ...(a.shown.offers[0] ? { offer: a.shown.offers[0] } : {}),
        ...(a.shown.sources?.length ? { sources: a.shown.sources.map((s) => s.topic) } : {}),
        slips: a.slips, retried: a.retried, fellBack: a.fellBack, usd: a.usd, ms: a.ms,
      } };
      const redraw = new Set<string>();
      if (last) redraw.add(last.id); // its More button goes
      last = { id: m.id, answer: a };
      msgs.push(m); keep();
      // an offer the person accepted in words is done: retire its Apply button so a tap can't apply it twice (Codex, PR #144)
      for (const off of offered) {
        if (!a.shown.did.some((d) => same(d.proposal, off.proposal))) continue;
        const held = msgs.find((x) => x.a?.offer?.id === off.id);
        if (held?.a?.offer && !held.a.offer.applied) { held.a.offer.applied = true; keep(); redraw.add(held.id); }
      }
      return { ok: true, msg: m, redraw: [...redraw].filter((id) => id !== m.id) };
    },

    /** Undo one change an answer made. True when it was taken back. */
    undo(id: string, actionId: string): Promise<boolean> {
      return once(`${id}:undo:${actionId}`, false, async () => {
        const d = card(id)?.did.find((x) => x.actionId === actionId);
        if (!d || d.undone) return false;
        const r = await o.engine().undo(actionId, { source: 'coach' });
        if (r.status !== 'saved') return false;
        d.undone = true; keep();
        return true;
      });
    },

    /** The answer's Apply button: checked again against the data as it is now, then made with Undo. True when it was made. */
    apply(id: string): Promise<boolean> {
      return once(`${id}:apply`, false, async () => {
        const a = card(id);
        if (!a?.offer || a.offer.applied) return false;
        const e = o.engine();
        const c = check(a.offer.proposal, 'command', { records: e.allRecords(), now: now(), tz: o.tz() });
        const r = c.ok ? await apply(e, c, a.offer.id, { now: now(), tz: o.tz() }) : { failed: c.reason };
        if (!('did' in r)) return false;
        a.offer.applied = true; a.did.push({ actionId: r.did.actionId, label: r.did.label, fresh: true });
        // matched by the offer itself, not by `last` (which a reload clears): a later "yes" must never apply it twice (Codex, PR #144)
        if (talk.pending.some((x) => x.id === a.offer!.id)) {
          talk.pending = []; talk.lastDid = [a.offer.proposal.name];
          const lt = talk.convo.at(-1);
          if (lt?.role === 'coach') lt.text += o.lang() === 'da' ? '\n\n(Personen trykkede Anvend.)' : '\n\n(The person tapped Apply.)';
        }
        keep();
        return true;
      });
    },

    /** "More" under the newest answer: the same brain and the same fact sheet (send.ts `more`). */
    more(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
      return once(`${id}:more`, { ok: false as const, error: '' }, async () => {
        const a = card(id);
        if (!a || !last || last.id !== id || a.more) return { ok: false as const, error: '' };
        const x = await more(talk, last.answer, { ask: o.ask, lang: o.lang() });
        spend(x.usd, 0);
        if (!x.reply) return { ok: false as const, error: x.error ?? '' };
        a.more = x.reply.say; keep();
        return { ok: true as const };
      });
    },

    /** A thumb on an answer, with the whole turn kept for the exam (feedback.ts). A second rating replaces the first. */
    rate(id: string, thumb: 'up' | 'down', note?: string) {
      const m = msgs.find((x) => x.id === id);
      const a = m?.a;
      if (!m || !a) return;
      a.thumb = thumb; keep();
      const r: Rating = { id: m.id, at: m.at, thumb, ...(note ? { note } : {}), lang: o.lang(), tier: a.tier, model: a.model, earlier: a.earlier, said: a.said, answer: m.text,
        did: a.did.map((d) => d.label), offered: a.offer ? [a.offer.label] : [], ...(a.more ? { more: a.more } : {}), slips: a.slips, retried: a.retried, fellBack: a.fellBack, facts: a.facts, usd: a.usd, ms: a.ms };
      o.kept.put(FEEDBACK_KEY, rate(o.kept.get<Rating[]>(FEEDBACK_KEY, []), r));
    },

    /** A new conversation. False while an answer is on its way: it would land, and could act, in the new talk. */
    reset(): boolean {
      if (busy) return false;
      talk = newTalk(); msgs = []; last = null; keep();
      return true;
    },

    /** what Settings shows: this month's spend and the ratings not yet sent */
    summary() {
      const s = o.kept.get<{ m: string; usd: number; n: number }>(CHAT_KEYS.spend, { m: month(), usd: 0, n: 0 });
      const ratings = o.kept.get<Rating[]>(FEEDBACK_KEY, []);
      const sent = o.kept.get<number>(CHAT_KEYS.sent, 0);
      return {
        usd: s.m === month() ? s.usd : 0, answers: s.m === month() ? s.n : 0,
        ratings, down: ratings.filter((r) => r.thumb === 'down').length, unsent: ratings.filter((r) => r.at > sent).length,
      };
    },
    /** the ratings in `list` went out in a file */
    markSent(list: Rating[]) { if (list.length) o.kept.put(CHAT_KEYS.sent, Math.max(...list.map((r) => r.at))); },
  };
}
export type CoachChat = ReturnType<typeof coachChat>;
