import { describe, expect, it } from 'vitest';
import { turnLanguage } from '../../src/coach/language';
import { apply, check, didLines } from '../../src/coach/actions';
import { newTalk, send } from '../../src/coach/send';
import { fresh, TZ } from '../engine/helpers';
import { records, at } from '../../exam/v2/people';

describe('the language of a Coach receipt', () => {
  it('respects reply requests, mixed text, and numeric follow-ups', () => {
    expect(turnLanguage('Flyt mit Pull-pas til fredag.', 'en')).toBe('da');
    expect(turnLanguage('Flyt mit Pull-pas til fredag. Reply in English.', 'da')).toBe('en');
    expect(turnLanguage('Flyt mit pas. English, please.', 'da')).toBe('en');
    expect(turnLanguage('Move my Pull to Friday. Svar på dansk.', 'en')).toBe('da');
    expect(turnLanguage('Kan du lave en plan for this week?', 'en')).toBe('da');
    expect(turnLanguage('82.5 kg', 'en', [{ role: 'person', text: 'Min vægt i dag' }])).toBe('da');
    expect(turnLanguage('8 × 82', 'da')).toBe('da');
    expect(turnLanguage('OK', 'en')).toBe('en');
    expect(turnLanguage('Thursday', 'da')).toBe('en');
  });

  it.each([
    ['Flyt mit Pull-pas til fredag.', 'da', 'flyttede Pull tor 5. nov. → fre 6. nov.', 'Fortryd'],
    ['Flyt mit Pull-pas til fredag. Reply in English.', 'en', 'moved Pull Thu 5 Nov → Fri 6 Nov', 'Undo'],
  ] as const)('shows, saves and can undo the same move for %s', async (text, lang, label, undo) => {
    const f = await fresh();
    const now = at('2026-11-03');
    const seed = records({ id: 'lifter', lang: 'en', plan: { weekly: { 4: 'Pull' } } });
    await f.e.commit({ type: 'setup', label: 'setup', ops: seed.map(record => ({ op: 'create', record })) });
    const answer = await send(f.e, newTalk(), text, {
      now, tz: TZ, lang: 'en',
      ask: async () => ({ usd: 0, ms: 1, reply: {
        say: lang === 'da' ? 'Dit Pull-pas ligger nu fredag.' : 'Your Pull session is now on Friday.',
        actions: [{ how: 'do', name: 'move_session', from: '2026-11-05', to: '2026-11-06' }],
      } }),
    });
    if (!answer.ok) throw Error(answer.error);
    expect(answer.answer.lang).toBe(lang);
    expect(answer.answer.shown.did).toHaveLength(1);
    expect(answer.answer.shown.did[0].label).toBe(label);
    expect(answer.answer.shown.text).toContain(label + ' · ' + undo);
    expect((await f.e.undo(answer.answer.shown.did[0].actionId)).status).toBe('saved');
  });

  it('rechecks Danish labels and number formatting on Apply with English settings, and falls back when language is absent', async () => {
    const f = await fresh();
    const now = at('2026-11-03');
    const opts = { now, tz: TZ };
    const seed = records({ id: 'lifter', lang: 'en' });
    await f.e.commit({ type: 'setup', label: 'setup', ops: seed.map(record => ({ op: 'create', record })) });
    const proposal = { name: 'log_weight', kg: 82.5 } as const;
    const c = check(proposal, 'proposal', { records: f.e.allRecords(), ...opts, lang: 'da' });
    if (!c.ok) throw Error(c.reason);
    expect(c.label).toBe('loggede 82,5 kg');
    expect(check(proposal, 'command', { records: f.e.allRecords(), ...opts })).toMatchObject({ label: 'logged 82.5 kg' });
    const applied = await apply(f.e, c, 'lang-apply', { ...opts, lang: 'da' });
    if (!('did' in applied)) throw Error(applied.failed);
    expect(didLines([applied.did], 'da')).toBe('Gjort i appen: loggede 82,5 kg · Fortryd');
  });
});
