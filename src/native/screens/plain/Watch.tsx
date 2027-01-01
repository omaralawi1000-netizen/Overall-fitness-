// Plain: the watch. One button to connect it; after that, what came in and when, what Android has switched off, and
// whether weight and food go to Samsung Health.
import { useEffect } from 'react';
import { dayKeyAt, deviceTz, wallClock } from '../../../engine/time';
import type { CameIn } from '../../../health/sync';
import { WATCH_KINDS, type WatchKind } from '../../../health/watch';
import { connect, disconnect, openPermissions, readAgain, sendsAtOnce, setSending, syncNow, takeOut, useWatchView } from '../../data/watch';
import { toast } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { Button, Note, openMenu, Rows } from './kit';
import { clockText, dateText, L } from './say';

const NAMES: Record<WatchKind, string> = {
  steps: L('Steps', 'Skridt'), distance: L('Distance', 'Distance'), activeKcal: L('Active calories', 'Aktive kalorier'), sleep: L('Sleep', 'Søvn'), heart: L('Heart rate', 'Puls'),
  workouts: L('Workouts', 'Træning'), weight: L('Weight', 'Vægt'), restHr: L('Resting heart rate', 'Hvilepuls'), hrv: L('Heart rate variability', 'Pulsvariation'), spo2: L('Blood oxygen', 'Iltmætning'),
  respRate: L('Breathing', 'Vejrtrækning'), vo2max: L('VO₂ max', 'VO₂-maks'), bodyFat: L('Body fat', 'Fedtprocent'), leanKg: L('Lean mass', 'Fedtfri masse'),
};
/** Samsung's watch hands over the rest; these are worth a line when they are off. */
const MAIN: WatchKind[] = ['sleep', 'heart', 'steps', 'workouts', 'weight'];
function when(ms: number): string {
  const w = wallClock(ms, deviceTz()), t = wallClock(Date.now(), deviceTz()), two = (n: number) => String(n).padStart(2, '0');
  const time = clockText({ h: w.h, min: w.min });
  return w.d === t.d && w.m === t.m && w.y === t.y ? time : `${dateText(`${w.y}-${two(w.m)}-${two(w.d)}`)} ${time}`;
}
const dayOf = (ms: number) => { const day = dayKeyAt(ms, deviceTz()); return `${dateText(day)}${day.slice(0, 4) === dayKeyAt(Date.now(), deviceTz()).slice(0, 4) ? '' : ` ${day.slice(0, 4)}`}`; };
/** "14 nights, 6 workouts, 15 days of steps and readings", or nothing when all of it was here already. */
function cameText(c: CameIn): string | undefined {
  const n = (x: number, one: string, more: string) => (x ? [`${x} ${x === 1 ? one : more}`] : []);
  const all = [...n(c.sleep, L('night', 'nat'), L('nights', 'nætter')), ...n(c.workouts, L('workout', 'træning'), L('workouts', 'træninger')), ...n(c.weights, L('weigh-in', 'vejning'), L('weigh-ins', 'vejninger')), ...n(c.days, L('day of steps', 'dag med skridt'), L('days of steps', 'dage med skridt'))];
  return all.length ? `${L('Come in so far', 'Kommet ind indtil nu')}: ${all.join(', ')}.` : undefined;
}
const toSwitches = () => { if (!openPermissions()) toast(L('Open Health Connect in the phone’s settings.', 'Åbn Health Connect i telefonens indstillinger.')); };
const ask = async () => { if (!await connect()) openMenu({ title: L('Not connected', 'Ikke forbundet'), note: L('Android didn’t give Aven access. You can turn it on in Health Connect, then come back and tap Connect.', 'Android gav ikke Aven adgang. Du kan slå det til i Health Connect og så trykke Forbind igen.'), items: [{ label: L('Open Health Connect', 'Åbn Health Connect'), onPress: toSwitches }] }); };

function stopSending() {
  openMenu({ title: L('Stop sending', 'Stop med at sende'), items: [
    { label: L('Keep what is there', 'Behold det, der ligger der'), onPress: () => setSending(false) },
    { label: L('Take it out of Samsung Health', 'Fjern det fra Samsung Health'), danger: true, onPress: () => void takeOut().then((ok) => { if (!ok) toast(L('That didn’t work. Try again.', 'Det lykkedes ikke. Prøv igen.')); }) },
  ] });
}

