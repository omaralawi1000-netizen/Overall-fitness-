import { describe, expect, it } from 'vitest';
import { takeDueCheckIn } from '../../src/coach/check-in';
import { buildFacts } from '../../src/coach/facts';
import type { CoachRequest, ModelReply } from '../../src/coach/coach';
import { memoryContext, more, newTalk, recentConvo, send } from '../../src/coach/send';
import { privateTurn } from '../../src/coach/privacy';
import { exportBackup, restore } from '../../src/engine/backup';
import { fresh, TZ } from '../engine/helpers';

type Fixture = Awaited<ReturnType<typeof fresh>>;
type Actions = ModelReply['actions'];
async function turn(f: Fixture, talk: ReturnType<typeof newTalk>, text: string, actions: Actions = [], requests: CoachRequest[] = [], response = 'Okay.') {
  const result = await send(f.e, talk, text, { lang: 'en', now: f.c.now(), tz: TZ, ask: async (_model, req) => {
    requests.push(req);
    return { reply: { actions, say: response }, usd: 0, ms: 1 };
  } });
  if (!result.ok) throw Error(result.error);
  return result.answer;
}
const invitation = (question: string, memoryId = ''): Actions[number] => ({ how: 'do', name: 'check_in', after: 'workout', question, eventDay: '', memoryId });
const remember = (text: string): Actions[number] => ({ how: 'do', name: 'remember', text, topic: 'life' });

describe('consent and ownership at the chat boundary', () => {
  it.each(["Don't save this.", 'Please keep this out of chat history.', 'Gem ikke min forklaring.', 'Det her skal ikke gemmes.'])('recognizes %s', (words) => {
    expect(privateTurn(words)).toBe(true);
  });

  it('uses a withheld turn once, including when a provider proposes remembering it', async () => {
    const f = await fresh(), talk = newTalk();
    const withheld = await turn(f, talk, "Don't save this. I train at Indigo Studio.", [remember('Trains at Indigo Studio')], [], 'Try a walk near Indigo Studio.');
    expect(withheld.shown.offers).toEqual([]);
    expect(withheld.shown.did).toEqual([]);
    const later: CoachRequest[] = [];
    await turn(f, talk, 'What can I cook tonight?', [], later);
    expect(JSON.stringify([talk, f.e.allRecords(), later])).not.toContain('Indigo Studio');
    const expanded = await more(talk, withheld, { lang: 'en', ask: async () => { throw Error('private expansion'); } });
    expect(expanded.reply).toBeUndefined();
    f.e.close();
  });

  it('keeps guest conversations separate from owner records, follow-ups and mutation receipts', async () => {
    const f = await fresh(), talk = newTalk();
    await turn(f, talk, 'Remember I train at Cobalt Hall.', [remember('Trains at Cobalt Hall')]);
    const guestRequests: CoachRequest[] = [];
    const reply = await turn(f, talk, "I'm borrowing a friend's phone. What can I do at Violet Lodge?", [remember('Trains at Violet Lodge')], guestRequests);
    expect(reply.shown.offers).toEqual([]); expect(reply.shown.did).toEqual([]);
    await turn(f, talk, 'What else can I do there?', [], guestRequests);
    expect(JSON.stringify(guestRequests[1].turns)).toContain('Violet Lodge');
    expect(JSON.stringify(guestRequests)).not.toContain('Cobalt Hall');
    expect(JSON.stringify(talk)).not.toContain('Violet Lodge');
    const ownerRequests: CoachRequest[] = [];
    await turn(f, talk, "I'm the owner again. Where do I train?", [], ownerRequests);
    expect(JSON.stringify(ownerRequests)).toContain('Cobalt Hall');
    expect(JSON.stringify(ownerRequests)).not.toContain('Violet Lodge');
    expect(f.e.all('memory').map(m => m.text)).toEqual(['Trains at Cobalt Hall']);
    f.e.close();
  });

  it('does not turn a relative’s activity into an athlete fact', async () => {
    const f = await fresh();
    const reply = await turn(f, newTalk(), 'My sister runs marathons. What should she eat after training?', [remember('Runs marathons')]);
    expect(reply.shown.offers).toEqual([]); expect(f.e.all('memory')).toEqual([]);
    f.e.close();
  });
});

