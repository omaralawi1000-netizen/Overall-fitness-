import { describe, expect, it } from 'vitest';
import { apply, check, readProposal, type Proposal } from '../../src/coach/actions';
import type { CoachRequest, ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { more, newTalk, send, type Ask, type Talk } from '../../src/coach/send';
import { fresh, TZ } from '../engine/helpers';

type Person = Awaited<ReturnType<typeof fresh>>;
const context = (f: Person) => ({ records: f.e.allRecords(), now: f.c.now(), tz: TZ });
async function save(f: Person, p: Proposal, id: string) {
  const c = check(p, 'command', context(f));
  if (!c.ok) throw new Error(c.reason);
  const result = await apply(f.e, c, id, context(f));
  if ('failed' in result) throw new Error(result.failed);
}
function provider(say: string, actions: ModelReply['actions'] = []) {
  const calls: CoachRequest[] = [];
  const ask: Ask = async (_model, request) => {
    calls.push(request);
    return { reply: { say, actions }, usd: 0, ms: 1 };
  };
  return { calls, ask };
}
const turn = (f: Person, talk: Talk, text: string, ask: Ask) => send(f.e, talk, text, { ...context(f), lang: 'en', ask });

describe('changing what the Coach remembers', () => {
  it('keeps questions about an old note and another person’s meals out of personal memory', async () => {
    const f = await fresh();
    const wrongNote: ModelReply['actions'] = [{ how: 'do', name: 'remember', text: 'Vegetarian', topic: 'preference' }];
    for (const text of ['My partner is vegetarian. Any dinner ideas?', 'What do you remember about my diet?', "Don’t save a note about this."]) {
      const r = await turn(f, newTalk(), text, provider('I saved your preference.', wrongNote).ask);
      expect(r.ok && r.answer.shown.did, text).toEqual([]);
      expect(r.ok && r.answer.shown.offers, text).toEqual([]);
      expect(r.ok && r.answer.shown.text, text).not.toContain('I saved your preference.');
    }
    expect(f.e.all('memory')).toEqual([]);
    f.e.close();
  });

  it('a stale preview cannot erase a new version of its note', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'Late on Mondays', topic: 'life' }, 'schedule');
    const id = f.e.all('memory')[0].id;
    const talk = newTalk();
    const offered = provider('Shall I remove the old note?', [{ how: 'offer', name: 'forget', memoryId: id }]);
    const r = await turn(f, talk, 'What can we do about my old schedule?', offered.ask);
    if (!r.ok) throw new Error(r.error);
    const offer = r.answer.shown.offers[0];
    expect(offer.memoryRev).toBe(1);
    await save(f, { name: 'remember', text: 'Late on Fridays', topic: 'life', replacesId: id }, 'changed');
    const rechecked = check(offer.proposal, 'command', context(f));
    if (!rechecked.ok) throw new Error(rechecked.reason);
    expect(await apply(f.e, rechecked, offer.id, context(f), offer)).toMatchObject({ failed: 'the note changed' });
    expect(f.e.all('memory')[0].text).toBe('Late on Fridays');
    f.e.close();
  });

  it('updates one identified note in place, keeps unrelated cards and can undo the correction', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'On night shifts', topic: 'life' }, 'night');
    await save(f, { name: 'remember', text: 'Likes Friday runs', topic: 'preference' }, 'runs');
    const id = f.e.all('memory').find((m) => m.topic === 'life')!.id;
    const talk = newTalk();
    talk.convo.push({ role: 'person', text: 'Training after the night shift' });
    const reply = provider('I updated your schedule.', [{ how: 'do', name: 'remember', replacesId: id, text: 'On day shifts', topic: 'life' }]);
    const r = await turn(f, talk, 'Actually I work days now. Remember that correction.', reply.ask);
    expect(r.ok && r.answer.shown.did).toHaveLength(1);
    if (!r.ok) throw new Error(r.error);
    expect(f.e.all('memory')).toHaveLength(2);
    expect(f.e.get<'memory'>(id)).toMatchObject({ text: 'On day shifts', was: [{ text: 'On night shifts' }] });
    const next = provider('Friday works.');
    await turn(f, talk, 'What about Friday?', next.ask);
    const input = JSON.stringify(next.calls[0]);
    expect(input).toContain('On day shifts');
    expect(input).toContain('Likes Friday runs');
    expect(input).not.toContain('On night shifts');
    expect(input).not.toContain('Training after the night shift');
    await f.e.undo(r.answer.shown.did[0].actionId);
    expect(f.e.get<'memory'>(id)?.text).toBe('On night shifts');
    f.e.close();
  });

  it('expires a one-off at the end of the user’s local day and keeps a standing note', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'Trains at North Gym', topic: 'life' }, 'home');
    await save(f, { name: 'remember', text: 'Hotel gym through Friday', topic: 'life', until: '2026-11-06' }, 'trip');
    const talk = newTalk();
    await turn(f, talk, 'This week I use the Palm suite.', provider('Got it.').ask);
    f.c.set(Date.parse('2026-11-06T22:30:00Z'));
    expect(buildFacts(f.e.allRecords(), context(f)).memory.map((m) => m.text)).toContain('Hotel gym through Friday');
    f.c.set(Date.parse('2026-11-06T23:30:00Z'));
    const sheet = buildFacts(f.e.allRecords(), context(f));
    expect(sheet.memory.map((m) => m.text)).toEqual(['Trains at North Gym']);
    expect(sheet.ended[0].text).toBe('Hotel gym through Friday');
    const next = provider('You are back at North Gym.');
    await turn(f, talk, 'Where did I say I usually train?', next.ask);
    expect(JSON.stringify(next.calls)).not.toContain('Palm suite');
    expect(readProposal({ name: 'remember', text: 'Away', topic: 'life', until: '2026-02-31' })).toHaveProperty('error');
    f.e.close();
  });

  it('switches standing shifts on their effective day and undoes both halves of a scheduled correction', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'On night shifts', topic: 'life' }, 'night');
    const id = f.e.all('memory')[0].id;
    await save(f, { name: 'remember', replacesId: id, text: 'On day shifts', topic: 'life', from: '2026-11-09' }, 'new-shift');
    const active = () => buildFacts(f.e.allRecords(), context(f)).memory.map((m) => m.text);
    expect(active()).toEqual(['On night shifts']);
    f.c.set(Date.parse('2026-11-09T08:00:00+01:00'));
    expect(active()).toEqual(['On day shifts']);
    expect((await f.e.undo('new-shift')).status).toBe('saved');
    expect(active()).toEqual(['On night shifts']);
    f.e.close();
  });

  it('a single evening exception never destroys a standing preference even if the model supplies its id', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'Mornings work best', topic: 'preference' }, 'early');
    const id = f.e.all('memory')[0].id;
    await save(f, { name: 'remember', replacesId: id, text: 'Tonight only, train after dinner', until: '2026-11-02', topic: 'preference' }, 'tonight');
    f.c.tick(86_400_000);
    expect(buildFacts(f.e.allRecords(), context(f)).memory.map((m) => m.text)).toEqual(['Mornings work best']);
    f.e.close();
  });

  it('does not send a forgotten card or a paraphrase through More, a saved chat, or a stale chat from before deletion', async () => {
    const f = await fresh();
    await save(f, { name: 'remember', text: 'Avoids the Amber room', topic: 'preference' }, 'room');
    await save(f, { name: 'remember', text: 'Prefers short runs', topic: 'preference' }, 'other');
    const id = f.e.all('memory').find((m) => m.text.includes('Amber'))!.id;
    const talk = newTalk();
    await turn(f, talk, 'I avoid the studio with orange walls.', provider('Understood.').ask);
    const stale = JSON.stringify(talk);
    const forget = provider('I removed the note.', [{ how: 'do', name: 'forget', memoryId: id }]);
    const r = await turn(f, talk, 'Forget the Amber room note.', forget.ask);
    expect(r.ok && r.answer.shown.did).toHaveLength(1);
    if (!r.ok) throw new Error(r.error);
    const never = provider('Should never run.');
    expect((await more(talk, r.answer, { ask: never.ask, lang: 'en' })).error).toBeTruthy();
    expect(never.calls).toHaveLength(0);
    const saved = JSON.stringify(talk);
    f.e.close();
    const reopened = await fresh(f);
    for (const raw of [saved, stale]) {
      const after = provider('Your short runs are still in your notes.');
      await turn(reopened, JSON.parse(raw) as Talk, 'What do you know about me?', after.ask);
      const sent = JSON.stringify(after.calls);
      expect(sent).toContain('Prefers short runs');
      expect(sent).not.toContain('Amber room');
      expect(sent).not.toContain('orange walls');
    }
    reopened.e.close();
  });
});

