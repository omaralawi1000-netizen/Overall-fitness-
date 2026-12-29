// Plain: every setting the app has (src/engine/settings.ts), each opened to change it. The rules for what is allowed are
// there, so a wrong value is refused here with the words the engine gives.
import { useMemo } from 'react';
import { changeSetting, readSetting, SETTING_KEYS, SETTINGS, undoSetting, type SettingKey, type SettingValue } from '../../../engine/settings';
import { usualTrainAt } from '../../../engine/reminder';
import { appEngine } from '../../data/db';
import { useDayState } from '../../coach/day';
import { useNewHome } from '../../home/NativePlaces';
import { push, toast } from '../../nav';
import { Screen } from '../../ui/Screen';
import { goalWeight } from '../../../progress/goals';
import { readTraining } from '../../../progress/read';
import { useTrain } from '../train/data';
import { CoachHomePage } from './CoachHome';
import { Note, openForm, Rows } from './kit';
import { openGoalWeight } from './Progress';
import { L, lang, loadText } from './say';

const WORD: Record<string, string> = { monday: L('Monday', 'Mandag'), sunday: L('Sunday', 'Søndag'), male: L('Male', 'Mand'), female: L('Female', 'Kvinde'), on: L('On', 'Til'), off: L('Off', 'Fra') };
const name = (k: SettingKey) => L(...SETTINGS[k].label);
/** The choices of a setting that only takes a few words, from its own list ("kg | lb"). */
const choices = (k: SettingKey) => { const v = SETTINGS[k].values; return v.includes('|') ? v.replace(/, or empty$/, '').split('|').map((x) => x.trim()) : null; };
const canBeEmpty = (k: SettingKey) => SETTINGS[k].values.endsWith('or empty');
const kept = (k: SettingKey, v: SettingValue) => (k === 'weekStart' ? (v === 1 ? 'monday' : 'sunday') : v === null ? '' : String(v));
const UNIT: Partial<Record<SettingKey, string>> = { dayStartHour: ':00', restSeconds: ' s', heightCm: ' cm', protein: ' g', carbs: ' g', fat: ' g', fibre: ' g', waterMl: ' ml', kcal: ' kcal' };
const shown = (k: SettingKey, v: SettingValue) => { const x = kept(k, v); return x === '' ? (k === 'trainAt' ? WORD.off : L('Not set', 'Ikke sat')) : `${WORD[x] ?? x}${UNIT[k] ?? ''}`; };

/** The language waits here until the app has a switch (src/native/lang.ts): a row that changes nothing on the screen isn't shown. */
const KEYS = SETTING_KEYS.filter((k) => k !== 'language');

export function SettingsPage() {
  const d = useTrain(), coach = useDayState(), [newHome, turnNewHome] = useNewHome(), t = useMemo(() => readTraining(d.records, { now: Date.now(), tz: d.tz }), [d]), goal = goalWeight(t);
  const open = (k: SettingKey) => {
    // no reminder yet: the time that fits them is filled in, so one tap sets it
    const list = choices(k), was = kept(k, readSetting(d.records, k)) || (k === 'trainAt' ? usualTrainAt(d.records) : '');
    openForm({
      title: name(k), note: k === 'trainAt' ? L('On days with something planned, also with Aven closed. Empty turns it off.', 'De dage, du har noget planlagt, også når Aven er lukket. Tom slår den fra.') : list ? undefined : SETTINGS[k].values,
      fields: [list ? { key: 'v', label: name(k), kind: 'choice', options: list.map((x) => [x, WORD[x] ?? x]), value: was, optional: canBeEmpty(k) } : { key: 'v', label: name(k), kind: k === 'name' || k === 'trainAt' ? 'text' : 'number', value: was }],
      save: async (v) => {
        const e = await appEngine(), r = await changeSetting(e, k, v.v.trim() === '' ? (canBeEmpty(k) ? null : '') : v.v, { lang });
        if (!r.ok) return r.reason;
        toast(r.label, () => { void undoSetting(e, r.actionId); }, L('Undo', 'Fortryd'), { key: r.actionId });
        return null;
      },
    });
  };
  return (
    <Screen title={L('Settings', 'Indstillinger')} back>
      {/* the goal weight lives with the goals: here is the same one, and a tap changes it there */}
      <Rows items={KEYS.map((k) => (k === 'goalWeightKg' ? { key: k, label: name(k), value: goal ? loadText(goal.kg, d.unit) : L('Not set', 'Ikke sat'), onPress: () => openGoalWeight(t, d.unit) }
        : { key: k, label: name(k), value: shown(k, readSetting(d.records, k)), onPress: () => open(k) }))} />
      <Rows items={[{ key: 'coachHome', label: L('The Coach writes Home', 'Coachen skriver Hjem'), value: coach.on ? WORD.on : WORD.off, onPress: () => push(() => <CoachHomePage />) }]} />
      <Rows items={[{ key: 'newHome', label: L('Try the new Home', 'Prøv det nye Hjem'), value: newHome ? WORD.on : WORD.off, onPress: () => turnNewHome(!newHome) }]} />
      <Note>{L('It is still being built. Turn it off to get the Home you know back; nothing you have logged is touched.', 'Det er stadig ved at blive bygget. Slå det fra for at få det Hjem, du kender, tilbage; intet, du har logget, bliver rørt.')}</Note>
    </Screen>
  );
}
