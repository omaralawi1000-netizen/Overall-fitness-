/**
 * DRAFT contract (docs/contracts.md). How every shared file says which format it is in (MASTER-PLAN.md §2.4).
 *
 * A newer side reads older files. An older side that meets a newer file leaves it untouched and says "update Aven"
 * rather than misreading it. A file that isn't one of ours at all is "invalid", never guessed at.
 */

export type Read<T> =
  | { ok: true; value: T }
  /** written by a newer Aven: leave the file alone and ask for an update */
  | { ok: false; why: 'tooNew'; format: number }
  /** not a file of this kind (or broken): never guessed at */
  | { ok: false; why: 'invalid'; detail: string };

/** Read the format number of a parsed file of `kind`, written by a side that knows formats up to `newest`. */
export function readFormat(raw: unknown, kind: string, newest: number): Read<number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, why: 'invalid', detail: 'not an object' };
  const o = raw as Record<string, unknown>;
  if (o.kind !== kind) return { ok: false, why: 'invalid', detail: `not a ${kind} file` };
  const f = o.format;
  if (typeof f !== 'number' || !Number.isInteger(f) || f < 1) return { ok: false, why: 'invalid', detail: 'no format number' };
  if (f > newest) return { ok: false, why: 'tooNew', format: f };
  return { ok: true, value: f };
}

/** JSON text in, parsed value out, without throwing. */
export function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try { return { ok: true, value: JSON.parse(text) as unknown }; } catch { return { ok: false }; }
}
