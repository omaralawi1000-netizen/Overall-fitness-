// Your data: bring a backup in, save one out, and the automatic daily copy (on the You tab, and in the Lab). Everything
// real is in the engine (src/engine/backupFile.ts) and src/native/data/; this file is only the buttons, in the app's look.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TYPE, useLook } from '../../ui/theme';
import type { Engine } from '../../../engine/engine';
import { readBackupFile, type BackupPlan } from '../../../engine/backupFile';
import { appEngine } from '../../data/db';
import { bringInAll, pickBackup, shareBackup } from '../../data/backups';
import { pickBackupFolder, readCopy, setAutoBackup, useAutoBackupState, type Copy } from '../../data/autoBackup';
import { driveCopies, useDriveState } from '../../data/driveBackup';
import { DRIVE_FOLDER, DRIVE_SAYS, type DriveCopy, type DriveProblem } from '../../../engine/driveBackup';
import { folderLabel } from '../../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../../engine/time';
import { Press } from '../../ui/Press';

export function DataCard() {
  const [e, setE] = useState<Engine | null>(null);
  const [count, setCount] = useState(0);
  const [plan, setPlan] = useState<Extract<BackupPlan, { ok: true }> | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [undoId, setUndoId] = useState<string | null>(null);
  // a new choice drops the old preview at once, and only the latest choice may show one (Codex, 3 Dec: a slow second
  // choice left the first one's "Bring it in" on screen, and it brought in the first file)
  const choice = useRef(0);
  const choose = (load: () => Promise<BackupPlan | null>) => {
    const n = ++choice.current;
    setPlan(null); setLines([]); setUndoId(null);
    load().then((p) => { if (n !== choice.current || !p) return; setLines(p.lines); setPlan(p.ok && p.writes > 0 ? p : null); }, (err) => { if (n === choice.current) fail(err); });
  };

  useEffect(() => {
    let off = () => {};
    appEngine().then((eng) => {
      const live = () => setCount(eng.allRecords().filter((r) => !r.deleted).length);
      setE(eng); live(); off = eng.subscribe(live);
    }, (err: Error) => setLines([`Couldn't open your data: ${err.message}`]));
    return () => off();
  }, []);

  const look = useLook();
  const styles = sheet(look.ink.ink, look.ink.soft, look.ink.button, look.ink.buttonInk, look.ink.track);
  const fail = (err: unknown) => setLines([`Something went wrong: ${(err as Error)?.message ?? String(err)}. Nothing was changed.`]);
  const pick = () => { if (e) choose(() => pickBackup(e)); };
  // a change that finishes shows its result, and any preview opened meanwhile goes (it was read before the change;
  // Codex, 3 Dec: an import finishing under a newer preview left both on screen)
  const settle = (l: string[], undoable: string | null = null) => { ++choice.current; setPlan(null); setLines(l); setUndoId(undoable); };
  const go = () => {
    if (!e || !plan) return;
    setPlan(null);
    bringInAll(e, plan).then(({ r, note }) => {
      const also = note ? [note] : [];
      if (r.status === 'saved') settle([`Brought in: ${r.action?.label ?? ''}`, ...also], r.action!.id);
      else settle([r.status === 'noop' ? 'Nothing new to bring in.' : `Not saved (${r.error?.message ?? r.status}).`, ...also]);
    }, (err) => { settle([]); fail(err); });
  };
  const undo = () => { if (e && undoId) e.undo(undoId).then((r) => settle([r.status === 'saved' ? 'Taken back. Your data is as it was before.' : `Couldn't take it back (${r.status}).`]), (err) => { settle([]); fail(err); }); };
  // a saved automatic copy goes through the same steps as a file picked by hand: what would change first, then "Bring it in"
  const fromCopy = (c: Copy) => { if (e) choose(async () => readBackupFile(e, await readCopy(c), { now: Date.now(), tz: deviceTz() })); };
  const fromDrive = (c: DriveCopy) => {
    if (!e) return;
    choose(async () => readBackupFile(e, await driveCopies.read(c.id), { now: Date.now(), tz: deviceTz() }));
    setLines(['Getting the copy from Google Drive…']);
  };
  const save = () => { if (e) shareBackup(e).then((n) => settle([`Backup made with ${n} records. Pick where to keep it (Drive or Files is best).`]), fail); };

  return (
    <View style={{ gap: 10 }}>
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
          <Press label="Cancel" onPress={() => { setPlan(null); setLines([]); }} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Cancel</Text></Press>
        </View>
      )}
      {undoId && <Press label="Undo" onPress={undo} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Undo</Text></Press>}
      {lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
      <DriveRow onBring={fromDrive} />
      <AutoBackupRow onBring={fromCopy} />
    </View>
  );
}

