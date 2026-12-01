/* Aven: the screen. Today is the living Aarhus sky; the workout is its own dusk world where each set raises a peak over
   last time's dotted range. Every number comes from the person's own records through day.ts (nothing made up), and
   every change is saved at once through store.ts (the engine, so the Coach sees it too). Built from Aven One
   (docs/one-app-2026-11-15.md); how it is wired: docs/PORTING.md. */
import { Engine } from '../engine/engine';
import { keepWhenUseful } from '../engine/storage';
import { deviceTz, dayKeyAt } from '../engine/time';
import { newId } from '../engine/util';
import { dryRun, mapOld, readOldLocal, runImport } from '../engine/importOld';
import { parseSetCommand, guardSet, fixMisheard } from '../engine/parse/set';
import { mergeNumberWords, mergeDecimals } from '../engine/parse/words';
import { Saver } from './store';
import { today as todayOf, tiles as tilesOf, todayKey, planFor, planFromDraft, e1 } from './day';

/* ---------------- language ---------------- */
const STR = {
  en: { today: 'Today', train: 'Train', food: 'Food', health: 'Health', sleep: 'Sleep', protein: 'Protein', weight: 'Weight', coach: 'Coach', reps: 'reps', sets: 'sets',
    topSet: (l) => `${l}, today's top set`, planH: (n) => `${n} today.`, lastTop: (k, r) => `Last time ${k} × ${r}.`, progressed: (k) => `Every rep landed last time, so +${k} kg.`, firstPlan: 'First time on this plan. Pick weights you own.',
    slept: (h) => `Slept ${h}.`, startN: (n) => `Start ${n}`, startSm: (n, m) => m ? `${n} lifts · ${m} min` : `${n} lifts`,
    restLab: (n, w) => `Next: ${n}, ${w}`, restH: 'Rest day today.', restP: 'Sleep and protein are the job today.', anyway: 'Train anyway', tomorrow: 'tomorrow',
    noneH: 'Welcome to Aven.', noneP: 'Bring your workouts, food and weight over from old Aven. It only reads them, never changes them.', noneP2: 'Nothing here yet. Start with today\'s weight, and the rest fills in as you log.', firstW: 'Log today\'s weight', bring: 'Bring my Aven data', brought: (n) => `${n} things came over`, upToDate: 'Already up to date',
    resting: 'Resting. Back in a moment.', yourSet: 'Your set is waiting.', back: 'Back to workout',
    doneLab: (n) => `${n}, done`, doneH: (n) => n ? `${n} new best${n > 1 ? 's' : ''} today.` : 'Solid session.', doneP: (p) => `Protein next: ${p} g to go.`, donePnone: 'Eat something with protein in the next two hours.', moved: 'kg moved',
    skyTitle: 'Your sky', skySub: 'The wallpaper follows Aarhus: the sun right now, the weather and the season. Drag the sun to see the rest of the day.',
    backLive: 'Back to live', live: 'Live', clear: 'Clear', cloudy: 'Grey', fog: 'Fog', rain: 'Rain', snow: 'Snow', summer: 'Summer',
    credit: 'Photos: Pexels, free licence. The summit in full sun: Yunus Tuğ.',
    sunrise: 'Sunrise', sunset: 'Sunset', preview: 'Preview', srcLive: 'Live from Open-Meteo', srcOff: 'Weather offline, sky from the clock',
    setOf: (n, t, m) => `Set ${n} of ${t} · ${m}`, logSet: (n) => `Log set ${n}`, vs: (d) => `vs ${d}`, ahead: (t) => `${t} ahead`, behind: (t) => `${t} behind`, level: 'Level',
    lastSet: (k, r) => `Last time ${k} × ${r}`, best: (k, r) => `best ${k} × ${r}`, firstSet: 'First time logging this set',
    load: (s) => s ? `${s} each side` : 'Empty bar', loadNext: (k, s) => `Load ${k}: ${s || 'empty bar'}${s ? ' each side' : ''}`,
    restN: (n) => `Rest · set ${n} next`, undo: 'Undo', skipRest: 'Skip rest', breatheIn: 'Breathe in', breatheOut: 'Breathe out',
    go: (n) => `Set ${n}. Go.`, tenS: '10 seconds. Chalk up.', up: (k) => `+${k} kg on last time`, lessHelp: (k) => `${k} kg less help than last time`, moreHelp: (k) => `${k} kg more help than last time`, same: 'Same as last time', down: (k) => `${k} kg under last time`, fewer: (r) => `${r} rep${r > 1 ? 's' : ''} under last time`, moreReps: (r) => `+${r} rep${r > 1 ? 's' : ''} on last time`, logged: 'Logged',
    newBest: 'New best', bestTx: (l, k, r, o) => `${l}, ${k} kg × ${r}. Up from ${o}.`, keepGoing: 'Keep going', estMax: (k) => `Est. max ${k} kg`,
    liftDone: (l) => `${l}, done`, liftDoneTx: (s, v) => `${s} sets, ${v} kg moved.`, nextLift: (l) => `Next: ${l}`, holdFinish: 'Hold to finish',
    finTitle: (n) => `${n}, done`, finSub: (v) => `${v} kg more than last time. Today's ridge is on the sky.`, finSubLess: "Today's ridge is on the sky.",
    time: 'Time', bests: 'New bests', toToday: 'Back to Today', undone: 'Set taken back', peakChip: (n, a, b) => b ? `Set ${n}: ${a} · last ${b}` : `Set ${n}: ${a}`,
    sayHint: 'Say it like “85 for 6”, “same again”, “skip” or “undo”.', sayPh: 'Or type it: 85 for 6', listening: 'Listening…', typeIt: 'Type a set',
    heard: (t) => `Heard “${t}”.`, notSet: 'I didn’t catch a set in that.', which: 'Which one did you mean?', farFrom: (a, b) => `${a} is far from your ${b}. Which one?`,
    misheard: (h, k) => `I heard ${h} and took it as ${k}.`, addedS: (s) => `${s} seconds added.`,
    sleepT: 'Sleep, last 7 nights', sleepS: (l, a, n) => `${l} last night. ${a} on average over ${n} night${n > 1 ? 's' : ''}.`, sleepNone: 'No sleep here yet. It comes from your watch, through old Aven for now.',
    foodT: 'Food today', foodS: (p, t) => t ? `${p} of ${t} g protein.` : `${p} g protein so far.`, foodNone: 'Nothing logged yet today.', kcal: (k, t) => t ? `${k} of ${t} kcal` : `${k} kcal`,
    skyr: 'Skyr 200 g', eggs: '2 eggs', loggedFood: (n) => `${n} logged`, askCoach: 'Log anything with the Coach',
    healthT: 'Weight', healthS: (k, w, d) => `${k} kg ${w}.${d === null ? '' : d === 0 ? ' Same as a week before.' : ` ${Math.abs(d)} kg ${d < 0 ? 'less' : 'more'} than a week before.`}`, weightNone: 'No weigh-ins yet. Log your first one here.',
    logWeight: 'Save weigh-in', weighed: (k) => `${k} kg saved`, todayW: 'today', yesterdayW: 'yesterday', onDay: (d) => `on ${d}`,
    trainT: 'Train', trainS: 'Pick a session. Today’s plan is first.', todayTag: 'Today', start: 'Start',
    later: 'Later', startNow: 'Start now', saveFail: 'Couldn’t save on this phone. Your sets stay on screen; try again.',
    c: { fog: (n, t) => `Grey and ${t}° outside. Nothing to miss out there, so ${n} fits well.`,
      sun: (n, t, ss) => `Sun until ${ss}. Walk to the gym and catch the light on the way.`,
      dawn: (n, t, sr) => `Sun's up at ${sr}. Breakfast with some protein first, ${n} after.`,
      dusk: (n, t, ss) => `The sun set at ${ss}. Still time for ${n} before dinner.`,
      night: (n) => `Late one tonight? Keep ${n} to the top sets. Sleep still counts most.`,
      rain: (n, t, dry) => dry ? `Rain until about ${dry}. Leave then and you stay dry.` : `Rain on and off. Take the jacket, ${n} is indoors anyway.`,
      snow: () => `Snow outside. Leave ten minutes early, the paths are slow.`,
      summer: (n, t, ss) => `Warm and light until ${ss}. ${n} now, a walk by the water after.` },
    w: { bestIf: 'That’s a new best if it goes. Stay tight.', progressed: (k, r) => `Every set hit ${r} last time, so ${k} kg today.`, last: (k, r) => `Last time ${k} × ${r}. Match it, cleaner.`,
      up: (k) => `${k} kg up on last time. Same tempo.`, first: 'First time here. Pick a weight you own, then build.', more: 'One more rep beats your best.' } },
  da: { today: 'I dag', train: 'Træn', food: 'Mad', health: 'Helbred', sleep: 'Søvn', protein: 'Protein', weight: 'Vægt', coach: 'Coach', reps: 'gent.', sets: 'sæt',
    topSet: (l) => `${l}, dagens tungeste sæt`, planH: (n) => `${n} i dag.`, lastTop: (k, r) => `Sidst ${k} × ${r}.`, progressed: (k) => `Alle gentagelser sad sidst, så +${k} kg.`, firstPlan: 'Første gang med denne plan. Vælg vægte, du styrer.',
    slept: (h) => `Sov ${h}.`, startN: (n) => `Start ${n}`, startSm: (n, m) => m ? `${n} øvelser · ${m} min` : `${n} øvelser`,
    restLab: (n, w) => `Næste: ${n}, ${w}`, restH: 'Hviledag i dag.', restP: 'Søvn og protein er opgaven i dag.', anyway: 'Træn alligevel', tomorrow: 'i morgen',
    noneH: 'Velkommen til Aven.', noneP: 'Hent dine træninger, din mad og din vægt fra gamle Aven. Den læser kun, den ændrer intet.', noneP2: 'Intet her endnu. Start med dagens vægt, så fylder resten sig ud, mens du logger.', firstW: 'Log dagens vægt', bring: 'Hent mine Aven-data', brought: (n) => `${n} ting kom over`, upToDate: 'Allerede opdateret',
    resting: 'Pause. Snart tilbage.', yourSet: 'Dit sæt venter.', back: 'Tilbage til træning',
    doneLab: (n) => `${n}, færdig`, doneH: (n) => n ? `${n} ny${n > 1 ? 'e' : ''} rekord${n > 1 ? 'er' : ''} i dag.` : 'God træning.', doneP: (p) => `Protein nu: ${p} g mangler.`, donePnone: 'Spis noget med protein inden for to timer.', moved: 'kg løftet',
    skyTitle: 'Din himmel', skySub: 'Baggrunden følger Aarhus: solen lige nu, vejret og årstiden. Træk i solen for at se resten af dagen.',
    backLive: 'Tilbage til live', live: 'Live', clear: 'Klart', cloudy: 'Gråt', fog: 'Tåge', rain: 'Regn', snow: 'Sne', summer: 'Sommer',
    credit: 'Fotos: Pexels, fri licens. Toppen i fuld sol: Yunus Tuğ.',
    sunrise: 'Solopgang', sunset: 'Solnedgang', preview: 'Forhåndsvisning', srcLive: 'Live fra Open-Meteo', srcOff: 'Vejret er offline, himlen følger uret',
    setOf: (n, t, m) => `Sæt ${n} af ${t} · ${m}`, logSet: (n) => `Log sæt ${n}`, vs: (d) => `mod ${d}`, ahead: (t) => `${t} foran`, behind: (t) => `${t} bagud`, level: 'Lige',
    lastSet: (k, r) => `Sidst ${k} × ${r}`, best: (k, r) => `rekord ${k} × ${r}`, firstSet: 'Første gang du logger dette sæt',
    load: (s) => s ? `${s} på hver side` : 'Tom stang', loadNext: (k, s) => `Læg på til ${k}: ${s ? `${s} på hver side` : 'tom stang'}`,
    restN: (n) => `Pause · sæt ${n} er næste`, undo: 'Fortryd', skipRest: 'Spring pausen over', breatheIn: 'Træk vejret ind', breatheOut: 'Pust ud',
    go: (n) => `Sæt ${n}. Kør.`, tenS: '10 sekunder. Kridt på.', up: (k) => `+${k} kg mere end sidst`, lessHelp: (k) => `${k} kg mindre hjælp end sidst`, moreHelp: (k) => `${k} kg mere hjælp end sidst`, same: 'Som sidst', down: (k) => `${k} kg under sidst`, fewer: (r) => `${r} gentagelse${r > 1 ? 'r' : ''} færre end sidst`, moreReps: (r) => `+${r} gentagelse${r > 1 ? 'r' : ''} mere end sidst`, logged: 'Logget',
    newBest: 'Ny rekord', bestTx: (l, k, r, o) => `${l}, ${k} kg × ${r}. Op fra ${o}.`, keepGoing: 'Fortsæt', estMax: (k) => `Anslået max ${k} kg`,
    liftDone: (l) => `${l}, færdig`, liftDoneTx: (s, v) => `${s} sæt, ${v} kg løftet.`, nextLift: (l) => `Næste: ${l}`, holdFinish: 'Hold for at afslutte',
    finTitle: (n) => `${n}, færdig`, finSub: (v) => `${v} kg mere end sidst. Dagens bjergkæde står på himlen.`, finSubLess: 'Dagens bjergkæde står på himlen.',
    time: 'Tid', bests: 'Nye rekorder', toToday: 'Tilbage til I dag', undone: 'Sættet er fortrudt', peakChip: (n, a, b) => b ? `Sæt ${n}: ${a} · sidst ${b}` : `Sæt ${n}: ${a}`,
    sayHint: 'Sig fx “85 til 6”, “samme igen”, “spring over” eller “fortryd”.', sayPh: 'Eller skriv det: 85 til 6', listening: 'Lytter…', typeIt: 'Skriv et sæt',
    heard: (t) => `Hørte “${t}”.`, notSet: 'Jeg fangede ikke et sæt i det.', which: 'Hvilket mente du?', farFrom: (a, b) => `${a} er langt fra dine ${b}. Hvilket?`,
    misheard: (h, k) => `Jeg hørte ${h} og tog det som ${k}.`, addedS: (s) => `${s} sekunder lagt til.`,
    sleepT: 'Søvn, de sidste 7 nætter', sleepS: (l, a, n) => `${l} i nat. ${a} i snit over ${n} nat${n > 1 ? 'ter' : ''}.`, sleepNone: 'Ingen søvn her endnu. Den kommer fra dit ur, gennem gamle Aven indtil videre.',
    foodT: 'Mad i dag', foodS: (p, t) => t ? `${p} af ${t} g protein.` : `${p} g protein indtil nu.`, foodNone: 'Intet logget i dag endnu.', kcal: (k, t) => t ? `${k} af ${t} kcal` : `${k} kcal`,
    skyr: 'Skyr 200 g', eggs: '2 æg', loggedFood: (n) => `${n} logget`, askCoach: 'Log alt muligt med Coachen',
    healthT: 'Vægt', healthS: (k, w, d) => `${k} kg ${w}.${d === null ? '' : d === 0 ? ' Som for en uge siden.' : ` ${Math.abs(d)} kg ${d < 0 ? 'mindre' : 'mere'} end for en uge siden.`}`, weightNone: 'Ingen vejninger endnu. Log den første her.',
    logWeight: 'Gem vejning', weighed: (k) => `${k} kg gemt`, todayW: 'i dag', yesterdayW: 'i går', onDay: (d) => `den ${d}`,
    trainT: 'Træn', trainS: 'Vælg en træning. Dagens plan står først.', todayTag: 'I dag', start: 'Start',
    later: 'Senere', startNow: 'Start nu', saveFail: 'Kunne ikke gemme på telefonen. Dine sæt bliver på skærmen; prøv igen.',
    c: { fog: (n, t) => `Gråt og ${t}° udenfor. Du misser intet derude, så ${n} passer fint.`,
      sun: (n, t, ss) => `Sol indtil ${ss}. Gå til fitness og få lyset med på vejen.`,
      dawn: (n, t, sr) => `Solen står op ${sr}. Morgenmad med protein først, så ${n}.`,
      dusk: (n, t, ss) => `Solen gik ned ${ss}. Du kan stadig nå ${n} før aftensmaden.`,
      night: (n) => `Sen træning i aften? Hold ${n} til topsættene. Søvnen tæller stadig mest.`,
      rain: (n, t, dry) => dry ? `Regn til omkring ${dry}. Gå der, så holder du dig tør.` : `Byger i dag. Tag jakken, ${n} er indenfor alligevel.`,
      snow: () => `Sne udenfor. Gå ti minutter før, stierne er langsomme.`,
      summer: (n, t, ss) => `Lunt og lyst til ${ss}. ${n} nu, en tur ved vandet bagefter.` },
    w: { bestIf: 'Det er ny rekord, hvis den går. Hold dig stram.', progressed: (k, r) => `Alle sæt nåede ${r} sidst, så ${k} kg i dag.`, last: (k, r) => `Sidst ${k} × ${r}. Gentag det, renere.`,
      up: (k) => `${k} kg mere end sidst. Samme tempo.`, first: 'Første gang her. Vælg en vægt du styrer, og byg derfra.', more: 'Én gentagelse mere slår din rekord.' } },
};
const params = new URLSearchParams(location.search);
const LANG_KEY = 'a2:app.lang';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: the choice lasts this visit */ } };
let lang = params.get('lang') === 'da' || params.get('lang') === 'en' ? params.get('lang') : lsGet(LANG_KEY) || 'en';
let langPicked = !!(params.get('lang') || lsGet(LANG_KEY));
const T = (k, ...a) => { const v = STR[lang][k]; return typeof v === 'function' ? v(...a) : v; };
const nf = (n) => { const s = String(Math.round(n * 100) / 100); return lang === 'da' ? s.replace('.', ',') : s; };
const thou = (n) => Math.round(n).toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (id) => document.getElementById(id);
const app = $('app');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const vib = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* no vibration */ } };
const FAST = params.has('fast'); // short rests, for trying it out
const TZ = deviceTz();

