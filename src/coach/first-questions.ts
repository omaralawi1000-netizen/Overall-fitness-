/**
 * What the Coach asks someone new, in the order a coach would (docs/coach/IN-APP.md "The first talk"). A question is only
 * here because its answer changes something: `learn` says what, for the prompt. `ask` is the same question in fixed words,
 * for when the app asks it without the AI, and `picks` are the answers that can be tapped instead of typed.
 */
interface Question {
  learn: string;
  ask: { en: string; da: string };
  picks?: { en: string[]; da: string[] };
  /** more than one can be right */
  many?: true;
  /** the first answer says there is nothing: it stands alone, so a tap sends it at once */
  none?: true;
  /** nothing on the first day hangs on it: it comes on a day after, so the first talk stays about seven minutes */
  wait?: true;
}
const DAYS = { en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], da: ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'] };

/** What the first week is built from. */
const WEEK = {
  goal: {
    learn: 'what they are after, and a number or a date if they have one (do_in_app goal; without a number a goal in words, never a number of your own). It decides the plan and the food',
    ask: { en: 'What are you after?', da: 'Hvad vil du gerne opnå?' },
    picks: { en: ['Build muscle', 'Get stronger', 'Lose fat', 'Get fitter', 'Get better at my sport', 'Just feel better'], da: ['Få mere muskel', 'Blive stærkere', 'Tabe fedt', 'Komme i form', 'Blive bedre til min sport', 'Bare have det bedre'] }, many: true,
  },
  name: {
    learn: 'what to call them (do_in_app setting name, not remember)',
    ask: { en: 'What should I call you?', da: 'Hvad skal jeg kalde dig?' },
  },
  now: {
    learn: 'what they train or play now, and on which days: a sport goes in the week with change_plan also, told yes the moment they say its day; the day of its match is one too. Somebody who follows a program keeps it: your very next question is to paste it here or send a photo of it (show none), then exactly that goes in with change_plan new and week, never one of yours, and the rest of this list is passed over',
    ask: { en: 'What do you do now, if anything, and on which days?', da: 'Hvad træner du nu, hvis noget, og hvilke dage?' },
    picks: { en: ['Nothing right now', 'I lift weights', 'I play a sport', 'I run or cycle', 'I follow a program'], da: ['Ingenting lige nu', 'Jeg styrketræner', 'Jeg dyrker en sport', 'Jeg løber eller cykler', 'Jeg følger et program'] }, many: true, none: true,
  },
  days: {
    learn: 'which days they can train beside that',
    ask: { en: 'Which days can you train?', da: 'Hvilke dage kan du træne?' }, picks: DAYS, many: true,
  },
  long: {
    learn: 'how long a workout may take: how many exercises there is room for',
    ask: { en: 'How long can a workout take?', da: 'Hvor lang tid må en træning tage?' },
    picks: { en: ['About half an hour', 'About 45 minutes', 'About an hour', 'As long as it takes'], da: ['Cirka en halv time', 'Cirka 45 minutter', 'Cirka en time', 'Så lang tid det tager'] },
  },
  place: {
    learn: 'where: it decides the exercises. At home with weights, which ones is a follow-up',
    ask: { en: 'Where will you train?', da: 'Hvor vil du træne?' },
    picks: { en: ['In a gym', 'At home with weights', 'At home without anything', 'Outside'], da: ['I et center', 'Hjemme med vægte', 'Hjemme uden noget', 'Udenfor'] },
  },
  level: {
    learn: 'how long they have lifted: it decides how many sets and how hard the exercises are. If they lift, what they lift now is a follow-up; put a weight they name on its exercise with do_in_app exercise_note once the week has it ("60 kg x 8 now")',
    ask: { en: 'How long have you lifted weights?', da: 'Hvor længe har du styrketrænet?' },
    picks: { en: ['Never', 'Less than a year', 'One to three years', 'More than three years'], da: ['Aldrig', 'Under et år', 'Et til tre år', 'Mere end tre år'] },
  },
  hurt: {
    learn: 'anything that hurts, and exercises they can not stand: they get others instead (remember)',
    ask: { en: 'Does anything hurt, or is there an exercise you can’t stand?', da: 'Gør noget ondt, eller er der en øvelse, du ikke kan fordrage?' },
    picks: { en: ['No, nothing', 'My shoulder', 'My back', 'My knee'], da: ['Nej, intet', 'Min skulder', 'Min ryg', 'Mit knæ'] }, many: true, none: true,
  },
} satisfies Record<string, Question>;

