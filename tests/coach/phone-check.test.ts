// The Coach check the phone's Lab runs on launch (src/coach/selfCheck.ts): it must pass on a working Coach and fail
// when the Coach can't act, or it proves nothing.
import { describe, expect, it } from 'vitest';
import { coachCheck } from '../../src/coach/selfCheck';
import { fresh } from '../engine/helpers';

describe('the phone Coach check', () => {
  it('passes on a fresh database with no settings, like the phone\'s throwaway file', async () => {
    const f = await fresh();
    const r = await coachCheck(async () => f.e);
    expect(r.lines.join('\n')).not.toMatch(/✗/);
    expect(r.ok).toBe(true);
    expect(f.e.all('water')).toHaveLength(0); // the undo took it back
    f.e.close();
  });

  it('fails when the database cannot open, and says why', async () => {
    const r = await coachCheck(async () => { throw new Error('disk gone'); });
    expect(r).toEqual({ ok: false, lines: ['✗ Coach: disk gone'] });
  });

  it('fails when the action never lands', async () => {
    const f = await fresh();
    // a database that refuses every write: the answer comes, the water does not
    f.e.commit = async () => ({ status: 'failed' }) as Awaited<ReturnType<typeof f.e.commit>>;
    const r = await coachCheck(async () => f.e);
    expect(r.ok).toBe(false);
    expect(r.lines.some((l) => l.startsWith('✗ Coach logs water'))).toBe(true);
    f.e.close();
  });
});

describe('the phone Coach preview (made-up answers)', () => {
  it('shows a plain answer, a change with Undo, an offer to apply and an error, through the real conversation code', async () => {
    const { coachChat } = await import('../../src/coach/chat');
    const { demoAsk } = await import('../../src/coach/selfCheck');
    const f = await fresh();
    const map = new Map<string, string>();
    const chat = coachChat({ engine: () => f.e, kept: { get: (k, d) => (map.has(k) ? JSON.parse(map.get(k)!) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }, ask: demoAsk(0), lang: () => 'en', tz: () => 'Europe/Copenhagen' });
    const ask = async (x: string) => { chat.mine(x); return chat.answer(x); };
    const plain = await ask('How is my training going?');
    expect(plain.ok && plain.msg.a?.sources).toEqual(['Getting stronger, building and keeping muscle', 'Protein']);
    const water = await ask('log 500 ml water');
    expect(water.ok && water.msg.a?.did).toHaveLength(1);
    expect(f.e.all('water').map((w) => w.ml)).toEqual([500]);
    const offer = await ask('should my protein go up?');
    expect(offer.ok && offer.msg.a?.offer?.proposal).toMatchObject({ name: 'set_target', key: 'protein', value: 170 });
    expect(await ask('make it fail')).toMatchObject({ ok: false });
    f.e.close();
  });
});
