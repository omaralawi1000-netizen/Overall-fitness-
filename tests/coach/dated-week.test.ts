import { describe, expect, it } from 'vitest';
import { apply, check, readProposal, type Proposal } from '../../src/coach/actions';
import { finishTurn } from '../../src/coach/coach';
import { buildFacts, renderFacts } from '../../src/coach/facts';
import { asksFor } from '../../src/coach/untrusted';
import { fresh, TZ } from '../engine/helpers';

describe('changes within a training week', () => {
  it('can plan for a trip before it starts and returns to home equipment after it ends', async () => {
    const { e, c } = await fresh();
    const context = () => ({ records: e.allRecords(), now: c.now(), tz: TZ });
    const facts = () => buildFacts(e.allRecords(), context());
    const note: Proposal = { name: 'remember', text: 'Hotel gym has dumbbells only', topic: 'life', from: '2026-11-05', until: '2026-11-07' };
    const checked = check(note, 'command', context());
    if (!checked.ok) throw new Error(checked.reason);
    expect(await apply(e, checked, 'trip', context())).toHaveProperty('did');
    expect(facts().memory).toEqual([]);
    expect(renderFacts(facts())).toMatch(/UPCOMING[^\n]*\n[^\n]*Hotel gym[^\n]*2026-11-05 through 2026-11-07/);
    c.set(Date.parse('2026-11-05T12:00:00Z'));
    expect(facts().memory).toEqual([expect.objectContaining({ text: note.text })]);
    c.set(Date.parse('2026-11-08T12:00:00Z'));
    expect(facts().memory).toEqual([]);
    expect(facts().ended[0].text).toBe(note.text);
    expect(readProposal({ ...note, from: 'next sometime' })).toHaveProperty('error');
    expect(check({ ...note, from: '2026-11-09' }, 'command', context()).ok).toBe(false);
  });

  it('keeps the advice in a reply when its suggested calendar write never happened', async () => {
    const { e, c } = await fresh();
    const context = { personText: 'Move my Pull day to Friday.', untrusted: false, now: c.now(), tz: TZ, lang: 'en' as const };
    const result = await finishTurn(e, { say: 'Keep Wednesday free for practice. I moved Pull to Friday.', actions: [] },
      { ...context, sheet: buildFacts([], context) });
    expect(result.did).toEqual([]);
    expect(result.text).toContain('Keep Wednesday free');
    expect(result.text).toContain("haven't saved a change");
    expect(result.text).not.toContain('moved Pull');
  });

  it('distinguishes a separate command from an action inside an advice question', () => {
    expect(asksFor('log_water', 'Would a banana help, and log 500 ml water.')).toBe(true);
    expect(asksFor('log_water', 'Should I drink and log 500 ml of water?')).toBe(false);
  });

  it('only confirms a lunch entry after a write, including replies with typographic apostrophes', async () => {
    const { e, c } = await fresh();
    const context = { personText: 'I started my workout. What happened to my lunch entry?', untrusted: false, now: c.now(), tz: TZ, lang: 'en' as const };
    const reply = { say: 'I’ve logged one tuna sandwich now. Your workout is still active.' };
    const ctx = { ...context, sheet: buildFacts([], context) };
    const offer = await finishTurn(e, { ...reply, actions: [{ how: 'do', name: 'log_food', food: 'tuna sandwich', amount: 1, unit: 'piece', kcal: 350, protein: 22 }] }, ctx);
    expect(offer.offers).toHaveLength(1);
    expect(offer.text).toContain('Tap the button');
    const unverified = await finishTurn(e, { ...reply, actions: [] }, ctx);
    expect(unverified.text).toContain("haven't saved a change");
    for (const shown of [offer, unverified]) {
      expect(shown.did).toHaveLength(0);
      expect(shown.text).toContain('Your workout is still active.');
      expect(shown.text).not.toContain('logged one tuna sandwich');
    }
    expect(e.all('food')).toHaveLength(0);
  });

  it('checks a past-tense status reply against the previous receipt and respects a later Undo', async () => {
    const { e, c } = await fresh();
    const ctx = { personText: 'Log 250 ml water', untrusted: false, now: c.now(), tz: TZ, lang: 'en' as const };
    const saved = await finishTurn(e, { say: 'Logged it.', actions: [{ name: 'log_water', how: 'do', ml: 250 }] }, { ...ctx, sheet: buildFacts([], ctx) });
    const status = () => finishTurn(e, { say: 'I logged 500 ml.', actions: [] }, {
      ...ctx, personText: 'What happened to the drink?', lastDid: ['log_water'], sheet: buildFacts(e.allRecords(), ctx),
    });
    expect((await status()).text).toBe('Previously saved: logged 250 ml water.');
    await e.undo(saved.did[0].actionId);
    expect((await status()).text).toBe("I haven't saved a change.");
  });
});
