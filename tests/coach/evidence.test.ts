import { describe, expect, it } from 'vitest';
import { EVIDENCE, EVIDENCE_HEAD, MAX_EVIDENCE, pickEvidence, pickEvidenceForConversation, renderEvidence } from '../../src/coach/evidence';
import { coachRequest, evidenceFor, type CoachTurn } from '../../src/coach/coach';
import { systemBlocks } from '../../src/coach/claude-web';
import { buildFacts } from '../../src/coach/facts';


const ids = (text: string) => pickEvidence(text).map((e) => e.id);
const person = (text: string): CoachTurn => ({ role: 'person', text });
const coach = (text: string): CoachTurn => ({ role: 'coach', text });

describe('evidence base (draft, off by default)', () => {
  it('every entry has a unique id, a claim, a strength, sources with a link and a year, and a checked date', () => {
    expect(new Set(EVIDENCE.map((e) => e.id)).size).toBe(EVIDENCE.length);
    for (const e of EVIDENCE) {
      expect(e.claim.length, e.id).toBeGreaterThan(0);
      expect(e.claim.length, e.id).toBeLessThanOrEqual(3);
      expect(['strong', 'moderate', 'limited'], e.id).toContain(e.strength);
      expect(e.refs.length, e.id).toBeGreaterThan(0);
      for (const r of e.refs) {
        expect(r.url, e.id).toMatch(/^https:\/\//);
        expect(r.year, e.id).toBeGreaterThan(1990);
        expect(r.year, e.id).toBeLessThanOrEqual(Number(e.checked.slice(0, 4)));
      }
      expect(e.checked, e.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('a limited entry always says what is disputed or unknown', () => {
    for (const e of EVIDENCE.filter((x) => x.strength === 'limited')) expect(e.disagree, e.id).toBeTruthy();
  });

  it('stays short: two entries are a small add on top of the facts', () => {
    for (const e of EVIDENCE) expect(renderEvidence([e]).length, e.id).toBeLessThan(1400);
  });

  it('adds no safety rules or teen rules (Omar, 1 Dec)', () => {
    const all = renderEvidence(EVIDENCE);
    expect(all).not.toMatch(/\bunder[ -]18\b|\bteens?\b|\bteenagers?\b|\bparents?\b/i);
    expect(all).not.toMatch(/see a doctor|consult (?:a|your) (?:doctor|physician)/i);
  });

  it('picks the right entry from what people say, in English and Danish', () => {
    expect(ids('how many sets a week for chest?')).toContain('volume');
    expect(ids('Hvor mange sæt om ugen til bryst?')).toContain('volume');
    expect(ids('do I need to train to failure?')).toContain('failure');
    expect(ids('my bench has been stuck for a month')).toContain('stalled');
    expect(ids('min bænk står stille')).toContain('stalled');
    expect(ids('is it ok to lift on the same day as wrestling practice?')).toContain('sport-and-lifting');
    expect(ids('how much protein do I need?')).toContain('protein-amount');
    expect(ids('hvor meget protein skal jeg have?')).toContain('protein-amount');
    expect(ids('should I take creatine')).toContain('creatine');
    expect(ids('does coffee before the gym help?')).toContain('caffeine');
    expect(ids('I slept badly, should I still train?')).toContain('bad-night');
    expect(ids('the scale went up 1 kg overnight, water weight?')).toContain('scale-noise');
    expect(ids('vægten steg 1 kg i nat')).toContain('scale-noise');
    expect(ids('Hvornår er indvejningen, og kan jeg klare vægtklassen?')).toContain('weight-class');
    expect(ids('ice bath after lifting?')).toContain('recovery-tools');
    expect(ids('how much sleep do I need to grow?')).toContain('sleep-amount');
    expect(ids('hvor meget søvn skal jeg have?')).toContain('sleep-amount');
  });

  it('picks nothing for a passing remark or a log line', () => {
    expect(ids('thanks!')).toEqual([]);
    expect(ids('200 g skyr and two eggs')).toEqual([]);
    expect(ids('move pull day to Thursday')).toEqual([]);
    // a remark about sleep or feeling tired is about this person's own data, not a research question
    expect(ids('lol bad sleep again')).toEqual([]);
    expect(ids('why am I so tired this week?')).toEqual([]);
    expect(ids('')).toEqual([]);
  });

  it('never brings more than two entries', () => {
    expect(pickEvidence('protein, creatine, caffeine, more sleep, sets per week, failure and rest between sets').length).toBe(MAX_EVIDENCE);
  });

  it('a short follow-up keeps the entries of the question before it', () => {
    expect(pickEvidenceForConversation(['how much protein do I need?', 'and for women?']).map((e) => e.id)).toContain('protein-amount');
    expect(pickEvidenceForConversation(['how much protein do I need?', 'log 2 eggs'])).toEqual([]);
  });
});

describe('wiring into the request', () => {
  const sheet = buildFacts([], { now: Date.parse('2026-12-09T10:00:00Z'), tz: 'Europe/Copenhagen' });
  const convo = [person('how much protein do I need?')];

  it('changes nothing by default: the live Coach is untouched', () => {
    const off = coachRequest(sheet, convo);
    expect(off.system).not.toContain('EVIDENCE (');
    expect(coachRequest(sheet, convo, { evidence: false }).system).toBe(off.system);
  });

  it('with evidence on, adds the picked entries after the facts and cards', () => {
    const on = coachRequest(sheet, convo, { evidence: true }).system;
    expect(on).toContain(EVIDENCE_HEAD);
    expect(on.indexOf('EVIDENCE (')).toBeGreaterThan(on.indexOf('FACTS ('));
    expect(on).toContain('How much protein');
    expect(on.startsWith(coachRequest(sheet, convo).system)).toBe(true);
  });

  it('never picks from a notice, and never when the coach spoke last', () => {
    expect(evidenceFor([{ role: 'person', text: 'protein', notice: 'morning check-in' }])).toEqual([]);
    expect(evidenceFor([person('how much protein?'), coach('About 1.6 g/kg.')])).toEqual([]);
  });

  it('the phone keeps evidence out of the cached parts', () => {
    const blocks = systemBlocks(coachRequest(sheet, convo, { evidence: true }).system) as { text: string; cache_control?: unknown }[];
    const last = blocks.at(-1)!;
    expect(last.text).toMatch(/^\n\nEVIDENCE \(/);
    expect(last.cache_control).toBeUndefined();
  });
});
