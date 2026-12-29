/** Health Connect from the app's side (Watch.kt): what is there, as it is there. What it means is src/health/watch.ts. */
import { requireNativeModule } from 'expo-modules-core';
import type { SendPlan } from '../../../health/send';
import type { WatchState } from '../../../health/sync';
import type { ReadWindow, WatchRead } from '../../../health/watch';

const native = requireNativeModule<{
  state(): string;
  openPermissions(): boolean;
  read(from: number, to: number): Promise<string>;
  write(plan: string): Promise<null>;
  noteSteps(on: boolean): void;
  forgetNotes(upTo: number): void;
}>('AvenWatch');

export const state = () => JSON.parse(native.state()) as WatchState;
export const read = async (w: ReadWindow) => JSON.parse(await native.read(w.from, w.to)) as WatchRead;
export const write = async (plan: SendPlan) => { await native.write(JSON.stringify(plan)); };
/** Android's own page with Aven's switches for health data. */
export const openPermissions = () => native.openPermissions();
/** Note the day's step count about once an hour while the app is closed. */
export const noteSteps = (on: boolean) => native.noteSteps(on);
export const forgetNotes = (upTo: number) => native.forgetNotes(upTo);
