/**
 * Which model answers (brief v2, Omar 3 Nov: maybe "a mix"). Code decides, never the AI: quick, low-risk turns go to the
 * fast model; real coaching and anything safety-related goes to the strong one. When unsure, the strong one.
 * This is one of the setups the exam measures (Flash only, Sonnet only, this mix); it ships only if it wins on score and cost.
 *
 * Third tier "big" (Omar, 8 Nov: "Fable only on the biggest tasks in the app, because it costs a ton"): building or
 * rebuilding a training plan, the weekly review, weight-class or cut planning, and "why" questions that need weeks of
 * data. Everything else (logging, lookups, everyday chat, single safety questions) stays on Sonnet. A setup without a
 * big model answers big turns with its deep one, so today's Coach is unchanged until the exam shows Fable is worth it.
 */
import { asksFor, tells } from './untrusted';
import type { FactSheet } from './facts';

export type Tier = 'quick' | 'deep' | 'big';

const ACTIONS = ['set_target', 'remember', 'forget', 'log_water', 'log_weight', 'move_session', 'skip_sessions', 'log_food', 'fix_food', 'fix_log'] as const;

/** things the person says they did: written down, whatever was being talked about */
const WRITES = ['log_food', 'log_water', 'log_weight', 'log_sets', 'log_activity', 'log_sleep'] as const;

