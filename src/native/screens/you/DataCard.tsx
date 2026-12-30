// Your data: bring a backup in, save one out, and the automatic daily copy (on the You tab, and in the Lab). Everything
// real is in the engine (src/engine/backupFile.ts) and src/native/data/; this file is only the buttons, in the app's look.
import { useContext, useEffect, useReducer, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TYPE, useLook } from '../../ui/theme';
import type { Engine } from '../../../engine/engine';
import { askTakeBack, lastBroughtIn, lastTakenBack, type BackupPlan } from '../../../engine/backupFile';
import { appEngine } from '../../data/db';
import { bringFileIn, forgetTold, pickBackup, putFileBack, readFile, saveBackup, takeFileBack, tellIfCutShort, useBringing, type Told } from '../../data/backups';
import { pickBackupFolder, readCopy, setAutoBackup, useAutoBackupState, type Copy } from '../../data/autoBackup';
import { folderLabel } from '../../../engine/autoBackup';
import { deviceTz, momentWords } from '../../../engine/time';
import { countOf } from '../../../engine/units';
import { Press } from '../../ui/Press';
import { Reveal } from '../../ui/scroll';

/** how long the last file brought in is still named here, with its Undo, when the page is opened again */
const NAMED_MS = 7 * 86_400_000;
/** What was tapped and is being worked out. */
type Wait = { on: 'file' | 'undo' | 'save' | 'copy'; copy?: string };
/** The page draws what it was told before the work takes the phone. */
const drawn = () => new Promise<void>((go) => { setTimeout(go, 60); });
const copyKey = (c: Copy) => `${c.uri}|${c.at}`;
const dayAndTime = (ms: number) => momentWords(ms, Date.now(), deviceTz());

