// The Train tab and the live workout. OWNED BY THE WORKOUT THREAD ("Build the workout screen"), which replaces this file.
// Until it lands this is the shell's stand-in, so the tab bar has somewhere to go; it never ships to Omar's phone alone.
// The contract (docs/native-app.md, "How the app is put together"): export TrainScreen (the tab) and WorkoutLayer (the
// live workout, drawn over everything), and register startWorkout with nav.provide().
import { Text } from 'react-native';
import { Card, Screen } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';

export function TrainScreen() {
  const look = useLook();
  return (
    <Screen title="Train">
      <Card><Text style={[TYPE.body, { color: look.ink.soft }]}>Workouts arrive here from their own build.</Text></Card>
    </Screen>
  );
}

export function WorkoutLayer() {
  return null;
}
