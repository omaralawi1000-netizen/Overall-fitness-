/**
 * The Coach screen's words in English and Danish, shared by the web page (src/app/coach.ts) and the phone app
 * (src/native/coach/), so both say the same thing. Words only one of them needs stay with it.
 */
import type { Engine } from '../engine/engine';
import { PAGES, type Page } from './app-guide';

export const CHAT_WORDS = {
  en: {
    title: 'Coach', morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Late one', bigWait: 'A bigger question. Thinking it through, about half a minute.', stillWait: 'Still on it. Plans take the longest.', settings: 'Settings', keyH: 'Your Claude key', change: 'Change',
    fbH: 'Your ratings', send2: 'Send', spendH: 'Spent this month', langH: 'Language',
    newChat: 'New conversation', ph: 'Ask your Coach…', keyT: 'Add your Claude key', keyThen: 'Then the Coach answers: “{x}”', keyP: 'The Coach answers with Claude. Paste your API key once; it stays on this phone and is never sent anywhere but to Claude. Plain logging works without one: “200 g skyr”, “500 ml water”, “I weigh 94.4”, “wrestling 90 minutes”, “start push”, “undo”.',
    keyIn: 'sk-ant-…', save: 'Save', keyBad: "That doesn't look like a Claude key (it starts with sk-ant-).", keySet: 'Saved on this phone', keyNone: 'Not added yet',
    dataLine: '{w} · {f}', w1: '1 workout', wN: '{n} workouts', f1: '1 food logged', fN: '{n} foods logged', dataNone: 'No training or food data yet',
    hello: 'Ask anything about your training, food, weight or recovery. I read your log and can change things for you, always with Undo.',
    s1: 'How is my training going?', s2: 'Why am I so tired this week?', s3: "What should I eat today?",
    did: 'Done', undo: 'Undo', undoAll: 'Undo all', undone: 'Undone', undoChanged: 'You changed that since, so your change is kept. Edit it there if you want it back.', undoFailed: "Couldn't undo it. Try again.", apply: 'Apply', more: 'More', good: 'Good answer', bad: 'Bad answer',
    whyP: 'What was wrong? (optional)', thanks: 'Saved. It becomes a test case.', thanksUp: 'Thanks.', retry: 'Try again', noKey: 'Add your Claude key first.',
    fbS: '{n} · {d} thumbs-down · {x} not sent yet', r1: '1 rating', rN: '{n} ratings', fbNone: 'No ratings yet', spendS: '${u} · {n} answers', spend1: '${u} · 1 answer', exported: 'Saved {n} ratings to a file.',
    skipIt: 'Skip this one', noneOf: 'None of these', justStart: 'Just start, the rest later', several: 'Pick one or more', putIn: 'Put it in', meeting: 'Getting to know you', phPick: 'Or write it yourself…', phType: 'Type your answer…',
    send: 'Send', cleared: 'New conversation started.', failedApply: "That change couldn't be made.", waitFirst: 'Wait for the answer first.',
    openFailed: "Your data couldn't be opened. Close the app and open it again.",
  },
  da: {
    title: 'Coach', morning: 'Godmorgen', afternoon: 'God eftermiddag', evening: 'God aften', night: 'Sent oppe', bigWait: 'Et større spørgsmål. Jeg tænker det igennem, cirka et halvt minut.', stillWait: 'Stadig i gang. Planer tager længst.', settings: 'Indstillinger', keyH: 'Din Claude-nøgle', change: 'Skift',
    fbH: 'Dine vurderinger', send2: 'Send', spendH: 'Brugt denne måned', langH: 'Sprog',
    newChat: 'Ny samtale', ph: 'Spørg din Coach…', keyT: 'Tilføj din Claude-nøgle', keyThen: 'Så svarer Coachen på: “{x}”', keyP: 'Coachen svarer med Claude. Indsæt din API-nøgle én gang; den bliver på telefonen og sendes kun til Claude. Almindelig logning virker uden: “200 g skyr”, “500 ml vand”, “jeg vejer 94,4”, “brydning 90 minutter”, “start push”, “fortryd”.',
    keyIn: 'sk-ant-…', save: 'Gem', keyBad: 'Det ligner ikke en Claude-nøgle (den starter med sk-ant-).', keySet: 'Gemt på telefonen', keyNone: 'Ikke tilføjet endnu',
    dataLine: '{w} · {f}', w1: '1 træning', wN: '{n} træninger', f1: '1 madpost', fN: '{n} madposter', dataNone: 'Ingen trænings- eller maddata endnu',
    hello: 'Spørg om din træning, mad, vægt eller restitution. Jeg læser din log og kan ændre ting for dig, altid med Fortryd.',
    s1: 'Hvordan går min træning?', s2: 'Hvorfor er jeg så træt i denne uge?', s3: 'Hvad skal jeg spise i dag?',
    did: 'Gjort', undo: 'Fortryd', undoAll: 'Fortryd alt', undone: 'Fortrudt', undoChanged: 'Du har ændret det siden, så din ændring bliver. Ret det der, hvis du vil have det tilbage.', undoFailed: 'Det kunne ikke fortrydes. Prøv igen.', apply: 'Anvend', more: 'Mere', good: 'Godt svar', bad: 'Dårligt svar',
    whyP: 'Hvad var galt? (valgfrit)', thanks: 'Gemt. Det bliver en testcase.', thanksUp: 'Tak.', retry: 'Prøv igen', noKey: 'Tilføj din Claude-nøgle først.',
    fbS: '{n} · {d} tommel ned · {x} ikke sendt endnu', r1: '1 vurdering', rN: '{n} vurderinger', fbNone: 'Ingen vurderinger endnu', spendS: '${u} · {n} svar', spend1: '${u} · 1 svar', exported: '{n} vurderinger gemt i en fil.',
    skipIt: 'Spring den over', noneOf: 'Ingen af dem', justStart: 'Bare gå i gang, resten senere', several: 'Vælg en eller flere', putIn: 'Læg den ind', meeting: 'Vi lærer hinanden at kende', phPick: 'Eller skriv selv…', phType: 'Skriv dit svar…',
    send: 'Send', cleared: 'Ny samtale startet.', failedApply: 'Den ændring kunne ikke laves.', waitFirst: 'Vent på svaret først.',
    openFailed: 'Dataene kunne ikke åbnes. Luk appen og åbn den igen.',
  },
};
export type ChatWord = keyof typeof CHAT_WORDS.en;

