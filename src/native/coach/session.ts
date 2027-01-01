/**
 * The phone Coach's one conversation (src/coach/chat.ts, the same steps the web page runs), its language and its words.
 * Made on the first open and kept for as long as the app runs, so closing and reopening the Coach loses nothing.
 */
import type { Engine } from '../../engine/engine';
import { deviceTz } from '../../engine/time';
import { AppState } from 'react-native';
import { CHAT_KEYS, coachChat, type CoachChat, type Msg } from '../../coach/chat';
import { claudeAsk, claudeQuick } from '../../coach/claude-web';
import { CHAT_WORDS, fill } from '../../coach/words';
import { demoAsk } from '../../coach/selfCheck';
import type { Kept } from '../../coach/chat';
import { appEngine } from '../data/db';
import { notifications } from '../data/liveWorkout';
import { throwaway } from '../data/selfTest';
import { braveSearch } from '../../coach/search';
import { readPhoto } from './photo';
import { currentBraveKey, currentKey, kept, loadKeys } from './kept';
import { onScreen } from '../nav';
import { APP_LANG, type Lang } from '../lang';

/** Words only the phone needs; the rest are the web page's (CHAT_WORDS). */
const PHONE = {
  en: {
    back: 'Back', usedBefore: 'I’ve used Aven before', close: 'Close',
    dataT: 'Welcome back', dataP: 'Pick your backup file, usually in Downloads (its name begins with aven). Then your workouts, food, weight and notes are here, and I read them too.',
    choose: 'Choose the file', skip: 'Not now', bringIt: 'Bring it in', bringing: 'Bringing it in…', cancel: 'Cancel', details: 'Details',
    brought: 'Your Aven data is in', broughtNext: 'Home shows what’s next.', broughtRemind: 'Your reminder to train at {at} came along. It needs notifications to reach you.', broughtOn: 'Turn on notifications', nothingNew: 'Nothing new to bring in.', importFailed: "Your Aven data couldn't be brought in. Nothing changed.",
    keyFail: "The key couldn't be saved on this phone. Try again.", add: 'Add',
    sure: 'Tap again to clear this conversation', from: 'Based on',
    demo: 'Preview: made-up answers, nothing kept',
    thinkDeeper: 'Think deeper', stop: 'Stop', checkIn: 'Check-in',
    memoryH: 'Memory & check-ins', memoryS: '{n} · {c}', note1: '1 note', noteN: '{n} notes', open1: '1 open check-in', openN: '{n} open check-ins', view: 'View',
    targetChanged: 'That target changed since this card was shown.',
    scheduleChanged: 'Your schedule changed since this card was shown.',
    setsChanged: 'Your workout sets changed since this card was shown.', entryChanged: 'You changed that entry since, so I left it alone.',
    webSources: 'Web sources',
    photo: 'Photo', shoot: 'Take a photo', choosePhoto: 'Choose a photo', photoOff: 'Take the photo away', photoAsk: 'Add a word, or just send it',
    noCamera: "Aven may not use the camera. You can allow it in your phone's settings.", photoFailed: "That photo couldn't be opened. Try again.",
    mic: 'Speak', micOff: 'Stop listening', listening: 'Listening…', noMic: 'Aven needs the microphone for this. Tap it again to allow it.', micBlocked: 'The microphone is off for Aven.', openSettings: 'Open settings',
    hearAway: 'Heard over the internet: the sound may leave your phone.',
    heardNothing: "I didn't hear anything.", hearNet: 'Your phone needs internet to hear you right now. You can type it.', hearFailed: "Your phone couldn't hear that. Try again, or type it.",
    moreComes: 'And…? Finish it, or send it like this.', loggedLater: 'Not logged yet. I keep trying.', noAnswer: 'No answer yet. Try again', weighedRaw: 'Weighed raw', weighedCooked: 'Weighed cooked',
  },
  da: {
    back: 'Tilbage', usedBefore: 'Jeg har brugt Aven før', close: 'Luk',
    dataT: 'Velkommen tilbage', dataP: 'Vælg din backupfil, som regel under Overførsler (navnet begynder med aven). Så er dine træninger, mad, vægt og noter her, og jeg læser dem også.',
    choose: 'Vælg filen', skip: 'Ikke nu', bringIt: 'Hent det ind', bringing: 'Henter det ind…', cancel: 'Annullér', details: 'Detaljer',
    brought: 'Dine Aven-data er her', broughtNext: 'Hjem viser, hvad der er det næste.', broughtRemind: 'Din påmindelse om træning kl. {at} kom med. Den skal bruge notifikationer for at nå dig.', broughtOn: 'Slå notifikationer til', nothingNew: 'Intet nyt at hente.', importFailed: 'Dine Aven-data kunne ikke hentes ind. Intet er ændret.',
    keyFail: 'Nøglen kunne ikke gemmes på telefonen. Prøv igen.', add: 'Tilføj',
    sure: 'Tryk igen for at rydde samtalen', from: 'Bygger på',
    demo: 'Forhåndsvisning: opdigtede svar, intet gemmes',
    thinkDeeper: 'Tænk dybere', stop: 'Stop', checkIn: 'Opfølgning',
    memoryH: 'Hukommelse og opfølgninger', memoryS: '{n} · {c}', note1: '1 note', noteN: '{n} noter', open1: '1 åben opfølgning', openN: '{n} åbne opfølgninger', view: 'Vis',
    targetChanged: 'Det mål har ændret sig siden kortet blev vist.',
    scheduleChanged: 'Din plan har ændret sig siden kortet blev vist.',
    setsChanged: 'Dine sæt har ændret sig siden kortet blev vist.', entryChanged: 'Du har ændret den siden, så jeg har ladet den være.',
    webSources: 'Webkilder',
    photo: 'Foto', shoot: 'Tag et billede', choosePhoto: 'Vælg et billede', photoOff: 'Fjern billedet', photoAsk: 'Skriv et ord, eller bare send',
    noCamera: 'Aven må ikke bruge kameraet. Du kan give lov i telefonens indstillinger.', photoFailed: 'Billedet kunne ikke åbnes. Prøv igen.',
    mic: 'Tal', micOff: 'Stop med at lytte', listening: 'Lytter…', noMic: 'Aven skal bruge mikrofonen til det. Tryk igen for at give lov.', micBlocked: 'Mikrofonen er slået fra for Aven.', openSettings: 'Åbn indstillinger',
    hearAway: 'Hørt over internettet: lyden kan forlade telefonen.',
    heardNothing: 'Jeg hørte ikke noget.', hearNet: 'Telefonen skal bruge internet for at høre dig lige nu. Du kan skrive det.', hearFailed: 'Telefonen hørte det ikke. Prøv igen, eller skriv det.',
    moreComes: 'Og…? Gør den færdig, eller send den sådan her.', loggedLater: 'Ikke logget endnu. Jeg bliver ved med at prøve.', noAnswer: 'Intet svar endnu. Prøv igen', weighedRaw: 'Vejet rå', weighedCooked: 'Vejet tilberedt',
  },
};
const T = { en: { ...CHAT_WORDS.en, ...PHONE.en }, da: { ...CHAT_WORDS.da, ...PHONE.da } };
export type Word = keyof typeof T.en;
export interface Session {
  chat: CoachChat; engine: Engine; demo: boolean; hasKey: () => boolean;
  lang: () => Lang; t: (k: Word, v?: Record<string, string | number>) => string;
}

