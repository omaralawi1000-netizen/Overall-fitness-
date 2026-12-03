// PLACEHOLDER, NOT A DESIGN. Plain buttons to bring Omar's data in and save a backup out, until the real screens exist.
// Everything real is in the engine (src/engine/backupFile.ts) and src/native/data/; this file is only the buttons.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Engine } from '../engine/engine';
import { bringIn, type BackupPlan } from '../engine/backupFile';
import { appEngine } from './data/db';
import { pickBackup, shareBackup } from './data/backups';
import { pickBackupFolder, setAutoBackup, useAutoBackupState } from './data/autoBackup';
import { folderLabel } from '../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../engine/time';
import { Press } from './ui/Press';

const Ink = '#1A1A1A';
const Soft = '#6B6B6B';

export function PlaceholderData() {
  const [e, setE] = useState<Engine | null>(null);
  const [count, setCount] = useState(0);
  const [plan, setPlan] = useState<Extract<BackupPlan, { ok: true }> | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [undoId, setUndoId] = useState<string | null>(null);

  useEffect(() => {
    let off = () => {};
    appEngine().then((eng) => {
      const live = () => setCount(eng.allRecords().filter((r) => !r.deleted).length);
      setE(eng); live(); off = eng.subscribe(live);
    }, (err: Error) => setLines([`Couldn't open your data: ${err.message}`]));
    return () => off();
  }, []);

  const fail = (err: unknown) => setLines([`Something went wrong: ${(err as Error)?.message ?? String(err)}. Nothing was changed.`]);
  const pick = () => { if (e) pickBackup(e).then((p) => { setUndoId(null); if (!p) return; setLines(p.lines); setPlan(p.ok && p.writes > 0 ? p : null); }, fail); };
  const go = () => {
    if (!e || !plan) return;
    setPlan(null);
    bringIn(e, plan).then((r) => {
      if (r.status === 'saved') { setLines([`Brought in: ${r.action?.label ?? ''}`]); setUndoId(r.action!.id); }
      else setLines([r.status === 'noop' ? 'Nothing new to bring in.' : `Not saved (${r.error?.message ?? r.status}).`]);
    }, fail);
  };
  const undo = () => { if (e && undoId) e.undo(undoId).then((r) => { setUndoId(null); setLines([r.status === 'saved' ? 'Taken back. Your data is as it was before.' : `Couldn't take it back (${r.status}).`]); }, fail); };
  const save = () => { if (e) shareBackup(e).then((n) => setLines([`Backup made with ${n} records. Pick where to keep it (Drive or Files is best).`]), fail); };

  return (
    <View style={{ marginTop: 24, gap: 10 }}>
      <Text style={styles.h}>Your data</Text>
      <Text style={styles.small}>{e ? `${count} records on this phone` : 'Opening…'}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Press label="Bring in a backup" onPress={pick} style={styles.button}><Text style={styles.buttonText}>Bring in a backup</Text></Press>
        <Press label="Save a backup" onPress={save} style={styles.button}><Text style={styles.buttonText}>Save a backup</Text></Press>
      </View>
      {/* the choice first, the details under it: a long list must never push "Bring it in" off the screen */}
      {plan && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Press label="Bring it in" onPress={go} style={styles.button}><Text style={styles.buttonText}>Bring it in</Text></Press>
          <Press label="Cancel" onPress={() => { setPlan(null); setLines([]); }} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: Ink }]}>Cancel</Text></Press>
        </View>
      )}
      {undoId && <Press label="Undo" onPress={undo} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: Ink }]}>Undo</Text></Press>}
      {lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
      <AutoBackupRow />
    </View>
  );
}

/** The automatic backup's state and its two choices: where the copies go, and on or off (src/native/data/autoBackup.ts). */
function AutoBackupRow() {
  const a = useAutoBackupState();
  const when = a.at && a.day ? `${a.day === dayKeyAt(Date.now(), deviceTz()) ? 'today' : a.day} at ${new Date(a.at).toTimeString().slice(0, 5)}` : null;
  return (
    <View style={{ gap: 6, marginTop: 14 }}>
      <Text style={styles.label}>Automatic backup: {a.on ? 'on, once a day' : 'off'}</Text>
      <Text style={styles.small}>{when ? `Last copy ${when}, ${a.to ?? 'inside the app'}.` : 'No copy yet. The first is made a few seconds after the app opens with your data in it.'}</Text>
      <Text style={styles.small}>{a.folder
        ? `Copies go to ${folderLabel(a.folder)}. The last 7 days are kept, and the biggest copy.`
        : 'Kept inside the app until you pick a folder. Pick one so a copy is safe even if the app is removed.'}</Text>
      {!!a.problem && <Text style={[styles.small, { color: '#B3261E' }]}>{a.problem}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Press label={a.folder ? 'Change folder' : 'Pick a folder'} onPress={() => void pickBackupFolder()} style={styles.button}>
          <Text style={styles.buttonText}>{a.folder ? 'Change folder' : 'Pick a folder'}</Text>
        </Press>
        <Press label={a.on ? 'Turn off' : 'Turn on'} onPress={() => setAutoBackup(!a.on)} style={[styles.button, styles.quiet]}>
          <Text style={[styles.buttonText, { color: Ink }]}>{a.on ? 'Turn off' : 'Turn on'}</Text>
        </Press>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { color: Ink, fontSize: 18, fontWeight: '600' },
  small: { color: Soft, fontSize: 13 },
  label: { color: Ink, fontSize: 15, fontWeight: '600' },
  button: { flex: 1, height: 48, borderRadius: 24, backgroundColor: Ink, alignItems: 'center', justifyContent: 'center' },
  quiet: { backgroundColor: 'rgba(0,0,0,0.08)' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
