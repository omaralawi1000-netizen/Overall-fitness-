/**
 * The Coach check the phone app's Lab runs on every launch (src/native/App.tsx), with no key and no network: one scripted
 * answer goes through the real conversation code (chat.ts: the fact sheet, the route, the brain's prompt, the live checks,
 * an action with Undo) on a throwaway database, never the real one. It proves the phone's JavaScript engine runs the Coach
 * before Omar pastes his key. Goes when the Lab goes.
 */
import type { Engine } from '../engine/engine';
import { coachChat, type Kept } from './chat';
import type { Ask } from './send';

export async function coachCheck(open: () => Promise<Engine>, tz = 'Europe/Copenhagen'): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  const check = (label: string, ok: boolean) => { lines.push(`${ok ? '✓' : '✗'} ${label}`); return ok; };
  try {
    const e = await open();
    const map = new Map<string, string>();
    const kept: Kept = { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
    let prompt = '';
    const ask: Ask = async (_model, req) => {
      prompt = req.system;
      return { reply: { say: 'Training looks steady so far.', actions: [] }, usd: 0, ms: 1 };
    };
    const chat = coachChat({ engine: () => e, kept, ask, lang: () => 'en', tz: () => tz });
    const q = 'How is my training going?';
    chat.mine(q);
    const t0 = Date.now();
    const r0 = await chat.answer(q);
    let ok = check(`Coach answers (${Date.now() - t0} ms)`, r0.ok && prompt.includes('FACTS'));
    const said = 'log 250 ml of water';
    chat.mine(said);
    const r = await chat.answer(said);
    const did = r.ok ? r.msg.a?.did[0] : undefined;
    ok = check('Coach logs water', !!did && e.all('water').some((w) => w.ml === 250)) && ok;
    ok = check('Coach undo', !!did && r.ok && (await chat.undo(r.msg.id, did.actionId)) && e.all('water').length === 0) && ok;
    return { ok, lines };
  } catch (err) {
    lines.push(`✗ Coach: ${(err as Error)?.message ?? String(err)}`);
    return { ok: false, lines };
  }
}

/**
 * Made-up answers for the phone's Coach preview (the Lab's "Coach preview"): the real screen and the real conversation code
 * with no key and no network, so every state can be seen and checked before a real answer exists. Picked by the words of
 * the message: water logs water (a change with Undo), protein offers a new target (Apply), "fail" shows the error, anything
 * else a plain answer with a source. Only ever run on a throwaway database.
 */
export function demoAsk(wait = 1200): Ask {
  return async (_model, req) => {
    await new Promise((r) => setTimeout(r, wait));
    const said = req.turns.at(-1)?.text ?? '';
    const reply = /water|vand/i.test(said)
      ? { say: 'Logged 500 ml of water. That puts you at 1.5 l today, about half of your usual.', actions: [{ how: 'do' as const, name: 'log_water' as const, ml: 500 }] }
      : /protein/i.test(said)
        ? { say: 'You hit 150 g on most days this week. For your cut, 170 g would protect more muscle.\n\nWant me to raise the target?', actions: [{ how: 'offer' as const, name: 'set_target' as const, key: 'protein' as const, value: 170 }] }
        : /fail|fejl/i.test(said)
          ? null
          : { say: 'Training is going well: three sessions this week, and your pull-ups went up by one rep.\n\nKeep Thursday\'s Pull as planned, and eat a protein snack within two hours after it.', actions: [], sources: ['strength' as const, 'protein' as const] };
    return reply ? { reply, usd: 0, ms: wait } : { error: 'Claude is busy right now. Try again in a moment.', usd: 0, ms: wait };
  };
}
