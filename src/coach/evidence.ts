/**
 * The Coach's evidence base (draft, 9 Dec 2026; docs/coach/EVIDENCE.md). Knowledge to look up, not rules to obey: each
 * entry is a practical claim in plain words, how strong the evidence is, where experts disagree, and the sources it came
 * from. Code picks at most two entries from what the person just said (like the playbook cards); the model never searches.
 *
 * OFF by default: `coachRequest` adds the picked entries only with `{ evidence: true }`, so the live Coach is unchanged
 * until Omar says yes. The small always-on pack (`knowledge.ts`) stays as it is.
 *
 * Writing rules:
 * - Only what the cited source says. Every source was opened (its abstract or full text) on the `checked` date; nothing
 *   is cited from memory. A line that goes beyond the sources says so ("Reasoning from the above").
 * - Short: a cheap model reads two entries on top of the facts. Claims lead with what to do; numbers are general
 *   guidance for healthy adults, never facts about this person.
 * - No safety rules, checks or disclaimers (Omar, 1 Dec). The brief's one fixed rule (no help with starving, skipped
 *   meals or water cuts) is the only product line here, where a source describes such methods.
 */

export type Strength = 'strong' | 'moderate' | 'limited';
export type Area = 'training' | 'nutrition' | 'supplements' | 'recovery' | 'body-weight' | 'sport';

export interface Ref {
  /** first author et al., short title, journal */
  cite: string;
  year: number;
  kind: 'meta-analysis' | 'umbrella review' | 'position stand' | 'consensus' | 'trial' | 'review';
  /** DOI or the page that was opened */
  url: string;
}

export interface Evidence {
  id: string;
  area: Area;
  topic: string;
  /** what the person says, English and Danish; matched against the latest message only */
  when: RegExp;
  /** the practical claim, one to three short lines */
  claim: string[];
  /** strong = several meta-analyses or a position stand agree; moderate = one meta-analysis or consistent trials; limited = small trials, narrative reviews or exploratory work */
  strength: Strength;
  /** where experts or studies disagree, or what the evidence does not cover */
  disagree?: string;
  refs: Ref[];
  /** the day the claim was last checked against the opened sources (YYYY-MM-DD) */
  checked: string;
}

import { isFollowUp } from './playbooks';

const W = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])`, 'iu');
const doi = (d: string) => `https://doi.org/${d}`;
const CHECKED = '2026-12-09';

// Sources used by more than one entry
const ACSM_2026: Ref = { cite: 'Currier et al., ACSM position stand: resistance training prescription for muscle function, hypertrophy and physical performance in healthy adults, an overview of reviews (Med Sci Sports Exerc)', year: 2026, kind: 'position stand', url: doi('10.1249/MSS.0000000000003897') };
const PELLAND_2026: Ref = { cite: 'Pelland et al., The resistance training dose response: weekly volume and frequency (Sports Med)', year: 2026, kind: 'meta-analysis', url: doi('10.1007/s40279-025-02344-w') };
const ISSN_LOSS_2026: Ref = { cite: 'Aragon et al., ISSN position stand: diets for body weight reduction (J Int Soc Sports Nutr)', year: 2026, kind: 'position stand', url: doi('10.1080/15502783.2026.2740266') };
const ISSN_PROTEIN_2017: Ref = { cite: 'Jäger et al., ISSN position stand: protein and exercise (J Int Soc Sports Nutr)', year: 2017, kind: 'position stand', url: doi('10.1186/s12970-017-0177-8') };
const ISSN_BODYCOMP_2017: Ref = { cite: 'Aragon et al., ISSN position stand: diets and body composition (J Int Soc Sports Nutr)', year: 2017, kind: 'position stand', url: doi('10.1186/s12970-017-0174-y') };
const ISSN_COMBAT_2025: Ref = { cite: 'Ricci et al., ISSN position stand: nutrition and weight cut strategies for MMA and other combat sports (J Int Soc Sports Nutr)', year: 2025, kind: 'position stand', url: doi('10.1080/15502783.2025.2467909') };
const IOC_SUPPS_2018: Ref = { cite: 'Maughan et al., IOC consensus statement: dietary supplements and the high-performance athlete (Br J Sports Med)', year: 2018, kind: 'consensus', url: doi('10.1136/bjsports-2018-099027') };
const IRAKI_2019: Ref = { cite: 'Iraki et al., Nutrition recommendations for bodybuilders in the off-season (Sports)', year: 2019, kind: 'review', url: doi('10.3390/sports7070154') };
const KERKSICK_2017: Ref = { cite: 'Kerksick et al., ISSN position stand: nutrient timing (J Int Soc Sports Nutr)', year: 2017, kind: 'position stand', url: doi('10.1186/s12970-017-0189-4') };
const IVERSEN_2021: Ref = { cite: 'Iversen et al., No time to lift? Time-efficient training for strength and hypertrophy (Sports Med)', year: 2021, kind: 'review', url: doi('10.1007/s40279-021-01490-1') };
const SPIERING_2021: Ref = { cite: 'Spiering et al., Maintaining physical performance: the minimal dose of exercise (J Strength Cond Res)', year: 2021, kind: 'review', url: doi('10.1519/JSC.0000000000003964') };
const PLOTKIN_2022: Ref = { cite: 'Plotkin et al., Progressive overload without progressing load? (PeerJ)', year: 2022, kind: 'trial', url: doi('10.7717/peerj.14142') };
const COLEMAN_2024: Ref = { cite: 'Coleman et al., A one-week deload during resistance training (PeerJ)', year: 2024, kind: 'trial', url: doi('10.7717/peerj.16777') };
const NEDELTCHEVA_2010: Ref = { cite: 'Nedeltcheva et al., Insufficient sleep undermines dietary efforts to reduce adiposity (Ann Intern Med)', year: 2010, kind: 'trial', url: doi('10.7326/0003-4819-153-7-201010050-00006') };

