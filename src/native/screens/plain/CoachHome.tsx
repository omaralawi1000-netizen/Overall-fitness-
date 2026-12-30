// Plain: the Coach writing what Home says by itself (docs/adaptive.md): the switch, what it has cost, what came of its
// lines, and all it goes by that isn't in the log: its own notes and the no's, each taken away with a tap.
import { useEffect, useState } from 'react';
import { allow, CEILING, counts, forget, spentIn } from '../../../coach/day/keep';
import { dayKeyAt, deviceTz } from '../../../engine/time';
import { dayChanged, setDay, useDayState } from '../../coach/day';
import { currentKey, kept, loadKeys } from '../../coach/kept';
import { openCoach, toast } from '../../nav';
import { Screen } from '../../ui/Screen';
import { Note, openMenu, Rows, type RowItem } from './kit';
import { L, lang } from './say';

const money = (n: number) => `$${n.toFixed(2)}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString(lang === 'da' ? 'da-DK' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

export function CoachHomePage() {
  const s = useDayState(), [key, setKey] = useState(true);
  // (what he has seen and opened on Home since is read now)
  useEffect(() => { dayChanged(); void loadKeys().then(() => setKey(!!currentKey())); }, []);
  const now = Date.now(), today = dayKeyAt(now, deviceTz(), 5), m = spentIn(s, now), c = counts(s, today), last = s.day === today ? s.tries.at(-1) : undefined;
  const nos = c.again + c.subject + c.wrong, most = money(CEILING);
  const off = (what: string, undo: () => void, id: string) => { dayChanged(); toast(what, () => { undo(); dayChanged(); }, L('Undo', 'Fortryd'), { key: id }); };
  const thought = !last ? L('Not yet today', 'Ikke endnu i dag') : last.ok ? clock(last.at) : L(`Didn’t get through at ${clock(last.at)}`, `Kom ikke igennem kl. ${clock(last.at)}`);
  const numbers: RowItem[] = [
    { key: 'last', label: L('Last thought', 'Tænkte sidst'), value: thought },
    { key: 'cost', label: L('This month', 'Denne måned'), value: L(`${money(m.usd)} of ${most}`, `${money(m.usd)} af ${most}`) },
    { key: 'lines', label: L('Lines you saw in two weeks', 'Linjer, du så på to uger'), sub: L(`Opened: ${c.opened}. Said no to: ${nos}, wrong: ${c.wrong}`, `Åbnet: ${c.opened}. Sagt nej til: ${nos}, forkerte: ${c.wrong}`), value: String(c.lines) },
  ];
  return (
    <Screen title={L('The Coach writes Home', 'Coachen skriver Hjem')} back>
      <Rows items={[{ key: 'on', label: L('Write what Home says', 'Skriv, hvad Hjem siger'), toggle: s.on, onPress: () => setDay(!s.on) }]} />
      <Note>{L(`It thinks up to four times a day, also with Aven closed, starting when you turn it on. Your day goes to Claude for that: training, food, sleep, weight, calendar and what you told the Coach. It runs on your own key and stops at ${most} a month.`,
        `Den tænker op til fire gange om dagen, også når Aven er lukket, og begynder, når du slår den til. Til det sendes din dag til Claude: træning, mad, søvn, vægt, kalender og det, du har fortalt Coachen. Den kører på din egen nøgle og stopper ved ${most} om måneden.`)}</Note>
      {s.on && !key ? <Rows items={[{ key: 'key', label: L('It needs your Claude key', 'Den mangler din Claude-nøgle'), sub: L('Add it in the Coach', 'Tilføj den i Coachen'), onPress: () => openCoach() }]} /> : null}
      {s.on || m.usd > 0 || c.lines > 0 ? <Rows items={numbers} /> : null}
      {s.book.length ? <Note>{L('What it has noted about you', 'Det, den har noteret om dig')}</Note> : null}
      <Rows items={s.book.map((x) => ({ key: x, label: x, onPress: () => openMenu({ title: L('Its note', 'Dens note'), note: x, items: [{ label: L('Forget this', 'Glem det her'), danger: true, onPress: () => off(L('Forgotten', 'Glemt'), forget(kept, x), x) }] }) }))} />
      {s.nos.length ? <Note>{L('What you said no to', 'Det, du har sagt nej til')}</Note> : null}
      <Rows items={[...s.nos].reverse().map((n) => ({
        key: n.id, label: n.kind === 'subject' ? L(`Nothing more about ${n.about}`, `Ikke mere om ${n.about}`) : n.line,
        sub: n.kind === 'subject' ? undefined : n.kind === 'wrong' ? L('That was wrong', 'Det var forkert') : L('Not this again', 'Ikke det her igen'),
        onPress: () => openMenu({ title: L('Your no', 'Dit nej'), items: [{ label: L('Take it back', 'Tag det tilbage'), onPress: () => off(L('Taken back', 'Taget tilbage'), allow(kept, n), n.id) }] }),
      }))} />
    </Screen>
  );
}
