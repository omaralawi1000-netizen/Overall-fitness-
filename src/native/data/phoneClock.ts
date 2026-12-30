/** The phone's own alarm clock (modules/aven-core, AvenClockModule.kt): when it rings next, setting an alarm, and its list. */
import { requireOptionalNativeModule } from 'expo-modules-core';

const native = requireOptionalNativeModule<{ nextAlarm(): number | null; wakes(): { at: number | null; hidden: boolean } | null; setAlarm(hour: number, minute: number, days: number[], title: string): boolean; showAlarms(): boolean }>('AvenClock');

/** ms, or nothing when no alarm is set. */
export const nextAlarm = (): number | undefined => native?.nextAlarm() ?? undefined;
/** The alarm that wakes him, for Home: a rest or a reminder of Aven's own can stand in front of it, and then "none" may only mean that it can't be seen. */
export const wakes = (): { alarm?: number; alarmHidden?: true } => { const w = native?.wakes(); return { ...(w?.at != null ? { alarm: w.at } : {}), ...(w?.hidden ? { alarmHidden: true as const } : {}) }; };
/** `days` it comes back on, 0 is Sunday; none is only the next time. False when this phone has no clock app that takes it. */
export const setAlarm = (hour: number, minute: number, days: number[] = [], title = ''): boolean => native?.setAlarm(hour, minute, days, title) ?? false;
/** The clock's own list of alarms, where one is changed or turned off. */
export const showAlarms = (): boolean => native?.showAlarms() ?? false;
