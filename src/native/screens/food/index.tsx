// The Food tab. OWNED BY THE FOOD THREAD ("Build the food screens"), which replaces this file. Until it lands this is
// the shell's stand-in, so the tab bar has somewhere to go; it never ships to Omar's phone alone.
// The contract (docs/native-app.md, "How the app is put together"): export FoodScreen (the tab) and register openFood
// with nav.provide().
import { Text } from 'react-native';
import { Card, Screen } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';

export function FoodScreen() {
  const look = useLook();
  return (
    <Screen title="Food">
      <Card><Text style={[TYPE.body, { color: look.ink.soft }]}>Food arrives here from its own build.</Text></Card>
    </Screen>
  );
}
