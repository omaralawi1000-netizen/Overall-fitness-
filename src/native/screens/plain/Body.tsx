// Plain: sleep and recovery. What is known is a number with its nights behind it, and what isn't is said in a word: a
// night nobody measured is never "no sleep" (docs/health.md).
import { useMemo, type ReactNode } from 'react';
import { dayLog } from '../../../engine/log';
import { wallClock } from '../../../engine/time';
import { fmtNum } from '../../../engine/units';
import { bodyNow, muscleRest, type BodyCheck, type BodyNote, type MuscleRest } from '../../../health/recovery';
import { sleepingHeart } from '../../../health/heart';
import { sleepAndLifts } from '../../../health/sleepAndLifts';
import { patterns } from '../../../progress/patterns';
import { sleepNow, type LastNight, type Night, type SleepScore } from '../../../health/sleep';
import { stepsNow } from '../../../health/steps';
import { MUSCLE_WORDS } from '../../../engine/routines';
import { readTraining } from '../../../progress/read';
import { Screen, Section } from '../../ui/Screen';
import { useTrain } from '../train/data';
import { Button, Note, Rows, type RowItem } from './kit';
import { openSleep, sportName } from './Log';
import { clockText, dateText, L, lang, lengthText } from './say';

const n0 = (n: number) => fmtNum(n, lang, 0);
const ofDay = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return clockText({ h: Math.floor(m / 60), min: m % 60 }); };
/** A night nobody measured asleep and awake in is only the time in bed. */
const slept = (n: Night) => `${n.fromTimes === 'night' ? L('at most ', 'højst ') : ''}${lengthText(n.minutes)}`;
function lastNight(n: LastNight): RowItem {
  const label = L('Last night', 'I nat');
  switch (n.state) {
    case 'known': return { key: 'l', label, value: slept(n.night),
      sub: [n.night.start !== undefined && n.night.end !== undefined && !n.night.napsInside ? `${clockText(wallClock(n.night.start, n.night.tz))} – ${clockText(wallClock(n.night.end, n.night.tz))}` : '', n.night.awakeMin !== undefined ? `${L('awake', 'vågen')} ${lengthText(n.night.awakeMin)}` : '', n.night.napMin ? `${L('naps', 'lure')} ${lengthText(n.night.napMin)}` : '', n.night.own ? L('as you wrote it', 'som du skrev det') : ''].filter(Boolean).join(' · ') || undefined };
    case 'notYet': return { key: 'l', label, value: L('Not here yet', 'Ikke kommet endnu') };
    case 'missing': return { key: 'l', label, value: L('Not measured', 'Ikke målt') };
    case 'partial': return { key: 'l', label, sub: L('The watch only got part of it.', 'Uret fik kun en del af den.'), value: L('Not known', 'Ukendt') };
    case 'conflict': return { key: 'l', label, sub: L('Two sources don’t agree.', 'To kilder er ikke enige.'), value: n.minutes.map(lengthText).join(' / ') };
  }
}
const COST: Record<SleepScore['off'][number]['why'], string> = { short: L('short of your need', 'under dit behov'), awake: L('awake in the night', 'vågen om natten'), time: L('away from your usual time', 'fra din normale tid') };
function noteRow(n: BodyNote, i: number): RowItem {
  const key = `${n.why}${i}`;
  switch (n.why) {
    case 'shortNight': return { key, label: L('A short night', 'En kort nat'), value: lengthText(n.minutes) };
    case 'shortNights': return { key, label: L('Two short nights', 'To korte nætter'), value: n.minutes.map(lengthText).join(' + ') };
    case 'sleepingHeart': return { key, label: L('Heart rate asleep is higher', 'Pulsen i søvn er højere'), sub: `${L('usually', 'normalt')} ${n.usual}`, value: `${n.bpm} bpm` };
    case 'restHr': return { key, label: L('Resting heart rate is higher', 'Hvilepulsen er højere'), sub: `${L('usually', 'normalt')} ${n.usual}`, value: `${n.bpm} bpm` };
    case 'hrv': return { key, label: L('HRV is lower', 'HRV er lavere'), sub: `${L('usually', 'normalt')} ${n.usual} ms`, value: `${n.ms} ms` };
    case 'bigWeek': return { key, label: L('A bigger week than usual', 'En større uge end normalt'), sub: `${L('usually', 'normalt')} ${lengthText(n.usual)}`, value: `${n.atLeast ? L('at least ', 'mindst ') : ''}${lengthText(n.minutes)}` };
    case 'hardSport': return { key, label: `${L('Hard', 'Hård')} ${(n.name ?? sportName(n.type)).toLowerCase()}`, sub: dateText(n.day), value: n.minutes === undefined ? undefined : lengthText(n.minutes) };
  }
}
const CHECK: Record<BodyCheck, string> = { night: L('sleep', 'søvn'), sleepingHeart: L('heart rate asleep', 'puls i søvn'), restHr: L('resting heart rate', 'hvilepuls'), hrv: 'HRV', week: L('your week', 'din uge') };
const TIME: Record<NonNullable<MuscleRest['usualTime']>, string> = { notYet: L('usually needs longer', 'har normalt brug for længere'), aboutNow: L('usually about now', 'normalt cirka nu'), passed: L('the usual time has passed', 'den normale tid er gået') };

