/**
 * The phone's calendar and clock for the Coach (src/engine/phone.ts, `Phone`; modules/aven-core, PhoneCalendar.kt and AlarmTrip.kt).
 * Android asks about the calendar once, the first time something needs it. Nothing read here is kept or written down.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AppState, PermissionsAndroid } from 'react-native';
import type { Phone, PhoneEvent } from '../../engine/phone';
import { nextAlarm, setAlarm } from './phoneClock';

const native = requireOptionalNativeModule<{ read(from: number, to: number): Promise<string>; get(id: string): Promise<string | null>; put(event: string, id: string | null): Promise<string | null>; take(id: string): Promise<boolean> }>('AvenCalendar');
const BOTH = [PermissionsAndroid.PERMISSIONS.READ_CALENDAR, PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR];
const may = async () => (await Promise.all(BOTH.map((p) => PermissionsAndroid.check(p)))).every(Boolean);

/** When it rings first. */
const nextTime = (hour: number, minute: number, days: number[], now: number) => {
  for (let k = 0; ; k++) { const d = new Date(now); d.setDate(d.getDate() + k); d.setHours(hour, minute, 0, 0); if (d.getTime() > now && (!days.length || days.includes(d.getDay()))) return d.getTime(); }
};
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
/** Some clocks open their own page first: then it is looked at when he is back. */
const back = () => new Promise<void>((done) => { if (AppState.currentState === 'active') return done(); const s = AppState.addEventListener('change', (x) => { if (x === 'active') { s.remove(); done(); } }); });

export const phone: Phone | undefined = native ? {
  may,
  ask: async () => { await PermissionsAndroid.requestMultiple(BOTH); return may(); },
  read: async (from, to) => JSON.parse(await native.read(from, to)) as PhoneEvent[],
  get: async (id) => JSON.parse(await native.get(id) ?? 'null') as PhoneEvent | null,
  put: (e, id) => native.put(JSON.stringify(e), id ?? null),
  take: (id) => native.take(id),
  alarm: async (hour, minute, days, title) => {
    const rings = nextTime(hour, minute, days, Date.now());
    if (!setAlarm(hour, minute, days, title)) return 'no';
    // it is set when the phone itself has it; one that rings before it stands in front of it, and says nothing against it
    for (const ms of [250, 500, 800, 1200]) { await wait(ms); await back(); const next = nextAlarm(); if (next !== undefined && next <= rings) return 'set'; }
    return 'unsure';
  },
} : undefined;
