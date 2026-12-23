// The small taps the phone gives back. One place, so their strength is one decision (it waits for the look, like the
// rest; docs/native-app.md). Never awaited: a haptic must not hold up what the finger did.
import * as Haptics from 'expo-haptics';

const quiet = (p: Promise<void>) => { p.catch(() => {}); };

export const haptic = {
  /** a tab changing, a value stepping, a sheet coming to rest */
  select: () => quiet(Haptics.selectionAsync()),
  /** a set ticked, something logged */
  tap: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** a workout finished, a record */
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** something refused */
  warn: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
