/**
 * Aven Coach, the page (docs/coach/IN-APP.md): talk to the Coach on the person's own data, with the real brain.
 * - The data: Aven 2's engine (a2.data). Old Aven's log is copied in, one way, on the person's tap and then on every open
 *   (importOld.ts: it only reads old Aven, and importing again never duplicates).
 * - The brain: send.ts (route → brains.ts → live checks with one retry → checked actions with Undo), calling Claude from
 *   the phone with the key the person pasted (claude-web.ts). The key is stored on this phone only.
 * - Thumbs: every answer can be rated; a thumbs-down keeps the whole turn and is exported as a file for the exam.
 * - Web search (docs/coach/MODELS-AND-SEARCH.md §4, route B): on once a Brave Search key is added in Settings. Brave sends
 *   no CORS headers, so the page reaches it through a small relay that only forwards (tools/search-relay/README.md).
 */
import { Engine } from '../engine/engine';
import { deviceTz } from '../engine/time';
import { dryRun, mapOld, readOldBackup, readOldLocal, runImport } from '../engine/importOld';
import { keepWhenUseful } from '../engine/storage';
import { apply, check } from '../coach/actions';
import { withoutOfferLine, type CoachTurn, type Offer } from '../coach/coach';
import { renderFacts } from '../coach/facts';
import { claudeAsk } from '../coach/claude-web';
import { feedbackFile, feedbackName, FEEDBACK_KEY, rate, type Rating } from '../coach/feedback';
import { more, newTalk, send, type Answer, type Talk } from '../coach/send';
import { braveSearch, siteOf, type Passage } from '../coach/search';
import { newId } from '../engine/util';

// ── storage (a2: only, every read and write guarded) ──
const get = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } };
const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: the talk still works this session */ } };
/** the language is shared with the app's own page, which keeps it as plain text ('da' / 'en'), not JSON */
const langPick = (): string => { try { return localStorage.getItem('a2:lang') ?? ''; } catch { return ''; } };
const K = { key: 'a2:coach.key', talk: 'a2:coach.talk', msgs: 'a2:coach.msgs', spend: 'a2:coach.spend', aven: 'a2:coach.aven', sent: 'a2:coach.exported', brave: 'a2:coach.brave', searches: 'a2:coach.searches' };
/** the relay that passes the page's searches on to Brave with the key from this phone (tools/search-relay/); stores nothing */
const SEARCH_RELAY = 'https://aven-search.omaralawi1000.workers.dev';
/** searches the Coach may start on its own a day (plan §4); the ones he asks for never count */
const COACH_SEARCHES_A_DAY = 10;

