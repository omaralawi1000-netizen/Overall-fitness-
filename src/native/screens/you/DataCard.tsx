// Your data: bring a backup in, save one out, and the automatic daily copy (on the You tab, and in the Lab). Everything
// real is in the engine (src/engine/backupFile.ts) and src/native/data/; this file is only the buttons, in the app's look.
import { useEffect, useReducer, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TYPE, useLook } from '../../ui/theme';
import type { Engine } from '../../../engine/engine';
import { lastBroughtIn, readBackupFile, type BackupPlan } from '../../../engine/backupFile';
import { appEngine } from '../../data/db';
import { bringFileIn, forgetTold, pickBackup, shareBackup, takeFileBack, tellIfCutShort, useBringing, type Told } from '../../data/backups';
import { pickBackupFolder, readCopy, setAutoBackup, useAutoBackupState, type Copy } from '../../data/autoBackup';
import { folderLabel } from '../../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../../engine/time';
import { Press } from '../../ui/Press';

/** how long the last file brought in is still named here, with its Undo, when the page is opened again */
const NAMED_MS = 7 * 86_400_000;
const dayAndTime = (ms: number) => { const d = dayKeyAt(ms, deviceTz()); return `${d === dayKeyAt(Date.now(), deviceTz()) ? 'today' : d} at ${new Date(ms).toTimeString().slice(0, 5)}`; };

