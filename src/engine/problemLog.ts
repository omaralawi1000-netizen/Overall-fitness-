/**
 * The problem log: what went wrong, kept on the phone, so a crash leaves a trace. The phone's side (where entries are
 * stored, which errors are caught) is src/native/data/problems.ts; Android's own crashes are written by ProblemLog.kt
 * in the same shape, into the same folder.
 *
 * Nothing Omar typed or logged may end up in it. So an error's message is never kept: only the kind of error, a label
 * from a fixed list here when the message matches one, a code of a known shape, and the places in the code it passed
 * (function, file, line). Every entry is cleaned again when it is read, so a report is built only from these fields,
 * whatever a file holds.
 *
 * It is bounded (MAX_ENTRIES files of at most MAX_CHARS), a repeat of the same problem only counts up, and nothing
 * here ever throws: a failing log must not break the app.
 */

export const MAX_ENTRIES = 40;
export const MAX_CHARS = 4000;
/** No more of a stack than this is looked at, so a huge one can't stall the app. */
const MAX_STACK = 20_000;
const MAX_FRAMES = 20;
/** The same problem again within this long is only counted in memory, so an error on every frame costs no writing. */
export const QUIET_MS = 5000;

export const KINDS = ['crash', 'error', 'render', 'promise', 'anr', 'native-crash', 'low-memory', 'too-heavy', 'killed', 'failed-to-start'] as const;
export type Kind = (typeof KINDS)[number];
/** Where in the app it was caught. Fixed words only: a place is never built from data. */
export const PLACES = ['anywhere', 'screen', 'live-workout', 'database', 'saving', 'backup', 'android', 'workout-core', 'watch', 'coach'] as const;
export type Place = (typeof PLACES)[number];

export type Entry = {
  t: number; last: number; n: number;
  kind: Kind; where: Place;
  name?: string; what?: string; code?: string;
  frames: string[];
};

/** The phone's folder of entries, one file each. Every call may throw. */
export interface ProblemStore {
  list(): string[];
  read(file: string): string | null;
  write(file: string, text: string): void;
  remove(file: string): void;
}

const LABELS: [RegExp, string][] = [
  [/out ?of ?memory/i, 'out of memory'],
  [/database or disk is full|ENOSPC|no space left/i, 'storage full'],
  [/database is locked|SQLITE_BUSY/i, 'database busy'],
  [/malformed|SQLITE_CORRUPT|file is not a database/i, 'database damaged'],
  [/no such (table|column)/i, 'database shape wrong'],
  [/network request failed|fetch failed/i, 'network failed'],
  [/maximum call stack|maximum update depth|too many re-renders/i, 'runaway loop'],
  [/undefined is not|null is not|cannot read propert|of (undefined|null)\b/i, 'used a missing value'],
  [/is not a function/i, 'called something that is not a function'],
  [/JSON parse|unexpected (token|character|end of)/i, 'unreadable JSON'],
  [/timed? ?out/i, 'timed out'],
  [/permission/i, 'not allowed'],
];
const WHATS = new Set(LABELS.map(([, label]) => label));
const NAME = /^(?=.{1,120}$)(?:[a-z_][\w$]*\.)*(?:[A-Za-z_$][\w$]*)?(?:Error|Exception)$/;
/** The app's own errors are named from this list: a name is text anyone can set. */
const THROWN = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'AggregateError', 'InternalError', 'EngineError', 'SyntheticError', 'CodedError']);
/** Where the app's JavaScript runs from. A line of a stack that names any other file is not a place in this app. */
const BUNDLE = /\((?:index\.android\.bundle|index\.bundle|InternalBytecode\.js|native)[:)]/;
const CODE = /^(?:ERR_[A-Z0-9_]{1,60}|SQLITE_[A-Z_]{1,40}|E[A-Z]{2,30})$/;
const FILES = /^(?:index\.android\.bundle|index\.bundle|InternalBytecode\.js|native|Native Method|Unknown Source|[\w.-]{1,80}\.(?:js|jsx|ts|tsx|kt|java))$/;
const FRAME = /^\s*(?:at\s+)?(?:((?:bound )?[\w$.<>?-]{1,120}) )?\((?:address at )?([^()]+?)(?::(\d{1,7}))?(?::(\d{1,9}))?\)\s*$|^\s*at\s+()(?:address at )?([^()\s]+?):(\d{1,7}):(\d{1,9})\s*$/;

/** One line of a stack as `function (file:line:column)` with no folders, or null when it isn't one. */
export function cleanFrame(line: string): string | null {
  const m = FRAME.exec(line);
  if (!m) return null;
  const [fn, path, row, col] = m[2] !== undefined ? [m[1], m[2], m[3], m[4]] : [m[5], m[6], m[7], m[8]];
  const file = path.split('?')[0].replace(/\/+$/, '').split('/').pop() ?? '';
  if (!FILES.test(file)) return null;
  const at = `${file}${row ? `:${row}` : ''}${col ? `:${col}` : ''}`;
  return fn ? `${fn} (${at})` : `(${at})`;
}

