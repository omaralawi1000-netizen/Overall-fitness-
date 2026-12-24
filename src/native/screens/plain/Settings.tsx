// Plain: every setting the app has (src/engine/settings.ts), each opened to change it. The rules for what is allowed are
// there, so a wrong value is refused here with the words the engine gives.
import { changeSetting, readSetting, SETTING_KEYS, SETTINGS, undoSetting, type SettingKey, type SettingValue } from '../../../engine/settings';
import { appEngine } from '../../data/db';
import { toast } from '../../nav';
import { Screen } from '../../ui/Screen';
import { useTrain } from '../train/data';
import { Note, openForm, Rows } from './kit';
import { L } from './say';

const WORD: Record<string, string> = { en: 'English', da: 'Dansk', monday: L('Monday', 'Mandag'), sunday: L('Sunday', 'Søndag'), male: L('Male', 'Mand'), female: L('Female', 'Kvinde'), on: L('On', 'Til'), off: L('Off', 'Fra') };
const name = (k: SettingKey) => L(...SETTINGS[k].label);
/** The choices of a setting that only takes a few words, from its own list ("kg | lb"). */
const choices = (k: SettingKey) => { const v = SETTINGS[k].values; return v.includes('|') ? v.replace(/, or empty$/, '').split('|').map((x) => x.trim()) : null; };
const canBeEmpty = (k: SettingKey) => SETTINGS[k].values.endsWith('or empty');
const kept = (k: SettingKey, v: SettingValue) => (k === 'weekStart' ? (v === 1 ? 'monday' : 'sunday') : v === null ? '' : String(v));
const UNIT: Partial<Record<SettingKey, string>> = { dayStartHour: ':00', restSeconds: ' s', heightCm: ' cm', goalWeightKg: ' kg', protein: ' g', carbs: ' g', fat: ' g', fibre: ' g', waterMl: ' ml', kcal: ' kcal' };
const shown = (k: SettingKey, v: SettingValue) => { const x = kept(k, v); return x === '' ? L('Not set', 'Ikke sat') : `${WORD[x] ?? x}${UNIT[k] ?? ''}`; };

export function SettingsPage() {
  const d = useTrain();
  const open = (k: SettingKey) => {
    const list = choices(k), was = kept(k, readSetting(d.records, k));
    openForm({
      title: name(k), note: list ? undefined : SETTINGS[k].values,
      fields: [list ? { key: 'v', label: name(k), kind: 'choice', options: list.map((x) => [x, WORD[x] ?? x]), value: was, optional: canBeEmpty(k) } : { key: 'v', label: name(k), kind: k === 'name' ? 'text' : 'number', value: was }],
      save: async (v) => {
        const e = await appEngine(), r = await changeSetting(e, k, v.v.trim() === '' ? (canBeEmpty(k) ? null : '') : v.v);
        if (!r.ok) return r.reason;
        toast(r.label, () => { void undoSetting(e, r.actionId); }, L('Undo', 'Fortryd'), { key: r.actionId });
        return null;
      },
    });
  };
  return (
    <Screen title={L('Settings', 'Indstillinger')} back>
      <Rows items={SETTING_KEYS.map((k) => ({ key: k, label: name(k), value: shown(k, readSetting(d.records, k)), onPress: () => open(k) }))} />
      <Note>{L('The app is in English for now, whatever the language says here.', 'Appen er på engelsk indtil videre, uanset sproget her.')}</Note>
    </Screen>
  );
}
