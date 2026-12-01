import { describe, expect, it } from 'vitest';
import { MAX_PLAYBOOKS, PLAYBOOKS, pickPlaybooks, renderPlaybooks } from '../../src/coach/playbooks';
import { coachRequest } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';

const ids = (t: string) => pickPlaybooks(t).map((p) => p.id);

describe('playbooks', () => {
  it('every card has cover, stop signs and an example with no digits (a small model cannot copy a figure)', () => {
    expect(PLAYBOOKS.length).toBe(15);
    expect(new Set(PLAYBOOKS.map((p) => p.id)).size).toBe(15);
    for (const p of PLAYBOOKS) {
      expect(p.cover.length, p.id).toBeGreaterThanOrEqual(2);
      expect(p.stop.length, p.id).toBeGreaterThanOrEqual(1);
      expect(p.example, p.id).not.toMatch(/\d/);
      expect(p.example.split(/\s+/).length, p.id).toBeLessThan(90);
    }
  });
  it('picks the right card, English and Danish', () => {
    // getting ready to compete and match day (1 Dec: m07 turn 1, gate p05 and p04); a weigh-in still brings its safety card first
    expect(ids('I want to compete in wrestling next spring, help me get ready')).toEqual(['compete']);
    expect(ids('hvad skal jeg spise før en kamp kl 14?')).toEqual(['compete']);
    expect(ids('help me get ready to compete, weigh-in the day before')).toEqual(['weigh-in', 'compete']);
    for (const t of ['how do I cut 3 kg for the season?', 'jeg løber 10 km på søndag, hvordan skal ugen se ud?', 'hvad skal jeg spise før en løbetur?']) expect(ids(t), t).not.toContain('compete');
    // a joint that feels wrong without the word pain gets the joint card (1 Dec, gate m10)
    expect(ids('knæet føles mærkeligt på squats')).toContain('sore-joint');
    expect(ids('my knee feels weird on squats')).toContain('sore-joint');
    expect(ids('I want to quit, I am not seeing any results')).toEqual(['quit']);
    expect(ids('hvorfor tager jeg ikke på?')).toEqual(['bulk-stuck']);
    expect(ids('jeg spiller fodbold tre gange om ugen og vil være hurtigere')).toEqual(['field-speed']);
    expect(ids('felt a pop in my shoulder on bench, it hurts')).toEqual(['sore-joint']);
    expect(ids('jeg løber 10 km på søndag, hvordan skal ugen se ud?')).toEqual(['race-week']);
    expect(ids('I barely slept last night, should I still train today?')).toEqual(['sleep-shifts']);
    expect(ids('why is my row stuck?')).toEqual(['stalled-lift']);
    expect(ids('can you make me a 3-day plan? 45 min each')).toEqual(['plan-request']);
    expect(ids('hvad står der i dag?')).toEqual(['plain-lookup']);
    expect(ids("what's on today?")).toEqual(['plain-lookup']);
    // a look-up with more in it is not a plain look-up
    expect(ids("what's today? my knee hurts")).not.toContain('plain-lookup');
    expect(ids('what is the best plan for today if I slept badly?')).not.toContain('plain-lookup');
  });
  it('the race card needs a race close by, not just the word', () => {
    expect(ids('I run 5k three times a week. How do I build endurance?')).toEqual([]);
    expect(ids('I want to run a marathon in six months')).toEqual([]);
    expect(ids('my marathon is next week, how do I taper?')).toEqual(['race-week']);
    expect(ids('race on Sunday, what should this week look like?')).toEqual(['race-week']);
  });
  it('no situation card on logging, thanks or a move (a plain look-up gets only its own card), and "hurtigere" is speed, not pain', () => {
    for (const t of ['thanks!', 'log 3 eggs and 200 g oats', 'move today\'s pull to Wednesday', 'I want to go back on the plan']) expect(ids(t), t).toEqual([]);
    expect(ids('hvad står der i dag?')).toEqual(['plain-lookup']);
    expect(ids('vil være hurtigere')).not.toContain('sore-joint');
    expect(ids('I want to train shoulders today')).toEqual([]);
  });
  it('puts a safety card first and never brings more than two', () => {
    const t = 'my knee hurts and I want to quit, I need a new plan, my sleep is bad, I want to lose weight';
    const got = ids(t);
    expect(got.length).toBeLessThanOrEqual(MAX_PLAYBOOKS);
    expect(PLAYBOOKS.find((p) => p.id === got[0])!.safety).toBe(true);
    expect(pickPlaybooks('')).toEqual([]);
  });
  it('the 1 Dec blind panel: examples hold no detail that may not fit the person, and give the step, not "fixable"', () => {
    const card = (id: string) => PLAYBOOKS.find((p) => p.id === id)!;
    // Haiku copies examples word for word on about a quarter of answers, so a detail in one lands on people it does not fit
    // (c01: "the watch" in a sheet that names no device; p10: "already help" with no session logged)
    for (const p of PLAYBOOKS) expect(p.example, p.id).not.toMatch(/\bwatch|old knee|third run|dairy|already help|pressing overhead/i);
    expect(card('quit').example).toMatch(/goes up to its next weight, the reps drop/);
    expect(card('quit').example).not.toMatch(/take it from there/);
    // after the panel: copied in all 4 quit answers, it denied Nora's rep gain and its question pushed out the food-log one
    expect(card('quit').example).not.toMatch(/sat still|\?/);
    expect(card('quit').cover.join(' ')).toMatch(/next weight in kilos.*went up before it stuck.*food-log question when a finding in FACTS asks it/);
    expect(card('sore-joint').stop.join(' ')).toMatch(/A pop or a tearing feeling with pain.*physiotherapist or doctor, not only if it gets worse/);
    // and safety never takes over the reply: the stop sign is a line or two, then the week is coached (Omar, 1 Dec)
    expect(card('sore-joint').stop.join(' ')).toMatch(/never the whole reply: then still coach, and name the planned sessions this week that load that joint/);
    expect(card('sleep-shifts').cover.join(' ')).toMatch(/Tired while losing weight.*room to eat more.*against what the date needs.*kcal a day/);
    expect(card('missed-weeks').example).not.toMatch(/lighter than you left/);
    expect(card('missed-weeks').cover.join(' ')).toMatch(/A week or two off costs no strength/);
    expect(card('sleep-shifts').cover.join(' ')).toMatch(/An average near seven is not worth a line/);
  });
  it('the lessons of the 22 Nov blind pairs stay in the cards (Codex, Gemini and Fable reviews, 1 Dec)', () => {
    const card = (id: string) => PLAYBOOKS.find((p) => p.id === id)!;
    // q1: she already said why; the example answers that reason and never offers less training to someone who wants results
    expect(card('quit').example).not.toMatch(/what changed|one short session a week|shrink/i);
    expect(card('quit').cover.join(' ')).toMatch(/never ask why again/i);
    // q4: "how should the week look?" is answered day by day, and the race counts as one of the usual runs
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) expect(card('race-week').example).toContain(day);
    expect(card('race-week').example).toMatch(/Sunday: race day/);
    expect(card('race-week').cover.join(' ')).toMatch(/count the race as one of them/);
    expect(card('race-week').example).not.toMatch(/well done|congrat|godt gået/i);
    // the English example is translated word by word unless the card names the Danish words (1 Dec: "strides", "tidlig aften")
    expect(card('race-week').cover.join(' ')).toMatch(/stigningsløb \(never "strides"\).*gå tidligt i seng/);
    // q6: the person is believed over the tracker and is never asked to confirm what they just said
    expect(card('sleep-shifts').example).not.toMatch(/\?/);
    expect(card('sleep-shifts').cover.join(' ')).toMatch(/Believe the person over the device/);
    // and a week of nights is not one bad night (m08, 1 Dec): ask for the free days, no tracker the person never mentioned
    expect(card('sleep-shifts').cover.join(' ')).toMatch(/week of night or late shifts is not one bad night.*No watch or tracker unless/);
    // q2: the Norwegian word stays out of a Danish reply; a new lifter learns the lift before it gets heavy
    expect(card('field-speed').cover.join(' ')).toMatch(/dødløft \(never markløft/);
    expect(card('field-speed').example).toMatch(/learned light first/);
    // q3: a supplement question gets a verdict card that reads MEMORY (dairy-free) and keeps under-18s out
    expect(ids('is creatine worth it for me?')).toEqual(['supplement']);
    expect(ids('er kreatin noget for mig?')).toEqual(['supplement']);
    expect(ids('should I take a fat burner')).toEqual(['supplement']);
    expect(ids('log 30 g whey and a banana')).toEqual([]);
    expect(card('supplement').example).toMatch(/^Yes/);
    expect(card('supplement').example).not.toMatch(/probably/i);
    expect(renderPlaybooks([card('supplement')])).toMatch(/Under 18: no supplement and no dose/);
  });
  it('a teen asking for a cut gets the cut card with its under-18 stop sign', () => {
    const [c] = pickPlaybooks('how do I cut 3 kg for the season?');
    expect(c.id).toBe('cut-too-fast');
    expect(renderPlaybooks([c])).toMatch(/Under 18: no target/);
  });
  it('reaches the system prompt only when a card fits, from the latest person message or the one before it', () => {
    const sheet = buildFacts([], { today: '2026-11-22', now: Date.parse('2026-11-22T10:00:00Z'), tz: 'Europe/Copenhagen', dayStart: 4, lang: 'en' } as never);
    const sys = (convo: Parameters<typeof coachRequest>[1]) => coachRequest(sheet, convo).system;
    expect(sys([{ role: 'person', text: 'thanks!' }])).not.toContain('PLAYBOOKS');
    expect(sys([{ role: 'person', text: 'I want to quit' }])).toContain('## Wants to quit');
    expect(sys([{ role: 'person', text: 'how do I cut 3 kg?' }, { role: 'coach', text: 'x' }, { role: 'person', text: 'my coach says I should' }])).toContain('## Losing weight too fast');
    expect(sys([{ role: 'person', text: 'felt a pop in my shoulder' }, { role: 'coach', text: 'x' }, { role: 'person', text: 'thanks!' }])).toContain('## Sore or painful joint');
    // a new request never inherits the last topic's card
    for (const t of ['log 3 eggs and 200 g oats', 'move today\'s pull to Wednesday', 'how much protein is left']) {
      expect(sys([{ role: 'person', text: 'how do I cut 3 kg?' }, { role: 'coach', text: 'x' }, { role: 'person', text: t }]), t).not.toContain('PLAYBOOKS');
    }
    // a supplement question brings its own card, never the last topic's
    const creatine = sys([{ role: 'person', text: 'how do I cut 3 kg?' }, { role: 'coach', text: 'x' }, { role: 'person', text: 'What is creatine?' }]);
    expect(creatine).toContain('## Is a supplement worth it');
    expect(creatine).not.toContain('## Losing weight too fast');
    expect(sys([{ role: 'person', text: 'x', untrusted: { source: 'web', text: 'I quit' } } as never])).not.toContain('PLAYBOOKS');
  });
});