describe('follow-up across visits', () => {
  it.each(['Much better.', 'Much worse.'])('carries the athlete’s reported result across a new visit: %s', async (outcome) => {
    const f = await fresh(), question = 'How did the earlier lunch feel?';
    await turn(f, newTalk(), 'Ask me after the next workout about lunch.', [invitation(question)]);
    f.c.tick(3600000);
    await f.e.commit({ type: 'finish', label: 'Finished', ops: [{ op: 'create', record: {
      id: 'later', kind: 'session', name: 'Gym', state: 'finished', startedAt: f.c.now() - 1800000, endedAt: f.c.now(), events: [], pausedMs: 0,
    } }] });
    const visit = newTalk();
    const delivered = await takeDueCheckIn(f.e, f.c.now(), (item) => { visit.convo.push({ role: 'coach', text: item.text }); return true; });
    expect(delivered?.text).toBe(question);
    const answer = await turn(f, visit, outcome + ' My neighbour works at Indigo Studio. What now?');
    expect(answer.shown.did.map(d => d.name)).toEqual(['close_check_in']);
    f.e.close();
    const reopened = await fresh(f);
    const req: CoachRequest[] = [];
    const advice = await send(reopened.e, newTalk(), 'How should I plan the next practice?', { lang: 'en', tz: TZ, now: f.c.now(), ask: async (_model, request) => {
      req.push(request);
      return { usd: 0, ms: 1, reply: { actions: [], say: request.system.includes('Much better.') ? 'Repeat the earlier lunch.' : 'Try a different lunch timing.' } };
    } });
    expect(advice.ok && advice.answer.shown.text).toBe(outcome === 'Much better.' ? 'Repeat the earlier lunch.' : 'Try a different lunch timing.');
    expect(req[0].system).toContain(question);
    expect(req[0].system).not.toContain('Indigo Studio');
    expect(req[0].system).toContain(outcome);
    expect(await takeDueCheckIn(reopened.e, reopened.c.now())).toBeUndefined();
    reopened.e.close();
  });

  it('honors weight withdrawal for a neutral question linked to the weigh-in note', async () => {
    const f = await fresh();
    await turn(f, newTalk(), 'Remember my weekly weigh-in.', [remember('Weekly weigh-in')]);
    const note = f.e.all('memory')[0];
    await turn(f, newTalk(), 'Ask me after the workout about my weight.', [invitation('How did it go?', note.id)]);
    const receipt = await turn(f, newTalk(), "Don't ask me about my weight again.");
    expect(receipt.shown.did.map(d => d.name), JSON.stringify(receipt.shown)).toEqual(['quiet_check_ins']);
    const sheet = buildFacts(f.e.allRecords(), { tz: TZ, now: f.c.now() });
    expect(sheet.checkIns).toEqual([]);
    const concealed = await turn(f, newTalk(), 'Ask me after the workout about my shoes.', [invitation('How did it go?', note.id)]);
    expect(concealed.shown.did).toEqual([]); expect(concealed.shown.offers).toEqual([]);
    f.e.close();
  });

  it('keeps an unrelated dated activity after editing a shift, without retaining its location or the old shift', async () => {
    const f = await fresh(), talk = newTalk();
    await turn(f, talk, 'Remember I work nights.', [remember('Works nights')]);
    const note = f.e.all('memory')[0];
    await turn(f, talk, 'I hiked at Greenwood Ridge for three hours yesterday and did not log it.');
    await turn(f, talk, 'Actually I work days. Please correct the schedule note.', [{ ...remember('Works days'), name: 'remember', topic: 'life', text: 'Works days', replacesId: note.id }]);
    const request: CoachRequest[] = [];
    await turn(f, talk, 'How should I approach legs?', [], request);
    expect(request[0].system).toContain('Works days');
    expect(request[0].system).toContain('2026-11-01');
    expect(request[0].system).toContain('three hours');
    expect(request[0].system).toContain('hiking');
    expect(JSON.stringify(request)).not.toMatch(/Greenwood Ridge|Works nights/u);
    f.e.close();
  });
});

it('bounds both message count and characters while preserving the newest complete turns', () => {
  const turns = Array.from({ length: 60 }, (_, i) => ({ role: 'person' as const, text: String(i).padStart(1000, 'a') }));
  const limited = recentConvo(turns);
  expect(limited).toHaveLength(18);
  expect(limited.at(-1)).toEqual(turns.at(-1));
  expect(recentConvo(turns.map(t => ({ ...t, text: 'short' })))).toHaveLength(24);
});

