import { describe, expect, it } from 'vitest';
import { plainDates, turnLanguage } from '../../src/coach/language';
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
    // what he counts in says it, when no everyday word does (OnePlus, 31 Dec); a food's name alone goes on as before
    const english = [{ role: 'person' as const, text: 'I ate the bread' }];
    expect(turnLanguage('2 skiver rugbrod', 'en', english)).toBe('da');
    expect(turnLanguage('2 slices rugbrød', 'da')).toBe('en');
    expect(turnLanguage('200 g skyr', 'en', english)).toBe('en');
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

describe('dates as a person says them', () => {
  it('turns the raw dates of the facts into days', () => {
    const en = (s: string) => plainDates(s, '2026-12-17', 'en'), da = (s: string) => plainDates(s, '2026-12-17', 'da');
    expect(en('The match is on Saturday 2026-12-19.')).toBe('The match is on Saturday.');
    expect(en('Your last deadlift was 2026-11-06.')).toBe('Your last deadlift was Friday 6 November.');
    expect(en('Pull is on 2026-12-18, push was on Wednesday 2026-12-16.')).toBe('Pull is tomorrow, push was yesterday.');
    expect(en('Wrestling today (2026-12-17) and Friday (2026-12-25).')).toBe('Wrestling today and Friday 25 December.');
    expect(en('(since 2026-12-01) and your best (2026-12-12)')).toBe('(since Tuesday 1 December) and your best (Saturday)');
    expect(da('Kampen er lørdag den 2026-12-19, og du løb den 2026-12-01.')).toBe('Kampen er lørdag, og du løb tirsdag 1. december.');
    expect(en('100 kg x 5 by 2027-02-01, id 2026-12-17-x, 2026-13-40')).toBe('100 kg x 5 by Monday 1 February, id 2026-12-17-x, 2026-13-40');
  });
});
