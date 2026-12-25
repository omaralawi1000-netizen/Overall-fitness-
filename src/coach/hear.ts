/**
 * One thing said to the Coach's mic, from the phone's own speech recognition to a line on the same path as typing
 * (docs/coach/IN-APP.md, "Logging fast"). The words stand in the message field as they are heard. A pause ends the line and
 * sends it, unless it plainly goes on ("300 g rice and"): then the phone listens on. The live voice is something else.
 */
import type { AnyRecord } from '../engine/model';
import { exerciseInfo, exerciseName } from '../engine/training';
import { plainName } from '../food/library';
import { usualFoods } from '../food/recent';
import { unfinished } from './quick-log';

/** What the phone tells while it listens (Ear.kt): `text` is the words so far, the whole line, how loud (0 to 1), or why it failed. */
export interface HeardNow { what: 'ready' | 'words' | 'level' | 'done' | 'failed'; text: string }
export interface Ear { listen: () => void; stop: () => void; cancel: () => void }
/** Why it ended without sending: nothing was said, more was coming, or it couldn't hear just now. */
export type NotSent = 'nothing' | 'more' | 'permission' | 'network' | 'failed';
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
  /** how long the phone may take over the last words once he tapped stop */
  patience?: number;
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

export function hearing(o: HearOptions) {
  let on: Hearing = 'off', parts = '', now = '', stopping = false, timer: ReturnType<typeof setTimeout> | undefined;
  const to = (x: Hearing) => { if (on !== x) { on = x; o.state(x); } };
  const all = () => joined(parts, now).trim();
  const over = () => { clearTimeout(timer); o.ear.cancel(); to('off'); };
  const send = () => { const line = all().replace(/([^.])\.$/u, '$1'); over(); if (line) o.line(line); else o.ended('nothing', ''); };
  return {
    start() {
      if (on !== 'off') return;
      parts = now = ''; stopping = false;
      to('starting');
      o.ear.listen();
    },
    /** Tapped again: this is the whole line, whatever it ends on. */
    stop() {
      if (on === 'off' || stopping) return;
      if (on === 'starting' && !parts) { over(); return; }
      stopping = true;
      o.ear.stop();
      timer = setTimeout(send, o.patience ?? 2500);
    },
    /** Not wanted after all, or he goes on typing: nothing is sent. What to do with the words is the screen's. */
    cancel() { if (on !== 'off') over(); },
    heard({ what, text }: HeardNow) {
      if (on === 'off') return;
      const x = { what, text: asTyped(text) };
      if (x.what === 'ready') to('on');
      else if (x.what === 'words') { now = x.text; o.words(all()); }
      else if (x.what === 'done') {
        parts = joined(parts, x.text); now = '';
        o.words(parts);
        if (stopping || !goesOn(parts)) send(); else o.ear.listen();
      } else if (x.what === 'failed') {
        if (stopping && all()) { send(); return; }
        const why: NotSent = x.text === 'nothing' ? (all() ? 'more' : 'nothing') : x.text === 'permission' || x.text === 'network' ? x.text : 'failed';
        over(); o.ended(why, all());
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