/* ---------------- springs (sampled into CSS linear()) ---------------- */
function spring(k, c, steps = 64) {
  let x = 0, v = 0; const dt = 1 / 120, pts = []; let t = 0;
  for (let i = 0; i < 1200; i++) { const a = -k * (x - 1) - c * v; v += a * dt; x += v * dt; t += dt;
    if (i % 2 === 0) pts.push(x); if (t > .3 && Math.abs(x - 1) < .0015 && Math.abs(v) < .01) break; }
  const n = pts.length, take = Math.max(1, Math.floor(n / steps));
  const s = pts.filter((_, i) => i % take === 0).map((p) => p.toFixed(4)); s[s.length - 1] = '1';
  return { e: `linear(0, ${s.join(', ')})`, d: REDUCED ? 1 : Math.round(t * 1000) };
}
const SP = { pop: spring(260, 22), soft: spring(170, 26), snap: spring(420, 36), rise: spring(120, 15) };
const anim = (el, kf, o = {}) => el.animate(kf, { duration: (SP[o.s || 'soft']).d, easing: SP[o.s || 'soft'].e, fill: 'both', ...o });
const scaleOf = () => app.getBoundingClientRect().width / 384;
const rel = (el) => { const r = el.getBoundingClientRect(), a = app.getBoundingClientRect(), s = scaleOf();
  return { x: (r.left - a.left) / s, y: (r.top - a.top) / s, w: r.width / s, h: r.height / s }; };

/* ---------------- icons ---------------- */
const IC = {
  clear: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5"/></svg>',
  moon: '<svg class="ico" viewBox="0 0 24 24"><path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/></svg>',
  cloudy: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 18.5h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 6.8 9.6 4.5 4.5 0 0 0 7 18.5z"/></svg>',
  fog: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 9h16M3 13h14M7 17h14"/></svg>',
  rain: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 15h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 6.8 6.1 4.5 4.5 0 0 0 7 15z"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/></svg>',
  snow: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/></svg>',
  summer: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><circle cx="12" cy="9" r="3.6"/></svg>',
  live: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5" opacity=".5"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  up: '<svg class="ico" viewBox="0 0 24 24" style="width:16px;height:16px;stroke-width:2.4"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/></svg>',
  minus: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 12h12"/></svg>',
  plus: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 12h12M12 6v12"/></svg>',
  play: '<svg class="ico" viewBox="0 0 24 24"><path d="M8.5 6.5v11l9-5.5z" fill="currentColor" stroke="none"/></svg>',
};

/* ---------------- sun position for Aarhus (NOAA approximation) ---------------- */
const LAT = 56.157, LON = 10.211;
function sunAlt(date) {
  const rad = Math.PI / 180, d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = ((gmst * 15 + LON) * rad - ra);
  return Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}
const tz = 'Europe/Copenhagen';
const hm = (d) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d).replace(':', lang === 'da' ? '.' : ':');
function dayStart(now) { // local midnight in Copenhagen
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(now).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  const off = local - Math.floor(now.getTime() / 60000) * 60000;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - off);
}
function sunTimes(now) {
  const s = dayStart(now).getTime(); let rise = null, set = null, prev = sunAlt(new Date(s));
  for (let m = 2; m <= 1440; m += 2) { const a = sunAlt(new Date(s + m * 60000));
    if (prev < -0.833 && a >= -0.833 && !rise) rise = new Date(s + m * 60000);
    if (prev >= -0.833 && a < -0.833) set = new Date(s + m * 60000); prev = a; }
  return { start: s, rise, set };
}

/* ---------------- weather (Open-Meteo, free, no key) ---------------- */
const WX_KEY = 'a2:app.wx';
const W = { ok: false, code: 3, temp: null, dry: null };
try { const c = JSON.parse(lsGet(WX_KEY) || 'null'); if (c && Date.now() - c.at < 3 * 3600e3) Object.assign(W, { code: c.code, temp: c.temp }); } catch (e) { /* no saved weather */ }
function wxClass(code) {
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return 'snow';
  if (code >= 51 && code <= 67 || code >= 80 && code <= 82 || code >= 95) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 2) return 'cloudy';
  return 'clear';
}
async function loadWeather() {
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&hourly=weather_code&timezone=Europe%2FCopenhagen&forecast_days=2`, { signal: ctl.signal });
    const j = await r.json(); W.ok = true; W.dry = null; W.code = j.current.weather_code; W.temp = Math.round(j.current.temperature_2m);
    lsSet(WX_KEY, JSON.stringify({ at: Date.now(), code: W.code, temp: W.temp }));
    const nowH = j.current.time.slice(0, 13); const i0 = j.hourly.time.findIndex((t) => t.slice(0, 13) === nowH);
    if (wxClass(W.code) === 'rain' && i0 >= 0) { for (let i = i0 + 1; i < i0 + 14 && i < j.hourly.time.length; i++)
      if (wxClass(j.hourly.weather_code[i]) !== 'rain') { W.dry = j.hourly.time[i].slice(11, 16).replace(':', lang === 'da' ? '.' : ':'); break; } }
  } catch (e) { W.ok = false; }
}

/* ---------------- choosing the picture ---------------- */
const SCENES = ['fog', 'sun', 'dawn', 'dusk', 'night', 'rain', 'snow', 'summer'];
const wall = $('wall');
const sky = { live: true, t: Date.now(), wx: null, season: null };
function choose(t, wx, month) {
  const now = new Date(t), alt = sunAlt(now), rising = sunAlt(new Date(t + 600000)) > alt;
  const summer = month >= 5 && month <= 8;
  let s, tint = [4, 12, 34], ta = 0;
  if (wx === 'snow') { s = 'snow'; if (alt < -6) { tint = [8, 14, 46]; ta = .5; } else if (alt < 4) { tint = rising ? [70, 40, 70] : [20, 24, 70]; ta = .18; } }
  else if (wx === 'rain') { s = 'rain'; if (alt > 8) { tint = [150, 170, 190]; ta = .16; } }
  else if (alt < -6) { if (wx === 'clear') s = 'night'; else { s = 'fog'; tint = [6, 14, 38]; ta = .62; } }
  else if (alt < 5) {
    if (wx === 'clear') s = rising ? 'dawn' : 'dusk';
    else { s = 'fog'; tint = rising ? [120, 70, 60] : [24, 30, 70]; ta = rising ? .2 : .34; }
  } else {
    if (wx === 'clear') s = summer ? 'summer' : 'sun';
    else if (summer) { s = 'summer'; tint = [120, 125, 130]; ta = .3; }
    else s = 'fog';
    if (alt < 12 && wx === 'clear' && !summer) { tint = [120, 60, 10]; ta = .12; }
  }
  return { s, tint, ta, alt, rising };
}
/* only the picture on screen is loaded at start; the others come when the sky needs them */
function wallImg(s) {
  let im = wall.querySelector(`img[data-s=${s}]`);
  if (!im) { im = new Image(); im.alt = ''; im.decoding = 'async'; im.dataset.s = s; im.src = `./img/${s}.jpg`; wall.appendChild(im); }
  return im;
}
let cur = null;
function applySky(first) {
  const month = sky.season || (+new Intl.DateTimeFormat('en-GB', { month: 'numeric', timeZone: tz }).format(new Date(sky.t)));
  const wx = sky.wx || wxClass(W.code);
  const c = choose(sky.t, wx, month);
  if (!cur || cur.s !== c.s) {
    const im = wallImg(c.s);
    const show = () => { wall.querySelectorAll('img').forEach((x) => x.classList.toggle('on', x === im)); };
    if (im.complete || first) show(); else im.decode().then(show, show);
    app.dataset.scene = c.s;
    if (!first) im.animate([{ transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 1600, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  const tintEl = $('tint'); tintEl.style.setProperty('--tc', c.tint.join(',')); tintEl.style.opacity = c.ta;
  $('wxfog').classList.toggle('on', c.s === 'fog' && (wx === 'fog' || wx === 'cloudy'));
  $('wxsnow').classList.toggle('on', c.s === 'snow');
  cur = c;
  const icon = wx === 'clear' ? (c.alt < -2 ? IC.moon : IC.clear) : IC[wx === 'cloudy' ? 'cloudy' : wx];
  $('wxico').innerHTML = icon; $('temp').textContent = W.temp === null ? '' : `${W.temp}°`;
  document.querySelector('meta[name=theme-color]').content = S.view === 'workout' ? '#0f1330' : c.s === 'snow' || c.s === 'dawn' ? '#e8e9f2' : '#22252c';
}

/* ---------------- digit roller: only the digits that change move ---------------- */
function roll(el, text, instant) {
  text = String(text); const old = el._t; el._t = text;
  const slot = (ch) => `<span><i>${ch}</i></span>`;
  if (!el.classList.contains('roll') || instant || old == null || old.length !== text.length) {
    el.classList.add('roll'); el.innerHTML = [...text].map(slot).join('');
    if (!instant && old != null && old !== text) el.animate([{ opacity: 0, transform: 'translate3d(0,.18em,0)' }, { opacity: 1, transform: 'none' }], { duration: SP.pop.d, easing: SP.pop.e });
    return;
  }
  const num = (t) => parseFloat(t.replace(',', '.').replace(/[^0-9.]/g, '')) || 0, dir = num(text) >= num(old) ? 1 : -1;
  [...el.children].forEach((sp, i) => {
    if (old[i] === text[i]) return;
    [...sp.children].slice(0, -1).forEach((x) => x.remove());
    const was = sp.lastElementChild, now = document.createElement('i'); now.textContent = text[i]; sp.appendChild(now);
    was.animate([{ transform: 'none', opacity: 1 }, { transform: `translate3d(0,${-dir * .42}em,0)`, opacity: 0 }], { duration: 190, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' }).onfinish = () => was.remove();
    now.animate([{ transform: `translate3d(0,${dir * .42}em,0)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: SP.pop.d, easing: SP.pop.e, delay: i * 18, fill: 'backwards' });
  });
}