/** The frames at the end of a stack. The message comes first and is cut out, so none of its lines can pass as one. */
function framesOf(stack: string, message: string): string[] {
  let s = stack;
  const i = message ? s.indexOf(message) : -1;
  if (i >= 0) s = s.slice(i + message.length);
  // the stack opens with words that are not the message of now (it was changed after): none of it can be trusted
  else if (/^[\w$.]*: ./.test(s)) return [];
  if (s.length > MAX_STACK) {
    const end = s.lastIndexOf('\n', MAX_STACK);
    if (end < 0) return [];
    s = s.slice(0, end);
  }
  const lines = s.split('\n').filter((l) => l.trim() && !/^\s*\.\.\. skipping/.test(l));
  const out: string[] = [];
  for (let k = lines.length - 1; k >= 0; k--) {
    const f = cleanFrame(lines[k]);
    if (!f || !BUNDLE.test(f)) break;
    out.unshift(f);
  }
  return out.slice(0, MAX_FRAMES);
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** What may be kept of anything thrown. The message is looked at to pick a label and then dropped. */
export function describe(thrown: unknown): Pick<Entry, 'name' | 'what' | 'code' | 'frames'> {
  try {
    if (!thrown || typeof thrown !== 'object') return { name: 'Error', frames: [] };
    const e = thrown as { name?: unknown; message?: unknown; code?: unknown; stack?: unknown };
    // each read once: what is checked is what is kept
    const message = str(e.message), thrownName = str(e.name), thrownCode = str(e.code), stack = str(e.stack);
    const name = THROWN.has(thrownName) ? thrownName : 'Error';
    const code = CODE.test(thrownCode) ? thrownCode : undefined;
    const what = LABELS.find(([re]) => re.test(message) || re.test(code ?? ''))?.[1];
    return { name, what, code, frames: framesOf(stack, message) };
  } catch {
    return { name: 'Error', frames: [] };
  }
}

/** A stored entry with only what may be in one, or null when it isn't one. */
export function cleanEntry(text: string | null): Entry | null {
  try {
    if ((text?.length ?? 0) > MAX_CHARS) return null;
    const v = JSON.parse(text ?? '') as Record<string, unknown>;
    const time = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 1e14 ? Math.round(x) : null);
    const t = time(v.t), last = time(v.last), n = time(v.n);
    if (t === null || last === null || n === null) return null;
    if (!KINDS.includes(v.kind as Kind) || !PLACES.includes(v.where as Place)) return null;
    const frames = Array.isArray(v.frames) ? v.frames.flatMap((f) => cleanFrame(str(f)) ?? []).slice(0, MAX_FRAMES) : [];
    return {
      t, last, n, kind: v.kind as Kind, where: v.where as Place, frames,
      ...(NAME.test(str(v.name)) ? { name: str(v.name) } : {}),
      ...(WHATS.has(str(v.what)) ? { what: str(v.what) } : {}),
      ...(CODE.test(str(v.code)) ? { code: str(v.code) } : {}),
    };
  } catch {
    return null;
  }
}