export function WatchPage() {
  const { state, kept, busy, came } = useWatchView();
  // to be up to date on opening this page
  useEffect(() => { void syncNow(false); }, []);
  if (!state.supported) return <Screen title={L('Watch', 'Ur')} back><Note>{L('Aven reads the watch through Health Connect, which needs Android 14 or newer.', 'Aven læser uret gennem Health Connect, og det kræver Android 14 eller nyere.')}</Note></Screen>;
  if (!kept.on) {
    return (
      <Screen title={L('Watch', 'Ur')} back>
        <Note>{L('Sleep, heart rate, steps, workouts and weight come in by themselves.', 'Søvn, puls, skridt, træning og vægt kommer ind af sig selv.')} {sendsAtOnce()
          ? L('Your weight and food are sent to Samsung Health.', 'Din vægt og mad sendes til Samsung Health.')
          : L('Your weight and food are only sent to Samsung Health if you turn that on afterwards.', 'Din vægt og mad sendes kun til Samsung Health, hvis du slår det til bagefter.')} {L('Android asks once: turn on everything.', 'Android spørger én gang: slå alt til.')}</Note>
        <Button label={L('Connect', 'Forbind')} onPress={() => void ask()} />
      </Screen>
    );
  }
  const off = WATCH_KINDS.filter((k) => !state.reads?.includes(k)), missing = [...off.filter((k) => MAIN.includes(k)), ...off.filter((k) => !MAIN.includes(k))];
  const failed = (kept.failed ?? []).flatMap((k) => (k === 'send' || k === 'save' ? [] : [NAMES[k]]));
  const canSend = !!state.writes?.length;
  return (
    <Screen title={L('Watch', 'Ur')} back>
      <Rows items={[
        { key: 'at', label: L('Last synced', 'Sidst synkroniseret'), value: busy && !came ? L('Reading…', 'Læser…') : kept.syncedAt ? when(kept.syncedAt) : L('Not yet', 'Ikke endnu'),
          sub: failed.length ? `${L('Couldn’t read', 'Kunne ikke læse')}: ${failed.join(', ')}. ${L('It tries again next time.', 'Den prøver igen næste gang.')}` : busy && !came && !kept.syncedAt ? L('The last two weeks first.', 'De sidste to uger først.') : undefined },
        // the newest first, a month at a time: how far back it is by now, and what that gave
        { key: 'old', label: L('Older days', 'Ældre dage'), value: kept.backDone ? L('All here', 'Alle er her') : came || kept.backTo ? `${L('Back to', 'Tilbage til')} ${dayOf(came?.back ?? kept.backTo!)}` : L('Not yet', 'Ikke endnu'),
          sub: kept.backDone ? undefined : [busy && came ? cameText(came) : undefined, busy ? L('Reading two years back. Keep Aven open, or it goes on the next time you open it.', 'Læser to år tilbage. Hold Aven åben, ellers fortsætter den, næste gang du åbner den.') : L('It goes on the next time you open Aven.', 'Den fortsætter, næste gang du åbner Aven.')].filter(Boolean).join(' ') },
        { key: 'closed', label: L('While Aven is closed', 'Når Aven er lukket'), sub: state.background ? L('Steps are noted about once an hour. The rest comes when you open Aven.', 'Skridt noteres cirka hver time. Resten kommer, når du åbner Aven.') : L('Not allowed in Health Connect. Everything still comes when you open Aven.', 'Ikke tilladt i Health Connect. Alt kommer stadig, når du åbner Aven.') },
      ]} />
      <Button label={busy ? L('Reading…', 'Læser…') : L('Sync now', 'Synkroniser nu')} onPress={() => { if (!busy) void syncNow(); }} />
      {missing.length > 0 && (
        <Section title={L('Switched off in Health Connect', 'Slået fra i Health Connect')}>
          <Rows items={[{ key: 'off', label: missing.map((k) => NAMES[k]).join(', '), onPress: toSwitches }]} />
        </Section>
      )}
      <Section title="Samsung Health">
        <Rows items={[{ key: 'send', label: L('Send my weight and food', 'Send min vægt og mad'), ...(canSend ? { toggle: !!kept.send } : { value: L('Off', 'Fra') }),
          sub: !canSend ? L('Not allowed in Health Connect. Tap to turn it on.', 'Ikke tilladt i Health Connect. Tryk for at slå det til.') : kept.failed?.includes('send') ? L('The last ones didn’t go through. They go again next time.', 'De sidste kom ikke afsted. De sendes igen næste gang.') : undefined,
          onPress: () => (!canSend ? toSwitches() : kept.send ? stopSending() : setSending(true)) }]} />
      </Section>
      <Rows items={[
        { key: 'again', label: L('Read everything again', 'Læs alt igen'), onPress: () => void readAgain() },
        { key: 'end', label: L('Disconnect', 'Afbryd forbindelsen'), sub: L('What came in stays in Aven.', 'Det, der er kommet ind, bliver i Aven.'), danger: true, onPress: disconnect },
      ]} />
    </Screen>
  );
}