/* ---------------- the data: the person's own records, through day.ts ---------------- */
let E = null, SAVER = null, R = [], TD = null, TL = null;
/** the screen's own state. plan: what is being (or will be) trained; logs[lift][set] = [kg, reps] once logged */
const S = { view: 'today', active: false, plan: null, li: 0, si: 0, kg: 0, reps: 0, logs: [], t0: 0, times: [], bests: 0, volume: 0, rest: null, flags: [], busy: false, finished: null };
const fmtH = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}${lang === 'da' ? 't' : 'h'}${String(m % 60).padStart(2, '0')}`; };
const fmtHlong = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} ${lang === 'da' ? 't' : 'h'} ${m % 60}`; };
const dayName = (d, short) => new Intl.DateTimeFormat(lang === 'da' ? 'da-DK' : 'en-GB', short ? { weekday: 'short', timeZone: 'UTC' } : { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace('.', '');
const shortDate = (d) => new Intl.DateTimeFormat(lang === 'da' ? 'da-DK' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace('.', '');
const daysBetween = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
/** "Tue" within the last week, "24 Nov" before that */
const whenLabel = (d) => (daysBetween(TD ? TD.day : d, d) < 7 ? dayName(d, true) : shortDate(d));

function refresh() {
  if (!E) return;
  R = E.allRecords();
  const now = Date.now();
  TD = todayOf(R, now, TZ); TL = tilesOf(R, now, TZ);
  if (!langPicked) { const l = R.find((r) => r.kind === 'settings' && !r.deleted)?.language; if (l === 'da' || l === 'en') lang = l; }
  if (!S.active) S.plan = TD.plan || TD.next?.plan || null;
}

/* ---------------- Today ---------------- */
function spark(svg, pts, hi) {
  if (!pts || pts.length < 2) { svg.innerHTML = ''; return; }
  const mn = Math.min(...pts), mx = Math.max(...pts), xs = (i) => i / (pts.length - 1) * 100, ys = (v) => 16 - (v - mn) / ((mx - mn) || 1) * 14;
  svg.innerHTML = `<path d="${pts.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(v).toFixed(1)}`).join(' ')}" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="100" cy="${ys(pts[pts.length - 1]).toFixed(1)}" r="3" fill="${hi ? 'var(--acc)' : 'currentColor'}"/>`;
}
/** the lift the hero shows: the first lift with weight on it, and its heaviest set today */
function heroLift(plan) {
  for (const l of plan?.lifts || []) { if (l.assisted) continue; const top = l.sets.reduce((b, s) => (s.kg > (b?.kg ?? 0) ? s : b), null); if (top && top.kg > 0) return { l, top }; }
  return null;
}
function estMins(plan) { return plan?.last?.totalSec ? Math.max(5, Math.round(plan.last.totalSec / 300) * 5) : 0; }
function heroNumber(text, unit) { const n = $('heroNum'); n.parentElement.hidden = text === null; if (text === null) return; roll(n, text, true); n.parentElement.classList.toggle('long', String(text).length > 3); n.parentElement.classList.toggle('xl', String(text).length > 5); $('heroU').textContent = unit; }
function renderToday(instant) {
  const now = new Date();
  $('date').textContent = new Intl.DateTimeFormat(lang === 'da' ? 'da-DK' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(now);
  $('me').textContent = lang === 'da' ? 'EN' : 'DA';
  const done = (TD && TD.done) || S.finished;
  $('ridgeMini').hidden = !done || S.active;
  const start = $('start'), btn = (tx, sm) => { start.hidden = !tx; $('startTx').textContent = tx || ''; $('startSm').textContent = sm || ''; };
  if (S.active) {
    $('heroLab').textContent = `${liftName()} · ${elapsed()}`;
    heroNumber(nf(S.kg), 'kg'); if (!instant) roll($('heroNum'), nf(S.kg));
    $('heroH').textContent = S.rest ? T('resting') : T('yourSet'); $('heroP').textContent = `${nf(S.kg)} kg × ${S.reps}`;
    btn(T('back')); start.dataset.go = 'resume';
  } else if (done) {
    $('heroLab').textContent = T('doneLab', done.name);
    heroNumber(thou(done.volume), T('moved'));
    $('heroH').textContent = T('doneH', done.bests || 0);
    const p = TL?.protein; $('heroP').textContent = p && p.target ? T('doneP', Math.max(0, p.target - p.g)) : T('donePnone');
    btn(null); drawMiniRidge(done);
  } else if (TD && TD.mode === 'planned' && TD.plan) {
    const h = heroLift(TD.plan);
    $('heroLab').textContent = h ? T('topSet', h.l.name[lang]) : TD.plan.name;
    if (h) heroNumber(nf(h.top.kg), 'kg'); else heroNumber(String(TD.plan.lifts.reduce((t, l) => t + l.sets.length, 0)), T('sets'));
    $('heroH').textContent = T('planH', TD.plan.name);
    const bits = [];
    if (h) bits.push(h.l.progressed ? T('progressed', nf(h.l.step)) : h.top.last ? T('lastTop', nf(h.top.last.kg), h.top.last.reps) : T('firstPlan'));
    if (TL?.sleep) bits.push(T('slept', fmtHlong(TL.sleep.hours)));
    $('heroP').textContent = bits.join(' ');
    btn(T('startN', TD.plan.name), T('startSm', TD.plan.lifts.length, estMins(TD.plan))); start.dataset.go = 'plan';
  } else if (TD && TD.mode === 'rest') {
    const nx = TD.next, h = nx && heroLift(nx.plan);
    $('heroLab').textContent = nx ? T('restLab', nx.plan.name, daysBetween(nx.day, TD.day) === 1 ? T('tomorrow') : dayName(nx.day)) : '';
    heroNumber(TL?.sleep ? fmtH(TL.sleep.hours) : h ? nf(h.top.kg) : null, TL?.sleep ? '' : 'kg');
    $('heroH').textContent = T('restH'); $('heroP').textContent = T('restP');
    btn(TD.routines.length ? T('anyway') : null, nx ? nx.plan.name : ''); start.dataset.go = nx ? 'next' : 'pick';
  } else {
    $('heroLab').textContent = ''; heroNumber(null);
    $('heroH').textContent = T('noneH');
    const old = !!readOldLocal();
    $('heroP').textContent = old ? T('noneP') : T('noneP2');
    btn(old ? T('bring') : T('firstW')); start.dataset.go = old ? 'bring' : 'weigh';
  }
  // the three numbers: real or a dash, never a guess
  const sl = TL?.sleep, pr = TL?.protein, wt = TL?.weight;
  roll($('vSleep'), sl ? fmtH(sl.hours) : '–', true); spark($('spSleep'), sl?.series, true);
  const anyFood = !!pr && pr.series.some((g) => g > 0);
  roll($('vProt'), anyFood ? String(pr.g) : '–', instant); $('vProtT').textContent = anyFood && pr.target ? `/${pr.target} g` : anyFood ? 'g' : ''; spark($('spProt'), anyFood ? pr.series : null);
  roll($('vW'), wt ? nf(wt.kg) : '–', true); $('vWu').textContent = wt ? 'kg' : ''; spark($('spW'), wt?.series.map((x) => x.kg));
  document.querySelectorAll('#today [data-t], #dock [data-t], #sheet [data-t], #toast [data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
}

/* ---------------- coach pop-up (weather-aware, never invents a number) ---------------- */
let coachOpen = false, coachTimer = 0;
function coachLine() {
  const st = sunTimes(new Date()), sr = st.rise ? hm(st.rise) : '', ss = st.set ? hm(st.set) : '';
  const c = cur.s, f = STR[lang].c, n = TD.plan.name;
  if (c === 'rain') return f.rain(n, W.temp, W.dry);
  if (c === 'fog' && cur.alt < -6) return f.night(n);
  if (c === 'fog' && W.temp === null) return f.night(n);
  return (f[c] || f.fog)(n, W.temp, c === 'dawn' ? sr : ss);
}
function showCoach(text, acts, delay = 0) {
  const el = $('coach'); clearTimeout(coachTimer);
  $('coachTx').textContent = text; $('coachWhen').textContent = hm(new Date());
  $('coachActs').innerHTML = (acts || []).map((a, i) => `<button class="pill${i === 0 ? ' main' : ''}" data-a="${a[1]}">${esc(a[0])}</button>`).join('');
  $('coachActs').style.display = acts && acts.length ? '' : 'none';
  setTimeout(() => { if (S.view !== 'today' || cardOpen || sheetOpen) return; coachOpen = true; app.classList.toggle('coach-on', !!(acts && acts.length)); el._a?.cancel(); el._a = anim(el, [{ transform: 'translate3d(0,calc(-100% - 60px),0)' }, { transform: 'translate3d(0,0,0)' }], { s: 'pop' }); }, delay);
  if (!acts || !acts.length) coachTimer = setTimeout(hideCoach, delay + 5200);
}
function hideCoach(v = 0) {
  if (!coachOpen) return; coachOpen = false; app.classList.remove('coach-on'); const el = $('coach');
  const from = getComputedStyle(el).transform; el._a?.cancel(); el.style.transform = '';
  el._a = el.animate([{ transform: from }, { transform: 'translate3d(0,calc(-100% - 60px),0)' }], { duration: Math.max(220, 420 - v * 60), easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'both' });
}
(() => { const el = $('coach'); let y0 = null, last = 0, lt = 0, vy = 0;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; last = e.clientY; lt = e.timeStamp; el.setPointerCapture(e.pointerId); const m0 = new DOMMatrix(getComputedStyle(el).transform).m42; el._a?.cancel(); el._m0 = m0; el.style.transform = `translate3d(0,${m0}px,0)`; });
  el.addEventListener('pointermove', (e) => { if (y0 == null) return; const dy = (e.clientY - y0) / scaleOf();
    vy = (e.clientY - last) / Math.max(1, e.timeStamp - lt); last = e.clientY; lt = e.timeStamp;
    const d = el._m0 + dy; el.style.transform = `translate3d(0,${d < 0 ? d : d * .25}px,0)`; });
  const up = () => { if (y0 == null) return; const m = new DOMMatrix(getComputedStyle(el).transform).m42; y0 = null;
    if (m < -24 || vy < -.4) { coachOpen = true; hideCoach(-vy * 4); }
    else { const from = `translate3d(0,${m}px,0)`; el.style.transform = ''; el._a = anim(el, [{ transform: from }, { transform: 'translate3d(0,0,0)' }], { s: 'pop' }); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (!b) return; hideCoach();
    if (b.dataset.a === 'start') startWorkout(); });
})();

/* ---------------- floating chips ---------------- */
function floatChip(html, fromEl, opts = {}) {
  const r = rel(fromEl);
  const el = document.createElement('div'); el.className = opts.cls || 'float frost'; el.innerHTML = html; app.appendChild(el);
  const w = el.offsetWidth; el.style.left = `${Math.min(384 - w - 14, Math.max(14, r.x + (r.w - w) / 2))}px`;
  el.style.top = `${r.y - 10 + (opts.dy || 0)}px`;
  const k = el.animate([{ opacity: 0, transform: 'translate3d(0,8px,0) scale(.6)' }, { opacity: 1, transform: 'translate3d(0,-34px,0) scale(1)', offset: .22 },
    { opacity: 1, transform: 'translate3d(0,-44px,0) scale(1)', offset: .8 }, { opacity: 0, transform: 'translate3d(0,-58px,0) scale(.98)' }],
  { duration: opts.d || 2100, easing: 'cubic-bezier(.2,.8,.2,1)' });
  k.onfinish = () => el.remove();
}

/* ---------------- morph: a pop-up grows out of its source and folds back into it ---------------- */
function morphIn(el, fromEl, s = 'pop') {
  const t = rel(el); let kf;
  if (fromEl) { const f = rel(fromEl); const r = Math.min(f.w, f.h) / 2;
    const ins = `inset(${Math.max(0, f.y - t.y)}px ${Math.max(0, t.x + t.w - f.x - f.w)}px ${Math.max(0, t.y + t.h - f.y - f.h)}px ${Math.max(0, f.x - t.x)}px round ${r}px)`;
    const dx = (f.x + f.w / 2) - (t.x + t.w / 2), dy = (f.y + f.h / 2) - (t.y + t.h / 2);
    const inside = f.x >= t.x - 1 && f.y >= t.y - 1 && f.x + f.w <= t.x + t.w + 1 && f.y + f.h <= t.y + t.h + 1;
    kf = inside ? [{ clipPath: ins, opacity: .4 }, { clipPath: 'inset(0px 0px 0px 0px round 30px)', opacity: 1 }]
      : [{ transform: `translate3d(${dx}px,${dy}px,0) scale(${Math.max(.12, Math.min(f.w / t.w, f.h / t.h))})`, opacity: 0, borderRadius: `${r}px` }, { transform: 'none', opacity: 1, offset: .3 }, { transform: 'none', opacity: 1 }];
  } else kf = [{ transform: 'translate3d(0,-20px,0) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }];
  el._from = fromEl; el._a?.cancel(); el._a = anim(el, kf, { s }); return el._a;
}
function morphOut(el, then) {
  const f = el._from && el._from.isConnected && el._from.getClientRects().length ? rel(el._from) : null, t = rel(el); el._a?.cancel();
  const to = f ? { transform: `translate3d(${(f.x + f.w / 2) - (t.x + t.w / 2)}px,${(f.y + f.h / 2) - (t.y + t.h / 2)}px,0) scale(${Math.max(.12, Math.min(f.w / t.w, f.h / t.h))})`, opacity: 0 }
    : { transform: 'translate3d(0,14px,0) scale(.94)', opacity: 0 };
  el._a = el.animate([{ transform: 'none', opacity: 1 }, to], { duration: 260, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'both' });
  el._a.onfinish = () => then && then();
}

/* ---------------- cards (grow out of what you tapped) ---------------- */
let cardOpen = null;
const WEEK_LETTERS = { en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], da: ['S', 'M', 'T', 'O', 'T', 'F', 'L'] };
function weightWhen(day) { const d = daysBetween(TD.day, day); return d === 0 ? T('todayW') : d === 1 ? T('yesterdayW') : T('onDay', shortDate(day)); }
function cardHtml(kind) {
  if (kind === 'sleep') {
    const sl = TL.sleep;
    if (!sl) return `<h2>${T('sleepT')}</h2><p class="sub">${T('sleepNone')}</p>`;
    const lo = Math.min(4.5, ...sl.series) - .2, hi = Math.max(9, ...sl.series);
    return `<h2>${T('sleepT')}</h2><p class="sub">${T('sleepS', fmtHlong(sl.hours), fmtHlong(sl.avg), sl.series.length)}</p>
      <div class="bars" style="margin-bottom:22px;grid-template-columns:repeat(${sl.series.length},1fr)">${sl.series.map((x, i) => `<i class="${i === sl.series.length - 1 ? 'hi' : ''}" data-d="${esc(fmtH(x))}" style="height:${Math.max(6, (x - lo) / (hi - lo) * 100)}%"></i>`).join('')}</div>`;
  }
  if (kind === 'food') {
    const p = TL.protein, f = p.target ? Math.min(1, p.g / p.target) : 0, C = 2 * Math.PI * 34;
    return `<h2>${T('foodT')}</h2><div class="ring"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="34" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="8"/><circle id="protArc" cx="42" cy="42" r="34" fill="none" stroke="var(--acc)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg>
      <div><b id="foodP">${p.g} g</b><span id="foodS">${T('foodS', p.g, p.target)}</span><span id="foodK">${T('kcal', thou(p.kcal), p.kcalTarget ? thou(p.kcalTarget) : null)}</span></div></div>
      <div class="meals" id="meals">${p.foods.length ? p.foods.map((m) => `<p class="meal">${esc(m.name)}<span>${m.protein} g</span></p>`).join('') : `<p class="meal empty">${T('foodNone')}</p>`}</div>
      <div class="acts"><button class="pill main" data-add="skyr">+ ${T('skyr')}</button><button class="pill" data-add="eggs">+ ${T('eggs')}</button><button class="pill" data-coach>${T('askCoach')}</button></div>`;
  }
  if (kind === 'weight') {
    const w = TL.weight;
    let chart = '';
    if (w && w.series.length > 1) {
      const v = w.series.map((x) => x.kg), mn = Math.min(...v) - .3, mx = Math.max(...v) + .3, n = v.length, X = (i) => 4 + i / (n - 1) * 292, Y = (x) => 8 + (mx - x) / (mx - mn) * 104;
      chart = `<svg viewBox="0 0 300 120" style="width:100%;height:120px;margin-top:16px;overflow:visible">
        <path d="${v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x).toFixed(1)}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" pathLength="1" class="draw"/>
        ${v.map((x, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(x).toFixed(1)}" r="${i === n - 1 ? 5 : 2.4}" fill="${i === n - 1 ? 'var(--acc)' : 'currentColor'}" ${i === n - 1 ? 'stroke="currentColor" stroke-width="2"' : 'opacity=".55"'}/>`).join('')}</svg>`;
    }
    return `<h2>${T('healthT')}</h2><p class="sub">${w ? T('healthS', nf(w.kg), weightWhen(w.day), w.weekDelta) : T('weightNone')}</p>${chart}
      <div class="wlog"><button class="pm2" data-w="-1" aria-label="-0.1 kg">${IC.minus}</button><label class="wnum"><input id="wVal" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="kg" placeholder="–" value="${w ? nf(w.kg) : ''}"><u>kg</u></label><button class="pm2" data-w="1" aria-label="+0.1 kg">${IC.plus}</button></div>
      <div class="acts"><button class="pill main wide" data-wsave>${T('logWeight')}</button></div>`;
  }
  if (kind === 'train') {
    const list = [...TD.routines].sort((a, b) => (b.today ? 1 : 0) - (a.today ? 1 : 0));
    return `<h2>${T('trainT')}</h2><p class="sub">${T('trainS')}</p><div class="routines">${list.map((r) => `<button class="rt${r.today ? ' today' : ''}" data-rt="${esc(r.id)}"><span>${esc(r.name)}${r.today ? `<small>${T('todayTag')}</small>` : ''}</span><i>${IC.play}</i></button>`).join('')}</div>`;
  }
  return kind; // raw html
}
function openCard(kind, fromEl) { hideCoach();
  const c = $('card');
  c.innerHTML = `<button class="x" aria-label="Close" data-close>${IC.x}</button>${cardHtml(kind)}`;
  c.style.top = 'auto'; c.style.bottom = `${S.view === 'workout' ? 120 : 222}px`;
  const low = !!fromEl && fromEl.classList.contains('tab'); if (low) c.style.bottom = '96px'; app.classList.toggle('card-low', low && S.view === 'today');
  c.classList.add('on'); $('veil').classList.add('on'); $('veil').classList.toggle('strong', S.view === 'workout'); cardOpen = kind;
  morphIn(c, fromEl);
  c.querySelectorAll('.bars i').forEach((b, i) => b.animate([{ transform: 'scaleY(.05)' }, { transform: 'scaleY(1)' }], { duration: SP.soft.d, easing: SP.soft.e, delay: 120 + i * 40, fill: 'both' }));
  const p = c.querySelector('.draw'); if (p) p.animate([{ strokeDasharray: '0 1' }, { strokeDasharray: '1 0' }], { duration: 900, easing: 'cubic-bezier(.3,.7,.2,1)', delay: 150, fill: 'both' });
}
function closeCard() {
  if (!cardOpen) return; const c = $('card'); cardOpen = null; c.classList.remove('typing'); app.classList.remove('card-low'); $('veil').classList.remove('on'); c.classList.remove('on');
  morphOut(c); const f = c._onclose; c._onclose = null; if (f) setTimeout(f, 60);
  if (S.view === 'today') setTab('today');
}
$('veil').addEventListener('click', () => { if (holding) return; closeCard(); closeSheet(); });
// typing a weigh-in: the card glides up above the keyboard (measured, then a transform: no layout animation)
function glideCard(up) { const c = $('card'), a = rel(c).y; c.classList.toggle('typing', up); const d = a - rel(c).y;
  if (d) c.animate([{ transform: `translate3d(0,${d}px,0)` }, { transform: 'none' }], { duration: SP.soft.d, easing: SP.soft.e }); }
$('card').addEventListener('focusin', (e) => { if (e.target.id === 'wVal') { glideCard(true); e.target.select(); } });
$('card').addEventListener('focusout', (e) => { if (e.target.id === 'wVal' && cardOpen) glideCard(false); });
$('card').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'wVal') { e.preventDefault(); saveWeight($('card').querySelector('[data-wsave]')); } });

$('card').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return closeCard();
  const add = e.target.closest('[data-add]'); if (add) return addFood(add.dataset.add, add);
  if (e.target.closest('[data-coach]')) return toCoach(e.target.closest('[data-coach]'));
  const w = e.target.closest('[data-w]');
  if (w) { const v = $('wVal'), cur = typedKg() ?? TL.weight?.kg; if (cur == null) return v.focus(); v.value = nf(Math.max(20, Math.min(400, Math.round((cur + +w.dataset.w * .1) * 10) / 10))); vib(4); return; }
  if (e.target.closest('[data-wsave]')) return saveWeight(e.target.closest('[data-wsave]'));
  const rt = e.target.closest('[data-rt]');
  if (rt) { const r = R.find((x) => x.id === rt.dataset.rt); if (r) { closeCard(); setTimeout(() => startWorkout(r), 200); } return; }
  const act = e.target.closest('[data-act]');
  if (act) { const a = act.dataset.act; if (a === 'next') { closeCard(); nextLift(); } }
});

/* quick foods: real numbers per portion (skyr: 11 g protein and 63 kcal per 100 g; an egg: about 55 g eaten) */
const QUICK = { skyr: { p: 22, k: 126, c: 8, f: .4 }, eggs: { p: 13.8, k: 157, c: .8, f: 10.5 } };
function addFood(key, fromEl) {
  const q = QUICK[key], name = T(key), id = newId('f');
  SAVER.addFood({ id, name, ...q }); refresh(); renderToday();
  if (cardOpen === 'food') {
    const p = TL.protein; $('foodS').textContent = T('foodS', p.g, p.target); $('foodK').textContent = T('kcal', thou(p.kcal), p.kcalTarget ? thou(p.kcalTarget) : null); $('foodP').textContent = `${p.g} g`;
    if (p.target) { const C = 2 * Math.PI * 34, arc = $('protArc'), from = getComputedStyle(arc).strokeDashoffset; arc.style.strokeDashoffset = C * (1 - Math.min(1, p.g / p.target));
      arc.animate([{ strokeDashoffset: from }, { strokeDashoffset: arc.style.strokeDashoffset }], { duration: SP.soft.d, easing: SP.soft.e }); }
    $('meals').querySelector('.empty')?.remove();
    const m = document.createElement('p'); m.className = 'meal'; m.innerHTML = `${esc(name)}<span>${Math.round(q.p)} g</span>`; $('meals').appendChild(m); anim(m, [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop' });
  }
  if (fromEl) floatChip(`${IC.up}+${Math.round(q.p)} g`, fromEl);
  vib(8);
  toast(T('loggedFood', name), () => { SAVER.removeFood(id); refresh(); renderToday(); if (cardOpen === 'food') closeCard(); });
}
/** the weigh-in field, read with a comma or a point; null when it is not a believable weight */
function typedKg() { const v = parseFloat(String($('wVal')?.value ?? '').replace(',', '.')); return v >= 20 && v <= 400 ? Math.round(v * 10) / 10 : null; }
function saveWeight(fromEl) {
  const kg = typedKg(), id = newId('w');
  if (kg == null) { const f = $('wVal'); f.focus(); f.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 260 }); return; }
  $('wVal').blur();
  SAVER.addWeight(id, kg); refresh(); renderToday(); closeCard(); vib(8);
  floatChip(T('weighed', nf(kg)), fromEl || $('day'));
  toast(T('weighed', nf(kg)), () => { SAVER.removeWeight(id); refresh(); renderToday(); });
}

/* ---------------- toast with Undo (every action can be taken back) ---------------- */
let toastT = 0, toastUndo = null;
function toast(text, undo) {
  const el = $('toast'); clearTimeout(toastT); $('toastTx').textContent = text; toastUndo = undo; $('toastUndo').style.display = undo ? '' : 'none';
  el.classList.add('on'); el.style.bottom = S.view === 'workout' ? '110px' : '100px'; el._a?.cancel();
  el._a = anim(el, [{ opacity: 0, transform: 'translate3d(-50%,16px,0) scale(.9)' }, { opacity: 1, transform: 'translate3d(-50%,0,0)' }], { s: 'pop' });
  toastT = setTimeout(hideToast, 4200);
}
function hideToast() { const el = $('toast'); if (!el.classList.contains('on')) return; el.classList.remove('on'); el._a?.cancel();
  el._a = el.animate([{ opacity: 1, transform: 'translate3d(-50%,0,0)' }, { opacity: 0, transform: 'translate3d(-50%,12px,0) scale(.96)' }], { duration: 200, easing: 'ease-in', fill: 'both' }); }
$('toastUndo').addEventListener('click', () => { const u = toastUndo; toastUndo = null; hideToast(); if (u) { u(); vib(6); } });

/* ---------------- sky sheet: drag the sun through the day ---------------- */
let sheetOpen = false;
function drawArc() {
  const st = sunTimes(new Date(sky.t)), svg = $('arc'), pts = [];
  for (let m = 0; m <= 1440; m += 15) pts.push([m, sunAlt(new Date(st.start + m * 60000))]);
  const mx = Math.max(...pts.map((p) => p[1])), mn = Math.min(...pts.map((p) => p[1]));
  const X = (m) => 10 + m / 1440 * 320, hz = 18 + mx / (mx - mn) * 88, Y = (a) => hz - a / (mx - mn) * 88;
  const above = pts.filter((p) => p[1] >= -0.833), path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' ');
  const m = (sky.t - st.start) / 60000, a = sunAlt(new Date(sky.t));
  svg.innerHTML = `<line class="hz" x1="0" x2="340" y1="${hz}" y2="${hz}"/><path class="under" d="${path(pts)}"/>${above.length ? `<path class="curve" d="${path(above)}"/>` : ''}
    ${st.rise ? `<text x="${X((st.rise - st.start) / 60000)}" y="${hz + 20}" text-anchor="middle">${hm(st.rise)}</text>` : ''}
    ${st.set ? `<text x="${X((st.set - st.start) / 60000)}" y="${hz + 20}" text-anchor="middle">${hm(st.set)}</text>` : ''}
    <circle class="halo" cx="${X(m)}" cy="${Y(a)}" r="16"/><circle class="sun" cx="${X(m)}" cy="${Y(a)}" r="8"/>
    <text x="${Math.min(316, Math.max(24, X(m)))}" y="${Math.max(12, Y(a) - 22)}" text-anchor="middle" style="fill:var(--ink);font-weight:700">${hm(new Date(sky.t))}</text>`;
  svg._st = st;
  const wx = sky.wx || wxClass(W.code);
  $('skyNow').innerHTML = `${(wx === 'clear' ? (a < -2 ? IC.moon : IC.clear) : IC[wx === 'cloudy' ? 'cloudy' : wx])}<span><b>${sky.live ? T('live') : T('preview')}: ${T(wx === 'cloudy' ? 'cloudy' : wx)}${W.temp === null ? '' : `, ${W.temp}°`}</b><br>${T('sunrise')} ${st.rise ? hm(st.rise) : '–'} · ${T('sunset')} ${st.set ? hm(st.set) : '–'}</span>`;
  $('skySrc').textContent = W.ok ? T('srcLive') : T('srcOff');
  $('backLive').style.visibility = sky.live ? 'hidden' : 'visible';
  const sel = sky.season === 7 ? 'summer' : (sky.wx || 'live');
  $('wxrow').innerHTML = ['live', 'clear', 'rain', 'snow', 'fog', 'cloudy', 'summer'].map((k) => `<button data-wx="${k}" class="${k === sel ? 'sel' : ''}">${IC[k]}${T(k)}</button>`).join('');
}
function openSheet() { hideCoach();
  sheetOpen = true; drawArc(); $('veil').classList.add('on'); $('veil').classList.remove('strong'); const el = $('sheet'); el._a?.cancel();
  el._a = anim(el, [{ transform: 'translate3d(0,105%,0)' }, { transform: 'translate3d(0,0,0)' }], { s: 'soft' });
}
function closeSheet(v = 0) {
  if (!sheetOpen) return; sheetOpen = false; $('veil').classList.remove('on'); const el = $('sheet');
  const from = getComputedStyle(el).transform; el._a?.cancel(); el.style.transform = '';
  el._a = el.animate([{ transform: from }, { transform: 'translate3d(0,105%,0)' }], { duration: Math.max(200, 380 - v * 80), easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'both' });
}
$('skychip').addEventListener('click', openSheet);
(() => { const el = $('sheet'); let y0 = null, last = 0, lt = 0, vy = 0;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button, .arc, .wxrow')) return; y0 = e.clientY; last = y0; lt = e.timeStamp; el.setPointerCapture(e.pointerId); const m0 = new DOMMatrix(getComputedStyle(el).transform).m42; el._a?.cancel(); el._m0 = m0; el.style.transform = `translate3d(0,${m0}px,0)`; });
  el.addEventListener('pointermove', (e) => { if (y0 == null) return; const dy = (e.clientY - y0) / scaleOf();
    vy = (e.clientY - last) / Math.max(1, e.timeStamp - lt); last = e.clientY; lt = e.timeStamp; const d = el._m0 + dy; el.style.transform = `translate3d(0,${d > 0 ? d : d * .2}px,0)`; });
  const up = () => { if (y0 == null) return; y0 = null; const m = new DOMMatrix(getComputedStyle(el).transform).m42;
    if (m > 90 || vy > .5) closeSheet(vy * 3); else { const from = `translate3d(0,${m}px,0)`; el.style.transform = ''; el._a = anim(el, [{ transform: from }, { transform: 'translate3d(0,0,0)' }], { s: 'pop' }); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
})();
(() => { const svg = $('arc'); let on = false, raf = 0;
  const at = (e) => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 340; const m = Math.max(0, Math.min(1439, (x - 10) / 320 * 1440));
    const st = svg._st || sunTimes(new Date()); sky.live = false; sky.t = st.start + m * 60000;
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { applySky(); drawArc(); }); };
  svg.addEventListener('pointerdown', (e) => { on = true; svg.setPointerCapture(e.pointerId); at(e); });
  svg.addEventListener('pointermove', (e) => { if (on) at(e); });
  svg.addEventListener('pointerup', () => { on = false; }); svg.addEventListener('pointercancel', () => { on = false; });
})();
$('wxrow').addEventListener('click', (e) => { const b = e.target.closest('[data-wx]'); if (!b) return; const k = b.dataset.wx;
  if (k === 'live') { sky.live = true; sky.t = Date.now(); sky.wx = null; sky.season = null; }
  else if (k === 'summer') { sky.live = false; sky.season = 7; sky.wx = 'clear'; sky.t = Math.max(sky.t, sunTimes(new Date(sky.t)).start + 13 * 3600000); }
  else { sky.live = false; sky.wx = k; sky.season = null; }
  applySky(); drawArc(); });
$('backLive').addEventListener('click', () => { sky.live = true; sky.t = Date.now(); sky.wx = null; sky.season = null; applySky(); drawArc(); });

/* ---------------- the Coach: its own page, the real brain (coach.html) ---------------- */
function toCoach(fromEl) {
  hideCoach(); vib(6);
  const go = () => { location.href = './coach.html'; };
  if (REDUCED || !fromEl) return go();
  const r = rel(fromEl), blob = document.createElement('div'); blob.className = 'toCoach frost'; app.appendChild(blob);
  blob.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  const sx = 384 / r.w, sy = H() / r.h;
  blob.animate([{ transform: 'none', borderRadius: `${Math.min(r.w, r.h) / 2}px` }, { transform: `translate3d(${-r.x - r.w / 2 + 192}px,${-r.y - r.h / 2 + H() / 2}px,0) scale(${sx},${sy})`, borderRadius: '0px' }],
    { duration: 380, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).onfinish = go;
}
$('coachBtn').addEventListener('click', (e) => toCoach(e.currentTarget));

/* ======================= WORKOUT ======================= */
const lift = () => S.plan.lifts[S.li];
function liftName(l = lift()) { return l ? l.name[lang] : ''; }
function elapsed() { const m = Math.max(0, Math.floor((Date.now() - S.t0) / 60000)); return `${m} min`; }
const fmtT = (s) => `${Math.floor(s / 60)}${lang === 'da' ? '.' : ':'}${String(Math.floor(s % 60)).padStart(2, '0')}`;
const H = () => parseFloat(app.style.getPropertyValue('--H')) || 800;

/* the dusk is painted once into a canvas with a little noise, so the smooth sky never shows bands */
function paintDusk() {
  const c = $('wSky'), w = 384 * 2, h = Math.round(H() * 2); c.width = w; c.height = h; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#0f1330'); gr.addColorStop(.38, '#252a58'); gr.addColorStop(.66, '#4b4478'); gr.addColorStop(.86, '#a2708a'); gr.addColorStop(1, '#e7a48c');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w * .62, h * .98, 10, w * .62, h * .98, w * .95);
  glow.addColorStop(0, 'rgba(255,200,160,.55)'); glow.addColorStop(1, 'rgba(255,200,160,0)'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
  let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) { const y = rnd() * h * .36; g.fillStyle = `rgba(255,255,255,${(.15 + rnd() * .5) * (1 - y / (h * .4))})`; g.beginPath(); g.arc(rnd() * w, y, .8 + rnd() * 1.4, 0, 7); g.fill(); }
  dither(g, w, h, 3);
  const m = $('mistC'); m.width = 384; m.height = 300; const k = m.getContext('2d');
  const mg = k.createLinearGradient(0, 0, 0, 300);
  mg.addColorStop(0, 'rgba(232,226,255,0)'); mg.addColorStop(.12, 'rgba(232,226,255,.32)'); mg.addColorStop(.5, 'rgba(232,226,255,.42)'); mg.addColorStop(1, 'rgba(250,236,240,.5)');
  k.fillStyle = mg; k.fillRect(0, 0, 384, 300); dither(k, 384, 300, 2.5);
}
function dither(g, w, h, amp) {
  const d = g.getImageData(0, 0, w, h), a = d.data; let r = 7;
  for (let i = 0; i < a.length; i += 4) { r = (r * 1103515245 + 12345) & 0x7fffffff; const n = ((r >> 8) % 1000 / 1000 - .5) * amp;
    a[i] += n; a[i + 1] += n; a[i + 2] += n; }
  g.putImageData(d, 0, 0);
}

/* peaks: a mountain shape with a lit face and a shadow face, drawn once per peak and raised with transform */
function peakPath(w, h, seed) {
  let r = seed * 9301 + 49297; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const L = [], Rr = [], top = [w / 2, 4];
  const side = (x0, y0, x1, y1, out) => { const n = 7; for (let i = 1; i < n; i++) { const t = i / n, j = (rnd() - .5) * h * .06 * Math.sin(t * Math.PI);
    out.push([x0 + (x1 - x0) * t + j * .6, y0 + (y1 - y0) * t + j]); } };
  side(0, h, top[0], top[1], L); side(top[0], top[1], w, h, Rr);
  const pts = [[0, h], ...L, top, ...Rr, [w, h]];
  const spine = [top, [w * (.5 + (rnd() - .5) * .08), h * .45], [w * (.56 + rnd() * .06), h]];
  return { outline: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + 'Z',
    lit: [[0, h], ...L, top, ...spine.slice(1)].map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + 'Z',
    ridge: [[0, h], ...L, top].map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') };
}
const PK_MAX = 270;
/** a lift keeps one scale for the whole session (set when it starts), so a record never shrinks the peaks after it.
    Bodyweight lifts (no kg) are scaled by reps. */
const load = (kg, reps) => (kg > 0 ? e1(kg, reps) : reps);
function scaleOfLift(l) {
  if (l._sc) return l._sc;
  const vals = l.sets.flatMap((s) => [load(s.kg, s.reps), s.last ? load(s.last.kg, s.last.reps) : 0]).filter((v) => v > 0);
  if (l.best) vals.push(load(l.best.kg, l.best.reps));
  const top = Math.max(1, ...vals) * 1.08, low = Math.min(...vals, top) * .78;
  return (l._sc = { top, low: Math.min(low, top * .7) });
}
function peakH(kg, reps, l = lift()) { const { top, low } = scaleOfLift(l);
  return Math.max(70, Math.min(PK_MAX, 70 + (load(kg, reps) - low) / ((top - low) || 1) * (PK_MAX - 70))); }
function peakX(i, n) { const span = 344, w = Math.min(190, span / n * 1.9); return { cx: 20 + span * (i + .5) / n, w }; }
function makePeak(kind, i, n, h, seed) {
  const { cx, w } = peakX(i, n), hh = kind === 'tgt' ? PK_MAX : h, p = peakPath(w, hh, seed);
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${hh}`); s.setAttribute('class', `pk ${kind}`); s.dataset.si = i; s.style.left = `${cx - w / 2}px`; s.style.width = `${w}px`; s.style.height = `${hh}px`;
  if (kind === 'last') s.innerHTML = `<path d="${p.outline}" fill="none" stroke="rgba(236,232,255,.62)" stroke-width="1.7" stroke-dasharray="3 5" vector-effect="non-scaling-stroke"/>`;
  else if (kind === 'tgt') s.innerHTML = `<path d="${p.outline}" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.9)" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  else s.innerHTML = `<defs><linearGradient id="g${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4c88"/><stop offset="1" stop-color="#2a2c5c"/></linearGradient>
      <linearGradient id="d${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2d5e"/><stop offset="1" stop-color="#1b1d44"/></linearGradient></defs>
      <path d="${p.outline}" fill="url(#d${seed})"/><path d="${p.lit}" fill="url(#g${seed})"/>
      <path d="${p.ridge}" fill="none" stroke="rgba(255,206,180,.75)" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  return s;
}
function drawFar() {
  let r = 3; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280); let d = 'M0 150 L0 92', x = 0;
  while (x < 384) { x += 14 + rnd() * 22; d += ` L${x.toFixed(0)} ${(40 + rnd() * 70).toFixed(0)}`; }
  $('far').innerHTML = `<defs><linearGradient id="farg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3770" stop-opacity=".75"/><stop offset="1" stop-color="#6a5486" stop-opacity=".35"/></linearGradient></defs><path d="${d} L384 150 Z" fill="url(#farg)"/>`;
}
function renderRidge() {
  const l = lift(), n = l.sets.length, box = $('peaks'); box.innerHTML = '';
  l.sets.forEach((s, i) => { if (s.last) box.appendChild(makePeak('last', i, n, peakH(s.last.kg, s.last.reps), 100 + S.li * 10 + i)); });
  S.logs[S.li].forEach((lg, i) => { if (lg) box.appendChild(makePeak('mine', i, n, peakH(lg[0], lg[1]), S.li * 10 + i)); });
  const tg = makePeak('tgt', S.si, n, 0, 50 + S.li * 10 + S.si); tg.id = 'tgt'; box.appendChild(tg); placeTarget(true);
  S.flags.filter((f) => f.li === S.li).forEach((f) => plantFlag(f.si, true));
}
function placeTarget(instant) {
  const tg = $('tgt'); if (!tg) return; const on = !S.rest && !S.logs[S.li][S.si];
  const { cx, w } = peakX(Math.min(S.si, lift().sets.length - 1), lift().sets.length); tg.style.left = `${cx - w / 2}px`;
  const sc = peakH(S.kg, S.reps) / PK_MAX;
  if (instant) { tg.style.transition = 'none'; tg.style.transform = `scaleY(${sc})`; tg.offsetWidth; tg.style.transition = ''; } else tg.style.transform = `scaleY(${sc})`;
  tg.style.opacity = on ? 1 : 0;
}
function plantFlag(si, instant) {
  const l = lift(), lg = S.logs[S.li][si]; if (!lg) return; const { cx } = peakX(si, l.sets.length), h = peakH(lg[0], lg[1]);
  const f = document.createElement('div'); f.className = 'w-flag'; f.style.left = `${cx - 2}px`; f.style.bottom = `${h - 6}px`;
  f.innerHTML = '<svg viewBox="0 0 30 40" width="30" height="40"><path d="M2 40V2" stroke="#fff" stroke-width="2"/><path d="M3 3h22l-6 7 6 7H3z" fill="#ffd58a"/></svg>';
  $('peaks').appendChild(f); if (!instant) anim(f, [{ transform: 'scaleY(0) rotate(-12deg)' }, { transform: 'none' }], { s: 'pop' });
  return f;
}