// ── words ──
const T = {
  en: {
    title: 'Coach', morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Late one', bigWait: 'A bigger question. Thinking it through, about half a minute.', stillWait: 'Still on it. Plans take the longest.', settings: 'Settings', keyH: 'Your Claude key', change: 'Change', dataH: 'Your Aven data', refresh: 'Refresh', fileH: 'From a backup file',
    fileS: "Old Aven's backup file, if this phone can't see old Aven.", choose: 'Choose', fbH: 'Your ratings', send2: 'Send', spendH: 'Spent this month', langH: 'Language',
    newChat: 'New conversation', ph: 'Ask your Coach…', keyT: 'Add your Claude key', keyP: 'The Coach answers with Claude. Paste your API key once; it stays on this phone and is never sent anywhere but to Claude.',
    keyIn: 'sk-ant-…', save: 'Save', keyBad: "That doesn't look like a Claude key (it starts with sk-ant-).", keySet: 'Saved on this phone', keyNone: 'Not added yet',
    avenT: 'Bring in your Aven log', avenP: 'The Coach reads your workouts, food, weight and notes. This copies them in from old Aven on this phone. Old Aven is only read, never changed.',
    avenGo: 'Copy my Aven data in', avenNone: "No old Aven data on this phone. Use a backup file in Settings, or just start talking.", skip: 'Not now',
    brought: 'Your Aven log is in.', upToDate: 'Up to date.', dataLine: '{w} · {f}', w1: '1 workout', wN: '{n} workouts', f1: '1 food logged', fN: '{n} foods logged', dataNone: 'No training or food data yet', updated: 'updated {t}',
    hello: 'Ask anything about your training, food, weight or recovery. I read your log and can change things for you, always with Undo.',
    s1: 'How is my training going?', s2: 'Why am I so tired this week?', s3: "What should I eat today?",
    did: 'Done', undo: 'Undo', undone: 'Undone', apply: 'Apply', more: 'More', good: 'Good answer', bad: 'Bad answer',
    whyP: 'What was wrong? (optional)', thanks: 'Saved. It becomes a test case.', thanksUp: 'Thanks.', retry: 'Try again', noKey: 'Add your Claude key first.',
    fbS: '{n} · {d} thumbs-down · {x} not sent yet', r1: '1 rating', rN: '{n} ratings', fbNone: 'No ratings yet', spendS: '${u} · {n} answers', exported: 'Saved {n} ratings to a file.', menu: 'Settings',
    send: 'Send', cleared: 'New conversation started.', failedApply: "That change couldn't be made.", imported: 'Your Aven data is in.', fileBad: "That file isn't an old Aven backup. Nothing changed.",
    searching: 'Searching: {q}', searchingMore: 'Not clear yet, searching: {q}', webH: 'Web search', webOn: 'On · {n} searches this month', webOn1: 'On · 1 search this month', webOff: 'Add a Brave Search key to turn it on', add: 'Add',
    braveT: 'Add your Brave Search key', braveP: "With it the Coach looks things up on the web when you ask, or when it plainly can't know. Only the search words go to Brave, never your data. The key stays on this phone.",
    braveIn: 'BSA…', braveBad: "That doesn't look like a Brave Search key.", braveSet: 'Web search is on.', sources: 'Sources',
  },
  da: {
    title: 'Coach', morning: 'Godmorgen', afternoon: 'God eftermiddag', evening: 'God aften', night: 'Sent oppe', bigWait: 'Et større spørgsmål. Jeg tænker det igennem, cirka et halvt minut.', stillWait: 'Stadig i gang. Planer tager længst.', settings: 'Indstillinger', keyH: 'Din Claude-nøgle', change: 'Skift', dataH: 'Dine Aven-data', refresh: 'Opdatér', fileH: 'Fra en backupfil',
    fileS: 'Gamle Avens backupfil, hvis telefonen ikke kan se gamle Aven.', choose: 'Vælg', fbH: 'Dine vurderinger', send2: 'Send', spendH: 'Brugt denne måned', langH: 'Sprog',
    newChat: 'Ny samtale', ph: 'Spørg din Coach…', keyT: 'Tilføj din Claude-nøgle', keyP: 'Coachen svarer med Claude. Indsæt din API-nøgle én gang; den bliver på telefonen og sendes kun til Claude.',
    keyIn: 'sk-ant-…', save: 'Gem', keyBad: 'Det ligner ikke en Claude-nøgle (den starter med sk-ant-).', keySet: 'Gemt på telefonen', keyNone: 'Ikke tilføjet endnu',
    avenT: 'Hent din Aven-log', avenP: 'Coachen læser dine træninger, mad, vægt og noter. Det her kopierer dem ind fra gamle Aven på telefonen. Gamle Aven bliver kun læst, aldrig ændret.',
    avenGo: 'Kopiér mine Aven-data ind', avenNone: 'Ingen data fra gamle Aven på telefonen. Brug en backupfil under Indstillinger, eller begynd bare at skrive.', skip: 'Ikke nu',
    brought: 'Din Aven-log er hentet.', upToDate: 'Allerede opdateret.', dataLine: '{w} · {f}', w1: '1 træning', wN: '{n} træninger', f1: '1 madpost', fN: '{n} madposter', dataNone: 'Ingen trænings- eller maddata endnu', updated: 'opdateret {t}',
    hello: 'Spørg om din træning, mad, vægt eller restitution. Jeg læser din log og kan ændre ting for dig, altid med Fortryd.',
    s1: 'Hvordan går min træning?', s2: 'Hvorfor er jeg så træt i denne uge?', s3: 'Hvad skal jeg spise i dag?',
    did: 'Gjort', undo: 'Fortryd', undone: 'Fortrudt', apply: 'Anvend', more: 'Mere', good: 'Godt svar', bad: 'Dårligt svar',
    whyP: 'Hvad var galt? (valgfrit)', thanks: 'Gemt. Det bliver en testcase.', thanksUp: 'Tak.', retry: 'Prøv igen', noKey: 'Tilføj din Claude-nøgle først.',
    fbS: '{n} · {d} tommel ned · {x} ikke sendt endnu', r1: '1 vurdering', rN: '{n} vurderinger', fbNone: 'Ingen vurderinger endnu', spendS: '${u} · {n} svar', exported: '{n} vurderinger gemt i en fil.', menu: 'Indstillinger',
    send: 'Send', cleared: 'Ny samtale startet.', failedApply: 'Den ændring kunne ikke laves.', imported: 'Dine Aven-data er hentet.', fileBad: 'Filen er ikke en backup fra gamle Aven. Intet er ændret.',
    searching: 'Søger: {q}', searchingMore: 'Ikke klart endnu, søger: {q}', webH: 'Websøgning', webOn: 'Slået til · {n} søgninger denne måned', webOn1: 'Slået til · 1 søgning denne måned', webOff: 'Tilføj en Brave Search-nøgle for at slå den til', add: 'Tilføj',
    braveT: 'Tilføj din Brave Search-nøgle', braveP: 'Med den slår Coachen ting op på nettet, når du beder om det, eller når den tydeligvis ikke kan vide det. Kun søgeordene sendes til Brave, aldrig dine data. Nøglen bliver på telefonen.',
    braveIn: 'BSA…', braveBad: 'Det ligner ikke en Brave Search-nøgle.', braveSet: 'Websøgning er slået til.', sources: 'Kilder',
  },
};
type Key = keyof typeof T.en;
const navDa = () => { try { return navigator.language.toLowerCase().startsWith('da'); } catch { return false; } };
let LANG: 'en' | 'da' = langPick() === 'da' || (!langPick() && navDa()) ? 'da' : 'en';
const t = (k: Key, v: Record<string, string | number> = {}) => T[LANG][k].replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''));

