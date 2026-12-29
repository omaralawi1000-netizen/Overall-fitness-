/** The numbers typed for a set (engine/pad.ts): taps, digits and the ruler's glide, without a screen. */
import { describe, expect, it } from 'vitest';
import * as pad from '../../src/engine/pad';
import { parseDecimal } from '../../src/engine/units';

const bench = (kg = 80, reps = 8) => pad.open({ logType: 'weightReps', values: { kg, reps } }, 'kg');

describe('a flick on the ruler', () => {
  it('that is still gliding never reaches the field he tapped next (Codex, 24 Dec)', () => {
    let p = pad.flick(pad.grab(bench()));
    p = pad.glideTo(p, 1);
    expect(p.text.kg).toBe('82.5');
    p = pad.pick(p, 'reps');
    for (let i = 2; i < 12; i++) p = pad.glideTo(p, i);
    expect(p.text).toMatchObject({ kg: '82.5', reps: '8' });
  });
  it('stops at a digit, at + and at a new touch, and runs on when nothing is touched', () => {
    const gliding = pad.glideTo(pad.flick(pad.grab(bench())), 1);
    expect(pad.glideTo(gliding, 4).text.kg).toBe('90');
    expect(pad.glideTo(pad.type(gliding, '9'), 4).text.kg).toBe('9');
    expect(pad.glideTo(pad.nudge(gliding, 1), 4).text.kg).toBe('85');
    expect(pad.glideTo(pad.grab(gliding), 4).text.kg).toBe('82.5');
  });
  it('never carries over to the next set opened', () => {
    const next = bench(60, 10);
    expect(pad.glideTo(next, 3)).toBe(next);
  });
});

describe('the number he tapped', () => {
  it('is the one that opens, the first when nothing says', () => {
    const lift = { logType: 'weightReps', values: { kg: 80, reps: 8 } } as const;
    expect([undefined, 0, 1].map((at) => pad.open({ ...lift, at }, 'kg').field)).toEqual(['kg', 'kg', 'reps']);
    expect(pad.values(pad.type(pad.open({ ...lift, at: 1 }, 'kg'), '9'))).toEqual({ kg: 80, reps: 9 });
    // pull-ups with weight show the reps first, a plank has one number
    expect(pad.open({ logType: 'bodyweightReps', values: { reps: 8, kg: 5 }, at: 1 }, 'kg').field).toBe('kg');
    expect(pad.open({ logType: 'duration', values: {}, at: 1 }, 'kg').field).toBe('durationSec');
  });
});

describe('the ruler under the finger, + and −', () => {
  it('step the number from where it was, never under 0', () => {
    let p = pad.grab(bench());
    expect(pad.dragTo(p, 2).text.kg).toBe('85');
    expect(pad.dragTo(pad.dragTo(p, 2), -1).text.kg).toBe('77.5');
    expect(pad.dragTo(p, -99).text.kg).toBe('0');
    p = pad.nudge(pad.pick(bench(), 'reps'), -1);
    expect(p.text.reps).toBe('7');
    expect(pad.nudge(pad.open({ logType: 'weightReps', values: { kg: 81.65, reps: 5 } }, 'lb'), 1).text.kg).toBe('185');
    expect(pad.nudge(pad.open({ logType: 'distance', values: { distanceM: 1050 } }, 'kg'), 1).text.distanceM).toBe('1.2');
  });
});

describe('typing', () => {
  it('the first digit replaces the number, the next ones add to it', () => {
    let p = pad.type(bench(), '9');
    p = pad.type(p, '2'); p = pad.type(p, '.'); p = pad.type(p, '5');
    expect(p.text.kg).toBe('92.5');
    expect(pad.type(p, '⌫').text.kg).toBe('92.');
    expect(pad.type(pad.pick(p, 'reps'), '.').text.reps).toBe('8');
    expect(pad.values(p)).toEqual({ kg: 92.5, reps: 8 });
  });
  it('a cleared number is in the answer as cleared, and one he didn’t touch stays exactly what it was', () => {
    const run = pad.open({ logType: 'distance', values: { distanceM: 5000, durationSec: 1500 } }, 'kg');
    let p = pad.pick(run, 'durationSec');
    for (let i = 0; i < 4; i++) p = pad.type(p, '⌫');
    expect(pad.values(p)).toEqual({ distanceM: 5000, durationSec: undefined });
    const pounds = pad.open({ logType: 'weightReps', values: { kg: 81.647, reps: 8 } }, 'kg');
    expect(pad.values(pad.type(pad.pick(pounds, 'reps'), '6'))).toEqual({ kg: 81.647, reps: 6 });
  });
  it('knows whether anything was changed at all', () => {
    expect(bench().dirty).toBe(false);
    expect(pad.pick(bench(), 'reps').dirty).toBe(false);
    expect(pad.type(bench(), '9').dirty).toBe(true);
  });
});

describe('a decimal in a box', () => {
  it('three digits after the point are still decimals: 0,125 km is 125 m (Codex, 24 Dec)', () => {
    expect(['0,125', '0.125', '1.005', '62,5', ' 82.5 ', '7', '7.', '.5'].map(parseDecimal)).toEqual([0.125, 0.125, 1.005, 62.5, 82.5, 7, 7, 0.5]);
    expect(['', 'abc', '1.2.3', '-4', '1,000,000'].map(parseDecimal)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
