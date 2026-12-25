import { describe, expect, it } from 'vitest';
import { appleSpring, appleSteps, dampingRatio, exactOvershoot, flicked, nearestSnap, projection, rubberBand, rubberClamp, rubberClampSlope } from '../../src/motion/physics';

// The documented results of the 12 Nov 2026 copy of apple.com's spring engine
// (App UI Library: aven-design/04-motion/apple-physics-2026-11-12.md).

describe('Apple spring recipe', () => {
  it('maps duration and bounce like SwiftUI', () => {
    const s = appleSpring(0.5, 0);
    expect(s.stiffness).toBeCloseTo((2 * Math.PI / 0.5) ** 2, 9);
    expect(s.damping).toBeCloseTo(4 * Math.PI / 0.5, 9);
    expect(s.mass).toBe(1);
  });

  it('bounce b gives damping ratio 1 − b', () => {
    for (const b of [0, 0.15, 0.25, 0.5]) expect(dampingRatio(appleSpring(0.4, b))).toBeCloseTo(1 - b, 9);
  });

  it('bounce 0 never overshoots', () => {
    expect(exactOvershoot(appleSpring(0.38))).toBe(0);
    const steps = appleSteps(appleSpring(0.38), 0, 100);
    expect(Math.max(...steps)).toBeLessThanOrEqual(100);
  });

  it("Apple's playful spring (100 / 8) is damping ratio 0.4", () => {
    expect(dampingRatio({ stiffness: 100, damping: 8, mass: 1 })).toBeCloseTo(0.4, 9);
  });
});

describe("Apple's fixed 1/60 s stepping", () => {
  const playful = { stiffness: 100, damping: 8, mass: 1 };

  it('the exact curve overshoots 25.4 %', () => {
    expect(exactOvershoot(playful) * 100).toBeCloseTo(25.4, 1);
  });

  it('the stepped curve overshoots 24.0 % (live apple.com measured 23.98 %)', () => {
    const steps = appleSteps(playful, 0, 100);
    expect(Math.max(...steps) - 100).toBeCloseTo(24.0, 1);
  });

  // The library note says Apple's drawing "lags up to ~7 % in the first 0.1 s"; that lag comes from blending between
  // steps when drawing, not from the steps themselves (semi-implicit Euler runs slightly ahead). What holds for the
  // steps: they stay within 7 % of the exact curve.
  it('stays within 7 % of the exact curve in the first 0.1 s', () => {
    const s = appleSpring(0.5, 0);
    const steps = appleSteps(s, 0, 1);
    const w = Math.sqrt(s.stiffness);
    const exact = (t: number) => 1 - (1 + w * t) * Math.exp(-w * t); // critically damped from rest
    for (let i = 1; i <= 6; i++) expect(Math.abs(exact(i / 60) - steps[i - 1])).toBeLessThan(0.07);
  });

  it('stops cleanly on the target', () => {
    const steps = appleSteps(playful, 0, 100);
    expect(steps.at(-1)).toBe(100);
    expect(steps.length).toBeLessThan(600);
  });

  it('a very short, stiff spring still settles instead of blowing up (found by Codex, 3 Dec)', () => {
    for (const d of [0.02, 0.05, 0.1, 0.15]) {
      const steps = appleSteps(appleSpring(d, 0), 0, 100);
      expect(steps.at(-1)).toBe(100);
      expect(Math.max(...steps)).toBeLessThanOrEqual(100.5);
      expect(steps.every(Number.isFinite)).toBe(true);
    }
  });

  it('a zero-length spring ends instead of looping forever', () => {
    expect(appleSteps(appleSpring(0, 0), 0, 100).length).toBeLessThanOrEqual(600);
  });
});

describe('flick projection (iOS deceleration)', () => {
  it('1000 pt/s lands 499 pt away (normal) and 99 pt (fast)', () => {
    expect(projection(1000)).toBeCloseTo(499, 6);
    expect(projection(1000, 0.99)).toBeCloseTo(99, 6);
    expect(projection(-1000)).toBeCloseTo(-499, 6);
  });

  it('snaps to the resting point nearest the landing', () => {
    expect(nearestSnap(100, 0, [0, 300, 600])).toBe(0);
    expect(nearestSnap(100, 1000, [0, 300, 600])).toBe(600);
    expect(nearestSnap(500, -1000, [0, 300, 600])).toBe(0);
  });
});

describe('rubber band', () => {
  it('starts at about half the finger distance', () => {
    expect(rubberBand(1, 800) / 1).toBeCloseTo(0.55, 2);
  });

  it('never reaches the view size, even pulled very far', () => {
    expect(rubberBand(800, 800)).toBeLessThan(800);
    expect(rubberBand(1e7, 800)).toBeLessThan(800);
    expect(rubberBand(800, 800)).toBeCloseTo((1 - 1 / 1.55) * 800, 9);
  });

  it('pulls both ways and leaves the inside alone', () => {
    expect(rubberBand(-100, 800)).toBeCloseTo(-rubberBand(100, 800), 9);
    expect(rubberClamp(50, 0, 100, 800)).toBe(50);
    expect(rubberClamp(150, 0, 100, 800)).toBeCloseTo(100 + rubberBand(50, 800), 9);
    expect(rubberClamp(-50, 0, 100, 800)).toBeCloseTo(-rubberBand(50, 800), 9);
  });

  it("its slope turns the finger's speed into the view's: 1 inside, 0.55 at the edge, less further out", () => {
    const h = 1e-4;
    for (const v of [-400, -50, -1, 50, 99, 101, 150, 900]) {
      const numeric = (rubberClamp(v + h, 0, 100, 800) - rubberClamp(v - h, 0, 100, 800)) / (2 * h);
      expect(rubberClampSlope(v, 0, 100, 800)).toBeCloseTo(numeric, 5);
    }
    expect(rubberClampSlope(100.0001, 0, 100, 800)).toBeCloseTo(0.55, 3);
  });
});

describe('a sideways swipe', () => {
  it("goes by the finger's own way and flick, either side, and springs back when it was little", () => {
    expect(flicked(150, 0, 400)).toBe(1);
    expect(flicked(-150, 0, 400)).toBe(-1);
    expect(flicked(40, 600, 400)).toBe(1); // short and quick
    expect(flicked(-40, -600, 400)).toBe(-1);
    expect(flicked(100, 0, 400)).toBe(0);
    expect(flicked(150, -600, 400)).toBe(-1); // pulled right, thrown left
  });
});

describe('starting tokens', () => {
  it('everyday springs never bounce; only the reward does', async () => {
    const { springs } = await import('../../src/motion/tokens');
    for (const k of ['calm', 'sheet', 'push', 'quick'] as const) expect(dampingRatio(springs[k])).toBeCloseTo(1, 9);
    expect(dampingRatio(springs.reward)).toBeCloseTo(0.4, 9);
  });
});