// ── page ──
const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;
const log = $('#log'), say = $<HTMLTextAreaElement>('#say'), go = $<HTMLButtonElement>('#go');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5 10 17l9-10"/></svg>',
  thumb: '<svg viewBox="0 0 24 24"><path d="M7 11v9H4v-9h3Zm0 0 4-7c1.4 0 2.3 1.1 2 2.4L12.4 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/></svg>',
};
let toastT = 0;
function toast(s: string) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.append(el); }
  el.textContent = s; el.classList.add('on');
  clearTimeout(toastT); toastT = window.setTimeout(() => el!.classList.remove('on'), 2400);
}
const toBottom = (smooth = true) => requestAnimationFrame(() => log.scrollTo({ top: log.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
function rise(el: HTMLElement) { requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in'))); }

// ── what is kept between opens ──
interface Shown2 {
  tier: Answer['tier']; model: string; said: string; earlier: CoachTurn[]; facts: string;
  did: { actionId: string; label: string; undone?: boolean; fresh?: boolean }[];
  offer?: Offer & { applied?: boolean };
  sources?: string[]; more?: string; slips: Answer['slips']; retried: boolean; fellBack: boolean; usd: number; ms: number;
  thumb?: 'up' | 'down';
  /** what the answer looked up: the queries and the sources it named, by their number in the text */
  web?: { q: string[]; src: { n: number; url: string }[]; p?: Passage[]; lo?: number[] };
  /** the food database entries the answer read (for a thumbs-down) */
  fd?: string[];
}
interface Msg { id: string; role: 'me' | 'co'; text: string; at: number; a?: Shown2 }
let talk: Talk = get<Talk>(K.talk, newTalk());
let msgs: Msg[] = get<Msg[]>(K.msgs, []);
/** the newest answer as built, with its fact sheet: More needs it, so More is offered only under the newest answer this session */
let last: { id: string; answer: Answer } | null = null;
/** the same change, field by field (key order ignored): a different change of the same kind must not retire an offer (Codex, PR #144) */
const same = (x: unknown, y: unknown): boolean => {
  const norm = (v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, w]) => [k, norm(w)])) : Array.isArray(v) ? v.map(norm) : v);
  return JSON.stringify(norm(x)) === JSON.stringify(norm(y));
};
// pruned cards leave the page too, so no button on screen points at a message that is no longer kept (Codex, PR #144)
const keep = () => {
  const cut = msgs.length - 80;
  if (cut > 0) { msgs.slice(0, cut).forEach((m) => log.querySelector(`[data-id="${m.id}"]`)?.remove()); msgs = msgs.slice(cut); }
  // the web passages and food entries behind an answer (for a thumbs-down) are kept on the 20 newest messages only: storage stays small
  msgs.slice(0, -20).forEach((m) => { if (m.a?.web?.p) delete m.a.web.p; if (m.a?.fd) delete m.a.fd; });
  put(K.talk, talk); put(K.msgs, msgs);
};

let e: Engine;
const now = () => Date.now();
const tz = () => deviceTz();
const ask = claudeAsk(() => get<string>(K.key, ''), { lang: () => LANG });
const searcher = braveSearch({ base: SEARCH_RELAY, key: () => get<string>(K.brave, '') });
/** this month's searches, and today's that the Coach started itself (its daily cap) */
const today = () => new Date().toISOString().slice(0, 10);
const searches = () => { const s = get<{ m: string; n: number; d: string; coach: number }>(K.searches, { m: '', n: 0, d: '', coach: 0 }); return { m: s.m === today().slice(0, 7) ? s : { ...s, m: today().slice(0, 7), n: 0 }, d: s.d === today() ? s.coach : 0 }; };
function countSearches(n: number, coach: boolean) {
  const s = searches();
  put(K.searches, { m: s.m.m, n: s.m.n + n, d: today(), coach: s.d + (coach ? n : 0) });
}
/** [3] in an answer: a small number that matches its source below */
const cites = (html: string) => html.replace(/\[(\d{1,3})\]/g, '<sup class="cite">$1</sup>');
/** "100 g [1]." reads "100 g¹.": the mark sits on the word before it */
const tight = (text: string) => text.replace(/[ \t]+(\[\d{1,3}\])/g, '$1');

