/**
 * One thing said to the Coach's mic, from the phone's own speech recognition to a line on the same path as typing
 * (docs/coach/IN-APP.md, "Logging fast"). The words stand in the message field as they are heard. A pause ends the line, but
 * a breath is a pause too: something to log is sent at once and the phone listens on a moment, so "500 g skyr", a breath,
 * "and 200 g blueberries" is both; a question for the Coach waits a moment for its other half. The live voice is something else.
 */
import type { AnyRecord } from '../engine/model';
import { exerciseInfo, exerciseName } from '../engine/training';
import { plainName } from '../food/library';
import { usualFoods } from '../food/recent';
import { unfinished } from './quick-log';

/** What the phone tells while it listens (Ear.kt): `text` is the words so far, the whole line, how loud (0 to 1), or why it failed. `turn`: which `listen` it is about. */
export interface HeardNow { what: 'ready' | 'words' | 'level' | 'done' | 'failed'; text: string; turn?: number }
export interface Ear { listen: (turn: number) => void; stop: () => void; cancel: () => void }
/** Why it ended without sending: nothing was said, more was coming, what came after a log is no log (it stays in the field), or it couldn't hear just now. */
export type NotSent = 'nothing' | 'more' | 'after' | 'network' | 'failed';
export type Hearing = 'off' | 'starting' | 'on';

export interface HearOptions {
  ear: Ear;
  /** the words so far */
  words: (text: string) => void;
  /** he is done: this goes to the Coach */
  line: (text: string) => void;
  /** it ended without sending; the words heard so far stay in the field */
  ended: (why: NotSent, words: string) => void;
  state: (now: Hearing) => void;
  /** a line that is logged or put right without the Coach */
  logs: (line: string) => boolean;
}
/** ms: for the phone's last words once it is told to stop; without a new word (a phone that hangs, or a loud gym it never hears a pause in); for the other half of a question; for more to log; for what comes next while he tells his day */
export const WAITS = { last: 2500, dead: 10_000, half: 1500, more: 3000, day: 4000 };

/** "so today I slept like seven hours": he tells his day, and thinks between the parts. It goes in as one, so nothing is sent at the first pause. */
const DAY = /(?<!\p{L})(?:today|yesterday|i dag|i går|my day|min dag|this morning|i morges|woke up|vågnede|breakfast|morgenmad|lunch|frokost|dinner|aftensmad|slept|sov)(?!\p{L})/giu;
const OPENS = /^((?:(?:ok|okay|so|well|alright|right|hey|altså|nå|så)[\s,]+)*)(?:today|yesterday|i dag|i går|my day|min dag)(?!\p{L})/iu;
function tellsDay(text: string): boolean {
  const n = text.trim().split(/\s+/u).length, opens = OPENS.exec(text.trim()), said = new Set([...text.matchAll(DAY)].map((m) => m[0].toLowerCase()));
  // "yesterday I had 3 eggs" is one thing, and goes in at once
  return !/\?\s*$/u.test(text) && ((!!opens && n >= (opens[1] ? 4 : 8)) || (said.size >= 2 && n >= 8));
}

/** "300 grams of, uh, wait": a thought that isn't finished. */
const THINKING = /[\s,.]*(?<!\p{L})(?:u+h+|u+m+|e+r+m*|h+m+|øh+m*|hold on|wait(?: a (?:second|minute|sec))?|let me (?:see|think)|vent(?: lige| lidt)?|lige et øjeblik)[\s,.…]*$/iu;
/** What speech recognition writes its own way, as he would have typed it: "92.5 * 6", "7 1/2 hours", and "90 4 7", which is "90 for 7". */
const asTyped = (text: string) => text.replace(/\s*\*\s*(?=\d)/gu, ' x ').replace(/(\d)\s+(?:and\s+|og\s+)?([13])\/([24])(?!\d)/gu, (_, n: string, a: string, b: string) => `${n}${String(Number(a) / Number(b)).slice(1)}`)
  .replace(/^(\d{2,3}(?:[.,]\d+)?(?:\s*kg)?) 4 (\d{1,2})(?=\.?$)/u, '$1 for $2');
const goesOn = (text: string) => THINKING.test(text) || unfinished(text.replace(/[.…]+$/u, ''));
/** One line of what was heard before a pause and after it. */
function joined(before: string, more: string): string {
  if (!before || !more) return before || more;
  return `${before.replace(THINKING, '').replace(/[\s.…]+$/u, '')} ${/^\p{Lu}\p{Ll}/u.test(more) && !/^I['’ ]/u.test(more) ? more[0].toLowerCase() + more.slice(1) : more}`;
}