export function DataCard() {
  const [e, setE] = useState<Engine | null>(null);
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const [plan, setPlan] = useState<Extract<BackupPlan, { ok: true }> | null>(null);
  /** about the file being looked at, or the backup just saved; never about the one brought in */
  const [lines, setLines] = useState<string[]>([]);
  const { busy, told } = useBringing();
  /** the question before a file is taken back: how much goes, and what stays. One tap took back a year (OnePlus, 25 Dec) */
  const [ask, setAsk] = useState<{ id: string; title: string; lines: string[] } | null>(null);
  // the tapped button says so at once: on a phone with a year of records Undo stood there for two seconds as if nothing was tapped (OnePlus, 28 Dec)
  const [wait, setWait] = useState<Wait | null>(null);
  // a new choice drops the old preview at once, and only the latest choice may show one (Codex, 3 Dec: a slow second
  // choice left the first one's "Bring it in" on screen, and it brought in the first file)
  const choice = useRef(0);
  // the question, and a preview, come up at the end of the page: their buttons lay behind the bar at the bottom (OnePlus, 27 Dec)
  const choices = useRef<ComponentRef<typeof View>>(null), reveal = useContext(Reveal);
  const inSight = () => { requestAnimationFrame(() => reveal?.(choices)); };
  const clear = () => { setPlan(null); setLines([]); setAsk(null); setWait(null); return ++choice.current; };
  /** `work` hears how to say that it is under way, and shows what came of it; a newer choice meanwhile silences it. */
  const choose = <R,>(work: (say: (w: Wait) => Promise<void>) => Promise<R>, show: (r: R) => void) => {
    if (busy) return;
    const n = clear(), mine = () => n === choice.current;
    work(async (w) => { if (mine()) setWait(w); await drawn(); }).then((x) => { if (mine()) { setWait(null); show(x); } }, (err) => { if (mine()) { setWait(null); fail(err); } });
  };
  const preview = (p: BackupPlan | null) => { if (p) { setLines(p.lines); setPlan(p.ok && p.writes > 0 ? p : null); } };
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
  const pick = () => { if (e) choose((say) => pickBackup(e, () => say({ on: 'file' })), preview); };
  // a saved automatic copy goes through the same steps as a file picked by hand: what would change first, then "Bring it in"
  const fromCopy = (c: Copy) => { if (e) choose(async (say) => { await say({ on: 'copy', copy: copyKey(c) }); return readFile(e, await readCopy(c)); }, preview); };
  const save = () => { if (e) choose(async (say) => { await say({ on: 'save' }); return saveBackup(e, () => setWait(null)); }, (made) => setLines([made === null ? 'No backup saved: the window was closed.' : `Backup saved with ${countOf(made, 'record')}.`])); };

  // the last file brought in and its Undo: they stay until another is brought in, whatever is looked at meanwhile. Opened
  // again, the page says it from the data itself, so it is true however the last one ended; taken back elsewhere, it goes
  const inStill = (id: string) => !e?.actions().find((a) => a.id === id)?.undoneBy;
  const from = Date.now() - NAMED_MS, was = e && !told ? lastBroughtIn(e.actions(), from) : undefined, gone = e && !told ? lastTakenBack(e.actions(), from) : undefined;
  const last: Told | null = told ? ((told.undo && !inStill(told.undo)) || (told.again && !inStill(told.again.undo)) ? null : told)
    : gone ? { lines: [`Taken back ${dayAndTime(gone.undo.at)}: ${gone.file.label}`], again: { undo: gone.undo.id, file: gone.file.id } }
    : was ? { lines: [`Brought in ${dayAndTime(was.at)}: ${was.label}`], undo: was.id } : null;
  // it is asked with what is true now; when there is nothing left to take back, the answer says so
  const askFirst = (id: string) => {
    if (e) choose(async (say) => { await say({ on: 'undo' }); return askTakeBack(e, id); }, (q) => { if (q) setAsk({ id, ...q }); else void takeFileBack(e, id); });
  };
  /** in a button's place while its work runs: it can't be tapped twice */
  const at = (words: string, wide?: object) => <View accessible accessibilityLiveRegion="polite" style={[styles.button, styles.quiet, wide]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>{words}</Text></View>;

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.h}>Your data</Text>
      <Text style={styles.small}>{e ? `${countOf(e.allRecords().filter((r) => !r.deleted).length, 'record')} on this phone` : 'Opening…'}</Text>
      {busy ? at(busy === 'in' ? 'Bringing it in…' : busy === 'back' ? 'Taking it back…' : 'Putting it back…', styles.wide) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {wait?.on === 'file' ? at('Reading it…') : <Press label="Bring in a backup" onPress={pick} style={styles.button}><Text style={styles.buttonText}>Bring in a backup</Text></Press>}
          {wait?.on === 'save' ? at('Making it…') : <Press label="Save a backup" onPress={save} style={styles.button}><Text style={styles.buttonText}>Save a backup</Text></Press>}
        </View>
      )}
      {/* the choice first, the details under it: a long list must never push "Bring it in" off the screen */}
      {plan && !busy && (
        <View ref={choices} collapsable={false} onLayout={inSight} style={{ flexDirection: 'row', gap: 10 }}>
          <Press label="Bring it in" onPress={() => { if (e) void bringFileIn(e, plan); }} style={styles.button}><Text style={styles.buttonText}>Bring it in</Text></Press>
          <Press label="Cancel" onPress={clear} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Cancel</Text></Press>
        </View>
      )}
      {!busy && lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
      {/* never beside another file's preview: Undo must be about the lines it stands with */}
      {/* the question stands where Undo was and its buttons under it, so a second tap in the same place answers nothing */}
      {ask && !plan && !busy && (
        <View ref={choices} collapsable={false} onLayout={inSight} style={{ gap: 10 }}>
          <Text accessibilityLiveRegion="polite" style={styles.h}>{ask.title}</Text>
          {ask.lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Press label="Keep it" onPress={clear} style={styles.button}><Text style={styles.buttonText}>Keep it</Text></Press>
            <Press label="Take it back" onPress={() => { clear(); if (e) void takeFileBack(e, ask.id); }} style={[styles.button, styles.quiet]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Take it back</Text></Press>
          </View>
        </View>
      )}
      {last && !ask && !plan && !busy && (
        <>
          {!!last.undo && wait?.on === 'undo' ? at('Looking at what goes…', styles.wide) : !!last.undo && <Press label="Undo" onPress={() => askFirst(last.undo!)} style={[styles.button, styles.quiet, styles.wide]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Undo</Text></Press>}
          {!!last.again && <Press label="Put it back" onPress={() => { if (e) void putFileBack(e, last.again!); }} style={[styles.button, styles.quiet, styles.wide]}><Text style={[styles.buttonText, { color: look.ink.ink }]}>Put it back</Text></Press>}
          {last.lines.map((l, i) => <Text key={i} style={styles.small}>{l}</Text>)}
        </>
      )}
      <AutoBackupRow onBring={fromCopy} reading={wait?.copy} />
    </View>
  );
}

/** The automatic backup: its state, where the copies go, on or off, and every saved copy to bring back (src/native/data/autoBackup.ts). */
function AutoBackupRow({ onBring, reading }: { onBring: (c: Copy) => void; /** the copy that was tapped */ reading?: string }) {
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
        const what = `${dayAndTime(c.at)} · ${countOf(c.live, 'record')} · ${c.place === 'app' ? 'in the app' : folderLabel(c.place)}${c.goneSince ? ' · not found' : ''}`;
        return <Press key={copyKey(c)} label={`Bring back the copy from ${what}`} onPress={() => onBring(c)} style={styles.copy}><Text style={styles.copyText}>{reading === copyKey(c) ? 'Reading it…' : what}</Text></Press>;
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