/** What makes it theirs, once the week is there. */
const THEIRS = {
  remind: {
    learn: 'what time of day they train, and whether the phone should remind them (do_in_app setting trainAt). No clock time from them: 07:00, 16:00 or 18:00, and say which you took',
    ask: { en: 'What time do you usually train? I can have the phone remind you.', da: 'Hvornår på dagen træner du? Jeg kan få telefonen til at minde dig om det.' },
    picks: { en: ['In the morning, remind me', 'In the afternoon, remind me', 'In the evening, remind me', 'No reminder'], da: ['Om morgenen, mind mig om det', 'Om eftermiddagen, mind mig om det', 'Om aftenen, mind mig om det', 'Ingen påmindelse'] },
  },
  before: {
    learn: 'what made them stop before, or what usually gets in the way: change the week for it (fewer days, shorter, a day to spare) and say what you did',
    ask: { en: 'If you ever stopped training, what got in the way?', da: 'Hvis du er stoppet med at træne før, hvad kom så i vejen?' },
    picks: { en: ['No time', 'I got bored', 'I saw no results', 'I forgot about it', 'I got hurt', 'I never stopped'], da: ['Ingen tid', 'Det blev kedeligt', 'Jeg så ingen resultater', 'Jeg glemte det', 'Jeg blev skadet', 'Jeg er aldrig stoppet'] },
  },
  count: {
    learn: 'whether they want to log food: all of it, only protein (nothing to set; their weight is then enough for the next one), or not at all. Not at all: do_in_app quiet food',
    ask: { en: 'Do you want to keep track of what you eat?', da: 'Vil du holde øje med, hvad du spiser?' },
    picks: { en: ['Yes, everything', 'Only protein', 'No, not at all'], da: ['Ja, det hele', 'Kun protein', 'Nej, slet ikke'] },
  },
  life: {
    learn: 'what their days are like, work, school, shifts, sleep: when training fits, and which day should be the light one (remember). It comes before the food, because sitting all day or being on their feet counts in it',
    ask: { en: 'What are your days like?', da: 'Hvordan ser dine dage ud?' },
    picks: { en: ['I sit most of the day', 'I’m on my feet all day', 'I work shifts', 'No two days are the same'], da: ['Jeg sidder det meste af dagen', 'Jeg er på benene hele dagen', 'Jeg har skiftende vagter', 'Ingen dage er ens'] }, many: true,
  },
  body: {
    learn: 'their weight, height, age and sex, all in this one question: do_in_app food_targets at once, told yes, never set_target, and say what they get and that it is a start',
    ask: { en: 'To work out how much you should eat: what are your weight, height, age and sex? Like “82 kg, 181 cm, 22 years, male”.', da: 'Så jeg kan regne ud, hvor meget du skal spise: hvad er din vægt, højde, alder og dit køn? For eksempel “82 kg, 181 cm, 22 år, mand”.' },
  },
  coached: {
    learn: 'how they want to be coached (remember it as a preference and talk that way from now on; to be left alone is do_in_app setting coachFirst off)',
    ask: { en: 'How should I talk to you?', da: 'Hvordan skal jeg tale til dig?' },
    picks: { en: ['Straight, no wrapping', 'Friendly and patient', 'Push me hard', 'Only when I ask'], da: ['Direkte, uden omsvøb', 'Venligt og tålmodigt', 'Pres mig', 'Kun når jeg spørger'] },
  },
  dates: {
    learn: 'anything in the coming weeks that gets in the way or that they train for, a trip, exams, a match: a break in the plan, a date on the goal, or remember with its days; a month they name is the next one to come, with its year',
    ask: { en: 'Is anything coming up in the next weeks: a trip, exams, a match?', da: 'Sker der noget i de næste uger: en rejse, eksamen, en kamp?' },
    picks: { en: ['Nothing coming up'], da: ['Der sker ikke noget'] },
  },
  eating: {
    learn: 'what they eat on a normal day, and what they do not eat: food you suggest is built on that (remember)',
    ask: { en: 'What do you eat on a normal day, and is there anything you don’t eat?', da: 'Hvad spiser du på en normal dag, og er der noget, du ikke spiser?' },
    wait: true,
  },
  watch: {
    learn: 'whether they wear a watch: then do_in_app open health, and say only what do_in_app how "watch" says about it',
    ask: { en: 'Do you wear a watch that measures sleep and training?', da: 'Går du med et ur, der måler søvn og træning?' },
    picks: { en: ['Yes', 'No'], da: ['Ja', 'Nej'] },
    wait: true,
  },
} satisfies Record<string, Question>;

export type Topic = keyof typeof WEEK | keyof typeof THEIRS;
export const QUESTIONS: Record<Topic, Question> = { ...WEEK, ...THEIRS };
export const TOPICS = Object.keys(QUESTIONS) as Topic[];
export const forWeek = (t: Topic) => t in WEEK;
/** What the model marks its reply with: the question in it, or that they want to start now, or that this is the closing summary. */
export type Mark = Topic | 'later' | 'done';
export const MARKS: Mark[] = [...TOPICS, 'later', 'done'];
