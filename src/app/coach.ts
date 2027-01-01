/**
 * Aven Coach, the page (docs/coach/IN-APP.md): talk to the Coach on the person's own data, with the real brain.
 * - The data: Aven 2's engine (a2.data). Old Aven's log is copied in, one way, on the person's tap and then on every open
 *   (importOld.ts: it only reads old Aven, and importing again never duplicates).
 * - The brain: the conversation in chat.ts, shared with the phone app (send.ts: route → brains.ts → live checks with one
 *   retry → checked actions with Undo), calling Claude from the phone with the key the person pasted (claude-web.ts). The
 *   key is stored on this phone only. This file only draws it.
 * - Web search (docs/coach/MODELS-AND-SEARCH.md §4, route B): on once a Brave Search key is added in Settings. Brave sends
 *   no CORS headers, so the page reaches it through a small relay that only forwards (tools/search-relay/README.md).
 * - Thumbs: every answer can be rated; a thumbs-down keeps the whole turn and is exported as a file for the exam.
 */
import { Engine } from '../engine/engine';
import { deviceTz } from '../engine/time';
import { dryRun, mapOld, readOldBackup, readOldLocal, runImport } from '../engine/importOld';
import { keepWhenUseful } from '../engine/storage';
import { cardText, coachChat, mealsOf, tightCites, type Msg } from '../coach/chat';
import { claudeAsk, looksLikeClaudeKey } from '../coach/claude-web';
import { feedbackFile, feedbackName } from '../coach/feedback';
import { braveSearch, looksLikeBraveKey, publicLink, siteOf } from '../coach/search';
import { CHAT_WORDS, dataCounts, fill, greeting, offerLabel } from '../coach/words';
import { newId } from '../engine/util';

// ── storage (a2: only, every read and write guarded) ──
const get = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } };
const put = (k: string, v: unknown): boolean => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; /* full or blocked: the talk still works this session */ } };
/** the language is shared with the app's own page, which keeps it as plain text ('da' / 'en'), not JSON */
const langPick = (): string => { try { return localStorage.getItem('a2:lang') ?? ''; } catch { return ''; } };
const K = { key: 'a2:coach.key', aven: 'a2:coach.aven', brave: 'a2:coach.brave' };
/** the relay that passes the page's searches on to Brave with the key from this phone (tools/search-relay/); stores nothing */
const SEARCH_RELAY = 'https://aven-search.omaralawi1000.workers.dev';

// ── words ──
const T = {
  en: {
    ...CHAT_WORDS.en, dataH: 'Your Aven data', refresh: 'Refresh', fileH: 'From a backup file',
    fileS: "Old Aven's backup file, if this phone can't see old Aven.", choose: 'Choose',
    avenT: 'Bring in your Aven log', avenP: 'The Coach reads your workouts, food, weight and notes. This copies them in from old Aven on this phone. Old Aven is only read, never changed.',
    avenGo: 'Copy my Aven data in', avenNone: "No old Aven data on this phone. Use a backup file in Settings, or just start talking.", skip: 'Not now',
    brought: 'Your Aven log is in.', upToDate: 'Up to date.', updated: 'updated {t}', menu: 'Settings',
    imported: 'Your Aven data is in.', importFailed: "Your Aven data couldn't be brought in. Nothing changed.", fileBad: "That file isn't an old Aven backup. Nothing changed.",
    searching: 'Searching: {q}', searchingMore: 'Not clear yet, searching: {q}', webH: 'Web search', webOn: 'On · {n} searches this month', webOn1: 'On · 1 search this month', webOff: 'Add a Brave Search key to turn it on', add: 'Add',
    braveT: 'Add your Brave Search key', braveP: "With it the Coach looks things up on the web when you ask, or when it plainly can't know. Only the search words go to Brave, never your data. The key stays on this phone.",
    braveIn: 'BSA…', braveBad: "That doesn't look like a Brave Search key.", braveSet: 'Web search is on.',
  },
  da: {
    ...CHAT_WORDS.da, dataH: 'Dine Aven-data', refresh: 'Opdatér', fileH: 'Fra en backupfil',
    fileS: 'Gamle Avens backupfil, hvis telefonen ikke kan se gamle Aven.', choose: 'Vælg',
    avenT: 'Hent din Aven-log', avenP: 'Coachen læser dine træninger, mad, vægt og noter. Det her kopierer dem ind fra gamle Aven på telefonen. Gamle Aven bliver kun læst, aldrig ændret.',
    avenGo: 'Kopiér mine Aven-data ind', avenNone: 'Ingen data fra gamle Aven på telefonen. Brug en backupfil under Indstillinger, eller begynd bare at skrive.', skip: 'Ikke nu',
    brought: 'Din Aven-log er hentet.', upToDate: 'Allerede opdateret.', updated: 'opdateret {t}', menu: 'Indstillinger',
    imported: 'Dine Aven-data er hentet.', importFailed: 'Dine Aven-data kunne ikke hentes ind. Intet er ændret.', fileBad: 'Filen er ikke en backup fra gamle Aven. Intet er ændret.',
    searching: 'Søger: {q}', searchingMore: 'Ikke klart endnu, søger: {q}', webH: 'Websøgning', webOn: 'Slået til · {n} søgninger denne måned', webOn1: 'Slået til · 1 søgning denne måned', webOff: 'Tilføj en Brave Search-nøgle for at slå den til', add: 'Tilføj',
    braveT: 'Tilføj din Brave Search-nøgle', braveP: 'Med den slår Coachen ting op på nettet, når du beder om det, eller når den tydeligvis ikke kan vide det. Kun søgeordene sendes til Brave, aldrig dine data. Nøglen bliver på telefonen.',
    braveIn: 'BSA…', braveBad: 'Det ligner ikke en Brave Search-nøgle.', braveSet: 'Websøgning er slået til.',
  },
};
type Key = keyof typeof T.en;
const navDa = () => { try { return navigator.language.toLowerCase().startsWith('da'); } catch { return false; } };
let LANG: 'en' | 'da' = langPick() === 'da' || (!langPick() && navDa()) ? 'da' : 'en';
const t = (k: Key, v: Record<string, string | number> = {}) => fill(T[LANG][k], v);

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

