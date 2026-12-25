// The ink of the phone's own bars: the clock and the signs at the top and, for whoever has them, the three buttons at the bottom.
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { buttons } from '../modules/aven-home';

export function SystemBars({ ink }: { ink: 'light' | 'dark' }) {
  useEffect(() => buttons(ink === 'dark'), [ink]);
  return <StatusBar style={ink} />;
}