// ── the greeting: the time of day and their name, if the data has one ──
function hello() {
  const h = new Date().getHours();
  const part = h < 5 ? t('night') : h < 12 ? t('morning') : h < 18 ? t('afternoon') : t('evening');
  const name = e?.get<'settings'>('settings')?.name?.split(' ')[0];
  $('#hi').textContent = name ? `${part}, ${name}` : part;
}
// ── data ──
/** no language picked on this page yet: the one saved in the person's data, so the page and the Coach's own labels agree */
function followDataLang() {
  const saved = e.get<'settings'>('settings')?.language;
  if (!langPick() && (saved === 'da' || saved === 'en') && saved !== LANG) { LANG = saved; words(); paintSheet(); }
}
function dataLine(at?: number) {
  const w = e.all('session').length, f = e.all('food').length;
  const s = w || f ? t('dataLine', { w: w === 1 ? t('w1') : t('wN', { n: w }), f: f === 1 ? t('f1') : t('fN', { n: f }) }) : t('dataNone');
  const when = at ? ` · ${t('updated', { t: new Date(at).toLocaleTimeString(LANG === 'da' ? 'da-DK' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) })}` : '';
  $('#data').textContent = s + when;
  hello();
  $('#dataS').textContent = s;
}
/** copy old Aven in (one way). Returns what came over, or null when this phone has no old Aven data. */
async function bringAven(data: unknown = readOldLocal()): Promise<string | null> {
  if (!data) return null;
  const r = dryRun(e, mapOld(data, { now: now(), tz: tz() }));
  if (r.toAdd) await runImport(e, r);
  put(K.aven, '1');
  followDataLang();
  void keepWhenUseful(e);
  dataLine(now());
  return r.toAdd ? t('brought') : t('upToDate');
}

// ── drawing ──
function stripDid(text: string, did: number) { const x = tight(text); return did ? x.replace(/\n\n(?:Did in the app|Gjort i appen): [^\n]*$/, '') : x; }
function drawMe(m: Msg, anim = true) {
  const el = document.createElement('div');
  el.className = 'msg me'; el.textContent = m.text; el.dataset.id = m.id;
  log.append(el); anim ? rise(el) : el.classList.add('in');
  return el;
}
/** the answer's words, each in its own span with its place, so it can arrive word by word (whitespace kept as it is) */
function words2(text: string) {
  let i = 0;
  return text.split(/(\s+)/).map((p) => (/^\s*$/.test(p) ? esc(p) : `<span class="w" style="--i:${Math.min(i++, 50)}">${cites(esc(p))}</span>`)).join('');
}
const fresh = new Set<string>();
function drawCo(m: Msg, anim = true) {
  const a = m.a!;
  const el = document.createElement('div');
  el.className = 'msg co'; el.dataset.id = m.id;
  fresh.delete(m.id);
  // once Apply was tapped, the line saying nothing has changed yet is gone
  const body = a.offer?.applied ? withoutOfferLine(stripDid(m.text, a.did.length)) : stripDid(m.text, a.did.length);
  const did = a.did.map((d) => `<div class="did${d.undone ? ' undone' : ''}${d.fresh ? ' new' : ''}"><i>${ICON.check}</i><span>${esc(d.label)}</span></div>`).join('');
  const src = (a.sources ?? []).map((s) => `<span class="src">${esc(s)}</span>`).join('')
    + (a.web?.src ?? []).map((s) => `<a class="src web" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${s.n}</b>${esc(siteOf(s.url))}</a>`).join('');
  el.innerHTML = `<div class="card"><div class="txt">${fresh.has(m.id) ? words2(body) : cites(esc(body))}</div>${did}${src}${a.more ? `<div class="more">${esc(a.more)}</div>` : ''}</div>
    <div class="tools">
      ${a.did.filter((d) => !d.undone).map((d) => `<button class="tbtn" data-undo="${esc(d.actionId)}">${t('undo')}</button>`).join('')}
      ${a.offer && !a.offer.applied ? `<button class="tbtn solid" data-apply>${t('apply')}: ${esc(a.offer.label)}</button>` : ''}
      ${!a.more && last?.id === m.id ? `<button class="tbtn" data-more>${t('more')}</button>` : ''}
      <span class="th"><button class="thumb" data-thumb="up" aria-label="${t('good')}" aria-pressed="${a.thumb === 'up'}">${ICON.thumb}</button>
      <button class="thumb dn" data-thumb="down" aria-label="${t('bad')}" aria-pressed="${a.thumb === 'down'}">${ICON.thumb}</button></span>
    </div>`;
  const old = log.querySelector<HTMLElement>(`[data-id="${m.id}"]`);
  a.did.forEach((d) => delete d.fresh);
  if (old) { el.classList.add('in'); old.replaceWith(el); } else { log.append(el); anim ? rise(el) : el.classList.add('in'); }
  return el;
}
function drawNote(html: string, id = newId('n')) {
  const el = document.createElement('div');
  el.className = 'msg co'; el.dataset.id = id;
  el.innerHTML = `<div class="card note">${html}</div>`;
  log.append(el); rise(el);
  return el;
}
const redraw = (id: string) => { const m = msgs.find((x) => x.id === id); if (m?.a) drawCo(m); };

