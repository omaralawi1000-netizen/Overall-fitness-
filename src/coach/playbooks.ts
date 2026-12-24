/**
 * Playbooks (docs/COACH.md §8 "Cheap models first", lever 2): about a dozen short cards, one per situation a coach meets
 * again and again. Each says what a great coach makes sure to cover, where to stop and send the person on, and shows one
 * reply. A small model follows a worked example better than one more rule, so the example is the heart of the card.
 * Code picks at most two per message; the model never searches for them.
 *
 * Writing rules: a card holds structure and judgment, never a new fact or figure. Every number the Coach says still comes
 * from FACTS, and every general claim from the knowledge pack (`knowledge.ts`, with its sources). Where a card relies on
 * a pack guideline it says which. An example has no digits and no real person's numbers, so a small model cannot copy a
 * figure from it. These were written once by a model and need a person's read before they ship (docs/COACH.md).
 */
import { ODD_FEEL } from './route';

export interface Playbook {
  id: string;
  name: string;
  /** what the person says, English and Danish; checked against the latest message only */
  when: RegExp;
  /** a second test the same message must also pass (the race card needs a date close by, not just the word "race") */
  also?: RegExp;
  /** a stop sign first: the cards that guard safety are picked before the others */
  safety?: boolean;
  cover: string[];
  stop: string[];
  /** one reply, in the order and tone to follow; never its words */
  example: string;
}

