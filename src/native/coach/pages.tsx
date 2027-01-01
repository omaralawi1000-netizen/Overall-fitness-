/** Where a button under the Coach's answer goes (src/coach/app-guide.ts PAGES): the talk slides away and the page is there. */
import { Linking } from 'react-native';
import type { Page } from '../../coach/app-guide';
import { showAlarms } from '../data/phoneClock';
import { go, openFood, openYou, push } from '../nav';
import { BodyPage } from '../screens/plain/Body';
import { openDay } from '../screens/plain/Log';
import { GoalsPage, ReviewPage, StrengthPage } from '../screens/plain/Progress';
import { RoutinesPage } from '../screens/plain/Routines';
import { SettingsPage } from '../screens/plain/Settings';
import { WeekPage } from '../screens/plain/Week';
import { expandWorkout } from '../screens/train/data';
import { closeCoach } from './open';

const OPEN: Record<Page, () => void> = {
  home: () => go('home'), train: () => go('train'), food: () => go('food'), health: () => go('health'), you: openYou, add_food: () => openFood(), workout: expandWorkout, log: () => openDay(),
  week: () => push(() => <WeekPage />), routines: () => push(() => <RoutinesPage />), goals: () => push(() => <GoalsPage />), review: () => push(() => <ReviewPage />),
  strength: () => push(() => <StrengthPage />), settings: () => push(() => <SettingsPage />), sleep: () => push(() => <BodyPage />),
};

export function openPage(page: Page | 'phone' | 'clock') {
  if (page === 'clock') return void showAlarms();
  if (page === 'phone') return void Linking.openSettings();
  closeCoach();
  OPEN[page]();
}
