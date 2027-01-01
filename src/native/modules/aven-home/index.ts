/**
 * The home as the phone itself draws it: Android's side is in ./android. It is told his day as text (src/home/told.ts) and
 * says what was tapped; it knows no records and no rules. src/native/home/NativePlaces.tsx is what the app uses.
 */
import { requireNativeModule, requireNativeView } from 'expo';
import type { ComponentType, Ref } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

const native = requireNativeModule<{ isOn(): boolean; turn(on: boolean): void; buttons(dark: boolean): void }>('AvenHome');
/** Whether this phone shows the new home or the one before it: a switch in Settings, kept here so the first picture is the right one. */
export const isOn = (): boolean => native.isOn();
export const turn = (on: boolean): void => native.turn(on);
/** The ink of the phone's own three buttons, for whoever has them. */
export const buttons = (dark: boolean): void => native.buttons(dark);

/** One thing on the home for the screen reader (ui/Read.kt), in points. kind: words, a button, a wheel (`now` is where it stands), or a button the app has the word for. */
export interface Read { id: string; kind: 'text' | 'button' | 'wheel' | 'close' | 'add' | 'remove' | 'erase' | 'number'; say: string; now: string; on: boolean; at: [x: number, y: number, w: number, h: number] }

export type HomeSays =
  /** it stands: it needs the screen's edges and the day */
  | { type: 'hello' }
  /** the place is lit */
  | { type: 'ready' }
  /** the moment its words are about, whether they are dark, what lies open over the place, and the sentences that found room after now's first */
  | { type: 'stands'; at: number; dark: boolean; layer: 'widgets' | 'page' | 'edit' | null; then: string }
  /** "you", "go", "coach", "tab1" to "tab3", "first:<widget>" (one with nothing in it yet), "add:<widget>" (its button for a new one), "undo:<id>" (the button on the line that says what was done), "heard:<id>" (he has sent that line away), and what he chose in a small pop-up (src/home/small.ts) */
  | { type: 'tap'; what: string }
  /** a widget's page opens, or the number's: which widget it is about */
  | { type: 'open'; page: string }
  /** what there is to hear and to choose on it, once it stands still: a list of Read, written out */
  | { type: 'read'; all: string }
  /** this phone can't draw it */
  | { type: 'fail'; why: string };
export interface HomeViewRef {
  day(told: string): Promise<void>;
  /** longer stretches of time for the page that is open (src/home/far.ts); '': it has none */
  far(page: string, told: string): Promise<void>;
  /** what was just done, in one line over the bar (src/home/note.ts); '': that line goes */
  note(told: string): Promise<void>;
  insets(top: number, bottom: number): Promise<void>;
  pause(on: boolean, covered: boolean): Promise<void>;
  hold(ms: number): Promise<void>;
  back(): Promise<void>;
  /** One of the things it told to read was chosen (Read.id), or "up" (his widgets), "sooner", "later" (another moment of the day); by: so many lines further, for a wheel, else 0. */
  act(id: string, by: number): Promise<void>;
}
export const HomeView: ComponentType<ViewProps & { ref?: Ref<HomeViewRef>; onSay: (e: NativeSyntheticEvent<HomeSays>) => void }> = requireNativeView('AvenHome');
