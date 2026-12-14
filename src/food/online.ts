/**
 * Looking a product up on the internet (Open Food Facts, free, no key), for a barcode or a product the offline pack
 * doesn't have. The offline library is always asked first; this only runs when it has nothing.
 *
 * Open Food Facts asks apps to name themselves in the User-Agent and to keep searches to about 10 a minute. Its data is
 * crowd-sourced, so a product whose numbers don't add up (calories against its own macros) is left out.
 * Ported from old Aven's foodApi.ts and server/normalize.mjs (fromOff), with the fetch passed in so it can be tested.
 */
import { foodByBarcode, plausible, servingLabels } from './library';

export { plausible };
import type { Food } from './types';

export type Fetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ status: number; json(): Promise<unknown> }>;
/** badData: found, but its numbers don't add up (crowd data with a typo): not offered for logging */
export type LookupStatus = 'ok' | 'notFound' | 'offline' | 'busy' | 'failed' | 'badData';

const BASE = 'https://world.openfoodfacts.org';
const SEARCH = 'https://search.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_da,product_name_en,generic_name,brands,quantity,serving_size,serving_quantity,nutriments';
const HEADERS = { Accept: 'application/json', 'User-Agent': 'Aven2/0.1 (fitness app)' };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** An Open Food Facts product as a food, or null when it has no name or no nutrition. Sodium in OFF is in grams. */
export function fromOff(p: Record<string, unknown>): Food | null {
  const code = text(p.code);
  const name = text(p.product_name_da) || text(p.product_name) || text(p.product_name_en) || text(p.generic_name);
  if (!code || !name) return null;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kj = num(n['energy-kj_100g']) ?? num(n.energy_100g);
  const kcal = num(n['energy-kcal_100g']) ?? (kj !== undefined ? kj / 4.184 : undefined);
  const sodiumG = num(n.sodium_100g) ?? (num(n.salt_100g) !== undefined ? num(n.salt_100g)! / 2.5 : undefined);
  const per100: Food['per100'] = {};
  const put = (k: keyof Food['per100'], v: number | undefined, f = 10) => { if (v !== undefined && v >= 0) per100[k] = Math.round(v * f) / f; };
  put('kcal', kcal, 1); put('protein', num(n.proteins_100g)); put('carbs', num(n.carbohydrates_100g)); put('fat', num(n.fat_100g));
  put('fibre', num(n.fiber_100g)); put('sugar', num(n.sugars_100g)); put('satFat', num(n['saturated-fat_100g']));
  put('sodium', sodiumG !== undefined ? sodiumG * 1000 : undefined, 1);
  if (per100.kcal === undefined) return null;
  const q = text(p.quantity);
  // "500ml" and "1L" too: the unit may sit right on the number (Codex round 51)
  const liquid = /(?<!\p{L})(?:ml|cl|dl|l)(?!\p{L})/iu.test(q) && !/(?<!\p{L})k?g(?!\p{L})/iu.test(q);
  const f: Food = { id: `off:${code}`, name, source: 'product', barcode: code, basis: liquid ? 'ml' : 'g', per100, portions: [] };
  const brand = text(Array.isArray(p.brands) ? p.brands.join(',') : p.brands).split(',')[0].trim();
  if (brand) f.brand = brand;
  const sq = num(p.serving_quantity);
  if (sq && sq > 0 && text(p.serving_size)) {
    f.portions.push({ id: 'serving', ...servingLabels(text(p.serving_size), sq, f.basis), amount: sq, verified: true });
  }
  return f;
}

/** Alcohol in an Open Food Facts product, in grams per 100 (OFF gives % vol; ethanol weighs 0.789 g per ml). */
export function offAlcohol(p: Record<string, unknown>): number | undefined {
  const v = num(((p.nutriments ?? {}) as Record<string, unknown>).alcohol_100g);
  return v !== undefined && v > 0 && v <= 100 ? Math.round(v * 0.789 * 10) / 10 : undefined;
}

