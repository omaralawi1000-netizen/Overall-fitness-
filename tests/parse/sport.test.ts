import { describe, expect, it } from 'vitest';
import { readSport } from '../../src/engine/parse/sport';

describe('reading a practice', () => {
  it.each([
    ['wrestling 90 minutes', 'en', { type: 'wrestling', minutes: 90 }], ['brydning i halvanden time', 'da', { type: 'wrestling', minutes: 90 }], ['halvanden times brydning', 'da', { type: 'wrestling', minutes: 90 }],
    ['to timers brydning', 'da', { type: 'wrestling', minutes: 120 }], ['wrestled for an hour and a half', 'en', { type: 'wrestling', minutes: 90 }], ['wrestling 1h 15 min 5 rounds hard', 'en', { type: 'wrestling', minutes: 75, rounds: 5, intensity: 2 }],
    ['ran 5 km in 28 min', 'en', { type: 'run', minutes: 28, distance: { value: 5, unit: 'km' } }], ['ude og løbe 5 km', 'da', { type: 'run', distance: { value: 5, unit: 'km' } }], ['cyklede 12,5 km', 'da', { type: 'cycle', distance: { value: 12.5, unit: 'km' } }],
  ] as const)('%s', (text, lang, want) => { expect(readSport(text, lang)).toMatchObject(want); });

  it.each(['200 g skyr', 'bench press 80 kg', 'I feel tired', 'løbesko', '3 times', ''])('is not a practice: "%s"', (text) => { expect(readSport(text)).toBeNull(); });

  it('keeps the words it did not use, so nothing said gets lost', () => {
    expect(readSport('wrestling 90 minutes and my knee hurts')!.rest).toMatch(/knee/);
    expect(readSport('brød med ost', 'da')!.rest).toMatch(/ost/); // bread, or "wrestled"
    expect(readSport('brydning i går 90 min', 'da')!.rest).toMatch(/i går/);
  });
});
