import { describe, expect, it } from 'vitest';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { type CoachRequest } from '../../src/coach/coach';
import { type NewRecord } from '../../src/engine/plan';
import { clock, fresh, TZ } from '../engine/helpers';

const date = (d: string) => Date.parse(d + 'T12:00:00+01:00');
const plan: NewRecord[] = [
  { id: 'pull', kind: 'routine', name: 'Pull', items: [] },
  {
    id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 2: 'pull', 4: 'pull' },
    rotation: { order: [], pointer: 0, perWeek: 0 }, activities: {}, overrides: [], cleared: [],
  },
];

// A scripted provider lets this regression assert what the real Coach reads and writes across days.
// Whether an athlete prefers the advice is a separate blind phone test.
describe('a week in the phone Coach', () => {
  it.each(['I trained at another gym Tuesday.', 'I skipped Tuesday entirely.'])(
    'carries the athlete’s own account across a reopen without inventing a workout: %s',
    async (account) => {
      const c = clock(date('2026-11-04'));
      const { idb, name, e } = await fresh({ c });
      const requests: CoachRequest[] = [];
      const ask: Ask = async (_model, req) => {
        requests.push(req);
        const move = req.turns.at(-1)?.text === 'Move Thursday Pull to Friday.';
        return {
          usd: 0, ms: 0, reply: {
            say: move ? 'Pull can go on Friday.' : 'Here is your plan.',
            actions: move ? [{ name: 'move_session', how: 'do', from: '2026-11-05', to: '2026-11-06' }] : [],
          },
        };
      };
      const options = () => ({ now: c.now(), ask, tz: TZ, lang: 'en' as const });
      const talk = newTalk();
      let savedTalk: string;
      try {
        expect((await e.commit({ type: 'plan', label: 'Weekly plan', ops: plan.map((record) => ({ op: 'create', record })) })).status).toBe('saved');
        const wed = await send(e, talk, account + ' What should I train today?', options());
        expect(wed.ok).toBe(true);
        expect(requests[0].turns.at(-1)?.text).toContain(account);
        expect(requests[0].system).toMatch(/blank date means training is unknown/i);
        expect(e.all('session')).toHaveLength(0);
        const result = await send(e, talk, 'Move Thursday Pull to Friday.', options());
        expect(result.ok && result.answer.shown.did.map((action) => action.name)).toEqual(['move_session']);
        savedTalk = JSON.stringify(talk);
      } finally {
        e.close();
      }

      c.set(date('2026-11-06'));
      const reopened = await fresh({ c, idb, name });
      try {
        const friday = await send(reopened.e, JSON.parse(savedTalk), 'What is on my plan today?', options());
        expect(friday.ok && friday.answer.sheet.training.plan.today).toBe('Pull');
        expect(requests.at(-1)?.turns.some((turn) => turn.text.includes(account))).toBe(true);
        expect(reopened.e.all('session')).toHaveLength(0);
        expect(reopened.e.all('set')).toHaveLength(0);
        expect(reopened.e.actions().filter((action) => action.type === 'coach.move_session')).toHaveLength(1);
      } finally {
        reopened.e.close();
      }
    },
  );

  it('uses a later day’s independent weigh-in when returning to a goal after its deadline', async () => {
    const c = clock(date('2026-11-06'));
    const { idb, e, name } = await fresh({ c });
    const newRecord: NewRecord = {
      id: 'goal', kind: 'memory', day: '2026-10-01', validFrom: '2026-10-01', lastSeen: date('2026-10-01'), origin: 'said',
      scope: 'standing', text: 'Reach 83 by November 5', topic: 'goal',
      goal: { metric: 'weight', target: 83, startDate: '2026-10-01', start: 88, by: '2026-11-05' },
    };
    const options = () => ({
      now: c.now(), tz: TZ, lang: 'en' as const, ask: async () => ({ reply: { say: 'Let’s look at your recorded weights.', actions: [] }, usd: 0, ms: 0 }),
    });
    try {
      await e.commit({ type: 'setup', label: 'Goal and previous weigh-in', ops: [
        { op: 'create', record: newRecord },
        { op: 'create', record: { id: 'earlier', kind: 'bodyweight', kg: 86, day: '2026-10-14', at: date('2026-10-14') } },
      ] });
      const first = await send(e, newTalk(), 'Did I reach my goal by Thursday?', options());
      expect(first.ok && first.answer.sheet.goals[0].status).toBe('cantJudge');
    } finally { e.close(); }

    c.set(date('2026-11-08'));
    const reopened = await fresh({ c, idb, name });
    try {
      // The athlete adds the previously missing, dated observation from the goal day in another screen.
      await reopened.e.commit({ type: 'weigh', label: 'Logged Thursday weigh-in', ops: [
        { op: 'create', record: { id: 'on-goal-day', kind: 'bodyweight', kg: 82.9, day: '2026-11-05', at: date('2026-11-05') } },
      ] });
      const next = await send(reopened.e, newTalk(), 'Did I reach my goal by Thursday?', options());
      expect(next.ok && next.answer.sheet.goals[0].status).toBe('reached');
      expect(reopened.e.all('bodyweight')).toHaveLength(2);
    } finally { reopened.e.close(); }
  });
});