/** A short, stable name for "the same problem" (FNV-1a). */
function signature(e: Pick<Entry, 'kind' | 'where' | 'name' | 'what' | 'code' | 'frames'>): string {
  let h = 0x811c9dc5;
  for (const c of [e.kind, e.where, e.name, e.what, e.code, ...e.frames.slice(0, 4)].join('|')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The text of an entry, its frames shortened until it fits. */
function toText(e: Entry): string {
  let text = JSON.stringify(e);
  for (let keep = e.frames.length - 1; text.length > MAX_CHARS && keep >= 0; keep--) text = JSON.stringify({ ...e, frames: e.frames.slice(0, keep) });
  return text;
}

/** Every readable entry, newest first. */
export function readEntries(store: ProblemStore): { file: string; entry: Entry }[] {
  const out: { file: string; entry: Entry }[] = [];
  try {
    for (const file of store.list()) {
      try {
        const entry = cleanEntry(store.read(file));
        if (entry) out.push({ file, entry });
      } catch { /* this one can't be read: the others still count */ }
    }
  } catch { /* the folder can't be listed: nothing to show */ }
  return out.sort((a, b) => b.entry.last - a.entry.last);
}

/**
 * Removes what is over the limit (oldest first) and anything that is no entry. If any file can't be read this time,
 * nothing is removed: a failed look must not pass for an empty folder.
 */
function prune(store: ProblemStore) {
  const files = store.list();
  if (files.length <= MAX_ENTRIES) return;
  const found = files.map((file) => ({ file, last: cleanEntry(store.read(file))?.last ?? 0 }));
  found.sort((a, b) => b.last - a.last).forEach(({ file, last }, i) => { if (!last || i >= MAX_ENTRIES) store.remove(file); });
}

export function problemLog(store: ProblemStore, now: () => number) {
  /** per problem: when it was last written, and how often it happened since without being written */
  const recent = new Map<string, { at: number; waiting: number; last: number }>();
  let inside = false;

  function put(sig: string, found: Omit<Entry, 't' | 'last' | 'n'>, at: number, times: number) {
    const file = `js-${sig}.json`;
    let had: Entry | null = null;
    try { had = cleanEntry(store.read(file)); } catch { /* unreadable: written anew */ }
    store.write(file, toText({ ...found, t: had?.t ?? at, last: at, n: (had?.n ?? 0) + times }));
    if (!had) prune(store);
  }

  /** `urgent` (a crash): written now, whatever was written a moment ago. Never throws. */
  function note(kind: Kind, where: Place, thrown: unknown, urgent = false): void {
    if (inside) return; // an error from inside the log itself is not logged
    inside = true;
    try {
      const found = { kind, where, ...describe(thrown) };
      const sig = signature(found);
      const at = now();
      const r = recent.get(sig);
      if (!urgent && r && at - r.at >= 0 && at - r.at < QUIET_MS) { r.waiting++; r.last = at; return; }
      // the counts waiting in memory are written before the memory is emptied
      if (recent.size > MAX_ENTRIES) { flush(); recent.clear(); }
      put(sig, found, at, 1 + (r?.waiting ?? 0));
      recent.set(sig, { at, waiting: 0, last: at });
    } catch { /* a full phone or a broken folder: the app carries on */ } finally {
      inside = false;
    }
  }

  /** Writes down the repeats that were only counted. */
  function flush(): void {
    for (const [sig, r] of recent) {
      if (!r.waiting) continue;
      try {
        const had = cleanEntry(store.read(`js-${sig}.json`));
        if (had) store.write(`js-${sig}.json`, toText({ ...had, last: r.last, n: had.n + r.waiting }));
        r.waiting = 0;
      } catch { /* kept in memory for next time */ }
    }
  }

  /** Forgets everything, after he has sent it or when he asks. */
  function clear(): void {
    recent.clear();
    try {
      for (const file of store.list()) try { store.remove(file); } catch { /* stays */ }
    } catch { /* nothing to remove */ }
  }

  return { note, flush, clear };
}

export type Phone = { app?: string; updated?: number; android?: string; model?: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');
const when = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
};
const KIND_WORDS: Record<Kind, string> = {
  crash: 'The app crashed', error: 'Something failed', render: 'A screen crashed', promise: 'A background task failed',
  anr: 'The app stopped answering', 'native-crash': 'The app crashed (outside its own code)',
  'low-memory': 'Android closed the app: out of memory', 'too-heavy': 'Android closed the app: it used too much',
  killed: 'Android stopped the app', 'failed-to-start': 'The app failed to start',
};
const PLACE_WORDS: Record<Place, string> = {
  anywhere: '', screen: 'drawing a screen', 'live-workout': 'saving the live workout', database: 'opening your data',
  saving: 'saving a change', backup: 'the automatic backup', android: '', 'workout-core': 'the live workout', watch: 'the watch', coach: 'the Coach thinking about Home',
};
const plain = (s: string | undefined, max = 40) => (s ?? '').replace(/[^\w .()+/-]/g, '').slice(0, max);

/** The report as he reads it, and exactly what would be sent. Null when there is nothing to report. */
export function buildReport(store: ProblemStore, phone: Phone, now: number): { text: string; count: number } | null {
  const entries = readEntries(store).slice(0, MAX_ENTRIES);
  if (!entries.length) return null;
  const head = [
    'Aven 2 problem report',
    [
      `Made ${when(now)}`,
      `app ${plain(phone.app) || 'unknown'}${phone.updated ? ` (updated ${when(phone.updated)})` : ''}`,
      `Android ${plain(phone.android) || 'unknown'}`,
      plain(phone.model) || 'unknown phone',
    ].join(' · '),
    'This report holds no messages, no health numbers and no keys: only what failed, where in the code, and when.',
    `${entries.length} ${entries.length === 1 ? 'problem' : 'problems'}, newest first`,
  ];
  const blocks = entries.map(({ entry: e }, i) => [
    `${i + 1}. ${KIND_WORDS[e.kind]}${PLACE_WORDS[e.where] ? `, while ${PLACE_WORDS[e.where]}` : ''}`,
    `   ${when(e.last)}${e.n > 1 ? ` · ${e.n} times, first ${when(e.t)}` : ''}`,
    ...[[e.name, e.code, e.what].filter(Boolean).join(' · ')].filter(Boolean).map((l) => `   ${l}`),
    ...e.frames.map((f) => `     at ${f}`),
  ].join('\n'));
  return { text: `${head.join('\n')}\n\n${blocks.join('\n\n')}\n`, count: entries.length };
}
