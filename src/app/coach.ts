/**
 * Aven Coach, the page (docs/coach/IN-APP.md): talk to the Coach on the person's own data, with the real brain.
 * - The data: Aven 2's engine (a2.data). Old Aven's log is copied in, one way, on the person's tap and then on every open
 *   (importOld.ts: it only reads old Aven, and importing again never duplicates).
 * - The brain: send.ts (route → brains.ts → live checks with one retry → checked actions with Undo), calling Claude from
 *   the phone with the key the person pasted (claude-web.ts). The key is stored on this phone only.
 * - Thumbs: every answer can be rated; a thumbs-down keeps the whole turn and is exported as a file for the exam.
 */
import { Engine } from '../engine/engine';
import { dayKeyAt, deviceTz } from '../engine/time';
import { dryRun, mapOld, readOldBackup, readOldLocal, runImport } from '../engine/importOld';
import { keepWhenUseful } from '../engine/storage';
import { apply, check, savedReceipt, type Proposal } from '../coach/actions';
import { accepts, type CoachTurn, type Offer } from '../coach/coach';
import { hasCheckInPermission, retainedWithdrawalText, takeDueCheckIn } from '../coach/check-in';
import { remainingPortion } from '../coach/slips';
import { exactMeasurement } from '../coach/untrusted';
import { renderFacts } from '../coach/facts';
import { claudeAsk } from '../coach/claude-web';
import { feedbackFile, feedbackName, FEEDBACK_KEY, rate, type Rating } from '../coach/feedback';
import { localCoachReply, localWorkoutReply, more, newTalk, refreshMemoryContext, send, type Answer, type Talk } from '../coach/send';
import { newId } from '../engine/util';
import { turnLanguage, type CoachLanguage } from '../coach/language';

// ── storage (a2: only, every read and write guarded) ──
const get = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } };
const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: the talk still works this session */ } };
/** the language is shared with the app's own page, which keeps it as plain text ('da' / 'en'), not JSON */
const langPick = (): string => { try { return localStorage.getItem('a2:lang') ?? ''; } catch { return ''; } };
const K = { key: 'a2:coach.key', talk: 'a2:coach.talk', msgs: 'a2:coach.msgs', spend: 'a2:coach.spend', aven: 'a2:coach.aven', sent: 'a2:coach.exported' };

