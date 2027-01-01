// The app, put together: the four tabs with pages pushed over them (ui/Tabs, ui/Stack), the floating tab bar, the live
// workout over everything, then a sheet, the note with Undo and the Coach on top. Where everything moves to is decided
// in nav.ts; each part lives in its own folder and is owned by its own thread (docs/native-app.md, "How the app is put
// together"). The look of every page outside the home comes from ui/theme.ts.
import { useEffect, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { Home } from './home/Home';
import { CoachLayer } from './coach/CoachScreen';
import { useCoachOpen } from './coach/open';
import { useCoachDay } from './coach/day';
import { keepCatchingUp } from './coach/session';
import { useAutoBackup } from './data/autoBackup';
import { useLiveWorkout } from './data/liveWorkout';
import { useAsked } from './data/asked';
import { useTrainReminder } from './data/trainReminder';
import { useProofRunner } from './data/proofRunner';
import { useWatch } from './data/watch';
import { goBack, provide, push, useNav, type Tab } from './nav';
import { Stack } from './ui/Stack';
import { Tabs } from './ui/Tabs';
import { TabBar } from './ui/TabBar';
import { SheetHost } from './ui/ModalSheet';
import { Toast } from './ui/Toast';
import { usePictureCovered, usePictureTopped } from './home/Places';
import { SystemBars } from './ui/SystemBars';
import { useLook } from './ui/theme';
import { TrainScreen, WorkoutLayer } from './screens/train';
import { FoodScreen } from './screens/food';
import { HealthScreen } from './screens/health';
import { YouScreen } from './screens/you';
import { openWeight } from './screens/plain/Log';

const SCREENS: Record<Tab, () => ReactNode> = {
  home: () => <Home />,
  train: () => <TrainScreen />,
  food: () => <FoodScreen />,
  health: () => <HealthScreen />,
};

export default function App() {
  // a copy of the data once a day, a few seconds after the app opens (src/native/data/autoBackup.ts)
  useAutoBackup();
  // the open workout on the lock screen: Done, +30, Skip, and a rest's end is heard (src/native/data/liveWorkout.ts)
  useLiveWorkout();
  // "Time to train", once a time is set (src/native/data/trainReminder.ts)
  useTrainReminder();
  // "remind me to buy skyr at 5", and what stands in the calendar (src/native/data/asked.ts)
  useAsked();
  // the watch's numbers in, weight and food out, once it is connected (src/native/data/watch.ts)
  useWatch();
  // the Coach thinking about Home by itself, once that is turned on (src/native/coach/day.ts)
  useCoachDay();
  // a food line said to the Coach without internet is logged once there is some (src/native/coach/session.ts)
  useEffect(keepCatchingUp, []);
  // test builds only: the emulator rehearsals' backup steps (src/native/data/proofRunner.ts)
  useProofRunner();
  // You is a page pushed over whatever shows (the glyph at the home's top right), not a tab (DESIGN.md 7)
  useEffect(() => provide({ openYou: () => push(() => <YouScreen back />), weighIn: () => void openWeight() }), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* the app draws under the status and navigation bars (edge to edge); the keyboard follows that */}
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <Bars />
          <Below by={usePictureCovered}>
            <Stack base={<Tabs screens={SCREENS} />} />
            <TabBar />
          </Below>
          <Below by={useCoachOpen}>
            <WorkoutLayer />
          </Below>
          <SheetHost />
          <Toast />
          {/* the Coach slides up over everything, from any screen that calls openCoach() */}
          <CoachLayer />
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** What lies under a layer that covers the whole screen isn't read out by the screen reader (the finished workout read Home as well, OnePlus, 30 Dec). */
function Below({ by, children }: { by: () => unknown; children: ReactNode }) {
  return <View collapsable={false} pointerEvents="box-none" importantForAccessibility={by() ? 'no-hide-descendants' : 'auto'} style={StyleSheet.absoluteFill}>{children}</View>;
}

/** The ink of the phone's bars follows the page: the home sets its own while nothing lies over it; every other page, the Coach and the workout follow the look of the hour. */
function Bars() {
  const { tab, stack } = useNav();
  const look = useLook(), covered = usePictureTopped();
  if (tab === 'home' && !stack.length && !covered) return null;
  return <SystemBars ink={look.tone === 'dark' ? 'light' : 'dark'} />;
}
