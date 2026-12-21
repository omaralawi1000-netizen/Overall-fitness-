/**
 * The backup in Google Drive, on the phone. The rules and the whole run are in src/engine/driveBackup.ts, so the tests
 * run it against a stand-in Google; this file hands it the phone's parts: Google's sign-in (modules/aven-drive), the
 * network, the settings, and when to look. Off until he connects it on the You page.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { driveBackup, signInProblem, DriveError } from '../../engine/driveBackup';
import { deviceTz } from '../../engine/time';
import { drive } from '../modules/aven-drive';
import { openYou, toast } from '../nav';
import { phoneExtras } from './backupExtras';
import { appEngine } from './db';

const KEY = 'a2:driveBackup';
const db = new SQLiteStorage('aven2-settings.db');

export const driveCopies = driveBackup({
  readSettings: () => db.getItemSync(KEY),
  writeSettings: (text) => db.setItemSync(KEY, text),
  async token({ ask, account }) {
    try { return await drive.token(ask, account ?? null); } catch (err) {
      const { code, message } = err as { code?: string; message?: string };
      throw new DriveError(signInProblem(code ?? '', message ?? ''), message);
    }
  },
  dropToken: async (token) => { await drive.clearToken(token); },
  fetch: (url, init) => fetch(url, init),
  engine: appEngine,
  extras: phoneExtras,
  device: () => drive.device(),
  now: Date.now,
  tz: deviceTz,
});

export const useDriveState = () => useSyncExternalStore(driveCopies.subscribe, driveCopies.state);

/**
 * At the app's root, once: looks a few seconds after the app opens or comes back (after the daily copy on the phone and
 * the live workout's lines), as it is left, and 15 seconds after the last change, for a workout just finished.
 */
export function useDriveBackup() {
  useEffect(() => {
    let opened: ReturnType<typeof setTimeout> | undefined, changed: ReturnType<typeof setTimeout> | undefined;
    let off = () => {}, gone = false;
    const look = () => {
      clearTimeout(opened);
      opened = setTimeout(() => void driveCopies.backUpNow('look').then(() => {
        const days = driveCopies.staleDays();
        if (days !== null) toast(`No copy has reached your Google Drive for ${days} days.`, openYou, 'Look');
      }), 6000);
    };
    look();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') look();
      // no timer here: Android holds them as soon as the app is out of sight
      else if (s === 'background') { clearTimeout(opened); void driveCopies.backUpNow('look'); }
    });
    appEngine().then((e) => {
      if (gone) return;
      off = e.subscribe(() => {
        if (!driveCopies.state().on) return;
        clearTimeout(changed);
        changed = setTimeout(() => void driveCopies.backUpNow('change'), 15_000);
      });
    }, () => { /* the data card says why the data didn't open */ });
    return () => { gone = true; clearTimeout(opened); clearTimeout(changed); sub.remove(); off(); };
  }, []);
}
