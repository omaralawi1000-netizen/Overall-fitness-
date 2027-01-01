import { expect, it } from 'vitest';
import { clocksIn } from '../../src/engine/parse/clock';
const says = (t: string, lang: 'en' | 'da') => clocksIn(t, lang).map((c) => `${c.end ? '-' : ''}${c.h}:${String(c.min).padStart(2, '0')}${c.sure ? '!' : ''}`).join(' ');
it.each([
  ['a wrap for lunch around one', '1:00'], ['I had a kebab at like eight', '8:00'], ['legs at the gym at four thirty till like five forty five', '4:30 -5:45'], ['wrestling from six to seven thirty shoulder was fine', '6:00 -7:30'],
  ['gym was like quarter past four', '4:15'], ['was done around quarter past six', '-6:15'], ['finished at ten to seven', '-6:50'], ['bronze match at like half two and I won', '2:30'], ['at 17:30', '17:30!'], ['at 5pm', '17:00!'], ['ran at 7 am', '7:00!'], ['at seven o’clock', '7:00'], ['lunch at one ish', '1:00'],
  ['looked at two eggs', ''], ['around 200 g rice', ''], ['at 3 slices', ''], ['at the gym', ''], ['breakfast was two eggs', ''], ['it was three sets of eight', ''], ['bench was eighty kilos', ''], ['had at least one', ''],
] as const)('en: %s', (t, want) => { expect(says(t, 'en')).toBe(want); });
it.each([
  ['trænede pull fra fire til fem cirka', '4:00 -5:00'], ['ved halv seks agtigt', '5:30'], ['ved halv et', '12:30'], ['og et æble ved tolv tiden', '12:00'], ['ben i dag klokken elleve', '11:00'], ['færdig ti over tolv', '-12:10'], ['brydning var fra syv til halv ni i aften', '7:00 -8:30'], ['kl. 18.30', '18:30!'], ['kvart i syv', ''], ['omkring kvart i syv', '6:45'],
  ['to skiver brød til frokost', ''], ['var to æg', ''], ['cirka 200 g ris', ''],
] as const)('da: %s', (t, want) => { expect(says(t, 'da')).toBe(want); });
