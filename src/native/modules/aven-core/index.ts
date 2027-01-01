/**
 * The open workout's native core, from the app's side. Every call goes to the core's own process and back. The core
 * decides; this only carries requests and reads what it saved. `look`, `send` and `recorded` are what keeps the workout in
 * step (src/contracts/live.ts, CorePort). Formats: src/contracts/journal.ts (lines, state) and commands.ts (requests).
 */
import { requireNativeModule } from 'expo-modules-core';
import { readLine, type CoreAnswer } from '../../../contracts/journal';
import { readHeld, type CorePort } from '../../../contracts/live';
import { readUnrecorded } from '../../../contracts/record';
import type { TrainReminder } from '../../../engine/reminder';
import type { PutOff, Said } from '../../../engine/reminders';

const native = requireNativeModule<{
  available: boolean;
  call(method: string, arg: string | null): string | null;
  ask(method: string, arg: string | null): Promise<string | null>;
  addListener(event: 'saved', listener: () => void): { remove(): void };
  openLiveBarSettings(): boolean;
  saveAs(path: string, name: string): Promise<boolean>;
  isTestBuild(): boolean;
}>('AvenCore');

const parse = (text: string | null): unknown => (text == null ? null : JSON.parse(text));
const ask = async (method: string, arg: unknown) => parse(await native.ask(method, typeof arg === 'string' ? arg : JSON.stringify(arg)));

/** The phone can run a workout on the lock screen (Android 10 or newer). */
export const available: boolean = native.available;

/** A way back in: the core puts right what it shows and has armed, and says what it holds. */
export const look: CorePort['look'] = async () => readHeld(await ask('look', 'app'));

/** One request. The phone's clocks are filled in by the core. */
export const send: CorePort['send'] = async (request) => {
  const raw = (await ask('tell', request)) as { answer: CoreAnswer };
  return { ...readHeld(raw), answer: raw.answer };
};

/** These lines are in history now, so the core can let them go once the workout is over. */
export const recorded: CorePort['recorded'] = async (workoutId, through) => { await ask('recorded', { workoutId, through }); };

/** The coming reminders to train; the core keeps the list and says each at its time. */
export const remind = async (list: TrainReminder[]) => { await ask('remind', list); };

/** What he asked to be reminded of, in the app's language; the core keeps the list and says each once. */
export const asked = async (o: { lang: string; list: Said[]; /** what was put off, and is on the list now */ took?: string[] }) => { await ask('asked', o); };
/** What was put off with "In an hour" on its notification. */
export const later = async () => ((await ask('later', null)) as PutOff[] | null) ?? [];

/** Something was tapped outside the app (the lock screen, the watch) and saved by the core. */
export const onSaved = (listener: () => void) => native.addListener('saved', listener);

/** The lines not yet in history, read in one step for a backup. */
export const unrecorded = () => readUnrecorded((parse(native.call('unrecorded', null)) as unknown[]) ?? [], readLine);

/** The phone's page with Aven's own switch for the live bar; false when it can't be opened. */
export const openLiveBarSettings = () => native.openLiveBarSettings();

/** Android's "save as" window for a file of the app: true once it is written where he chose, false when he closed the window. */
export const saveAs = (uri: string, name: string) => native.saveAs(decodeURIComponent(uri.replace(/^file:\/\//u, '')), name);

export const isTestBuild = () => native.isTestBuild();