/** "and 200 g blueberries", said after the skyr was sent */
const AND = /^(?:(?:and|og|plus|then|så|also|også)\s+)+/iu;

export function hearing(o: HearOptions) {
  let on: Hearing = 'off', parts = '', now = '', stopping = false, sent = false, turn = 0, timer: ReturnType<typeof setTimeout> | undefined, alive: ReturnType<typeof setTimeout> | undefined;
  const to = (x: Hearing) => { if (on !== x) { on = x; o.state(x); } };
  const all = () => joined(parts, now).trim();
  const line = () => { const x = all().replace(/([^.])\.$/u, '$1'); return sent ? x.replace(AND, '') : x; };
  const wait = (ms: number, then: () => void) => { clearTimeout(timer); timer = setTimeout(then, ms); };
  /** no new word for a long while: the phone is asked for what it has, and that is what there is */
  const lives = () => { clearTimeout(alive); alive = setTimeout(() => { o.ear.stop(); wait(WAITS.last, () => (all() && !goesOn(all()) ? send() : fail(all() ? 'more' : 'failed'))); }, WAITS.dead); };
  const over = () => { clearTimeout(timer); clearTimeout(alive); o.ear.cancel(); to('off'); };
  const listen = () => { lives(); o.ear.listen(++turn); };
  /** it ends without sending. Nothing after a line that did go is no news. */
  const fail = (why: NotSent) => { const words = all(); over(); if (words || !sent) o.ended(why, words); };
  const send = () => { const x = line(); if (!x) { fail('nothing'); return; } if (sent && !stopping && !o.logs(x) && !tellsDay(x)) { fail('after'); return; } over(); o.line(x); };
  return {
    start() {
      if (on !== 'off') return;
      parts = now = ''; stopping = sent = false;
      to('starting');
      listen();
    },
    /** Tapped again: this is the whole line, whatever it ends on. */
    stop() {
      if (on === 'off' || stopping) return;
      if (!all() && (on === 'starting' || sent)) { over(); return; }
      stopping = true;
      o.ear.stop();
      wait(WAITS.last, send);
    },
    /** Not wanted after all, or he goes on typing: nothing is sent. What to do with the words is the screen's. */
    cancel() { if (on !== 'off') over(); },
    heard({ what, text, turn: of }: HeardNow) {
      if (on === 'off' || (of !== undefined && of !== turn)) return;
      if (what === 'level') return;
      lives();
      const said = asTyped(text);
      if (what === 'ready') to('on');
      else if (what === 'words') { if (!stopping) clearTimeout(timer); now = said; o.words(all()); }
      else if (what === 'done') {
        parts = joined(parts, said); now = '';
        o.words(parts);
        if (stopping) send();
        else if (goesOn(parts)) { clearTimeout(timer); listen(); }
        else if (tellsDay(parts)) { clearTimeout(timer); listen(); wait(WAITS.day, send); }
        else if (o.logs(line())) { const x = line(); parts = ''; sent = true; o.line(x); listen(); wait(WAITS.more, over); }
        else if (sent) fail('after');
        else { listen(); wait(WAITS.half, send); }
      } else if (what === 'failed') {
        if (all() && (stopping || !goesOn(all()))) send();
        else fail(text === 'nothing' ? (all() ? 'more' : 'nothing') : text === 'network' ? 'network' : 'failed');
      }
    },
  };
}

/** The language the phone should listen for: his phone's own country where speech recognition knows it, else the usual one. */
export function spokenIn(lang: 'en' | 'da', phone = ''): string {
  if (lang === 'da') return 'da-DK';
  const country = /^en-(AU|CA|GB|IE|IN|SG)\b/iu.exec(phone)?.[1];
  return `en-${country?.toUpperCase() ?? 'US'}`;
}

/** Names he is likely to say, for the phone's speech recognition to lean towards: what he eats most, and the lifts of his last workouts. */
export function likelyWords(records: AnyRecord[], now: number, lang: 'en' | 'da'): string[] {
  const foods = usualFoods(records, now).slice(0, 60).map((u) => plainName(u.food, lang).split(',')[0]);
  const lifts = records.flatMap((r) => (r.kind === 'slot' && !r.deleted ? [r] : [])).slice(-60).map((x) => exerciseName(exerciseInfo(x.exerciseId, records), lang));
  return [...new Set([...foods, ...lifts])].filter((x) => x && x.length < 40).slice(0, 90);
}