/* the bar shows exactly what to load (barbell lifts only); plates slide on and off from the sleeve */
const PLATES = [[25, 50, 16, '#c9545e'], [20, 46, 15, '#4f6fc0'], [15, 40, 13, '#d4ae4c'], [10, 34, 12, '#5a9a6e'], [5, 26, 9, '#e9e6f2'], [2.5, 21, 7, '#2f3048'], [1.25, 17, 6, '#b9bccb']];
function platesFor(kg, bar = 20) { let r = Math.max(0, (kg - bar) / 2); const out = []; for (const p of PLATES) while (r >= p[0] - 1e-6) { out.push(p); r -= p[0]; } return out; }
function renderBar(kg, label, instant) {
  const bar = $('bar'); bar.hidden = !lift().barbell; if (bar.hidden) return;
  const want = platesFor(kg);
  ['plL', 'plR'].forEach((id, side) => { const box = $(id), have = [...box.children].filter((c) => !c._out);
    let k = 0; while (k < have.length && k < want.length && have[k]._w === want[k][0]) k++;
    have.slice(k).forEach((el, j) => { el._out = true; if (instant) return el.remove();
      el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate3d(${side ? 46 : -46}px,-12px,0) rotate(${side ? 7 : -7}deg)`, opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.5,0,.8,.5)', delay: (have.length - k - j - 1) * 30, fill: 'forwards' }).onfinish = () => el.remove(); });
    want.slice(k).forEach((p, j) => { const el = document.createElement('i'); el.className = 'plate'; el._w = p[0];
      el.style.cssText = `width:${p[2]}px;height:${p[1]}px;background:${p[3]}`; box.appendChild(el);
      if (!instant) anim(el, [{ transform: `translate3d(${side ? 70 : -70}px,-16px,0) rotate(${side ? -6 : 6}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { s: 'pop', delay: 120 + j * 55, fill: 'backwards' }); });
  });
  const s = want.map((p) => nf(p[0])).join(' + '); $('barLab').textContent = label ? label(s) : T('load', s);
}

