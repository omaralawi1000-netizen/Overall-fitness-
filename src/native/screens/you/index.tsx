// You (pushed from the glyph at the home's top right): your log, goals, weekly review, strength and settings as plain
// pages (screens/plain, until each has its own design), your data and backups, and the problem report.
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { push } from '../../nav';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Card, Screen, Section } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';
import { Rows } from '../plain/kit';
import { openDay } from '../plain/Log';
import { GoalsPage, ReviewPage, StrengthPage } from '../plain/Progress';
import { ReportPage } from '../plain/Report';
import { L } from '../plain/say';
import { SettingsPage } from '../plain/Settings';
import { DataCard } from './DataCard';
import { Lab } from './Lab';

export function YouScreen({ back }: { back?: boolean }) {
  const look = useLook();
  return (
    <Screen title="You" back={back}>
      <Rows items={[
        { key: 'log', label: L('Your log', 'Din log'), sub: L('Log or fix anything by hand, any day', 'Log eller ret alt i hånden, alle dage'), onPress: () => openDay() },
        { key: 'goals', label: L('Goals', 'Mål'), onPress: () => push(() => <GoalsPage />) },
        { key: 'review', label: L('Weekly review', 'Ugens tilbageblik'), onPress: () => push(() => <ReviewPage />) },
        { key: 'strength', label: L('Strength', 'Styrke'), onPress: () => push(() => <StrengthPage />) },
        { key: 'settings', label: L('Settings', 'Indstillinger'), onPress: () => push(() => <SettingsPage />) },
      ]} />
      <Card><DataCard /></Card>
      <Rows items={[{ key: 'report', label: L('Send a report', 'Send en rapport'), sub: L('When something went wrong', 'Når noget er gået galt'), onPress: () => push(() => <ReportPage />) }]} />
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