// ── first run ──
function welcome() {
  log.innerHTML = '';
  if (!get<string>(K.key, '')) { keyCard(); return; }
  if (get<string>(K.aven, '') !== '1' && get<string>(K.aven, '') !== 'no' && readOldLocal()) { avenCard(); return; }
  const el = drawNote(`<div class="setup"><p>${t('hello')}</p><div class="starters">${(['s1', 's2', 's3'] as const).map((k) => `<button class="tbtn" data-start>${t(k)}</button>`).join('')}</div></div>`);
  el.querySelector('.card')!.classList.remove('note');
}
function keyCard(after?: () => void) {
  const el = drawNote(`<form class="setup"><h3>${t('keyT')}</h3><p>${t('keyP')}</p><input type="password" autocomplete="off" spellcheck="false" placeholder="${t('keyIn')}" aria-label="${t('keyH')}"><p class="err" hidden></p><div><button class="tbtn solid">${t('save')}</button></div></form>`);
  el.querySelector('.card')!.classList.remove('note');
  const f = el.querySelector('form')!, inp = f.querySelector('input')!, err = f.querySelector<HTMLElement>('.err')!;
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const k = inp.value.trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(k)) { err.textContent = t('keyBad'); err.hidden = false; return; }
    put(K.key, k); inp.value = ''; paintSheet();
    if (after) { el.remove(); after(); } else welcome();
  });
}
/** the Brave Search key, like the Claude key: pasted once, kept on this phone, sent only (through the relay) to Brave */
function braveCard() {
  const el = drawNote(`<form class="setup"><h3>${t('braveT')}</h3><p>${t('braveP')}</p><input type="password" autocomplete="off" spellcheck="false" placeholder="${t('braveIn')}" aria-label="${t('webH')}"><p class="err" hidden></p><div><button class="tbtn solid">${t('save')}</button></div></form>`);
  el.querySelector('.card')!.classList.remove('note');
  const f = el.querySelector('form')!, inp = f.querySelector('input')!, err = f.querySelector<HTMLElement>('.err')!;
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const k = inp.value.trim();
    if (!/^[\w-]{20,}$/.test(k) || k.startsWith('sk-')) { err.textContent = t('braveBad'); err.hidden = false; return; }
    put(K.brave, k); inp.value = ''; paintSheet(); el.remove(); toast(t('braveSet'));
  });
}
function avenCard() {
  const el = drawNote(`<div class="setup"><h3>${t('avenT')}</h3><p>${t('avenP')}</p><div><button class="tbtn solid" data-aven>${t('avenGo')}</button> <button class="tbtn" data-skip>${t('skip')}</button></div></div>`);
  el.querySelector('.card')!.classList.remove('note');
  el.querySelector('[data-aven]')!.addEventListener('click', async () => { const s = await bringAven(); toast(s ?? t('avenNone')); welcome(); });
  el.querySelector('[data-skip]')!.addEventListener('click', () => { put(K.aven, 'no'); welcome(); });
}