describe('already-ended memory periods', () => {
  const suggested = { how: 'do', name: 'remember', topic: 'life', text: 'Travelling', until: '2026-11-01' } as const;

  it('asks for a correct end date without creating a current note or trusting a provider’s historical flag', async () => {
    const f = await fresh();
    const result = await turn(f, newTalk(), 'Remember that I am travelling this week.', provider('I remembered that.', [{ ...suggested, historical: true }]).ask);
    expect(result.ok && result.answer.shown.text).toContain('The end date 2026-11-01 has passed. What date');
    expect(result.ok && result.answer.shown.did).toEqual([]);
    expect(result.ok && result.answer.shown.offers).toEqual([]);
    expect(f.e.all('memory')).toEqual([]);
    f.e.close();
  });

  it('labels an expressly requested past period with its dates and keeps it out of current notes', async () => {
    const f = await fresh(), words = 'Remember that I was travelling from October 30 until November 1 as a historical note.';
    const reply = provider('Saved.', [{ ...suggested, from: '2026-10-30' }]);
    const result = await turn(f, newTalk(), words, reply.ask);
    expect(result.ok && result.answer.shown.did[0]?.label).toContain('historical note (2026-10-30–2026-11-01)');
    const facts = buildFacts(f.e.allRecords(), context(f));
    expect(facts.memory).toEqual([]);
    expect(facts.ended.map(m => m.text)).toContain('Travelling');
    await turn(f, newTalk(), words, reply.ask);
    expect(f.e.all('memory')).toHaveLength(1);
    f.e.close();
  });

  it('respects the athlete’s local day boundary and rechecks an ordinary earlier offer on Apply', async () => {
    const f = await fresh();
    await f.e.commit({ type: 'setup', label: 'Day starts at four', ops: [{ op: 'create', record: {
      id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 90, targets: {},
    } }] });
    f.c.set(Date.parse('2026-11-02T03:59:59+01:00'));
    const checked = check(suggested, 'proposal', context(f));
    expect(checked.ok).toBe(true);
    if (!checked.ok) throw Error(checked.reason);
    f.c.tick(1000);
    expect(await apply(f.e, checked, 'late-apply', context(f))).toHaveProperty('failed', 'expired memory: 2026-11-01');
    expect(f.e.all('memory')).toEqual([]);
    expect(check({ ...suggested, until: '2026-11-02' }, 'command', context(f)).ok).toBe(true);
    expect(check({ ...suggested, from: '2026-11-03', until: '2026-11-05' }, 'command', context(f)).ok).toBe(true);
    f.e.close();
  });
});