export const EVIDENCE: Evidence[] = [
  // ── Training ──────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'volume', area: 'training', topic: 'How many sets a week',
    when: W('how many sets|sets? (?:a|per) week|weekly sets|volume|more sets|fewer sets|hvor mange sæt|sæt om ugen|ugentlige sæt|volumen|flere sæt|færre sæt'),
    claim: [
      'More weekly sets per muscle brought more growth and strength, with diminishing returns that were more pronounced for strength.',
      'The ACSM review found growth enhanced at 10 or more sets per muscle a week.',
      'For a rough tally, count a set that trains a muscle indirectly (rows for biceps) as half a set; the dose-response review fitted best that way.',
    ],
    strength: 'strong',
    disagree: 'No clear point where growth levels off was found, and the average trend does not tell one person exactly how they will respond.',
    refs: [PELLAND_2026, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'frequency', area: 'training', topic: 'How often to train a muscle',
    when: W('how often|how many times|frequency|split|full[- ]body|upper[/ -]lower|push[/ -]pull|bro split|hvor tit|hvor ofte|helkrop\\p{L}*|split\\p{L}*'),
    claim: [
      'With the same weekly sets, training a muscle more or less often grew it about the same on average; split the sets in whatever way fits the week.',
      'More frequent training may add strength, with diminishing returns; the ACSM review found better strength gains with two or more sessions a week.',
    ],
    strength: 'strong',
    disagree: 'When weekly sets were not matched, more frequent training showed a modest edge for growth, which may partly reflect the extra sets.',
    refs: [{ cite: 'Schoenfeld, Grgic & Krieger, How many times per week should a muscle be trained? (J Sports Sci)', year: 2019, kind: 'meta-analysis', url: doi('10.1080/02640414.2018.1555906') }, PELLAND_2026, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'failure', area: 'training', topic: 'How close to failure',
    when: W('failure|to fail|reps? in reserve|RIR|RPE|how hard|push(?:ing)? harder|til failure|udmattelse|reps i reserve|hvor hårdt|grænsen'),
    claim: [
      'Sets do not need to go to failure: the review found no clear growth advantage for true failure over stopping short.',
      'An exploratory analysis linked stopping closer to failure with more growth, while strength gains were similar across a wide range of reps left in reserve.',
    ],
    strength: 'moderate',
    disagree: 'Reps in reserve were estimated from study descriptions, so the exact best stopping point is unclear; another review suggested the link with growth may not be linear.',
    refs: [{ cite: 'Refalo et al., Proximity-to-failure and muscle hypertrophy (Sports Med)', year: 2023, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01784-y') }, { cite: 'Robinson et al., Dose-response of proximity to failure, strength and hypertrophy (Sports Med)', year: 2024, kind: 'meta-analysis', url: doi('10.1007/s40279-024-02069-2') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'load', area: 'training', topic: 'Heavy or light weights, rep ranges',
    when: W('heavy (?:or|vs\\.?) light|light (?:or|vs\\.?) heavy|lift heavy|go heavy|light weights?|rep range|how many reps|high reps|low reps|1RM|one rep max|tunge vægte|lette vægte|mange gentagelser|få gentagelser|hvor mange gentagelser'),
    claim: [
      'Muscles grew about the same from light to heavy loads when sets were taken to failure (as in the studies).',
      'For maximal strength, the ACSM review found better gains with heavy loads (about 80% of the one-rep max or more), 2–3 sets, a full range of motion, and the lift early in the session.',
    ],
    strength: 'strong',
    disagree: 'The heavy-load edge showed on a tested one-rep max, not on isometric strength, and moderate loads also beat light ones for strength; these reviews did not compare loads on comfort or time.',
    refs: [{ cite: 'Schoenfeld et al., Low- vs high-load resistance training (J Strength Cond Res)', year: 2017, kind: 'meta-analysis', url: doi('10.1519/JSC.0000000000002200') }, { cite: 'Lopez et al., Resistance training load effects on hypertrophy and strength (Med Sci Sports Exerc)', year: 2021, kind: 'meta-analysis', url: doi('10.1249/MSS.0000000000002585') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'progression', area: 'training', topic: 'Progressing: add weight or add reps',
    when: W('progress\\w*|overload|add weight|increase (?:the )?weight|go up in weight|more reps|lægge vægt på|øge vægten|progression\\p{L}*|flere gentagelser'),
    claim: [
      'Keep making sets harder over time: adding reps at the same weight and adding weight at the same reps both worked over 8 weeks in trained lifters.',
      'The small differences between the two (weight for strength, reps for one muscle\'s growth) were uncertain (both could be zero), so either is a reasonable choice.',
    ],
    strength: 'limited',
    disagree: 'One 8-week trial on the legs; longer and upper-body data are missing. The ACSM stand supports progressive training in general, not this comparison.',
    refs: [PLOTKIN_2022, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'stalled', area: 'training', topic: 'A stalled lift',
    when: W('stall\\w*|plateau\\w*|stuck|not progressing|no progress|står stille|går i stå|sidder fast|ingen fremgang|plateau'),
    claim: [
      'Options with evidence behind them, none proven as a plateau fix: more weekly sets (size and strength, diminishing returns), more frequent training for that lift (strength, diminishing returns), or adding reps instead of weight.',
      'Acute sleep loss can lower performance, and in a small diet trial short sleep raised fat-free mass loss. Neither shows what stalled a given lift; the person\'s own logs (sleep, food, a cut) say whether either applies.',
    ],
    strength: 'limited',
    disagree: 'None of the cited studies tests a fix for a stalled lift; these are drawn from related findings, which describe averages, not one lifter.',
    refs: [PELLAND_2026, PLOTKIN_2022, { cite: 'Craven et al., Effects of acute sleep loss on physical performance (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01706-y') }, NEDELTCHEVA_2010],
    checked: CHECKED,
  },
  {
    id: 'deload', area: 'training', topic: 'Deloads',
    when: W('deload\\w*|easy week|rest week|week off|aflast\\p{L}*|deload\\p{L}*|let uge|hvileuge|uge fri'),
    claim: [
      'A deload is a period of easier training meant to reduce fatigue. In one trial on trained lifters, a full week off mid-program gave no clear difference in leg growth but smaller leg strength gains than training straight through.',
      'Coaches agree on the purpose; how often and how to deload is mostly experience, not data.',
    ],
    strength: 'limited',
    disagree: 'The trial tested a fixed week of no training in a 9-week program, not a lighter week or a break taken when fatigued; readiness to train slightly favoured training straight through.',
    refs: [COLEMAN_2024, { cite: 'Bell et al., Integrating deloading into strength and physique training, Delphi consensus (Sports Med Open)', year: 2023, kind: 'consensus', url: doi('10.1186/s40798-023-00633-0') }],
    checked: CHECKED,
  },
  {
    id: 'rest-between-sets', area: 'training', topic: 'Rest between sets',
    when: W('rest between|rest time|how long (?:to|should I) rest|between sets|pause mellem|hvile mellem|hvor længe skal jeg hvile|pauser?'),
    claim: [
      'Resting more than about 60 seconds between sets may give a small edge for growth; no clear extra benefit was found past about 90 seconds.',
      'Short on time: supersets, drop sets and rest-pause roughly halve the time at the same volume, probably better suited to growth than to strength.',
    ],
    strength: 'moderate',
    disagree: 'The rest data are for muscle growth, not heavy strength work, and the 90 seconds is not a cap for heavy lifts. Long-term results with supersets need more research.',
    refs: [{ cite: 'Singer et al., Give it a rest: inter-set rest and muscle hypertrophy (Front Sports Act Living)', year: 2024, kind: 'meta-analysis', url: doi('10.3389/fspor.2024.1429789') }, IVERSEN_2021],
    checked: CHECKED,
  },
  {
    id: 'short-on-time', area: 'training', topic: 'Short on time',
    when: W('no time|short on time|busy|\\d+ min(?:utes)?(?: left)?|quick (?:workout|session)|minimum|travel\\w*|ingen tid|travl|kort tid|minutter|hurtigt pas|på farten'),
    claim: [
      'The time-efficient core: a squat or leg press, an upper-body pull and an upper-body push, full movements (lift and lower), at least 4 hard sets per muscle a week with a weight you can lift 6–15 times (15–40 reps if taken to failure).',
      'Supersets and drop sets roughly halve lifting time at the same volume; use an exercise-specific warm-up, and prioritise stretching only if flexibility is a goal.',
      'To hold what you have through a busy stretch, younger adults kept strength and size for up to 32 weeks with one session a week and one set per exercise, as long as the load stayed as heavy relative to their strength.',
    ],
    strength: 'limited',
    disagree: 'Both sources are narrative reviews. There is too little data for a maintenance dose for athletes; older adults may need two sessions a week and 2–3 sets to keep size.',
    refs: [IVERSEN_2021, SPIERING_2021],
    checked: CHECKED,
  },
  {
    id: 'time-off', area: 'training', topic: 'Time off and coming back',
    when: W('time off|break from (?:the )?gym|missed (?:a |two |three |\\d+ )?weeks?|coming back|after (?:a )?break|lose (?:my )?(?:gains|muscle|strength)|pause fra|pause|kommer tilbage|mister (?:jeg )?(?:muskler|styrke)|ferie'),
    claim: [
      'In breaks under about 4 weeks, strength losses are generally limited, while endurance can drop quickly, especially in highly trained athletes.',
      'During lockdowns, athletes\' endurance-related fitness got worse while maximal strength and body weight stayed relatively stable.',
    ],
    strength: 'limited',
    disagree: 'The detraining review is old and the lockdown evidence is very low certainty; how fast fitness returns was not covered by these sources.',
    refs: [{ cite: 'Mujika & Padilla, Detraining, part I: short term insufficient training stimulus (Sports Med)', year: 2000, kind: 'review', url: doi('10.2165/00007256-200030020-00002') }, { cite: 'Washif et al., Fitness and body composition of athletes after COVID-19 lockdown (Biol Sport)', year: 2026, kind: 'meta-analysis', url: doi('10.5114/biolsport.2026.153307') }, COLEMAN_2024],
    checked: CHECKED,
  },
  {
    id: 'exercise-choice', area: 'training', topic: 'Machines or free weights, exercise choice',
    when: W('machines?|free weights?|barbell|dumbbells?|smith|cable\\w*|which exercises?|best exercise|exercise choice|maskine\\p{L}*|frie vægte|stang|håndvægte|kabel\\p{L}*|hvilke øvelser|bedste øvelse'),
    claim: [
      'No clear difference was found between machines and free weights for growth or overall strength; strength gains tend to show most on the kind of equipment you train with.',
      'Pick by goal, equipment and liking: equipment type and exercise complexity did not consistently change results in the ACSM review.',
      'Full range of motion beat partial range for strength and for leg growth.',
    ],
    strength: 'strong',
    disagree: 'Range of motion is debated, and these summaries do not report partial reps at long muscle lengths separately.',
    refs: [{ cite: 'Haugen et al., Free-weight vs machine-based strength training (BMC Sports Sci Med Rehabil)', year: 2023, kind: 'meta-analysis', url: doi('10.1186/s13102-023-00713-4') }, { cite: 'Pallarés et al., Effects of range of motion on resistance training adaptations (Scand J Med Sci Sports)', year: 2021, kind: 'meta-analysis', url: doi('10.1111/sms.14006') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'sport-and-lifting', area: 'sport', topic: 'Lifting alongside a sport or cardio',
    when: W('wrestl\\w*|practice|concurrent|interference|cardio|football|same day|bryd\\p{L}*|kondition\\p{L}*|fodbold|samme dag'),
    claim: [
      'Across 43 studies, adding aerobic training to the same lifting program showed no clear reduction in muscle growth or maximal strength gains.',
      'Explosive-strength gains (jumps, power) were smaller on average, mostly when both were done in the same session; with 3 hours or more between them the difference was not significant.',
    ],
    strength: 'moderate',
    disagree: 'The studies used running and cycling, not wrestling, so applying them to mat practice is an extrapolation; the 3-hour result is not a proven minimum gap.',
    refs: [{ cite: 'Schumann et al., Compatibility of concurrent aerobic and strength training (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-021-01587-7') }],
    checked: CHECKED,
  },
  {
    id: 'cardio-fat-loss', area: 'training', topic: 'Cardio for fat loss: intervals or steady',
    when: W('HIIT|intervals?|steady state|cardio (?:for|to) (?:lose|burn)|burn fat|fat burning|intervaller|forbrænd\\p{L}*|fedtforbrænding'),
    claim: [
      'Intervals and steady cardio cut about the same fat in adults with overweight over about 10 weeks; intervals took about 40% less time.',
      'The fat loss was modest. In those trials, running cut fat and cycling did not, which does not prove cycling cannot help.',
    ],
    strength: 'moderate',
    disagree: 'Studied in adults aged 18–45 with overweight or obesity, so lean athletes may differ. For fat loss, the energy deficit is what drives it.',
    refs: [{ cite: 'Wewege et al., HIIT vs moderate-intensity training on body composition (Obes Rev)', year: 2017, kind: 'meta-analysis', url: doi('10.1111/obr.12532') }, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'menstrual-cycle', area: 'training', topic: 'Training and the menstrual cycle',
    when: W('my period|on (?:my|her) period|menstrua\\w*|cycle phase|luteal|follicular|menstruation|cyklus|ægløsning'),
    claim: [
      'Current evidence shows no clear effect of menstrual cycle phase on strength in a session or on gains from lifting, and does not justify routinely planning lifting around phases.',
    ],
    strength: 'limited',
    disagree: 'The underlying studies often did not verify cycle phase well and the reviews disagree, so small effects cannot be ruled out; an average says nothing against adjusting to how someone feels that day.',
    refs: [{ cite: 'Colenso-Semple et al., No influence of menstrual cycle phase on strength or adaptations to resistance training (Front Sports Act Living)', year: 2023, kind: 'umbrella review', url: doi('10.3389/fspor.2023.1054542') }],
    checked: CHECKED,
  },

  // ── Nutrition ─────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'fat-loss-basics', area: 'nutrition', topic: 'What makes fat loss work',
    when: W('lose fat|fat loss|lose weight|weight loss|keto\\w*|low[- ]carb|intermittent fasting|fasting|16:8|meal frequency|how many meals|tabe (?:mig|fedt|vægt)|vægttab|fedttab|faste|lavkulhydrat|hvor mange måltider'),
    claim: [
      'Fat loss is driven by a sustained calorie deficit. Low-fat, low-carb and everything between work about equally; pick what you can keep.',
      'Intermittent fasting did no better than an ordinary daily deficit on average, and lost slightly more fat-free mass; how many meals a day hardly matters for fat loss.',
      'Lifting and enough protein are what protect muscle in a deficit, whatever the diet; for active people, spreading protein over at least three meals may help too.',
    ],
    strength: 'strong',
    disagree: 'Keto can show a bigger drop in fat-free mass partly because water and glycogen shift, especially in short trials. App policy, not a finding: Aven never plans fasting days or skipped meals (the brief).',
    refs: [ISSN_LOSS_2026, { cite: 'Schroor et al., Intermittent vs continuous energy restriction (Adv Nutr)', year: 2024, kind: 'meta-analysis', url: doi('10.1016/j.advnut.2023.10.003') }],
    checked: CHECKED,
  },
  {
    id: 'cut-pace', area: 'nutrition', topic: 'How fast to cut',
    when: W('how fast|too fast|(?:kg|%) (?:a|per) week|rate of (?:weight )?loss|aggressive|crash diet|deficit|cut(?:ting)? \\d|how (?:much|many kg) (?:can|should) I lose|hvor hurtigt|for hurtigt|(?:kg|%) om ugen|underskud|kalorieunderskud'),
    claim: [
      'Athletes are advised to lose about 0.5–1% of body weight a week; a slower rate may keep lean mass better in leaner people.',
      'In elite athletes who kept lifting, those losing about 0.7% a week gained lean mass (about 2%) while those losing about 1% a week did not; the authors favoured the slower rate for lean mass and strength.',
      'Very low-calorie diets lose weight faster short term but show no long-term edge and may cost more lean mass.',
    ],
    strength: 'moderate',
    disagree: 'People with more body fat can use a bigger deficit. The rate comparison is one small trial (24 athletes) where the slower group also dieted longer.',
    refs: [ISSN_LOSS_2026, { cite: 'Garthe et al., Two weight-loss rates in elite athletes (Int J Sport Nutr Exerc Metab)', year: 2011, kind: 'trial', url: doi('10.1123/ijsnem.21.2.97') }, ISSN_BODYCOMP_2017],
    checked: CHECKED,
  },
  {
    id: 'protein-amount', area: 'nutrition', topic: 'How much protein',
    when: W('how much protein|enough protein|protein (?:target|intake|goal|per day|a day|requirements?)|g/kg|kidneys?|hvor meget protein|nok protein|proteinmål|proteinindtag|nyre\\p{L}*'),
    claim: [
      'With lifting, the extra lean-mass gain from more protein levelled off at about 1.6 g per kg of body weight a day on average; 1.6–2.2 g/kg may optimise muscle building.',
      'Lean lifters in a deficit may keep more lean mass at about 1.9–3.2 g/kg. For the general population, 1.2–1.6 g/kg supports weight loss and health.',
      'The daily total matters more than how it is split. Concerns about kidney, liver or bone harm from high protein lack evidence in healthy people.',
    ],
    strength: 'strong',
    disagree: '1.6 g/kg is a group average; the 2017 ISSN stand calls 1.4–2.0 g/kg sufficient for most, and the evidence that over 3 g/kg helps body composition is preliminary.',
    refs: [{ cite: 'Morton et al., Protein supplementation and resistance training gains (Br J Sports Med)', year: 2018, kind: 'meta-analysis', url: doi('10.1136/bjsports-2017-097608') }, ISSN_LOSS_2026, ISSN_PROTEIN_2017],
    checked: CHECKED,
  },
  {
    id: 'protein-meals', area: 'nutrition', topic: 'Protein per meal and timing',
    when: W('per meal|in one meal|absorb|at once|anabolic window|before or after|after (?:the |my )?(?:gym|workout|training)|post[- ]workout|pre[- ]workout|before bed|casein|timing|per måltid|på én gang|efter træning|før træning|før sengetid|kasein'),
    claim: [
      'About 0.4 g/kg at each of four meals is one way to reach 1.6 g/kg a day; for active people in a sustained deficit, three or more protein-rich meals may help keep lean mass.',
      'The body does use big servings: 100 g at once gave a larger and longer (12 h+) muscle-building response than 25 g.',
      'Before or after training both work; the effect of a session lasts at least 24 hours. A 30–40 g casein serving before sleep raises overnight muscle building.',
    ],
    strength: 'moderate',
    disagree: 'The daily total comes first. The 100 g and bedtime findings measure short-term responses, not extra muscle over months; per-serving advice varies with age.',
    refs: [{ cite: 'Schoenfeld & Aragon, How much protein can the body use in a single meal? (J Int Soc Sports Nutr)', year: 2018, kind: 'review', url: doi('10.1186/s12970-018-0215-1') }, { cite: 'Trommelen et al., The anabolic response to protein has no upper limit (Cell Rep Med)', year: 2023, kind: 'trial', url: doi('10.1016/j.xcrm.2023.101324') }, ISSN_PROTEIN_2017, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'bulk', area: 'nutrition', topic: 'Bulking: how fast to gain',
    when: W('bulk\\w*|gain weight|surplus|put on (?:size|weight|muscle)|lean bulk|dirty bulk|tage på|overskud|kalorieoverskud|bulk'),
    claim: [
      'One review suggests a 10–20% calorie surplus and a gain of about 0.25–0.5% of body weight a week for newer lifters, less for advanced ones.',
      'In one small trial of trained lifters, a 15% surplus raised skinfold thickness (a fat marker) more than maintenance, with no clear difference in muscle thickness or squat strength (bench strength did rise more).',
    ],
    strength: 'limited',
    disagree: 'The best surplus is unknown: the numbers come from a narrative review and an 8-week trial with 17 finishers. A surplus can help muscle building, but how much, if any, is needed is open.',
    refs: [IRAKI_2019, { cite: 'Helms et al., Small and large energy surpluses in resistance-trained lifters (Sports Med Open)', year: 2023, kind: 'trial', url: doi('10.1186/s40798-023-00651-y') }, { cite: 'Slater et al., Is an energy surplus required to maximize hypertrophy? (Front Nutr)', year: 2019, kind: 'review', url: doi('10.3389/fnut.2019.00131') }],
    checked: CHECKED,
  },
  {
    id: 'carbs-fat', area: 'nutrition', topic: 'Carbs and fat',
    when: W('carbs?|carbohydrates?|fat intake|how much fat|low[- ]fat|testosterone|glycogen|kulhydrat\\p{L}*|fedt(?:indtag)?|testosteron|glykogen'),
    claim: [
      'For lifters building muscle, one review suggests about 0.5–1.5 g of fat per kg a day and the rest of the calories mostly from carbs (at least 3–5 g/kg).',
      'Men on lower-fat diets had modestly lower testosterone than on higher-fat diets in intervention studies.',
      'Fast carb refuelling is advised when glycogen must be restored in under 4 hours; 8–12 g carbs per kg a day maximises glycogen stores, which high-volume training depletes most.',
    ],
    strength: 'moderate',
    disagree: 'The macro targets are guidance for natural bodybuilders, not proven minimums. The testosterone finding comes from 6 small studies, and whether the drop matters for gains was not tested.',
    refs: [IRAKI_2019, { cite: 'Whittaker & Wu, Low-fat diets and testosterone in men (J Steroid Biochem Mol Biol)', year: 2021, kind: 'meta-analysis', url: doi('10.1016/j.jsbmb.2021.105878') }, KERKSICK_2017],
    checked: CHECKED,
  },
  {
    id: 'diet-plateau', area: 'nutrition', topic: 'Diet plateaus, slowing metabolism, diet breaks',
    when: W('metabolism|starvation mode|metabolic|adaptive|diet break|refeed|stopped losing|not losing|plateau|stofskifte|diætpause|taber mig ikke|står stille'),
    claim: [
      'Energy spent can fall in a diet. "Adaptive thermogenesis" (resting energy use falling beyond what body-composition changes predict) is not inevitable and may lessen once weight is stable.',
      'An apparent stall can be short-term water and glycogen, a recomposition, or more eaten than logged (under-reporting is common); check the trend and other measures before changing the plan.',
      'Diet breaks gave no clear body-composition difference from continuous dieting; in lifters they saved about 11 kcal a day of resting energy expenditure.',
    ],
    strength: 'moderate',
    disagree: 'In men with obesity (MATADOR), two-week breaks at maintenance lost more fat, but over 30 weeks instead of 16, so breaks did not make fat loss faster per week.',
    refs: [ISSN_LOSS_2026, { cite: 'Byrne et al., Intermittent energy restriction improves weight loss efficiency: the MATADOR study (Int J Obes)', year: 2018, kind: 'trial', url: doi('10.1038/ijo.2017.206') }],
    checked: CHECKED,
  },
  {
    id: 'hydration', area: 'nutrition', topic: 'Hydration',
    when: W('hydrat\\w*|dehydrat\\w*|drink(?:ing)? enough|how much (?:water )?(?:to |should I )?drink|sweat\\w*|electrolytes?|væske\\p{L}*|drikke? nok|hvor meget skal jeg drikke|sved|elektrolytter'),
    claim: [
      'Start training hydrated, and during training aim not to lose more than about 2% of body weight to sweat, to avoid impaired performance.',
      'Sweat rates differ a lot between people: weigh before and after a session to learn yours, then replace the fluid and salt afterwards.',
      'Drinks with electrolytes and carbs can beat water alone under certain circumstances.',
    ],
    strength: 'strong',
    disagree: 'One fixed amount of water does not fit everyone, because sweat rates and sweat salt differ widely; the stand advises a personal plan.',
    refs: [{ cite: 'Sawka et al., ACSM position stand: exercise and fluid replacement (Med Sci Sports Exerc)', year: 2007, kind: 'position stand', url: doi('10.1249/mss.0b013e31802ca597') }],
    checked: CHECKED,
  },
  {
    id: 'alcohol', area: 'nutrition', topic: 'Alcohol after training',
    when: W('alcohol|beer|drinks?|drunk|party|hangover|alkohol|øl|fest|druk|tømmermænd'),
    claim: [
      'After one workout, about 12 standard drinks lowered muscle protein synthesis (the building rate, not measured muscle gain) over the next hours by 24% even with whey, and by 37% with carbs instead of whey, compared with whey alone.',
    ],
    strength: 'limited',
    disagree: 'One small lab study (8 men) at a high dose and one workout: muscle building still rose above rest, long-term growth was not measured, and it says nothing about a beer or two.',
    refs: [{ cite: 'Parr et al., Alcohol ingestion impairs post-exercise muscle protein synthesis (PLoS One)', year: 2014, kind: 'trial', url: doi('10.1371/journal.pone.0088384') }],
    checked: CHECKED,
  },

  // ── Supplements ──────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'supplements-overview', area: 'supplements', topic: 'Which supplements work',
    when: W('supplements?|pre[- ]?workout|BCAAs?|beta[- ]?alanine|nitrate|beetroot|fat burners?|booster|kosttilskud|tilskud|rødbede\\p{L}*|fedtforbrænder'),
    claim: [
      'Only a few performance supplements have good evidence, among them caffeine, creatine, some buffering agents (such as beta-alanine) and nitrate. Check the diet before adding any, and try one in training before a competition.',
      'Beta-alanine (4–6 g a day for at least 2–4 weeks) can help efforts of 1–4 minutes; it can tingle, which split doses reduce. Nitrate can improve time to exhaustion and muscular endurance, but effects vary.',
      'A 2017 review found no human study measuring muscle building after BCAAs alone and called the claim that they stimulate it unwarranted.',
    ],
    strength: 'moderate',
    disagree: 'Strength of evidence differs by product: consensus for the shortlist, low-quality reviews for nitrate, one narrative review for BCAAs. Responses vary between people, and supplements can contain banned substances, which matters for tested athletes.',
    refs: [IOC_SUPPS_2018, { cite: 'Trexler et al., ISSN position stand: beta-alanine (J Int Soc Sports Nutr)', year: 2015, kind: 'position stand', url: doi('10.1186/s12970-015-0090-y') }, { cite: 'Poon et al., Dietary nitrate and exercise performance, umbrella review (Sports Med)', year: 2025, kind: 'umbrella review', url: doi('10.1007/s40279-025-02194-6') }, { cite: 'Wolfe, Branched-chain amino acids and muscle protein synthesis: myth or reality? (J Int Soc Sports Nutr)', year: 2017, kind: 'review', url: doi('10.1186/s12970-017-0184-9') }],
    checked: CHECKED,
  },
  {
    id: 'creatine', area: 'supplements', topic: 'Creatine',
    when: W('creatine|kreatin'),
    claim: [
      'Creatine is one of the few supplements with good evidence for performance and training adaptations; creatine monohydrate at 3–5 g a day is the usual dose.',
      'Doses up to 30 g a day for five years were safe and well tolerated in healthy people (that is the safety data, not a dose to take).',
    ],
    strength: 'strong',
    disagree: 'Responses to performance supplements vary between people.',
    refs: [{ cite: 'Kreider et al., ISSN position stand: safety and efficacy of creatine (J Int Soc Sports Nutr)', year: 2017, kind: 'position stand', url: doi('10.1186/s12970-017-0173-z') }, IOC_SUPPS_2018, IRAKI_2019],
    checked: CHECKED,
  },
  {
    id: 'caffeine', area: 'supplements', topic: 'Caffeine',
    when: W('caffeine|coffee|energy drinks?|monster|red bull|koffein|kaffe|energidrik\\p{L}*'),
    claim: [
      'Caffeine at 3–6 mg per kg improves strength, sprint and especially endurance performance; about an hour before is the usual timing, 2 mg/kg may already work, and 9 mg/kg often brings side effects without being needed.',
      'To avoid losing sleep, a review estimated a coffee (about 107 mg) at least 9 hours before bed and a typical pre-workout (about 220 mg) at least 13 hours before.',
    ],
    strength: 'strong',
    disagree: 'People differ a lot in response and in how it hits their sleep; the bedtime cut-offs come from one meta-analysis, not a guarantee for one person.',
    refs: [{ cite: 'Guest et al., ISSN position stand: caffeine and exercise performance (J Int Soc Sports Nutr)', year: 2021, kind: 'position stand', url: doi('10.1186/s12970-020-00383-4') }, { cite: 'Gardiner et al., The effect of caffeine on subsequent sleep (Sleep Med Rev)', year: 2023, kind: 'meta-analysis', url: doi('10.1016/j.smrv.2023.101764') }],
    checked: CHECKED,
  },

  // ── Recovery and sleep ────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'sleep-amount', area: 'recovery', topic: 'How much sleep',
    when: W('how much sleep|how many hours (?:of sleep|should i sleep|do i need)|enough sleep|more sleep|sleep (?:more|longer|need\\w*)|hours of sleep|sleep (?:and|for) (?:recovery|gains|muscle\\w*|performance)|hvor meget søvn|nok søvn|mere søvn|timers søvn|sove mere|sove længere'),
    claim: [
      'Adults aged 18–60 are advised to sleep 7 or more hours a night regularly for health; for athletes, the expert consensus favours each person\'s own sleep need over one fixed number.',
      'Basketball players who slept about 2 hours more a night for 5–7 weeks sprinted faster and shot better.',
      'In a two-week diet, 5.5 instead of 8.5 hours in bed lost less fat and more fat-free mass.',
    ],
    strength: 'limited',
    disagree: 'The extension and diet trials were tiny (11 and 10 people, the first with no control group); the 7-hour advice is a health consensus, not a performance threshold.',
    refs: [{ cite: 'Watson et al., Recommended amount of sleep for a healthy adult, AASM/SRS consensus (J Clin Sleep Med)', year: 2015, kind: 'consensus', url: doi('10.5664/jcsm.4758') }, { cite: 'Walsh et al., Sleep and the athlete: 2021 expert consensus (Br J Sports Med)', year: 2021, kind: 'consensus', url: doi('10.1136/bjsports-2020-102025') }, { cite: 'Mah et al., Sleep extension and athletic performance (Sleep)', year: 2011, kind: 'trial', url: doi('10.5665/SLEEP.1132') }, NEDELTCHEVA_2010],
    checked: CHECKED,
  },
  {
    id: 'bad-night', area: 'recovery', topic: 'Training after a bad night',
    when: W('bad night|slept badly|barely slept|slept (?:only )?\\d|no sleep|didn\'?t sleep|short night|little sleep|only slept|nap\\w*|sov dårligt|sov ikke|dårlig nat|kort nat|lur'),
    claim: [
      'Across studies with 6 hours of sleep or less (including none), performance fell about 8% on average, more the longer people had been awake after no sleep or an early wake-up; morning tests were largely unaffected, afternoon and evening ones were not.',
      'After normal sleep or partial sleep loss, daytime naps improved physical and mental performance, most with naps of 30 to under 60 minutes and when testing came more than an hour after waking.',
    ],
    strength: 'moderate',
    disagree: 'The 8% is an average, not a forecast for one person, and going to bed late (rather than waking early) showed no consistent drop. The nap trials were in young men only.',
    refs: [{ cite: 'Craven et al., Effects of acute sleep loss on physical performance (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01706-y') }, { cite: 'Mesas et al., Daytime napping and sport performance (Br J Sports Med)', year: 2023, kind: 'meta-analysis', url: doi('10.1136/bjsports-2022-106355') }],
    checked: CHECKED,
  },
  {
    id: 'recovery-tools', area: 'recovery', topic: 'Soreness, ice baths, massage',
    when: W('sore\\w*|DOMS|ice bath|cold (?:plunge|water)|cryo\\w*|massage|foam roll\\w*|compression|recovery|ømme?|isbad|koldt bad|kuldebad|massage|restitution'),
    claim: [
      'For soreness and feeling fatigued, massage worked best; active recovery, compression, water immersion and cryotherapy also reduced soreness.',
      'In one 12-week trial, men who took a 10-minute cold-water bath after every lifting session gained less muscle and strength than with active recovery; if growth is the goal, don\'t make it a routine after every session.',
    ],
    strength: 'moderate',
    disagree: 'The growth finding is one trial in 21 men, and occasional or delayed ice baths were not tested; feeling less sore is not proof of faster recovery.',
    refs: [{ cite: 'Dupuy et al., Post-exercise recovery techniques, soreness and fatigue (Front Physiol)', year: 2018, kind: 'meta-analysis', url: doi('10.3389/fphys.2018.00403') }, { cite: 'Roberts et al., Post-exercise cold water immersion attenuates adaptations to strength training (J Physiol)', year: 2015, kind: 'trial', url: doi('10.1113/JP270570') }],
    checked: CHECKED,
  },

  // ── Body weight ───────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'scale-noise', area: 'body-weight', topic: 'Reading a noisy scale',
    when: W('scale|weighed|weight (?:went|is|jumped) up|gained \\d+ ?kg|heavier|water weight|bloat\\w*|fluctuat\\w*|body fat|min vægt|vægten (?:er|steg|gik)|vejede|tungere|vandvægt|svinger|fedtprocent'),
    claim: [
      'Water and glycogen shifts move the scale without any change in fat: in a small study each gram of muscle glycogen restored came with at least 3 g of water.',
      'In a large cohort, weight swung about 0.35% across the week (up at weekends, down on weekdays), and rose about 1.35% over Christmas, which was not fully lost in the months after.',
      'Judge trends over weeks and with more than one measure (waist, lifts, body composition); every body-composition method has limits.',
    ],
    strength: 'limited',
    disagree: 'The weekly figures come from one weight-loss maintenance cohort, the glycogen ratio from 9 people; no source sets the best averaging window.',
    refs: [{ cite: 'Turicchi et al., Weekly, seasonal and holiday body weight fluctuation patterns (PLoS One)', year: 2020, kind: 'trial', url: doi('10.1371/journal.pone.0232152') }, { cite: 'Fernández-Elías et al., Muscle water and glycogen recovery (Eur J Appl Physiol)', year: 2015, kind: 'trial', url: doi('10.1007/s00421-015-3175-z') }, ISSN_BODYCOMP_2017, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'self-weighing', area: 'body-weight', topic: 'How often to weigh',
    when: W('how often (?:to|should I) weigh|weigh (?:myself )?(?:daily|every day|weekly)|hvor tit skal jeg veje|veje mig'),
    claim: [
      'Weighing yourself may help as part of a weight-loss plan; there is too little evidence that weighing alone works, and daily versus weekly weighing showed no clear difference.',
    ],
    strength: 'moderate',
    disagree: 'Only one trial tested weighing alone. Programs with accountability lost more, but that comparison does not prove accountability caused it.',
    refs: [{ cite: 'Madigan et al., Is self-weighing an effective tool for weight loss? (Int J Behav Nutr Phys Act)', year: 2015, kind: 'meta-analysis', url: doi('10.1186/s12966-015-0267-4') }],
    checked: CHECKED,
  },

  // ── Sport: weight class ───────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'weight-class', area: 'sport', topic: 'Making a weight class',
    when: W('weight class|weigh[- ]?ins?|make weight|making weight|vægtklasse\\p{L}*|indvejning\\p{L}*|klare vægten'),
    claim: [
      'Plan a gradual descent toward the class during the preparation weeks and keep protein high to hold lean mass; during the descent the ISSN sets floors of about 3–4 g/kg carbs, 1.2–2.0 g/kg protein and 0.5–1.0 g/kg fat a day.',
      'The hours between weigh-in and the match matter: the ISSN advises rehydrating and refuelling after weigh-in to help limit the performance drop.',
      'The ISSN lists creatine, beta-alanine, HMB and caffeine as able to support performance and/or recovery around training and competition.',
    ],
    strength: 'strong',
    disagree: 'The ISSN combat stand describes supervised water cuts and says the long-term effects of repeated cuts are unknown; the AAP\'s summary of US high-school rules caps loss at 1.5% a week, bans rapid weight loss and calls dehydration cutting potentially life-threatening. App policy, not a finding: Aven never plans water cuts (the brief).',
    refs: [ISSN_COMBAT_2025, { cite: 'American Academy of Pediatrics, Cutting weight: a major problem in wrestling (HealthyChildren.org)', year: 2014, kind: 'review', url: 'https://www.healthychildren.org/English/healthy-living/sports/Pages/Cutting-Weight-A-Major-Problem-in-Wrestling.aspx' }],
    checked: CHECKED,
  },
];

/** at most this many entries per message: two keeps the prompt short for the cheap brain */
export const MAX_EVIDENCE = 2;

/** Code picks, never the model: by how many of the person's words matched, then by list order. */
export function pickEvidence(text: string, max = MAX_EVIDENCE): Evidence[] {
  if (!text.trim()) return [];
  return EVIDENCE.map((e) => ({ e, n: (text.match(new RegExp(e.when.source, 'giu')) ?? []).length }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n || EVIDENCE.indexOf(a.e) - EVIDENCE.indexOf(b.e))
    .slice(0, max)
    .map((h) => h.e);
}

/** the entries for the latest message; a short follow-up ("and for a cut?") keeps the entries of the message before it, as the playbook cards do */
export function pickEvidenceForConversation(said: string[]): Evidence[] {
  const now = pickEvidence(said.at(-1) ?? '');
  if (now.length || !isFollowUp(said.at(-1) ?? '')) return now;
  return pickEvidence(said.at(-2) ?? '');
}

export const EVIDENCE_HEAD = 'EVIDENCE (looked up for this message: general research, never a fact about this person; use it only where it answers the question, say how sure it is when that matters, and never quote the sources in the text):';

/** one compact block per entry: what to know, how strong, where it is disputed, and the sources by short name and year */
export function renderEvidence(list: Evidence[]): string {
  return list
    .map((e) => [`## ${e.topic} [${e.strength} evidence]`, ...e.claim.map((c) => `- ${c}`), ...(e.disagree ? [`Disputed or unknown: ${e.disagree}`] : []), `Sources: ${e.refs.map((r) => `${r.cite.split(',')[0]} ${r.year} (${r.kind})`).join('; ')}`].join('\n'))
    .join('\n\n');
}
