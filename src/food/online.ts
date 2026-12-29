/**
 * Looking a product up on the internet (Open Food Facts, free, no key), for a barcode or a product the offline pack
 * doesn't have. The offline library is always asked first; this only runs when it has nothing.
 *
 * Barcodes go to the product API; names go to Open Food Facts' search service (search.openfoodfacts.org), which their
 * API docs point to for full-text search (the old cgi/search.pl turns some requests away with a 503).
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
const SEARCH = 'https://search.openfoodfacts.org/search';
/** a slow connection gives up after this long, per request */
export const TIMEOUT_MS = 10_000;
const FIELDS = 'code,product_name,product_name_da,product_name_en,generic_name,brands,quantity,serving_size,serving_quantity,nutriments';
const HEADERS = { Accept: 'application/json', 'User-Agent': 'Aven2/0.1 (fitness app)' };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
// some names are stored HTML-escaped ("Ben &amp; Jerry's")
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').trim() : '');

/** The first brand. The product API gives "Cheasy, Arla"; the search service gives ids, ["xx:rema-1000"]. */
function brandName(v: unknown): string {
  const first = text(Array.isArray(v) ? v[0] : v).split(',')[0].trim();
  const id = first.match(/^[a-z]{2}:(.*)$/)?.[1];
  if (id === undefined) return first;
  return id === id.toLowerCase() ? id.replace(/-s(?=-|$)/g, "'s").split(/[- ]/).map(capital).join(' ').trim() : id;
}

const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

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
  const brand = brandName(p.brands);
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

/** One request. Throws when there's no internet, the caller stops it, or it takes longer than TIMEOUT_MS. */
async function get(fetcher: Fetch, url: string, signal?: AbortSignal): Promise<{ status: number; body?: Record<string, unknown> }> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, TIMEOUT_MS);
  try {
    const r = await fetcher(url, { headers: HEADERS, signal: ctl.signal });
    let body: Record<string, unknown> | undefined;
    try { body = (await r.json()) as Record<string, unknown>; } catch (e) { if (ctl.signal.aborted) throw e; /* else not JSON: a busy page */ }
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

const refused = (status: number) => status === 429 || status >= 500;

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
    if (refused(r.status)) return { status: 'busy' };
    if (r.status === 404 || r.body?.status === 0) return { status: 'notFound' };
    // a sign-in page from a public network, or anything else that isn't an answer
    if (r.status !== 200 || !r.body) return { status: 'failed' };
    const p = r.body?.product as Record<string, unknown> | undefined;
    const food = p ? fromOff({ ...p, code: p.code ?? clean }) : null;
    if (!food) return { status: 'notFound' };
    if (!plausible(food, offAlcohol(p!))) return { status: 'badData' };
    return { food, status: 'ok', from: 'online' };
  } catch (e) {
    return { status: (e as Error)?.name === 'AbortError' ? 'failed' : 'offline' };
  }
}

/**
 * The search service's query for typed words. Every word is quoted, so nothing typed is read as query syntax. It
 * doesn't look in the brand when the other words are in the name ("cheasy skyr" found nothing), so each word, and each
 * pair of words, is also tried as the brand with the rest as the name. Brand ids are "xx:cheasy" or "xx:Kohberg".
 */
export function searchQuery(query: string): string | null {
  const words = query.replace(/["\\]/g, ' ').split(/\s+/).filter((w) => /[^!-/:-@[-`{-~]/.test(w)).slice(0, 6);
  if (!words.length) return null;
  const all = (list: string[]) => list.map((w) => `"${w}"`).join(' AND ');
  const either = [`(${all(words)})`];
  for (let size = 1; size <= 2; size++) {
    for (let at = 0; at + size <= words.length; at++) {
      const part = words.slice(at, at + size).map((w) => w.toLowerCase());
      // their ids turn punctuation into hyphens: "Ben & Jerry's" is "ben-jerry-s", "M&M's" is "m-m-s"
      const slug = part.join(' ').replace(/[ '’&.+/-]+/g, '-').replace(/^-|-$/g, '');
      const forms = [part, part.map(capital)].flatMap((f) => [f.join('-'), f.join(' ')]).concat(slug);
      const brand = `brands:(${[...new Set(forms)].map((f) => `"xx:${f}"`).join(' OR ')})`;
      const rest = [...words.slice(0, at), ...words.slice(at + size)];
      either.push(rest.length ? `(${brand} AND ${all(rest)})` : brand);
    }
  }
  return `(${either.join(' OR ')})`;
}

// Open Food Facts allows an app about 10 searches a minute (the search service states no limit of its own): keep under it
const recent: number[] = [];
/** Products by name, from Open Food Facts (sold in Denmark first, then anywhere). Only when the offline search has none. */
export async function searchOnline(query: string, o: { fetch?: Fetch; signal?: AbortSignal; now?: () => number } = {}): Promise<{ foods: Food[]; status: LookupStatus }> {
  const q = query.trim().length >= 2 ? searchQuery(query) : null;
  if (!q) return { foods: [], status: 'notFound' };
  const now = (o.now ?? Date.now)();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= 8) return { foods: [], status: 'busy' };
  const fetcher = o.fetch ?? (globalThis.fetch as unknown as Fetch);
  for (const where of [' AND countries:"en:denmark"', '']) {
    recent.push(now);
    try {
      const r = await get(fetcher, `${SEARCH}?q=${encodeURIComponent(q + where)}&langs=da,en&page_size=20&fields=${FIELDS}`, o.signal);
      if (refused(r.status)) return { foods: [], status: 'busy' };
      const list = r.body?.hits;
      if (r.status !== 200 || !Array.isArray(list)) return { foods: [], status: 'failed' };
      const seen = new Set<string>();
      const foods = (list as Record<string, unknown>[]).map((p) => [fromOff(p), offAlcohol(p)] as const).filter(([f, alc]) => !!f && plausible(f, alc) && !seen.has(f.id) && !!seen.add(f.id)).map(([f]) => f!);
      if (foods.length) return { foods, status: 'ok' };
      if (r.body!.timed_out === true) return { foods: [], status: 'busy' };
    } catch (e) {
      return { foods: [], status: (e as Error)?.name === 'AbortError' ? 'failed' : 'offline' };
    }
  }
  return { foods: [], status: 'notFound' };
}