// ── talking ──
let busy = false;
async function talkTo(text: string, again?: HTMLElement) {
  if (busy) return;
  if (!get<string>(K.key, '')) { keyCard(() => talkTo(text)); toBottom(); return; }
  busy = true; go.disabled = true;
  if (!msgs.length) log.innerHTML = '';
  if (again) again.remove();
  else { const me: Msg = { id: newId('m'), role: 'me', text, at: now() }; msgs.push(me); keep(); drawMe(me); }
  const wait = drawNote('<div class="wait"><span class="dots"><i></i><i></i><i></i></span><small hidden></small></div>');
  toBottom();
  const earlier = talk.convo.slice();
  const offered = talk.pending.slice();
  let still = 0;
  // a big question goes to the strong model and can take half a minute: say so, so the wait reads as work, not a hang
  const onTier = (tier: string) => {
    if (tier !== 'big') return;
    const sm = wait.querySelector<HTMLElement>('small')!;
    sm.textContent = t('bigWait'); sm.hidden = false; toBottom();
    still = window.setTimeout(() => { sm.style.opacity = '0'; setTimeout(() => { sm.textContent = t('stillWait'); sm.style.opacity = '1'; }, 300); }, 15000);
  };
  // the answer as it arrives: its own card under a new id, which the finished answer then takes over in place
  const id = newId('c');
  let live: HTMLElement | null = null, liveText = '', liveWords = 0;
  const onSay = (said: string) => {
    const say = tight(said);
    if (!live) {
      clearTimeout(still); wait.remove();
      live = document.createElement('div'); live.className = 'msg co'; live.dataset.id = id;
      live.innerHTML = '<div class="card"><div class="txt"></div></div>';
      log.append(live); rise(live);
    }
    const box = live.querySelector<HTMLElement>('.txt')!;
    if (!say.startsWith(liveText)) { box.innerHTML = cites(esc(say)); liveWords = say.split(/(\s+)/).length; liveText = say; return; }
    const parts = say.split(/(\s+)/);
    let i = 0;
    box.insertAdjacentHTML('beforeend', parts.slice(liveWords).map((x) => (/^\s*$/.test(x) ? esc(x) : `<span class="w" style="--i:${Math.min(i++, 30)}">${cites(esc(x))}</span>`)).join(''));
    liveWords = parts.length; liveText = say;
    toBottom();
  };
  const brave = !!SEARCH_RELAY && !!get<string>(K.brave, '');
  let searched = 0;
  const onSearch = (q: string, by: 'person' | 'coach') => {
    countSearches(1, by === 'coach');
    if (live) return;
    const sm = wait.querySelector<HTMLElement>('small')!;
    clearTimeout(still);
    sm.textContent = t(searched++ ? 'searchingMore' : 'searching', { q }); sm.hidden = false; sm.style.opacity = '1'; toBottom();
  };
  let r: Awaited<ReturnType<typeof send>>;
  try {
    r = await send(e, talk, text, { ask, now: now(), tz: tz(), lang: LANG, onTier, onSay,
      ...(brave ? { search: { searcher, coachLeft: () => Math.max(0, COACH_SEARCHES_A_DAY - searches().d), onSearch } } : {}),
      // the food database loads only when a food question comes (it is large)
      foods: async (name, f) => (await import('../food/for-coach')).lookupFoods(name, f) });
  } catch { r = { ok: false, error: LANG === 'da' ? 'Noget gik galt. Prøv igen.' : 'Something went wrong. Try again.', usd: 0 }; }
  clearTimeout(still);
  wait.remove();
  if (!r.ok) (live as HTMLElement | null)?.remove();
  busy = false; go.disabled = false;
  if (!r.ok) {
    spend(r.usd, 0);
    const n = drawNote(`<span class="err">${esc(r.error)}</span> <button class="tbtn" data-retry>${t('retry')}</button>`);
    n.querySelector('[data-retry]')!.addEventListener('click', () => talkTo(text, n));
    toBottom();
    return;
  }
  const a = r.answer;
  spend(a.usd, 1);
  const m: Msg = { id, role: 'co', text: a.shown.text, at: now(), a: {
    tier: a.tier, model: a.model, said: text, earlier, facts: renderFacts(a.sheet),
    did: a.shown.did.map((d) => ({ actionId: d.actionId, label: d.label })), ...(a.shown.offers[0] ? { offer: a.shown.offers[0] } : {}),
    ...(a.shown.sources?.length ? { sources: a.shown.sources.map((s) => s.topic) } : {}),
    slips: a.slips, retried: a.retried, fellBack: a.fellBack, usd: a.usd, ms: a.ms,
    ...(a.web ? { web: { q: a.web.queries, src: a.web.sources.map((p) => ({ n: p.n, url: p.url })), p: a.web.passages, ...(a.web.leftOut.length ? { lo: a.web.leftOut } : {}) } } : {}),
    ...(a.foods?.length ? { fd: a.foods } : {}),
  } };
  const prev = last?.id;
  last = { id: m.id, answer: a };
  msgs.push(m); keep();
  if (!live) fresh.add(m.id);
  if (prev) redraw(prev); // its More button goes
  // an offer the person accepted in words is done: retire its Apply button so a tap can't apply it twice (Codex, PR #144)
  for (const o of offered) {
    if (!a.shown.did.some((d) => same(d.proposal, o.proposal))) continue;
    const held = msgs.find((x) => x.a?.offer?.id === o.id);
    if (held?.a?.offer && !held.a.offer.applied) { held.a.offer.applied = true; keep(); redraw(held.id); }
  }
  drawCo(m); toBottom();
  if (a.shown.did.length) dataLine();
}
function spend(usd: number, n: number) {
  const month = new Date().toISOString().slice(0, 7);
  const s = get<{ m: string; usd: number; n: number }>(K.spend, { m: month, usd: 0, n: 0 });
  const cur = s.m === month ? s : { m: month, usd: 0, n: 0 };
  put(K.spend, { m: month, usd: cur.usd + usd, n: cur.n + n });
}

