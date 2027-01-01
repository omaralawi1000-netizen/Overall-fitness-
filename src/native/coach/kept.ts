/**
 * What the phone Coach keeps between opens. The talk, ratings and spend go in a small key-value store in the phone's
 * SQLite (the web page keeps the same keys in localStorage). The Claude key goes in the phone's secure storage
 * (Android Keystore), left out of Android's cloud backup by expo-secure-store's own rules, and is only ever sent to Claude
 * (docs/coach/IN-APP.md, "The key"). The Brave Search key is kept the same way and is only ever sent to Brave.
 */
import * as SecureStore from 'expo-secure-store';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import type { Kept } from '../../coach/chat';

const db = new SQLiteStorage('aven2-coach.db');
/** Every value is read once from disk and then served from memory; writes go out in order without holding the screen. */
const cache = new Map<string, string | null>();
let writes: Promise<unknown> = Promise.resolve();

export const kept: Kept = {
  get<T>(k: string, d: T): T {
    if (!cache.has(k)) {
      let v: string | null = null;
      try { v = db.getItemSync(k); } catch { /* unreadable: the default, as on the web */ }
      cache.set(k, v);
    }
    const v = cache.get(k);
    if (v == null) return d;
    try { return JSON.parse(v) as T; } catch { return d; }
  },
  put(k: string, v: unknown) {
    const s = JSON.stringify(v);
    // the old-chat history is written and checked before anything relies on it (src/coach/history.ts): saved now, and false when it was not
    if (k.startsWith('a2:coach.hist')) {
      try { db.setItemSync(k, s); cache.set(k, s); return true; } catch { return false; }
    }
    cache.set(k, s);
    writes = writes.then(() => db.setItemAsync(k, s)).catch(() => { /* full or blocked: the talk still works this session */ });
    return true;
  },
};


// Secure storage keys may only hold letters, digits, ".", "-" and "_".
const KEYS = { claude: 'a2.coach.key', brave: 'a2.coach.brave' } as const;
type KeyName = keyof typeof KEYS;
const keys: Partial<Record<KeyName, string>> = {};
/** Both keys, read once from secure storage; '' when there is none. */
export async function loadKeys(): Promise<void> {
  for (const n of Object.keys(KEYS) as KeyName[]) {
    if (keys[n] === undefined) try { keys[n] = (await SecureStore.getItemAsync(KEYS[n])) ?? ''; } catch { keys[n] = ''; }
  }
}
export const currentKey = () => keys.claude ?? '';
export const currentBraveKey = () => keys.brave ?? '';
export async function saveKey(k: string, name: KeyName = 'claude') {
  await SecureStore.setItemAsync(KEYS[name], k);
  keys[name] = k;
}
