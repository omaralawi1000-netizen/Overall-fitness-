/**
 * The starting motion tokens. Values come from the App UI Library's motion rules (aven-design/05-design-rules/
 * motion-tokens-2026-11-18.md, an AI decision Omar delegated on 18 Nov; his later words win) and Apple's measured
 * springs (apple-physics-2026-11-12.md). They are a foundation, not an approved look: DESIGN.md will settle them.
 */
import { appleSpring, type Spring } from './physics';

export const springs = {
  /** The default for anything that moves: about 0.38 s, no overshoot ("at most one soft settle, never bouncy"). */
  calm: appleSpring(0.38, 0),
  /** Sheets opening and closing (Apple Fitness's sheet: a no-bounce spring of about 0.35 s). */
  sheet: appleSpring(0.35, 0),
  /** A screen sliding in from the right, or back out after a swipe (iOS's push: about 0.42 s, no bounce). */
  push: appleSpring(0.42, 0),
  /** Small things snapping back, like a released press. */
  quick: appleSpring(0.22, 0),
  /** Apple's playful spring (stiffness 100, damping 8, about 24 % overshoot). Rare rewards only, such as a record. */
  reward: { stiffness: 100, damping: 8, mass: 1 },
} satisfies Record<string, Spring>;

export const press = {
  /** Scale while a finger is down, visible on the very next frame. */
  scale: 0.97,
  /** Back to full size, ease-out. */
  releaseMs: 150,
} as const;

/** How long a note stands. With a button (Undo, Open) it is one length in the whole app, Home's pill too: time to read the
 *  line, see that it is wrong and reach for it with one tired hand (on the OnePlus the old eight seconds felt short, 24 Dec). */
export const note = { plainMs: 4000, buttonMs: 10_000 } as const;

export const enter = {
  /** Sheets, menus and cards grow out of what was tapped, from this scale and opacity 0. Never from 0, never from the centre. */
  scale: 0.97,
  /** Popovers and menus start a little smaller. */
  popoverScale: 0.95,
  /** An exit is about this share of its enter's length. */
  exitShare: 0.8,
} as const;

/** Wrong or impossible input only: sideways offsets in px over 360 ms, together with the colour change. */
export const errorShake = { offsets: [0, -10, 10, -6, 6, -3, 0], ms: 360 } as const;