/** `{name}` in a phrase replaced by its value. One without a value stays as it is: a hole in a sentence (“train at  came along”, 27 Dec) is
 * read past in a test, and `{at}` is not */
export const fill = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (whole, n) => (n in v ? String(v[n] ?? '') : whole));

/** what an offered change would do, from the label it gets once done: "changed water 500 → 250 ml" is "Change water …" until he taps */
const TO_DO: [RegExp, string][] = [
  [/^logged /iu, 'Log '], [/^changed /iu, 'Change '], [/^moved /iu, 'Move '], [/^skipped /iu, 'Skip '], [/^started /iu, 'Start '], [/^undid: /iu, 'Undo: '],
  [/^remembered /iu, 'Remember '], [/^updated /iu, 'Update '], [/^forgot /iu, 'Forget '], [/^closed /iu, 'Close '],
  [/^copied /iu, 'Copy '], [/^removed /iu, 'Remove '], [/^deleted /iu, 'Delete '], [/^saved /iu, 'Save '], [/^added /iu, 'Add '], [/^fixed /iu, 'Fix '], [/^finished /iu, 'Finish '], [/^paused /iu, 'Pause '],
  [/^threw away: /iu, 'Throw away '], [/^took /iu, 'Take '], [/^goal: /iu, 'Save the goal: '], [/^promised(?=[: ])/iu, 'Promise'],
  [/^loggede /iu, 'Log '], [/^rettede /iu, 'Ret '], [/^flyttede /iu, 'Flyt '], [/^sprang over /iu, 'Spring over '], [/^startede /iu, 'Start '], [/^fortrød: /iu, 'Fortryd: '],
  [/^huskede /iu, 'Husk '], [/^glemte /iu, 'Glem '], [/^afsluttede /iu, 'Afslut '],
  [/^kopierede /iu, 'Kopiér '], [/^slettede /iu, 'Slet '], [/^fjernede /iu, 'Fjern '], [/^gemte /iu, 'Gem '], [/^tilføjede /iu, 'Tilføj '], [/^droppede /iu, 'Drop '], [/^smed væk: /iu, 'Smid væk: '], [/^tog /iu, 'Tag '], [/^mål: /iu, 'Gem målet: '], [/^lovede(?=[: ])/iu, 'Lov'],
];
export function offerLabel(label: string, lang: 'en' | 'da', name?: string): string {
  // a set: the exercise stands in the question already
  if (name === 'log_set' || name === 'log_sets') return `Log ${label.slice(name === 'log_set' ? label.lastIndexOf(' · ') + 3 : label.lastIndexOf(', ') + 2)}`;
  const found = TO_DO.find(([re]) => re.test(label));
  return found ? label.replace(found[0], found[1]) : `${CHAT_WORDS[lang].apply}: ${label}`;
}