export function BodyPage() {
  const d = useTrain();
  const x = useMemo(() => {
    const c = { today: d.today, now: Date.now(), tz: d.tz }, t = readTraining(d.records, c);
    return { sleep: sleepNow(d.records, c), steps: stepsNow(d.records, c), body: bodyNow(t), muscles: muscleRest(t), heart: sleepingHeart(t), lifts: sleepAndLifts(t), longer: patterns(t).found.find((p) => p.ask.kind === 'night') };
  }, [d]);
  const { sleep: s, steps, body, muscles, heart, lifts, longer } = x;
  const part = (title: string, items: RowItem[], more?: ReactNode) => <Section title={title}><Rows items={items} />{more}</Section>;
  return (
    <Screen title={L('Sleep and recovery', 'Søvn og restitution')} back>
      {part(L('Sleep', 'Søvn'), [
        lastNight(s.lastNight),
        ...(s.lastNight.state !== 'known' && s.latest ? [{ key: 'latest', label: L('The last night measured', 'Den sidst målte nat'), sub: dateText(s.latest.night.day), value: slept(s.latest.night) }] : []),
        ...(s.score ? [{ key: 'score', label: L('Sleep score, estimated', 'Søvnscore, beregnet'), sub: [dateText(s.score.day), ...s.score.off.map((o) => `−${Math.round(o.points)} ${COST[o.why]}`)].join(' · '), value: String(Math.round(s.score.points)) }] : []),
        { key: 'week', label: L('Last 7 days', 'De sidste 7 dage'), sub: `${s.week.nights} ${L('of', 'af')} 7 ${L('nights measured', 'nætter målt')}`, value: s.week.avgMin === undefined ? L('Too few nights', 'For få nætter') : lengthText(s.week.avgMin) },
        s.normal ? { key: 'normal', label: L('Your usual night', 'Din normale nat'), sub: [`${lengthText(s.normal.low)} – ${lengthText(s.normal.high)}`, s.normal.bed !== undefined && s.normal.wake !== undefined ? `${ofDay(s.normal.bed)} – ${ofDay(s.normal.wake)}` : '', `${s.normal.nights} ${L('nights', 'nætter')}`].filter(Boolean).join(' · '), value: lengthText(s.normal.minutes) }
          : { key: 'normal', label: L('Your usual night', 'Din normale nat'), value: L(`${s.nightsToNormal} more nights needed`, `mangler ${s.nightsToNormal} nætter`) },
      ], <Button label={L('Write down a night', 'Skriv en nat ned')} quiet onPress={() => openSleep(s.week.to, s.week.to, dayLog(d.records, s.week.to).slept)} />)}
      {part(L('Today', 'I dag'), body.notes.length ? body.notes.map(noteRow) : [{ key: 'clear', label: body.state === 'clear' ? L('Nothing measured stands out', 'Intet målt skiller sig ud') : L('Not enough measured to say', 'Ikke målt nok til at sige noget') }],
        body.notChecked.length > 0 && <Note>{L('Not measured today: ', 'Ikke målt i dag: ')}{body.notChecked.map((c) => CHECK[c]).join(', ')}</Note>)}
      {part(L('Steps and heart', 'Skridt og puls'), [
        { key: 'steps', label: L('Steps today', 'Skridt i dag'), sub: steps.usualByNow ? `${L('usually by now', 'normalt på denne tid')} ${n0(steps.usualByNow.steps)}` : steps.usual ? `${L('usually', 'normalt')} ${n0(steps.usual.steps)}` : undefined, value: steps.today === undefined ? L('Not synced yet', 'Ikke synkroniseret endnu') : n0(steps.today) },
        { key: 'heart', label: L('Heart rate asleep', 'Puls i søvn'), sub: heart.usual !== undefined ? `${L('usually', 'normalt')} ${Math.round(heart.usual)} bpm` : undefined, value: heart.nights.length ? `${heart.nights.at(-1)!.bpm} bpm, ${dateText(heart.nights.at(-1)!.day)}` : L('Not measured', 'Ikke målt') },
      ])}
      {muscles.length > 0 && part(L('Since each muscle worked', 'Siden hver muskel arbejdede'), muscles.map((m) => { const w = MUSCLE_WORDS[m.muscle]; return { key: m.muscle, label: w ? L(w.en, w.da) : m.muscle, sub: m.usualTime && TIME[m.usualTime], value: m.hoursAgo === undefined ? dateText(m.day) : m.hoursAgo < 48 ? `${Math.round(m.hoursAgo)} ${L('h', 't')}` : `${Math.round(m.hoursAgo / 24)} ${L('days', 'dage')}` }; }), <Note>{L('Time since your last hard sets, not how recovered you are.', 'Tid siden de sidste hårde sæt, ikke hvor udhvilet du er.')}</Note>)}
      {/* the same answer as the Coach gives (src/coach/patterns.ts), when it has one */}
      {part(L('Sleep and your lifts', 'Søvn og dine løft'), [longer ? { key: 'sl', label: L('Better after longer nights', 'Bedre efter længere nætter'), sub: `${longer.days[0]} ${L('days after a longer night', 'dage efter en længere nat')}, ${longer.days[1]} ${L('after a shorter one', 'efter en kortere')}`, value: `+${fmtNum(Math.round(longer.percent), lang)} %` } : { key: 'sl', label: lifts.found === 'tooFew' ? L('Too few days to tell yet', 'For få dage til at sige noget endnu') : lifts.found === 'nothingClear' ? L('Nothing clear', 'Intet tydeligt') : L('Lower after short nights', 'Lavere efter korte nætter'),
        sub: `${lifts.shortDays} ${L('workouts after a short night', 'træninger efter en kort nat')}, ${lifts.otherDays} ${L('after a longer one', 'efter en længere')}`, value: lifts.found === 'lower' ? `${fmtNum(lifts.percent, lang)} %` : undefined }])}
    </Screen>
  );
}
