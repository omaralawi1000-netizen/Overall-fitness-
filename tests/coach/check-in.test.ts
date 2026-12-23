import { describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import { takeDueCheckIn, openCheckIns, hasCheckInPermission } from '../../src/coach/check-in';
import { asksFor } from '../../src/coach/untrusted';
import { renderFacts, buildFacts } from '../../src/coach/facts';
import type { ModelReply } from '../../src/coach/coach';
import type { NewRecord } from '../../src/engine/plan';
import { logActivity } from '../../src/engine/logActivity';
import { clock, fresh, TZ } from '../engine/helpers';

const HOUR = 3600000;
const question = 'How did you feel at practice after the earlier lunch?';
const makeRequest = (changes: Partial<{ after: 'workout' | 'wrestling'; question: string; eventDay: string; memoryId: string }> = {}): ModelReply['actions'][number] => ({
  how: 'do', name: 'check_in', after: 'wrestling', question, eventDay: '', memoryId: '', ...changes,
});
type Setup = Awaited<ReturnType<typeof fresh>>;
function reply(f: Setup, text: string, actions: ModelReply['actions'], lang: 'en' | 'da' = 'en', talk = newTalk()) {
  return send(f.e, talk, text, { lang, now: f.c.now(), tz: TZ, ask: async () => ({ reply: { say: lang === 'da' ? 'Klart.' : 'Okay.', actions }, usd: 0, ms: 1 }) });
}
async function record(f: Setup, value: NewRecord) {
  const result = await f.e.commit({ type: 'test', label: 'record', ops: [{ op: 'create', record: value }] });
  expect(result.status).toBe('saved');
}
const wrestle = (id: string, startAt: number, durationSec = 1800): NewRecord => ({ id, kind: 'activity', type: 'wrestling', durationSec, startAt });

describe('one invited check-in after a completed event', () => {
  it('accepts a direct invitation in either language while ordinary mentions and opt-outs stay quiet', () => {
    for (const text of ["Check in once after Tuesday's workout about how it went.", 'Please follow up after wrestling.', 'Spørg mig efter træning.']) expect(asksFor('check_in', text), text).toBe(true);
    for (const text of ["My teammate will ask me after practice.", "Don't check in after my next workout.", 'Spørg mig ikke efter træning.']) expect(asksFor('check_in', text), text).toBe(false);
  });

  it.each([
    { boundary: "Don't ask me about consistency again.", request: 'Ask me after the workout about consistency.', lang: 'en' as const, label: 'How is your consistency?', x: 'How did your grip feel?' },
    { boundary: 'Spørg mig ikke om regelmæssighed igen.', request: 'Spørg mig efter træningspasset om regelmæssighed.', lang: 'da' as const, label: 'Hvordan går det med regelmæssigheden?', x: 'Hvordan føltes grebet?' },
  ])('honors a standing boundary across new conversations and real app opens: $lang', async ({ boundary, request, lang, label, x }) => {
    const f = await fresh();
    await reply(f, request, [makeRequest({ after: 'workout', question: label })], lang);
    await reply(f, request.replace(/consistency|regelmæssighed/iu, 'grip'), [makeRequest({ after: 'workout', question: x })], lang);
    const pending = await reply(f, request, [{ ...makeRequest({ after: 'wrestling', question: label }), how: 'offer' }], lang);
    expect(pending.ok && pending.answer.shown.offers[0]).toBeTruthy();
    const result = await send(f.e, newTalk(), boundary, { now: f.c.now(), tz: TZ, lang, ask: async () => { throw new Error('an explicit refusal needs no provider'); } });
    expect(result.ok && result.answer.shown.did.map((d) => d.name)).toEqual(['quiet_check_ins']);
    expect(f.e.all('memory')).toEqual([]);
    const control = f.e.all('coachItem').find((i) => i.quietTopic);
    expect(control).toMatchObject({ quietTopic: 'consistency', text: '' });
    expect(JSON.stringify(control)).not.toContain(boundary);
    expect(renderFacts(buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }))).toContain('Do not start a check-in about consistency');
    const oldOffer = pending.ok && pending.answer.shown.offers[0];
    if (!oldOffer) throw new Error('missing offer');
    const stale = await reply(f, 'yes', [{ ...makeRequest(), how: 'do' }], lang, { ...newTalk(), pending: [oldOffer] });
    expect(stale.ok && stale.answer.shown.did).toEqual([]);
    const differentInvite = request.replace(/consistency|regelmæssighed/iu, 'grip');
    const misleading = await reply(f, differentInvite, [makeRequest({ question: label })], lang);
    expect(misleading.ok && misleading.answer.shown.offers).toEqual([]);
    expect(misleading.ok && misleading.answer.shown.did).toEqual([]);
    f.e.close();
    const later = await fresh(f);
    later.c.tick(4 * HOUR);
    await record(later, { id: 's1', kind: 'session', name: 'Pull', state: 'finished', events: [], pausedMs: 0, endedAt: later.c.now() });
    expect((await takeDueCheckIn(later.e, later.c.now()))?.text).toBe(x);
    expect(await takeDueCheckIn(later.e, later.c.now())).toBeUndefined();
    // A later explicit request is permission for just that one question.
    await reply(later, request, [makeRequest({ after: 'workout', question: label })], lang);
    later.c.tick(24 * HOUR);
    await record(later, { id: 's2', kind: 'session', name: 'Pull', state: 'finished', events: [], pausedMs: 0, endedAt: later.c.now() });
    expect((await takeDueCheckIn(later.e, later.c.now()))?.text).toBe(label);
    expect(await takeDueCheckIn(later.e, later.c.now())).toBeUndefined();
    later.e.close();
  });

  it.each([
    { text: 'Practice is done, but leave the snack experiment there.', lang: 'en' as const, food: 'How did the earlier snack feel?', other: 'How did your grip feel?' },
    { text: 'Træningen er slut, men lad forsøget med snacken ligge.', lang: 'da' as const, food: 'Hvordan føltes snacken før brydetræningen?', other: 'Hvordan føltes grebet?' },
  ])('closes the named experiment in the send path even when a provider would only acknowledge it: $lang', async ({ text, lang, food, other }) => {
    const f = await fresh();
    for (const q of [food, other]) await reply(f, 'Ask me after wrestling practice.', [makeRequest({ question: q })], lang);
    const [foodItem] = f.e.all('coachItem').filter((i) => i.text === food);
    f.c.tick(2 * HOUR);
    await record(f, wrestle('w', f.c.now() - HOUR));
    const r = await send(f.e, newTalk(), text, { now: f.c.now(), tz: TZ, lang, ask: async () => ({ reply: { say: 'Experiment stopped.', actions: [] }, usd: 1, ms: 10 }) });
    expect(r.ok && r.answer.shown.did[0].proposal).toEqual({ name: 'close_check_in', itemId: foodItem.id });
    expect(r.ok && r.answer.usd).toBe(0);
    expect(f.e.all('memory')).toEqual([]);
    expect(f.e.get<'coachItem'>(foodItem.id)?.stage).toBe('dismissed');
    f.e.close();
    const later = await fresh(f);
    expect((await takeDueCheckIn(later.e, later.c.now()))?.text).toBe(other);
    expect(await takeDueCheckIn(later.e, later.c.now())).toBeUndefined();
    later.e.close();
  });

  it('keeps private explanations and explicit no-storage instructions out of saved controls', async () => {
    const f = await fresh();
    await reply(f, 'Ask me after the workout about consistency.', [makeRequest({ after: 'workout', question: 'Was it easier to stay consistent?' })]);
    const chat = newTalk();
    const r = await reply(f, "Don't ask me about consistency again. Don't save anything about my family.", [], 'en', chat);
    expect(r.ok && r.answer.shown.did.map((d) => d.name)).toEqual(['close_check_in']);
    expect(f.e.all('coachItem').some((i) => i.quietTopic)).toBe(false);
    expect(f.e.all('memory')).toEqual([]);
    expect(JSON.stringify(f.e.allRecords())).not.toContain('family');
    expect(JSON.stringify(chat)).not.toContain('family');
    const allowed = await reply(f, "Don't ask me about consistency again. Don't save the reason about my family.", []);
    expect(allowed.ok && allowed.answer.shown.did.map((d) => d.name)).toEqual(['quiet_check_ins']);
    expect(JSON.stringify(f.e.allRecords())).not.toContain('family');
    f.e.close();
  });

  it('can dismiss a just-displayed question by name and leaves different meals alone', async () => {
    const f = await fresh();
    await reply(f, 'Ask me after wrestling practice about the snack.', [makeRequest({ question: 'Did the snack help?' })]);
    f.c.tick(2 * HOUR); await record(f, wrestle('mat', f.c.now() - HOUR));
    const shown = await takeDueCheckIn(f.e, f.c.now());
    expect(shown?.text).toBe('Did the snack help?');
    await reply(f, 'Ask me after practice about dinner.', [makeRequest({ question: 'How did dinner go?' })]);
    const closed = await reply(f, 'Cancel the snack experiment.', []);
    expect(closed.ok && closed.answer.shown.did[0].proposal).toEqual({ name: 'close_check_in', itemId: shown!.id });
    expect(f.e.all('coachItem').filter((i) => i.stage === 'accepted').map((i) => i.text)).toEqual(['How did dinner go?']);
    f.e.close();
  });

  it('can identify an experiment from its linked note and asks when another meal is the only clue', async () => {
    const f = await fresh();
    await record(f, { id: 'm', kind: 'memory', text: 'trying a snack before practice', scope: 'oneOff', topic: 'life', validFrom: '2026-10-30', lastSeen: f.c.now(), origin: 'said' });
    await reply(f, 'Ask me after practice how that experiment went.', [makeRequest({ question: 'Did the earlier start help?', memoryId: 'm' })]);
    await reply(f, 'Ask me after practice about dinner.', [makeRequest({ question: 'How did dinner feel with your new meal time?' })]);
    const closed = await reply(f, 'Cancel the snack experiment.', []);
    expect(closed.ok && closed.answer.shown.did[0].name).toBe('close_check_in');
    const ambiguous = await reply(f, 'Cancel the snack experiment.', []);
    expect(ambiguous.ok && ambiguous.answer.shown.did).toEqual([]);
    expect(ambiguous.ok && ambiguous.answer.shown.text).toContain('Which check-in');
    f.e.close();
  });

  it('handles the real send path, a cancelled practice, reopening and racing tabs', async () => {
    const f = await fresh();
    await reply(f, 'I will try earlier lunch. Ask me how I felt after my next wrestling practice.', [makeRequest()]);
    const [item] = f.e.all('coachItem');
    expect(item.text).toBe(question);
    expect(renderFacts(buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }))).toContain(item.id);
    const original = f.c.now();
    f.c.tick(24 * HOUR); // Tuesday cancelled. A gym workout happened instead.
    await record(f, { id: 'gym', kind: 'session', state: 'finished', name: 'Pull', events: [], pausedMs: 0, endedAt: f.c.now() });
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    await record(f, wrestle('older practice imported later', original - 4 * HOUR));
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    f.c.tick(2 * 24 * HOUR);
    await record(f, wrestle('friday', f.c.now()));
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    f.c.tick(HOUR);
    f.e.close();
    const a = await fresh(f), b = await fresh(f);
    const results = await Promise.all([takeDueCheckIn(a.e, f.c.now()), takeDueCheckIn(b.e, f.c.now())]);
    expect(results.filter(Boolean).map((r) => r!.text)).toEqual([question]);
    expect(await takeDueCheckIn(a.e, f.c.now())).toBeUndefined();
    a.e.close(); b.e.close();
  });

  it('defers without consuming the invitation when a draft or send starts while delivery is being claimed', async () => {
    const f = await fresh();
    await reply(f, 'Ask me after wrestling practice.', [makeRequest()]);
    f.c.tick(2 * HOUR);
    await record(f, wrestle('mat', f.c.now() - HOUR));
    let idle = true;
    const opening = takeDueCheckIn(f.e, f.c.now(), () => idle);
    idle = false;
    expect(await opening).toBeUndefined();
    expect(f.e.all('coachItem')[0].checkIn).toEqual({ after: 'wrestling' });
    idle = true;
    expect((await takeDueCheckIn(f.e, f.c.now(), () => idle))?.text).toBe(question);
    f.e.close();
  });

  it('keeps quiet about casual remarks, declined check-ins and an untrusted request', async () => {
    for (const text of ['Good practice, cheers', "Don't ask me how I feel after practice.", 'Should I ask me how I felt after practice?']) {
      const f = await fresh();
      await reply(f, text, [makeRequest()]);
      expect(f.e.all('coachItem'), text).toHaveLength(0);
      f.e.close();
    }
    const f = await fresh();
    await reply(f, 'Ask me after the workout', [makeRequest()], 'en', { ...newTalk(), untrusted: true });
    expect(f.e.all('coachItem')).toHaveLength(0);
    f.e.close();
  });

  it('shows a Danish invitation after the named day and event only', async () => {
    const f = await fresh();
    await reply(f, 'Spørg mig efter mit træningspas på onsdag.', [makeRequest({ after: 'workout', question: 'Hvordan føltes træningen?', eventDay: '2026-11-04' })], 'da');
    f.c.tick(24 * HOUR);
    await record(f, { id: 'early', kind: 'session', name: 'Pull', state: 'finished', events: [], pausedMs: 0, endedAt: f.c.now() });
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    f.c.tick(24 * HOUR);
    await record(f, { id: 'draft', kind: 'session', name: 'Push', state: 'active', events: [], pausedMs: 0 });
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    await record(f, { id: 'done', kind: 'session', name: 'Pull', state: 'finished', events: [], pausedMs: 0, endedAt: f.c.now() });
    expect((await takeDueCheckIn(f.e, f.c.now()))?.text).toBe('Hvordan føltes træningen?');
    f.e.close();
  });

  it('cancels the relevant invitation and allows Undo without touching unrelated coaching', async () => {
    const f = await fresh();
    await reply(f, 'Ask me after practice how lunch went.', [makeRequest()]);
    const [item] = f.e.all('coachItem');
    await reply(f, 'Cancel that check-in.', [{ how: 'do', name: 'close_check_in', itemId: item.id }]);
    expect(f.e.get<'coachItem'>(item.id)?.stage).toBe('dismissed');
    f.c.tick(4 * HOUR);
    await record(f, wrestle('practice', f.c.now() - HOUR));
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    const cancel = f.e.actions().find((a) => a.type === 'coach.close_check_in')!;
    await f.e.undo(cancel.id);
    expect((await takeDueCheckIn(f.e, f.c.now()))?.id).toBe(item.id);
    f.e.close();
  });

  it('closes the experiment when the athlete volunteers its outcome, while a different topic stays separate', async () => {
    const f = await fresh();
    await reply(f, 'Ask me after wrestling practice about lunch.', [makeRequest()]);
    const [item] = f.e.all('coachItem');
    const close = [{ how: 'do', name: 'close_check_in', itemId: item.id }] as const;
    await reply(f, 'I felt great hiking on holiday.', [...close]);
    expect(f.e.get<'coachItem'>(item.id)?.stage).toBe('accepted');
    await reply(f, 'I felt much better at practice after lunch.', [...close]);
    expect(f.e.get<'coachItem'>(item.id)?.stage).toBe('dismissed');
    f.e.close();
  });

  it('expires stale questions after travel and honors a forgotten or corrected underlying memory', async () => {
    const f = await fresh();
    await record(f, { id: 'm', kind: 'memory', text: 'early lunch', scope: 'oneOff', topic: 'life', validFrom: '2026-10-30', lastSeen: f.c.now(), origin: 'said' });
    await reply(f, 'Ask me after practice about my lunch.', [makeRequest({ memoryId: 'm' })]);
    const [item] = f.e.all('coachItem');
    expect(item.builtFrom).toHaveProperty('m');
    const edit = await f.e.commit({ type: 'edit', label: 'new lunch plan', ops: [{ op: 'update', id: 'm', set: { text: 'usual lunch' } }] });
    expect(edit.status).toBe('saved');
    f.c.tick(2 * HOUR);
    await record(f, wrestle('practice', f.c.now() - HOUR));
    expect(hasCheckInPermission(item, f.e.allRecords(), f.c.now())).toBe(false);
    expect(openCheckIns(f.e.allRecords(), f.c.now())).toEqual([]);
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    await reply(f, 'Ask me after my next training session.', [makeRequest({ after: 'workout', question: 'How did the shorter workout feel?' })]);
    f.c.tick(24 * HOUR);
    await record(f, { id: 'done', kind: 'session', name: 'Pull', state: 'finished', events: [], pausedMs: 0, endedAt: f.c.now() });
    f.c.tick(2 * 24 * HOUR);
    expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
    f.e.close();
  });

  it('an older practice logged by hand is not the one; one logged as it ended is, without a time or a length', async () => {
    const c = clock(Date.parse('2026-12-21T10:00:00+01:00')), f = await fresh({ c });
    await reply(f, 'Ask me after wrestling practice.', [makeRequest()]);
    const log = async (o: Parameters<typeof logActivity>[1]) => {
      const r = logActivity({ records: f.e.allRecords(), now: c.now(), tz: TZ }, o);
      if (!r.ok) throw new Error(r.why);
      await f.e.commit(r.action);
    };
    c.set(Date.parse('2026-12-22T18:00:00+01:00'));
    await log({ type: 'wrestling', when: { day: '2026-12-21' } }); // a day only: it may have been before the question
    expect(await takeDueCheckIn(f.e, c.now())).toBeUndefined();
    c.set(Date.parse('2026-12-23T00:40:00+01:00'));
    await log({ type: 'wrestling' });
    expect((await takeDueCheckIn(f.e, c.now()))?.text).toBe(question);
    f.e.close();
  });
});