/* the race against the last time this session was done: your dot moves by sets done, the ghost by its real set times */
const totalSets = () => S.plan.lifts.reduce((t, l) => t + l.sets.length, 0);
function setsDone() { return S.logs.reduce((t, l) => t + l.filter(Boolean).length, 0); }
// both clocks start at the first working set, so the warm-up and the walk to the rack never count
const ghost = () => { const l = S.plan.last; if (!l || l.setEnds.length < 2) return null; const z = l.setEnds[0]; return { ends: l.setEnds.map((t) => t - z), total: l.totalSec - z }; };
const sinceFirst = (t = Date.now()) => (S.times.length ? (t - S.times[0]) / 1000 : 0);
/** seconds ahead (+) or behind (-): when you reached your last set against when last time reached it; and once last time's
 *  next set is due and yours isn't logged, the wait counts against you */
function raceGap() {
  const g = ghost(), n = S.times.length; if (!g || !n) return 0;
  const k = Math.min(n, g.ends.length), gap = g.ends[k - 1] - sinceFirst(S.times[k - 1]);
  return n < g.ends.length ? Math.min(gap, g.ends[n] - sinceFirst()) : gap;
}
function renderRace() {
  const g = ghost(); $('race').hidden = !g; if (!g) return;
  $('vsLast').textContent = T('vs', whenLabel(S.plan.last.day));
  const n = setsDone(), f = n / totalSets(), lane = $('rYou').parentElement, w = lane.offsetWidth || 200;
  $('rFill').style.transform = `scaleX(${f})`; $('rYou').style.transform = `translate3d(${f * w}px,0,0)`;
  const gh = $('rGh'); if (!gh._a || gh._w !== w || gh._d !== g.total) { gh._a?.cancel(); gh._w = w; gh._d = g.total; gh._a = gh.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${w}px,0,0)` }], { duration: g.total * 1000, easing: 'linear', fill: 'both' }); }
  gh._a.currentTime = Math.min(g.total * 1000, sinceFirst() * 1000); if (S.times.length) gh._a.play(); else gh._a.pause();
  const gap = raceGap(), b = $('rGap');
  b.className = n ? (gap > 2 ? 'ahead' : gap < -2 ? 'behind' : '') : '';
  b.textContent = !n || Math.abs(gap) <= 2 ? T('level') : gap > 0 ? T('ahead', fmtGap(gap)) : T('behind', fmtGap(-gap));
}
const fmtGap = (s) => s >= 60 ? fmtT(Math.round(s)) : `${Math.round(s)} s`;

/* what the Coach says before a set: only what the numbers show */
function coachSetLine() {
  const l = lift(), set = l.sets[S.si], w = STR[lang].w, last = S.si === l.sets.length - 1;
  if (l.best && S.kg > 0 && e1(S.kg, S.reps) > e1(l.best.kg, l.best.reps) + .01) return w.bestIf;
  if (l.progressed && S.si === 0) return w.progressed(nf(set.kg), l.repMax);
  if (last && l.best && S.kg > 0 && e1(S.kg, S.reps + 1) > e1(l.best.kg, l.best.reps) + .01) return w.more;
  if (!set.last) return S.si === 0 && !l.best ? w.first : null;
  if (set.kg > set.last.kg) return w.up(nf(set.kg - set.last.kg));
  return w.last(nf(set.last.kg), set.last.reps);
}
function renderWorkout(instant) {
  const l = lift(), set = l.sets[S.si] || l.sets.at(-1);
  $('seg').style.gridTemplateColumns = `repeat(${S.plan.lifts.length},1fr)`;
  $('seg').innerHTML = S.plan.lifts.map((p, i) => `<i style="--p:${i < S.li ? 1 : i === S.li ? (S.logs[i].filter(Boolean).length / p.sets.length).toFixed(3) : 0}"></i>`).join('');
  $('liftName').textContent = liftName(); $('liftSub').textContent = T('setOf', Math.min(S.si + 1, l.sets.length), l.sets.length, elapsed());
  roll($('kg'), nf(S.kg), instant); roll($('reps'), String(S.reps), instant);
  const parts = [set.last ? T('lastSet', nf(set.last.kg), set.last.reps) : T('firstSet')];
  if (l.best) parts.push(T('best', nf(l.best.kg), l.best.reps));
  $('tue').textContent = parts.join(' · '); $('tue').parentElement.classList.toggle('nolast', !set.last);
  if (!S.rest) { $('logTx').textContent = T('logSet', S.si + 1); $('logSm').textContent = `${nf(S.kg)} × ${S.reps}`; renderBar(S.kg, null, instant); }
  renderRace();
}
function loadSet() { const s = lift().sets[S.si]; if (s) { S.kg = s.kg; S.reps = s.reps; } }

/* the screen as the engine stores it (store.ts) */
function snap() {
  return { name: S.plan.name, routineId: S.plan.routineId, lifts: S.plan.lifts.map((l, li) => ({ exerciseId: l.exerciseId, restSec: l.restSec,
    sets: l.sets.map((s, si) => { const lg = S.logs[li]?.[si]; if (lg) return { kg: lg[0], reps: lg[1], done: true };
      if (li === S.li && si === S.si) return { kg: S.kg, reps: S.reps, done: false }; return { kg: s.kg, reps: s.reps, done: false }; }) })) };
}
function save(label) { if (SAVER && S.active) SAVER.sync(snap(), label); }

function startWorkout(routine) {
  if (!E) return;
  if (!S.active) {
    refresh();
    const plan = routine ? planFromRoutine(routine) : S.plan;
    if (!plan || !plan.lifts.length) return openCard('train', $('start'));
    S.plan = plan; S.active = true; S.finished = null; S.li = 0; S.si = 0; S.logs = plan.lifts.map(() => []); S.t0 = Date.now(); S.times = []; S.bests = 0; S.volume = 0; S.flags = []; S.rest = null; loadSet();
    freshFaces();
    SAVER.begin(snap(), S.t0);
    enterWorkout(true);
  } else enterWorkout(false);
}
const planFromRoutine = (r) => { refresh(); return planFor(R, r, TZ); };
// a new workout opens on the set face, with nothing left over from the last one (its hold to finish, a hidden mic, a rest)
function freshFaces() {
  $('log').classList.remove('hold'); $('mic').hidden = false; $('plus30').hidden = true;
  $('faceRest').classList.add('off'); $('faceSet').classList.remove('off');
  [$('mist'), $('logFill')].forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
}
function enterWorkout(fresh) {
  hideCoach(); closeCard(); S.view = 'workout'; app.classList.add('in-work'); applySky();
  const td = $('today'), wk = $('wk');
  wk.hidden = false; renderWorkout(true); renderRidge();
  wallImg('sunlit'); // ready for a record
  // step out of the sky: the picture pushes in, the dusk slides up over it, and the ridge rises
  anim($('zoom'), [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }], { s: 'soft' });
  anim(td, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,-24px,0) scale(.98)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)' }).onfinish = () => { td.hidden = true; };
  ['dock', 'coachBtn'].forEach((id) => { $(id).style.pointerEvents = 'none'; anim($(id), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,30px,0)' }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)' }); });
  anim(wk, [{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], { s: 'soft' });
  [...$('peaks').children].forEach((p, i) => anim(p, [{ transform: `${p.style.transform || ''} translate3d(0,100%,0)` }, { transform: p.style.transform || 'none' }], { s: 'rise', delay: 260 + i * 60, fill: 'backwards' }));
  [...wk.querySelectorAll('.w-name, .w-race, #faceSet, .w-bar, .w-foot')].forEach((el, i) => anim(el, [{ opacity: 0, transform: 'translate3d(0,28px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 200 + i * 45, fill: 'backwards' }));
  if (S.rest) resumeRestFace(); else if (S.li >= S.plan.lifts.length - 1 && S.logs[S.li].filter(Boolean).length === lift().sets.length) liftDone();
  else if (fresh) setTimeout(() => { const t = coachSetLine(); if (t && S.view === 'workout') wpop(t, $('kg')); }, 900);
}
function goToday() {
  S.view = 'today'; app.classList.remove('in-work'); applySky(); renderToday(true); closeWpop(); closeCard();
  const td = $('today'), wk = $('wk'); td.hidden = false;
  anim($('zoom'), [{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { s: 'soft' });
  anim(wk, [{ transform: 'none' }, { transform: 'translate3d(0,100%,0)' }], { duration: 360, easing: 'cubic-bezier(.5,0,.75,0)' }).onfinish = function () { wk.hidden = true; this.cancel(); };
  td.getAnimations().forEach((x) => x.cancel());
  anim(td, [{ opacity: 0, transform: 'translate3d(0,-20px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 160, fill: 'backwards' });
  ['dock', 'coachBtn'].forEach((id, i) => { const el = $(id); el.style.pointerEvents = ''; el.getAnimations().forEach((x) => x.cancel());
    anim(el, [{ opacity: 0, transform: 'translate3d(0,30px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 200 + i * 40, fill: 'backwards' }); });
  setTab('today');
}
$('start').addEventListener('click', () => {
  const go = $('start').dataset.go;
  if (go === 'bring') return bringAven($('start'));
  if (go === 'pick') return openCard('train', $('start'));
  if (go === 'weigh') return openCard('weight', $('start'));
  startWorkout();
});
$('minimise').addEventListener('click', goToday);
document.querySelectorAll('.pm').forEach((b) => b.addEventListener('click', () => {
  if (S.rest || S.busy) return; const [k, d] = b.dataset.d.split(':'); const l = lift();
  if (k === 'kg') S.kg = Math.max(l.min, Math.round((S.kg + +d * l.step) * 100) / 100); else S.reps = Math.max(1, Math.min(50, S.reps + +d));
  renderWorkout(); placeTarget(); vib(4); savePlanned();
}));
/* a changed weight or rep count is saved a moment after the last tap, so the plan survives a closed app */
let planT = 0;
function savePlanned() { clearTimeout(planT); planT = setTimeout(() => save('Set changed'), 700); }

/* workout pop-up: grows out of what caused it, sits under the bar, folds back */
let wpopEl = null, wpopT = 0;
function wpop(html, fromEl, opts = {}) {
  closeWpop(true); const el = document.createElement('div'); el.className = 'wpop';
  el.innerHTML = `<i class="dot"></i><p>${html}${opts.acts ? `<span class="acts">${opts.acts}</span>` : ''}</p>${opts.extra || ''}`;
  const anchor = lift().barbell ? $('bar') : $('faceSet');
  el.style.top = `${opts.top ?? (rel(anchor).y + rel(anchor).h + (lift().barbell ? 40 : 6))}px`; app.appendChild(el); wpopEl = el; morphIn(el, fromEl);
  clearTimeout(wpopT); if (!opts.stay) wpopT = setTimeout(() => closeWpop(), opts.d || 4200);
  return el;
}
function closeWpop(now) { clearTimeout(wpopT); if (rec) { rec.onresult = rec.onerror = rec.onend = null; try { rec.abort(); } catch (e) { /* already stopped */ } rec = null; } const el = wpopEl; if (!el) return; wpopEl = null; if (now) return el.remove(); morphOut(el, () => el.remove()); }
document.addEventListener('pointerdown', (e) => { if (wpopEl && !e.target.closest('.wpop, #mic')) closeWpop(); }, true);

/* one tap logs the set: the numbers fly into a new peak that rises over last time's */
$('log').addEventListener('click', () => {
  if (holding) return;
  if ($('log').classList.contains('hold')) { if (S.li < S.plan.lifts.length - 1 && !cardOpen) liftDone(); return; }
  if (S.rest) return endRest();
  logSet(S.kg, S.reps);
});
function logSet(kg, reps, note) {
  if (S.busy || !S.active) return; const l = lift();
  if (S.logs[S.li][S.si]) return;
  S.busy = true; S.kg = kg; S.reps = reps; closeWpop(true); clearTimeout(planT);
  const set = l.sets[S.si]; S.logs[S.li][S.si] = [kg, reps]; S.volume += kg * reps; S.times.push(Date.now()); vib(12);
  save(`Set ${S.si + 1}`);
  const isBest = !!l.best && kg > 0 && e1(kg, reps) > e1(l.best.kg, l.best.reps) + .01;
  const { cx } = peakX(S.si, l.sets.length), h = peakH(kg, reps), ridgeTop = rel($('ridge')).y + 330;
  // the numbers you lifted fly down to the summit
  const big = $('bigRow'), br = rel(big), fly = big.cloneNode(true); fly.removeAttribute('id'); fly.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  fly.style.cssText = `position:absolute;left:${br.x}px;top:${br.y}px;width:${br.w}px;z-index:31;pointer-events:none;color:#fff`; app.appendChild(fly);
  const tx = cx - (br.x + br.w / 2), ty = (ridgeTop - h) - (br.y + br.h / 2);
  anim(fly, [{ transform: 'none', opacity: 1 }, { transform: 'translate3d(0,-12px,0) scale(1.05)', opacity: 1, offset: .22, easing: 'cubic-bezier(.5,0,.3,1)' }, { transform: `translate3d(${tx}px,${ty}px,0) scale(.16)`, opacity: .15 }], { duration: 600, easing: 'cubic-bezier(.3,.7,.3,1)' }).onfinish = () => fly.remove();
  placeTarget();
  setTimeout(() => {
    const pk = makePeak('mine', S.si, l.sets.length, h, S.li * 10 + S.si); $('peaks').insertBefore(pk, $('tgt'));
    anim(pk, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { s: 'rise' });
    renderRace(); const segs = $('seg').children; segs[S.li].style.setProperty('--p', (S.logs[S.li].filter(Boolean).length / l.sets.length).toFixed(3));
    const ref = set.last, diff = ref ? Math.round((kg - ref.kg) * 100) / 100 : 0;
    const chip = isBest ? `${IC.up}${T('newBest')}` : !ref ? T('logged') : l.assisted && diff ? (diff < 0 ? `${IC.up}${T('lessHelp', nf(-diff))}` : T('moreHelp', nf(diff))) : diff > 0 ? `${IC.up}${T('up', nf(diff))}` : diff < 0 ? T('down', nf(-diff)) : reps > ref.reps ? `${IC.up}${T('moreReps', reps - ref.reps)}` : reps < ref.reps ? T('fewer', ref.reps - reps) : T('same');
    const anchor = document.createElement('i'); anchor.style.cssText = `position:absolute;left:${cx - 10}px;bottom:${h}px;width:20px;height:20px`; $('peaks').appendChild(anchor);
    floatChip(chip, anchor, { cls: `wchip${isBest ? ' gold' : ''}`, dy: -4 }); setTimeout(() => anchor.remove(), 100);
    if (note) wpop(note, $('mic'));
  }, 380);
  const lastSet = S.si === l.sets.length - 1;
  if (isBest) { const ob = `${nf(l.best.kg)} × ${l.best.reps}`, prevK = l.best.kg; S.bests++; S.flags.push({ li: S.li, si: S.si, prev: l.best }); l.best = { kg, reps };
    setTimeout(() => { S.busy = false; record(kg, reps, ob, () => afterLog(lastSet), prevK); }, 1000); }
  else setTimeout(() => { S.busy = false; afterLog(lastSet); }, 560);
}
function afterLog(lastSet) {
  if (lastSet) return liftDone();
  startRest(FAST ? 12 : lift().restSec);
}
function undoLast() {
  const l = lift(); let si = S.si; if (S.rest) { clearTimeout(restT); S.rest = null; } else si = S.si - 1;
  const lg = S.logs[S.li][si]; if (si < 0 || !lg) return;
  S.logs[S.li][si] = undefined; S.volume -= lg[0] * lg[1]; S.si = si; S.kg = lg[0]; S.reps = lg[1]; S.times.pop();
  const fi = S.flags.findIndex((f) => f.li === S.li && f.si === si); if (fi >= 0) { l.best = S.flags[fi].prev; S.flags.splice(fi, 1); S.bests--; }
  save('Set taken back');
  restFaceOff(); renderWorkout(); renderRidge(); placeTarget(); wpop(T('undone'), $('undoSet'), { d: 2200 }); vib(6);
}
$('undoSet').addEventListener('click', undoLast);