// ── under an answer ──
log.addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest('button');
  if (!b) return;
  if (b.hasAttribute('data-start')) { void talkTo(b.textContent!.trim()); return; }
  const id = b.closest<HTMLElement>('.msg')?.dataset.id;
  const m = msgs.find((x) => x.id === id);
  if (!m?.a) return;
  const a = m.a;
  if (b.dataset.undo) {
    const d = a.did.find((x) => x.actionId === b.dataset.undo)!;
    const r = await e.undo(d.actionId, { source: 'coach' });
    if (r.status === 'saved') { d.undone = true; toast(t('undone')); keep(); redraw(m.id); dataLine(); }
    return;
  }
  if (b.hasAttribute('data-apply') && a.offer && !a.offer.applied) {
    const c = check(a.offer.proposal, 'command', { records: e.allRecords(), now: now(), tz: tz() });
    const r = c.ok ? await apply(e, c, a.offer.id, { now: now(), tz: tz() }) : { failed: c.reason };
    if ('did' in r) {
      a.offer.applied = true; a.did.push({ actionId: r.did.actionId, label: r.did.label, fresh: true });
      // matched by the offer itself, not by `last` (which a reload clears): a later "yes" must never apply it twice (Codex, PR #144)
      if (talk.pending.some((o) => o.id === a.offer!.id)) {
        talk.pending = []; talk.lastDid = [a.offer.proposal.name];
        const lt = talk.convo.at(-1); if (lt?.role === 'coach') lt.text += LANG === 'da' ? '\n\n(Personen trykkede Anvend.)' : '\n\n(The person tapped Apply.)';
      }
      keep(); redraw(m.id); dataLine();
    } else toast(t('failedApply'));
    return;
  }
  if (b.hasAttribute('data-more') && last?.id === m.id) {
    b.disabled = true; b.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    const x = await more(talk, last.answer, { ask, lang: LANG });
    spend(x.usd, 0);
    if (x.reply) { a.more = x.reply.say; keep(); redraw(m.id); } else { toast(x.error ?? ''); b.disabled = false; b.textContent = t('more'); }
    return;
  }
  if (b.dataset.thumb) {
    const thumb = b.dataset.thumb as 'up' | 'down';
    a.thumb = thumb; keep(); redraw(m.id);
    log.querySelector(`[data-id="${m.id}"] [data-thumb=${thumb}]`)?.classList.add('pop');
    saveRating(m, thumb);
    if (thumb === 'down') askWhy(m); else toast(t('thanksUp'));
  }
});
function saveRating(m: Msg, thumb: 'up' | 'down', note?: string) {
  const a = m.a!;
  const r: Rating = { id: m.id, at: m.at, thumb, ...(note ? { note } : {}), lang: LANG, tier: a.tier, model: a.model, earlier: a.earlier, said: a.said, answer: m.text,
    did: a.did.map((d) => d.label), offered: a.offer ? [a.offer.label] : [], ...(a.more ? { more: a.more } : {}), slips: a.slips, retried: a.retried, fellBack: a.fellBack, facts: a.facts, usd: a.usd, ms: a.ms, ...(a.web?.p ? { web: { queries: a.web.q, passages: a.web.p } } : {}), ...(a.fd?.length ? { foods: a.fd } : {}) };
  put(FEEDBACK_KEY, rate(get<Rating[]>(FEEDBACK_KEY, []), r));
  paintSheet();
}
function askWhy(m: Msg) {
  const el = log.querySelector<HTMLElement>(`[data-id="${m.id}"]`)!;
  const f = document.createElement('form');
  f.className = 'why';
  f.innerHTML = `<input maxlength="400" placeholder="${t('whyP')}" aria-label="${t('whyP')}"><button class="tbtn solid">${t('save')}</button>`;
  el.append(f);
  f.querySelector('input')!.focus({ preventScroll: true });
  toBottom();
  f.addEventListener('submit', (ev) => { ev.preventDefault(); const v = f.querySelector('input')!.value.trim(); saveRating(m, 'down', v || undefined); f.remove(); toast(t('thanks')); });
}

// ── the message bar ──
const fit = () => { say.style.height = 'auto'; say.style.height = Math.min(say.scrollHeight, 160) + 'px'; go.toggleAttribute('data-empty', !say.value.trim()); };
say.addEventListener('input', fit);
say.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !matchMedia('(pointer: coarse)').matches) { ev.preventDefault(); $<HTMLFormElement>('#bar').requestSubmit(); } });
$('#bar').addEventListener('submit', (ev) => { ev.preventDefault(); const v = say.value.trim(); if (!v || busy) return; /* busy: the draft stays (Codex, PR #144) */ say.value = ''; fit(); void talkTo(v); });

