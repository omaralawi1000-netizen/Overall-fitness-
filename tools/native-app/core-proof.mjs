// Stage 0, checkpoint 2: the workout core's proofs on an emulator (MASTER-PLAN.md section 9: S1a, S1b, S1c).
//   node tools/native-app/core-proof.mjs emulator-5590 s1a|s1b|s1c|w1|w2|all   (w1, w2: the watch proving step)
// Needs a test build installed (build-signed.bat --profile test --install emulator-NNNN): it has the core's adb door.
// Emulators only: it clears the test app's data and kills its processes. Results go to D:\aven2-build\proofs\.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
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
// killing the app's process from the shell needs root (Google Play images refuse it, and so did a plain shell on the
// Android 17 image): userdebug emulators give it with adb root
if (adb('shell', 'whoami').trim() !== 'root') { adb('root'); sleep(4000); adb('wait-for-device'); }
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;

/** A call through the test build's door to the core (CoreProvider/TestDoor). */
function door(method, arg) {
  let out = '';
  // adb now and then answers with nothing when the PC is busy (a build running): ask again before giving up
  for (let i = 0; i < 3 && !out; i++) out = sh(`content call --uri content://${PKG}.coretest --method ${method}${arg === undefined ? '' : ` --arg ${q(arg)}`}`);
  const m = out.match(/json=([\s\S]*)\}\]\s*$/);
  if (!m) throw new Error(`door ${method}: ${out}`);
  return m[1] === 'null' ? null : JSON.parse(m[1]);
}
const pid = (name) => sh(`pidof ${name}`) || null;
const procs = () => ({ app: pid(PKG), core: pid(`${PKG}:core`) });
const kill = (name) => { const p = pid(name); if (p) sh(`kill -9 ${p}`); return p; };
const mono = () => Number(sh('cat /proc/uptime').split(' ')[0]) * 1000;

/** Android's record of one of the test app's notifications (1 = the workout, 2 = the rest-over alert). */
const shownRe = (id) => new RegExp(`pkg=${PKG.replaceAll('.', '\\.')} user=\\S+ id=${id} `);
/** The workout notification as Android holds it (id 1), or null. With another id: that one. */
function notification(id = 1) {
  const d = sh('dumpsys notification --noredact');
  const i = d.search(shownRe(id));
  if (i < 0) return null;
  const block = d.slice(i, i + 8000).split(/\n\s{4}NotificationRecord\(/)[0];
  const pick = (re) => (block.match(re) || [])[1] || null;
  return {
    channel: pick(/Notification\(channel=(\S+)/), title: pick(/android\.title=String \(([^)]*)\)/), text: pick(/android\.text=String \(([^)]*)\)/), sub: pick(/android\.subText=String \(([^)]*)\)/),
    actions: [...block.matchAll(/\[\d+\] "([^"]+)" ->/g)].map((m) => m[1]),
    chronometer: /android\.showChronometer=Boolean \(true\)/.test(block), countdown: /android\.chronometerCountDown=Boolean \(true\)/.test(block),
    promoted: /PROMOTED_ONGOING/.test(block), lockScreen: /\bvis=PUBLIC\b/.test(block),
  };
}

/** The screen as the UI test tool sees it: the clickable things with their text and centre. */
function screen() {
  sh('rm -f /sdcard/aven-ui.xml'); // a dump that fails must not leave the last one to be read
  // Android lists only a screen that stands still for a second, which a countdown never does: it stops while it is read
  door('still', '1');
  sleep(1000);
  sh('uiautomator dump /sdcard/aven-ui.xml');
  door('still', '0');
  sleep(500);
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

/**
 * Tap a notification button without unlocking. Android 17's lock screen may show notifications only as icons in a pill;
 * tapping the pill, or pulling down from the top, opens the shade over the lock screen, where the buttons are. Android 16
 * keeps a quiet notification folded, so its Expand arrow comes first. A picture is kept of every try that didn't find it.
 */
function tapOnLockScreen(label) {
  const tries = [
    () => {},
    () => { const pill = screen().find((n) => /Aven 2 notification/.test(n.text)); if (pill) sh(`input tap ${pill.x} ${pill.y}`); },
    () => sh('input swipe 540 30 540 1600 300'),
    () => { sh('cmd statusbar collapse'); sleep(1000); sh('cmd statusbar expand-notifications'); },
  ];
  for (const [i, open] of tries.entries()) {
    open();
    sleep(1500);
    if (tapText(label)) return true;
    for (let k = 0; k < 4; k++) { // other apps' notifications may be folded too
      const arrow = screen().find((n) => /^expand$/i.test(n.text));
      if (!arrow) break;
      sh(`input tap ${arrow.x} ${arrow.y}`);
      sleep(1500);
      if (tapText(label)) return true;
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `core-proof-lock-${i + 1}.png`), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
    console.log(`      try ${i + 1}, no ${label}: ${JSON.stringify(screen().map((n) => n.text).filter(Boolean))}`);
  }
  return false;
}
/** Whether this phone lets Aven into its live bar (Android 16 and up, where the bar is switched on). */
const hasLiveUpdates = () => door('live').live;

const SETS = [
  { id: 's1', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 60, reps: 8 }, restSec: 20 },
  { id: 's2', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 20 },
  { id: 's3', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 20 },
  { id: 's4', slotId: 'x1', exerciseId: 'cable-row', exercise: 'Cable row', type: 'working', plan: { kg: 70, reps: 10 }, restSec: 20 },
];
let n = 0;
const send = (workoutId, command, params, forRev, source = 'screen') => door('send', JSON.stringify({ requestId: `p${Date.now()}-${n++}`, command, source, workoutId, forRev, params }));
const state = () => door('state');
const rev = () => state().rev;
/**
 * Start a workout, and let the open app take it into history and hand it back as it keeps it (its own names for the
 * exercises, its language), which moves the revision on. Everything after counts from there.
 */