/** the preview's talk lives only as long as the app runs */
function memoryKept(): Kept {
  const map = new Map<string, string>();
  return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
}

const making: Record<'real' | 'demo', Promise<Session> | null> = { real: null, demo: null };
/**
 * The engine, the saved key and the talk, opened once. The preview (`demo`) runs the same conversation code on a throwaway
 * database with made-up answers (src/coach/selfCheck.ts `demoAsk`): it never reads or changes the real data or the key.
 */
export function coachSession(demo = false): Promise<Session> {
  const k = demo ? 'demo' : 'real';
  const p = (making[k] ??= (async () => {
    const engine = demo ? await throwaway('a2-coachdemo.db', 'a2.coachdemo') : (await Promise.all([appEngine(), loadKeys()]))[0];
    // the app's one language, so the Coach never answers in a different one from the page around it
    const lang: Lang = APP_LANG;
    const hasKey = () => demo || !!currentKey();
    const chat = coachChat({ engine: () => engine, hasKey, kept: demo ? memoryKept() : kept, ask: demo ? demoAsk() : claudeAsk(currentKey, { lang: () => lang }), lang: () => lang, tz: deviceTz, readPhoto, screen: onScreen,
      // the app reaches Brave directly (the web page needs the relay); the preview never leaves the phone
      ...(demo ? {} : {
        quick: claudeQuick(currentKey), notify: notifications,
        search: { searcher: braveSearch({ base: 'https://api.search.brave.com', key: currentBraveKey }), on: () => !!currentBraveKey() },
        foods: async (name: string, f?: { offlineOnly?: boolean }) => (await import('../../food/for-coach')).lookupFoods(name, f),
      }) });
    return {
      chat, engine, demo,
      hasKey,
      lang: () => lang,
      t: (k, v) => fill(T[lang][k], v),
    };
  })());
  // a failed open is tried again on the next open, not remembered
  p.catch(() => { making[k] = null; });
  return p;
}
/** a backup brought the Coach's talk in: a Coach that is open already goes on with it */
export const talkCameIn = () => { void making.real?.then((s) => s.chat.reread(), () => {}); };

// ── food lines that couldn't be read yet ─────────────────────
/** the talk is drawn again when a line that waited has its answer */
const caught = new Set<() => void>();
export const onCaughtUp = (f: () => void) => { caught.add(f); return () => { caught.delete(f); }; };
/** seconds between tries while the app is open; coming back to the app tries at once */
const TRIES = [5, 15, 30, 60, 300];
let tried = 0, next: ReturnType<typeof setTimeout> | undefined, trying = false;
/** Logs the lines that wait for internet now, and goes on trying until none is left. */
export async function catchUp(s: Session): Promise<void> {
  clearTimeout(next);
  if (trying || !s.chat.later) return;
  trying = true;
  try { if ((await s.chat.catchUp()).length) { tried = 0; caught.forEach((f) => f()); } } finally { trying = false; }
  if (s.chat.later) next = setTimeout(() => void catchUp(s), 1000 * TRIES[Math.min(tried++, TRIES.length - 1)]);
}
/** From the app's start (App.tsx): a line that waited is logged also when the Coach isn't opened again. */
export function keepCatchingUp(): () => void {
  const go = () => {
    if (!kept.get<Msg[]>(CHAT_KEYS.msgs, []).some((m) => m.later || m.waiting)) return;
    void coachSession().then(async (s) => { if (s.chat.busy) return; await s.chat.recoverPending(); tried = 0; await catchUp(s); caught.forEach((f) => f()); }, () => {});
  };
  const first = setTimeout(go, 3000), back = AppState.addEventListener('change', (a) => { if (a === 'active') go(); });
  return () => { clearTimeout(first); back.remove(); };
}
