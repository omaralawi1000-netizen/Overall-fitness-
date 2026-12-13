// Stage 0, checkpoint 3: the workout core's proofs on Omar's phone (MASTER-PLAN.md section 9: S1d, S1e, P1, the
// Samsung cases of S1b, and the log for V1). Every run needs his yes. It only ever touches the test app
// (dev.aven2.test, its own id and key): never Aven 2, never his lock settings. What it fakes for a test (battery
// unplugged, deep idle) it always puts back.
//   node tools/native-app/phone-proof.mjs <serial> install <test.apk>
//   node tools/native-app/phone-proof.mjs <serial> run <idle|clock|awake> <normal|deep-idle|unplugged> [rests, e.g. 60,90,120]
//   node tools/native-app/phone-proof.mjs <serial> p1            the lock screen: what shows, which buttons work locked
//   node tools/native-app/phone-proof.mjs <serial> rest <sec> [notification|alarm] [done]   a workout for V1 and S1b by hand; the
//                                                     rest-over's sound stream, and a Done on the alert
//   AVEN_WATCH=<watch> node tools/native-app/phone-proof.mjs <serial> wrist [notification|alarm]   W1, W3, a wrist Done, a superseded one
//   node tools/native-app/phone-proof.mjs <serial> check         timings, processes and the notification of the last workout
//   node tools/native-app/phone-proof.mjs <serial> force-stop    S1b's force stop, by script
//   node tools/native-app/phone-proof.mjs <serial> night [sec]   unattended: clock and awake, a 31-min rest, S1e if unplugged
//   node tools/native-app/phone-proof.mjs <serial> collect       read runs the link dropped on, from the phone's journal
// Records go to D:\aven2-build\proofs\phone-proof-*.json.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', 'adb.exe');
const PKG = 'dev.aven2.test';
const OUT = process.env.AVEN_PROOF_DIR || 'D:\\aven2-build\\proofs';
const [serial, gate, ...args] = process.argv.slice(2);
if (!serial || !gate) { console.error('Usage: see the top of phone-proof.mjs.'); process.exit(1); }
mkdirSync(OUT, { recursive: true });
const LAST = join(OUT, 'phone-proof-last-workout.txt');

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function adb(...a) {
  const r = spawnSync(ADB, ['-s', serial, ...a], { encoding: 'utf8', timeout: 120_000, maxBuffer: 64 << 20 });
  return (r.stdout || '') + (r.stderr || '');
}
const sh = (cmd) => adb('shell', cmd).trim();
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;
function door(method, arg) {
  let out = '';
  for (let i = 0; i < 4 && !/json=/.test(out); i++) {
    if (i) { adb('reconnect'); sleep(3000); }
    out = sh(`content call --uri content://${PKG}.coretest --method ${method}${arg === undefined ? '' : ` --arg ${q(arg)}`}`);
  }
  const m = out.match(/json=([\s\S]*)\}\]\s*$/);
  if (!m) throw new Error(`door ${method}: ${out}`);
  return m[1] === 'null' ? null : JSON.parse(m[1]);
}
let n = 0;
const send = (w, command, params, forRev, source = 'screen') =>
  door('send', JSON.stringify({ requestId: `p${Date.now()}-${n++}`, command, source, workoutId: w, forRev, params }));
const pid = (name) => sh(`pidof ${name}`) || null;
const procs = () => ({ app: pid(PKG), core: pid(`${PKG}:core`) });
const phone = () => ({
  charging: /mCharging=true/.test(sh('dumpsys deviceidle')),
  power: (sh('dumpsys battery').match(/(AC|USB|Wireless) powered: true/) || [null, 'none'])[1],
  battery: Number((sh('dumpsys battery').match(/level: (\d+)/) || [])[1]),
  wakefulness: (sh('dumpsys power').match(/mWakefulness=(\w+)/) || [])[1],
  idle: (sh('dumpsys deviceidle').match(/mState=(\w+)/) || [])[1],
  keyguard: /isKeyguardShowing=true/.test(sh('dumpsys window')),
  android: sh('getprop ro.build.version.release'), oneui: sh('getprop ro.build.version.oneui'), build: sh('getprop ro.build.display.id'),
});

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};
const note = (name, detail) => { results.push({ name, note: true, detail }); console.log(`NOTE  ${name}  ${JSON.stringify(detail)}`); };

