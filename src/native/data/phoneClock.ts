/** The phone's own alarm clock (modules/aven-core, AvenClockModule.kt): when it rings next, setting an alarm, and its list. */
import { requireOptionalNativeModule } from 'expo-modules-core';

const native = requireOptionalNativeModule<{ nextAlarm(): number | null; setAlarm(hour: number, minute: number): boolean; showAlarms(): boolean }>('AvenClock');

/** ms, or nothing when no alarm is set. */
export const nextAlarm = (): number | undefined => native?.nextAlarm() ?? undefined;
/** False when this phone has no clock app that takes it. */
export const setAlarm = (hour: number, minute: number): boolean => native?.setAlarm(hour, minute) ?? false;
/** The clock's own list of alarms, where one is changed or turned off. */
export const showAlarms = (): boolean => native?.showAlarms() ?? false;
