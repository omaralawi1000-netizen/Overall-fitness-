import { describe, expect, it } from 'vitest';
import { LEAN_PLAYBOOK_HEAD, PLAYBOOK_HEAD, pickPlaybooks, renderPlaybooks } from '../../src/coach/playbooks';
import { coachRequest } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';

// The lean cards (an exam arm, 1 Dec 2026): the stop signs and the example stay, the cover lists go.
describe('lean cards', () => {
  const [card] = pickPlaybooks('I want to quit, no results');
  it('keep the stop signs and the example, without the cover list', () => {
    const lean = renderPlaybooks([card], { lean: true });
    expect(lean).not.toContain('Cover:');
    expect(lean).toContain('Stop signs:');
    expect(lean).toContain(`Example reply: ${card.example}`);
    expect(renderPlaybooks([card])).toContain('Cover:');
  });
  it('reach the prompt with their own head only when asked for', () => {
    const sheet = buildFacts([], { today: '2026-11-22', now: Date.parse('2026-11-22T10:00:00Z'), tz: 'Europe/Copenhagen', dayStart: 4, lang: 'en' } as never);
    const convo = [{ role: 'person' as const, text: 'I want to quit, no results' }];
    expect(coachRequest(sheet, convo).system).toContain(PLAYBOOK_HEAD);
    const lean = coachRequest(sheet, convo, { leanCards: true }).system;
    expect(lean).toContain(LEAN_PLAYBOOK_HEAD);
    expect(lean).not.toContain('Cover:');
  });
});