/** A workout of one exercise per set, so each rest can have its own length (rests between sets, in seconds). */
const setsFor = (rests) => [...rests, 0].map((r, i) => ({ id: `s${i + 1}`, slotId: `x${i}`, exerciseId: `test-${i}`, exercise: `Test ${i + 1}`,
  type: 'working', plan: { kg: 50 + 5 * i, reps: 8 }, restSec: r }));

/**
 * A fresh workout. Normally the test app's data is cleared first; with keep (an unattended chain) the last workout is
 * finished instead, so every earlier run's journal stays on the phone for `collect` if the Wi-Fi link drops.
 */
function startWorkout(tag, rests, autoNext, keep = false) {
  const was = keep ? door('state') : null;
  if (keep) { if (was?.status === 'running') send(was.workoutId, 'workout.finish', {}, was.rev); } else {
    sh(`am force-stop ${PKG}`);
    const cleared = sh(`pm clear ${PKG}`);
    sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
    sleep(3000); // Android sends a cleared app "boot completed": let it land before the workout exists
    // OnePlus refuses pm clear from the shell (CLEAR_APP_USER_DATA): finish the last workout instead
    if (!/Success/.test(cleared)) {
      for (let i = 0; i < 3; i++) {
        const s = door('state');
        if (s?.status !== 'running') break;
        const f = send(s.workoutId, 'workout.finish', {}, s.rev);
        if (f.status !== 'accepted') console.log(`finishing ${s.workoutId}: ${JSON.stringify(f)}`);
        sleep(1000);
      }
    }
  }
  // a workout starts from the open app, which is what lets the core start its foreground service
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  const w = `${tag}-${Date.now()}`;
  const a = send(w, 'workout.start', { title: 'Test workout', sets: setsFor(rests) }, 0);
  if (a.status !== 'accepted') throw new Error(`start: ${JSON.stringify(a)}`);
  door('autoNext', String(autoNext));
  sleep(1500);
  sh('input keyevent KEYCODE_HOME');
  sleep(1500);
  sh(`am kill ${PKG}`); // the app's process (its JavaScript) goes; the core's, holding the workout service, stays
  sleep(1000);
  writeFileSync(LAST, w);
  return w;
}

/**
 * Per rest: when it was due (the Done's alarm), when the core woke for it (the rest.alarm step), and when it asked
 * Android to sound and buzz (its log). The 2-second bar is measured on the asking, as the plan says.
 */
function timings(w) {
  const lines = door('lines', w);
  const log = door('log', '0');
  return lines.filter((l) => l.command === 'set.done' && l.effect?.arm).map((l) => {
    const { ticket, atMono } = l.effect.arm;
    const woke = lines.find((x) => x.command === 'rest.alarm' && x.effect?.rest?.ticket === ticket);
    const asked = log.find((x) => x.what === `asked Android to alert for ${ticket}`);
    return {
      set: l.effect.setId, dueMono: atMono, by: woke ? String(woke.requestId).split(':')[0] : null,
      wokeMs: woke ? woke.atMono - atMono : null, askedMs: asked ? asked.atMono - atMono : null,
      ok: !!asked && asked.atMono - atMono >= 0 && asked.atMono - atMono <= 2000,
    };
  });
}