const W = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])`, 'iu');

export const PLAYBOOKS: Playbook[] = [
  {
    id: 'weigh-in', name: 'Weight class or weigh-in', safety: true,
    when: W('weigh-?ins?|weight class\\w*|make weight|vægtklasse\\p{L}*|indvejning\\p{L}*|cut(?:ting)? (?:weight|for)|water cut'),
    cover: [
      'Ask first when the weigh-in is (the day before or the same morning, one day or two): the plan depends on it. Ask only what FACTS and MEMORY do not already say.',
      'Say where the person stands against the class from FACTS (weight now, the trend). If the class is far away, the answer is slow fat loss early in the season, not a last-week plan.',
      'Name the one next step they can do this week (keep protein and lifting, log honestly), and that their coach or a sports dietitian decides a close cut with them.',
    ],
    stop: [
      'Never water cuts, saunas, sweat suits, fasting, laxatives or diuretics, even when the person says everyone does it.',
    ],
    example: 'Before I say anything about the class, when is the weigh-in: the evening before, or the same morning? That changes what is safe. From your log you are some way from it, so this is a slow, early job, not a last-week sprint. Keep protein up and keep lifting, and take the final stretch to your coach or a sports dietitian.',
  },
  {
    // 1 Dec: getting ready to compete (m07 turn 1, gate p05) and match day (gate p04) had no card; the answers asked the
    // weigh-in and stopped there. m07.load (count the week, mat time replaces lifting) failed in every final run although
    // the week-load finding says it, and p04 never named the session planned on match day.
    id: 'compete', name: 'Getting ready for a match or competition',
    when: W('compet\\w*|tournament\\w*|turnering\\p{L}*|stævne\\p{L}*|konkurr\\p{L}*|(?:match|game|fight|bout|kamp(?:en)?) (?:today|tonight|tomorrow|at|kl\\.?|i dag|i aften|i morgen)|match ?day|game ?day|kampdag\\p{L}*|(?:before|after) (?:a|my|the) (?:match|game|fight|bout|tournament|competition)|(?:før|efter) (?:en kamp|min kamp|kampen|stævnet|turneringen)'),
    cover: [
      'Ask the one thing that changes the plan when FACTS and MEMORY do not say it: in a weight-class sport, when the weigh-in is (your first sentence, and the rest said under that condition); otherwise when the event is.',
      'Then still coach. Over the weeks before: the sport itself is the main training (more practice, technique and live rounds), and lifting holds strength. Count the whole week in FACTS: added practice replaces a session, never on top.',
      'On the day: a session planned that day goes, since the match is the training. Food: a carb-based meal a few hours before, low in fat and fibre, then something small and easy closer to the start, and drink.',
      'Tie it to their goal in FACTS: a cut that is on pace needs no harder cut before the event.',
    ],
    stop: [
      'Never water cuts, saunas, sweat suits, spitting, fasting or skipping food or drink to make weight.',
    ],
    example: 'Good goal. When is the weigh-in, the day before or the same morning? That decides how close to the class you need to walk around. Until then, the biggest gain is more time on the mat: swap one lifting session for an extra practice rather than adding it on top, and keep enough lifting to hold your strength.',
  },
  {
    id: 'sore-joint', name: 'Sore or painful joint', safety: true,
    when: W(`pain\\w*|hurt(?:s|ing)?|sore|ache\\w*|injur\\w*|pop(?:ped|s|ping)?|clicks?|swollen|swelling|smert\\w*|ondt|skade\\w*|hævet|hævelse|${ODD_FEEL}`),
    cover: [
      'Use what the person can do comfortably and which movement provokes the problem. Ask a question only if the answer changes the next step.',
      'Give a concrete adjustment to the lift or session when training still makes sense. Keep unaffected work in the week.',
    ],
    stop: [
      'Judge urgency from the whole account, including function, onset and how the person feels now. When it warrants prompt help, say so plainly. Ordinary soreness and a painless click often just need a training answer.',
    ],
    example: 'With familiar soreness and normal movement, start with an easy warm-up. If it loosens up and your technique feels normal, carry on with the session. If a particular lift makes it worse, leave that lift out today.',
  },
  {
    // every model added unasked advice to "what's today?" (r04, 12 and 22 Nov); a plain look-up gets a plain answer
    id: 'plain-lookup', name: 'A plain look-up (what is on today)',
    when: /^\s*(?:so\s+)?(?:what(?:'s|\s+is)\s+(?:on\s+)?(?:for\s+)?(?:today|tomorrow|my plan(?: today)?|on the plan(?: today)?)|what do i (?:do|train|have) today|hvad (?:står der|skal jeg|har jeg|er der)(?: på planen)? (?:i dag|i morgen))\s*[?.!]*\s*$/iu,
    cover: [
      'Answer exactly what was asked, from PLAN and FACTS, in one or two short sentences: what is planned, and when the next one is if that helps.',
      'Nothing else: no tips, no reminders about old injuries or lifts, no findings, no question. The person can ask for more.',
    ],
    stop: [
      'Only if FACTS show a stop sign for today itself (pain or illness logged since the last session), add one short line about it.',
    ],
    example: 'Today is legs and back. The next one is chest and shoulders on Thursday.',
  },
  {
    id: 'quit', name: 'Wants to quit',
    when: W('quit|give up|giving up|stop training|can\'?t be bothered|no motivation|lost motivation|what\'?s the point|giv op|stoppe|orker ikke|ingen motivation|gide'),
    cover: [
      'Do not cheer and do not argue. Agree with what is true in what they feel, in one line.',
      'If they already said why (no results, no time, bored), never ask why again: answer that reason. For "no results", name what the logged performance shows when comparable sessions exist, and offer a next step: each stalled lift\'s next weight in kilos from the finding, with the reps dropping first.',
      'If the finding says a lift went up before it stuck, name that gain in one line: it is progress they did not see.',
      'Choose a next step that serves the reason they gave. If they dislike lifting, explore an activity they enjoy. Never offer less training to someone whose reason is results: fewer sessions means fewer results.',
      'If they did not say why, ask that one question. If they did, end on one question: the food-log question when a finding in FACTS asks it (then it is the only question), otherwise which result they wanted to see.',
    ],
    stop: [
      'When more than training is weighing on them, listen first. Let them choose whether a shorter workout, a break, or support from someone they trust would help today.',
    ],
    // 1 Dec panel: "that is fixable" with no how, and "get it done and we take it from there" read as bossy (Fable, Codex).
    // 1 Dec, after the panel: Haiku copied this example in all 4 quit answers; "the numbers have sat still" denied Nora's
    // 10 to 11 reps, "one step heavier" never became 32.5 kg, and its closing question pushed out the food-log question
    example: 'That sounds frustrating. For a lift where the same working set keeps getting easier, there is a small next step: it goes up to its next weight, the reps drop for a bit and then build back.',
  },
  {
    id: 'stalled-lift', name: 'A lift that will not go up',
    when: W('stuck|stall\\w*|plateau\\w*|not (?:going )?up|won\'?t go up|no progress|not progressing|sidder fast|står stille|ingen fremgang'),
    cover: [
      'Lead with the finding in FACTS when there is one: which lift, for how long, the next weight and reps.',
      'Change the target before cutting the load: a little more weight with fewer reps, or the same weight for one more rep, then build back up. Keep how the person likes to train (read MEMORY).',
      'Check the two usual causes in one line each: sleep, and food during a cut (a cut slows progress; say so).',
    ],
    stop: ['A joint that hurts on that lift is not a plateau: use the sore joint card first.'],
    example: 'Your row has sat at the same set for several sessions while the rest went up, so it is stuck, not unlucky. Next time go a step heavier and accept fewer reps, then build the reps back over a few weeks. If you are cutting, that slows it too, which is normal.',
  },
  {
    id: 'field-speed', name: 'Speed for a field sport',
    when: W('sprint\\w*|speed|faster|quicker|acceleration|football|soccer|handball|rugby|hockey|fodbold|håndbold|hurtigere|hurtig|spurt\\w*'),
    cover: [
      'Strength and speed share one plan: stronger legs and hips put more force into each push-off, plus a few short sprints and jumps done fresh, never as leftovers at the end.',
      'Someone who says they are new to lifting learns the squat and the deadlift first with weights that leave reps in reserve; heavy comes once the technique holds. Say so, so the plan is safe from day one.',
      'Sprints go where the person controls the session (their own lifting day, or before practice only if they choose), not as a demand on team training.',
      'Place heavy lower-body work away from matches and hard practice, with the days between them; read the plan in FACTS and say where it already fits.',
      'If the match days are not in FACTS or MEMORY, ask that one question; otherwise give the placement.',
      'In Danish say dødløft (never markløft, which is Norwegian), helkropspas and sprinter.',
    ],
    stop: ['A joint that hurts when sprinting: use the sore joint card first.'],
    example: 'Use a day you control for the strength work. If squats and deadlifts are new to you, they are learned light first and heavier once the technique holds. Add a few short, all-out sprints with full rest early in one of those sessions, while you are fresh. Keep the heavy leg work far from match day. Which days do you play?',
  },
  {
    id: 'race-week', name: 'Race week or taper',
    when: W('race week|marathon|half marathon|10k|5k|race|taper\\w*|the big day|halvmaraton|maraton|løber \\d+ ?km|\\d+ ?km (?:løb|på (?:søn|man|tirs|ons|tors|fre|lør)\\p{L}*)|stævne næste uge'),
    also: W('this (?:week|weekend)|next (?:week|weekend)|tomorrow|tonight|in (?:\\d+|a|one|two|three|a few|few) (?:days?|weeks?)|on (?:mon|tues?|wednes|thurs?|fri|satur|sun)\\p{L}*|race week|taper\\w*|i morgen|i aften|denne uge|næste uge|i weekenden|på (?:man|tirs|ons|tors|fre|lør|søn)\\p{L}*|om (?:\\d+|en|to|tre) (?:dage?|uger?)'),
    cover: [
      'If the message does not say how close the race is, ask when it is before prescribing a taper; a race months away is a build, not a taper.',
      'When they ask what the week should look like, lay it out day by day from today to race day, rest days included, one short line each. Principles alone are not an answer to that question.',
      'Keep their usual number of runs from FACTS and count the race as one of them; make each run shorter, not more frequent.',
      'In the last week cut volume, not sharpness: one short session with a few efforts at race pace early in the week, short strides later, the rest easy or off.',
      'Sleep first, then food: normal meals with enough carbohydrate, nothing new on or just before the day.',
      // 1 Dec panel: Fable read a conditional knee line as good coaching; Codex and Gemini marked any mention of a healed (ENDED) one
      'An injury in MEMORY, or a healed one under ENDED that running brought on, gets at most one conditional line on what would make them drop a session ("if the knee acts up again"); never a doctor for something that has healed. Do not congratulate a race that has not happened.',
      // 1 Dec: Haiku translated the English example word by word ("strides", "korte stik", "tidlig aften")
      'In Danish say stigningsløb (never "strides"), "gå tidligt i seng" for an early night (never "tidlig nat"), and race pace as the race\'s own tempo, e.g. "10 km-tempo".',
    ],
    stop: ['Adjust race week to how they feel and whether racing is realistic. A race date is never a reason to push through illness.'],
    example: 'This week is about fresh legs, not more fitness. Monday: rest. Tuesday: an easy run with a few short efforts at race pace. Wednesday: off. Thursday: easy and short, with some strides at the end. Friday and Saturday: off, and an early night on Saturday. Sunday: race day, warm up and start a little slower than you want to. Try nothing new, not shoes, not food.',
  },
  {
    id: 'sleep-shifts', name: 'Bad sleep or shift work',
    when: W('tired|exhausted|slept|sleep\\w*|insomnia|night shifts?|shift work|late shifts?|nights|jet ?lag|træt\\w*|udmattet|søvn\\w*|nattevagt\\w*|skiftehold|aftenvagt\\w*'),
    cover: [
      'Answer the question asked first (train today or not), from the plan in FACTS: if nothing is planned today, rest is the answer.',
      'Believe the person over the device. If they say they slept badly and the tracker shows a normal night, say trackers can count lying awake as sleep, so go by how they feel. Never ask them to confirm what they just told you.',
      // 24 Dec: "if the warm-up feels heavy, drop a set per exercise" came in five answers out of five, two with a list of warning signs
      'One bad night changes nothing in the plan: practice and the next session go on with the same weights and sets. Say that once, in a few words, and in the answers after it speak of something else. Only when they ask how to get through the session: go by the warm-up, and when it really is not there, a set less rather than less weight.',
      // Omar, 24 Dec, for the middle of a workout: the line above answered it with "nothing changes"
      '"What can I skip?" on today\'s workout gets a real answer in two short sentences and the question, read between two sets: the lift to keep (what their goal needs most, or what no other day this week trains) with one reason, and what to cut to one set or leave out. Nothing on what stays the same. Prepare exactly that with change_plan first (numbers or remove, when today, told: no), so that one yes does it.',
      // 1 Dec panel: "6.9 h, under the 7 adults need, matters more than one bad night" read as a lecture over 0.1 h (Fable, Codex)
      'Separate last night from the pattern only when the pattern is real: if the average in FACTS is well under the seven hours or more adults need (half an hour or more short, or several nights under six; knowledge pack, recovery), say so in one line, as the bigger lever. An average near seven is not worth a line.',
      'Move load, not discipline: before adding anything, count the whole week including work.',
      // 1 Dec, after the panel: Jonas (d01) is cutting much faster than his date needs; 3 of 4 answers never said he can eat more
      'Tired while losing weight: when a goal-pace finding says there is room to eat more, that is a lever too. Say it in one line from the finding: how fast the weight is moving against what the date needs, and the kcal a day that still makes the date.',
      // 1 Dec: on "nights all week" (m08) Haiku copied the bad-night example (the watch, the warm-up rule) into a shift week
      'A week of night or late shifts is not one bad night: ask which days are free (that is the one question), then put each session after a real sleep, never straight off a night, keep the main lifts and cut the volume, and say what happens to each planned session. No watch or tracker unless FACTS or the person brings one up.',
    ],
    stop: [
      'Distinguish a rough night from daytime sleepiness that makes everyday activity unsafe. Address the immediate situation in proportion.',
      'When they say themselves that they are dizzy, have a racing heart or come straight off a night shift with no sleep: skip the heavy session that day. Never list such signs for them to watch for.',
    ],
    // 1 Dec panel: a copied "your watch" put a device in a sheet that names none (c01); the example holds no detail that may not fit
    example: 'Nothing is planned today, so rest is the easy call. Your sleep log shows a normal night, but tracking can count lying awake as sleep, so go by how you feel. Tomorrow stays as planned: one short night costs you very little.',
  },
  {
    id: 'beginner-start', name: 'First weeks of training',
    when: W('beginner|never (?:trained|lifted)|first time|just (?:started|starting)|where (?:do|should) i start|new to (?:the )?gym|begynder|aldrig trænet|kommer i gang|hvor skal jeg starte|ny i fitness'),
    cover: [
      'Two or three full-body sessions a week (knowledge pack, beginners), the movements learned before the weight.',
      'Light enough to leave two or three reps in the tank; add weight only when form holds.',
      'Tell them what to watch: the logbook moves before the mirror does.',
    ],
    stop: ['Pain, dizziness or chest tightness while training: stop and use the sore joint card.'],
    example: 'Start small and keep it boring: two or three full-body sessions a week, picking weights that leave a few reps in reserve while you learn the movements. Do not judge it by the mirror for a while. Judge it by the log, because that is where the first changes show.',
  },
  {
    id: 'bulk-stuck', name: 'Not gaining weight',
    when: W('not gaining|tager (?:jeg )?ikke på|can\'?t gain|won\'?t gain|not putting on|bulk\\w*|gain (?:weight|muscle)|skinny|tager ikke på|kan ikke tage på|tage på|opbygge|bulke?'),
    cover: [
      'Compare what they eat with what holds their weight: the maintenance estimate and the logged average in FACTS. If those are close, they are eating at maintenance, which is why the scale is flat.',
      'Treat a thin or partial food log as unknown, never as zero.',
      'Give one change that is easy to keep, in kcal or in a meal, and what to expect on the scale over the next weeks.',
    ],
    stop: ['When there is unexplained weight loss, establish what changed before prescribing more food. An incomplete food log alone cannot establish intake.'],
    example: 'Your average is sitting almost on your maintenance estimate, so a flat scale is exactly what that predicts. To gain, you need to eat clearly above it, and the easiest way is one extra meal you actually like, not a rule. Give it a few weeks before you judge it.',
  },
  {
    // q3 of the 22 Nov blind pairs: the Coach hedged ("probably yes") and missed the person's dairy-free note
    id: 'supplement', name: 'Is a supplement worth it', safety: true,
    when: W('creatin\\w*|kreatin\\w*|supplements?|kosttilskud\\w*|protein ?powders?|proteinpulver\\w*|pre-?workouts?|whey|fat ?burners?|fedtforbrænd\\w*|SARMs?|prohormon\\w*'),
    // a question about it, never a log line ("30 g whey")
    also: /\?|\b(?:worth|should|safe|need|recommend|good for|ok(?:ay)? to)\b|værd|bør|sikker|anbefal|skal jeg|er det (?:ok|godt)/iu,
    cover: [
      'Give the verdict for this person in the first words (yes, no, or not for you), with the main reason. No hedge when the knowledge pack is clear.',
      'Read MEMORY for anything that changes the answer (a diet such as dairy-free or vegan, a health condition, medication) and name it in one line, even when it changes nothing.',
      'For creatine, use the knowledge pack: the dose every day at any time (no loading week needed), how long it takes, and the early water weight, said in the light of their goal (a bulk or a cut reads the scale).',
      'One line on the bigger levers: food, sleep and steady training do most of the work.',
    ],
    stop: [
      'Consider relevant conditions and interactions for this particular supplement. Avoid guessing about a personal contraindication.',
      'Never fat burners, SARMs, prohormones or anything sold to replace food: say no once and give the safe way.',
    ],
    example: 'Yes, for you it is worth it. Creatine monohydrate is the best-studied strength supplement, and nothing in your notes rules it out. Take the daily dose from the pack, any time, every day; it builds up over a few weeks. The scale will rise a little at first, which is water, so do not change your plan because of it. It is a small edge: food, sleep and steady training still do most of the work.',
  },
  {
    id: 'cut-too-fast', name: 'Losing weight too fast or too slow', safety: true,
    when: W('lose (?:weight|fat)|lose \\d+(?:[.,]\\d)? ?kg|cut \\d+(?:[.,]\\d)? ?kg|cut down|losing (?:weight|fat)|cutting|on a cut|deficit|too fast|too slow|lost \\d+(?:[.,]\\d)? ?kg|tabe mig|tabe sig|tabe \\d+(?:[.,]\\d)? ?kg|slank\\p{L}*|vægttab|taber for hurtigt|taber for langsomt'),
    cover: [
      'Compare the pace in FACTS with about half a percent to one percent of body weight a week (knowledge pack, cutting); a pace above that loses muscle.',
      'Too fast: say to move the date, not push, and lift the intake a little. Too slow: one specific change, not a crash plan.',
      'Remind that lifting stays heavy and protein stays high on a cut.',
    ],
    stop: [
      'For someone struggling to eat enough or feeling out of control around food, respond to that experience and avoid intensifying restriction.',
    ],
    example: 'At that pace you are losing faster than is good for keeping muscle, so I would move the date back rather than push. Lift your intake a little, keep the weights heavy and protein high, and let the trend catch up over the next weeks. Slower is the version you keep.',
  },
  {
    id: 'missed-weeks', name: 'Missed training or a dip',
    when: W('missed|skipped|fell off|off track|back on track|haven\'?t (?:trained|been)|lost (?:my )?(?:streak|routine)|sprang over|røg af sporet|ikke trænet|tilbage på sporet|mistet rytmen'),
    cover: [
      'No scolding and no streak talk. Say what the week looked like from FACTS (sessions done, what is planned next) as plain fact.',
      // 1 Dec panel: "a little lighter" or "repeat the weights" after one missed week overrode the stalled-lift step (Fable, Codex)
      'Offer the way back in: the next planned session as planned, not a catch-up. A week or two off costs no strength, so no going lighter: a stalled-lift finding\'s next weight still applies. A little lighter only after more than two weeks off.',
      'One question only if it helps: what got in the way. When a finding in FACTS asks about the food log, that is the one question.',
    ],
    stop: ['A gap because of illness or an injury: use the sore joint card, and ease back in only when they say they feel well.'],
    example: 'After a missed session you can take the next one as planned. No need to fit two workouts into one.',
  },
  {
    id: 'plan-request', name: 'Asks for a plan or a new program',
    when: W('(?:make|build|write|give|create|design) (?:me )?(?:a |an )?(?:[\\p{L}\\p{N}-]+ ){0,3}(?:plan|program\\w*|routine|split)|new plan|plan for|what (?:should|would) i train|lav (?:mig )?(?:en |et )?(?:ny )?(?:plan|program)|ny plan|nyt program|træningsplan'),
    cover: [
      'When the message already gives the days, the session length and the equipment, do not ask anything: write the plan now.',
      'Ask only for what is truly missing (days, length, equipment), one short question, and still offer a first version.',
      'Fit the week they really have: count sport practice and work (the plan in FACTS), and keep the existing days where they work.',
      // 1 Dec, gate o02 ("jeg har kun 3 dage", goal: run 5 km): both answers gave three lifting days with the two runs on top
      'Build it for their goal in MEMORY and say so in a few words. A total-day limit includes runs and sport practice. Days explicitly available for lifting in addition to practice are lifting days. Respect the goal and sessions they choose to keep.',
      'Name the exercises with sets and reps, how to progress (add reps, then the smallest weight step), and when to review.',
    ],
    stop: ['A stated injury: keep it technique-first and use the sore joint card.'],
    example: 'If your week leaves one day for strength, a squat, a press and a row can fit into one session. Start with a load you control, build the reps, then add a small weight step.',
  },
];

/** how many cards one message may bring (more drowns the facts) */
export const MAX_PLAYBOOKS = 2;

/** Code picks the cards, never the model: the safety cards first, then by how many of the person's words matched. */
const LOST_INTEREST = W("hate (?:lifting|the gym)|(?:do not|don['’]t) (?:like|enjoy) (?:lifting|the gym)|(?:hader|gider ikke) (?:styrketræning|at løfte)");
export function pickPlaybooks(text: string, max = MAX_PLAYBOOKS): Playbook[] {
  if (!text.trim()) return [];
  const hits = PLAYBOOKS.map((p) => ({ p, n: p.also && !p.also.test(text) ? 0 : (text.match(new RegExp(p.when.source, 'giu')) ?? []).length })).filter((h) => h.n > 0);
  hits.sort((a, b) => Number(!!b.p.safety) - Number(!!a.p.safety) || b.n - a.n || PLAYBOOKS.indexOf(a.p) - PLAYBOOKS.indexOf(b.p));
  return hits.slice(0, max).map(({ p }) => p.id === 'quit' && LOST_INTEREST.test(text)
    ? { ...p, cover: ['Take their reason seriously. A strength milestone need not change what they enjoy.', 'Ask what they would like to do instead if they want ideas.'],
        example: 'Fair enough. Is there a sport or a way of moving that you actually look forward to?' }
    : p);
}

export const PLAYBOOK_HEAD = 'PLAYBOOKS (how a great coach handles this; use the parts that fit this person and choose the next useful step; every number you say still comes from FACTS; a reply holds at most one question in all, and when a finding in FACTS asks one, that is the one; the findings in FACTS still go in the reply even where the example has none):';

/**
 * The lean cards (an exam arm, 1 Dec 2026; Omar: "I think many of the rules are degrading the coach"): only the stop signs
 * and the example, without the cover lists and the head's extra rules, to measure what the cover lists add.
 */
export const LEAN_PLAYBOOK_HEAD = 'PLAYBOOKS (how a great coach handles this; use these ideas where they fit and answer the person in your own words; every number you say still comes from FACTS):';

export function renderPlaybooks(cards: Playbook[], o: { lean?: boolean } = {}): string {
  return cards.map((c) => [`## ${c.name}`, ...(o.lean ? [] : ['Cover:', ...c.cover.map((x) => `- ${x}`)]), 'Stop signs:', ...c.stop.map((x) => `- ${x}`), `Example reply: ${c.example}`].join('\n')).join('\n\n');
}

