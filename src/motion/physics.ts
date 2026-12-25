/**
 * Apple's motion physics, as numbers and formulas. Shared by the native app (inside Reanimated worklets, on the UI
 * thread) and the tests. No imports, no platform code.
 *
 * Source: the 12 Nov 2026 copy of apple.com's spring engine and Apple's public iOS numbers
 * (App UI Library: aven-design/04-motion/apple-physics-2026-11-12.md). That copy matched the live site to six decimals;
 * its code was lost with a temporary folder, so this is a fresh implementation of the same documented formulas,
 * checked against the documented results in tests/motion/physics.test.ts.
 *
 * Every function carries 'worklet' so a gesture on the UI thread can call it directly. In Node and the tests the
 * directive is just an unused string.
 */

export type Spring = { stiffness: number; damping: number; mass: number };

/**
 * "Duration and bounce" to a physical spring, the same mapping SwiftUI's Spring(duration:bounce:) uses.
 * bounce 0 = no overshoot (critically damped); bounce b gives damping ratio 1 − b. mass is always 1.
 */
export function appleSpring(duration: number, bounce = 0): Spring {
  'worklet';
  return {
    stiffness: Math.pow((2 * Math.PI) / duration, 2),
    damping: ((1 - bounce) * 4 * Math.PI) / duration,
    mass: 1,
  };
}

/** Damping ratio of a spring: 1 = no overshoot, below 1 = bounces. */
export function dampingRatio(s: Spring): number {
  'worklet';
  return s.damping / (2 * Math.sqrt(s.stiffness * s.mass));
}

/** How far past the target an exact (closed-form) spring overshoots, as a share of the distance. 0 when ratio ≥ 1. */
export function exactOvershoot(s: Spring): number {
  'worklet';
  const z = dampingRatio(s);
  if (z >= 1) return 0;
  return Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z));
}

/**
 * Apple's own way of running a spring: fixed 1/60 s steps, semi-implicit Euler, snap to the target once both distance
 * and speed are under 0.001. Returns the position after every step. This is what apple.com draws (it blends between
 * steps); it overshoots slightly less than the exact curve (24.0 % against 25.4 % for stiffness 100, damping 8).
 */
export function appleSteps(s: Spring, from: number, to: number, velocity = 0, maxSteps = 600): number[] {
  'worklet';
  // Fixed 1/60 s steps blow up on a very short, stiff spring (Codex found it, 3 Dec). Then each frame is split into
  // equal smaller steps, still one position per frame. Springs of about 0.21 s and longer, every one the app uses and
  // Apple's documented ones among them, still run in single steps exactly as Apple does.
  // capped, so a zero-length spring (infinitely stiff) can't loop forever
  const n = Math.min(1000, Math.max(1, Math.ceil((Math.sqrt(s.stiffness / s.mass) + s.damping / (2 * s.mass)) / 60)));
  const dt = 1 / 60 / n;
  let x = from;
  let v = velocity;
  const out: number[] = [];
  for (let i = 0; i < maxSteps; i++) {
    for (let k = 0; k < n; k++) {
      const a = (-s.stiffness * (x - to) - s.damping * v) / s.mass;
      v += a * dt;
      x += v * dt;
    }
    if (Math.abs(x - to) < 0.001 && Math.abs(v) < 0.001) {
      out.push(to);
      return out;
    }
    out.push(x);
  }
  return out;
}

/**
 * Where a flick lands: a finger leaving at `velocity` (points or px per second) coasts this far.
 * iOS deceleration `rate` is the share of speed kept per millisecond: 0.998 normal, 0.99 fast.
 * 1000 pt/s → 499 pt (normal), 99 pt (fast). The default is written as a literal on purpose: a worklet can't see a
 * module constant through a default parameter (that crashed the sheet on 3 Dec). Use it to snap a sheet or card to where the finger meant it to go.
 */
export function projection(velocity: number, rate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * rate) / (1 - rate);
}

/**
 * Did a sideways swipe over a row or page of `size` mean the next one? 1 to the right, -1 to the left, 0 it springs back. The
 * finger's own way decides, with where its flick would have landed, and not where the page is: a finger that catches a new
 * page still coming in from the left has it a whole width away, and no swipe to the right would ever get past that.
 */
export function flicked(moved: number, velocity: number, size: number): -1 | 0 | 1 {
  'worklet';
  const way = moved + projection(velocity);
  return way > size * 0.33 ? 1 : way < -size * 0.33 ? -1 : 0;
}

/**
 * Apple's rubber band at an edge: pulled `distance` past the end of a view of `size` shows as this much.
 * About half the finger's distance at first, and never reaches `size`. 0.55 is the widely cited reverse-engineered
 * constant, not published by Apple. Works for negative distances too (pulling the other way).
 */
export function rubberBand(distance: number, size: number, c = 0.55): number {
  'worklet';
  const d = Math.abs(distance);
  const shown = (1 - 1 / ((d * c) / size + 1)) * size;
  return distance < 0 ? -shown : shown;
}

/**
 * How far the rubber band moves for each unit the finger moves, `distance` past the end (its slope): 0.55 at the edge,
 * less the further out. A finger's speed times this is the view's own speed.
 */
export function rubberBandSlope(distance: number, size: number, c = 0.55): number {
  'worklet';
  const k = (Math.abs(distance) * c) / size + 1;
  return c / (k * k);
}

/** Keep `value` within [min, max], rubber-banding the part outside. */
export function rubberClamp(value: number, min: number, max: number, size: number): number {
  'worklet';
  if (value < min) return min + rubberBand(value - min, size);
  if (value > max) return max + rubberBand(value - max, size);
  return value;
}

/** rubberClamp's slope: 1 inside, the rubber band's slope outside. */
export function rubberClampSlope(value: number, min: number, max: number, size: number): number {
  'worklet';
  if (value < min) return rubberBandSlope(value - min, size);
  if (value > max) return rubberBandSlope(value - max, size);
  return 1;
}

/** Of several resting points, the one closest to where a flick from `at` at `velocity` would land. */
export function nearestSnap(at: number, velocity: number, points: readonly number[], rate = 0.998): number {
  'worklet';
  const land = at + projection(velocity, rate);
  let best = points[0];
  for (const p of points) if (Math.abs(p - land) < Math.abs(best - land)) best = p;
  return best;
}