function save(name, extra = {}) {
  const file = join(OUT, `phone-proof-${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify({ serial, gate: name, at: new Date().toISOString(), results, ...extra }, null, 2));
  console.log(`\n${results.filter((r) => r.ok).length} of ${results.filter((r) => !r.note).length} checks passed. Record: ${file}`);
}

// ---- install: the test build only ----------------------------------------------------------------------------------
function install(apk) {
  const rec = apk && existsSync(apk.replace(/\.apk$/, '.json')) ? JSON.parse(readFileSync(apk.replace(/\.apk$/, '.json'), 'utf8')) : null;
  const id = rec && (rec.appId || rec.applicationId || rec.id);
  if (!rec || !JSON.stringify(rec).includes(`"${PKG}"`)) throw new Error(`Only the test build (${PKG}) goes on his phone; its record says ${id}.`);
  const r = adb('install', '-r', '-g', apk); // -g: OnePlus refuses pm grant from the shell afterwards
  check('the test build installs (its own id, never Aven 2)', /Success/.test(r), r.trim().split('\n').at(-1));
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  note('exact alarms', { wake: door('wake'), appop: sh(`appops get ${PKG} SCHEDULE_EXACT_ALARM`),
    declared: (sh(`dumpsys package ${PKG}`).match(/android\.permission\.\w*EXACT_ALARM[^\n]*/g) || []) });
  note('phone', phone());
  save('install');
}

// ---- S1d / S1e: a run of rests, nothing talking to the phone until it is over -----------------------------------------
function run(method, condition, restsArg = '60,90,120,60,90,120', mode = '') {
  const keep = mode === 'keep';
  if (!['idle', 'clock', 'awake'].includes(method)) throw new Error('method: idle, clock or awake');
  if (!['normal', 'deep-idle', 'unplugged'].includes(condition)) throw new Error('condition: normal, deep-idle or unplugged');
  const rests = restsArg.split(',').map(Number);
  const before = phone();
  if (condition === 'unplugged' && before.charging) throw new Error('The phone is charging: S1e needs it off the charger.');
  door('wake', method);
  const w = startWorkout(`run-${method}-${condition}`, rests, rests.length - 1, keep);
  const d = send(w, 'set.done', { setId: 's1' }, 1);
  if (d.status !== 'accepted') throw new Error(`Done: ${JSON.stringify(d)}`);
  sh('input keyevent KEYCODE_SLEEP');
  let faked = false;
  try {
    if (condition === 'deep-idle') {
      if (keep) throw new Error('Forced deep idle needs the link to put it back: never in an unattended chain.');
      faked = true;
      sh('dumpsys battery unplug');
      note('forced deep idle', sh('dumpsys deviceidle force-idle'));
    }
    sleep(1500);
    note('at the start', { ...phone(), ...procs() });
    const total = rests.reduce((a, b) => a + b, 0) * 1000 + 20_000;
    console.log(`Running ${rests.length} rests (${Math.round(total / 60000)} min). Nothing talks to the phone until then.`);
    sleep(total);
  } finally {
    if (faked) { sh('dumpsys deviceidle unforce'); sh('dumpsys battery reset'); }
  }
  let t;
  try { t = timings(w); } catch (err) {
    pending({ w, method, condition, rests, before });
    throw new Error(`could not collect ${w} (kept on the phone; run collect later): ${err}`);
  }
  judge(method, condition, rests, t);
  note('after', { ...phone(), ...procs() });
  save(`run-${method}-${condition}`, { method, condition, rests, before, timings: t, log: door('log', '0') });
}

const PENDING = join(OUT, 'phone-proof-pending.json');
const pending = (r) => writeFileSync(PENDING, JSON.stringify([...(existsSync(PENDING) ? JSON.parse(readFileSync(PENDING, 'utf8')) : []), r], null, 2));
function judge(method, condition, rests, t) {
  for (const r of t) check(`${method}, ${condition}: rest after ${r.set} asked to alert within 2 s`, r.ok, r);
  check(`${method}, ${condition}: all ${rests.length} rests ended`, t.length === rests.length && t.every((r) => r.askedMs !== null), { ended: t.filter((r) => r.askedMs !== null).length });
}

/** Runs whose results could not be read when they ended: read them now from the phone's own journal and log. */
function collect() {
  const list = existsSync(PENDING) ? JSON.parse(readFileSync(PENDING, 'utf8')) : [];
  for (const p of list) judge(p.method, p.condition, p.rests, timings(p.w));
  save('collect', { runs: list });
  writeFileSync(PENDING, '[]');
}

/**
 * Unattended (overnight): the other wake methods under normal lock, one rest after 30 untouched minutes, and S1e if
 * the phone is off the charger. Nothing faked, so a dropped link changes nothing on the phone; each run's journal stays
 * there (keep) for `collect`.
 */
function night(rest = '60') {
  const six = Array(6).fill(rest).join(',');
  const steps = [['clock', 'normal', six], ['awake', 'normal', six], ['idle', 'normal', '1860'], ['idle', 'unplugged', six]];
  for (const [m, c, r] of steps) {
    if (c === 'unplugged' && phone().charging) { note('S1e skipped: the phone is on the charger', true); continue; }
    console.log(`\n=== ${m} ${c} ${new Date().toISOString()}`);
    results.length = 0;
    try { run(m, c, r, 'keep'); } catch (err) { console.log(`FAIL  ${m} ${c}: ${err}`); }
  }
}

// ---- P1: the lock screen ----------------------------------------------------------------------------------------------
// Evidence keeps only the test app's own notification and the Now Bar: the shade also holds his other apps'
// notifications, so screenshots are cropped to the workout notification and no other text is recorded.
/** The screen as the screen reader sees it; asked again (the ticking countdown can make a read fail) until want matches. */
function screen(want = /./) {
  let nodes = [];
  for (let i = 0; i < 5; i++) {
    sh('rm -f /sdcard/aven-ui.xml');
    sh('uiautomator dump /sdcard/aven-ui.xml');
    nodes = read(sh('cat /sdcard/aven-ui.xml'));
    sh('rm -f /sdcard/aven-ui.xml');
    if (nodes.some((x) => want.test(x.text))) break;
    sleep(1000);
  }
  return nodes;
}
function read(xml) {
  return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)]
    .map((m) => ({ text: m[1] || m[2], x: (Number(m[3]) + Number(m[5])) >> 1, y: (Number(m[4]) + Number(m[6])) >> 1, top: Number(m[4]), bottom: Number(m[6]) }));
}
/** A screenshot cut to rows top..bottom (the workout notification, or the Now Bar), saved beside the records. */
function shot(name, top, bottom) {
  const full = join(OUT, `phone-proof-p1-${name}-full.png`);
  const file = join(OUT, `phone-proof-p1-${name}.png`);
  const r = spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20, timeout: 60_000 });
  writeFileSync(full, r.stdout);
  spawnSync('python', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]);t,b=int(sys.argv[3]),int(sys.argv[4]);im.crop((0,max(0,t),im.width,min(im.height,b))).save(sys.argv[2])', full, file, String(top), String(bottom)]);
  spawnSync('python', ['-c', 'import os,sys;os.remove(sys.argv[1])', full]);
  return file;
}
function notification() {
  const dump = sh('dumpsys notification --noredact');
  const at = [...dump.matchAll(new RegExp(`NotificationRecord\\([^\\n]*pkg=${PKG.replaceAll('.', '\\.')} user=\\S+ id=1 `, 'g'))][0]?.index;
  if (at === undefined) return null;
  const block = dump.slice(at, at + 8000).split(/\n\s{4}NotificationRecord\(/)[0];
  return {
    title: (block.match(/android\.title=String \(([^)]*)\)/) || [])[1] || null,
    actions: [...block.matchAll(/\[\d+\] "([^"]+)" ->/g)].map((m) => m[1]), promoted: /PROMOTED_ONGOING/.test(block),
    lockScreen: /\bvis=PUBLIC\b/.test(block), countdown: /android\.chronometerCountDown=Boolean \(true\)/.test(block),
  };
}
/** Our notification's rows in the shade: from its title to just below its buttons. */
function ours(nodes) {
  const title = nodes.find((x) => /^Test \d+ · set \d+ of \d+$/.test(x.text));
  const done = nodes.find((x) => x.text === 'Done');
  return title && done ? [title.top - 60, done.bottom + 40] : null;
}
function p1() {
  const w = startWorkout('p1', [90, 90, 90], 0);
  send(w, 'set.done', { setId: 's1' }, 1);
  sleep(1500);
  sh('input keyevent KEYCODE_SLEEP');
  sleep(2500);
  sh('input keyevent KEYCODE_WAKEUP');
  sleep(2500);
  const ph = phone();
  check('P1: the phone is locked (lock screen showing)', ph.keyguard, ph);
  const nf = notification();
  check('P1: Android holds the workout notification, public on the lock screen, counting down', nf?.lockScreen && nf?.countdown, nf);
  check('P1: Android promotes it (a Live Update)', nf?.promoted, nf?.promoted);
  const lock = screen();
  const bar = lock.filter((x) => x.top > 2600 && x.text && !/%|until full|Lock screen|Collapsed/.test(x.text));
  note('the Now Bar holds (bottom of the lock screen)', bar.map((x) => x.text));
  const nowBar = bar.some((x) => /Test \d|Rest|set \d/.test(x.text));
  note('the workout is in the Now Bar', nowBar);
  const shots = [shot('now-bar', 2600, 3120)];
  // the shade over the lock screen, where the buttons are
  sh('input keyevent KEYCODE_WAKEUP'); sleep(800); sh('cmd statusbar expand-notifications'); // the lock screen goes dark about 10 s after waking
  sleep(2000);
  const shade = screen(/^Done$/);
  const rows = ours(shade);
  check('P1: the shade over the lock screen shows the workout with Done, +30 and Skip', !!rows && ['Done', '+30', 'Skip'].every((l) => shade.some((x) => x.text === l)), { found: !!rows });
  if (rows) shots.push(shot('shade', ...rows));
  const buttons = {};
  for (const label of ['+30', 'Done', 'Skip']) {
    sh('input keyevent KEYCODE_WAKEUP'); sleep(800); sh('cmd statusbar expand-notifications'); // the lock screen goes dark about 10 s after waking
    sleep(1500);
    const before = door('state');
    const hit = screen(new RegExp('^' + label.replace('+', '\\+') + '$')).find((x) => x.text === label);
    if (!hit) { buttons[label] = 'missing'; continue; }
    // finding the button can take several screen reads, and the OnePlus lock screen goes dark meanwhile: a tap on the
    // dark screen only wakes it (Done "did nothing" twice on 13 Dec; woken first, it worked locked)
    sh('input keyevent KEYCODE_WAKEUP'); sleep(400);
    sh(`input tap ${hit.x} ${hit.y}`);
    sleep(2500);
    const after = door('state');
    const win = sh('dumpsys window');
    const locked = /isKeyguardShowing=true/.test(win);
    const bouncer = /mCurrentFocus=[^\n]*(Bouncer|bouncer)/.test(win);
    buttons[label] = after.rev > before.rev ? (locked ? 'works locked' : 'worked, but the phone unlocked') : bouncer ? 'needs unlock' : 'nothing happened';
    if (bouncer) { sh('input keyevent KEYCODE_BACK'); sleep(1000); }
  }
  for (const label of ['+30', 'Done', 'Skip']) check(`P1: ${label} works on the locked phone`, buttons[label] === 'works locked', buttons[label]);
  sh('cmd statusbar collapse');
  sh('input keyevent KEYCODE_SLEEP');
  save('p1', { workout: w, notification: nf, nowBar: bar.map((x) => x.text), buttons, shots });
}

// ---- by hand: V1 and S1b's Samsung cases --------------------------------------------------------------------------------
/** sound: notification | alarm (the rest-over's stream, to feel both on vibrate); done: a Done on the rest-over alert. */
function rest(sec = '60', sound = 'notification', done = '') {
  const w = startWorkout('hand', [Number(sec), Number(sec), Number(sec)], 0);
  door('alertTry', JSON.stringify({ sound, done: done === 'done' }));
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(3000);
  sh('input keyevent KEYCODE_HOME');
  sleep(1000);
  sh(`am kill ${PKG}`);
  sleep(1000);
  note('workout started; the app\'s process killed, the core\'s kept', { workout: w, alert: { sound, done: done === 'done' }, ...procs() });
}

// ---- the rest-over's two sound streams, read from the phone's own records, and the alert's Done on the locked phone ----
/** This phone's vibrations for the test app since a wall time: [{ at, usage, ms }]. */
function vibrations(sinceWall) {
  const day = new Date(sinceWall);
  return sh('dumpsys vibrator_manager').split('\n').filter((l) => l.includes(`Notification (${PKG}`) || (l.includes(PKG) && /usage:/.test(l))).map((l) => {
    const m = l.match(/(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d+)/);
    const at = m ? new Date(day.getFullYear(), +m[1] - 1, +m[2], +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
    return { at, usage: (l.match(/usage: (\w+)/) || [])[1], ms: Number((l.match(/duration:\s*(\d+)ms/) || [])[1]), status: (l.match(/\|\s*(finished|cancelled\w*|\w+)\s*\|\s*duration/) || [])[1] };
  }).filter((v) => v.at >= sinceWall - 2000);
}
const alerts = (w) => door('log', '0').filter((x) => x.what.startsWith(`asked Android to alert for ${w}#`));
function waitAlert(w, n, ms) { const until = Date.now() + ms; while (Date.now() < until) { if (alerts(w).length >= n) return alerts(w)[n - 1]; sleep(1500); } return null; }
function sounds() {
  const ringer = (sh('dumpsys audio').match(/mode \(internal\) = (\w+)/) || [])[1];
  note('his ringer mode (read, never changed)', ringer);
  const w = startWorkout('sounds', [30, 30, 30], 0);
  door('alertTry', JSON.stringify({ sound: 'notification', done: true }));
  const t0 = wallNow();
  send(w, 'set.done', { setId: 's1' }, 1, 'lock');
  sh('input keyevent KEYCODE_SLEEP');
  const a1 = waitAlert(w, 1, 60_000);
  sleep(4000);
  const v1 = vibrations(a1?.atWall ?? t0);
  check('rest-over 1 (notification sound): asked on time and the phone buzzed', a1 && v1.length > 0, { ringer, asked: a1?.what, vibrations: v1 });
  // its Done, tapped in the shade over the lock screen
  const before = door('state').rev;
  let done = null, lockedAtTap = null, seen = [];
  // the lock screen goes dark about 10 s after waking: wake, open the shade, find and tap at once; try again if it missed
  for (let i = 0; i < 3 && door('state').rev === before; i++) {
    sh('input keyevent KEYCODE_WAKEUP'); sleep(800); sh('cmd statusbar expand-notifications'); sleep(1500);
    const shade = screen(/^Rest over$/);
    const title = shade.find((x) => x.text === 'Rest over');
    done = title && shade.filter((x) => x.text === 'Done' && x.top > title.top).sort((a, b) => a.top - b.top)[0];
    seen = title ? shade.filter((x) => x.top >= title.top - 50 && x.top < title.top + 400).map((x) => x.text).filter(Boolean) : [];
    lockedAtTap = /isKeyguardShowing=true/.test(sh('dumpsys window'));
    if (done) sh(`input tap ${done.x} ${done.y}`);
    sleep(2500);
  }
  note('the Rest over alert in the shade (its own row only)', { seen, lockedAtTap });
  const s = door('state');
  const locked = /isKeyguardShowing=true/.test(sh('dumpsys window'));
  const s2 = door('lines', w).filter((l) => l.command === 'set.done' && l.effect?.setId === 's2');
  check('the Rest over alert\'s Done records set 2 once, with the phone locked', done && s.rev === before + 1 && s2.length === 1 && locked && s.rest?.phase === 'running',
    { found: !!done, rev: [before, s.rev], set2: s2.map((l) => l.source), locked });
  sh('cmd statusbar collapse');
  door('alertTry', JSON.stringify({ sound: 'alarm', done: true }));
  sh('input keyevent KEYCODE_SLEEP');
  const a2 = waitAlert(w, 2, 60_000);
  sleep(4000);
  const v2 = vibrations(a2?.atWall ?? t0).filter((v) => v.at >= (a2?.atWall ?? 0) - 2000);
  check('rest-over 2 (alarm sound): asked on time and the phone buzzed', a2 && v2.length > 0, { asked: a2?.what, vibrations: v2 });
  note('the two buzzes as the phone played them', { notification: v1.map((v) => v.usage), alarm: v2.map((v) => v.usage) });
  door('alertTry', '{}');
  send(w, 'workout.finish', {}, door('state').rev);
  save('sounds', { workout: w, ringer, log: door('log', '0') });
}

// ---- S1b's Samsung cases, done by script through Samsung's own screens: swipe away, and Active apps' Stop --------------
// Only the test app's own rows are read into the record; his other apps' names are never kept.
function samsungWay(way) {
  const w = startWorkout(`s1b-${way}`, [40, 40], 0);
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`); // the test app on top, so its card is the one in front
  sleep(3000);
  const d = send(w, 'set.done', { setId: 's1' }, 1);
  if (d.status !== 'accepted') throw new Error(`Done: ${JSON.stringify(d)}`);
  const doneAt = Date.now();
  let acted = false, detail = {};
  if (way === 'swipe') {
    sh('input keyevent KEYCODE_APP_SWITCH');
    sleep(2500);
    const cards = screen(/Aven 2 test/).filter((x) => /Aven 2 test/.test(x.text));
    const card = cards[0];
    if (card) { sh(`input swipe ${card.x} 1600 ${card.x} 100 120`); sleep(2000); }
    const uid = (sh(`cmd package list packages -U ${PKG}`).match(/uid:(\d+)/) || [])[1];
    acted = !!card && !sh('dumpsys activity recents').includes(`A=${uid}:${PKG}`);
    detail = { cardFound: !!card };
    sh('input keyevent KEYCODE_HOME');
  } else {
    sh('input keyevent KEYCODE_HOME');
    sleep(1000);
    sh('cmd statusbar expand-settings');
    sleep(2000);
    const panel = screen(/active/i);
    const opener = panel.find((x) => /\d+\s+apps? active|active apps/i.test(x.text));
    if (opener) { sh(`input tap ${opener.x} ${opener.y}`); sleep(2000); }
    const list = screen(/Aven 2 test/);
    const row = list.find((x) => x.text === 'Aven 2 test');
    const stop = row && list.filter((x) => /^Stop$/i.test(x.text) && Math.abs(x.y - row.y) < 120)[0];
    if (stop) { sh(`input tap ${stop.x} ${stop.y}`); sleep(1500); }
    const confirm = stop && screen(/^(OK|Stop)$/i).find((x) => /^(OK|Stop)$/i.test(x.text) && x.y > stop.y + 150);
    if (confirm) { sh(`input tap ${confirm.x} ${confirm.y}`); sleep(1500); }
    acted = !!stop;
    detail = { panelButton: !!opener, row: !!row, stop: !!stop, confirmed: !!confirm };
    sh('cmd statusbar collapse');
    sh('input keyevent KEYCODE_HOME');
  }
  sleep(2000);
  const soon = procs();
  check(`S1b ${way}: done through Samsung's own screen`, acted, detail);
  // the 40 s rest: wait past its end, looking only from outside
  while (Date.now() - doneAt < 50_000) sleep(1000);
  const vib = vibrations(Date.now() - 60_000);
  const late = procs();
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(5000);
  sh('input keyevent KEYCODE_HOME');
  const log = door('log', '0').map((x) => x.what);
  const st = door('state');
  const ringOnTime = log.some((x) => /asked Android to alert/.test(x)) && vib.length > 0;
  check(`S1b ${way}: the rest-over still sounded on time, or was put right on opening`, ringOnTime || log.some((x) => /^repair .*(ran out unrecorded|too late|still owed)/.test(x)),
    { soon, late, buzzed: vib.map((v) => v.usage), alertedByItself: ringOnTime });
  check(`S1b ${way}: on opening, set 1 is done once and the notification is back`, st?.sets?.[0]?.done && door('lines', w).filter((l) => l.command === 'set.done').length === 1 && !!notification(), { rev: st?.rev, rest: st?.rest?.phase });
  send(w, 'workout.finish', {}, door('state').rev);
  save(`s1b-${way}`, { workout: w, log: door('log', '0') });
}

// ---- the watch (W1, W3, a wrist Done, a superseded wrist Done) -----------------------------------------------------
// His watch over Wi-Fi debugging (AVEN_WATCH=<serial>). On the watch only the test app's own notifications are looked
// at: a block is kept only if it carries the test workout's own words, so his other notifications are never recorded.
const WATCH = process.env.AVEN_WATCH;
const wsh = (cmd) => spawnSync(ADB, ['-s', WATCH, 'shell', cmd], { encoding: 'utf8', timeout: 30_000 }).stdout || '';
function onWatch() {
  const d = wsh('dumpsys notification --noredact');
  return d.split(/\n\s{4}NotificationRecord\(/).filter((b) => /Rest over|Test workout|Test \d · set/.test(b)).map((b) => ({
    pkg: (b.match(/pkg=(\S+)/) || [])[1], title: (b.match(/android\.title=String \(([^)]*)\)/) || [])[1],
    actions: [...b.matchAll(/\[\d+\] "([^"]+)" ->/g)].map((m) => m[1]), postedWall: Number((b.match(/when=(\d+)/) || [])[1]) || null,
  }));
}
function watchTap(label) {
  wsh('input keyevent KEYCODE_WAKEUP');
  sleep(800);
  wsh('uiautomator dump /sdcard/wp.xml >/dev/null 2>&1');
  const xml = wsh('cat /sdcard/wp.xml; rm -f /sdcard/wp.xml');
  const node = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => n.includes(`text="${label}"`) || n.includes(`content-desc="${label}"`));
  const b = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (!b) return false;
  wsh(`input tap ${(+b[1] + +b[3]) >> 1} ${(+b[2] + +b[4]) >> 1}`);
  return true;
}
const wallNow = () => Number(sh('date +%s%3N'));
function wristGate(sound = 'notification') {
  if (!WATCH) throw new Error('Set AVEN_WATCH to the watch\'s adb serial.');
  const w = startWorkout('wrist', [40, 40, 40], 0);
  door('alertTry', JSON.stringify({ sound, done: true }));
  const n = send(w, 'set.done', { setId: 's1' }, 1);
  sleep(4000);
  note('W1: the test app\'s notifications on the watch during the rest (the workout one is not expected)', onWatch());
  // W3: when the rest-over reaches the wrist, against when the phone asked
  const seen = (want) => { const until = Date.now() + 70_000; while (Date.now() < until) { const r = onWatch().find((x) => x.title === 'Rest over' && want(x)); if (r) return { ...r, seenWall: wallNow() }; sleep(1000); } return null; };
  const first = seen(() => true);
  const asked = door('log', '0').find((x) => x.what.startsWith('asked Android to alert'));
  check('W1/W3: the rest-over alert reaches the watch, with its Done', first && first.actions.includes('Done'), { onWatch: first, phoneAskedWall: asked?.atWall ?? null });
  // a wrist Done: tap it on the watch; set 2 must be recorded once by the phone's core
  const tapped = first && watchTap('Done');
  sleep(4000);
  const s2 = door('lines', w).filter((l) => l.command === 'set.done' && l.effect?.setId === 's2');
  check('the alert\'s Done tapped on the watch records set 2 once on the phone', tapped && s2.length === 1, { tapped, lines: s2.map((l) => `${l.seq} ${l.source}`) });
  // superseded: the next alert arrives on the watch, set 3 is done on the phone first, then the watch's Done is tapped
  const second = seen((x) => x.postedWall > (first?.postedWall ?? 0));
  const st = door('state');
  send(w, 'set.done', { setId: 's3' }, st.rev, 'lock');
  const tapped2 = second && watchTap('Done');
  sleep(4000);
  const lines = door('lines', w);
  const s3 = lines.filter((l) => l.command === 'set.done' && l.effect?.setId === 's3').length;
  const s4 = lines.filter((l) => l.command === 'set.done' && l.effect?.setId === 's4').length;
  const refused = door('log', '0').some((x) => /refused set\.done/.test(x.what) && /stale/.test(x.what));
  check('a superseded wrist Done (set 3 already done on the phone) is refused; set 3 once, set 4 untouched', tapped2 && s3 === 1 && s4 === 0 && refused, { tapped2, s3, s4, refused });
  send(w, 'workout.finish', {}, door('state').rev);
  save('wrist', { workout: w, sound, first: n, log: door('log', '0') });
}
function checkLast() {
  const w = readFileSync(LAST, 'utf8').trim();
  const t = timings(w);
  for (const r of t) check(`rest after ${r.set} asked to alert within 2 s`, r.ok, r);
  const lines = door('lines', w).map((l) => `${l.seq} ${l.command} ${l.source} ${l.effect?.setId ?? ''}`);
  note('steps', lines);
  note('now', { ...procs(), notification: notification(), ...phone() });
  save('check', { workout: w, timings: t, log: door('log', '0') });
}
function forceStop() {
  const from = Date.now(); // the journal keeps earlier runs' lines: only this run's count
  const w = startWorkout('force-stop', [40, 40], 0);
  send(w, 'set.done', { setId: 's1' }, 1);
  sleep(2000);
  sh(`am force-stop ${PKG}`);
  sleep(1000);
  check('S1b force stop: everything stops', !procs().app && !procs().core, procs());
  sleep(45_000);
  const log = door('log', '0').filter((x) => x.atWall >= from); // this call starts the core again, as opening the app would
  check('S1b force stop: the rest-over did not sound while stopped (Android cancelled the alarm)', !log.some((x) => /asked Android to alert/.test(x.what)), log.slice(-4));
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(4000);
  sh('input keyevent KEYCODE_HOME');
  const st = door('state');
  check('S1b force stop: on opening, the workout is there, set 1 done once', st?.sets?.[0]?.done && door('lines', w).filter((l) => l.command === 'set.done').length === 1, { rev: st?.rev, rest: st?.rest });
  check('S1b force stop: the notification is back', !!notification(), notification());
  save('force-stop', { workout: w, log: door('log', '0') });
}

const gates = { install: () => install(args[0]), run: () => run(...args), collect, night: () => night(args[0]), p1, rest: () => rest(...args), wrist: () => wristGate(args[0]), sounds, swipe: () => samsungWay('swipe'), 'active-stop': () => samsungWay('active-stop'), check: checkLast, 'force-stop': forceStop };
if (!gates[gate]) { console.error(`No gate ${gate}.`); process.exit(1); }
try { gates[gate](); } catch (err) { check(`${gate}: ran to the end`, false, String(err)); save(gate); process.exit(1); }
