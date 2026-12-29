import type { Phone, PhoneEvent } from '../../src/engine/phone';

/** A phone's calendar and clock in memory. `yes`: what he answers when Android asks for the calendar. */
export function fakePhone(events: (Omit<PhoneEvent, 'end'> & { end?: number })[] = [], o: { may?: boolean; yes?: boolean; clock?: 'set' | 'unsure' | 'no'; writes?: boolean } = {}) {
  let may = o.may ?? true, n = 0;
  const has = new Map<string, PhoneEvent>(events.map((e) => [e.id, { end: e.begin + 3_600_000, ...e }])), alarms: string[] = [], log = { asked: 0, reads: 0 };
  const phone: Phone = {
    may: async () => may, ask: async () => { log.asked++; may = o.yes ?? true; return may; },
    read: async (from, to) => { log.reads++; return [...has.values()].filter((e) => e.begin < to && e.end > from); },
    get: async (id) => has.get(id) ?? null,
    put: async ({ title, begin, end, allDay, place }, id = `new${++n}`) => { if (o.writes === false) return null; has.set(id, { ...has.get(id), id, title, begin, end, ...(allDay ? { allDay } : {}), ...(place ? { place } : {}) }); return id; },
    take: async (id) => has.delete(id),
    alarm: async (h, m, days, title) => { const how = o.clock ?? 'set'; if (how === 'set') alarms.push(`${h}:${String(m).padStart(2, '0')} ${days.join('')} ${title}`.replace(/\s+/gu, ' ')); return how; },
  };
  return { phone, has, alarms, log, titles: () => [...has.values()].map((e) => e.title) };
}