function begin(w, sets = SETS) {
  const a = send(w, 'workout.start', { title: 'Push', sets }, 0);
  settle();
  return a;
}
/** Wait until the app and the core have nothing more to tell each other. */
function settle() {
  for (let i = 0, last = -1; i < 10; i++) { sleep(1500); const seq = state()?.seq; if (seq === last) return; last = seq; }
}

function fresh() {
  sh(`am force-stop ${PKG}`);
  sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  sh('locksettings set-disabled false'); // a swipe lock, so the lock screen shows after the screen goes off
  sh('input keyevent KEYCODE_WAKEUP');
  sh('wm dismiss-keyguard');
}

const results = {};
const check = (gate, name, ok, detail) => {
  (results[gate] ??= []).push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${gate}: ${name}${detail === undefined ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

// ---- S1a: Done, +30 and Skip on the lock screen with no JavaScript running; an old button is refused; history gets it all once ----
function s1a() {
  fresh();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `s1a-${Date.now()}`;
  const a = begin(w, SETS.map((x) => ({ ...x, restSec: 900 }))); // finding +30 and Skip on the screen takes minutes on GitHub's machine
  check('S1a', 'the core starts the workout', a.status === 'accepted', a);
  const r = rev();
  check('S1a', 'the open app took it into history and handed it over as its own', door('lines', w).some((l) => l.command === 'workout.adopt') && state().lang === 'en', { rev: r, lines: door('lines', w).map((l) => l.command) });
  sh('input keyevent KEYCODE_HOME');
  const appPid = kill(PKG);
  sleep(800);
  const p = procs();
  check('S1a', 'no JavaScript running: the app\'s process is gone, the core\'s is alive', !p.app && !!p.core, { killed: appPid, ...p });
  sh('input keyevent KEYCODE_SLEEP');
  sleep(1000);
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(1500);
  const isLocked = () => /isKeyguardShowing=true/.test(sh('dumpsys window'));
  check('S1a', 'the phone is locked (keyguard showing)', isLocked());
  const before = notification();
  check('S1a', 'the lock screen notification shows set 1 and a Done button', before && before.text === 'Set 1 · 60 kg × 8' && before.actions.includes('Done'), before);
  const tapped = tapOnLockScreen('Done');
  check('S1a', 'the real notification\'s Done was tapped, the phone still locked', tapped && isLocked(), tapped ? undefined : screen().map((x) => x.text).filter(Boolean));
  sleep(1500);
  const s = state();
  check('S1a', 'set 1 saved by the core, one revision on', s.sets[0].done && s.rev === r + 1, { rev: s.rev, done: s.sets[0].done });
  const after = notification();
  // folded, as a locked phone shows it: the time left and Done beside it, in our own layout, which can't be in Android's live bar
  sh('input keyevent KEYCODE_SLEEP');
  sleep(1000);
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(1500);
  const sight = screen(), left = sight.find((x) => /^Rest \d+:\d\d · /.test(x.text)), beside = left && sight.find((x) => /^done$/i.test(x.text) && Math.abs(x.y - left.y) < 120);
  writeFileSync(join(OUT, 'core-proof-locked-rest.png'), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
  check('S1a', 'in a rest the locked phone shows the time left and Done beside it, nothing unfolded', isLocked() && !!beside, { left, beside, ...(beside ? {} : { words: sight.map((x) => x.text).filter(Boolean) }) });
  check('S1a', 'the notification shows the next set, on the lock screen', after && after.text?.startsWith('Set 2') && !after.promoted && after.actions.includes('+30') && after.actions.includes('Skip') && after.lockScreen, after);
  check('S1a', 'still no JavaScript: the tap ran in the core alone', !procs().app, procs());
  // the first Done tapped again (a double tap, a stale shade): the same request id, so the first answer, nothing moves
  const old = door('tapDrawn', `${r}/done`);
  sleep(1200);
  const s2 = state();
  const doneLines = () => door('lines', w).filter((l) => l.command === 'set.done').length;
  check('S1a', 'the first Done tapped again changes nothing', old.sent && s2.rev === r + 1 && !s2.sets[1].done && doneLines() === 1, { sent: old.sent, rev: s2.rev, doneLines: doneLines() });
  // a request made at the first revision with a new id (another surface still showing set 1) is refused as stale
  const stale = send(w, 'set.done', { setId: 's1' }, r, 'lock');
  check('S1a', 'a request made against the first revision is refused as stale', stale.status === 'refused' && stale.reason === 'stale' && rev() === r + 1, stale);
  const ends = state().rest?.endsAtMono;
  const more = tapOnLockScreen('+30');
  sleep(1200);
  check('S1a', '+30 on the locked phone: the same rest, 30 s longer, one alarm', more && isLocked() && state().rest?.endsAtMono === ends + 30_000 && door('armed', state().rest.ticket).armed, { ends, now: state().rest });
  const skip = tapOnLockScreen('Skip');
  sleep(1200);
  check('S1a', 'Skip on the locked phone: no rest, Done for set 2 still there', skip && isLocked() && !state().rest && notification()?.actions.join() === 'Done', notification());
  const second = tapOnLockScreen('Done');
  sleep(1200);
  check('S1a', 'Done on the locked phone again: set 2, still no JavaScript', second && !!state().sets[1].done && doneLines() === 2 && !procs().app, { rev: rev(), doneLines: doneLines() });
  sh('cmd statusbar collapse');
  sh('input keyevent KEYCODE_WAKEUP');
  sh('wm dismiss-keyguard');
  // the app opens: its JavaScript records the core's lines into history
  sh('logcat -c');
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(6000);
  const rec = recorded();
  const inHistory = (x) => x?.history[0]?.sets.filter((y) => y.done).map((y) => y.id).join();
  check('S1a', 'on opening, the app records both lock-screen Dones into history, once each', inHistory(rec) === 's1,s2', rec);
  settle();
  check('S1a', 'and the two agree: nothing left to record, the same sets done', door('unrecorded').length === 0 && state().sets.filter((x) => x.done).map((x) => x.id).join() === 's1,s2' && doneLines() === 2, { left: door('unrecorded').length, rev: rev() });
  // with Aven open in the background, a tap outside it is in history at once, without opening it
  sh('input keyevent KEYCODE_HOME');
  sleep(1500);
  sh('logcat -c');
  const third = door('tapDrawn', `${rev()}/done`);
  sleep(2500);
  check('S1a', 'with Aven in the background, Done is in history within seconds, unopened', third.sent && inHistory(recorded()) === 's1,s2,s3', recorded());
}

/**
 * ---- S1a, second part: the rest is over and he is still talking. In real time, about seven minutes, with the phone locked,
 * Aven gone and Android asleep: "Rest over", "Still resting?" two minutes later, "Still training?" at five, then nothing more,
 * and Finish there ends the workout in history too. ----
 */
function stillTalking() {
  fresh();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `talk-${Date.now()}`;
  begin(w);
  sh('input keyevent KEYCODE_HOME');
  kill(PKG);
  sh('input keyevent KEYCODE_SLEEP');
  sleep(1500);
  door('tapDrawn', `${rev()}/done`);
  sleep(1000);
  door('tapDrawn', `${rev()}/add30`); // long enough for "ten seconds left"
  sleep(1000);
  const { endsAtMono, ticket } = state().rest;
  const key = `${w}#${rev()}`;
  /** Until a card with these words is up; how long after the rest's end. The phone isn't touched meanwhile. */
  const said = (title, tillSec) => {
    while (mono() - endsAtMono < tillSec * 1000) {
      const n = notification(2);
      if (n?.title === title) return { sec: Math.round((mono() - endsAtMono) / 1000), n };
      sleep(2000);
    }
    return { sec: null, n: notification(2) };
  };
  const over = said('Rest over', 30);
  const soon = door('log', '0').map((l) => l.what).filter((l) => l.startsWith('rest almost over'));
  check('S1a', 'still talking: two short buzzes ten seconds before the end, once, phone asleep and Aven gone', soon.length === 1 && Number(soon[0].match(/(\d+) ms left$/)?.[1]) > 8_500,
    { soon, played: sh('dumpsys vibrator_manager').split('\n').filter((l) => l.includes(PKG)).slice(-4).map((l) => l.trim().slice(0, 300)) });
  sleep(2000); // the workout's own card is redrawn right after the alert
  const bar = notification();
  check('S1a', 'still talking: "Rest over" on the locked phone, Aven gone', over.sec !== null && !procs().app,
    { ...over, ticket, screen: adb('logcat', '-d', '-s', 'AvenCore').split('\n').filter((l) => l.includes('screen: ')).at(-1) ?? null }); // does it light: what the phone said
  check('S1a', 'still talking: one card with Done on the locked phone, live bar or not: the workout waits behind it, hidden there, and the two are not folded together',
    bar?.channel === 'aven.workout.behind' && !bar.lockScreen && !bar.promoted && !bar.actions.length && !/Aggregate_|ranker_group/.test(sh(`dumpsys notification --noredact | grep "pkg=${PKG} "`)),
    { live: hasLiveUpdates(), bar });
  sh('dumpsys battery unplug');
  const idle = sh('dumpsys deviceidle force-idle'); // Android itself refuses the deepest sleep while an alarm clock is near, which is why ours is one: this only asks
  const again = said('Still resting?', 160);
  check('S1a', 'still talking: two minutes over, "Still resting?", louder, with the phone asleep', again.sec !== null && again.sec >= 118 && again.sec <= 135 && again.n.channel === 'aven.rest-missed.alarm' && again.n.actions.join() === 'Done,+2 min', { ...again, idle });
  door('still', '1'); // the card is drawn once: its clock must stand still from the start to be read and tapped below
  const ask = said('Still training?', 340);
  check('S1a', 'still talking: five minutes over, "Still training?", and no alarm after it', ask.sec !== null && ask.sec >= 298 && ask.sec <= 315 && ask.n.actions.join() === 'Done,+2 min,Finish' && !door('armed', `${key}!1`).armed && !door('armed', `${key}!2`).armed, ask);
  sh('dumpsys deviceidle unforce');
  sh('dumpsys battery reset');
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(1500);
  writeFileSync(join(OUT, 'core-proof-still-training.png'), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
  // a look at the phone for something else, and locked again: what he has seen leaves a lock screen, the workout may not
  sh('wm dismiss-keyguard');
  // Android says he unlocked it when it gets round to it: after 2.5 s here (23 Dec). The reminder goes first and the workout's own card is
  // drawn after it, by its service: more than half a second later on a slow phone (27 Dec)
  let own = null;
  for (let i = 0; i < 15 && (notification(2) || (own = notification())?.channel !== 'aven.workout.2'); i++) sleep(1000);
  sleep(500);
  own = notification();
  check('S1a', 'still talking: unlocked, the reminder gives way to the workout\'s own card with the same buttons', !notification(2) && own?.lockScreen && own.channel === 'aven.workout.2' && own.actions.join() === 'Done,+2 min,Finish', own);
  sh('input keyevent KEYCODE_SLEEP');
  sleep(1500);
  const back = notification();
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(1500);
  const there = screen(), says = there.find((x) => /^Still training\? · /.test(x.text)), press = says && there.find((x) => /^done$/i.test(x.text) && Math.abs(x.y - says.y) < 120);
  check('S1a', 'still talking: locked again, still that one card, now with Done in sight', !notification(2) && back?.lockScreen && back.channel === 'aven.workout.2' && !back.promoted && back.actions.join() === 'Done,+2 min,Finish' && !!press, { back, says, press });
  writeFileSync(join(OUT, 'core-proof-locked-again.png'), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
  const tapped = /isKeyguardShowing=true/.test(sh('dumpsys window')) && tapOnLockScreen('Finish');
  sleep(1500);
  const saved = notification(3);
  check('S1a', 'still talking: locked again, Finish is still there; it ends the workout, says it is saved, and takes the rest away',
    tapped && state().status === 'finished' && saved?.title === 'Workout saved' && !notification(1) && !notification(2), { tapped, status: state().status, saved });
  sh('cmd statusbar collapse');
  sh('wm dismiss-keyguard');
  openApp();
  const h = recorded()?.history[0];
  check('S1a', 'still talking: and in history it is finished, with its set', h?.id === w && h.state === 'finished' && h.sets.filter((x) => x.done).length === 1, h);
}

/** The last "[aven-core] recorded" line the app's JavaScript logged (test builds). */
function recorded() {
  const lines = adb('logcat', '-d', '-s', 'ReactNativeJS:V').split('\n').filter((l) => l.includes('[aven-core] recorded'));
  if (!lines.length) return null;
  return JSON.parse(lines.at(-1).slice(lines.at(-1).indexOf('{')));
}

/** What Android holds for the test app without waking it: processes, notifications (ids), alarms. */
function outside() {
  const notes = sh('dumpsys notification --noredact');
  const alarms = sh(`dumpsys alarm | grep -c ${PKG}`);
  return { ...procs(), workoutShown: shownRe(1).test(notes), alertShown: shownRe(2).test(notes), alarmEntries: Number(alarms) || 0 };
}
const openApp = () => { sh('logcat -c'); sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`); sleep(6000); };

/** Open, start, do set 1 from the screen: a 20 s rest is running and its alarm armed. Returns the workout id. */
function midRest(tag) {
  fresh();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `${tag}-${Date.now()}`;
  begin(w);
  const d = send(w, 'set.done', { setId: 's1' }, rev());
  if (d.status !== 'accepted') throw new Error(`${tag}: set 1 not saved ${JSON.stringify(d)}`);
  return w;
}

// ---- S1b: every way Android or the person can stop the app during a rest --------------------------------------
const WAYS = {
  // the person swipes the app away in recent apps
  // (a quick fling: the launcher ignores a slow injected drag)
  swipe: () => {
    sh('input keyevent KEYCODE_APP_SWITCH');
    sleep(2500);
    sh('input swipe 540 1000 540 50 80');
    sleep(1500);
    if (sh('dumpsys activity recents').includes(`A=${sh(`cmd package list packages -U ${PKG}`).match(/uid:(\d+)/)?.[1] ?? 'none'}:${PKG}`)) throw new Error('swipe: the card is still in recent apps');
    sh('input keyevent KEYCODE_HOME');
  },
  // Android ends both processes for memory (what the low-memory killer does: no warning, no callbacks)
  memory: () => { sh('input keyevent KEYCODE_HOME'); kill(PKG); kill(`${PKG}:core`); },
  // Stop in the notification shade's Active apps list (Android 13+ task manager)
  'stop-app': () => { sh('input keyevent KEYCODE_HOME'); sh(`cmd activity stop-app ${PKG}`); },
  // Force stop in the app's settings page
  'force-stop': () => { sh('input keyevent KEYCODE_HOME'); sh(`am force-stop ${PKG}`); },
};
function s1b(only) {
  for (const [way, act] of Object.entries(WAYS)) {
    if (only && way !== only) continue;
    const w = midRest(`s1b-${way}`);
    const doneAt = Date.now();
    act();
    sleep(3000);
    const soon = outside();
    // the rest is 20 s: wait past its end, looking only from outside so nothing wakes the app
    while (Date.now() - doneAt < 30_000) sleep(1000);
    const late = outside();
    const recents = sh('dumpsys activity recents').includes(PKG);
    const entry = { soon, late, inRecents: recents };
    // now reopen: the way back in must put everything right and record set 1 once
    openApp();
    const s = state();
    const rec = recorded();
    const log = door('log', '0').map((l) => l.what);
    entry.after = { rev: s?.rev, rest: s?.rest ?? null, recorded: rec };
    entry.log = log.filter((l) => !/^line .* from screen/.test(l));
    const alarmRan = log.some((l) => /alarm .* went off/.test(l));
    const repaired = log.some((l) => /^repair .*ran out unrecorded|too late|still owed/.test(l));
    check('S1b', `${way}: the rest ended on time, or was put right on opening`, (alarmRan || repaired) && s?.rest?.phase === 'settled', entry);
    check('S1b', `${way}: set 1 is in history exactly once after opening`, rec && rec.history[0]?.sets.filter((x) => x.done).length === 1, rec);
    check('S1b', `${way}: the workout notification is back after opening`, outside().workoutShown);
    console.log(`      ${way}: 3 s after: ${JSON.stringify(soon)}; at 30 s: ${JSON.stringify(late)}; alarm ran by itself: ${alarmRan}; put right on opening: ${repaired}`);
    void w;
  }
}

// ---- S1c: the core dies at every hand-over; nothing is lost, doubled or left ringing ------------------------------
// Each cut: the point the core dies at, the step that dies there, and how many of each line history must end with.
// A step from a person is sent twice with the same request id (the same drawn button tapped again); the rest's own
// steps die inside the alarm and are finished by the next way back in.
const tap = (w, command, params, forRev) => ({ requestId: `btn:${w}:${forRev}:${command}`, command, source: 'lock', workoutId: w, forRev, params });
const CUTS = [
  { point: 'after-save:workout.start', start: true, want: { 'workout.start': 1 } },
  ...['before-arm', 'after-arm', 'after-save', 'after-cancel', 'after-notify'].map((at) => ({ point: `${at}:set.done`, step: (w, r) => tap(w, 'set.done', { setId: 's2' }, r), want: { 'set.done': 2 } })),
  { point: 'before-arm:set.adjust', step: (w, r) => tap(w, 'set.adjust', { setId: 's2', kg: 85 }, r), want: { 'set.adjust': 1 } },
  { point: 'after-save:set.adjust', step: (w, r) => tap(w, 'set.adjust', { setId: 's2', kg: 85 }, r), want: { 'set.adjust': 1 } },
  // an edit comes only from the screen (the core refuses it from the lock screen), sent twice with the same id
  { point: 'after-save:workout.edit', step: (w, r) => ({ ...tap(w, 'workout.edit', { sets: SETS.slice(0, 3) }, r), requestId: `edit:${w}`, source: 'screen' }), want: { 'workout.edit': 1 } },
  ...['after-arm', 'after-save', 'after-cancel'].map((at) => ({ point: `${at}:rest.add`, step: (w, r) => tap(w, 'rest.add', { sec: 30 }, r), want: { 'rest.add': 1 } })),
  { point: 'after-save:rest.alarm', rest: true, want: { 'rest.alarm': 1, 'rest.alerted': 1 }, asks: [1, 1] },
  { point: 'before-ask', rest: true, want: { 'rest.alarm': 1, 'rest.alerted': 1 }, asks: [1, 1] },
  // asked, but the crash came before that was saved: inside the window one more ask is expected (a second chime)
  { point: 'after-ask', rest: true, want: { 'rest.alarm': 1, 'rest.alerted': 1 }, asks: [2, 2] },
  { point: 'after-save:rest.alerted', rest: true, want: { 'rest.alarm': 1, 'rest.alerted': 1 }, asks: [1, 1] },
  { point: 'after-save:workout.finish', step: (w, r) => tap(w, 'workout.finish', {}, r), want: { 'workout.finish': 1 }, ends: true },
];
const raw = (request) => sh(`content call --uri content://${PKG}.coretest --method send --arg ${q(JSON.stringify(request))}`);
function s1c(only) {
  for (const cut of CUTS.filter((c) => !only || c.point.includes(only))) {
    let w;
    if (cut.start) {
      fresh();
      sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
      sleep(4000);
      w = `s1c-start-${Date.now()}`;
    } else w = midRest(`s1c-${cut.point}`);
    door('crashAt', cut.point);
    const request = cut.start ? { requestId: `start-${w}`, command: 'workout.start', source: 'screen', workoutId: w, forRev: 0, params: { title: 'Push', sets: SETS } } : cut.step?.(w, rev());
    if (request) raw(request);
    else { const until = Date.now() + 25_000; while (Date.now() < until) sleep(1000); }
    sleep(1500);
    const diedAt = pid(`${PKG}:core`);
    // look once without reopening anything: does the core come back by itself (the service's restart)?
    sleep(8000);
    const cameBack = !!pid(`${PKG}:core`);
    const firstLook = { state: state(), log: door('log', '0').map((l) => l.what) };
    const died = firstLook.log.includes(`crash ${cut.point}`);
    // then the person tries again (same button, same id) and the app opens: the ways back in
    if (request) door('send', JSON.stringify(request));
    door('repair', 'proof');
    // a 20 s rest can end while the check reads; if it ends within 5 s, wait for it, so every read sees the same moment
    const pre = state();
    if (pre?.rest?.phase === 'running' && pre.rest.endsAtMono - mono() < 5000) sleep(Math.max(0, pre.rest.endsAtMono - mono()) + 2000);
    const s = state();
    const lines = door('lines', w);
    const log = door('log', '0').map((l) => l.what);
    const count = (c) => lines.filter((l) => l.command === c).length;
    const asked = log.filter((l) => l.startsWith('asked Android to alert')).length;
    const seqs = lines.map((l) => l.seq);
    const inOrder = seqs.every((x, i) => x === i + 1);
    const wantOk = Object.entries(cut.want).every(([c, k]) => count(c) === k) && (cut.start || count('set.done') === (cut.want['set.done'] ?? 1));
    const armedOk = s.rest?.phase !== 'running' || door('armed', s.rest.ticket).armed;
    // one ask per rest that ended (a rest can run out while the check waits), except inside the ask window (after-ask)
    const asksOk = cut.asks ? asked >= cut.asks[0] && asked <= cut.asks[1] : asked === count('rest.alerted');
    const endOk = cut.ends ? s.status === 'finished' && !outside().workoutShown : outside().workoutShown;
    check('S1c', `cut ${cut.point}: each thing once, in order, alarm matches, ${cut.ends ? 'let go' : 'shown'}`, died && wantOk && inOrder && armedOk && asksOk && endOk,
      { why: { died, wantOk, inOrder, armedOk, asksOk, endOk }, died, diedAt: diedAt ? 'still alive' : 'dead', cameBackUnaided: cameBack, lines: lines.map((l) => `${l.seq} ${l.command}`), rest: s.rest ?? null, asked, status: s.status,
        firstLook: { rev: firstLook.state?.rev, rest: firstLook.state?.rest?.phase ?? null }, log: log.filter((l) => !/from screen/.test(l)) });
  }
}

// ---- W1: the wrist's Done reaches the core (the watch proving step) ------------------------------------------------
// Each watch message goes through the door's "wrist" method, which is exactly what the Data Layer listener calls
// (Wrist.handle); the transport itself is proven on his paired phone and watch (watch-proof.mjs link-proof).
function w1() {
  fresh();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `w1-${Date.now()}`;
  begin(w);
  const r = rev();
  sh('input keyevent KEYCODE_HOME');
  sleep(1500);
  const killed = kill(PKG);
  sleep(1000);
  check('W1', 'no JavaScript running: the app\'s process is gone, the core\'s is alive', !procs().app && !!procs().core, { killed, ...procs() });
  const wrist = (msg) => door('wrist', JSON.stringify(msg));
  const dones = (setId) => door('lines', w).filter((l) => l.command === 'set.done' && l.effect?.setId === setId).length;
  const ask = wrist({ requestId: 'ask-1', ask: 'state' });
  check('W1', 'the watch asks: the workout, its revision, set 1 next, nothing changed', ask.state?.rev === r && ask.state.next?.setId === 's1' && !ask.answer && rev() === r, ask);
  const done = { requestId: `w-${w}-1`, command: 'set.done', workoutId: w, forRev: r, params: { setId: 's1' } };
  const a1 = wrist(done);
  const s1 = state();
  check('W1', 'Done from the watch: set 1 recorded once, the rest started, no JavaScript running',
    a1.answer?.status === 'accepted' && s1.rev === r + 1 && s1.rest?.phase === 'running' && dones('s1') === 1 && !procs().app, { answer: a1.answer, rev: s1.rev, rest: s1.rest?.phase, ...procs() });
  check('W1', 'the reply gives the watch the new rest (its end time) and set 2 next', a1.state?.rest?.phase === 'running' && a1.state.rest.endsAtWall === s1.rest.endsAtWall && a1.state.next?.setId === 's2' && a1.state.done === 1, a1.state);
  const line = door('lines', w).find((l) => l.command === 'set.done');
  check('W1', 'the line says it came from the watch', line?.source === 'watch', line);
  const n1 = notification();
  check('W1', 'the phone\'s notification moves on too (set 2, the rest counting down)', n1?.text?.startsWith('Set 2') && n1.countdown, n1);
  // the same message again: a double tap, or the watch resending because the answer crossed it
  const a2 = wrist(done);
  check('W1', 'the same Done again (same requestId) counts once', rev() === r + 1 && dones('s1') === 1 && dones('s2') === 0, a2.answer);
  // a Done for set 1 with a new id, made at the first revision (another surface still showing set 1)
  const a3 = wrist({ ...done, requestId: `w-${w}-stale` });
  check('W1', 'a stale Done (made at the first revision) is refused, and the reply shows the workout as it is', a3.answer?.status === 'refused' && a3.answer.reason === 'stale' && a3.state?.rev === r + 1 && rev() === r + 1, a3);
  // offline then back: the watch held its Done for set 2; nothing changed meanwhile, so it goes through once
  const held = { requestId: `w-${w}-2`, command: 'set.done', workoutId: w, forRev: r + 1, params: { setId: 's2' } };
  sleep(5000);
  const a4 = wrist(held);
  const a4b = wrist(held);
  check('W1', 'offline then back: the held Done is recorded once, even sent twice', a4.answer?.status === 'accepted' && rev() === r + 2 && dones('s2') === 1, { first: a4.answer, again: a4b.answer });
  // offline then back, but set 3 was done on the phone meanwhile: the watch's held Done is stale
  const fromLock = send(w, 'set.done', { setId: 's3' }, r + 2, 'lock');
  const a5 = wrist({ requestId: `w-${w}-3`, command: 'set.done', workoutId: w, forRev: r + 2, params: { setId: 's3' } });
  check('W1', 'offline then back after a Done on the phone: the watch\'s Done is refused, set 3 counted once, set 4 untouched',
    fromLock.status === 'accepted' && a5.answer?.status === 'refused' && a5.answer.reason === 'stale' && dones('s3') === 1 && dones('s4') === 0, { fromLock, answer: a5.answer });
  check('W1', 'and the watch is told the workout as it is (set 4 next)', a5.state?.rev === r + 3 && a5.state.next?.setId === 's4', a5.state);
  const all = door('lines', w);
  const steps = all.filter((l) => !l.command.startsWith('rest.') && l.command !== 'workout.adopt').map((l) => `${l.command} ${l.effect?.setId ?? ''} ${l.source}`.replace('  ', ' '));
  check('W1', 'the core\'s lines are in order with nothing doubled (start, s1 watch, s2 watch, s3 lock)', all.every((l, i) => l.seq === i + 1)
    && steps.join('|') === 'workout.start screen|set.done s1 watch|set.done s2 watch|set.done s3 lock', all.map((l) => `${l.seq} ${l.command} ${l.effect?.setId ?? ''} ${l.source}`));
  // the app opens: its JavaScript records the watch's Done into history like any other
  openApp();
  const rec = recorded();
  check('W1', 'on opening, the app records the three Dones into history once each', rec && rec.history[0]?.sets.filter((x) => x.done).length === 3, rec);
  // a second pass (the review of 10 Dec found recording stalled after the first): set 4 from the watch, the app closed
  // and opened again; history must carry on
  sh('input keyevent KEYCODE_HOME');
  sleep(1500);
  kill(PKG);
  sleep(1000);
  const a6 = wrist({ requestId: `w-${w}-4`, command: 'set.done', workoutId: w, forRev: rev(), params: { setId: 's4' } });
  openApp();
  const rec2 = recorded();
  check('W1', 'a second opening records the next watch Done too (recording carries on after its first pass)',
    a6.answer?.status === 'accepted' && rec2 && rec2.history[0]?.sets.filter((x) => x.done).length === 4 && !Object.values(rec2.done).some((d) => d.parked), rec2);
}

// ---- W2: the rest-over alert with the app killed: on the alarm volume, with a Done for the next set ----------------
function w2() {
  const w = midRest('w2');
  const r = rev();
  sh('input keyevent KEYCODE_HOME');
  kill(PKG);
  const until = Date.now() + 30_000;
  while (Date.now() < until && !shownRe(2).test(sh('dumpsys notification --noredact'))) sleep(1000);
  const d = sh('dumpsys notification --noredact');
  const i = d.search(shownRe(2));
  const block = i < 0 ? '' : d.slice(i, i + 6000).split(/\n\s{4}NotificationRecord\(/)[0];
  const channel = (block.match(/channel=(\S+)/) || [])[1];
  const actions = [...block.matchAll(/\[\d+\] "([^"]+)" ->/g)].map((m) => m[1]);
  check('W2', 'the alert shows on its channel with a Done for set 2', i >= 0 && channel === 'aven.rest-over.alarm' && actions.join() === 'Done', { channel, actions });
  const usage = d.match(/mId='aven\.rest-over\.alarm'[^\n]*?mAudioAttributes=[^\n]*?usage=(\w+)/);
  check('W2', 'the channel\'s sound plays as an alarm', usage?.[1] === 'USAGE_ALARM', usage?.[1]);
  const tapped = tapOnLockScreen('Done') || (sh('input keyevent KEYCODE_WAKEUP'), sh('cmd statusbar expand-notifications'), sleep(1500), tapText('Done'));
  sleep(1500);
  const s = state();
  check('W2', 'Done records set 2 once, starts the next rest, and the alert is gone', tapped && s.rev === r + 1 && door('lines', w).filter((l) => l.command === 'set.done' && l.effect?.setId === 's2').length === 1 && s.rest?.phase === 'running' && !outside().alertShown,
    { tapped, rev: s.rev, rest: s.rest?.phase });
  sh('cmd statusbar collapse');
}

const gates = { s1a: () => { s1a(); stillTalking(); }, s1b, s1c, w1, w2 };
mkdirSync(OUT, { recursive: true });
for (const g of gate === 'all' ? Object.keys(gates) : [gate]) {
  const [name, part] = g.includes(':') ? [g.slice(0, g.indexOf(':')), g.slice(g.indexOf(':') + 1)] : [g];
  if (!gates[name]) { console.error(`No gate ${g}.`); process.exit(1); }
  gates[name](part);
}
const file = join(OUT, `core-proof-${gate.replaceAll(':', '-')}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ serial, at: new Date().toISOString(), results, log: door('log', '0') }, null, 2));
const all = Object.values(results).flat();
console.log(`\n${all.filter((r) => r.ok).length} of ${all.length} checks passed. Record: ${file}`);
process.exit(all.every((r) => r.ok) ? 0 : 1);