// ── the conversation (src/coach/chat.ts: the same steps the phone app runs) ──
let e: Engine;
const now = () => Date.now();
const tz = () => deviceTz();
const ask = claudeAsk(() => get<string>(K.key, ''), { lang: () => LANG });
// pruned cards leave the page too, so no button on screen points at a message that is no longer kept (Codex, PR #144)
const chat = coachChat({ engine: () => e, hasKey: () => !!get<string>(K.key, ''), kept: { get, put }, ask,
  search: { searcher: braveSearch({ base: SEARCH_RELAY, key: () => get<string>(K.brave, '') }), on: () => !!get<string>(K.brave, '') },
  // the food database loads only when a food question comes (it is large)
  foods: async (name, f) => (await import('../food/for-coach')).lookupFoods(name, f),
  lang: () => LANG, tz, onPrune: (ids) => ids.forEach((id) => log.querySelector(`[data-id="${id}"]`)?.remove()) });

// ── the greeting: the time of day and their name, if the data has one ──
function hello() {
  $('#hi').textContent = greeting(LANG, new Date().getHours(), e?.get<'settings'>('settings')?.name);
}
// ── data ──
/** no language picked on this page yet: the one saved in the person's data, so the page and the Coach's own labels agree */
function followDataLang() {
  const saved = e.get<'settings'>('settings')?.language;
  if (!langPick() && (saved === 'da' || saved === 'en') && saved !== LANG) { LANG = saved; words(); paintSheet(); }
}
function dataLine(at?: number) {
  const s = dataCounts(e, LANG);
  const when = at ? ` · ${t('updated', { t: new Date(at).toLocaleTimeString(LANG === 'da' ? 'da-DK' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) })}` : '';
  $('#data').textContent = s + when;
  hello();
  $('#dataS').textContent = s;
}
/** copy old Aven in (one way). Returns what came over, or null when this phone has no old Aven data. */
async function bringAven(data: unknown = readOldLocal(), o: { auto?: boolean; local?: boolean; asOf?: number } = { local: true }): Promise<string | null> {
  if (!data) return null;
  // asked for by the person: what an Undo took back comes in again; the automatic one on open leaves an Undo alone
  const r = await dryRun(e, mapOld(data, { now: now(), tz: tz(), asOf: o.asOf, local: o.local }), { revive: !o.auto });
  const done = await runImport(e, r);
  if (done.status === 'failed') return t('importFailed');
  put(K.aven, '1');
  followDataLang();
  void keepWhenUseful(e);
  dataLine(now());
  return done.status === 'saved' ? t('brought') : t('upToDate');
}