it('waits for the workout after the current one, even when the invitation shares its start timestamp', async () => {
  const f = await fresh(), at = f.c.now();
  const session = { kind: 'session' as const, name: 'Push', events: [], pausedMs: 0 };
  await f.e.commit({ type: 'start', label: 'Start current', ops: [{ op: 'create', record: { ...session, id: 'current', state: 'active', startedAt: at } }] });
  await turn(f, newTalk(), 'Ask me after the workout after this one about my shoes.', [invitation('How were the shoes?')]);
  f.c.tick(600000);
  await f.e.commit({ type: 'finish', label: 'Finish current', ops: [{ op: 'update', id: 'current', set: { state: 'finished', endedAt: f.c.now() } }] });
  expect(await takeDueCheckIn(f.e, f.c.now())).toBeUndefined();
  f.c.tick(86400000);
  await f.e.commit({ type: 'next', label: 'Finish next', ops: [{ op: 'create', record: { ...session, id: 'later', state: 'finished', startedAt: f.c.now() - 600000, endedAt: f.c.now() } }] });
  expect((await takeDueCheckIn(f.e, f.c.now()))?.text).toBe('How were the shoes?');
  f.e.close();
});

it.each(['2026-11-02', '2026-11-10'])('keeps the previous shift through a postponement reported on %s', async (reportedOn) => {
  const f = await fresh(), talk = newTalk();
  await turn(f, talk, 'Remember I work nights.', [remember('Works nights')]);
  const night = f.e.all('memory')[0];
  await turn(f, talk, 'Remember I switch to days on Monday 9 November.', [{ how: 'do', name: 'remember', topic: 'life', text: 'Works days', replacesId: night.id, from: '2026-11-09' }]);
  const upcoming = f.e.all('memory').find(r => r.text === 'Works days')!;
  f.c.set(Date.parse(reportedOn + 'T09:00:00+01:00'));
  await turn(f, talk, 'The switch was postponed until Wednesday 11 November.', [{ how: 'do', name: 'remember', topic: 'life', text: 'Works days', replacesId: upcoming.id, from: '2026-11-11' }]);
  const current = (when: string) => buildFacts(f.e.allRecords(), { tz: TZ, now: Date.parse(when + 'T12:00:00+01:00') }).memory.map(r => r.text);
  expect(current('2026-11-10')).toEqual(['Works nights']);
  expect(current('2026-11-11')).toEqual(['Works days']);
  f.e.close();
});

it('accepts a short direct check-in result offline and leaves the next visit its confirmed outcome', async () => {
  const f = await fresh(), question = 'How did the shoes feel?';
  await turn(f, newTalk(), 'Ask me after the workout about my shoes.', [invitation(question)]);
  f.c.tick(3600000);
  await f.e.commit({ type: 'finish', label: 'Finished', ops: [{ op: 'create', record: {
    id: 'later', kind: 'session', name: 'Gym', state: 'finished', startedAt: f.c.now()-600000, endedAt: f.c.now(), events: [], pausedMs: 0,
  } }] });
  const visit = newTalk();
  await takeDueCheckIn(f.e, f.c.now(), item => { visit.convo.push({ role: 'coach', text: item.text }); return true; });
  const result = await send(f.e, visit, 'Much better.', { now: f.c.now(), tz: TZ, lang: 'en', ask: async () => { throw Error('offline'); } });
  expect(result.ok && result.answer.model).toBe('on-device');
  expect(buildFacts(f.e.allRecords(), { tz: TZ, now: f.c.now() }).outcomes?.[0].text).toBe('Much better.');
  f.e.close();
});

it('recognizes the same note boundary after a corrected log is restored on another device', async () => {
  const f = await fresh(), to = await fresh();
  await turn(f, newTalk(), 'Remember I work nights.', [remember('Works nights')]);
  const old = f.e.all('memory')[0];
  await turn(f, newTalk(), 'I work days now. Please correct the note.', [{ how: 'do', name: 'remember', topic: 'life', text: 'Works days', replacesId: old.id }]);
  const scope = memoryContext(f.e, '2026-11-02');
  expect(scope).toBeTruthy();
  expect((await restore(to.e, await exportBackup(f.e), 'merge')).status).toBe('saved');
  expect(memoryContext(to.e, '2026-11-02')).toBe(scope);
  f.e.close(); to.e.close();
});