/* rest: the weight becomes the countdown in the same place; mist fills the valley, breathes, and drains as time runs out.
   The rest's end is a clock time (Date.now), so a locked phone or a closed app still counts it right. */
let restT = 0;
const REST_KEY = 'a2:app.rest';
function startRest(sec) { S.rest = { end: Date.now() + sec * 1000, total: sec * 1000, warned: false }; lsSet(REST_KEY, JSON.stringify({ id: SAVER?.id, li: S.li, si: S.si, ...S.rest })); resumeRestFace(true); }
function resumeRestFace(fresh) {
  if (!S.rest) return; const l = lift(), nx = l.sets[S.si + 1];
  $('faceSet').classList.add('off'); $('faceRest').classList.remove('off'); placeTarget();
  $('restLab').textContent = T('restN', S.si + 2);
  $('logTx').textContent = T('skipRest'); $('mic').hidden = true; $('plus30').hidden = false;
  if (nx) renderBar(nx.kg, (s) => T('loadNext', nf(nx.kg), s), !fresh);
  const left = Math.max(0, S.rest.end - Date.now()), done = 1 - left / S.rest.total, mist = $('mist'), fill = $('logFill');
  [mist, fill].forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
  const fullY = 30; // the mist's highest level, px from the top of its box
  if (fresh) anim(mist, [{ transform: 'translate3d(0,100%,0)' }, { transform: `translate3d(0,${fullY}px,0)` }], { s: 'soft', fill: 'none' }).onfinish = () => drain();
  else drain();
  function drain() { if (!S.rest) return; const lt = Math.max(0, S.rest.end - Date.now()), dn = 1 - lt / S.rest.total;
    mist.getAnimations().forEach((x) => x.cancel());
    mist.animate([{ transform: `translate3d(0,${fullY + dn * (300 - fullY)}px,0)` }, { transform: 'translate3d(0,100%,0)' }], { duration: lt, easing: 'linear', fill: 'both' }); }
  fill.animate([{ transform: `scaleX(${1 - done})` }, { transform: 'scaleX(0)' }], { duration: left, easing: 'linear', fill: 'both' });
  tickRest(true);
}
function tickRest(first) {
  clearTimeout(restT); if (!S.rest) return;
  const left = Math.max(0, Math.ceil((S.rest.end - Date.now()) / 1000));
  roll($('clockBig'), fmtT(left), first); $('logSm').textContent = fmtT(left);
  if (left <= 0) return endRest();
  if (left === 10 && !S.rest.warned) { S.rest.warned = true; vib(6); if (S.view === 'workout') wpop(T('tenS'), $('clockBig'), { d: 2600 }); }
  restT = setTimeout(tickRest, ((S.rest.end - Date.now()) % 1000) || 1000);
}
function restFaceOff() {
  $('faceRest').classList.add('off'); $('faceSet').classList.remove('off'); $('mic').hidden = false; $('plus30').hidden = true;
  [$('mist'), $('logFill')].forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
  const m = $('mist'), y = new DOMMatrix(getComputedStyle(m).transform).m42;
  m.animate([{ transform: `translate3d(0,${y || 300}px,0)` }, { transform: 'translate3d(0,100%,0)' }], { duration: 420, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' });
  lsSet(REST_KEY, '');
}
function endRest() {
  clearTimeout(restT); if (!S.rest) return; S.rest = null; vib([18, 60, 18]);
  const clk = $('clockBig'); restFaceOff();
  S.si++; loadSet(); renderWorkout(); placeTarget();
  // the clock rolls into the next weight
  anim($('bigRow'), [{ transform: 'translate3d(0,-26px,0) scale(1.06)', opacity: 0 }, { transform: 'none', opacity: 1 }], { s: 'pop', fill: 'none' });
  const line = coachSetLine();
  if (S.view === 'workout') wpop(`<small>${T('go', S.si + 1)}</small>${line || ''}`, clk, { d: 3600 });
  else { renderToday(); showCoach(`${liftName()}: ${T('go', S.si + 1)}`, [[T('back'), 'start']]); }
}
$('plus30').addEventListener('click', () => { if (!S.rest) return; S.rest.end += 30000; S.rest.total += 30000; S.rest.warned = false; lsSet(REST_KEY, JSON.stringify({ id: SAVER?.id, li: S.li, si: S.si, ...S.rest })); resumeRestFace(); floatChip('+30 s', $('plus30'), { cls: 'wchip' }); vib(6); });

/* a lift is done: a card grows out of the button; finishing is a hold, so it can't happen by accident */
function liftDone() {
  const l = lift(), vol = S.logs[S.li].reduce((t, x) => t + (x ? x[0] * x[1] : 0), 0), more = S.li < S.plan.lifts.length - 1;
  openCard(`<h2>${esc(T('liftDone', liftName()))}</h2><p class="sub">${T('liftDoneTx', S.logs[S.li].filter(Boolean).length, thou(vol))}</p><div class="acts">${more ? `<button class="pill main" data-act="next">${esc(T('nextLift', S.plan.lifts[S.li + 1].name[lang]))}</button>` : ''}</div>`, $('log'));
  $('logTx').textContent = T('holdFinish'); $('logSm').textContent = ''; $('log').classList.add('hold'); $('mic').hidden = true;
}
let holding = false;
(() => { const b = $('log'), f = $('logFill'); let a = null;
  b.addEventListener('pointerdown', () => { if (!b.classList.contains('hold')) return; holding = true;
    if (a) { a.playbackRate = 1; } else { a = f.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 1100, easing: 'cubic-bezier(.3,0,.6,1)', fill: 'both' });
      a.onfinish = () => { if (a.playbackRate > 0) { a = null; b.classList.remove('hold'); vib([10, 40, 30]); finishWorkout(); } else a = null; setTimeout(() => { holding = false; }, 50); }; } vib(5); });
  const up = () => { if (!a || !holding) return; holding = false; a.playbackRate = -2.2; };
  b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
})();
function nextLift() {
  $('log').classList.remove('hold'); $('logFill').getAnimations().forEach((x) => x.cancel()); $('mic').hidden = false;
  const old = [...$('peaks').children];
  old.forEach((p, i) => p.animate([{ transform: p.style.transform || 'none', opacity: 1 }, { transform: `${p.style.transform || ''} translate3d(0,40%,0)`, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.5,0,.8,.4)', delay: i * 20, fill: 'forwards' }));
  setTimeout(() => {
    S.li++; S.si = 0; loadSet(); renderWorkout(); renderRidge();
    [...$('peaks').children].forEach((p, i) => anim(p, [{ transform: `${p.style.transform || ''} translate3d(0,100%,0)` }, { transform: p.style.transform || 'none' }], { s: 'rise', delay: i * 60, fill: 'backwards' }));
    anim(document.querySelector('.w-name'), [{ opacity: 0, transform: 'translate3d(40px,0,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', fill: 'backwards' });
    setTimeout(() => { const t = coachSetLine(); if (t) wpop(t, $('kg')); }, 500);
  }, 420);
}

/* a new best: the dusk falls away to the summit in full sun; the medal turns; Keep going plants a flag */
function record(kg, reps, prevBest, then, prevK) {
  const r = $('rec'); r.classList.add('on'); closeWpop(true);
  $('recImg').src = $('recBlur').src = './img/sunlit.jpg';
  roll($('medKg'), nf(kg), true); $('medSub').textContent = `kg × ${reps}`;
  $('recP').textContent = T('bestTx', liftName(), nf(kg), reps, prevBest);
  const gap = raceGap(), dk = Math.round((kg - prevK) * 100) / 100;
  $('recChips').innerHTML = `${dk > 0 ? `<span class="g">+${nf(dk)} kg</span>` : `<span class="g">+${reps} ${T('reps')}</span>`}<span>${T('estMax', Math.round(e1(kg, reps)))}</span>${gap > 2 && S.plan.last ? `<span>${T('ahead', fmtGap(gap))} · ${T('vs', whenLabel(S.plan.last.day))}</span>` : ''}`;
  anim($('recImg'), [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 2200, easing: 'cubic-bezier(.2,.7,.2,1)' });
  $('recBlur').animate([{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: 0 }], { duration: 1500, easing: 'ease-out', fill: 'both' });
  anim(r, [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
  $('recSweep').animate([{ opacity: 0, transform: 'translate3d(-55%,0,0)' }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: 'translate3d(55%,0,0)' }], { duration: 1600, delay: 700, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
  anim($('medal').parentElement, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 300 });
  $('medal').animate([{ transform: 'rotateY(-200deg) scale(.5)' }, { transform: 'rotateY(0) scale(1)' }], { duration: 1300, delay: 300, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
  $('medShine').animate([{ transform: 'translate3d(-120%,0,0)' }, { transform: 'translate3d(120%,0,0)' }], { duration: 900, delay: 1300, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
  [...r.querySelectorAll('.stage h2, .stage p'), ...$('recChips').children, $('recGo')].forEach((el, i) => anim(el, [{ opacity: 0, transform: 'translate3d(0,16px,0) scale(.92)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 900 + i * 110 }));
  vib([10, 40, 10, 40, 30]); r._then = then;
}
$('recGo').addEventListener('click', () => {
  const r = $('rec'); if (!r.classList.contains('on')) return;
  const m = $('medal').parentElement, mr = rel(m), si = S.flags[S.flags.length - 1].si, l = lift(), lg = S.logs[S.li][si];
  const { cx } = peakX(si, l.sets.length), top = rel($('ridge')).y + 330 - peakH(lg[0], lg[1]);
  anim(m, [{ transform: 'none' }, { transform: `translate3d(${cx - (mr.x + mr.w / 2)}px,${top - (mr.y + mr.h / 2)}px,0) scale(.1)`, opacity: .4 }], { duration: 560, easing: 'cubic-bezier(.5,0,.3,1)' });
  r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, delay: 120, easing: 'ease-in', fill: 'both' }).onfinish = () => { r.classList.remove('on'); r.getAnimations().forEach((x) => x.cancel()); m.getAnimations().forEach((x) => x.cancel()); };
  setTimeout(() => { plantFlag(si); vib(14); }, 560);
  const t = r._then; r._then = null; setTimeout(() => t && t(), 700);
});

/* finish: the sky comes back with today's ridge laid over it */
function rangeSVG(w, h, sets, flagged = () => false) {
  if (!sets.length) return null;
  // each lift is scaled on its own, so a light lift and a heavy lift make peaks of the same kind
  const by = new Map(); sets.forEach((s) => { const v = load(s.kg, s.reps), m = by.get(s.exerciseId) || { lo: v, hi: v }; by.set(s.exerciseId, { lo: Math.min(m.lo, v), hi: Math.max(m.hi, v) }); });
  const n = sets.length, step = w / (n + 1); let r = 5; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  let d = `M0 ${h}`, flags = '';
  sets.forEach((s, i) => { const m = by.get(s.exerciseId), f = m.hi > m.lo ? (load(s.kg, s.reps) - m.lo) / (m.hi - m.lo) : .7, ph = (.45 + f * .55) * h * .82, x = step * (i + 1);
    d += ` L${(x - step * .5).toFixed(1)} ${(h - ph * (.56 + rnd() * .14)).toFixed(1)} L${x.toFixed(1)} ${(h - ph).toFixed(1)}`;
    if (flagged(s)) flags += `<path d="M${x} ${h - ph}V${h - ph - 18}" stroke="#fff" stroke-width="1.6"/><path d="M${x + .8} ${h - ph - 18}h10l-3 3.5 3 3.5h-10z" fill="#ffd58a"/>`; });
  d += ` L${w} ${h * .7} L${w} ${h} Z`;
  return { d, flags };
}
function sessionSets() { const out = []; S.logs.forEach((lgs, li) => lgs.forEach((lg, si) => { if (lg) out.push({ exerciseId: S.plan.lifts[li].exerciseId, kg: lg[0], reps: lg[1], li, si }); })); return out; }
function finishWorkout() {
  clearTimeout(restT); clearTimeout(planT); S.rest = null; lsSet(REST_KEY, ''); closeCard(); closeWpop(true);
  const mins = Math.max(1, Math.round((Date.now() - S.t0) / 60000)), sets = sessionSets();
  SAVER.finish(snap());
  const last = S.plan.last;
  const isFlag = (s) => S.flags.some((x) => x.li === s.li && x.si === s.si);
  S.active = false; S.finished = { name: S.plan.name, volume: Math.round(S.volume), mins, bests: S.bests, sets: sets.map((s) => ({ ...s, best: isFlag(s) })) };
  const f = $('fin'), rg = rangeSVG(384, 260, sets, isFlag);
  $('finRange').innerHTML = rg ? `<svg viewBox="0 0 384 260" preserveAspectRatio="none"><path d="${rg.d}" fill="rgba(255,255,255,.2)" stroke="rgba(255,255,255,.85)" stroke-width="1.6" stroke-linejoin="round"/>${rg.flags}</svg>` : '';
  $('finH').textContent = T('finTitle', S.plan.name);
  const more = last ? Math.round(S.volume - last.volume) : 0;
  $('finSub').textContent = last && more > 0 && setsDone() >= last.sets ? T('finSub', thou(more)) : T('finSubLess');
  $('fT').textContent = `${mins} min`; roll($('fV'), '0', true); roll($('fB'), '0', true);
  // the dusk lifts away and the real sky is behind it
  refresh();
  S.view = 'today'; app.classList.remove('in-work'); applySky(); renderToday(true); $('today').hidden = true;
  const wk = $('wk'); anim(wk, [{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out' }).onfinish = function () { wk.hidden = true; this.cancel(); };
  anim($('zoom'), [{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { s: 'soft' });
  f.classList.add('on'); f.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
  anim(f.querySelector('.box'), [{ opacity: 0, transform: 'translate3d(0,40px,0) scale(.96)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 380, fill: 'backwards' });
  anim($('finRange'), [{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], { s: 'rise', delay: 500, fill: 'backwards' });
  anim($('finGo'), [{ opacity: 0, transform: 'translate3d(0,20px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 900, fill: 'backwards' });
  setTimeout(() => { roll($('fV'), thou(S.volume)); roll($('fB'), String(S.bests)); }, 800);
}
$('finGo').addEventListener('click', () => {
  const f = $('fin'); f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' }).onfinish = () => f.classList.remove('on');
  const td = $('today'); td.hidden = false; td.getAnimations().forEach((x) => x.cancel()); renderToday(true);
  anim(td, [{ opacity: 0, transform: 'translate3d(0,-20px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 160, fill: 'backwards' });
  ['dock', 'coachBtn'].forEach((id, i) => { const el = $(id); el.style.pointerEvents = ''; el.getAnimations().forEach((x) => x.cancel());
    anim(el, [{ opacity: 0, transform: 'translate3d(0,30px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 220 + i * 40, fill: 'backwards' }); });
  setTab('today');
});
function drawMiniRidge(done) {
  const rg = rangeSVG(260, 46, done.sets || [], (s) => s.best);
  $('ridgeMini').innerHTML = rg ? `<path d="${rg.d}" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>${rg.flags}` : '';
}

/* ---------------- voice: say the set; the app's own parser reads it (no AI) ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const read = (text) => parseSetCommand(mergeDecimals(mergeNumberWords(text.trim().split(/\s+/)).join(' ')));
let rec = null;
function openVoice() {
  const el = wpop(`<small>${T('sayHint')}</small><span id="vState">${SR ? T('listening') : ''}</span>${SR ? '<span class="listen"><i></i><i></i><i></i><i></i><i></i></span>' : ''}`, $('mic'),
    { stay: true, top: Math.round(H() - 300), extra: '' });
  const p = el.querySelector('p'); const inp = document.createElement('input'); inp.id = 'vIn'; inp.placeholder = T('sayPh'); inp.setAttribute('enterkeyhint', 'done'); p.appendChild(inp);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { hear(inp.value); } });
  if (SR) { try { rec = new SR(); rec.lang = lang === 'da' ? 'da-DK' : 'en-GB'; rec.interimResults = false;
    rec.onresult = (e) => hear(e.results[0][0].transcript); rec.onerror = () => { const s = $('vState'); if (s) s.textContent = T('typeIt'); el.querySelector('.listen')?.remove(); };
    rec.onend = () => { el.querySelector('.listen')?.remove(); }; rec.start(); } catch (e) { rec = null; } }
  else setTimeout(() => inp.focus({ preventScroll: true }), 300);
}
function hear(text) {
  const cmd = read(text); closeWpop(true);
  if (!cmd) return wpop(`${esc(T('heard', text))} ${T('notSet')}`, $('mic'), { d: 3600 });
  if (cmd.kind === 'undo') return undoLast();
  if (cmd.kind === 'skip') return S.rest ? endRest() : wpop(esc(T('heard', text)), $('mic'));
  if (cmd.kind === 'rest') { if (S.rest) { S.rest.end += cmd.sec * 1000; S.rest.total += cmd.sec * 1000; resumeRestFace(); wpop(T('addedS', cmd.sec), $('clockBig'), { d: 2000 }); } return; }
  if (cmd.kind === 'ask') {
    const opts = (cmd.options || []).filter((o) => o.kind === 'set').map((o) => [o.kg ?? S.kg, o.reps ?? S.reps]);
    const el = wpop(`${esc(T('heard', text))} ${T('which')}`, $('mic'), { stay: true, acts: opts.map((o, i) => `<button class="pill${i ? '' : ' main'}" data-k="${o[0]}" data-r="${o[1]}">${nf(o[0])} kg × ${o[1]}</button>`).join('') });
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { closeWpop(true); if (S.rest) endRest(); setTimeout(() => logSet(+b.dataset.k, +b.dataset.r), S.rest ? 400 : 0); } }); return;
  }
  if (!['set', 'same', 'done'].includes(cmd.kind)) return wpop(`${esc(T('heard', text))} ${T('notSet')}`, $('mic'), { d: 3600 });
  const prev = S.si > 0 ? S.logs[S.li][S.si - 1] : null;
  const said = cmd.kind === 'set' ? { kg: cmd.kg, reps: cmd.reps } : {};
  const fixed = fixMisheard(said, { kg: S.kg, reps: S.reps });
  const base = cmd.kind === 'same' && prev ? { kg: prev[0], reps: prev[1] } : { kg: S.kg, reps: S.reps };
  const kg = fixed.kg ?? base.kg, reps = fixed.reps ?? base.reps;
  const odd = guardSet({ kg: said.kg === undefined ? undefined : kg, reps: said.reps === undefined ? undefined : reps }, { kg: S.kg, reps: S.reps });
  if (odd) { const picks = (odd.kg ?? [kg]).flatMap((k) => (odd.reps ?? [reps]).map((r) => [k, r]));
    const el = wpop(T('farFrom', odd.kg ? `${nf(kg)} kg` : `${reps} ${T('reps')}`, odd.kg ? `${nf(S.kg)} kg` : `${S.reps} ${T('reps')}`), $('mic'), { stay: true, acts: picks.map((o, i) => `<button class="pill${i ? '' : ' main'}" data-k="${o[0]}" data-r="${o[1]}">${nf(o[0])} kg × ${o[1]}</button>`).join('') });
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { closeWpop(true); logSet(+b.dataset.k, +b.dataset.r); } }); return; }
  const note = fixed.heard ? T('misheard', fixed.heard.kg !== undefined ? nf(fixed.heard.kg) : fixed.heard.reps, fixed.heard.kg !== undefined ? `${nf(kg)} kg` : `${reps} ${T('reps')}`) : '';
  const go = () => { S.kg = kg; S.reps = reps; renderWorkout(); placeTarget(); setTimeout(() => logSet(kg, reps, note), 260); };
  if (S.rest) { endRest(); setTimeout(go, 300); } else go();
}
$('mic').addEventListener('click', () => { if (wpopEl && wpopEl.querySelector('#vIn')) return closeWpop(); openVoice(); });

/* ---------------- dock ---------------- */
function setTab(t) { document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); }
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  const t = b.dataset.tab; vib(6); if (!TD) return;
  closeCard();
  if (t === 'train') { if (S.active) return startWorkout(); if (!TD.routines.length) return; setTab('train'); return openCard('train', b); }
  if (t === 'food') { setTab('food'); return openCard('food', b); }
  if (t === 'health') { setTab('health'); return openCard('weight', b); }
  setTab('today');
}));
document.querySelectorAll('.tile').forEach((t) => t.addEventListener('click', () => { if (TD) openCard(t.dataset.card, t); }));
$('me').addEventListener('click', () => { lang = lang === 'en' ? 'da' : 'en'; langPicked = true; lsSet(LANG_KEY, lang); renderAll(); vib(6); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; closeCard(); closeSheet(); closeWpop(); });

/* ---------------- alive, the way Paper felt: layers drift by depth, follow your finger, spring back; your peaks answer a touch ---------------- */
const drifts = [];
function drift(el, a, dur, lag) {
  if (REDUCED) return;
  drifts.push(el.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${a}px,${(-a * .3).toFixed(1)}px,0)` }, { transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${-a}px,${(a * .2).toFixed(1)}px,0)` }, { transform: 'translate3d(0,0,0)' }],
    { duration: dur, iterations: Infinity, delay: -lag, easing: 'ease-in-out', composite: 'add' }));
}
drift($('far'), 2.5, 23000, 4000); drift($('peaks'), 4, 17000, 9000);
// drift runs only while the workout is on screen and the page is visible
new MutationObserver(() => { const on = app.classList.contains('in-work') && !app.classList.contains('paused'); drifts.forEach((d) => on ? d.play() : d.pause()); }).observe(app, { attributes: true, attributeFilter: ['class'] });
drifts.forEach((d) => d.pause());

const DEPTH = { today: [[$('par'), -.16, -.1], [$('wxfog'), -.42, -.16], [$('wxsnow'), -.3, -.12]], workout: [[$('far'), .12, .05], [$('peaks'), .34, .1]] };
let pdrag = null;
app.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || e.target.closest('button, input, #coach, #card, #sheet, .day, .dock, .wpop, .pk.mine, #rec, #fin, #veil')) return;
  const set = S.view === 'workout' ? DEPTH.workout : DEPTH.today;
  pdrag = { x: e.clientX, y: e.clientY, set, moved: false };
});
addEventListener('pointermove', (e) => {
  if (!pdrag) return; const s = scaleOf();
  const dx = Math.max(-44, Math.min(44, (e.clientX - pdrag.x) / s)), dy = Math.max(-26, Math.min(26, (e.clientY - pdrag.y) / s));
  pdrag.moved = true;
  pdrag.set.forEach(([el, kx, ky]) => { el._sb?.cancel(); el.style.transform = `translate3d(${(dx * kx).toFixed(2)}px,${(dy * ky).toFixed(2)}px,0)`; });
});
const pend = () => {
  if (!pdrag) return; const set = pdrag.set; pdrag = null;
  set.forEach(([el]) => { const from = el.style.transform; if (!from) return; el.style.transform = '';
    el._sb = anim(el, [{ transform: from }, { transform: 'translate3d(0,0,0)' }], { s: 'pop', composite: 'add', fill: 'none' }); });
};
addEventListener('pointerup', pend); addEventListener('pointercancel', pend);

$('peaks').addEventListener('click', (e) => {
  const pk = e.target.closest('.pk.mine'); if (!pk || S.busy) return;
  const si = +pk.dataset.si, lg = S.logs[S.li][si], t = lift().sets[si]; if (!lg) return;
  anim(pk, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(1.07)', offset: .3 }, { transform: 'scaleY(1)' }], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'none' }); vib(4);
  const { cx } = peakX(si, lift().sets.length), h = peakH(lg[0], lg[1]);
  const a = document.createElement('i'); a.style.cssText = `position:absolute;left:${cx - 10}px;bottom:${h}px;width:20px;height:20px`; $('peaks').appendChild(a);
  floatChip(T('peakChip', si + 1, `${nf(lg[0])} × ${lg[1]}`, t.last ? `${nf(t.last.kg)} × ${t.last.reps}` : ''), a, { cls: 'wchip', dy: -8 }); setTimeout(() => a.remove(), 100);
});

/* ---------------- fit to the screen ---------------- */
function fit() {
  const w = innerWidth, h = innerHeight; let s, Hh, x = 0, y = 0;
  if (w < 520) { s = Math.min(w / 384, h / 700); Hh = Math.round(h / s); x = (w - 384 * s) / 2; app.classList.remove('desk'); }
  else { Hh = 832; s = Math.min(1.05, (h - 32) / Hh); x = (w - 384 * s) / 2; y = Math.max(16, (h - Hh * s) / 2); app.classList.add('desk'); }
  app.style.setProperty('--H', `${Hh}px`); app.style.setProperty('--s', s); app.style.height = `${Hh}px`;
  app.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  // the workout keeps its numbers at the top and its ridge and button at the bottom; the bar sits between
  $('bar').style.top = `${Math.round(Math.max(342, Math.min(390, Hh - 448)))}px`;
  if (app._H !== Hh) { app._H = Hh; paintDusk(); }
}
addEventListener('resize', fit);

/* ---------------- old Aven, copied in (read only) ---------------- */
const AVEN_KEY = 'a2:coach.aven'; // shared with the Coach page: one yes covers both
async function bringAven(fromEl) {
  const data = readOldLocal(); if (!data || !E) return;
  const r = dryRun(E, mapOld(data, { now: Date.now(), tz: TZ }));
  if (r.toAdd) await runImport(E, r);
  lsSet(AVEN_KEY, '1'); void keepWhenUseful(E);
  refresh(); renderAll(true);
  if (fromEl) floatChip(r.toAdd ? T('brought', r.toAdd) : T('upToDate'), fromEl, { d: 2600 });
}
/** weigh-ins saved by the earlier version of the app (a list on the phone) move into the data once, so the Coach sees them */
async function moveOldWeights() {
  if (lsGet('a2:weights.moved') === '1') return;
  let list = []; try { list = JSON.parse(lsGet('a2:weights') || '[]'); } catch (e) { list = []; }
  const ops = (Array.isArray(list) ? list : []).filter((w) => w && /^\d{4}-\d{2}-\d{2}$/.test(w.d) && typeof w.kg === 'number' && w.kg >= 20 && w.kg <= 400 && !E.get(`w:${w.d}`))
    .map((w) => ({ op: 'create', record: { id: `w:${w.d}`, kind: 'bodyweight', day: w.d, at: Date.parse(`${w.d}T12:00:00Z`), kg: w.kg } }));
  if (ops.length) { const res = await E.commit({ type: 'weight.move', label: 'Moved earlier weigh-ins', ops }); if (res.status === 'failed') return; }
  lsSet('a2:weights.moved', '1');
}

/* ---------------- run ---------------- */
function renderAll(instant = true) { renderToday(instant); if (S.view === 'workout') { renderWorkout(true); if (S.rest) resumeRestFace(); } if (sheetOpen) drawArc(); document.documentElement.lang = lang;
  document.querySelectorAll('#wk [data-t], #rec [data-t], #fin [data-t]').forEach((el) => { el.textContent = T(el.dataset.t); }); }
function clockTick() {
  // a new day (midnight, or the app opened again in the morning) is the only thing the clock changes on Today
  if (E && !S.active && TD && todayKey(R, Date.now(), TZ) !== TD.day) { refresh(); S.finished = null; if (S.view === 'today') renderToday(true); }
  if (S.active) { if (S.view === 'today') renderToday(true); if (S.view === 'workout') { $('liftSub').textContent = T('setOf', Math.min(S.si + 1, lift().sets.length), lift().sets.length, elapsed()); renderRace(); } }
  if (sky.live) { sky.t = Date.now(); applySky(); } }
setInterval(() => loadWeather().then(() => { if (sky.live) applySky(); }), 30 * 60000);
// back from the Coach page through the browser's page cache: read what it saved
addEventListener('pageshow', (e) => { if (e.persisted && E) E.reload().then(() => { if (S.active) return; refresh(); if (S.view === 'today') renderToday(true); }); });
document.addEventListener('visibilitychange', () => { app.classList.toggle('paused', document.hidden); if (!document.hidden) { clockTick(); if (S.rest) resumeRestFace(); } });
if (params.get('scene')) { sky.live = false; const sc = params.get('scene'); sky.wx = ({ night: 'clear', dawn: 'clear', dusk: 'clear', sun: 'clear', summer: 'clear', fog: 'cloudy', rain: 'rain', snow: 'snow' })[sc];
  const st = sunTimes(new Date()); const at = { night: 23, dawn: (st.rise - st.start) / 3600000 + .3, dusk: (st.set - st.start) / 3600000 + .3, sun: 12, summer: 13, fog: 11, rain: 11, snow: 10 }[sc];
  sky.t = st.start + at * 3600000; if (sc === 'summer') sky.season = 7; }

fit(); drawFar(); applySky(true);
let opened = false;
function entrance() {
  if (opened) return; opened = true;
  // morning open: the picture settles, the words arrive one by one, then the Coach speaks first
  anim($('zoom'), [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { s: 'soft', duration: 1600 });
  [...$('hero').children, $('day'), $('dock'), $('coachBtn'), document.querySelector('.top')].forEach((el, i) =>
    anim(el, [{ opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' }], { s: 'pop', delay: 120 + i * 55, fill: 'backwards' }));
  app.classList.remove('booting');
}
function resumeDraft() {
  const d = SAVER.draft(); if (!d) return false;
  const { plan, logs, flags } = planFromDraft(R, d, TZ);
  if (logs.every((l, i) => l.filter(Boolean).length === plan.lifts[i].sets.length)) { SAVER.closeDraft(d.snap); refresh(); return false; }
  S.plan = plan; S.logs = logs; S.flags = flags; S.bests = flags.length; S.active = true; S.t0 = d.session.startedAt ?? d.session.at; S.volume = logs.flat().reduce((t, x) => t + (x ? x[0] * x[1] : 0), 0);
  const slots = new Set(R.filter((r) => r.kind === 'slot' && r.sessionId === d.session.id).map((r) => r.id));
  S.times = R.filter((r) => r.kind === 'set' && slots.has(r.slotId) && r.done && !r.deleted).map((r) => r.done.at).sort((a, b) => a - b);
  S.li = logs.findIndex((l, i) => l.filter(Boolean).length < plan.lifts[i].sets.length); S.si = logs[S.li].findIndex((x) => !x); if (S.si < 0) S.si = logs[S.li].length;
  // a rest that was running when the app closed carries on from its real end time
  let rs = null; try { rs = JSON.parse(lsGet(REST_KEY) || 'null'); } catch (e) { rs = null; }
  if (rs && rs.id === SAVER.id && rs.end > Date.now() && rs.li === S.li && rs.si === S.si - 1) { S.si = rs.si; S.rest = { end: rs.end, total: rs.total, warned: rs.warned }; }
  loadSet();
  if (d.snap.lifts[S.li]?.sets[S.si]) { S.kg = d.snap.lifts[S.li].sets[S.si].kg; S.reps = d.snap.lifts[S.li].sets[S.si].reps; }
  return true;
}
app.classList.add('booting');
const bootTimer = setTimeout(entrance, 900); // a slow database never holds the sky back
Engine.open().then(async (eng) => {
  E = eng; SAVER = new Saver(E, () => toast(T('saveFail')));
  window.__aven = { engine: E, saver: SAVER, S, today: () => TD, tiles: () => TL };
  // another tab or the Coach page wrote (a meal, a weigh-in): Today catches up on the next quiet frame
  let pending = 0;
  E.subscribe(() => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; if (S.active) return; refresh(); if (S.view === 'today' && !cardOpen) renderToday(true); }); });
  await moveOldWeights().catch(() => {});
  refresh();
  const resumed = resumeDraft();
  renderAll(true); clearTimeout(bootTimer); entrance();
  if (resumed && params.get('screen') !== 'today') enterWorkout(false);
  // old Aven keeps being copied in while it is still in daily use (only after a yes, here or on the Coach page)
  // a top-up waits for the entrance, so a big copy never costs the opening a frame; an empty app gets it at once
  if (!S.active && lsGet(AVEN_KEY) === '1' && readOldLocal()) setTimeout(() => { if (!S.active) bringAven().catch(() => {}); }, params.has('fast') || TD.mode === 'none' ? 0 : 1800);
  loadWeather().then(() => { applySky(); if (!S.active) renderToday(true);
    if (params.get('quiet') == null && S.view === 'today' && !S.active && TD.mode === 'planned' && !TD.done && !S.finished) showCoach(coachLine(), [[T('startNow'), 'start'], [T('later'), 'later']], 700); });
  if (params.get('screen') === 'workout' && !S.active) startWorkout();
}).catch((err) => { console.warn('data', err); clearTimeout(bootTimer); entrance(); renderToday(true); toast(T('saveFail')); });
clockTick(); setInterval(clockTick, 15000);
if ('serviceWorker' in navigator && params.get('nosw') === null) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