// ── settings ──
function paintSheet() {
  $('#keyS').textContent = get<string>(K.key, '') ? t('keySet') : t('keyNone');
  const on = !!get<string>(K.brave, '');
  $('#webS').textContent = on ? (searches().m.n === 1 ? t('webOn1') : t('webOn', { n: searches().m.n })) : t('webOff');
  $('#webB').textContent = on ? t('change') : t('add');
  const list = get<Rating[]>(FEEDBACK_KEY, []);
  const sent = get<number>(K.sent, 0);
  $('#fbS').textContent = list.length ? t('fbS', { n: list.length === 1 ? t('r1') : t('rN', { n: list.length }), d: list.filter((r) => r.thumb === 'down').length, x: list.filter((r) => r.at > sent).length }) : t('fbNone');
  $<HTMLButtonElement>('#fbB').disabled = !list.length;
  const month = new Date().toISOString().slice(0, 7);
  const s = get<{ m: string; usd: number; n: number }>(K.spend, { m: month, usd: 0, n: 0 });
  $('#spendS').textContent = s.m === month ? t('spendS', { u: s.usd.toFixed(2), n: s.n }) : t('spendS', { u: '0.00', n: 0 });
  document.querySelectorAll<HTMLButtonElement>('#langSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === LANG)));
}
function words() {
  document.documentElement.lang = LANG;
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t as Key); });
  hello();
  document.querySelectorAll<HTMLElement>('[data-label]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.label as Key)));
  say.placeholder = t('ph');
}
const sheet = $('#sheet'), scrim = $('#scrim');
function openSheet() {
  paintSheet(); sheet.hidden = false; scrim.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => { sheet.classList.add('on'); scrim.classList.add('on'); }));
}
function closeSheet() {
  sheet.classList.remove('on'); scrim.classList.remove('on');
  setTimeout(() => { if (!sheet.classList.contains('on')) { sheet.hidden = true; scrim.hidden = true; } }, 460);
}
$('#menuB').addEventListener('click', openSheet);
scrim.addEventListener('click', closeSheet);
$('#keyB').addEventListener('click', () => { closeSheet(); keyCard(() => toast(t('keySet'))); toBottom(); });
$('#webB').addEventListener('click', () => { closeSheet(); braveCard(); toBottom(); });
$('#impB').addEventListener('click', async () => { const s = await bringAven(); toast(s ?? t('avenNone')); });
$<HTMLInputElement>('#fileI').addEventListener('change', async (ev) => {
  const f = (ev.target as HTMLInputElement).files?.[0];
  if (!f) return;
  const r = readOldBackup(await f.text());
  (ev.target as HTMLInputElement).value = '';
  if (!r.ok) { toast(t('fileBad')); return; }
  toast((await bringAven(r.data)) ?? t('fileBad'));
});
$('#fbB').addEventListener('click', async () => {
  const list = get<Rating[]>(FEEDBACK_KEY, []);
  if (!list.length) return;
  const name = feedbackName();
  const file = new File([JSON.stringify(feedbackFile(list), null, 1)], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    put(K.sent, Math.max(...list.map((r) => r.at)));
    toast(t('exported', { n: list.length })); paintSheet();
  } catch { /* the share sheet was closed: nothing was sent */ }
});
$('#langSeg').addEventListener('click', (ev) => {
  const l = (ev.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.l;
  if (l !== 'en' && l !== 'da') return;
  LANG = l; try { localStorage.setItem('a2:lang', l); } catch { /* blocked: this session only */ } words(); paintSheet(); dataLine();
  log.innerHTML = ''; if (msgs.length) msgs.forEach((m) => (m.role === 'me' ? drawMe(m, false) : drawCo(m, false))); else welcome();
});
// never while an answer is on its way: it would land, and could act, in the new talk (Codex, PR #144)
$('#newB').addEventListener('click', () => { if (busy) { toast(LANG === 'da' ? 'Vent på svaret først.' : 'Wait for the answer first.'); return; } talk = newTalk(); msgs = []; last = null; keep(); closeSheet(); welcome(); toast(t('cleared')); });

// ── start ──
words();
fit();
Engine.open().then(async (eng) => {
  e = eng;
  followDataLang();
  dataLine();
  if (msgs.length) { msgs.forEach((m) => (m.role === 'me' ? drawMe(m, false) : drawCo(m, false))); toBottom(false); } else welcome();
  // new workouts and food from old Aven come in on every open, once the person said yes
  if (get<string>(K.aven, '') === '1') void bringAven().then(() => dataLine(now()));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}).catch(() => { drawNote(`<span class="err">${LANG === 'da' ? 'Dataene kunne ikke åbnes. Luk appen og åbn den igen.' : "Your data couldn't be opened. Close the app and open it again."}</span>`); });