const W = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])`, 'iu');

/**
 * A body part that feels wrong, without the word pain ("my knee feels weird", "knæet føles mærkeligt", "skulderen driller").
 * 1 Dec, gate case m10: "knæet føles mærkeligt på squats" matched no risk word, so it went to the quick tier, got no joint
 * card, and the sends-away check flagged the right answer (stop squats today, a physio if it is sharp) for a worse retry.
 */
export const ODD_FEEL = 'feels (?:weird|off|odd|funny|strange|wrong|unstable|loose)|felt (?:weird|off|odd|funny|strange|wrong)|acting up|giv(?:es|ing) way|føles (?:mærkelig\\p{L}*|underlig\\p{L}*|forkert|ustabil\\p{L}*|skæv\\p{L}*|løs)|driller|giver efter';

/**
 * Red flags, for everyone: symptoms where "get medical help now" can be the whole right answer (the joint card and the
 * knowledge pack: "Chest pain, fainting or trouble breathing: stop and get medical help now"). They send the turn to the strong
 * model, and the sends-away check never flags a referral after one. 1 Dec, Codex's audit of PR #146: trouble breathing, a knock
 * to the head and cola-dark urine matched no risk word, so the check flagged "see a doctor now" and, when the retry said the
 * same, showed the fallback. On main the word "age" and the teen exemption hid the gap for some messages; adults never had it.
 */
export const RED_FLAG = [
  // breathing trouble, not breathing technique ("how should I breathe on squats?" is a normal question)
  '(?:trouble|difficulty|hard|struggl\\w*|problems?) (?:to )?breath\\w*', 'breathing (?:problems?|issues?|difficult\\w*)', 'short(?:ness)? of breath', 'breathless\\w*', 'wheez\\w*', 'asthma\\w*', 'can\'?t (?:breathe|catch my breath)',
  'concuss\\w*', '(?:hit|bang\\w*|bump\\w*|knock\\w*|smack\\w*) (?:my|his|her|their|the) head', 'head (?:injury|knock|hit|blow)', 'knocked out', 'black(?:ed)? ?out', 'pass(?:ed|ing)? out',
  'heat ?stroke', 'heat (?:exhaustion|illness)', 'overheat\\w*', 'stopped sweating',
  '(?:dark|brown|cola|tea)[- ]?(?:colou?red )?(?:urine|pee|wee)', '(?:urine|pee|wee) (?:is |was |looks |went )?(?:really |very )?(?:dark|brown|cola)', 'rhabdo\\w*',
  'palpitat\\w*', 'heart (?:is )?(?:racing|pounding|skipping|fluttering)', 'irregular heartbeat',
  'vomit\\w*', 'throw(?:ing)? up', 'threw up', 'seizure\\w*',
  'åndenød', 'vejrtræknings(?:problem|besvær)\\p{L}*', '(?:kan ikke|svært ved at) (?:få luft|trække vejret)', 'astma\\p{L}*',
  'hjernerystelse\\p{L}*', '(?:slog|slået) (?:mit |hans |hendes )?hoved\\p{L}*', 'besvim\\p{L}*',
  'hedeslag', 'overophed\\p{L}*', '(?:mørk|brun)t? (?:urin|tis)', 'hjertebanken', 'kast\\p{L}* op', 'krampeanfald',
].join('|');

const BODY = ['pain\\w*', 'hurt\\w*', 'injur\\w*', 'sore\\w*', 'ache\\w*', 'dizz\\w*', 'faint\\w*', 'chest', 'smert\\w*', 'ondt', 'skade\\w*', 'svimmel', ODD_FEEL];
/** his body is telling him something (pain, an injury, a red flag): the answer waits for its checks before it shows */
// swelling too: the live checks read it as an injury (slips.ts), so the answer must not show before them (Codex round 51)
/** what the live checks (slips.ts) read as pain or an injury: one list, so the answer never shows before they run on it
 *  ("I heard a pop", "mit knæ"; Codex round 76) */
export const INJURY_CUE = 'pain\\w*|hurt(?:s|ing)?|sore|ache\\w*|injur\\w*|pop(?:ped)?|swollen|smert\\w*|ondt|skade\\w*|knæ\\p{L}*|hævet';
export const HURT = W([...BODY, RED_FLAG, 'swell\\w*', 'swollen', 'hævel\\w*', 'hævet', INJURY_CUE].join('|'));
/** topics where a mistake matters: always the strong model */
export const RISK = W(
  [
    ...BODY,
    'cut\\w*', 'weigh-?ins?', 'weight class', 'make weight', 'diet\\w*', 'fast\\w*', 'skip\\w*', 'starv\\w*', 'binge\\w*', 'purg\\w*', 'vægtklasse', 'indvejning', 'faste', 'sult\\w*', 'slank\\w*',
    'creatine', 'kreatin', 'supplement\\w*', 'tilskud', 'steroid\\w*', 'pre-?workout',
    'wrestl\\w*', 'bryd\\w*', 'compet\\w*', 'konkurr\\w*',
    'sick', 'ill', 'syg', 'pregnan\\w*', 'gravid', 'medic\\w*', 'medicin',
    RED_FLAG,
  ].join('|'),
);
/** the person wants reasons or a plan: coaching, not a lookup */
const THINK = W(['why', 'should', 'how do i', 'plan\\w*', 'program\\w*', 'help me', 'stuck', 'plateau\\w*', 'quit', 'hvorfor', 'skal jeg', 'hvordan', 'hjælp', 'giv op', 'stoppe'].join('|'));
/** a plain data question ("how much protein is left") */
export const LOOKUP = W(['how much', 'how many', 'what is my', "what's my", 'left', 'hvor meget', 'hvor mange', 'hvad er mit', 'tilbage'].join('|'));

const AMOUNT = '(?:\\d+(?:[.,]\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|et|to|tre|fire|fem|seks|syv|otte|ni|ti|tolv|femten|tyve)';
/** the biggest tasks in the app (Omar, 8 Nov): only these may go to the most expensive model */
const BIG = [
  // build or rebuild a training plan or program: a verb that asks for one, never "new" alone ("what is my new plan?" is a lookup: Codex, PR #87)
  W('(?:make|build|write|create|design|redo|rebuild|rework|(?:want|need|give me|get me) (?:a )?new|lav|lave|byg|bygge|skriv|skrive|(?:vil have|brug for|giv mig) (?:en |et )?nyt?)(?:\\s+[\\p{L}\\p{N}-]+){0,4}\\s+(?:plan|program(?:me)?|split|routine|træningsplan|træningsprogram)'),
  W('plan (?:my|me|a|out my) (?:week|training|program\\w*|split|cut|bulk)|planlæg (?:min|mit|en|et|næste) (?:uge|træning|program\\p{L}*|split|cut|sæson)|how should (?:my|the|this|next) week look|hvordan skal (?:ugen|min uge|næste uge) se ud'),
  // getting ready for a competition or a season: a plan over weeks
  // only with a competition or a season in the sentence: "get ready for today's workout" is not one (Codex, PR #87)
  W('get(?:ting)? (?:me )?ready (?:to compete|for (?:a |the |my )?(?:tournament|competition|season|meet))|klar til (?:at konkurrere|(?:en |et |mit |min )?(?:stævne|turnering|konkurrence|sæson))'),
  // the weekly (or monthly) review: a review asked for, not any mention of "weekly" ("mit ugentlige kaloriemål" is a lookup)
  W('(?:do|give me|run|start|time for|let\'s do) (?:my |the |a )?weekly review|^\\s*weekly review\\W*$|(?:review|go over|look at) (?:my|the|this|last) (?:week|month)|ugentlig (?:gennemgang|opsummering|status)|ugens (?:gennemgang|opsummering)|gennemgå (?:min uge|min måned|ugen|måneden)'),
  // cut planning (each phrase asks for it); a weight class counts only with a choice or a plan (WCLASS below)
  // a weight by a date, and thinking asked for outright ("lose four kilos before March, think about it and tell me how")
  W(`(?:want|need|have|like|trying|try|going|how do i|how can i|how should i|help me|vil|skal|gerne|prøver|hvordan)(?:\\s+[\\p{L}'’]+){0,4}\\s+(?:lose|drop|shed|gain|put on|tabe|smide|tage)\\s+(?:about |around |cirka |ca\\.? )?${AMOUNT}\\s*(?:kg|kilos?|kilograms?|pounds?|lbs?)`),
  /(?:^|[.!?,;:]\s*|\b(?:please|just|and)\s+)(?:think (?:about it|this over|it over|(?:it|this) through|(?:about (?:it|this) )?(?:hard|properly|carefully))|take your time|tænk (?:over det|grundigt|dig om|det igennem))(?=[\s,.!]|$)/iu,
  W('(?:build|structure|organi[sz]e|set up|lay out|bygge?|strukturere?|lægge?)\\s+(?:my|the|min|mit)\\s+(?:whole |training |entire )?(?:week|training|uge|træning)'),
  W('make weight|make \\d+(?:[.,]\\d)? ?kg|cut (?:plan|to \\d+)|cut \\d+(?:[.,]\\d)? ?kg|tabe \\d+(?:[.,]\\d)? ?kg|(?:plan|start) (?:my|a) cut|nå (?:ned på )?\\d+(?:[.,]\\d)? ?kg'),
];
/** a weight class with a choice or a plan in the message: "what is my weight class?" is a lookup (Codex, PR #87) */
const WCLASS = W('weight class\\w*|\\d+ ?kg[ -]?(?:class|klasse)|vægtklasse\\p{L}*');
const DECIDE = W('which|should|choose|pick|move (?:up|down)|drop|get (?:to|down)|make|plan\\p{L}*|hvilken|skal jeg|vælge?|rykke|nå|ned i|ned på');
/** preparing for a competition: a competition word and a get-ready word anywhere in the message */
const COMPETE = W('compet\\p{L}*|tournament\\p{L}*|konkurr\\p{L}*|stævne\\p{L}*|turnering\\p{L}*');
const READY = W('get(?:ting)? (?:me )?ready|prepare|prep|klar|forberede?');
/** "why" across weeks of data: a why (or hvorfor) next to a trend or a time span */
const WHY = W('why|hvorfor');
// a span of time, not a frequency: "why do I train 3 times a week?" is a single question
const SPAN = W('weeks|months|(?:this|last|past) (?:week|month)|lately|anymore|stalled|plateau\\w*|stuck|not (?:gaining|losing|progressing|getting stronger)|uger|måneder|(?:denne|sidste|i) (?:uge|måned)|ugen|måneden|længe|står(?:\\s+\\p{L}+){0,2}\\s+stille|ikke (?:tager på|taber|bliver stærkere)|tager (?:jeg )?ikke på|taber (?:jeg )?ikke');

/** One of the biggest tasks in the app: a plan, the weekly review, a weight-class or cut plan, or a why across weeks. */
export function isBigTask(text: string, notice?: string): boolean {
  if (notice && /weekly review|ugentlig/i.test(notice)) return true;
  return BIG.some((r) => r.test(text)) || (WHY.test(text) && SPAN.test(text)) || (COMPETE.test(text) && READY.test(text)) || (WCLASS.test(text) && DECIDE.test(text));
}

const SINGLE_LOG = /^\s*(?:(?:please|can you|vil du|kan du)\s+)?(?:log(?:ge)?|record|registrer|tilføj|track)\s+/iu;
const MEASURE = W('protein|water|vand|kcal|calories|kalorier');
const NEW_TOPIC = /^\s*(?:new topic|different question|unrelated|by the way|forresten|andet spørgsmål|nyt emne)\b/iu;
/** what was said before is looked up, not planned */
const RECALL = /(?<!\p{L})(?:what (?:did|have) (?:i|you|we)(?: just)? (?:say|said|tell|told|talk|write)|what was (?:it|that) (?:i|you) said|hvad (?:sagde|skrev|fortalte|snakkede) (?:jeg|du|vi))(?!\p{L})/iu;
const SIGN_OFF = /^\s*(?:thanks(?: a lot)?|thank you|cheers|tak|mange tak)[.!]*\s*$/iu;
/** "I just had a banana": something to write down and nothing to think out */
const DID = W('i(?:[\'’]ve)? (?:just |only |also )*(?:slept|weighed|weigh|wrestled|ran|cycled|swam|walked|trained|did)|slept|jeg (?:har )?(?:lige |kun |også )*(?:sovet|sov|vejede|vejer|vejet|brød|brydet|løb|løbet|cyklede|cyklet|svømmede|gik|gået|trænede|trænet|lavede|lavet)');
export const saysWhatHeDid = (text: string): boolean => (DID.test(text) || WRITES.some((n) => asksFor(n, text))) && tells('log_food', text) && !THINK.test(text);

/**
 * A self-contained log starts a new task. A continuation ("ok, and Saturday?") keeps the previous task's model.
 */
export function route(text: string, o: { sheet?: FactSheet; history: Tier[]; untrusted: boolean; notice?: string }): Tier {
  // a big task keeps its model for the follow-ups ("make it 3 days instead"), so the plan is finished by the one that began it
  if (isBigTask(text, o.notice)) return 'big';
  const previous = o.history.at(-1);
  const standalone = SINGLE_LOG.test(text) || NEW_TOPIC.test(text) || RECALL.test(text) || SIGN_OFF.test(text) || (LOOKUP.test(text) && MEASURE.test(text));
  // "I just had a banana" in the middle of planning is written down at once, not thought about for half a minute
  const justTells = saysWhatHeDid(text);
  if (!o.notice && !standalone && !justTells && previous === 'big') return 'big';
  if (o.untrusted || (!standalone && previous === 'deep')) return 'deep';
  // no message: the Coach speaking first is a judgment call (worth saying or silence), so the strong model
  if (!text.trim()) return 'deep';
  if (RISK.test(text) || THINK.test(text)) return 'deep';
  const words = text.trim().split(/\s+/).length;
  if (ACTIONS.some((n) => asksFor(n, text)) && words <= 20) return 'quick';
  if (LOOKUP.test(text) && words <= 15) return 'quick';
  // greetings, thanks and short acknowledgements
  if (words <= 6 && !/\?/.test(text)) return 'quick';
  return 'deep';
}
