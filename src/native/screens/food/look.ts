// The food screens' look, read from the app's shared style, never a food look of its own. Nothing here is approved:
// it follows whatever the home thread sets (today home/look.ts; ui/theme.ts once it lands, and then only this file
// changes). The food screens sit on the blurred wallpaper, so their panes are tint, sheen, edge and shadow over an
// already-blurred picture: the same frost as the home, with no live blur cost in long lists.
import { DATA, F, INK, WALLPAPERS, type Ink, type Tone } from '../../home/look';
import { skyAt } from '../../home/brief';

export { F, DATA };
export type { Ink };

export function foodLook(h = new Date().getHours()) {
  const sky = skyAt(h);
  const w = WALLPAPERS[sky];
  const tone: Tone = w.tone;
  const ink = INK[tone];
  return {
    tone, ink, picture: w.blur, base: w.base,
    /** the calorie bar: calm while under, warm close to the goal, a clear colour once over (colour follows the value) */
    bar: { under: DATA.next, near: '#E9B949', over: '#E5605A' },
    danger: '#E5605A',
    /** a sheet is a solid card in the glass's colour, so the list under it never shows through text */
    sheet: tone === 'dark' ? '#1D1A44' : '#EEF2FB',
    macro: { protein: DATA.protein, carbs: '#B58CF0', fat: '#E9B949' },
  };
}
export type FoodLook = ReturnType<typeof foodLook>;
