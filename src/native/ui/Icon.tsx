// The app's line icons, as pictures (tools/native-app/icons.mjs draws them, 24 dp, black on clear): a picture costs
// nothing in a scrolling list and takes its colour from tintColor.
import { Image, type ColorValue } from 'react-native';

const ICONS = {
  check: require('../assets/icons/check.png'),
  thumb: require('../assets/icons/thumb.png'),
  send: require('../assets/icons/send.png'),
  close: require('../assets/icons/close.png'),
  dots: require('../assets/icons/dots.png'),
  camera: require('../assets/icons/camera.png'),
  mic: require('../assets/icons/mic.png'),
  back: require('../assets/icons/back.png'),
  plus: require('../assets/icons/plus.png'),
  home: require('../assets/icons/home.png'),
  train: require('../assets/icons/train.png'),
  food: require('../assets/icons/food.png'),
  health: require('../assets/icons/health.png'),
  you: require('../assets/icons/you.png'),
  coach: require('../assets/icons/coach.png'),
} as const;

export type IconName = keyof typeof ICONS;

/** `flip` turns it upside down; `turn` rotates it by that many degrees (the plus at 45 is the close cross). */
export function Icon({ name, color, size = 22, flip, turn }: { name: IconName; color: ColorValue; size?: number; flip?: boolean; turn?: number }) {
  const deg = turn ?? (flip ? 180 : 0);
  return <Image source={ICONS[name]} style={{ width: size, height: size, tintColor: color, transform: deg ? [{ rotate: `${deg}deg` }] : undefined }} />;
}