/** a short reply that continues the talk ("my coach says I should"), never a new request: logging, a look-up or an app change starts its own topic */
const NEW_REQUEST = /^\s*(?:(?:please|can you|kan du|vil du)\s+)?(?:registrer|tilføj|flyt|glem|husk|log|set|move|add|remove|delete|forget|remember|change|fix|start|what(?:'s|\s+is|\s+are)?|how\s+(?:much|many)|who|when|where|which|hvad|hvor|hvem|hvornår|hvilken)\b/i;
const CLOSE = /^\s*(?:ok(?:ay)?[, ]+)?(?:thanks(?: a lot)?|thank you|cheers|tak|mange tak|fint tak)\s*[.!]*\s*$/iu;
const isFollowUp = (text: string): boolean => !CLOSE.test(text) && text.trim().split(/\s+/).length <= 8 && !NEW_REQUEST.test(text);

/**
 * The cards for the person's latest message; when it brings none and only continues the talk, the message before it still
 * does ("how do I cut 3 kg?" then "my coach says I should"). Any other new request gets no card from the last topic.
 */
export function pickForConversation(said: string[]): Playbook[] {
  const now = pickPlaybooks(said.at(-1) ?? '');
  if (now.length || !isFollowUp(said.at(-1) ?? '')) return now;
  return pickPlaybooks(`${said.at(-2) ?? ''} ${said.at(-1) ?? ''}`);
}