/** Calories in the Coach's words as every screen writes them (fmtNum): "3150 kcal" reads "3,150 kcal", in Danish "3.150 kcal". */
const thousands = (text: string, lang: 'en' | 'da') => text.replace(/\d[\d.,]*(?:\s?(?:-|–|to|til)\s?\d[\d.,]*)?(?=\s?kcal)/giu, (all) => all.replace(/(?<![\d.,])(\d{1,3})[.,]?(\d{3})(?![\d.,]*\d)/gu, `$1${lang === 'da' ? '.' : ','}$2`));
/** The Coach's words as the phone shows them: calories as every screen writes them, and a number never parted from what it counts ("75 kg / × 8", OnePlus, 28 Dec). */
export const asShown = (text: string, lang: 'en' | 'da') => thousands(text, lang).replace(/(\d) (?=\p{Ll}|×)/gu, '$1\u00a0').replace(/(?<=(?:\d|kg|lb|bodyweight|kropsvægt)[ \u00a0]?)[ \u00a0]× (?=\d)/gu, '\u00a0×\u00a0').replace(/(\d[ \u00a0]×) (?=\p{L})/gu, '$1\u00a0')
  .replace(/ → (?=\S)/gu, '\u00a0→\u00a0').replace(/\((about|ca\.) (?=\d)/gu, '($1\u00a0');

/** The phone's question and what can be the answer, apart: “Which cola was it?” with its list, which the native chat draws as buttons. */
export const choicesIn = (text: string): { text: string; choices: string[] } => {
  const lines = text.split('\n'), choices = lines.flatMap((x) => /^\d\. (.+)$/u.exec(x)?.[1] ?? []);
  return choices.length > 1 ? { text: lines.filter((x) => !/^\d\. /u.test(x)).join('\n').trim(), choices } : { text, choices: [] };
};

const DOT = '\u00a0· ', parted = (text: string) => text.split(/[ \u00a0]· /u);
/** "a · b · c", with a new line in the place of the dots in `gone` (ui/Dotted.tsx). */
export const withDots = (text: string, gone: readonly number[]) => parted(text).reduce((all, part, i) => all + (gone.includes(i - 1) ? '\n' : DOT) + part);
/** Which of the dots stand last on a line, when the phone broke `withDots(text, gone)` into these. */
export function dotsAtEnds(text: string, gone: readonly number[], lines: readonly string[]): number[] {
  const ends = new Set<number>();
  let at = 0;
  for (const l of lines.slice(0, -1)) ends.add(at += l.length);
  const parts = parted(text), found: number[] = [];
  let end = 0;
  parts.slice(0, -1).forEach((part, i) => { end += part.length + (gone.includes(i) ? 1 : DOT.length); if (!gone.includes(i) && ends.has(end)) found.push(i); });
  return found;
}

/** The button to a page of the app (in-app.ts `open`), or to the phone's own settings. */
export const openLabel = (page: Page | 'phone' | 'clock', lang: 'en' | 'da') => page === 'clock' ? (lang === 'da' ? 'Åbn uret' : 'Open the clock') : page === 'phone' ? (lang === 'da' ? 'Åbn telefonens indstillinger' : 'Open the phone’s settings') : `${lang === 'da' ? 'Åbn' : 'Open'} ${PAGES[page][lang === 'da' ? 1 : 0]}`;

/** The greeting: the time of day, and the first name in the data if there is one. */
export function greeting(lang: 'en' | 'da', hour: number, fullName?: string) {
  const w = CHAT_WORDS[lang];
  const part = hour < 5 ? w.night : hour < 12 ? w.morning : hour < 18 ? w.afternoon : w.evening;
  const name = fullName?.split(' ')[0];
  return name ? `${part}, ${name}` : part;
}

/** What the Coach can read, in one line: "12 workouts · 340 foods logged". */
export function dataCounts(e: Engine, lang: 'en' | 'da') {
  const w = CHAT_WORDS[lang];
  const s = e.all('session').filter((x) => x.state === 'finished').length, f = e.all('food').length;
  return s || f ? fill(w.dataLine, { w: s === 1 ? w.w1 : fill(w.wN, { n: s }), f: f === 1 ? w.f1 : fill(w.fN, { n: f }) }) : w.dataNone;
}