export function DataCard() {
  const [e, setE] = useState<Engine | null>(null);
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const [plan, setPlan] = useState<Extract<BackupPlan, { ok: true }> | null>(null);
  /** about the file being looked at, or the backup just saved; never about the one brought in */
  const [lines, setLines] = useState<string[]>([]);
  const { busy, told } = useBringing();
  // a new choice drops the old preview at once, and only the latest choice may show one (Codex, 3 Dec: a slow second
  // choice left the first one's "Bring it in" on screen, and it brought in the first file)
  const choice = useRef(0);
  const clear = () => { setPlan(null); setLines([]); return ++choice.current; };
  const choose = (load: () => Promise<BackupPlan | null>) => {
    if (busy) return;
    const n = clear();
    load().then((p) => { if (n !== choice.current || !p) return; setLines(p.lines); setPlan(p.ok && p.writes > 0 ? p : null); }, (err) => { if (n === choice.current) fail(err); });
  };
  // a preview was read before the change that now begins, so it goes (Codex, 3 Dec: an import finishing under a newer
  // preview left both on screen)
  useEffect(() => { if (busy) clear(); }, [busy]);

  useEffect(() => {
    let off = () => {};
    appEngine().then((eng) => { tellIfCutShort(eng); setE(eng); off = eng.subscribe(changed); }, (err: Error) => setLines([`Couldn't open your data: ${err.message}`]));
    return () => { off(); forgetTold(); };
  }, []);

  const look = useLook();
  const styles = sheet(look.ink.ink, look.ink.soft, look.ink.button, look.ink.buttonInk, look.ink.track);
  const fail = (err: unknown) => setLines([`Something went wrong: ${(err as Error)?.message ?? String(err)}. Nothing was changed.`]);
  const pick = () => { if (e) choose(() => pickBackup(e)); };
  // a saved automatic copy goes through the same steps as a file picked by hand: what would change first, then "Bring it in"
  const fromCopy = (c: Copy) => { if (e) choose(async () => readBackupFile(e, await readCopy(c), { now: Date.now(), tz: deviceTz() })); };
  const save = () => { if (e && !busy) { const n = clear(); shareBackup(e).then((made) => { if (n === choice.current) setLines([`Backup made with ${made} records. Pick where to keep it (Drive or Files is best).`]); }, (err) => { if (n === choice.current) fail(err); }); } };

  // the last file brought in and its Undo: they stay until another is brought in, whatever is looked at meanwhile. Opened
  // again, the page says it from the data itself, so it is true however the last one ended; taken back elsewhere, it goes
  const inStill = (id: string) => !e?.actions().find((a) => a.id === id)?.undoneBy;
  const was = e && !told ? lastBroughtIn(e.actions(), Date.now() - NAMED_MS) : undefined;
  const last: Told | null = told ? (told.undo && !inStill(told.undo) ? null : told) : was ? { lines: [`Brought in ${dayAndTime(was.at)}: ${was.label}`], undo: was.id } : null;

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.h}>Your data</Text>
      <Text style={styles.small}>{e ? `${e.allRecords().filter((r) => !r.deleted).length} records on this phone` : 'Opening…'}</Text>
      {busy ? (
        <View accessible accessibilityLiveRegion="polite" style={[styles.button, styles.quiet, styles.wide]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>{busy === 'in' ? 'Bringing it in…' : 'Taking it back…'}</Text></View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Press label="Bring in a backup" onPress={pick} style={styles.button}><Text style={styles.buttonText}>Bring in a backup</Text></Press>
          <Press label="Save a backup" onPress={save} style={styles.button}><Text style={styles.buttonText}>Save a backup</Text></Press>
        </View>
      )}
      {/* the choice first, the details under it: a long list must never push "Bring it in" off the screen */}
      {plan && !busy && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Press label="Bring it in" onPress={() => { if (e) void bringFileIn(e, plan); }} style={styles.button}><Text style={styles.buttonText}>Bring it in</Text></Press>
          <Press label="Cancel" onPress={clear} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Cancel</Text></Press>
        </View>
      )}
      {!busy && lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
      {/* never beside another file's preview: Undo must be about the lines it stands with */}
      {last && !plan && !busy && (
        <>
          {!!last.undo && <Press label="Undo" onPress={() => { if (e) void takeFileBack(e, last.undo!); }} style={[styles.button, styles.quiet, styles.wide]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Undo</Text></Press>}
          {last.lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
        </>
      )}
      <AutoBackupRow onBring={fromCopy} />
    </View>
  );
}

/** The automatic backup: its state, where the copies go, on or off, and every saved copy to bring back (src/native/data/autoBackup.ts). */
function AutoBackupRow({ onBring }: { onBring: (c: Copy) => void }) {
  const look = useLook();
  const styles = sheet(look.ink.ink, look.ink.soft, look.ink.button, look.ink.buttonInk, look.ink.track);
  const a = useAutoBackupState();
  const list = [...a.copies].sort((x, y) => y.at - x.at);
  return (
    <View style={{ gap: 6, marginTop: 14 }}>
      <Text style={styles.label}>Automatic backup: {a.on ? 'on, once a day' : 'off'}</Text>
      <Text style={styles.small}>{a.at ? `Last copy ${dayAndTime(a.at)}, ${a.to ?? 'inside the app'}.` : 'No copy yet. The first is made a few seconds after the app opens with your data in it.'}</Text>
      <Text style={styles.small}>{a.folder
        ? `Copies go to ${folderLabel(a.folder)}. The last 7 are kept, and the one with the most records.`
        : 'Kept inside the app until you pick a folder. Pick one so a copy is safe even if the app is removed.'}</Text>
      {!!a.problem && <Text style={[styles.small, { color: '#B3261E' }]}>{a.problem}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Press label={a.folder ? 'Change folder' : 'Pick a folder'} onPress={() => void pickBackupFolder()} style={styles.button}>
          <Text style={styles.buttonText}>{a.folder ? 'Change folder' : 'Pick a folder'}</Text>
        </Press>
        <Press label={a.on ? 'Turn off' : 'Turn on'} onPress={() => setAutoBackup(!a.on)} style={[styles.button, styles.quiet]}>
          <Text style={[styles.buttonText, { color: look.ink.ink }]}>{a.on ? 'Turn off' : 'Turn on'}</Text>
        </Press>
      </View>
      {list.length > 0 && <Text style={[styles.small, { marginTop: 6 }]}>Saved copies. Tap one to see what it would bring back:</Text>}
      {list.map((c) => {
        const what = `${dayAndTime(c.at)} · ${c.live} records · ${c.place === 'app' ? 'in the app' : folderLabel(c.place)}${c.goneSince ? ' · not found' : ''}`;
        return <Press key={`${c.uri}|${c.at}`} label={`Bring back the copy from ${what}`} onPress={() => onBring(c)} style={styles.copy}><Text style={styles.copyText}>{what}</Text></Press>;
      })}
    </View>
  );
}

const sheet = (ink: string, soft: string, button: string, buttonInk: string, track: string) => StyleSheet.create({
  h: { ...TYPE.heading, color: ink },
  small: { ...TYPE.small, color: soft },
  label: { ...TYPE.label, color: ink },
  copy: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: track, justifyContent: 'center' },
  copyText: { ...TYPE.small, color: ink },
  button: { flex: 1, height: 48, borderRadius: 24, backgroundColor: button, alignItems: 'center', justifyContent: 'center' },
  quiet: { backgroundColor: track },
  wide: { flex: 0 },
  buttonText: { ...TYPE.label, fontSize: 15, color: buttonInk },
});
