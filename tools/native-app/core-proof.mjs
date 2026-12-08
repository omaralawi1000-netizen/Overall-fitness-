// Stage 0, checkpoint 2: the workout core's proofs on an emulator (MASTER-PLAN.md section 9: S1a, S1b, S1c).
//   node tools/native-app/core-proof.mjs emulator-5590 s1a|s1b|s1c|all
// Needs a test build installed (build-signed.bat --profile test --install emulator-NNNN): it has the core's adb door.
// Emulators only: it clears the test app's data and kills its processes. Results go to D:\aven2-build\proofs\.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', 'adb.exe');
const PKG = 'dev.aven2.test';
const [serial, gate = 'all'] = process.argv.slice(2);
if (!/^emulator-\d+$/.test(serial || '')) { console.error('Give an emulator serial (emulator-NNNN): this clears the test app and kills its processes.'); process.exit(1); }
const OUT = process.env.AVEN_PROOF_DIR || 'D:\\aven2-build\\proofs';

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function adb(...args) {
  const r = spawnSync(ADB, ['-s', serial, ...args], { encoding: 'utf8', timeout: 60_000 });
  return (r.stdout || '') + (r.stderr || '');
}
const sh = (cmd) => adb('shell', cmd).trim();
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;

/** A call through the test build's door to the core (CoreProvider/TestDoor). */
function door(method, arg) {
  const out = sh(`content call --uri content://${PKG}.coretest --method ${method}${arg === undefined ? '' : ` --arg ${q(arg)}`}`);
  const m = out.match(/json=([\s\S]*)\}\]\s*$/);
  if (!m) throw new Error(`door ${method}: ${out}`);
  return m[1] === 'null' ? null : JSON.parse(m[1]);
}
const pid = (name) => sh(`pidof ${name}`) || null;
const procs = () => ({ app: pid(PKG), core: pid(`${PKG}:core`) });
const kill = (name) => { const p = pid(name); if (p) sh(`kill -9 ${p}`); return p; };
const mono = () => Number(sh('cat /proc/uptime').split(' ')[0]) * 1000;

/** The workout notification as Android holds it (id 1), or null. */
function notification() {
  const d = sh('dumpsys notification --noredact');
  const i = d.indexOf(`pkg=${PKG} id=1 `);
  if (i < 0) return null;
  const block = d.slice(i, i + 6000).split(/\n\s{4}NotificationRecord\(/)[0];
  const pick = (re) => (block.match(re) || [])[1] || null;
  return {
    title: pick(/android\.title=String \(([^)]*)\)/), text: pick(/android\.text=String \(([^)]*)\)/), sub: pick(/android\.subText=String \(([^)]*)\)/),
    actions: [...block.matchAll(/\[\d+\] "([^"]+)" ->/g)].map((m) => m[1]),
    chronometer: /android\.showChronometer=Boolean \(true\)/.test(block), promoted: /PROMOTED_ONGOING|FLAG_PROMOTED/.test(block),
  };
}

/** The screen as the UI test tool sees it: the clickable things with their text and centre. */
function screen() {
  sh('uiautomator dump /sdcard/aven-ui.xml');
  const xml = sh('cat /sdcard/aven-ui.xml');
  return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)]
    .map((m) => ({ text: m[1] || m[2], x: (Number(m[3]) + Number(m[5])) >> 1, y: (Number(m[4]) + Number(m[6])) >> 1 }));
}
function tapText(label) {
  const hit = screen().find((n) => n.text.toLowerCase() === label.toLowerCase());
  if (!hit) return false;
  sh(`input tap ${hit.x} ${hit.y}`);
  return true;
}

const SETS = [
  { id: 's1', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 60, reps: 8 }, restSec: 20 },
  { id: 's2', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 20 },
  { id: 's3', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 20 },
  { id: 's4', slotId: 'x1', exerciseId: 'cable-row', exercise: 'Cable row', type: 'working', plan: { kg: 70, reps: 10 }, restSec: 20 },
];
let n = 0;
const send = (workoutId, command, params, forRev, source = 'screen') => door('send', JSON.stringify({ requestId: `p${Date.now()}-${n++}`, command, source, workoutId, forRev, params }));
const state = () => door('state');

