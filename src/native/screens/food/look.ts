// The food screens' look, read from the app's shared style (ui/theme.ts, owned by the home thread), never a food look
// of its own. Nothing here is approved. Only the few colours that are food's own data live here: the calorie meter
// (its colour follows the value) and one colour per macro.
import { DATA, F } from '../../home/look';
import { useLook, type Look } from '../../ui/theme';

export { F };
export type { Ink } from '../../ui/theme';

export function useFoodLook() {
  const look = useLook();
  return foodLook(look);
}
export function foodLook(look: Look) {
  return {
    ...look,
    /** the calorie meter: calm while under, warm close to the goal, a clear colour once over (colour follows the value) */
    meter: { under: DATA.next, near: '#E9B949', over: '#E5605A' },
    danger: '#E5605A',
    macro: { protein: DATA.protein, carbs: '#B58CF0', fat: '#E9B949' },
  };
}
export type FoodLook = ReturnType<typeof foodLook>;