async function get(fetcher: Fetch, url: string, signal?: AbortSignal): Promise<{ status: number; body?: Record<string, unknown> }> {
  const r = await fetcher(url, { headers: HEADERS, ...(signal ? { signal } : {}) });
  let body: Record<string, unknown> | undefined;
  try { body = (await r.json()) as Record<string, unknown>; } catch { /* not JSON: a busy page */ }
  return { status: r.status, body };
}

/** A barcode: your own foods first (`own`, from items.ts `itemFoods`), then the offline pack, then Open Food Facts. */
export async function lookupBarcode(code: string, o: { fetch?: Fetch; signal?: AbortSignal; own?: Food[] } = {}): Promise<{ food?: Food; status: LookupStatus; from?: 'offline' | 'online' }> {
  const clean = code.replace(/\D/g, '');
  if (clean.length < 6) return { status: 'notFound' };
  const want = clean.replace(/^0+/, '');
  const local = o.own?.find((f) => f.barcode && f.barcode.replace(/^0+/, '') === want) ?? foodByBarcode(clean);
  if (local) return { food: local, status: 'ok', from: 'offline' };
  const fetcher = o.fetch ?? (globalThis.fetch as unknown as Fetch);
  try {
    const r = await get(fetcher, `${BASE}/api/v2/product/${clean}.json?fields=${FIELDS}`, o.signal);
    if (r.status === 429 || r.status === 503) return { status: 'busy' };
    if (r.status === 404 || r.body?.status === 0) return { status: 'notFound' };
    const p = r.body?.product as Record<string, unknown> | undefined;
    const food = p ? fromOff({ ...p, code: p.code ?? clean }) : null;
    if (!food) return { status: 'notFound' };
    if (!plausible(food, offAlcohol(p!))) return { status: 'badData' };
    return { food, status: 'ok', from: 'online' };
  } catch (e) {
    return { status: (e as Error)?.name === 'AbortError' ? 'failed' : 'offline' };
  }
}

// about 10 searches a minute is what Open Food Facts allows an app: keep under it
const recent: number[] = [];
/** Products by name, from Open Food Facts (sold in Denmark first, then anywhere). Only when the offline search has none. */
export async function searchOnline(query: string, o: { fetch?: Fetch; signal?: AbortSignal; now?: () => number } = {}): Promise<{ foods: Food[]; status: LookupStatus }> {
  const q = query.trim();
  if (q.length < 2) return { foods: [], status: 'notFound' };
  const now = (o.now ?? Date.now)();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= 8) return { foods: [], status: 'busy' };
  const fetcher = o.fetch ?? (globalThis.fetch as unknown as Fetch);
  const enc = encodeURIComponent(q);
  // Open Food Facts' search service first (fast, CORS for the web page); the old search.pl with search_simple now asks
  // for an account and answers 503 (13 Dec 2026), so its fallback goes without it
  for (const url of [`${SEARCH}/search?q=${enc}&page_size=20&langs=da,en&fields=${FIELDS}`, `${BASE}/cgi/search.pl?search_terms=${enc}&json=1&page_size=20&fields=${FIELDS}`]) {
    recent.push(now);
    try {
      const r = await get(fetcher, url, o.signal);
      if (r.status === 429) return { foods: [], status: 'busy' };
      if (r.status >= 500) continue;
      const raw = r.body?.hits ?? r.body?.products;
      const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
      const seen = new Set<string>();
      const foods = list.map((p) => [fromOff(p), offAlcohol(p)] as const).filter(([f, alc]) => !!f && plausible(f, alc) && !seen.has(f.id) && !!seen.add(f.id)).map(([f]) => f!);
      if (foods.length) return { foods, status: 'ok' };
    } catch (e) {
      return { foods: [], status: (e as Error)?.name === 'AbortError' ? 'failed' : 'offline' };
    }
  }
  return { foods: [], status: 'notFound' };
}
