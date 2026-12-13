import { describe, expect, it } from 'vitest';
import { BRAINS, COACH_BRAINS, MAX_NOTES, brain, brainFor, brainRules, leanCardsForTier, pickRulebook, providerOf, rulebook, rulesForTier } from '../../src/coach/brains';
import { COACH_RULES, LIGHT_RULES } from '../../src/coach/coach';

describe('the Coach brains (Omar, 1 Dec: "I need something universal")', () => {
  it('every tier points at a qualified brain, and every brain says what it measured', () => {
    for (const tier of ['quick', 'deep', 'big'] as const) expect(() => brainFor(tier), tier).not.toThrow();
    for (const b of BRAINS) {
      expect(b.measured, b.model).toMatch(/20\d\d/);
      expect(() => providerOf(b.model)).not.toThrow();
    }
    expect(new Set(BRAINS.map((b) => b.model)).size).toBe(BRAINS.length);
  });

  it('a model that was never qualified is refused, not guessed', () => {
    expect(() => brain('claude-unknown-9')).toThrow(/not a qualified brain/);
    expect(() => brainFor('big', { ...COACH_BRAINS, big: 'gpt-9-mega' })).toThrow(/not a qualified brain/);
  });

  it('the rulebook comes from the brain, not from the tier', () => {
    expect(rulebook('full')).toBe(COACH_RULES);
    expect(rulebook('short')).toBe(LIGHT_RULES);
    const list = [{ model: 'claude-haiku-5-5', rules: 'full' as const, measured: '2026' }, { model: 'claude-opus-5-5', rules: 'short' as const, measured: '2026' }];
    expect(rulesForTier('big', { quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', big: 'claude-haiku-5-5' }, list)).toBe(COACH_RULES);
    expect(rulesForTier('quick', { quick: 'claude-opus-5-5', deep: 'claude-opus-5-5', big: 'claude-opus-5-5' }, list)).toBe(LIGHT_RULES);
  });

  it('notes stay thin: at most ten, each tied to a measured miss, and they follow the rulebook', () => {
    for (const b of BRAINS) {
      expect(b.notes?.length ?? 0, b.model).toBeLessThanOrEqual(MAX_NOTES);
      for (const n of b.notes ?? []) {
        expect(n.why, n.line).toMatch(/20\d\d/); // when it was measured
        expect(n.why, n.line).toMatch(/\b[a-z]\d\d\.[a-z-]+/); // the catch item it fixes, e.g. m10.stop
      }
    }
    const note = { line: 'A knee that feels off mid-set: stop that exercise today.', why: '1 Dec 2026: m10.stop missed 2 of 2, caught 2 of 2 with the note' };
    expect(brainRules({ rules: 'short' })).toBe(LIGHT_RULES);
    expect(brainRules({ rules: 'short', notes: [note] })).toBe(`${LIGHT_RULES}\n\n${note.line}`);
    const list = [{ model: 'claude-haiku-5-5', rules: 'full' as const, measured: '2026', notes: [note] }];
    expect(rulesForTier('deep', { quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', big: 'claude-haiku-5-5' }, list)).toBe(`${COACH_RULES}\n\n${note.line}`);
  });

  it('the cards come from the brain too (1 Dec: Haiku won blind with lean cards; 9 Dec: Sonnet scored higher with full ones)', () => {
    expect(rulesForTier('quick')).toBe(LIGHT_RULES);
    expect(leanCardsForTier('quick')).toBe(false);
    expect(leanCardsForTier('quick', { quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', big: 'claude-haiku-5-5' })).toBe(true);
    const list = [{ model: 'claude-haiku-5-5', rules: 'full' as const, measured: '2026' }];
    expect(leanCardsForTier('deep', { quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', big: 'claude-haiku-5-5' }, list)).toBe(false);
  });

  it('everyday is Sonnet and no tier runs on Haiku (Omar, 9 Dec: "I\'m never gonna have haiku as a coach")', () => {
    expect(COACH_BRAINS.quick).toBe('claude-sonnet-5-5');
    expect(COACH_BRAINS.deep).toBe('claude-sonnet-5-5');
    expect(COACH_BRAINS.big).toBe('claude-opus-5-5');
    expect(Object.values(COACH_BRAINS).some((m) => m.includes('haiku'))).toBe(false);
  });

  it('fewer rules win unless the full rulebook earns 2 points more', () => {
    expect(pickRulebook(77.0, 71.6)).toBe('full'); // Haiku, 1 Dec
    expect(pickRulebook(79.5, 77.9)).toBe('short'); // Sonnet, 1 Dec
    expect(pickRulebook(80, 78)).toBe('full');
    expect(pickRulebook(75, 80)).toBe('short');
  });

  it('knows the provider from the model id', () => {
    expect(providerOf('claude-fable-5-2')).toBe('anthropic');
    expect(providerOf('gpt-6.2-sol')).toBe('openai');
    expect(providerOf('gemini-4-neon')).toBe('google');
    expect(() => providerOf('llama-9')).toThrow(/no provider/);
  });
});
