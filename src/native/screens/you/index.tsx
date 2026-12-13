// You (pushed from the glyph at the home's top right): your data and backups now; progress, history and settings come from their own thread and go above.
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { push } from '../../nav';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Card, Screen, Section } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';
import { DataCard } from './DataCard';
import { Lab } from './Lab';

export function YouScreen({ back }: { back?: boolean }) {
  const look = useLook();
  return (
    <Screen title="You" back={back}>
      <Card><DataCard /></Card>
      <Section title="For building">
        <Press label="Open the lab" onPress={() => push(() => <LabPage />)} style={{ borderRadius: 22 }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center' }} pad={18}>
            <Text style={[TYPE.body, { color: look.ink.ink, flex: 1 }]}>Lab · checks, glass test, Coach preview</Text>
            <Icon name="back" color={look.ink.soft} flip />
          </Card>
        </Press>
      </Section>
    </Screen>
  );
}

/** The Lab as a pushed page: it slides in and goes back with a swipe, like every other page. */
function LabPage() {
  const insets = useSafeAreaInsets();
  return <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: '#E6E6E6' }}><Lab /></View>;
}
