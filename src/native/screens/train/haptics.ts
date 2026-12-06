// Touch feedback for the workout, kept to three strengths. React Native's own Vibration for now (no extra package);
// the strengths are a guess until Omar feels them, and expo-haptics can replace this file alone.
import { Vibration } from 'react-native';

export const buzz = {
  /** a detent: a number stepping under the finger */
  tick: () => Vibration.vibrate(6),
  /** a set ticked, a button that commits */
  firm: () => Vibration.vibrate(18),
  /** the rest is over; a new best */
  big: () => Vibration.vibrate([0, 40, 70, 40]),
};
