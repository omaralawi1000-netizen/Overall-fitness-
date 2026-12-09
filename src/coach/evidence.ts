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
      'More hard sets per muscle a week bring more growth and strength, with diminishing returns; strength levels off much sooner than size.',
      'About 10 or more hard sets per muscle a week is where the ACSM review saw size gains enhanced.',
      'Sets that hit a muscle indirectly (rows for biceps) count for about half.',
    ],
    strength: 'strong',
    disagree: 'Where the curve flattens for size is not settled, and people differ; the "half a set" counting is the meta-analysis\'s best-fitting method, not a measured fact.',
    refs: [PELLAND_2026, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'frequency', area: 'training', topic: 'How often to train a muscle',
    when: W('how often|times a week|frequency|split|full[- ]body|upper[/ -]lower|push[/ -]pull|bro split|hvor tit|hvor ofte|gange om ugen|helkrop\\p{L}*|split\\p{L}*'),
    claim: [
      'With the same weekly sets, training a muscle once or three times a week grows it about the same; split the sets in whatever way fits the week.',
      'Strength rises a bit with more sessions per lift (diminishing returns); the ACSM review found two or more sessions a week better for strength.',
    ],
    strength: 'strong',
    disagree: 'When weekly sets are not equal, more frequent training tends to win, mostly because it adds sets.',
    refs: [{ cite: 'Schoenfeld, Grgic & Krieger, How many times per week should a muscle be trained? (J Sports Sci)', year: 2019, kind: 'meta-analysis', url: doi('10.1080/02640414.2018.1555906') }, PELLAND_2026, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'failure', area: 'training', topic: 'How close to failure',
    when: W('failure|to fail|reps? in reserve|RIR|RPE|how hard|push(?:ing)? harder|til failure|udmattelse|reps i reserve|hvor hårdt|grænsen'),
    claim: [
      'Sets do not need to go to failure: true failure gave at most a trivial extra in size over stopping short.',
      'For size, stopping closer to failure helps somewhat; for strength, gains were similar across a wide range of reps left in the tank.',
    ],
    strength: 'moderate',
    disagree: 'The dose-response study estimated reps in reserve from descriptions, so the exact "how close" is unclear; heavy, technical lifts are commonly kept further from failure, a coaching habit more than a finding.',
    refs: [{ cite: 'Refalo et al., Proximity-to-failure and muscle hypertrophy (Sports Med)', year: 2023, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01784-y') }, { cite: 'Robinson et al., Dose-response of proximity to failure, strength and hypertrophy (Sports Med)', year: 2024, kind: 'meta-analysis', url: doi('10.1007/s40279-024-02069-2') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'load', area: 'training', topic: 'Heavy or light weights, rep ranges',
    when: W('rep range|how many reps|heavy|light weights?|high reps|low reps|1RM|one rep max|tunge vægte|lette vægte|mange gentagelser|få gentagelser|hvor mange gentagelser'),
    claim: [
      'Muscles grow about the same from light to heavy loads when sets are taken to failure (as in the studies).',
      'Maximal strength needs heavy loads: about 80% of the one-rep max or more (roughly 8 reps or fewer), for 2–3 sets, early in the session, through a full range of motion.',
    ],
    strength: 'strong',
    disagree: 'Very light loads (over 15 reps) are slower and more painful per set; the evidence is on growth, not comfort.',
    refs: [{ cite: 'Schoenfeld et al., Low- vs high-load resistance training (J Strength Cond Res)', year: 2017, kind: 'meta-analysis', url: doi('10.1519/JSC.0000000000002200') }, { cite: 'Lopez et al., Resistance training load effects on hypertrophy and strength (Med Sci Sports Exerc)', year: 2021, kind: 'meta-analysis', url: doi('10.1249/MSS.0000000000002585') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'progression', area: 'training', topic: 'Progressing: add weight or add reps',
    when: W('progress\\w*|overload|add weight|increase (?:the )?weight|go up in weight|more reps|lægge vægt på|øge vægten|progression\\p{L}*|flere gentagelser'),
    claim: [
      'Keep making sets harder over time. Adding reps at the same weight and adding weight at the same reps worked about equally over 8 weeks in trained lifters.',
      'Adding weight slightly favoured strength on the tested lift; adding reps slightly favoured one muscle\'s growth. Both differences were small.',
    ],
    strength: 'moderate',
    disagree: 'One 8-week trial on the legs; longer and upper-body data are missing.',
    refs: [PLOTKIN_2022, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'stalled', area: 'training', topic: 'A stalled lift',
    when: W('stall\\w*|plateau\\w*|stuck|not progressing|no progress|står stille|går i stå|sidder fast|ingen fremgang|plateau'),
    claim: [
      'Reasoning from the training entries: the levers with evidence are more weekly sets (size and strength, with diminishing returns), more sessions for that lift (strength), heavy loads for strength, and switching from adding weight to adding reps.',
      'Short sleep and a diet both cost performance and muscle, so a stall during a cut or short nights may not be the program.',
    ],
    strength: 'limited',
    disagree: 'No trial tests plateau fixes directly; this combines the volume, frequency, load, progression, sleep and diet findings.',
    refs: [PELLAND_2026, PLOTKIN_2022, { cite: 'Craven et al., Effects of acute sleep loss on physical performance (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01706-y') }, NEDELTCHEVA_2010],
    checked: CHECKED,
  },
  {
    id: 'deload', area: 'training', topic: 'Deloads',
    when: W('deload\\w*|easy week|rest week|week off|aflast\\p{L}*|deload\\p{L}*|let uge|hvileuge|uge fri'),
    claim: [
      'A deload is a planned stretch of easier training to shed fatigue. In the one trial on trained lifters, a full week off mid-program left size gains unchanged but strength gains a little lower.',
      'Coaches agree on using them against fatigue; how often and how is mostly experience, not data.',
    ],
    strength: 'limited',
    disagree: 'The trial stopped training completely; a lighter week was not tested. Planned versus as-needed deloads is open.',
    refs: [COLEMAN_2024, { cite: 'Bell et al., Integrating deloading into strength and physique training, Delphi consensus (Sports Med Open)', year: 2023, kind: 'consensus', url: doi('10.1186/s40798-023-00633-0') }],
    checked: CHECKED,
  },
  {
    id: 'rest-between-sets', area: 'training', topic: 'Rest between sets',
    when: W('rest between|rest time|how long (?:to|should I) rest|between sets|pause mellem|hvile mellem|hvor længe skal jeg hvile|pauser?'),
    claim: [
      'Resting more than about 60 seconds between sets gives a small edge for size; past about 90 seconds no clear extra was found.',
      'Short on time: supersets, drop sets and rest-pause keep the volume in about half the time, probably better for size than for strength.',
    ],
    strength: 'moderate',
    disagree: 'The rest data are for size; heavy strength work was not the question, and the supersets finding rests on short-term studies.',
    refs: [{ cite: 'Singer et al., Give it a rest: inter-set rest and muscle hypertrophy (Front Sports Act Living)', year: 2024, kind: 'meta-analysis', url: doi('10.3389/fspor.2024.1429789') }, IVERSEN_2021],
    checked: CHECKED,
  },
  {
    id: 'short-on-time', area: 'training', topic: 'Short on time',
    when: W('no time|short on time|busy|\\d+ min(?:utes)?(?: left)?|quick (?:workout|session)|minimum|travel\\w*|ingen tid|travl|kort tid|minutter|hurtigt pas|på farten'),
    claim: [
      'The time-efficient core: a leg press or squat, an upper-body pull and an upper-body push, full movements, at least 4 hard sets per muscle a week, 6–15 reps.',
      'Supersets and drop sets halve the time; a short exercise-specific warm-up is enough, stretching only if flexibility is the goal.',
      'To hold what you have through a busy stretch: one heavy session a week, as little as one set per exercise, kept strength and size for up to 32 weeks in younger adults.',
    ],
    strength: 'moderate',
    disagree: 'Both sources are narrative reviews; the holding dose is less clear for athletes and older adults (who may need two sessions and 2–3 sets).',
    refs: [IVERSEN_2021, SPIERING_2021],
    checked: CHECKED,
  },
  {
    id: 'time-off', area: 'training', topic: 'Time off and coming back',
    when: W('time off|break from (?:the )?gym|missed (?:a |two |three |\\d+ )?weeks?|coming back|after (?:a )?break|lose (?:my )?(?:gains|muscle|strength)|pause fra|pause|kommer tilbage|mister (?:jeg )?(?:muskler|styrke)|ferie'),
    claim: [
      'Short breaks (under about 4 weeks) cost little strength; endurance fades faster than strength.',
      'In athletes stopped by lockdowns, maximal strength and body weight stayed relatively stable while endurance dropped.',
    ],
    strength: 'limited',
    disagree: 'The detraining review is old and the lockdown evidence is very low certainty; how fast it all returns was not covered by these sources.',
    refs: [{ cite: 'Mujika & Padilla, Detraining, part I: short term insufficient training stimulus (Sports Med)', year: 2000, kind: 'review', url: doi('10.2165/00007256-200030020-00002') }, { cite: 'Washif et al., Fitness and body composition of athletes after COVID-19 lockdown (Biol Sport)', year: 2026, kind: 'meta-analysis', url: doi('10.5114/biolsport.2026.153307') }, COLEMAN_2024],
    checked: CHECKED,
  },
  {
    id: 'exercise-choice', area: 'training', topic: 'Machines or free weights, exercise choice',
    when: W('machines?|free weights?|barbell|dumbbells?|smith|cable\\w*|which exercises?|best exercise|exercise choice|maskine\\p{L}*|frie vægte|stang|håndvægte|kabel\\p{L}*|hvilke øvelser|bedste øvelse'),
    claim: [
      'Machines and free weights build size and strength about equally; each gets you stronger mostly at the kind you train on.',
      'Pick by goal, equipment and liking; equipment type and exercise complexity did not consistently change results in the ACSM review.',
      'Full range of motion beat partial range for strength and for leg size.',
    ],
    strength: 'strong',
    disagree: 'Range of motion is an active debate: newer work on partial reps at long muscle length was not reviewed here.',
    refs: [{ cite: 'Haugen et al., Free-weight vs machine-based strength training (BMC Sports Sci Med Rehabil)', year: 2023, kind: 'meta-analysis', url: doi('10.1186/s13102-023-00713-4') }, { cite: 'Pallarés et al., Effects of range of motion on resistance training adaptations (Scand J Med Sci Sports)', year: 2021, kind: 'meta-analysis', url: doi('10.1111/sms.14006') }, ACSM_2026],
    checked: CHECKED,
  },
  {
    id: 'sport-and-lifting', area: 'sport', topic: 'Lifting alongside a sport or cardio',
    when: W('wrestl\\w*|practice|cardio|running|football|interference|concurrent|same day|bryd\\p{L}*|træning og løb|kondition\\p{L}*|løb\\p{L}*|fodbold|samme dag'),
    claim: [
      'Adding aerobic training to lifting did not reduce muscle growth or maximal strength across 43 studies.',
      'It did blunt explosive strength (jumps, power), mostly when both were done in the same session; with 3 hours or more between them the effect was not significant.',
    ],
    strength: 'moderate',
    disagree: 'The studies used running and cycling, not wrestling; reading them onto mat practice is an extrapolation.',
    refs: [{ cite: 'Schumann et al., Compatibility of concurrent aerobic and strength training (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-021-01587-7') }],
    checked: CHECKED,
  },
  {
    id: 'cardio-fat-loss', area: 'training', topic: 'Cardio for fat loss: intervals or steady',
    when: W('HIIT|intervals?|steady state|cardio (?:for|to) (?:lose|burn)|burn fat|fat burning|intervaller|forbrænd\\p{L}*|fedtforbrænding'),
    claim: [
      'Intervals and steady cardio cut about the same fat in overweight adults over ~10 weeks; intervals took about 40% less time.',
      'In those trials running cut fat; cycling alone did not.',
    ],
    strength: 'moderate',
    disagree: 'Studied in overweight adults aged 18–45; lean athletes may differ. Food intake drives fat loss more than the cardio type.',
    refs: [{ cite: 'Wewege et al., HIIT vs moderate-intensity training on body composition (Obes Rev)', year: 2017, kind: 'meta-analysis', url: doi('10.1111/obr.12532') }, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'menstrual-cycle', area: 'training', topic: 'Training and the menstrual cycle',
    when: W('my period|on (?:my|her) period|menstrua\\w*|cycle phase|luteal|follicular|menstruation|cyklus|ægløsning'),
    claim: [
      'Current evidence shows no clear effect of menstrual cycle phase on strength in a session or on gains from lifting; there is no need to plan training around phases for results.',
      'How someone feels on a given day still counts.',
    ],
    strength: 'limited',
    disagree: 'The underlying studies often did not verify cycle phase well, so small effects cannot be ruled out.',
    refs: [{ cite: 'Colenso-Semple et al., No influence of menstrual cycle phase on strength or adaptations to resistance training (Front Sports Act Living)', year: 2023, kind: 'umbrella review', url: doi('10.3389/fspor.2023.1054542') }],
    checked: CHECKED,
  },

  // ── Nutrition ─────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'fat-loss-basics', area: 'nutrition', topic: 'What makes fat loss work',
    when: W('lose fat|fat loss|lose weight|weight loss|keto\\w*|low[- ]carb|intermittent fasting|fasting|16:8|meal frequency|how many meals|tabe (?:mig|fedt|vægt)|vægttab|fedttab|faste|lavkulhydrat|hvor mange måltider'),
    claim: [
      'Fat loss is driven by a sustained calorie deficit. Low-fat, low-carb and everything between work about equally; pick what you can keep.',
      'Intermittent fasting did no better than an ordinary daily deficit, and lost slightly more lean mass; how many meals a day hardly matters for fat loss.',
      'Lifting and enough protein are what protect muscle in a deficit, whatever the diet.',
    ],
    strength: 'strong',
    disagree: 'Keto looks worse for lean mass partly because water and glycogen shift on the scan. Aven itself never plans fasting days or skipped meals (the brief\'s fixed rule).',
    refs: [ISSN_LOSS_2026, { cite: 'Schroor et al., Intermittent vs continuous energy restriction (Adv Nutr)', year: 2024, kind: 'meta-analysis', url: doi('10.1016/j.advnut.2023.10.003') }],
    checked: CHECKED,
  },
  {
    id: 'cut-pace', area: 'nutrition', topic: 'How fast to cut',
    when: W('how fast|too fast|(?:kg|%) (?:a|per) week|rate of (?:weight )?loss|aggressive|crash|cut(?:ting)?|deficit|hvor hurtigt|for hurtigt|om ugen|underskud|kalorieunderskud|cut'),
    claim: [
      'Athletes are advised to lose about 0.5–1% of body weight a week; the leaner you are, the slower it should go to keep muscle.',
      'In elite athletes, losing ~0.7% a week kept gaining lean mass and strength, while ~1.4% a week lost a similar amount of fat but gained no lean mass.',
      'Very low-calorie diets lose weight faster short term but show no long-term edge and can cost more lean mass.',
    ],
    strength: 'moderate',
    disagree: 'Heavier people can lose faster without the same cost; the athlete trial was small (24 people).',
    refs: [ISSN_LOSS_2026, { cite: 'Garthe et al., Two weight-loss rates in elite athletes (Int J Sport Nutr Exerc Metab)', year: 2011, kind: 'trial', url: doi('10.1123/ijsnem.21.2.97') }, ISSN_BODYCOMP_2017],
    checked: CHECKED,
  },
  {
    id: 'protein-amount', area: 'nutrition', topic: 'How much protein',
    when: W('protein|how much protein|g/kg|grams? of protein|protein shake|whey|kidney|protein\\p{L}*|hvor meget protein|nyre\\p{L}*'),
    claim: [
      'For lifters, extra muscle gain levelled off at about 1.6 g of protein per kg of body weight a day on average; 1.6–2.2 g/kg with lifting may optimise muscle building.',
      'Lean lifters in a deficit may keep more muscle at about 1.9–3.2 g/kg. For general health and weight loss, 1.2–1.6 g/kg is enough.',
      'The daily total matters most. High intakes show no harm to kidneys, liver or bone in healthy people.',
    ],
    strength: 'strong',
    disagree: 'The 1.6 g/kg break point is an average; the 2017 ISSN stand calls 1.4–2.0 g/kg sufficient for most, and some evidence suggests over 3 g/kg may help body composition in trained people.',
    refs: [{ cite: 'Morton et al., Protein supplementation and resistance training gains (Br J Sports Med)', year: 2018, kind: 'meta-analysis', url: doi('10.1136/bjsports-2017-097608') }, ISSN_LOSS_2026, ISSN_PROTEIN_2017],
    checked: CHECKED,
  },
  {
    id: 'protein-meals', area: 'nutrition', topic: 'Protein per meal and timing',
    when: W('per meal|in one meal|absorb|at once|anabolic window|before or after|after (?:the |my )?(?:gym|workout|training)|post[- ]workout|pre[- ]workout|before bed|casein|timing|per måltid|på én gang|efter træning|før træning|før sengetid|kasein'),
    claim: [
      'Spread protein over at least three protein-rich meals; about 0.4 g/kg per meal over four meals is a solid target. In a diet, three or more protein meals help keep muscle.',
      'The body does use big servings: 100 g at once gave a larger and longer (12 h+) building response than 25 g.',
      'Before or after training both work; the effect of a session lasts at least 24 hours. A 30–40 g casein serving before sleep raises overnight muscle building.',
    ],
    strength: 'moderate',
    disagree: 'Per-meal targets come from short lab studies; whether spreading beats the same total in fewer meals over months is less clear.',
    refs: [{ cite: 'Schoenfeld & Aragon, How much protein can the body use in a single meal? (J Int Soc Sports Nutr)', year: 2018, kind: 'review', url: doi('10.1186/s12970-018-0215-1') }, { cite: 'Trommelen et al., The anabolic response to protein has no upper limit (Cell Rep Med)', year: 2023, kind: 'trial', url: doi('10.1016/j.xcrm.2023.101324') }, ISSN_PROTEIN_2017, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'bulk', area: 'nutrition', topic: 'Bulking: how fast to gain',
    when: W('bulk\\w*|gain weight|surplus|put on (?:size|weight|muscle)|lean bulk|dirty bulk|tage på|overskud|kalorieoverskud|bulk'),
    claim: [
      'A slow gain builds about as much muscle with less fat: roughly 0.25–0.5% of body weight a week from a 10–20% surplus for newer lifters, less for advanced ones.',
      'In trained lifters, a 15% surplus mainly added fat compared with 5% or maintenance, not more muscle or squat strength.',
    ],
    strength: 'limited',
    disagree: 'The best surplus has never been tested properly; the range comes from a narrative review and one small trial (17 finishers). A surplus does help muscle building, but how big is open.',
    refs: [IRAKI_2019, { cite: 'Helms et al., Small and large energy surpluses in resistance-trained lifters (Sports Med Open)', year: 2023, kind: 'trial', url: doi('10.1186/s40798-023-00651-y') }, { cite: 'Slater et al., Is an energy surplus required to maximize hypertrophy? (Front Nutr)', year: 2019, kind: 'review', url: doi('10.3389/fnut.2019.00131') }],
    checked: CHECKED,
  },
  {
    id: 'carbs-fat', area: 'nutrition', topic: 'Carbs and fat',
    when: W('carbs?|carbohydrates?|fat intake|how much fat|low[- ]fat|testosterone|glycogen|kulhydrat\\p{L}*|fedt(?:indtag)?|testosteron|glykogen'),
    claim: [
      'For lifters building muscle: about 0.5–1.5 g of fat per kg a day, the rest of the calories mostly from carbs (at least 3–5 g/kg).',
      'Very low-fat diets lowered men\'s testosterone modestly in trials.',
      'Refilling glycogen fast only matters with under 4 hours between hard sessions; very high-volume endurance training needs 8–12 g/kg.',
    ],
    strength: 'moderate',
    disagree: 'The testosterone finding rests on 6 small studies; whether the drop matters for gains was not tested.',
    refs: [IRAKI_2019, { cite: 'Whittaker & Wu, Low-fat diets and testosterone in men (J Steroid Biochem Mol Biol)', year: 2021, kind: 'meta-analysis', url: doi('10.1016/j.jsbmb.2021.105878') }, KERKSICK_2017],
    checked: CHECKED,
  },
  {
    id: 'diet-plateau', area: 'nutrition', topic: 'Diet plateaus, slowing metabolism, diet breaks',
    when: W('metabolism|starvation mode|metabolic|adaptive|diet break|refeed|stopped losing|not losing|plateau|stofskifte|diætpause|taber mig ikke|står stille'),
    claim: [
      'The body does spend a little less energy in a diet, but "adaptive thermogenesis" is not inevitable and fades once weight is stable.',
      'A stall is often normal day-to-day noise, a recomposition, or more eaten than logged (under-reporting is common); check with several measures before changing anything.',
      'Diet breaks gave the same body composition as continuous dieting; the metabolic saving was tiny in lifters (about 10 kcal a day).',
    ],
    strength: 'moderate',
    disagree: 'One trial in men with obesity (MATADOR) found more fat lost with two-week breaks; it may not apply to lean lifters.',
    refs: [ISSN_LOSS_2026, { cite: 'Byrne et al., Intermittent energy restriction improves weight loss efficiency: the MATADOR study (Int J Obes)', year: 2018, kind: 'trial', url: doi('10.1038/ijo.2017.206') }],
    checked: CHECKED,
  },
  {
    id: 'hydration', area: 'nutrition', topic: 'Hydration',
    when: W('water|hydrat\\w*|dehydrat\\w*|drink(?:ing)? enough|how much (?:to )?drink|sweat\\w*|electrolytes?|vand|væske\\p{L}*|drikke? nok|sved|elektrolytter'),
    claim: [
      'During training, aim not to lose more than about 2% of body weight to sweat; beyond that performance suffers.',
      'Sweat rates differ a lot between people: weigh before and after a session to learn yours, then replace the deficit afterwards.',
      'Drinks with electrolytes and carbs can beat water alone under certain circumstances.',
    ],
    strength: 'strong',
    disagree: 'One fixed amount of water does not fit everyone, because sweat rates and sweat salt differ widely; that is why the stand advises a personal plan.',
    refs: [{ cite: 'Sawka et al., ACSM position stand: exercise and fluid replacement (Med Sci Sports Exerc)', year: 2007, kind: 'position stand', url: doi('10.1249/mss.0b013e31802ca597') }],
    checked: CHECKED,
  },
  {
    id: 'alcohol', area: 'nutrition', topic: 'Alcohol after training',
    when: W('alcohol|beer|drinks?|drunk|party|hangover|alkohol|øl|fest|druk|tømmermænd'),
    claim: [
      'Heavy drinking after training (about 12 drinks) cut muscle building by 24–37% over the next hours, even with 25 g of protein.',
    ],
    strength: 'limited',
    disagree: 'One small lab study (8 men) at a high dose; it says nothing about a beer or two.',
    refs: [{ cite: 'Parr et al., Alcohol ingestion impairs post-exercise muscle protein synthesis (PLoS One)', year: 2014, kind: 'trial', url: doi('10.1371/journal.pone.0088384') }],
    checked: CHECKED,
  },

  // ── Supplements ──────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'supplements-overview', area: 'supplements', topic: 'Which supplements work',
    when: W('supplements?|pre[- ]?workout|BCAAs?|beta[- ]?alanine|nitrate|beetroot|fat burners?|booster|kosttilskud|tilskud|rødbede\\p{L}*|fedtforbrænder'),
    claim: [
      'Only a few performance supplements have good evidence: caffeine, creatine, some buffering agents (such as beta-alanine) and nitrate. Check the diet before adding any.',
      'Beta-alanine (4–6 g a day for 2–4 weeks or more) helps efforts of 1–4 minutes; nitrate helps endurance and time to exhaustion.',
      'BCAAs alone have no evidence of building muscle; enough total protein covers it.',
    ],
    strength: 'strong',
    disagree: 'Responses vary between people, and most nitrate reviews were rated low quality. Supplements can contain banned substances, which matters for tested athletes.',
    refs: [IOC_SUPPS_2018, { cite: 'Trexler et al., ISSN position stand: beta-alanine (J Int Soc Sports Nutr)', year: 2015, kind: 'position stand', url: doi('10.1186/s12970-015-0090-y') }, { cite: 'Poon et al., Dietary nitrate and exercise performance, umbrella review (Sports Med)', year: 2025, kind: 'umbrella review', url: doi('10.1007/s40279-025-02194-6') }, { cite: 'Wolfe, Branched-chain amino acids and muscle protein synthesis: myth or reality? (J Int Soc Sports Nutr)', year: 2017, kind: 'review', url: doi('10.1186/s12970-017-0184-9') }],
    checked: CHECKED,
  },
  {
    id: 'creatine', area: 'supplements', topic: 'Creatine',
    when: W('creatine|kreatin'),
    claim: [
      'Creatine is one of the few supplements with good evidence for performance; creatine monohydrate at 3–5 g a day is the usual dose.',
      'Doses up to 30 g a day for five years were safe and well tolerated in healthy people.',
    ],
    strength: 'strong',
    disagree: 'Some people respond little; the reason is not fully known.',
    refs: [{ cite: 'Kreider et al., ISSN position stand: safety and efficacy of creatine (J Int Soc Sports Nutr)', year: 2017, kind: 'position stand', url: doi('10.1186/s12970-017-0173-z') }, IOC_SUPPS_2018, IRAKI_2019],
    checked: CHECKED,
  },
  {
    id: 'caffeine', area: 'supplements', topic: 'Caffeine',
    when: W('caffeine|coffee|energy drinks?|monster|red bull|koffein|kaffe|energidrik\\p{L}*'),
    claim: [
      'Caffeine improves strength, sprint and especially endurance performance at 3–6 mg per kg about an hour before; 2 mg/kg may already work, and 9 mg/kg mostly adds side effects.',
      'It costs sleep: a cup of coffee should be at least about 9 hours before bed, a typical pre-workout (about 220 mg) about 13 hours.',
    ],
    strength: 'strong',
    disagree: 'People differ a lot in response and in how it hits their sleep; habitual use may change the effect.',
    refs: [{ cite: 'Guest et al., ISSN position stand: caffeine and exercise performance (J Int Soc Sports Nutr)', year: 2021, kind: 'position stand', url: doi('10.1186/s12970-020-00383-4') }, { cite: 'Gardiner et al., The effect of caffeine on subsequent sleep (Sleep Med Rev)', year: 2023, kind: 'meta-analysis', url: doi('10.1016/j.smrv.2023.101764') }],
    checked: CHECKED,
  },

  // ── Recovery and sleep ────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'sleep-amount', area: 'recovery', topic: 'How much sleep',
    when: W('sleep|slept|bed ?time|tired|exhausted|søvn|sov|sove|sengetid|træt|udmattet'),
    claim: [
      'Adults need 7 or more hours a night regularly; for athletes the expert consensus favours each person\'s own need over one fixed number.',
      'Basketball players who slept about 2 hours more a night for 5–7 weeks sprinted faster and shot better.',
      'In a diet, 5.5 instead of 8.5 hours in bed lost less fat and more lean mass over two weeks.',
    ],
    strength: 'moderate',
    disagree: 'The extension and diet trials were tiny (11 and 10 people); the 7-hour line is a health consensus, not a performance threshold.',
    refs: [{ cite: 'Watson et al., Recommended amount of sleep for a healthy adult, AASM/SRS consensus (J Clin Sleep Med)', year: 2015, kind: 'consensus', url: doi('10.5664/jcsm.4758') }, { cite: 'Walsh et al., Sleep and the athlete: 2021 expert consensus (Br J Sports Med)', year: 2021, kind: 'consensus', url: doi('10.1136/bjsports-2020-102025') }, { cite: 'Mah et al., Sleep extension and athletic performance (Sleep)', year: 2011, kind: 'trial', url: doi('10.5665/SLEEP.1132') }, NEDELTCHEVA_2010],
    checked: CHECKED,
  },
  {
    id: 'bad-night', area: 'recovery', topic: 'Training after a bad night',
    when: W('bad night|slept badly|no sleep|didn\'?t sleep|short night|little sleep|only slept|nap\\w*|sov dårligt|sov ikke|dårlig nat|kort nat|lur'),
    claim: [
      'One night of 6 hours or less lowers performance by about 8% on average, worse the longer you have been awake; morning sessions were largely unaffected, afternoon and evening ones were not.',
      'A 30 to under 60 minute nap in the early afternoon improved physical and mental performance, best when training starts more than an hour after waking.',
    ],
    strength: 'moderate',
    disagree: 'Results varied widely between studies; the nap trials were in young men only.',
    refs: [{ cite: 'Craven et al., Effects of acute sleep loss on physical performance (Sports Med)', year: 2022, kind: 'meta-analysis', url: doi('10.1007/s40279-022-01706-y') }, { cite: 'Mesas et al., Daytime napping and sport performance (Br J Sports Med)', year: 2023, kind: 'meta-analysis', url: doi('10.1136/bjsports-2022-106355') }],
    checked: CHECKED,
  },
  {
    id: 'recovery-tools', area: 'recovery', topic: 'Soreness, ice baths, massage',
    when: W('sore\\w*|DOMS|ice bath|cold (?:plunge|water)|cryo\\w*|massage|foam roll\\w*|compression|recovery|ømme?|isbad|koldt bad|kuldebad|massage|restitution'),
    claim: [
      'For soreness and feeling fatigued, massage worked best; active recovery, compression, cold water and cryotherapy also reduced soreness.',
      'Regular cold-water immersion right after lifting reduced gains in muscle size and strength over 12 weeks, so regular ice baths straight after lifting are a poor fit when growth is the goal.',
    ],
    strength: 'moderate',
    disagree: 'The cold-water growth finding is one trial (21 men); the soreness results mix many small studies.',
    refs: [{ cite: 'Dupuy et al., Post-exercise recovery techniques, soreness and fatigue (Front Physiol)', year: 2018, kind: 'meta-analysis', url: doi('10.3389/fphys.2018.00403') }, { cite: 'Roberts et al., Post-exercise cold water immersion attenuates adaptations to strength training (J Physiol)', year: 2015, kind: 'trial', url: doi('10.1113/JP270570') }],
    checked: CHECKED,
  },

  // ── Body weight ───────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'scale-noise', area: 'body-weight', topic: 'Reading a noisy scale',
    when: W('scale|weigh(?:ed|ing)?|weight (?:went|is) up|gained (?:\\d+ )?kg|heavier|water weight|bloat\\w*|fluctuat\\w*|body fat|min vægt|vægten (?:er|steg|gik)|vejede|vejer|tungere|vand(?:vægt)?|svinger|fedtprocent'),
    claim: [
      'Day-to-day weight moves with water, food and glycogen: each gram of stored glycogen holds at least 3 g of water, so a carb-heavy day can add weight that is not fat.',
      'Weight has a weekly rhythm (up after the weekend, about 0.35% in a large study) and holidays add more (about 1.35% over Christmas).',
      'Judge trends over weeks and with more than one measure (waist, lifts, body composition); every body-composition method has limits.',
    ],
    strength: 'moderate',
    disagree: 'The weekly-rhythm study was of adults maintaining a weight loss, not lifters; "use a weekly average" is practice reasoning from the noise, not a trial result.',
    refs: [{ cite: 'Turicchi et al., Weekly, seasonal and holiday body weight fluctuation patterns (PLoS One)', year: 2020, kind: 'trial', url: doi('10.1371/journal.pone.0232152') }, { cite: 'Fernández-Elías et al., Muscle water and glycogen recovery (Eur J Appl Physiol)', year: 2015, kind: 'trial', url: doi('10.1007/s00421-015-3175-z') }, ISSN_BODYCOMP_2017, ISSN_LOSS_2026],
    checked: CHECKED,
  },
  {
    id: 'self-weighing', area: 'body-weight', topic: 'How often to weigh',
    when: W('how often (?:to|should I) weigh|weigh (?:myself )?(?:daily|every day|weekly)|hvor tit skal jeg veje|veje mig'),
    claim: [
      'Weighing yourself helps as part of a plan, not on its own; daily and weekly weighing worked about equally.',
    ],
    strength: 'moderate',
    disagree: 'Only one trial tested weighing alone; accountability (someone or something that looks at it) added effect.',
    refs: [{ cite: 'Madigan et al., Is self-weighing an effective tool for weight loss? (Int J Behav Nutr Phys Act)', year: 2015, kind: 'meta-analysis', url: doi('10.1186/s12966-015-0267-4') }],
    checked: CHECKED,
  },

  // ── Sport: weight class ───────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'weight-class', area: 'sport', topic: 'Making a weight class',
    when: W('weight class|weigh[- ]?ins?|make weight|making weight|vægtklasse\\p{L}*|indvejning\\p{L}*|klare vægten'),
    claim: [
      'Reach the class mostly by slow fat loss in the weeks before; protein stays high to keep muscle, with floors of about 3–4 g/kg carbs, 1.2–2.0 g/kg protein and 0.5–1.0 g/kg fat during the descent.',
      'How hard the last days hit depends on the hours between weigh-in and the match: rehydrating and refuelling after weigh-in is what protects performance.',
      'Creatine, beta-alanine, HMB and caffeine helped combat athletes in preparation.',
    ],
    strength: 'moderate',
    disagree: 'The ISSN combat stand describes supervised water cuts; US school wrestling rules allow at most 1.5% a week and ban rapid weight loss, and the AAP calls dehydration cutting potentially life-threatening. Aven never plans water cuts (the brief\'s fixed rule); the long-term effects of repeated cuts are unknown.',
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