// ── words ──
const T = {
  en: {
    title: 'Coach', morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Late one', bigWait: 'A bigger question. Thinking it through, about half a minute.', stillWait: 'Still on it. Plans take the longest.', settings: 'Settings', keyH: 'Your Claude key', change: 'Change', dataH: 'Your Aven data', refresh: 'Refresh', fileH: 'From a backup file',
    fileS: "Old Aven's backup file, if this phone can't see old Aven.", choose: 'Choose', fbH: 'Your ratings', send2: 'Send', spendH: 'Spent this month', langH: 'Language',
    newChat: 'New conversation', ph: 'Ask your Coach…', keyT: 'Add your Claude key', keyP: 'You can log exact water and bodyweight measurements here offline. For advice, paste your Claude API key once. It stays on this phone and is never sent anywhere but to Claude.',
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
  },
  da: {
    title: 'Coach', morning: 'Godmorgen', afternoon: 'God eftermiddag', evening: 'God aften', night: 'Sent oppe', bigWait: 'Et større spørgsmål. Jeg tænker det igennem, cirka et halvt minut.', stillWait: 'Stadig i gang. Planer tager længst.', settings: 'Indstillinger', keyH: 'Din Claude-nøgle', change: 'Skift', dataH: 'Dine Aven-data', refresh: 'Opdatér', fileH: 'Fra en backupfil',
    fileS: 'Gamle Avens backupfil, hvis telefonen ikke kan se gamle Aven.', choose: 'Vælg', fbH: 'Dine vurderinger', send2: 'Send', spendH: 'Brugt denne måned', langH: 'Sprog',
    newChat: 'Ny samtale', ph: 'Spørg din Coach…', keyT: 'Tilføj din Claude-nøgle', keyP: 'Du kan logge vand og kropsvægt med en præcis mængde her offline. Indsæt din Claude-nøgle for at få råd. Den bliver på telefonen og sendes kun til Claude.',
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
function announce(text: string, lang: CoachLanguage = LANG) {
  const region = $('#coachStatus');
  region.lang = lang;
  region.textContent = text;
}
function toast(s: string, lang: CoachLanguage = LANG) {
  announce(s, lang);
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
  lang?: CoachLanguage;
  applyError?: string;
  thumb?: 'up' | 'down';
}
interface Msg { id: string; role: 'me' | 'co' | 'checkIn'; text: string; at: number; a?: Shown2; waiting?: { offerId?: string; private?: true } }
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
  put(K.talk, talk); put(K.msgs, msgs);
};

let e: Engine;
const now = () => Date.now();
const tz = () => deviceTz();
const ask = claudeAsk(() => get<string>(K.key, ''), { lang: () => LANG });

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
function stripDid(text: string, did: number) { return did ? text.replace(/\n\n(?:Did in the app|Gjort i appen): [^\n]*$/, '') : text; }
function drawMe(m: Msg, anim = true) {
  const el = document.createElement('div');
  el.className = 'msg me'; el.textContent = m.text; el.dataset.id = m.id;
  log.append(el); anim ? rise(el) : el.classList.add('in');
  return el;
}
/** the answer's words, each in its own span with its place, so it can arrive word by word (whitespace kept as it is) */
function words2(text: string) {
  let i = 0;
  return text.split(/(\s+)/).map((p) => (/^\s*$/.test(p) ? esc(p) : `<span class="w" style="--i:${Math.min(i++, 50)}">${esc(p)}</span>`)).join('');
}
const fresh = new Set<string>();
function drawCo(m: Msg, anim = true) {
  const a = m.a!;
  const el = document.createElement('div');
  const lang = a.lang ?? turnLanguage(a.said, LANG, a.earlier);
  const labels = T[lang];
  el.className = 'msg co'; el.dataset.id = m.id; el.lang = lang;
  fresh.delete(m.id);
  const did = a.did.map((d) => `<div class="did${d.undone ? ' undone' : ''}${d.fresh ? ' new' : ''}"><i>${ICON.check}</i><span>${esc(d.label)}</span></div>`).join('');
  const src = (a.sources ?? []).map((s) => `<span class="src">${esc(s)}</span>`).join('');
  el.innerHTML = `<div class="card"><div class="txt">${fresh.has(m.id) ? words2(stripDid(m.text, a.did.length)) : esc(stripDid(m.text, a.did.length))}</div>${did}${src}${a.more ? `<div class="more">${esc(a.more)}</div>` : ''}</div>
    ${a.applyError && !a.offer?.applied ? `<p class="err">${esc(a.applyError)}</p>` : ''}
    <div class="tools">
      ${a.did.filter((d) => !d.undone).map((d) => `<button class="tbtn" data-undo="${esc(d.actionId)}">${labels.undo}</button>`).join('')}
      ${a.offer && !a.offer.applied ? `<button class="tbtn solid" data-apply>${a.applyError ? labels.retry : labels.apply}: ${esc(a.offer.label)}</button>` : ''}
      ${!a.more && last?.id === m.id ? `<button class="tbtn" data-more>${labels.more}</button>` : ''}
      <span class="th"><button class="thumb" data-thumb="up" aria-label="${labels.good}" aria-pressed="${a.thumb === 'up'}">${ICON.thumb}</button>
      <button class="thumb dn" data-thumb="down" aria-label="${labels.bad}" aria-pressed="${a.thumb === 'down'}">${ICON.thumb}</button></span>
    </div>`;
  const old = log.querySelector<HTMLElement>(`[data-id="${m.id}"]`);
  a.did.forEach((d) => delete d.fresh);
  if (old) { el.classList.add('in'); old.replaceWith(el); } else { log.append(el); anim ? rise(el) : el.classList.add('in'); }
  return el;
}
function drawNote(html: string, id = newId('n'), live = true) {
  const el = document.createElement('div');
  el.className = 'msg co'; el.dataset.id = id;
  el.innerHTML = `<div class="card note">${html}</div>`;
  log.append(el); rise(el);
  if (live && el.textContent?.trim()) announce(el.textContent.trim());
  return el;
}
function drawHistory(m: Msg) {
  if (m.role === 'checkIn') {
    const item = e.get<'coachItem'>(m.id);
    if (item && hasCheckInPermission(item, e.allRecords(), now())) drawNote(esc(m.text), m.id, false);
  }
  else if (m.role === 'me') drawMe(m, false);
  else drawCo(m, false);
}

function checkInOnOpen() {
  const idle = () => !busy && !document.hidden && !msgs.at(-1)?.waiting && !say.value.trim() && !talk.pending.length && !talk.askedAmount;
  if (!idle()) return;
  return takeDueCheckIn(e, now(), (item) => {
    // A draft or a model response may have arrived while IndexedDB was deciding which tab can show this.
    if (!idle()) return false;
    // The local transcript may already hold this question if the tab closed just before the delivery receipt committed.
    if (msgs.some((m) => m.id === item.id)) return true;
    if (refreshMemoryContext(talk, e, dayKeyAt(now(), tz(), e.all('settings')[0]?.dayStartHour ?? 0))) keep();
    const question: Msg = { id: item.id, role: 'checkIn', text: item.text, at: now() };
    const oldLast = last;
    last = null;
    if (oldLast) redraw(oldLast.id);
    talk.lastDid = [];
    talk.convo.push({ role: 'coach', text: item.text });
    msgs.push(question); keep(); drawHistory(question); announce(question.text); toBottom(false);
    return true;
  });
}

const redraw = (id: string) => { const m = msgs.find((x) => x.id === id); if (m?.a) drawCo(m); };

// ── first run ──
function welcome() {
  log.innerHTML = '';
  if (!get<string>(K.key, '')) {
    const starter = LANG === 'da' ? 'Jeg har 15 minutter tilbage' : 'I have 15 minutes left';
    if (localWorkoutReply(e, talk, starter, now(), LANG)) drawNote(`<button class="tbtn" data-start>${esc(starter)}</button>`);
    keyCard(); return;
  }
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
function avenCard() {
  const el = drawNote(`<div class="setup"><h3>${t('avenT')}</h3><p>${t('avenP')}</p><div><button class="tbtn solid" data-aven>${t('avenGo')}</button> <button class="tbtn" data-skip>${t('skip')}</button></div></div>`);
  el.querySelector('.card')!.classList.remove('note');
  el.querySelector('[data-aven]')!.addEventListener('click', async () => { const s = await bringAven(); toast(s ?? t('avenNone')); welcome(); });
  el.querySelector('[data-skip]')!.addEventListener('click', () => { put(K.aven, 'no'); welcome(); });
}

// ── talking ──
let busy = false;
// A request keeps its original action IDs until the answer and receipt have both reached the transcript.
async function recoverRequest(me: Msg): Promise<boolean> {
  if (!me.waiting) return false;
  const offerId = me.waiting.offerId;
  const actions = (await e.allActions()).filter((a) => a.source === 'coach' &&
    (a.id.startsWith(me.id + '.action.') || a.id === offerId));
  if (!actions.length) return false;
  const results = await Promise.all(actions.map((a) => savedReceipt(e, a.id)));
  const did = results.flatMap((r) => r && 'did' in r ? [r.did] : []);
  const changedLater = results.some((r) => r && 'failed' in r);
  const text = changedLater
    ? (LANG === 'da' ? 'En ændring i denne anmodning blev senere ændret eller fortrudt.' : 'A change in this request was later edited or undone.')
    : (LANG === 'da' ? 'Her er det, der blev gemt, før svaret blev afbrudt.' : 'Here’s what was saved before the reply was interrupted.');
  const m: Msg = { id: newId('c'), role: 'co', text, at: now(), a: {
    tier: 'quick', model: 'on-device', said: me.text, earlier: [], facts: '', did, slips: [], retried: false, fellBack: false, usd: 0, ms: 0,
  } };
  const labels = did.map((d) => d.label).join(', ');
  if (talk.repliedTo !== me.id) {
    talk.convo.push({ role: 'person', text: me.text }, { role: 'coach', text: labels ? text + ' ' + labels : text });
    talk.repliedTo = me.id;
  }
  const current = actions.filter((action) => did.some((receipt) => receipt.actionId === action.id));
  talk.lastDid = current.map((a) => a.type.slice('coach.'.length) as Proposal['name']);
  const foods = current.flatMap((a) => a.changes.flatMap((ch) => ch.kind === 'food' && typeof ch.after.name === 'string' ? [ch.after.name] : []));
  if (foods.length) {
    talk.openPortion = remainingPortion(talk.openPortion, foods);
    if (!talk.openPortion) talk.askedAmount = false;
  }
  for (const action of actions) {
    const held = msgs.find((entry) => entry.a?.offer?.id === action.id);
    if (held?.a?.offer) { held.a.offer.applied = true; if (log.querySelector(`[data-id="${held.id}"]`)) redraw(held.id); }
  }
  talk.pending = [];
  delete me.waiting; msgs.push(m); keep();
  return true;
}

function retryNote(me: Msg, error: string, original = me.text) {
  const n = drawNote(`<span class="err">${esc(error)}</span> <button class="tbtn" data-retry>${t('retry')}</button>`);
  n.dataset.retryFor = me.id;
  n.querySelector('[data-retry]')!.addEventListener('click', () => void talkTo(original, { me, note: n }));
}

/** Only an explicit retry can refer back to an earlier drink. A new measured log always gets its own request. */
function waterRetry(text: string): { ml?: number; lang: CoachLanguage } | undefined {
  const s = text.trim().replace(/[.!?]+$/u, '');
  const en = /^(?:please\s+)?retry\s+(?:(?:my|the|that)\s+)?(.+?\bwater)(?:\s+(?:log|entry))?$/iu.exec(s);
  const da = /^(?:prøv(?:\s+igen\s+med)?|gentag)\s+(?:(?:min|den)\s+)?(?:(?:registrering|logning)\s+af\s+)?(.+?\bvand)(?:\s+igen)?$/iu.exec(s);
  if (!en && !da) return;
  const measurement = exactMeasurement('log ' + (en ?? da)![1]);
  return { ml: measurement?.name === 'log_water' ? measurement.ml : undefined, lang: en ? 'en' : 'da' };
}

async function showWaterReceipt(me: Msg | undefined, ml: number, lang: CoachLanguage) {
  const da = lang === 'da';
  const prefix = me && me.id + '.action.';
  const receipt = prefix && msgs.flatMap((m) => m.a?.did ?? []).find((d) => d.actionId.startsWith(prefix));
  if (receipt) {
    const stored = await e.storedChange(receipt.actionId);
    if (stored?.action.type === 'coach.log_water' && stored.action.changes.some((ch) => ch.kind === 'water' && ch.after.ml === ml)) {
      const verified = await savedReceipt(e, receipt.actionId);
      if (verified && 'did' in verified) {
        const undo = log.querySelector<HTMLButtonElement>(`[data-undo="${CSS.escape(receipt.actionId)}"]`);
        undo?.focus(); undo?.scrollIntoView({ block: 'center' });
        toast(da ? `De ${ml} ml er allerede gemt.` : `The ${ml} ml is already saved.`, lang); return;
      }
      if (stored.action.undoneBy) { toast(da ? 'Den registrering er allerede fortrudt.' : 'That water entry was already undone.', lang); return; }
    }
  }
  toast(da ? 'Jeg kan ikke finde den oprindelige registrering. Tjek din vandlog.' : 'I couldn’t verify the original water entry. Check your water log.', lang);
}

async function talkTo(text: string, retry?: { me: Msg; note?: HTMLElement | null }) {
  if (busy) return;
  busy = true; go.disabled = true;
  const typed = !retry && waterRetry(text);
  if (typed) {
    const dayStart = e.all('settings')[0]?.dayStartHour ?? 0;
    const today = dayKeyAt(now(), tz(), dayStart);
    const matches = msgs.slice().reverse().filter((m) => {
      if (m.role !== 'me' || dayKeyAt(m.at, tz(), dayStart) !== today) return false;
      const measurement = exactMeasurement(m.text);
      return measurement?.name === 'log_water' && measurement.ml === typed.ml;
    });
    const original = matches.find((m) => m.waiting) ?? matches[0];
    if (original?.waiting) {
      retry = { me: original, note: log.querySelector<HTMLElement>(`[data-retry-for="${CSS.escape(original.id)}"]`) };
      text = original.text;
    } else {
      try {
        if (typed.ml === undefined) toast(typed.lang === 'da' ? 'Hvor meget vand stod der i registreringen?' : 'How much water was in the original entry?', typed.lang);
        else await showWaterReceipt(original, typed.ml, typed.lang);
      } catch {
        toast(typed.lang === 'da' ? 'Kunne ikke læse kvitteringen. Prøv igen.' : 'Couldn’t read the receipt. Try again.', typed.lang);
      } finally { busy = false; go.disabled = false; }
      return;
    }
  }
  if (retry) {
    try {
      if (await recoverRequest(retry.me)) {
        retry.note?.remove(); drawHistory(msgs.at(-1)!); dataLine(); toBottom();
        busy = false; go.disabled = false; return;
      }
    } catch {
      busy = false; go.disabled = false;
      toast(LANG === 'da' ? 'Kunne ikke læse kvitteringen. Prøv igen.' : 'Couldn’t read the receipt. Try again.'); return;
    }
  }
  if (!get<string>(K.key, '') && !localCoachReply(e, talk, text, now(), turnLanguage(text, LANG, talk.convo))) {
    busy = false; go.disabled = false; keyCard(() => talkTo(text, retry)); toBottom(); return;
  }
  if (!msgs.length) log.innerHTML = '';
  const offerId = !talk.untrusted && accepts(text) ? talk.pending[0]?.id : undefined;
  const retained = retainedWithdrawalText(text);
  const me: Msg = retry?.me ?? { id: newId('m'), role: 'me', text: retained, at: now(), waiting: { offerId, ...(retained !== text ? { private: true } : {}) } };
  if (retry) retry.note?.remove();
  else {
    log.querySelectorAll('[data-retry]').forEach((button) => button.closest('.msg')?.remove());
    msgs.push(me); keep(); drawMe(me);
  }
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
  let r: Awaited<ReturnType<typeof send>>;
  try { r = await send(e, talk, text, { ask, now: now(), tz: tz(), lang: LANG, onTier, requestId: me.id }); } catch { r = { ok: false, error: LANG === 'da' ? 'Noget gik galt. Prøv igen.' : 'Something went wrong. Try again.', usd: 0 }; }
  clearTimeout(still);
  wait.remove();
  busy = false; go.disabled = false;
  if (!r.ok) {
    spend(r.usd, 0);
    retryNote(me, r.error, text);
    toBottom();
    return;
  }
  const a = r.answer;
  spend(a.usd, 1);
  const m: Msg = { id: newId('c'), role: 'co', text: a.shown.text, at: now(), a: {
    lang: a.lang, tier: a.tier, model: a.model, said: retained, earlier, facts: renderFacts(a.sheet, retained),
    did: a.shown.did.map((d) => ({ actionId: d.actionId, label: d.label })), ...(a.shown.offers[0] ? { offer: a.shown.offers[0] } : {}),
    ...(a.shown.sources?.length ? { sources: a.shown.sources.map((s) => s.topic) } : {}),
    slips: a.slips, retried: a.retried, fellBack: a.fellBack, usd: a.usd, ms: a.ms,
  } };
  const prev = last?.id;
  last = a.model !== 'on-device' && talk.memoryContext === a.memoryContext ? { id: m.id, answer: a } : null;
  delete me.waiting;
  msgs.push(m); keep();
  fresh.add(m.id);
  if (prev) redraw(prev); // its More button goes
  // an offer the person accepted in words is done: retire its Apply button so a tap can't apply it twice (Codex, PR #144)
  for (const o of offered) {
    if (!a.shown.did.some((d) => same(d.proposal, o.proposal))) continue;
    const held = msgs.find((x) => x.a?.offer?.id === o.id);
    if (held?.a?.offer && !held.a.offer.applied) { held.a.offer.applied = true; keep(); redraw(held.id); }
  }
  drawCo(m); toBottom();
  announce([a.shown.text, ...a.shown.offers.map((offer) => `${T[a.lang ?? LANG].apply}: ${offer.label}`)].join(' '), a.lang);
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
  const lang = a.lang ?? turnLanguage(a.said, LANG, a.earlier);
  if (b.dataset.undo) {
    const d = a.did.find((x) => x.actionId === b.dataset.undo)!;
    const r = await e.undo(d.actionId, { source: 'coach' });
    if (r.status === 'saved') { d.undone = true; toast(T[lang].undone, lang); keep(); redraw(m.id); dataLine(); }
    return;
  }
  if (b.hasAttribute('data-apply') && a.offer && !a.offer.applied) {
    if (b.getAttribute('aria-disabled') === 'true') return;
    b.setAttribute('aria-disabled', 'true');
    const c = check(a.offer.proposal, 'command', { records: e.allRecords(), now: now(), tz: tz(), lang });
    const r = c.ok ? await apply(e, c, a.offer.id, { now: now(), tz: tz(), lang }, a.offer).catch(() => ({ failed: 'storage error' })) : { failed: c.reason };
    if ('did' in r) {
      delete a.applyError;
      a.offer.applied = true; a.did.push({ actionId: r.did.actionId, label: r.did.label, fresh: true });
      // matched by the offer itself, not by `last` (which a reload clears): a later "yes" must never apply it twice (Codex, PR #144)
      if (talk.pending.some((o) => o.id === a.offer!.id)) {
        talk.pending = []; talk.lastDid = [a.offer.proposal.name];
        const lt = talk.convo.at(-1); if (lt?.role === 'coach') lt.text += lang === 'da' ? '\n\n(Personen trykkede Anvend.)' : '\n\n(The person tapped Apply.)';
      }
      if (refreshMemoryContext(talk, e, dayKeyAt(now(), tz(), e.all('settings')[0]?.dayStartHour ?? 0))) {
        const previous = last?.id;
        last = null;
        if (previous && previous !== m.id) redraw(previous);
      }
      keep(); redraw(m.id); dataLine();
      log.querySelector<HTMLElement>(`[data-undo="${CSS.escape(r.did.actionId)}"]`)?.focus({ preventScroll: true });
      announce(`${T[lang].did}: ${r.did.label}`, lang);
    } else {
      const stale = r.failed === 'the scheduled sessions changed' || r.failed === 'the remaining sets changed';
      const msg = stale ? (a.offer.proposal.name === 'shorten_workout'
        ? (lang === 'da' ? 'De resterende sæt kan have ændret sig. Bed om en ny kort afslutning.' : 'Your remaining sets may have changed. Ask for a fresh short finish.')
        : (lang === 'da' ? 'Planen har ændret sig. Bed om et nyt forslag.' : 'Your schedule changed. Ask for a new suggestion.'))
        : T[lang].failedApply;
      a.applyError = msg;
      keep(); redraw(m.id);
      log.querySelector<HTMLElement>(`[data-id="${CSS.escape(m.id)}"] [data-apply]`)?.focus({ preventScroll: true });
      toast(msg, lang);
    }
    return;
  }
  if (b.hasAttribute('data-more') && last?.id === m.id) {
    b.disabled = true; b.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    const x = await more(talk, last.answer, { ask, lang, current: { engine: e, now: now(), tz: tz() } });
    spend(x.usd, 0);
    if (x.reply) { a.more = x.reply.say; keep(); redraw(m.id); announce(a.more, lang); } else { toast(x.error ?? ''); b.disabled = false; b.textContent = t('more'); }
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
    did: a.did.map((d) => d.label), offered: a.offer ? [a.offer.label] : [], ...(a.more ? { more: a.more } : {}), slips: a.slips, retried: a.retried, fellBack: a.fellBack, facts: a.facts, usd: a.usd, ms: a.ms };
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
  log.innerHTML = ''; if (msgs.length) msgs.forEach(drawHistory); else welcome();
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
  const interrupted = msgs.at(-1);
  if (interrupted?.waiting) {
    const recovered = await recoverRequest(interrupted);
    // A withheld request can recover its committed receipt, but its original words are unavailable for a retry.
    if (!recovered && interrupted.waiting?.private) { delete interrupted.waiting; keep(); }
  }
  // A tap on Apply can also finish in IndexedDB just before its chat card is saved.
  for (const m of msgs) {
    const offer = m.a?.offer;
    if (!m.a || !offer || offer.applied) continue;
    const receipt = await savedReceipt(e, offer.id);
    if (!receipt) continue;
    offer.applied = true;
    if ('did' in receipt && !msgs.some((x) => x.a?.did.some((d) => d.actionId === offer.id))) m.a.did.push(receipt.did);
    talk.pending = talk.pending.filter((o) => o.id !== offer.id);
    keep();
  }
  if (msgs.length) { msgs.forEach(drawHistory); toBottom(false); } else welcome();
  if (interrupted?.waiting) retryNote(interrupted, LANG === 'da' ? 'Svaret blev afbrudt.' : 'The reply was interrupted.');
  // new workouts and food from old Aven come in on every open, once the person said yes
  if (get<string>(K.aven, '') === '1') await bringAven();
  const question = history.state?.avenWindowQuestion;
  if (typeof question === 'string' && question.trim()) {
    history.replaceState(null, '');
    if (interrupted?.waiting || (!get<string>(K.key, '') && !localCoachReply(e, talk, question, now(), turnLanguage(question, LANG, talk.convo)))) {
      // The athlete can finish an interrupted request or add a key with their new question still in the composer.
      say.value = question; fit(); say.focus();
    } else await talkTo(question);
  }
  await checkInOnOpen();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void e.reload().then(checkInOnOpen).catch(() => {});
  });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => {});
}).catch(() => { drawNote(`<span class="err">${LANG === 'da' ? 'Dataene kunne ikke åbnes. Luk appen og åbn den igen.' : "Your data couldn't be opened. Close the app and open it again."}</span>`); });