function fresh() {
  sh(`am force-stop ${PKG}`);
  sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  sh('input keyevent KEYCODE_WAKEUP');
  sh('wm dismiss-keyguard');
}

const results = {};
const check = (gate, name, ok, detail) => {
  (results[gate] ??= []).push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${gate}: ${name}${detail === undefined ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

// ---- S1a: Done from the lock screen with no JavaScript running; an old button is refused ----------------------
function s1a() {
  fresh();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `s1a-${Date.now()}`;
  const a = send(w, 'workout.start', { title: 'Push', sets: SETS }, 0);
  check('S1a', 'the core starts the workout', a.status === 'accepted', a);
  sleep(1500);
  sh('input keyevent KEYCODE_HOME');
  const appPid = kill(PKG);
  sleep(800);
  const p = procs();
  check('S1a', 'no JavaScript running: the app\'s process is gone, the core\'s is alive', !p.app && !!p.core, { killed: appPid, ...p });
  sh('input keyevent KEYCODE_SLEEP');
  sleep(1000);
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(1500);
  const locked = sh('dumpsys window') .includes('mDreamingLockscreen=true') || /isKeyguardShowing=true|mShowingLockscreen=true|KeyguardShowing=true/.test(sh('dumpsys window policy'));
  check('S1a', 'the phone is locked (keyguard showing)', locked);
  const before = notification();
  check('S1a', 'the lock screen notification shows the set and a Done button', before && before.actions.includes('Done'), before);
  sh('cmd statusbar expand-notifications');
  sleep(1500);
  const tapped = tapText('Done');
  check('S1a', 'the real notification\'s Done was tapped', tapped, tapped ? undefined : screen().map((x) => x.text).filter(Boolean));
  sleep(1500);
  const s = state();
  check('S1a', 'set 1 saved by the core, revision 2', s.sets[0].done && s.rev === 2, { rev: s.rev, done: s.sets[0].done });
  const after = notification();
  check('S1a', 'the notification shows the next set and its rest counting down', after && after.title?.includes('set 2') && after.chronometer && after.actions.includes('+30'), after);
  check('S1a', 'still no JavaScript: the tap ran in the core alone', !procs().app, procs());
  const old = door('tapDrawn', '1/done');
  sleep(1200);
  const s2 = state();
  const log = door('log', '0').map((l) => l.what);
  check('S1a', 'a Done button kept from revision 1 is refused as stale, nothing changes', old.sent && s2.rev === 2 && !s2.sets[1].done && log.some((l) => /refused set\.done lock btn:.*:1:done: stale/.test(l)), { sent: old.sent, rev: s2.rev, log: log.filter((l) => /btn:/.test(l)) });
  sh('cmd statusbar collapse');
  sh('input keyevent KEYCODE_WAKEUP');
  sh('wm dismiss-keyguard');
  // the app opens: its JavaScript records the core's lines into history
  sh('logcat -c');
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(6000);
  const rec = recorded();
  check('S1a', 'on opening, the app records the lock-screen Done into history once', rec && rec.history[0]?.sets.filter((x) => x.done).length === 1, rec);
}

/** The last "[aven-core] recorded" line the app's JavaScript logged (test builds). */
function recorded() {
  const lines = adb('logcat', '-d', '-s', 'ReactNativeJS:V').split('\n').filter((l) => l.includes('[aven-core] recorded'));
  if (!lines.length) return null;
  return JSON.parse(lines.at(-1).slice(lines.at(-1).indexOf('{')));
}

const gates = { s1a };
mkdirSync(OUT, { recursive: true });
for (const g of gate === 'all' ? Object.keys(gates) : [gate]) {
  if (!gates[g]) { console.error(`No gate ${g}.`); process.exit(1); }
  gates[g]();
}
const file = join(OUT, `core-proof-${gate}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ serial, at: new Date().toISOString(), results, log: door('log', '0') }, null, 2));
const all = Object.values(results).flat();
console.log(`\n${all.filter((r) => r.ok).length} of ${all.length} checks passed. Record: ${file}`);
process.exit(all.every((r) => r.ok) ? 0 : 1);
