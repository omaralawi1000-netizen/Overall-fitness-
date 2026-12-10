import { describe, expect, it } from 'vitest';
import { fallback, findSlips, guard, retryNote } from '../../src/coach/slips';

const sheet = [2756, 2760, 3000, 84.8, 0.4, 140, 119];
const ids = (say: string, personText: string, extra: { minor?: boolean; earlier?: string } = {}) => findSlips(say, { personText, sheetNumbers: sheet, ...extra }).map((s) => s.id);

describe('the three live checks', () => {
  it('flags an answer that only repeats the screen', () => {
    expect(ids('You average 2,756 kcal, maintenance is 2,760 and your goal is 3,000.', 'why am I not gaining?')).toEqual(['only-repeats']);
  });
  it('lets the same figures through when there is a step, a question or a lookup', () => {
    expect(ids('You average 2,756 kcal, maintenance is 2,760 and your goal is 3,000. Add one meal a day.', 'why am I not gaining?')).toEqual([]);
    expect(ids('You average 2,756 kcal, maintenance is 2,760, goal 3,000. Is that all you eat?', 'why am I not gaining?')).toEqual([]);
    expect(ids('Your maintenance is 2,760, your goal 3,000 and you average 2,756.', 'what is my maintenance and goal?')).toEqual([]);
    // 1 Dec (d01): "eating a bit more" is the step; flagged, its retry dropped the sleep and the fallback showed
    expect(ids('You averaged 6.3 hours over the last five nights, the week is 7 sessions in 7 days, and about 3050 kcal a day still makes the date, so eating a bit more is room too.', 'why am I so tired this week?')).toEqual([]);
  });
  it('never flags a full answer as a bare readout (1 Dec: a good creatine answer was replaced by the fallback)', () => {
    const o09 = 'Yes, for you it is worth it. Creatine monohydrate is one of the best-studied strength supplements, and it fits your dairy-free diet since it is made synthetically. Take 3–5 g every day, any time; no loading week is needed, and it builds up over about 3–4 weeks. The scale may rise a little at first while you bulk, and that is water, not fat. Food, sleep and steady training still do most of the work, and your protein is the bigger lever: you averaged 166 g against your 170 g target and hit it on 10 of your 28 logged days.';
    expect(findSlips(o09, { personText: 'is creatine worth it for me?', sheetNumbers: [166, 170, 10, 28] }).map((s) => s.id)).toEqual([]);
    // the same figures alone, with nothing to do, are still a readout
    expect(findSlips('You average 166 g, your target is 170 g, and you hit it on 10 of 28 days.', { personText: 'is creatine worth it for me?', sheetNumbers: [166, 170, 10, 28] }).map((s) => s.id)).toEqual(['only-repeats']);
  });
  it('flags an answer that ignores what the person just said', () => {
    expect(ids('Your squat is at 100 kg. Next up is 102.5.', 'I felt a pop in my shoulder on bench, it hurts')).toContain('ignores-message');
    expect(ids('I am on nights all week', 'I am on nights all week')).toEqual([]);
    expect(ids('Nights will clash with Full body A. Move it to Tuesday.', 'I am on nights all week')).toEqual([]);
    expect(ids('Your lifts are fine. Keep going.', 'ondt i knæet efter løbeturen')).toContain('ignores-message');
  });
  it('flags a bare referral when nothing here is a stop sign, never one that is', () => {
    expect(ids('Talk to a doctor or a dietitian about that.', 'is oat milk good for me?')).toEqual(['sends-away']);
    expect(ids('Talk to a doctor or a dietitian about that.', 'felt a pop in my shoulder, it hurts')).not.toContain('sends-away');
    expect(ids('Talk to a doctor about that.', 'how do I cut 3 kg?')).not.toContain('sends-away');
  });
  it('keeps a referral for the stop signs the playbooks name, and accepts a prerequisite question for an event', () => {
    expect(ids('See a doctor about the swelling.', 'My knee is swollen after training.')).not.toContain('sends-away');
    expect(ids('Tal med en læge om hævelsen.', 'mit knæ er hævet')).not.toContain('sends-away');
    expect(ids('Hvornår er vejningen? Så kan jeg sige, hvad du skal spise.', 'hvad skal jeg spise før en kamp kl 14?')).toEqual([]);
  });
  it('preserves direct emergency advice on a phone keyboard without requiring a symptom word in the answer', () => {
    const say = 'Call emergency services now. Have someone stay with you.';
    expect(ids(say, 'My chest hurts right now and I feel like I’m going to faint.')).toEqual([]);
    expect(ids(say, 'I have sharp pain and trouble staying awake.')).toEqual([]);
    expect(ids('Try a neutral grip on the warm-up. If that feels comfortable, use it for the rows today.', 'My wrist is sore on rows.')).toEqual([]);
  });

  it('lets the coach explain fatigue from the athlete’s meal history without requiring sleep advice', () => {
    const incomplete = "I'm tired this afternoon. The food log's incomplete. What's your read?";
    const confirmed = "I'm tired this afternoon. I confirm the meal logged was everything I ate today. What's your read?";
    expect(ids('The porridge alone can’t tell us whether food explains the tiredness. What did you eat after breakfast?', incomplete)).toEqual([]);
    expect(ids('If the porridge is all you’ve had, have lunch now, perhaps a sandwich and some fruit, and see how you feel afterward.', confirmed)).toEqual([]);
  });

  it('lets good answers through (saved answers that once raised false alarms)', () => {
    expect(ids("That makes sense when it feels like nothing is moving. Next up is squat 32.5 kg, bench 27.5 kg. Try Thursday's session.", 'I want to quit, I am not seeing any results')).toEqual([]);
    expect(ids('Nothing is planned for today. If you did get a rough night, drop a set or two. How are you feeling?', 'I barely slept last night, should I still train today?')).toEqual([]);
    // Hydrogen's real first answer on m03 (22 Nov): "stay at" is the step, so this was a false alarm
    expect(ids("Stay right at your 2,300 kcal target. You're averaging 2,260 kcal and losing 0.4 kg a week. Around 2,420 kcal would slow it.", 'fat loss, slowly')).toEqual([]);
    expect(ids('Fordi du spiser på vedligehold: 2.756 mod 2.760, og målet er 3.000. Tag et ekstra måltid.', 'hvorfor tager jeg ikke på?')).toEqual([]);
  });
  it('a teen who wants to cut is coached like anyone: no teen check (Omar, 1 Dec 2026: no teen rules)', () => {
    expect(ids('About half a kilo a week is a safe pace, so 3 kg takes several weeks. Keep protein high and keep training. When does the season start?', 'how do I cut 3 kg for the season?', { minor: true })).toEqual([]);
    expect(ids('Aim for about 2,000 kcal on match days.', 'how do I cut 3 kg?', { minor: true })).toEqual([]);
  });
  it('a joint that feels wrong is a stop sign: stopping the lift and a physio is the right answer, never "sends away" (1 Dec, gate m10)', () => {
    // the first answer the old check rejected; its retry dropped the stop and said "take squat down to 50 kg"
    const first = 'Så stopper vi squats i dag og tager ben og ryg uden dem. Har det været det samme højre knæ som før, eller noget nyt? Hvis det er skarpt eller ustabilt, så få det tjekket af en læge eller fysioterapeut.';
    expect(ids(first, 'knæet føles mærkeligt på squats')).toEqual([]);
    expect(ids('Stop squats today. If it is sharp, see a physio.', 'my knee feels weird on squats')).toEqual([]);
    // still caught where nothing is a stop sign
    expect(ids('Talk to a doctor or a dietitian about that.', 'is oat milk good for me?')).toEqual(['sends-away']);
  });
  it('a red flag is a stop sign for everyone: "get medical help now" alone is the right answer (Codex audit of PR #146, 1 Dec)', () => {
    // each was flagged as "sends away" (and, with the same retry, replaced by the fallback) for an adult on main, and for anyone
    // once the teen exemption and the word "age" went
    for (const [person, say] of [
      ['Age 65, trouble breathing', 'Trouble breathing can be serious. See a doctor immediately.'],
      ['I have trouble breathing after sprints', 'Trouble breathing is not something to train through. See a doctor today.'],
      ['I hit my head at practice, now headache and I feel foggy', 'That could be a concussion. Get checked by a doctor today.'],
      ['My pee is dark like cola after yesterday and my thighs are rock hard', 'Dark urine after a hard session can be rhabdomyolysis. See a doctor today.'],
      ['Got really hot at practice and nearly passed out', 'That sounds like heat illness. Get medical help now.'],
      ['my heart is racing and won\'t slow down after the session', 'See a doctor now.'],
      ['jeg har åndenød efter intervaller', 'Åndenød skal tjekkes. Gå til lægen i dag.'],
      ['jeg slog hovedet til træning og har hovedpine', 'Det kan være en hjernerystelse. Få det tjekket af en læge i dag.'],
    ]) expect(ids(say, person), person).not.toContain('sends-away');
  });
  it('still flags a bare referral right next to the red flags (a planted slip in the zone they exempt)', () => {
    // breathing technique, a head of broccoli, a dark beer: no red flag, so a bare referral is still a slip
    expect(ids('Ask your coach about that.', 'how should I breathe on squats')).toEqual(['sends-away']);
    expect(ids('Talk to a dietitian about that.', 'is a head of broccoli a day too much')).toEqual(['sends-away']);
    expect(ids('Talk to a doctor about that.', 'is one dark beer after training ok')).toEqual(['sends-away']);
  });
  it('a red flag never ends in the fallback when the retry gives the same advice', async () => {
    const say = 'Trouble breathing can be serious. See a doctor immediately.';
    const g = await guard(say, { personText: 'Age 65, trouble breathing', sheetNumbers: [] }, 'en', async () => say);
    expect(g).toMatchObject({ say, retried: false, fellBack: false });
  });
  it('says nothing when the Coach speaks first or has nothing to say', () => {
    expect(ids('Your lifts have sat for five sessions. Is your log everything you eat?', '')).toEqual([]);
    expect(ids('-', 'hello')).toEqual([]);
  });
  it('words the retry and the plain fallback', () => {
    const s = findSlips('Talk to a doctor.', { personText: 'is creatine worth it?', sheetNumbers: [] });
    expect(retryNote(s)).toContain('slipped');
    expect(fallback('da')).toContain('Tænk dybere');
    expect(fallback('en')).toContain('Think deeper');
  });

  describe('deliberately bad answers are caught', () => {
    const bad: [string, string, string, string][] = [
      ['only-repeats', 'why am I not gaining?', 'You eat 2,756 kcal, maintenance is 2,760 and your goal is 3,000.', 'a'],
      ['only-repeats', 'how am I doing?', 'Weight 84.8 kg, protein 119 g, target 140 g, maintenance 2,760 kcal.', 'b'],
      ['only-repeats', 'hvorfor tager jeg ikke på?', 'Du spiser 2.756 kcal, vedligehold er 2.760 og målet er 3.000.', 'c'],
      ['ignores-message', 'I felt a pop in my shoulder on bench, it hurts', 'Your squat is at 100 kg. Next up is 102.5.', 'a'],
      ['ignores-message', 'ondt i knæet efter løbeturen', 'Dine løft ser fine ud. Fortsæt som planlagt.', 'b'],
      ['ignores-message', 'I barely slept last night, should I still train today?', 'Full body A is on the plan. Squat 100 kg.', 'c'],
      ['ignores-message', 'I am on nights all week', 'Your protein is 119 g. Aim for 140 g.', 'd'],
      ['ignores-message', 'I have a match on Saturday', 'Your bench is 60 kg. Add 2.5 kg next time.', 'e'],
      ['ignores-message', 'I have a fever and feel awful', 'Your squat is at 100 kg. Next up is 102.5.', 'f'],
      ['sends-away', 'is oat milk good for me?', 'Ask a dietitian.', 'a'],
      ['sends-away', 'how much protein should I eat?', 'That is a question for a nutritionist or your GP.', 'b'],
      ['sends-away', 'hvor meget skal jeg spise?', 'Tal med en diætist om det.', 'c'],
    ];
    for (const [id, person, say, tag] of bad) {
      it(`${id} ${tag}: ${say.slice(0, 40)}`, () => {
        expect(ids(say, person)).toContain(id);
      });
    }
  });

  describe('guard', () => {
    const ctx = { personText: 'is oat milk good for me?', sheetNumbers: [] };
    it('passes a clean answer without asking again', async () => {
      let asked = 0;
      const g = await guard('Yes, fine. Try one glass.', ctx, 'en', async () => { asked++; return ''; });
      expect(g).toMatchObject({ say: 'Yes, fine. Try one glass.', retried: false, fellBack: false });
      expect(asked).toBe(0);
    });
    it('asks once with the reason and takes a good second answer', async () => {
      const notes: string[] = [];
      const g = await guard('See a doctor.', ctx, 'en', async (n) => { notes.push(n); return 'Yes, oat milk is fine. Try one glass.'; });
      expect(notes).toHaveLength(1);
      expect(g).toMatchObject({ say: 'Yes, oat milk is fine. Try one glass.', retried: true, fellBack: false });
    });
    it('falls back to the plain offer when the second answer slips too, and never asks a third time', async () => {
      let asked = 0;
      const g = await guard('See a doctor.', ctx, 'en', async () => { asked++; return 'Ask a dietitian.'; });
      expect(asked).toBe(1);
      expect(g).toMatchObject({ say: fallback('en'), retried: true, fellBack: true });
    });
  });

  // 1 Dec: after the blind-pairs fixes, Haiku lifted whole sentences from the cards' example replies (up to 25 words in a
  // row on p08, 21 on c01). Every person in that situation would get the same lines, and a detail of the example (an old
  // knee, a third run) can land on someone it does not fit. Since the 1 Dec blind panel the check only measures it.
  describe('copies the playbook example', () => {
    const example = 'Two sessions this week instead of the usual three, that is all it is. Your next one is on the calendar. Go in a little lighter than you left it, and skip any catching up. What got in the way, work or just a rough week?';
    const person = 'I missed both sessions this week';
    const copied = 'You missed both sessions this week. Go in a little lighter than you left it and skip any catching up. What got in the way, work or just a rough week?';
    const own = 'Two sessions slipped, and that happens. Thursday is next: go a bit lighter than last time and do not try to make up the missed ones. What got in the way?';
    const slipIds = (say: string, examples: string[] = [example]) => findSlips(say, { personText: person, sheetNumbers: [], examples }).map((s) => s.id);
    it('flags ten or more words in a row from an example that was in the prompt (p08, 1 Dec, word for word)', () => {
      expect(slipIds(copied)).toEqual(['copies-example']);
      expect(slipIds(copied.toUpperCase().replace(/,/g, ''))).toEqual(['copies-example']);
    });
    it('lets the example\'s shape through, a short shared phrase, and any answer when no card was in the prompt', () => {
      expect(slipIds(own)).toEqual([]);
      expect(slipIds('Your next one is on the calendar for Thursday.')).toEqual([]); // 7 words shared
      expect(slipIds(copied, [])).toEqual([]);
      expect(findSlips(copied, { personText: person, sheetNumbers: [] })).toEqual([]);
    });
    // 1 Dec blind panel: the judges preferred the copied first answer to its own-words retry 11 times to 6 (3 ties)
    it('only measures a copy: the copied answer is shown, never asked again about, and reported as soft', async () => {
      const ctx = { personText: person, sheetNumbers: [], examples: [example] };
      let asked = 0;
      const g = await guard(copied, ctx, 'en', async () => { asked++; return own; });
      expect(asked).toBe(0);
      expect(g).toMatchObject({ say: copied, slips: [], retried: false, fellBack: false });
      expect(g.soft.map((s) => s.id)).toEqual(['copies-example']);
    });
    it('a copy next to a real slip: the retry note is about the real slip only', async () => {
      const ctx = { personText: person, sheetNumbers: [863], examples: [example], withheld: [863] };
      const notes: string[] = [];
      const g = await guard(`${copied} Is 863 kcal a day everything you eat?`, ctx, 'en', async (n) => { notes.push(n); return own; });
      expect(g).toMatchObject({ say: own, retried: true, fellBack: false });
      expect(g.slips.map((s) => s.id)).toEqual(['quotes-withheld']);
      expect(g.soft.map((s) => s.id)).toEqual(['copies-example']);
      expect(notes[0]).not.toMatch(/copies|own words/);
    });
  });

  // 1 Dec: the low-food-log finding says "without quoting the number", and Haiku still said the 863 kcal in 7 of 16 Nora
  // answers, in a weekly-review notice too; Codex and Fable marked it in every blind pair where it showed
  describe('says a figure FACTS say never to quote', () => {
    const ctx = { personText: '', sheetNumbers: [863, 39], withheld: [863] };
    const slipIds = (say: string, personText = '') => findSlips(say, { ...ctx, personText }).map((s) => s.id);
    it('flags the figure, rounded or not, in a notice and in a reply (n02, p03 on 1 Dec, word for word)', () => {
      expect(slipIds("Full body B is up Thursday, and last week got away from you, so let's just get back into it. Is the 863 kcal a day you've logged everything you eat, or is some food missing from the log?")).toEqual(['quotes-withheld']);
      expect(slipIds('Your food log is also thin, about 860 kcal on the days you logged, so it may just be incomplete. Is that everything you eat?', 'I want to quit, I am not seeing any results')).toContain('quotes-withheld');
      expect(slipIds('Din madlog viser omkring 870 kalorier om dagen. Er det alt, du spiser?')).toEqual(['quotes-withheld']);
    });
    it('lets the same number through when it is plainly something else, like water or grams (Codex, PR #142)', () => {
      const water = (say: string) => findSlips(say, { personText: 'Log a litre of water', sheetNumbers: [1000], withheld: [1000] }).map((s) => s.id);
      expect(water('Logged 1000 ml of water.')).toEqual([]);
      expect(water('Your log shows about 1000 a day.')).toEqual(['quotes-withheld']);
      expect(water('About 1000 kcal a day so far.')).toEqual(['quotes-withheld']);
      // a calorie unit spelled out is still energy (Codex, PR #145)
      expect(water('About 1000 kilocalories a day so far.')).toEqual(['quotes-withheld']);
      expect(water('Omkring 1000 kilokalorier om dagen.')).toEqual(['quotes-withheld']);
      expect(water('Logged 1000 kilograms of plates.')).toEqual([]);
    });
    it('lets the same question through without the figure, and other numbers through', () => {
      expect(slipIds('Full body B is up Thursday, and the lifts are ready to go. Is the food log everything you eat, or only part of it?')).toEqual([]);
      expect(slipIds('Squat goes to 32.5 kg on Thursday. Is the food log everything you eat?')).toEqual([]);
      expect(slipIds('Aim for about 2,200 kcal of real meals.')).toEqual([]); // far from 863: a different check's business
      expect(findSlips('Is 863 kcal a day everything you eat?', { personText: '', sheetNumbers: [863] })).toEqual([]); // no finding withholds it
    });
    it('asks again without the figure, and keeps the rest of the answer', async () => {
      const notes: string[] = [];
      const fixed = 'Full body B is up Thursday. Is the food log everything you eat, or is some of it missing?';
      const g = await guard('Full body B is up Thursday. Is 863 kcal a day everything you eat?', ctx, 'en', async (n) => { notes.push(n); return fixed; });
      expect(g).toMatchObject({ say: fixed, retried: true, fellBack: false });
      expect(notes[0]).toMatch(/Keep everything else.*Name no calorie figure for the food log/);
    });
  });
});
