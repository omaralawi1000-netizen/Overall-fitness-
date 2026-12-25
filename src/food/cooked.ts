/**
 * Foods that weigh one thing raw and another on the plate. Said without "raw", they were eaten cooked: nobody eats 200 g
 * of dry rice. The other one is a tap away, and what you log yourself wins after three times (sure.ts).
 */
import { foodById } from './library';
import type { Food } from './types';

/** [cooked, raw, other raw ones in the library that become the same] */
const PAIRS: [string, string, ...string[]][] = [
  ['ref:rice-cooked', 'ref:rice-dry', 'dtu:1252', 'dtu:1271'], ['ref:pasta-cooked', 'ref:pasta-dry', 'dtu:305'],
  ['ref:potato-boiled', 'ref:potato-raw', 'dtu:4'], ['ref:lentils-cooked', 'ref:lentils-dry', 'dtu:681'],
  ['ref:chicken-cooked', 'ref:chicken-raw', 'dtu:795'], ['ref:chicken-thigh-cooked', 'ref:chicken-thigh-raw'],
  ['ref:beef-mince-cooked', 'ref:beef-mince-raw', 'dtu:942', 'dtu:1739'], ['ref:beef-mince-8-cooked', 'ref:beef-mince-8', 'dtu:1611'],
  ['ref:salmon-cooked', 'ref:salmon-raw', 'dtu:30', 'dtu:1658'], ['ref:egg-boiled', 'ref:egg-raw'],
];

/** What this raw food is once it's cooked. */
export const cookedOf = (id: string): Food | undefined => { const p = PAIRS.find(([, ...raw]) => raw.includes(id)); return p && foodById(p[0]); };

/** What this food on the plate was before it was cooked, for one tap on a logged one. Eggs are counted, not weighed. */
export const rawOf = (id: string): Food | undefined => (id === 'ref:egg-boiled' ? undefined : foodById(PAIRS.find(([cooked]) => cooked === id)?.[1] ?? ''));
