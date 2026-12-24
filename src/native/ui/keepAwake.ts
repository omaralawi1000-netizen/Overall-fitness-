// The screen stays on while a workout runs (old Aven did too). When it may go dark again is the engine's rule
// (`screenOnUntil`); this only holds it that long. It counts while Aven is in front: locking the phone still locks it.
import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

const TAG = 'workout';
const off = () => { deactivateKeepAwake(TAG).catch(() => {}); };

export function useScreenOn(until: number | null) {
  useEffect(() => {
    const left = until === null ? 0 : until - Date.now();
    if (left <= 0) return;
    activateKeepAwakeAsync(TAG).catch(() => {});
    const timer = setTimeout(off, left);
    return () => { clearTimeout(timer); off(); };
  }, [until]);
}