/** "today at 14:05", "2026-12-03 at 09:12" */
function when(ms: number) {
  const d = dayKeyAt(ms, deviceTz());
  return `${d === dayKeyAt(Date.now(), deviceTz()) ? 'today' : d} at ${new Date(ms).toTimeString().slice(0, 5)}`;
}

/** The copy in his own Google Drive: connect it, see that it works, and bring any phone's copy back (src/native/data/driveBackup.ts). */
function DriveRow({ onBring }: { onBring: (c: DriveCopy) => void }) {
  const look = useLook();
  const styles = sheet(look.ink.ink, look.ink.soft, look.ink.button, look.ink.buttonInk, look.ink.track);
  const s = useDriveState();
  const [doing, setDoing] = useState('');
  const [list, setList] = useState<DriveCopy[] | null>(null);
  const [note, setNote] = useState('');
  const run = (what: string, job: () => Promise<void>) => {
    if (doing) return;
    setDoing(what); setNote('');
    job().catch((err: { problem?: DriveProblem }) => setNote(DRIVE_SAYS[err.problem ?? 'drive'])).finally(() => setDoing(''));
  };
  const load = async () => {
    const all = await driveCopies.copies();
    setList(all);
    if (!all.length) setNote('No copies in your Drive yet.');
  };
  const connect = () => run('Connecting…', async () => {
    await driveCopies.connect();
    // what is already there first: on a new phone that is what he came for
    await load();
    setDoing('Saving a copy…');
    await driveCopies.backUpNow('force');
    await load();
  });
  const again = s.on && (s.problem === 'signin' || s.problem === 'scope' || s.problem === 'setup');
  return (
    <View style={{ gap: 6, marginTop: 14 }}>
      <Text style={styles.label}>Google Drive: {s.on ? 'on' : 'off'}</Text>
      <Text style={styles.small}>{!s.on
        ? 'Connect it and a copy goes to your own Drive by itself, so your data is safe even if this phone is gone. On a new phone, connect to get it back.'
        : s.at ? `Last copy ${when(s.at)}, in "${DRIVE_FOLDER}"${s.account ? ` (${s.account})` : ''}.` : `Connected${s.account ? ` to ${s.account}` : ''}. No copy yet.`}</Text>
      {!!(note || s.problem) && <Text style={[styles.small, { color: '#B3261E' }]}>{note || `${DRIVE_SAYS[s.problem!]}${s.detail ? ` (${s.detail.slice(0, 120)})` : ''}`}</Text>}
      {!!doing && <Text style={styles.small}>{doing}</Text>}
      {!s.on || again
        ? <Press label="Connect Google Drive" onPress={connect} style={[styles.button, styles.alone]}><Text style={styles.buttonText}>{again ? 'Connect again' : 'Connect Google Drive'}</Text></Press>
        : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Press label="Save a copy to Google Drive now" onPress={() => run('Saving a copy…', async () => { await driveCopies.backUpNow('force'); if (list) await load(); })} style={styles.button}><Text style={styles.buttonText}>Copy now</Text></Press>
            <Press label="Show the copies in Google Drive" onPress={() => run('Looking in your Drive…', load)} style={styles.button}><Text style={styles.buttonText}>Bring one back</Text></Press>
          </View>
        )}
      {s.on && <Press label="Turn off Google Drive" onPress={() => { driveCopies.turnOff(); setList(null); setNote(''); }} style={[styles.button, styles.alone, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Turn off</Text></Press>}
      {!!list?.length && <Text style={[styles.small, { marginTop: 6 }]}>Copies in your Drive. Tap one to see what it would bring back:</Text>}
      {list?.map((c) => {
        const what = `${c.device} · ${when(c.at)} · ${c.live} records${c.bad ? ' · may be damaged' : ''}`;
        return <Press key={c.id} label={`Bring back the copy from ${what}`} onPress={() => onBring(c)} style={styles.copy}><Text style={styles.copyText}>{what}</Text></Press>;
      })}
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
      <Text style={styles.label}>Copies on this phone: {a.on ? 'on, once a day' : 'off'}</Text>
      <Text style={styles.small}>{a.at ? `Last copy ${when(a.at)}, ${a.to ?? 'inside the app'}.` : 'No copy yet. The first is made a few seconds after the app opens with your data in it.'}</Text>
      <Text style={styles.small}>{a.folder
        ? `Copies go to ${folderLabel(a.folder)}. The last 7 are kept, and the one with the most records.`
        : 'Kept inside the app until you pick a folder. Pick one so a copy stays even if the app is removed.'}</Text>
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
        const what = `${when(c.at)} · ${c.live} records · ${c.place === 'app' ? 'in the app' : folderLabel(c.place)}${c.goneSince ? ' · not found' : ''}`;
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
  alone: { flex: 0 },
  quiet: { backgroundColor: track },
  buttonText: { ...TYPE.label, fontSize: 15, color: buttonInk },
});
