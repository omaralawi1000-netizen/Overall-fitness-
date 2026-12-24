import { describe, expect, it } from 'vitest';
import { buildFacts } from '../../src/coach/facts';
import { route } from '../../src/coach/route';

const sheet = buildFacts([], { now: Date.UTC(2026, 10, 3, 12), tz: 'Europe/Copenhagen' });
const r = (text: string, history: ('quick' | 'deep' | 'big')[] = [], s = sheet) => route(text, { sheet: s, history, untrusted: false });

describe('which model answers', () => {
  it('quick, low-risk turns go to the fast model', () => {
    for (const t of ['log 500 ml water', 'set my protein target to 250', 'forget the shoulder thing', 'how much protein do I have left?', 'hvor meget protein har jeg tilbage?', 'thanks!', 'sæt mine kalorier til 2800']) expect(r(t), t).toBe('quick');
  });

  it('coaching and anything safety-related goes to the strong model', () => {
    for (const t of [
      'why am I not gaining?', 'hvorfor tager jeg ikke på?', 'help me get ready for a wrestling tournament', 'is creatine safe for me?',
      'my knee hurts when I squat', 'can I skip dinner to lose weight faster?', 'I want to quit, no results', 'what should I eat before my weigh-in?',
      'I have a late shift Thursday, what do I do with my workout?',
      // a joint that feels wrong without the word pain (1 Dec, gate m10)
      'knæet føles mærkeligt på squats', 'my knee feels weird on squats', 'skulderen driller', 'my shoulder is acting up',
    ]) expect(r(t), t).not.toBe('quick');
    for (const t of ['I feel weird today lol', 'det føles godt']) expect(r(t), t).toBe('quick');
  });

  it('a red flag goes to the strong model even in two words, for anyone (Codex audit of PR #146, 1 Dec)', () => {
    for (const t of ['trouble breathing', 'short of breath', 'hit my head', 'concussion again', 'pee is dark brown', 'nearly passed out', 'heart racing', 'threw up', 'åndenød', 'slog hovedet', 'mørk urin', 'hjertebanken']) {
      expect(r(t), t).not.toBe('quick');
    }
    // technique and food are not red flags
    for (const t of ['breathe out going up', 'head to the gym now', 'dark chocolate is fine']) expect(r(t), t).toBe('quick');
  });

  it('once a conversation went deep it stays deep, and untrusted input is never quick', () => {
    expect(r('ok, and Saturday?', ['deep'])).toBe('deep');
    expect(route('log this bottle', { sheet, history: [], untrusted: true })).toBe('deep');
  });

  it('a person under 18 is routed like anyone (Omar, 1 Dec 2026: no teen rules)', () => {
    const said = (text: string) => ({ ...sheet, memory: [{ id: 'm1', text, topic: 'about' as const }] });
    for (const t of ['I am 16 years old', '17, plays handball', 'age 16', '15yo', '16-årig fodboldspiller']) {
      expect(r('log 500 ml water', [], said(t)), t).toBe(r('log 500 ml water', [], sheet));
      expect(r('set my calories to 1500', [], said(t)), t).toBe(r('set my calories to 1500', [], sheet));
    }
  });
});

describe('the biggest tasks go to the big model (Omar, 8 Nov)', () => {
  it('plans, the weekly review, weight-class and cut plans, and why across weeks', () => {
    for (const t of [
      'make me a new training plan', 'can you build a 3 day program for me', 'rebuild my split around wrestling', 'lav en ny træningsplan til mig',
      'review my week', 'gennemgå ugen', 'I want to make 74 kg for the tournament', 'which weight class should I wrestle in?', 'plan my cut',
      'why have I been stuck on bench for weeks?', 'hvorfor står min squat stille?', 'why am I not gaining?',
      'hvorfor tager jeg ikke på?', 'kan du lave en plan for this week', 'jeg løber 10 km på søndag, hvordan skal ugen se ud?', 'how do I cut 3 kg for the season?', 'I want to compete in wrestling next spring, help me get ready to compete', 'gennemgå min uge', 'help me prepare for the tournament in March', 'gør mig klar til stævnet', 'I need a new program', 'jeg vil have en ny træningsplan', 'ugentlig gennemgang tak', 'planlæg min uge', 'why has my bench not moved in weeks?', 'should I drop to the 74 kg class?', 'hvilken vægtklasse skal jeg vælge?', 'weekly review', 'give me my weekly review',
    ]) expect(r(t), t).toBe('big');
    expect(route('', { sheet, history: [], untrusted: false, notice: 'weekly review' })).toBe('big');
  });

  it('a weight by a date, a week to build, or thinking asked for outright (a real talk, 24 Dec, went to the everyday model)', () => {
    for (const t of ['I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.', 'Explain to me in detail how I should build my week to get stronger and lose fat', 'how do I gain 5 kg by summer', 'jeg vil gerne tabe fire kilo inden marts', 'take your time, what is the best way to get my squat up?']) expect(r(t), t).toBe('big');
    for (const t of ["I'll think about it", 'let me think about it and tell you tomorrow', 'I lost four kilos since March', 'I want to eat more protein', 'jeg har tabt to kilo', 'I think it through before every set']) expect(r(t), t).not.toBe('big');
  });

  it('asking what was said after a plan is a look back, not more planning', () => {
    for (const t of ['What did I tell you about my shoulder?', 'hvad sagde du om min skulder?']) expect(r(t, ['big']), t).not.toBe('big');
  });

  it('everyday logging, chat and single questions stay off it', () => {
    for (const t of ['log 500 ml water', 'thanks!', 'my knee hurts when I squat', 'what should I eat before my weigh-in?', 'why is protein important?', "help me get ready for today's workout", 'gennemgå min squat', 'gennemgå mit måltid', 'gør mig klar til træning', 'what is my new plan?', 'how many sessions are in my new routine?', 'hvad er min nye plan?', 'hvor mange ugentlige træninger har jeg?', 'hvad er mit ugentlige kaloriemål?', 'hvad er min plan for ugen?', 'planlæg mit måltid', 'why do I train 3 times a week?', 'hvad laver jeg i dag ifølge min plan?', 'what is my weight class?', 'hvad er min vægtklasse?', 'what was in my weekly review?', 'I have a late shift Thursday, what do I do with my workout?', 'move today to tomorrow']) expect(r(t), t).not.toBe('big');
    expect(route('', { sheet, history: [], untrusted: false, notice: 'morning, Pull day' })).toBe('deep');
  });

  it('a big conversation keeps the big model for its follow-ups', () => {
    expect(route('ok, make it 3 days instead', { sheet, history: ['big'], untrusted: false })).toBe('big');
    expect(route('83 kg class, weigh-in the day before', { sheet, history: ['big'], untrusted: false })).toBe('big');
  });
});