// ── drawing ──
/** [3] in an answer: a small number that matches its source below */
const cites = (html: string) => html.replace(/\[(\d{1,3})\]/g, '<sup class="cite">$1</sup>');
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
  const isFresh = fresh.delete(m.id);
  const did = a.did.map((d) => `<div class="did${d.undone ? ' undone' : ''}${d.fresh ? ' new' : ''}"><i>${ICON.check}</i><span>${esc(d.label)}</span></div>`).join('');
  const src = (a.sources ?? []).map((s) => `<span class="src">${esc(s)}</span>`).join('')
    + (a.web?.src ?? []).filter((s) => publicLink(s.url)).map((s) => `<a class="src web" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${s.n}</b>${esc(siteOf(s.url))}</a>`).join('');
  // this page draws no rows: a week, and the end of the first talk, stand in the words
  const said = a.talk ? m.text : cardText(m);
  el.innerHTML = `<div class="card"><div class="txt">${isFresh ? words2(said) : cites(esc(said))}</div>${did}${src}${a.more ? `<div class="more">${esc(a.more)}</div>` : ''}</div>
    <div class="tools">
      ${a.did.filter((d) => !d.undone).map((d) => `<button class="tbtn" data-undo="${esc(d.actionId)}">${t('undo')}</button>`).join('')}
      ${mealsOf(a).map((x) => `<button class="tbtn solid" data-eat="${esc(x.id)}">${esc(x.label)}</button>`).join('')}
      ${a.offer && !a.offer.applied ? `<button class="tbtn solid" data-apply>${esc(offerLabel(a.offer.label, a.lang ?? LANG))}</button>` : ''}
      ${chat.canMore(m.id) ? `<button class="tbtn" data-more>${t('more')}</button>` : ''}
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
/** a line that got no answer keeps its Try again, also after the page was closed */
function drawFailed(text: string, why: string, of: string) {
  const el = drawNote(`<span class="err">${esc(why)}</span> <button class="tbtn" data-retry>${t('retry')}</button>`);
  el.querySelector('[data-retry]')!.addEventListener('click', () => talkTo(text, { el, of }));
}
const drawOld = (m: Msg) => { if (m.role === 'co') drawCo(m, false); else if (m.role === 'me') { drawMe(m, false); if (m.failed) drawFailed(m.text, m.failed, m.id); } else drawNote(esc(m.text), m.id); };
const redraw = (id: string) => { const m = chat.msgs.find((x) => x.id === id); if (m?.a) drawCo(m); };
/** the message, and those whose line it took back or brought back */
const redrawWith = (m: Msg) => { const back = m.a!.did.flatMap((d) => d.undoes ?? []); for (const x of chat.msgs) if (x.id === m.id || x.a?.did.some((d) => back.includes(d.actionId))) redraw(x.id); };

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
    if (!looksLikeClaudeKey(k)) { err.textContent = t('keyBad'); err.hidden = false; return; }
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
    if (!looksLikeBraveKey(k)) { err.textContent = t('braveBad'); err.hidden = false; return; }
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
async function talkTo(text: string, again?: { el: HTMLElement; of: string }) {
  if (chat.busy) return;
  if (!get<string>(K.key, '') && !chat.canAnswerLocally(text)) { keyCard(() => talkTo(text)); toBottom(); return; }
  go.disabled = true;
  if (!chat.msgs.length) log.innerHTML = '';
  const of = again?.of ?? chat.mine(text).id;
  if (again) again.el.remove(); else drawMe(chat.msgs.find((m) => m.id === of)!);
  const wait = drawNote('<div class="wait"><span class="dots"><i></i><i></i><i></i></span><small hidden></small></div>');
  toBottom();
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
    const say = tightCites(said);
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
  let searched = 0;
  const onSearch = (q: string) => {
    if (live) return;
    const sm = wait.querySelector<HTMLElement>('small')!;
    clearTimeout(still);
    sm.textContent = t(searched++ ? 'searchingMore' : 'searching', { q }); sm.hidden = false; sm.style.opacity = '1'; toBottom();
  };
  const r = await chat.answer(text, onTier, { id, of, onSay, onSearch });
  clearTimeout(still);
  wait.remove();
  if (!r.ok) (live as HTMLElement | null)?.remove();
  go.disabled = false;
  if (!r.ok) {
    drawFailed(text, r.error, of); toBottom();
    return;
  }
  if (!live) fresh.add(r.msg.id);
  r.redraw.forEach(redraw); // the last answer's More button goes; an Apply accepted in words retires
  drawCo(r.msg); toBottom();
  if (r.msg.a!.did.length) dataLine();
}

// ── under an answer ──
log.addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest('button');
  if (!b) return;
  if (b.hasAttribute('data-start')) { void talkTo(b.textContent!.trim()); return; }
  const id = b.closest<HTMLElement>('.msg')?.dataset.id;
  const m = chat.msgs.find((x) => x.id === id);
  if (!m?.a) return;
  const a = m.a;
  if (b.dataset.undo) {
    const r = await chat.undoDetailed(m.id, b.dataset.undo);
    if (r === 'undone') { toast(t('undone')); redrawWith(m); dataLine(); } else if (r !== 'none') toast(t(r === 'changed' ? 'undoChanged' : 'undoFailed'));
    return;
  }
  if (b.dataset.eat) {
    if ((await chat.eat(m.id, b.dataset.eat)).ok) { redrawWith(m); dataLine(); } else toast(t('failedApply'));
    return;
  }
  if (b.hasAttribute('data-apply') && a.offer && !a.offer.applied) {
    if (await chat.apply(m.id)) { redrawWith(m); dataLine(); } else toast(t('failedApply'));
    return;
  }
  if (b.hasAttribute('data-more') && chat.canMore(m.id)) {
    b.disabled = true; b.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    const x = await chat.more(m.id);
    if (x.ok) redraw(m.id); else { toast(x.error); b.disabled = false; b.textContent = t('more'); }
    return;
  }
  if (b.dataset.thumb) {
    const thumb = b.dataset.thumb as 'up' | 'down';
    chat.rate(m.id, thumb); paintSheet(); redraw(m.id);
    log.querySelector(`[data-id="${m.id}"] [data-thumb=${thumb}]`)?.classList.add('pop');
    if (thumb === 'down') askWhy(m); else toast(t('thanksUp'));
  }
});
function askWhy(m: Msg) {
  const el = log.querySelector<HTMLElement>(`[data-id="${m.id}"]`)!;
  const f = document.createElement('form');
  f.className = 'why';
  f.innerHTML = `<input maxlength="400" placeholder="${t('whyP')}" aria-label="${t('whyP')}"><button class="tbtn solid">${t('save')}</button>`;
  el.append(f);
  f.querySelector('input')!.focus({ preventScroll: true });
  toBottom();
  f.addEventListener('submit', (ev) => { ev.preventDefault(); const v = f.querySelector('input')!.value.trim(); chat.rate(m.id, 'down', v || undefined); paintSheet(); f.remove(); toast(t('thanks')); });
}

// ── the message bar ──
const fit = () => { say.style.height = 'auto'; say.style.height = Math.min(say.scrollHeight, 160) + 'px'; go.toggleAttribute('data-empty', !say.value.trim()); };
say.addEventListener('input', fit);
say.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !matchMedia('(pointer: coarse)').matches) { ev.preventDefault(); $<HTMLFormElement>('#bar').requestSubmit(); } });
$('#bar').addEventListener('submit', (ev) => { ev.preventDefault(); const v = say.value.trim(); if (!v || chat.busy) return; /* busy: the draft stays (Codex, PR #144) */ say.value = ''; fit(); void talkTo(v); });

// ── settings ──
function paintSheet() {
  $('#keyS').textContent = get<string>(K.key, '') ? t('keySet') : t('keyNone');
  const s = chat.summary();
  const web = !!get<string>(K.brave, '');
  $('#webS').textContent = web ? (s.searches === 1 ? t('webOn1') : t('webOn', { n: s.searches })) : t('webOff');
  $('#webB').textContent = web ? t('change') : t('add');
  const n = s.ratings.length;
  $('#fbS').textContent = n ? t('fbS', { n: n === 1 ? t('r1') : t('rN', { n }), d: s.down, x: s.unsent }) : t('fbNone');
  $<HTMLButtonElement>('#fbB').disabled = !n;
  $('#spendS').textContent = t(s.answers === 1 ? 'spend1' : 'spendS', { u: s.usd.toFixed(2), n: s.answers });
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
  toast((await bringAven(r.data, { asOf: r.asOf })) ?? t('fileBad'));
});
$('#fbB').addEventListener('click', async () => {
  const list = chat.summary().ratings;
  if (!list.length) return;
  const name = feedbackName();
  const file = new File([JSON.stringify(feedbackFile(list), null, 1)], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    chat.markSent(list);
    toast(t('exported', { n: list.length })); paintSheet();
  } catch { /* the share sheet was closed: nothing was sent */ }
});
$('#langSeg').addEventListener('click', (ev) => {
  const l = (ev.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.l;
  if (l !== 'en' && l !== 'da') return;
  LANG = l; try { localStorage.setItem('a2:lang', l); } catch { /* blocked: this session only */ } words(); paintSheet(); dataLine();
  log.innerHTML = ''; if (chat.msgs.length) chat.visibleMsgs().forEach(drawOld); else welcome();
});
// never while an answer is on its way: it would land, and could act, in the new talk (Codex, PR #144)
$('#newB').addEventListener('click', () => { if (!chat.reset()) { toast(t('waitFirst')); return; } closeSheet(); welcome(); toast(t('cleared')); });

// ── start ──
words();
fit();
Engine.open().then(async (eng) => {
  e = eng;
  followDataLang();
  dataLine();
  await chat.recoverPending();
  await chat.checkInOnOpen();
  const visible = chat.visibleMsgs();
  if (visible.length) { visible.forEach(drawOld); toBottom(false); } else welcome();
  // new workouts and food from old Aven come in on every open, once the person said yes
  if (get<string>(K.aven, '') === '1') void bringAven(undefined, { auto: true, local: true }).then(() => dataLine(now()));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}).catch(() => { drawNote(`<span class="err">${t('openFailed')}</span>`); });
