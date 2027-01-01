// Stage 0, checkpoint 2: the backup rehearsals on an emulator (MASTER-PLAN.md section 9: E9a, E9c, E8a).
//   node tools/native-app/data-proof.mjs emulator-5590 e9a|e9c <test-build.apk>
//   node tools/native-app/data-proof.mjs emulator-5590 e8a <test-build.apk> <phone-build.apk> <export-only-update.apk>
//   node tools/native-app/data-proof.mjs emulator-5590 e8c <A.apk> <B.apk> <C.apk>   (today, additive change, recovery build)
//   node tools/native-app/data-proof.mjs emulator-5590 start <test-build.apk>         (the start-up test GitHub runs)
//   node tools/native-app/data-proof.mjs emulator-5590 thursday <test-build.apk> <the same with a higher number>
//                                                     (one ordinary day, tapped through the real screens; GitHub runs it)
//   node tools/native-app/data-proof.mjs emulator-5590 watch <test-build.apk> <fake-watch.apk>
//                                                     (Health Connect in and out, with a pretend watch; GitHub runs it)
//   node tools/native-app/data-proof.mjs emulator-5590 friends <test-build.apk>
//                                                     (the Coach's first talk from the first tap to the last, as three friends
//                                                     with no key, a picture of every question; GitHub runs it)
// Needs an emulator with root (adb root) and a test build (it has the proof runner, src/native/data/proofRunner.ts).
// Emulators only: it uninstalls and reinstalls the apps. Inputs: D:\aven2-build\proofs\data\ (made by
// tests/engine/proof-data.test.ts with AVEN_WRITE_PROOF_DATA=1; E8a's phone-build folder with the phone build's own
// engine, see docs/native-app.md "E8a"). Results go to D:\aven2-build\proofs\.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const TEST = 'dev.aven2.test';
const PHONE = 'dev.aven2.app';
let PKG = TEST;
const [serial, gate = 'e9a', apk, phoneApk, updateApk] = process.argv.slice(2);
if (!/^emulator-\d+$/.test(serial || '')) { console.error('Give an emulator serial (emulator-NNNN): this uninstalls the apps on it.'); process.exit(1); }
const OUT = process.env.AVEN_PROOF_DIR || 'D:\\aven2-build\\proofs';
const DATA = join(OUT, 'data');
const RUN = join(OUT, `data-proof-${gate}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(RUN, { recursive: true });

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function adb(...args) {
  const r = spawnSync(ADB, ['-s', serial, ...args], { encoding: 'utf8', timeout: 180_000, maxBuffer: 256 << 20 });
  return (r.stdout || '') + (r.stderr || '');
}
const sh = (cmd) => adb('shell', cmd).trim();
const proofDir = () => `/data/data/${PKG}/files/proof`;

/** Put a file into the app's own proof folder, owned and labelled as the app's (root on the emulator). */
function push(local, name) {
  adb('push', local, `/data/local/tmp/${name}`);
  const uid = sh(`stat -c %u /data/data/${PKG}`);
  sh(`mkdir -p ${proofDir()} && cp /data/local/tmp/${name} ${proofDir()}/${name} && chown -R ${uid}:${uid} ${proofDir()} && restorecon -R ${proofDir()} && rm /data/local/tmp/${name}`);
}
function pull(name, local) {
  const r = spawnSync(ADB, ['-s', serial, 'exec-out', `cat ${proofDir()}/${name}`], { maxBuffer: 256 << 20 });
  writeFileSync(local, r.stdout);
  return local;
}
let n = 0;
/** Ask the app for one step and wait for its answer. The app looks for a request when it comes to the front. */
function ask(action, file, extra = {}) {
  const id = `q${Date.now()}-${n++}`;
  const tmp = join(RUN, 'request.json');
  writeFileSync(tmp, JSON.stringify({ id, action, file, ...extra }));
  sh(`rm -f ${proofDir()}/result.json`);
  push(tmp, 'request.json');
  sh('input keyevent KEYCODE_HOME');
  sleep(800);
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  for (let i = 0; i < 120; i++) {
    sleep(1000);
    const t = sh(`cat ${proofDir()}/result.json 2>/dev/null`);
    if (t.startsWith('{')) { const r = JSON.parse(t); if (r.id === id) return r; }
  }
  // what the phone was doing instead: a picture, the page in front, and what Android holds against the app
  writeFileSync(join(RUN, `no-answer-${file || action}.png`), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
  throw new Error(`no answer to ${action} ${file}. Aven: ${appPid() || 'not running'}. In front: ${sh('dumpsys activity activities | grep -m1 -i resumed')}. Held against it: ${crashes().join(' | ') || 'nothing'}`);
}
/** `ask`: Android hasn't been asked about notifications yet, as on a phone Aven is new on. */
function cleanInstall(file = apk, { ask = false } = {}) {
  if (!file || !existsSync(file)) throw new Error(`No build at ${file}.`);
  adb('uninstall', PKG);
  const r = adb('install', file);
  if (!/Success/.test(r)) throw new Error(`install: ${r}`);
  if (!ask) sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  sh('wm dismiss-keyguard');
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(5000);
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : `  ${JSON.stringify(detail).slice(0, 600)}`}`);
};

/** Two backup files record for record: same ids, and each record the same apart from the listed fields. */
function compare(a, b, ignore = []) {
  const byId = (f) => new Map(f.records.map((r) => [`${r.kind}:${r.id}`, r]));
  const A = byId(a); const B = byId(b);
  const drop = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !ignore.includes(k)));
  const missing = [...A.keys()].filter((k) => !B.has(k));
  const extra = [...B.keys()].filter((k) => !A.has(k));
  const changed = [...A.keys()].filter((k) => B.has(k) && JSON.stringify(drop(A.get(k))) !== JSON.stringify(drop(B.get(k))));
  const fields = new Set();
  for (const k of changed.slice(0, 50)) for (const f of Object.keys({ ...A.get(k), ...B.get(k) })) if (JSON.stringify(A.get(k)[f]) !== JSON.stringify(B.get(k)[f])) fields.add(f);
  return { same: !missing.length && !extra.length && !changed.length, records: [A.size, B.size], missing: missing.slice(0, 10), extra: extra.slice(0, 10), changed: changed.length, changedFields: [...fields], example: changed[0] ? { file1: A.get(changed[0]), file2: B.get(changed[0]) } : undefined };
}
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

// ---- E9a: today's backup file: out, clean install, in -------------------------------------------------------
function e9a() {
  const made = join(DATA, 'made-up-aven2.json');
  if (!existsSync(made)) throw new Error(`No ${made}: run AVEN_WRITE_PROOF_DATA=1 npx vitest run tests/engine/proof-data.test.ts`);
  cleanInstall();
  // the made-up data goes in the way Omar brings a file in
  push(made, 'made-up.json');
  const setup = ask('in', 'made-up.json');
  check('E9a: ten weeks of made-up data brought in through "Bring in a backup"', setup.ok && setup.writes === read(made).records.length, setup);
  // today's file out
  const out1 = ask('out', 'out-1.json');
  const f1 = read(pull('out-1.json', join(RUN, 'out-1.json')));
  check('E9a: today\'s backup file saved out with every record', out1.ok && f1.records.length === read(made).records.length, { ...out1, made: read(made).records.length });
  // clean install, then the file back in
  cleanInstall();
  const empty = ask('out', 'empty.json');
  check('E9a: the clean install starts empty', empty.ok && empty.records === 0, empty);
  push(join(RUN, 'out-1.json'), 'out-1.json');
  const back = ask('in', 'out-1.json');
  check('E9a: the file comes back in on the clean install', back.ok && back.kind === 'aven2', back);
  const out2 = ask('out', 'out-2.json');
  const f2 = read(pull('out-2.json', join(RUN, 'out-2.json')));
  const c = compare(f1, f2);
  check('E9a: everything the file held is back, record for record', out2.ok && c.same, c);
  check('E9a: the counts per kind are the same', JSON.stringify(f1.counts) === JSON.stringify(f2.counts), { before: f1.counts, after: f2.counts });
}

// ---- shared by E9c and E8a ----------------------------------------------------------------------------------
const SQL = () => `/data/data/${PKG}/files/SQLite`;
/** Put a database file into the app's SQLite folder before it opens it (the app is stopped first). */
function seedDb(local, name) {
  sh(`am force-stop ${PKG}`);
  adb('push', local, `/data/local/tmp/${name}`);
  const uid = sh(`stat -c %u /data/data/${PKG}`);
  sh(`mkdir -p ${SQL()} && rm -f ${SQL()}/${name} ${SQL()}/${name}-wal ${SQL()}/${name}-shm && cp /data/local/tmp/${name} ${SQL()}/${name} && chown -R ${uid}:${uid} ${SQL()} && restorecon -R ${SQL()} && rm /data/local/tmp/${name}`);
}
/** The Coach's store item by item: every key, and every message of the conversation by id and text. */
function sameCoach(a = {}, b = {}) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const differ = keys.filter((k) => a[k] !== b[k]);
  const msgs = (x) => JSON.parse(x?.['a2:coach.msgs'] ?? '[]');
  const ma = msgs(a), mb = msgs(b);
  const lost = ma.filter((m) => !mb.some((n) => n.id === m.id && n.text === m.text && n.role === m.role)).map((m) => m.id);
  return { same: !differ.length && !lost.length && ma.length === mb.length, keys, differ, messages: [ma.length, mb.length], lost };
}
const logLines = (tag) => adb('logcat', '-d', '-s', 'ReactNativeJS:V').split('\n').filter((l) => l.includes(tag));

// ---- E9c: the expanded backup file ----------------------------------------------------------------------------
// The written list (MASTER-PLAN.md E9c): every kind of record, the Coach's conversation (with its ratings and spend),
// memory and ping history (records: memory, coachItem), settings (record), photos (none in the app yet).
function e9c() {
  const made = join(DATA, 'made-up-aven2.json');
  const coachDb = join(DATA, 'phone-build', 'aven2-coach.db');
  for (const f of [made, coachDb]) if (!existsSync(f)) throw new Error(`No ${f}.`);
  cleanInstall();
  // the made-up records and a Coach conversation, as a phone that has been used would hold them
  push(made, 'made-up.json');
  const setup = ask('in', 'made-up.json');
  check('E9c: the made-up records brought in', setup.ok, setup);
  seedDb(coachDb, 'aven2-coach.db');
  // a workout the core ran: start and set 1 go into history on open; set 2 is held back (the blocked line)
  const w = `e9c-${Date.now()}`;
  const sets = [1, 2, 3].map((i) => ({ id: `${w}-s${i}`, slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 0 }));
  const door = (request) => sh(`content call --uri content://${TEST}.coretest --method send --arg '${JSON.stringify(request)}'`);
  const req = (command, params, forRev) => ({ requestId: `e9c-${Date.now()}-${n++}`, command, source: 'screen', workoutId: w, forRev, params });
  door(req('workout.start', { title: 'Push', sets }, 0));
  door(req('set.done', { setId: sets[0].id }, 1));
  sh('logcat -c');
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(6000);
  const rec = logLines('[aven-core] recorded').at(-1) ?? '';
  check('E9c: the start and set 1 went into history on open', /"through":[2-9]/.test(rec), rec.slice(rec.indexOf('{')).slice(0, 300));
  push(join(RUN, 'request.json'), 'hold-recording'); // any file: while it is there, a test build leaves lines unrecorded
  // the app took the workout into history and handed it back as its own, so the revision and the lines have moved on
  const core = (method) => JSON.parse(sh(`content call --uri content://${TEST}.coretest --method ${method}`).match(/json=([\s\S]*)\}\]\s*$/)[1]);
  const at = core('state').seq;
  door(req('set.done', { setId: sets[1].id }, core('state').rev));
  const out1 = ask('out', 'full-1.json');
  const f1 = read(pull('full-1.json', join(RUN, 'full-1.json')));
  check('E9c: the file carries the Coach store, all four keys', out1.ok && sameCoach(f1.extras?.coach, f1.extras?.coach).keys.length === 4, out1.coachKeys);
  check('E9c: the file carries the held line, with history just before it', f1.extras?.journal?.lines?.length >= 1 && f1.extras?.journal?.after?.[w] === at, { lines: f1.extras?.journal?.lines?.length, after: f1.extras?.journal?.after });
  check('E9c: every kind of record is in the file', ['session', 'slot', 'set', 'exercise', 'activity', 'routine', 'plan', 'food', 'dayNote', 'water', 'bodyweight', 'measurement', 'sleep', 'healthDay', 'memory', 'coachItem', 'settings', 'foodItem'].every((k) => f1.counts[k] > 0), f1.counts);
  // a clean install takes it in
  cleanInstall();
  push(join(RUN, 'full-1.json'), 'full-1.json');
  const back = ask('in', 'full-1.json');
  check('E9c: the file comes in on a clean install; the Coach conversation comes back', back.ok && /came back/.test(back.note ?? ''), back);
  check('E9c: the held line is replayed into history, after where history stood', back.journal?.[w]?.through === at + 1, back.journal);
  const out2 = ask('out', 'full-2.json');
  const f2 = read(pull('full-2.json', join(RUN, 'full-2.json')));
  const c = compare(f1, f2, ['updatedAt']);
  const s2 = f2.records.find((r) => r.kind === 'set' && r.id === sets[1].id);
  check('E9c: every record is back; the only change is set 2 done (from the replayed line)', c.missing.length === 0 && c.extra.length === 0 && c.changed <= 2 && !!s2?.done, { ...c, s2done: s2?.done ?? null });
  check('E9c: the Coach conversation is back, item by item', sameCoach(f1.extras?.coach, f2.extras?.coach).same, sameCoach(f1.extras?.coach, f2.extras?.coach));
  // the same file again: nothing doubled, and the conversation here is kept
  push(join(RUN, 'full-1.json'), 'full-1.json');
  const again = ask('in', 'full-1.json');
  const out3 = ask('out', 'full-3.json');
  const f3 = read(pull('full-3.json', join(RUN, 'full-3.json')));
  const workoutSets = (f) => f.records.filter((r) => r.kind === 'set' && sets.some((s) => s.id === r.id) && !r.deleted).length;
  check('E9c: the same file twice doubles nothing', JSON.stringify(f3.counts) === JSON.stringify(f2.counts) && workoutSets(f3) === workoutSets(f2), { again: again.status, note: again.note, sets: [workoutSets(f2), workoutSets(f3)] });
  // an export cut short: a half file, and a whole-looking file with records missing, are both refused and change nothing
  const text = readFileSync(join(RUN, 'full-1.json'), 'utf8');
  writeFileSync(join(RUN, 'half.json'), text.slice(0, Math.floor(text.length / 2)));
  const short = JSON.parse(text); short.records = short.records.slice(0, Math.floor(short.records.length / 2));
  writeFileSync(join(RUN, 'short.json'), JSON.stringify(short));
  for (const f of ['half.json', 'short.json']) {
    push(join(RUN, f), f);
    const r = ask('in', f);
    check(`E9c: a cut-short file (${f}) is refused, with a reason`, r.ok === false && Array.isArray(r.lines) && r.lines.length > 0, r);
  }
  const out4 = ask('out', 'full-4.json');
  check('E9c: the refused files changed nothing', JSON.stringify(out4.counts) === JSON.stringify(f3.counts), { before: f3.counts, after: out4.counts });
}

// ---- E8a: the move, as the real chain --------------------------------------------------------------------------
function e8a() {
  const dir = join(DATA, 'phone-build');
  for (const f of [phoneApk, updateApk]) if (!f || !existsSync(f)) throw new Error('Give the phone build and the export-only update as the fourth and fifth arguments.');
  // 1. the build as installed on his phone today, holding realistic data (made with that build's own engine)
  PKG = PHONE;
  cleanInstall(phoneApk);
  seedDb(join(dir, 'aven2.db'), 'aven2.db');
  seedDb(join(dir, 'aven2-coach.db'), 'aven2-coach.db');
  sh('logcat -c');
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(8000);
  check('E8a: the phone\'s build opens its data and keeps running', !!sh(`pidof ${PKG}`), { crash: logLines('FATAL').slice(0, 3) });
  // 2. the same-id update that adds the fuller export, installed over the top
  const up = adb('install', '-r', updateApk);
  check('E8a: the export-only update installs over the phone\'s build (same id, same key, higher number)', /Success/.test(up), up.trim().split('\n').at(-1));
  // 3. the file out
  const out = ask('out', 'move.json');
  const f = read(pull('move.json', join(RUN, 'move.json')));
  const db = new DatabaseSync(join(dir, 'aven2.db'), { readOnly: true });
  const rows = db.prepare('select count(*) n from records').get().n; db.close();
  const kv = new DatabaseSync(join(dir, 'aven2-coach.db'), { readOnly: true });
  const coach = Object.fromEntries(kv.prepare('select key, value from storage').all().map((r) => [r.key, r.value])); kv.close();
  check('E8a: the file holds every record the phone build held', out.ok && f.records.length === rows, { file: f.records.length, database: rows });
  check('E8a: the file holds the Coach conversation, item by item', sameCoach(coach, f.extras?.coach).same, sameCoach(coach, f.extras?.coach));
  // 4. the final app takes it in on a clean install
  PKG = TEST;
  cleanInstall(apk);
  push(join(RUN, 'move.json'), 'move.json');
  const inn = ask('in', 'move.json');
  check('E8a: the final app takes the file in; the Coach conversation comes back', inn.ok && /came back/.test(inn.note ?? ''), inn);
  const out2 = ask('out', 'after.json');
  const g = read(pull('after.json', join(RUN, 'after.json')));
  const c = compare(f, g, ['updatedAt']);
  check('E8a: counts and contents equal, record for record', c.same && JSON.stringify(f.counts) === JSON.stringify(g.counts), c);
  check('E8a: the Coach conversation equal, item by item', sameCoach(f.extras?.coach, g.extras?.coach).same, sameCoach(f.extras?.coach, g.extras?.coach));
}


// ---- E8c: going back from a bad build ----------------------------------------------------------------------------
// A: today's code; B: the same code with an additive data-format change (a new kind, a new field on sets; same format
// number), a higher version; C: the recovery build, A's code with a higher version still. Arguments: A, B, C.
function e8c() {
  const [A, B, C] = [apk, phoneApk, updateApk];
  for (const f of [A, B, C]) if (!f || !existsSync(f)) throw new Error('Give builds A, B and C (third to fifth arguments).');
  const made = join(DATA, 'made-up-aven2.json');
  cleanInstall(A);
  push(made, 'made-up.json');
  const setup = ask('in', 'made-up.json');
  check('E8c: build A holds the made-up data', setup.ok, { status: setup.status, writes: setup.writes });
  // the backup file the app writes before a data-format change
  ask('out', 'pre.json');
  const pre = read(pull('pre.json', join(RUN, 'pre.json')));
  // B over A, and B's change in use
  const upB = adb('install', '-r', B);
  check('E8c: B installs over A', /Success/.test(upB), upB.trim().split('\n').at(-1));
  const add = ask('additive', '');
  check('E8c: B writes its new kind and its new field', add.ok, add);
  // C over B: the way back
  const upC = adb('install', '-r', C);
  check('E8c: the recovery build C installs over B (higher number)', /Success/.test(upC), upC.trim().split('\n').at(-1));
  const c1 = ask('out', 'c1.json');
  const f1 = read(pull('c1.json', join(RUN, 'c1.json')));
  const photo = (f) => f.records.find((r) => r.id === 'photo-1');
  const set = (f) => f.records.find((r) => r.id === add.setId);
  check('E8c: C opens and reads the data, new parts included', c1.ok && !!photo(f1) && set(f1)?.rpe === 8 && f1.records.length === pre.records.length + 1, { records: [pre.records.length, f1.records.length], photo: !!photo(f1), rpe: set(f1)?.rpe });
  const ed = ask('edit', '', { target: add.setId, set: { planned: { kg: 82.5, reps: 8 } } });
  check('E8c: C writes to a record B changed', ed.ok, ed);
  ask('out', 'c2.json');
  const f2 = read(pull('c2.json', join(RUN, 'c2.json')));
  check('E8c: after C\'s write, B\'s new parts are still there', !!photo(f2) && set(f2)?.rpe === 8 && set(f2)?.planned?.kg === 82.5, { photo: !!photo(f2), set: set(f2) });
  // C's own backup file, brought back into C
  push(join(RUN, 'c2.json'), 'c2.json');
  const own = ask('in', 'c2.json');
  check('E8c: C takes back a backup file it made itself (holding B\'s new kind) and doubles nothing', (own.ok || own.status === 'noop') && !own.writes, own);
  // the same file on a clean install of C: B's new kind and field come back with everything else
  cleanInstall(C);
  push(join(RUN, 'c2.json'), 'c2.json');
  const own2 = ask('in', 'c2.json');
  ask('out', 'own-restored.json');
  const r2 = read(pull('own-restored.json', join(RUN, 'own-restored.json')));
  const c2 = compare(f2, r2, ['updatedAt', 'rev']); // rev is this phone's own counter: it restarts at 1 on restore, by design
  check('E8c: on a clean install, C restores its own file whole, B\'s photo and new field included', own2.ok && c2.same && !!photo(r2) && set(r2)?.rpe === 8, { ...c2, photo: !!photo(r2), rpe: set(r2)?.rpe });
  // the last resort: the file from before the change, on a clean install of C
  cleanInstall(C);
  push(join(RUN, 'pre.json'), 'pre.json');
  const back = ask('in', 'pre.json');
  ask('out', 'restored.json');
  const r = read(pull('restored.json', join(RUN, 'restored.json')));
  const c = compare(pre, r, ['updatedAt']);
  check('E8c: the file from before the change restores on C, everything up to the file', back.ok && c.same, c);
}

// ---- start: the app opens, survives being stopped and a phone restart, and keeps what was saved --------------------
/** Root again after a phone restart, and the phone awake with nothing over the app. */
function phoneReady() {
  adb('wait-for-device');
  for (let i = 0; i < 180 && sh('getprop sys.boot_completed') !== '1'; i++) sleep(1000);
  if (sh('whoami') !== 'root') { adb('root'); sleep(3000); adb('wait-for-device'); }
  sh('settings put global hide_error_dialogs 1'); // "Pixel Launcher isn't responding" would lie over Aven; Aven's own crashes are read from the log
  // Android's own start-up work first: on GitHub's machine it leaves no room for an app for a minute or so. The load is a mean
  // of the last minute, so right after the start it still says "quiet" (24 Dec: Aven opened after 40 s, at a load on its way to 33)
  for (let i = 0; i < 80 && (Number(sh('cat /proc/uptime').split(' ')[0]) < 100 || Number(sh('cat /proc/loadavg').split(' ')[0]) > 6); i++) sleep(3000);
  sh('input keyevent KEYCODE_WAKEUP');
  sh('wm dismiss-keyguard');
}
const appPid = () => sh(`pidof ${PKG}`);
/** Crashes and freezes Android holds against the app (its own crash log, and "isn't responding"). */
const crashes = () => [
  ...adb('logcat', '-b', 'crash', '-d').split('\n').filter((l) => l.includes(PKG)),
  ...adb('logcat', '-b', 'events', '-d').split('\n').filter((l) => l.includes('am_anr') && l.includes(PKG)),
].slice(0, 5);
/** Does the picture show something in this box? A word stands out from what is behind it; a blank screen is one colour. */
function standsOut(raw, [x1, y1, x2, y2]) {
  const w = raw.readUInt32LE(0);
  let lo = 255, hi = 0;
  for (let y = y1; y < Math.min(y2, raw.readUInt32LE(4)); y += 2) for (let x = x1; x < Math.min(x2, w); x += 2) {
    const g = raw[16 + (y * w + x) * 4 + 1];
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  return hi - lo > 60;
}
/** The widest button between two heights of the screen (shares of it), looked up in the picture: for what is gone before
 *  Android has listed the screen. Buttons are dark by day and light at night. */
function buttonIn(top, bottom, night = false) {
  const raw = spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap'], { maxBuffer: 64 << 20 }).stdout, w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  let best = null;
  for (let y = Math.round(h * top); y < h * bottom; y += 4) for (let x = 0, run = 0; x < w; x++) {
    const i = 16 + (y * w + x) * 4;
    run = (night ? raw[i] > 200 && raw[i + 1] > 200 && raw[i + 2] > 200 : raw[i] < 80 && raw[i + 1] < 80 && raw[i + 2] < 100) ? run + 1 : 0;
    if (run > Math.max(80, best?.run ?? 0)) best = { run, x: x - (run >> 1), y };
  }
  return best;
}
/** The app's words that can really be seen, and a picture of it kept with the results. Android lists the words before they
 *  are drawn (behind the opening screen), so each one is looked up in the picture; waits up to 30 s for the first. */
function look(name) {
  const cap = (cmd) => spawnSync(ADB, ['-s', serial, 'exec-out', cmd], { maxBuffer: 64 << 20 }).stdout;
  let seen = [];
  for (let i = 0; i < 15 && !seen.length; i++) {
    if (i) sleep(2000);
    sh('rm -f /sdcard/aven-ui.xml');
    sh('uiautomator dump /sdcard/aven-ui.xml');
    const nodes = [...sh('cat /sdcard/aven-ui.xml 2>/dev/null').matchAll(/<node [^>]*>/g)].map((m) => m[0]).filter((x) => x.includes(`package="${PKG}"`));
    const raw = cap('screencap');
    if (raw.length < 1_000_000) continue; // no picture: the screen itself is broken
    seen = nodes.map((x) => ({ text: x.match(/ text="([^"]+)"/)?.[1], box: x.match(/ bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number) }))
      .filter((n) => n.text && n.box && standsOut(raw, n.box)).map((n) => n.text);
  }
  writeFileSync(join(RUN, `${name}.png`), cap('screencap -p'));
  return seen;
}
function start() {
  const made = join(DATA, 'made-up-aven2.json');
  if (!existsSync(made)) throw new Error(`No ${made}: run AVEN_WRITE_PROOF_DATA=1 npx vitest run tests/engine/proof-data.test.ts`);
  phoneReady();
  adb('logcat', '-b', 'all', '-c');
  /** Save everything out and compare it with what the app held before. */
  const same = (name, before) => {
    const o = ask('out', `${name}.json`);
    const after = read(pull(`${name}.json`, join(RUN, `${name}.json`)));
    return { ok: o.ok && compare(before, after).same, detail: compare(before, after) };
  };
  // 1. it opens and draws its home
  cleanInstall();
  const texts = look('1-first-open');
  check('start: the app opens and draws its home', !!appPid() && texts.length > 0, { texts: texts.slice(0, 12) });
  // Opened for the first time ever, eight times: settings and records open in the same moment then, and once in a while
  // the records lost that race and every page stayed empty (24 Dec, the Thursday of 9eed14fb)
  for (let i = 0; i < 8; i++) {
    sh(`pm clear ${PKG}`);
    sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
    sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
    sleep(4000);
  }
  const notOpened = adb('logcat', '-d', '-s', 'ReactNativeJS:W').split('\n').filter((l) => /\[aven-db\]|Could not open database/.test(l));
  check('start: opened new eight times, the records open every time', !notOpened.length && !!appPid(), notOpened.slice(0, 3));
  // 2. it takes data in and hands all of it back
  push(made, 'made-up.json');
  const setup = ask('in', 'made-up.json');
  check('start: ten weeks of made-up data saved', setup.ok && setup.writes === read(made).records.length, setup);
  ask('out', 'saved.json');
  const saved = read(pull('saved.json', join(RUN, 'saved.json')));
  check('start: the app holds every record', saved.records.length === read(made).records.length, { records: saved.records.length });
  // 3. stopped and opened again
  sh(`am force-stop ${PKG}`);
  sleep(1500);
  const gone = !appPid();
  const a = same('after-stop', saved);
  check('start: stopped and opened again, every record is still there', gone && a.ok, { gone, ...a.detail });
  // 4. killed the moment a save is answered (Android taking the memory back): the save stays
  const water = saved.records.find((x) => x.kind === 'water' && !x.deleted);
  const ed = ask('edit', '', { target: water.id, set: { ml: 777 } });
  sh(`kill -9 ${appPid()}`);
  ask('out', 'after-kill.json');
  const killed = read(pull('after-kill.json', join(RUN, 'after-kill.json')));
  const k = compare(saved, killed);
  check('start: killed right after a save, the save is there and nothing else moved', ed.ok && k.changed === 1 && !k.missing.length && !k.extra.length
    && killed.records.find((x) => x.id === water.id)?.ml === 777, { edit: ed, ...k });
  // 5. the same build installed over the top, as an update
  const up = adb('install', '-r', apk);
  const u = same('after-update', killed);
  check('start: an update over the top keeps every record', /Success/.test(up) && u.ok, { install: up.trim().split('\n').at(-1), ...u.detail });
  const before = crashes(); // the restart empties the log
  // 6. the whole phone restarted
  adb('reboot');
  sleep(8000);
  phoneReady();
  sleep(10_000); // Android's own start-up work
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  sleep(5000);
  const p = same('after-restart', killed);
  check('start: after a phone restart the app opens with every record', !!appPid() && p.ok, p.detail);
  const last = look('2-after-restart');
  check('start: and draws its home again', last.length > 0, { texts: last.slice(0, 12) });
  const bad = [...before, ...crashes()];
  check('start: no crash and no freeze the whole way', !bad.length, bad);
}

// ---- thursday: one ordinary day, tapped through the real screens ---------------------------------------------------
// docs/native-app.md, "One ordinary Thursday". Made-up data only. Everything he does is a tap or a typed word on the real
// screen; the proof folder is only used to read the whole of the app's data afterwards and compare it.
const esc = (t) => t.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(Number(c)))
  .replaceAll('\u00a0', ' '); // the app keeps "20 s" on one line with a space that never breaks; here a space is a space
/** Everything on the screen that has words, with where it is. Android lists it only once the screen has held still for a
 *  second, which a running clock can spoil, so it is asked again a few times. */
function nodes() {
  for (let i = 0; i < 6; i++) {
    sh('rm -f /sdcard/aven-ui.xml');
    sh('uiautomator dump /sdcard/aven-ui.xml');
    const all = [...sh('cat /sdcard/aven-ui.xml 2>/dev/null').matchAll(/<node [^>]*>/g)].map((m) => m[0]);
    if (!all.length) continue;
    return all.flatMap((x) => {
      // Android puts words that hold a " in ' instead
      const at = (k) => { const m = x.match(new RegExp(` ${k}=(?:"([^"]*)"|'([^']*)')`)); return esc(m?.[1] ?? m?.[2] ?? ''); };
      const b = x.match(/ bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/)?.slice(1).map(Number);
      const text = at('text'), desc = at('content-desc');
      return b && b[2] > b[0] && b[3] > b[1] && (text || desc) ? [{ text, desc, field: at('class').endsWith('EditText'), focused: at('focused') === 'true', on: at('checked') === 'true', off: at('enabled') === 'false', x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 }] : [];
    });
  }
  throw new Error('Android could not list what is on the screen');
}
const words = () => [...new Set(nodes().flatMap((x) => [x.text, x.desc]).filter(Boolean))];
const hits = (w, t) => (w instanceof RegExp ? w.test(t) : w === t);
/** The button with this name before a plain word that says the same: the word can sit beside its button ("Log set"). */
const pick = (all, w) => all.find((x) => x.desc && hits(w, x.desc)) ?? all.find((x) => x.text && hits(w, x.text));
/** The same on the page that lies on top: a page pushed over another is listed after it, and both are listed. */
const pickTop = (all, w) => pick([...all].reverse(), w);
/** Wait until it is on the screen. Null when it never came. */
function find(w, sec = 20, by = pick) {
  for (const until = Date.now() + sec * 1000; ;) {
    const hit = by(nodes(), w);
    if (hit || Date.now() > until) return hit ?? null;
    sleep(500);
  }
}
let screenH = 2400, screenW = 1080;
/** Swipe the page up until it is there and clear of the bars at the bottom. */
function scrollTo(w, by = pick) {
  let hit = by(nodes(), w);
  for (let i = 0; i < 14 && !(hit && hit.y > 200 && hit.y < screenH * 0.8); i++) {
    sh(`input swipe ${screenW >> 1} ${Math.round(screenH * 0.7)} ${screenW >> 1} ${Math.round(screenH * 0.42)} 500`);
    sleep(900);
    hit = by(nodes(), w);
  }
  return hit;
}
/** Tap it by its name. `scroll`: swipe the page up until it is there and clear of the bars at the bottom. `by`: which of several. */
function tap(w, { sec = 20, scroll = false, by = pick } = {}) {
  const hit = scroll ? scrollTo(w, by) : find(w, sec, by);
  if (!hit) throw new Error(`"${w}" is not on the screen. It shows: ${words().slice(0, 40).join(' | ')}`);
  console.log(`      ${new Date().toISOString().slice(11, 19)} tap ${w}`); // the last one before a dead emulator is the place to look
  sh(`input tap ${hit.x} ${hit.y}`);
  sleep(1200);
  return hit;
}
/** Into the field that has the cursor, as a keyboard would. Plain letters, digits, commas and dots only. A word at a time,
 *  then read back: on GitHub's slow machine the end of a sentence typed in one go is lost. The keyboard makes the first letter big, which is right. */
function type(t) {
  const field = () => nodes().find((x) => x.field && x.focused)?.text ?? '';
  let has = '';
  const read = [];
  for (let i = 0; i < 6; i++) {
    for (const w of t.slice(has.length).match(/ *[^ ]+/g) ?? []) { sh(`input text '${w.replaceAll(' ', '%s')}'`); sleep(400); }
    sleep(1000);
    has = field();
    if (has.toLowerCase() === t.toLowerCase()) return;
    read.push(has);
    if (t.toLowerCase().startsWith(has.toLowerCase())) continue; // the rest of it
    // Gboard in English makes "to gange on ugen" of "to gange om ugen", every time once it has learnt its words (28 Dec). It does that
    // to people too, so it is sent as it stands: one word changed, no number, and the app has to understand it all the same
    const [asked, got] = [t, has].map((x) => x.toLowerCase().split(' ')), other = asked.filter((w, k) => w !== got[k]);
    if (has === read.at(-2) && asked.length === got.length && other.length === 1 && !/\d/.test(other[0])) return;
    sh('input keyevent KEYCODE_MOVE_END');
    sh(`input keyevent ${'KEYCODE_DEL '.repeat(has.length + 2)}`);
    sleep(1000);
    has = '';
  }
  throw new Error(`"${t}" could not be typed. It came out as: ${read.join(' | ')}`);
}
const picture = (name) => writeFileSync(join(RUN, `${name}.png`), spawnSync(ADB, ['-s', serial, 'exec-out', 'screencap -p'], { maxBuffer: 64 << 20 }).stdout);
/** Is the test phone still there? Asked after a failed step: without it, every later step only says "nothing on the screen". */
let gone = false;
function phoneThere() {
  const answers = () => spawnSync(ADB, ['-s', serial, 'shell', 'echo', 'yes'], { encoding: 'utf8', timeout: 15_000 }).stdout?.trim() === 'yes';
  if (answers()) return true;
  const run = (c, ...a) => spawnSync(c, a, { encoding: 'utf8' }).stdout?.trim();
  console.log(`The test phone is gone. adb: ${run(ADB, 'devices')?.split('\n').slice(1).join(', ') || 'no devices'}. Emulator: ${run('ps', '-eo', 'pid,etime,rss,args')?.split('\n').filter((x) => /qemu-system/.test(x)).map((x) => x.slice(0, 120)).join(', ') || 'not running'}.\n${run('free', '-m') ?? ''}`);
  spawnSync(ADB, ['-s', serial, 'reconnect'], { timeout: 15_000 });
  sleep(15_000);
  const back = answers();
  console.log(back ? 'It came back when adb connected again.' : 'It did not come back.');
  gone = !back;
  return back;
}
/** One step of the day. A step that fails is noted with what was on the screen, and the day goes on, as long as there is a phone. */
function step(name, f) {
  try {
    const d = f();
    check(`${gate}: ${name}`, d?.ok ?? true, d?.detail ?? d);
    return d;
  } catch (err) {
    let seen = [];
    try { seen = words().slice(0, 60); } catch { /* the picture says it */ }
    picture(`failed-${results.length + 1}`);
    check(`${gate}: ${name}`, false, { error: String(err?.message ?? err), seen });
    if (!phoneThere()) throw new Error('the test phone is gone');
    return null;
  }
}
const openApp = () => { sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`); sleep(2500); };
/** Back to a page with the tab bar, from wherever a step left the app. The page behind an open Coach or sheet is listed
 *  too, so its tabs count only once nothing on the screen can be closed. */
function toTabs(tab) {
  openApp();
  for (let i = 0; i < 6; i++) {
    const all = nodes();
    const small = pickTop(all, 'Close') ?? pick(all, 'Make the workout small');
    if (!small && pick(all, 'Talk to the Coach') && pick(all, tab)) break;
    if (small) sh(`input tap ${small.x} ${small.y}`); else sh('input keyevent KEYCODE_BACK');
    sleep(1500);
  }
  tap(tab);
}
/** The phone's clock. Looked at again after a while: a phone just started can still take the time from the network. */
function setClock(iso) {
  const off = () => Math.abs(Number(sh('date +%s')) - Date.parse(iso) / 1000) > 60;
  for (let i = 0; i < 5; i++) {
    sh('settings put global auto_time 0'); sh('cmd alarm set-timezone Europe/Copenhagen'); sh(`cmd alarm set-time ${Date.parse(iso)}`);
    sleep(4000);
    if (!off()) return;
  }
  throw new Error(`the phone's clock can't be set: it says ${sh('date')}`);
}
const dayFile = (name) => { const o = ask('out', `${name}.json`); if (!o.ok) throw new Error(`no copy: ${JSON.stringify(o)}`); return read(pull(`${name}.json`, join(RUN, `${name}.json`))); };
const live = (f, kind) => f.records.filter((r) => r.kind === kind && !r.deleted);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const THURSDAY = '2026-12-03';

function thursday() {
  const made = join(DATA, 'made-up-old-aven.json');
  if (!existsSync(made)) throw new Error(`No ${made}: run AVEN_WRITE_PROOF_DATA=1 npx vitest run tests/engine/proof-data.test.ts`);
  if (!phoneApk || !existsSync(phoneApk)) throw new Error('Give the same build with a higher number as the fourth argument.');
  phoneReady();
  sh('locksettings set-disabled false'); // a swipe lock, so the phone really locks
  [screenW, screenH] = (sh('wm size').match(/(\d+)x(\d+)/) ?? [0, 1080, 2400]).slice(1).map(Number);
  adb('logcat', '-b', 'all', '-c');
  setClock(`${THURSDAY}T07:20:00+01:00`);
  // his old file, with a workout planned on Thursdays and short rests, so the day fits in minutes
  const file = read(made);
  file.data.schedule.weekly = { ...file.data.schedule.weekly, 1: 'r-legs', 4: 'r-push', 5: null };
  for (const it of file.data.routines.find((r) => r.id === 'r-push').items) it.restSec = 20;
  const NAME = 'aven-backup-2026-11-30.json';
  writeFileSync(join(RUN, NAME), JSON.stringify(file));
  cleanInstall();
  adb('push', join(RUN, NAME), `/sdcard/Download/${NAME}`);
  sh('content call --uri content://media --method scan_volume --arg external_primary');

  // 1. the old data in, the way he does it: You, "Bring in a backup", the file, "Bring it in"
  step('old Aven\'s file is brought in through the phone\'s own file picker', () => {
    tap('You and settings', { sec: 60 });
    tap('Bring in a backup', { scroll: true });
    if (!find(NAME, 12)) { tap(/Show roots/); tap('Downloads'); }
    tap(NAME);
    tap('Bring it in', { sec: 60 });
    const said = find(/^Brought in:/, 90);
    picture('1-old-data-in');
    return { ok: !!said, detail: said?.text || words() };
  });
  // a stray tap on this Undo took 1,422 records away (OnePlus, 25 Dec). What stands there afterwards is checked by every step below
  step('Undo of that file asks first with the count, "Keep it" changes nothing, and what is taken back is put back in one tap', () => {
    const count = (re, sec) => { const n = find(re, sec), m = re.exec(n?.text || n?.desc || ''); if (!m) throw new Error(`no line like ${re}. It shows: ${words().slice(0, 40).join(' | ')}`); return m[1]; };
    const here = () => count(/^([\d,]+) records? on this phone$/, 15), before = here();
    tap('Undo', { scroll: true });
    const asked = count(/^Take back ([\d,]+) records\?$/, 30);
    picture('1b-undo-asks');
    tap('Keep it');
    const kept = here();
    tap('Undo', { scroll: true });
    count(/^Take back ([\d,]+) records\?$/, 30);
    tap('Take it back');
    const gone = count(/^Taken back: ([\d,]+) records?\.$/, 60), left = here();
    picture('1c-taken-back');
    tap('Put it back', { scroll: true });
    const back = count(/^Put back: ([\d,]+) records?\.$/, 60), after = here();
    return { ok: kept === before && gone === asked && back === asked && after === before && left !== before, detail: { before, asked, kept, gone, left, back, after } };
  });
  let old = dayFile('old-data');
  const byHand = live(old, 'session').length > 0;
  if (!byHand) { push(join(RUN, NAME), NAME); ask('in', NAME); old = dayFile('old-data'); } // the rest of the day can still be tried
  push(join(RUN, NAME), 'slow-clocks'); // any file: while it is there, a test build's clocks move every 5 s, so the workout can be read
  sh('input keyevent KEYCODE_HOME'); // it looks when it comes to the front
  sleep(1000);
  step('every workout, set, meal and weigh-in of the old file is there with the same totals', () => {
    const d = file.data, sets = d.sessions.flatMap((s) => s.exercises.flatMap((x) => x.sets)).filter((x) => x.done);
    const lift = (xs) => Math.round(sum(xs));
    // the file has a broken meal on purpose (no real date): it stays out
    const meals = [...new Map(d.entries.filter((x) => x.nutrients && /^\d{4}-/.test(x.date)).map((x) => [x.id, x])).values()];
    const list = (xs) => xs.map((x) => x.join(' ')).sort().join(', ');
    const was = { workouts: d.sessions.length, sets: sets.length, kg: lift(sets.map((x) => (x.weightKg ?? 0) * x.reps)), reps: sum(sets.map((x) => x.reps ?? 0)), water: sum(d.water.map((w) => w.ml)),
      weighIns: list(d.weights.map((x) => [x.date, x.kg])), meals: meals.length, kcal: Math.round(sum(meals.map((x) => x.nutrients.kcal))), protein: Math.round(sum(meals.map((x) => x.nutrients.protein ?? 0))) };
    const done = live(old, 'set').filter((x) => x.done);
    const is = { workouts: live(old, 'session').length, sets: done.length, kg: lift(done.map((x) => (x.done.kg ?? 0) * (x.done.reps ?? 0))), reps: sum(done.map((x) => x.done.reps ?? 0)), water: sum(live(old, 'water').map((w) => w.ml)),
      weighIns: list(live(old, 'bodyweight').map((x) => [x.day, x.kg])), meals: live(old, 'food').length, kcal: Math.round(sum(live(old, 'food').map((x) => x.nutrients.kcal))), protein: Math.round(sum(live(old, 'food').map((x) => x.nutrients.protein ?? 0))) };
    const off = Object.keys(was).filter((k) => was[k] !== is[k]);
    return { ok: byHand && !off.length, detail: { byHand, off: off.map((k) => [k, was[k], is[k]]), was: { ...was, weighIns: d.weights.length } } };
  });

  // 2. breakfast typed with no internet. Taken from Aven alone (Android's own firewall), not with flight mode: on GitHub the
  // emulator went away around that step, whatever was tried. Real flight mode is a step on his phone.
  const internet = (on) => { sh('cmd connectivity set-chain3-enabled true'); sh(`cmd connectivity set-package-networking-enabled ${on} ${PKG}`); return sh(`cmd connectivity get-package-networking-enabled ${PKG}`); };
  const coachSays = (t, answer) => {
    tap(/^Ask your Coach/);
    type(t);
    tap('Send', { by: sendLow });
    const a = find(answer, 25);
    if (!a) throw new Error(`no answer like ${answer} to "${t}". It shows: ${words().slice(0, 40).join(' | ')}`);
    return a.text || a.desc;
  };
  step('breakfast, water and a corrected water typed to the Coach with no internet', () => {
    const says = internet(false);
    toTabs('Home');
    tap('Talk to the Coach');
    const said = [coachSays('60 g oats and 200 g skyr', /logged 60 g Oats/i), coachSays('500 ml water', /logged 500 ml water/i)];
    // a question that needs a key asks for one; the next thing that needs none is answered under the talk, with that card gone
    coachSays('how was my week', 'Add your Claude key');
    // the card holds the question until there is a key, and the field is free for the next line
    if (!find(/^Then the Coach answers: “how was my week”$/i, 10)) throw new Error(`the card doesn't hold the question. It shows: ${words().slice(0, 12).join(' | ')}`);
    said.push(coachSays('no, 250 ml', /changed water 500 . 250 ml/i));
    const card = !!pick(nodes(), 'Add your Claude key');
    picture('2-breakfast-without-internet');
    return { ok: /deny/.test(says) && !card, detail: { internet: says, said, keyCardStillThere: card } };
  });
  step('the Food page counts the breakfast', () => {
    toTabs('Food');
    const seen = find(/^(≥ )?360( kcal)?$/, 20);
    picture('2-food-page');
    return { ok: !!seen, detail: words().slice(0, 25) };
  });
  step('which cola it was stands on buttons, and one tap answers', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    coachSays('330 ml cola', /^Which “cola” was it\? Nothing is logged yet\.$/);
    const buttons = [/^Soft drink, sugar added/, /^Soft drink, artificial sweetener added/, 'None of these'].map((x) => !!find(x, 10)), list = !!pick(nodes(), /1\. Soft drink/);
    picture('2-which-cola');
    tap('None of these');
    // what he tapped stands above as his own words: the foods to choose from are what goes
    const out = !!find(/^Okay, then nothing is logged\.$/, 25), gone = !pick(nodes(), /^Soft drink, sugar added/);
    return { ok: buttons.every(Boolean) && !list && out && gone, detail: { buttons, list, out, gone } };
  });
  internet(true);
  step('a photo chosen from the phone sits by the message field, waits there for the key, and can be taken away', () => {
    sh('mkdir -p /sdcard/Pictures; screencap -p /sdcard/Pictures/plate.png');
    sh('content call --uri content://media --method scan_volume --arg external_primary');
    toTabs('Home');
    tap('Talk to the Coach');
    tap('Photo');
    picture('2-photo-take-or-choose');
    tap('Choose a photo');
    tap(/taken on|^(photo|image)\b.*\d/i, { sec: 60 }); // Android's own picker
    if (!find('Take the photo away', 30)) throw new Error(`the photo did not come back. It shows: ${words().slice(0, 40).join(' | ')}`);
    picture('2-photo-chosen');
    tap('Send', { by: sendLow });
    const key = !!find('Add your Claude key'), stays = !!pick(nodes(), 'Take the photo away');
    tap('Take the photo away');
    return { ok: key && stays && !pick(nodes(), 'Take the photo away'), detail: { key, stays } };
  });
  step('a photo taken with the phone\'s camera comes back to the Coach', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    tap('Photo');
    tap('Take a photo');
    if (find(/while using the app/i, 10)) tap(/while using the app/i);
    for (const w of [/^(next|got it|no thanks|deny|don.t allow)$/i, /shutter|take photo/i, /^(done|ok|save)$/i]) if (find(w, 15)) tap(w);
    const back = !!find('Take the photo away', 30);
    picture('2-photo-taken');
    if (back) tap('Take the photo away');
    return { ok: back, detail: words().slice(0, 25) };
  });
  step('a page scrolled with the finger on a button scrolls, and nothing is pressed', () => {
    /** Drag the page from this button, as slowly as a thumb does. How far the button went, or true when it went off the screen. */
    const drag = (w, dy, ms) => {
      const b = scrollTo(w);
      sh(`input swipe ${b.x} ${b.y} ${b.x} ${b.y + dy} ${ms}`);
      sleep(1500);
      const now = pick(nodes(), w);
      return now ? Math.abs(now.y - b.y) : true;
    };
    // GitHub's emulator passes on only a few points of a swipe, so the start of it is lost: of 200 px between 48 and 170 were
    // left on pages that scroll well (four runs, 23 Dec). A longer way tells a page that moves from one that is stuck.
    const SLOW = [300, 600, 1200], WAY = 320;
    toTabs('Food');
    const food = SLOW.map((ms, i) => drag('Mark the day complete', i % 2 ? WAY : -WAY, ms)); // up, back and up again
    const day = scrollTo(/^(Mark the day complete|Day complete, tap to reopen)$/)?.desc;
    toTabs('Train');
    const train = SLOW.map((ms, i) => drag('Start', i % 2 ? WAY : -WAY, ms));
    const started = !!pick(nodes(), 'Make the workout small');
    picture('2-scrolled-on-a-button');
    return { ok: day === 'Mark the day complete' && !started && [...food, ...train].every((d) => d === true || d > 60), detail: { food, day, train, started } };
  });

  step('the week above the day on Food swipes a week back and on again', () => {
    toTabs('Food');
    const back = '2026-11-26';
    // The step before left the page a little way down, with the row behind the bar at the top, where no finger reaches it: that,
    // and not the row, failed this step twice on 24 Dec. So the page is pulled down until the row is clear of the bar.
    for (let i = 0; i < 8 && !(find(THURSDAY, 10)?.y > screenH * 0.17); i++) {
      const pull = (kind, share) => `input motionevent ${kind} ${screenW >> 1} ${Math.round(screenH * (0.35 + 0.35 * share))}`;
      sh([pull('DOWN', 0), ...[0.1, 0.3, 0.5, 0.75, 1].map((x) => pull('MOVE', x)), pull('UP', 1)].join('; '));
      sleep(900);
    }
    // Point by point first: of a quick swipe GitHub's emulator passes on so little that the row sees a short pull and rightly
    // comes back (24 Dec). A quick one is tried only when that did nothing, and `how` says which one turned the week.
    const how = [];
    const swipe = (from, to, dx) => {
      const y = find(from, 10)?.y, at = (share) => Math.round((screenW >> 1) + dx * (share - 0.5));
      if (!y) return false;
      const point = (kind, share) => `input motionevent ${kind} ${at(share)} ${y}`;
      const ways = {
        'point by point': [point('DOWN', 0), ...[0.06, 0.2, 0.4, 0.6, 0.8, 1].map((s) => point('MOVE', s)), point('UP', 1)].join('; '),
        'slow swipe': `input swipe ${at(0)} ${y} ${at(1)} ${y} 1200`,
      };
      for (const [way, cmd] of Object.entries(ways)) {
        sh(cmd);
        if (find(to, 6)) { how.push(way); return true; }
      }
      how.push('nothing');
      return false;
    };
    const earlier = swipe(THURSDAY, back, 800), gone = !pick(nodes(), THURSDAY);
    picture('2-a-week-earlier');
    const again = earlier && swipe(back, THURSDAY, -800);
    return { ok: earlier && gone && again, detail: { how, earlier, gone, again, now: words().slice(0, 12) } };
  });

  // on the OnePlus the second of two quick swipes was lost every time (24 Dec): it caught the new week still coming in
  step('two quick swipes on that row go two weeks back, and Today comes home', () => {
    const y = find(THURSDAY, 10)?.y, two = '2026-11-19', at = (share) => Math.round((screenW >> 1) + 800 * (share - 0.5));
    if (!y) return { ok: false, detail: 'no row' };
    const once = [['DOWN', 0], ['MOVE', 0.1], ['MOVE', 0.4], ['MOVE', 0.7], ['MOVE', 1], ['UP', 1]].map(([kind, s]) => `input motionevent ${kind} ${at(s)} ${y}`);
    const t0 = Date.now();
    sh([...once, ...once].join('; '));
    const ms = Date.now() - t0, there = !!find(two, 10);
    picture('2-two-weeks-earlier');
    tap('Back to today');
    return { ok: there && !!find(THURSDAY, 10), detail: { there, ms, now: words().slice(0, 12) } };
  });

  // the rolling numbers are text fields, and Android's text field took every touch that began on one (OnePlus, 25 Dec)
  step('a swipe that starts on the big number changes the day, and a tap on a meal\'s number opens its menu', () => {
    const number = (re) => (all) => all.find((x) => x.field && re.test(x.text));
    const big = scrollTo('the big number', number(/^360$/));
    if (!big) return { ok: false, detail: words().slice(0, 25) };
    const at = (share) => Math.round(big.x + (screenW - big.x - 40) * share);
    sh([['DOWN', 0], ['MOVE', 0.1], ['MOVE', 0.3], ['MOVE', 0.6], ['MOVE', 1], ['UP', 1]].map(([kind, s]) => `input motionevent ${kind} ${at(s)} ${big.y}`).join('; '));
    const day = !!find('Back to today', 10);
    picture('2-swiped-from-the-number');
    if (day) tap('Back to today');
    find(THURSDAY, 10);
    tap('the breakfast\'s number', { scroll: true, by: number(/^(≥ )?360 kcal$/) });
    const menu = !!find('Save as a meal to log again', 10);
    // and nothing else: after a day away and back the same tap also opened Add food (this step's first run, 25 Dec)
    const alone = !pick(nodes(), 'Usual');
    picture('2-meal-menu-from-its-number');
    if (menu) sh(`input tap ${screenW >> 1} ${Math.round(screenH * 0.12)}`); // beside the menu closes it
    sleep(1200);
    const away = !pick(nodes(), 'Save as a meal to log again');
    return { ok: day && menu && alone && away, detail: { day, menu, alone, away } };
  });

  // on the OnePlus a finger that only touched the page on its way out brought today back, 9 of 9 (25 Dec). `caught`: with the
  // finger lying there the number stood off its place, so this try really stopped the page; the others came too early or too
  // late and say nothing. The lift and the next touch are started side by side, since one after the other takes 0.2 s here.
  step('a still finger on a page on its way to yesterday lets it go on', () => {
    const number = (all) => all.find((x) => x.field && /^360$/.test(x.text)), big = scrollTo('the big number', number);
    if (!big) return { ok: false, detail: words().slice(0, 25) };
    const at = (kind, share) => `input motionevent ${kind} ${Math.round(big.x + (screenW - big.x - 40) * share)} ${big.y}`, tries = [];
    for (const wait of [0.1, 0.15, 0.2, 0.06, 0.25, 0.3]) {
      sh([at('DOWN', 0), ...[0.1, 0.3, 0.6, 1].map((s) => at('MOVE', s)), `${at('UP', 1)} & sleep ${wait}`, at('DOWN', 0.6), 'wait'].join('; '));
      let x = null;
      try { x = number(nodes())?.x ?? null; } finally { sh(at('UP', 0.6)); }
      const on = !!find('Back to today', 10);
      tries.push({ wait, caught: x !== null && Math.abs(x - big.x) > 40, x, on });
      if (on) { tap('Back to today'); find(THURSDAY, 10); sleep(800); }
      if (tries.filter((t) => t.caught).length === 2) break;
    }
    picture('2-still-finger');
    return { ok: tries.some((t) => t.on) && tries.every((t) => t.on || !t.caught), detail: { from: big.x, tries } };
  });

  /** Undo in the note at the bottom. It stands ten seconds, and listing what is on the screen can take that long here, so its button is
   * found in the picture, no wider than a button, and tapped at once: on a slow day every picture more takes three of the ten. */
  const undoInNote = (night) => {
    for (let i = 0; i < 6; i++) {
      const at = buttonIn(0.7, 0.83, night);
      if (at && at.run < screenW * 0.4) { sh(`input tap ${at.x} ${at.y}`); return at; }
    }
    return null;
  };
  // Back went to Home with the menu still open on Food, and the next touch there hit "Clear breakfast" (OnePlus, 25 Dec)
  step('Back closes a meal\'s menu and stays on Food, and a cleared breakfast comes back with Undo', () => {
    const number = (all) => all.find((x) => x.field && /^(≥ )?360 kcal$/.test(x.text)), SAVE = 'Save as a meal to log again';
    const open = () => { tap('the breakfast\'s number', { scroll: true, by: number }); return !!find(SAVE, 10); };
    const menu = open();
    if (menu) sh('input keyevent KEYCODE_BACK');
    sleep(1200);
    const after = nodes(), closed = !pick(after, SAVE), food = !!pick(after, 'Scan a barcode');
    picture('2-back-from-the-menu');
    if (!menu || !closed || !food) return { ok: false, detail: { menu, closed, food } };
    open();
    tap('Clear breakfast');
    const t0 = Date.now(), undo = undoInNote(), ms = Date.now() - t0;
    picture('2-breakfast-back');
    const back = !!find(/^(≥ )?360 kcal$/, 10);
    return { ok: !!undo && back, detail: { menu, closed, food, undo, ms, back } };
  });

  // 3. the workout, one rest spent with the phone locked
  setClock(`${THURSDAY}T17:00:00+01:00`);
  /** "3/9" as the workout says it. */
  // "4/9 sets" on the workout, waited for: after an update the page is still coming up while the home is already readable
  const count = () => {
    for (const until = Date.now() + 30_000; ; sleep(1000)) {
      const t = words().map((x) => x.match(/(\d+)\/(\d+)( sets)?$/)).find(Boolean);
      if (t || Date.now() > until) return t ? [Number(t[1]), Number(t[2])] : null;
    }
  };
  const logSet = () => tap('Log set', { sec: 60 });
  step('today\'s workout starts from the Train page and its first sets are logged', () => {
    toTabs('Train');
    if (!find('Push', 10)) throw new Error(`Push is not today's workout: ${words().join(' | ')}`);
    tap('Start');
    // a hurried double tap on Log is one set, and the rest that begins under the finger isn't skipped
    const log = find('Log set', 60);
    if (!log) return { ok: false, detail: words().slice(0, 25) };
    sh(`input tap ${log.x} ${log.y}; input tap ${log.x} ${log.y}`);
    sleep(1200);
    const one = count(), resting = !!pick(nodes(), 'Skip');
    logSet();
    const n = count();
    picture('3-workout');
    return { ok: one?.[0] === 1 && n?.[0] === 2 && n?.[1] === 9, detail: { one, resting, sets: n } };
  });
  step('with the phone locked, the rest shows on the lock screen, Done there logs a set, the next rest\'s end is told with Done in sight, and the workout is where he left it', () => {
    logSet();
    sh('input keyevent KEYCODE_SLEEP');
    sleep(1000);
    sh('input keyevent KEYCODE_WAKEUP'); // a look at the lock screen, not unlocked
    sleep(1000);
    picture('3-lock-screen');
    const still = (on) => sh(`content call --uri content://${PKG}.coretest --method still --arg ${on}`); // the countdown, while it is read
    still(1);
    let seen = [];
    try { seen = words(); } catch { /* the picture says it */ }
    const shown = seen.some((x) => /^Rest( over)?$|^Set \d+ · /.test(x));
    // the next set, done without unlocking; a folded notification shows its buttons after Expand
    const press = (t) => { let all = []; try { all = nodes(); } catch { return false; } const b = all.find((x) => t.test(x.text) || t.test(x.desc)); if (b) { sh(`input tap ${b.x} ${b.y}`); sleep(1500); } return !!b; };
    let done = press(/^done$/i);
    for (let i = 0; i < 4 && !done && press(/^expand$/i); i++) done = press(/^done$/i);
    picture('3-lock-screen-done');
    sh('input keyevent KEYCODE_SLEEP');
    const notes = () => sh('dumpsys notification --noredact').split('\n').filter((x) => x.includes('NotificationRecord(') && x.includes(`pkg=${PKG} `));
    let told = false;
    for (let i = 0; i < 45 && !(told = notes().some((x) => x.includes(' id=2 '))); i++) sleep(1000);
    sleep(2000);
    const folded = notes().filter((x) => /Aggregate_|ranker_group/.test(x)).map((x) => x.trim().slice(0, 160)); // Android's own group around the two: Done would be two unfolds away
    const locked = /isKeyguardShowing=true|mDreamingLockscreen=true/.test(sh('dumpsys window'));
    sh('input keyevent KEYCODE_WAKEUP');
    sleep(1500);
    picture('3-locked');
    const doneThere = press(/^done$/i); // the alert's own, in sight without unfolding it
    const lockedToo = /isKeyguardShowing=true|mDreamingLockscreen=true/.test(sh('dumpsys window'));
    still(0);
    picture('3-locked-done');
    sh('wm dismiss-keyguard');
    sleep(1500);
    openApp();
    const n = count();
    return { ok: told && locked && shown && done && !folded.length && doneThere && lockedToo && n?.[0] === 5, detail: { shown, done, told, folded, locked, doneOnTheFoldedAlert: doneThere, stillLocked: lockedToo, sets: n, ...(shown && done ? {} : { lockScreen: seen.slice(0, 20) }) } };
  });

  // 4. a newer version over the top, in the middle of the workout
  step('a newer version is installed in the middle of the workout, and the workout is still open with its sets', () => {
    const v = () => sh(`dumpsys package ${PKG}`).match(/versionCode=(\d+)/)?.[1];
    const before = v();
    const up = adb('install', '-r', phoneApk);
    openApp();
    const after = v();
    const back = find(/^Open the workout$/, 30);
    if (back) { sh(`input tap ${back.x} ${back.y}`); sleep(2000); }
    const n = count();
    picture('4-after-the-update');
    return { ok: /Success/.test(up) && Number(after) > Number(before) && n?.[0] === 5, detail: { version: [before, after], sets: n } };
  });
  step('the rest of the workout is logged and finished', () => {
    for (let i = 0; i < 12 && find(/^(Log set|Every set is done)$/, 60)?.desc === 'Log set'; i++) logSet();
    if (!find('Every set is done', 5)) throw new Error('sets are still open');
    const f = find('Hold to finish');
    sh(`input tap ${f.x} ${f.y}`);
    const hint = find(/^Hold Finish/, 3)?.text; // gone again after a moment, so only written down
    sh(`input swipe ${f.x} ${f.y} ${f.x} ${f.y} 1200`);
    const done = find('Done', 20); // the summary's own button; the home behind it is listed too
    picture('4-summary');
    const seen = words();
    tap('Done');
    toTabs('Train');
    const left = find(/Wrestling is still on today/, 15); // the plan's Thursday sport, as Home and Your week have it
    picture('4-train-after');
    return { ok: !!done && !!left, detail: { hint, summary: seen.slice(0, 25), train: words().slice(0, 12) } };
  });

  // 5. dinner, then the correction
  setClock(`${THURSDAY}T19:00:00+01:00`);
  step('up to three whole dinners to pick from: one opens ready, a food goes out and in, Log logs it, Undo takes it back', () => {
    toTabs('Food');
    tap('Add food');
    const offers = () => nodes().filter((x) => /^Open /.test(x.desc ?? ''));
    let rows = [];
    for (let i = 0; i < 5 && !rows.length; i++) { rows = offers(); if (!rows.length) sleep(1500); }
    picture('5-three-dinners');
    if (!rows.length || rows.length > 3) return { ok: false, detail: { rows: rows.map((x) => x.desc), seen: words().slice(0, 25) } };
    sh(`input tap ${rows[0].x} ${rows[0].y}`);
    const total = () => nodes().map((x) => x.desc ?? '').filter((d) => /^Log( · |$)/.test(d)).at(-1);
    const why = !!find(/^You had it /, 15);
    sleep(800);
    picture('5-dinner-ready');
    const all = total();
    tap(/^Take out /);
    sleep(600);
    const less = total();
    picture('5-dinner-one-less');
    tap(/^Put in /);
    sleep(600);
    const back = total();
    if (!why || !all || less === all || back !== all) return { ok: false, detail: { why, all, less, back, seen: words().slice(0, 25) } };
    tap(/^Log · /);
    const undo = undoInNote(true);
    sleep(1500);
    picture('5-dinner-taken-back');
    const closed = !find('Usual', 2); // that the food is gone again: "the day's food and water" below
    return { ok: closed && !!undo, detail: { rows: rows.map((r) => r.desc), all, less, closed, undo } };
  });
  step('dinner is typed on the Food page', () => {
    toTabs('Food');
    tap('Add food');
    type('300 g boiled potatoes and 180 g salmon');
    tap('Log all 2');
    const row = scrollTo(/^Salmon/); // dinner is below the day's other meals
    picture('5-dinner');
    return { ok: !!row, detail: words().slice(0, 40) };
  });
  step('the salmon is corrected from 180 to 150 g on its own page', () => {
    tap(/^Salmon/, { scroll: true });
    // the page behind the sheet is listed too, and first: the amount is the first number under the sheet's own "grams"
    const dial = () => { const all = nodes(), from = all.map((x) => x.text).lastIndexOf('grams'); return all.slice(from).find((x) => x.field && /^\d+$/.test(x.text)); };
    const first = Number(dial()?.text), density = Number(sh('wm density').match(/\d+/)?.[0] ?? 420) / 160;
    // the ruler under the number: dragged, held still, let go, and read again
    for (let i = 0; i < 6 && Number(dial().text) !== 150; i++) {
      const d = dial(), y = d.y + Math.round(80 * density), left = Number(d.text) - 150;
      // the ruler starts counting where the first move ends, so that one is only a nudge
      const nudge = Math.round(Math.sign(left) * 8 * density);
      const dx = nudge + Math.max(-380, Math.min(380, Math.round((left / 5) * RULER_GAP * density)));
      sh(`input motionevent DOWN 540 ${y}; input motionevent MOVE ${540 + nudge} ${y}; input motionevent MOVE ${540 + dx} ${y}; sleep 0.4; input motionevent MOVE ${540 + dx} ${y}; input motionevent UP ${540 + dx} ${y}`);
      sleep(1500);
    }
    const now = Number(dial().text);
    picture('5-correcting');
    tap(/^Save · \d+ kcal$/);
    const note = find(/180 g → 150 g/, 5)?.text; // gone again after a moment, so only written down
    picture('5-corrected');
    return { ok: first === 180 && now === 150, detail: { first, now, note } };
  });

  // every number of the day, from the whole copy
  const end = dayFile('evening');
  const today = (f, kind) => live(f, kind).filter((r) => r.day === THURSDAY);
  step('the day\'s food and water are exactly what was typed and corrected', () => {
    const foods = today(end, 'food').map((x) => [x.name, x.grams, Math.round(x.nutrients.kcal)]);
    const ml = today(end, 'water').map((x) => x.ml);
    const typed = [[/oat/i, 60], [/skyr/i, 200], [/potato/i, 300], [/salmon/i, 150]];
    return { ok: foods.length === 4 && typed.every(([n, g]) => foods.some((x) => n.test(x[0]) && x[1] === g && x[2] > 0)) && ml.join() === '250', detail: { foods, ml } };
  });
  step('the Food page shows the sum of the day\'s foods', () => {
    const kcal = Math.round(sum(today(end, 'food').map((x) => x.nutrients.kcal)));
    toTabs('Food');
    for (let i = 0; i < 3; i++) { sh(`input swipe ${screenW >> 1} ${Math.round(screenH * 0.35)} ${screenW >> 1} ${Math.round(screenH * 0.75)} 200`); sleep(800); } // back up: the page stays where the salmon was
    const shown = find(new RegExp(`^${String(kcal).replace(/\B(?=(\d{3})+$)/g, '[.,  ]?')}$`), 15);
    picture('5-food-page');
    return { ok: !!shown, detail: { kcal, seen: words().slice(0, 12) } };
  });
  step('one workout, nine sets, each once, all from the plan', () => {
    const s = today(end, 'session');
    const sets = live(end, 'set').filter((x) => x.sessionId === s[0]?.id);
    const same = sets.filter((x) => x.done && (x.planned?.kg ?? null) === (x.done.kg ?? null) && x.done.reps > 0 && x.done.reps === (x.planned?.reps ?? x.done.reps));
    return { ok: s.length === 1 && s[0].state === 'finished' && sets.length === 9 && same.length === 9, detail: { workouts: s.map((x) => [x.name, x.state, Math.round(((x.endedAt ?? 0) - x.startedAt) / 60000)]), sets: sets.map((x) => [x.type, x.done?.kg ?? null, x.done?.reps ?? null]) } };
  });
  step('nothing in the old data moved', () => {
    const c = compare(old, end);
    return { ok: !c.missing.length && !c.changed, detail: { ...c, extra: c.extra.length } };
  });

  // 6. the phone restarted
  const bad = crashes(); // the restart empties the log
  step('after a phone restart every record is still there, and the pages show the same day', () => {
    adb('reboot');
    sleep(8000);
    phoneReady();
    sleep(10_000);
    setClock(`${THURSDAY}T21:00:00+01:00`);
    openApp();
    const again = dayFile('after-restart');
    const c = compare(end, again);
    toTabs('Home');
    picture('6-home');
    toTabs('Train');
    const train = find('Push done', 15);
    picture('6-train');
    return { ok: c.same && !!train, detail: { ...c, train: words().slice(0, 15) } };
  });
  // 7. the reminder to train: asked for in words, and said by the phone with Aven closed and the screen off
  step('a reminder to train typed to the Coach comes at its time on the locked phone, with Aven closed, for what is still on today', () => {
    setClock(`${THURSDAY}T21:57:00+01:00`);
    toTabs('Home');
    tap('Talk to the Coach');
    const said = coachSays('remind me to train at 22.00', /The first one: today, Wrestling/);
    sleep(3000); // it is handed over a moment after it is saved
    sh('input keyevent KEYCODE_HOME');
    sleep(1000);
    sh(`am kill ${PKG}`);
    sh('input keyevent KEYCODE_SLEEP');
    const card = () => sh('dumpsys notification --noredact').split('NotificationRecord(').find((x) => x.includes(`pkg=${PKG} `) && x.includes(' id=4 '));
    let up;
    for (const until = Date.now() + 360_000; !(up = card()) && Date.now() < until;) sleep(3000);
    const at = sh('date +%H:%M'), title = up?.match(/android\.title=\w+ \(([^)]*)\)/)?.[1];
    sh('input keyevent KEYCODE_WAKEUP');
    sleep(1500);
    picture('7-time-to-train');
    sh('wm dismiss-keyguard');
    sleep(1500);
    return { ok: !!up && /Wrestling/.test(title ?? '') && at >= '22:00', detail: { said, at, title } };
  });
  /** A button on a card in the shade or on the lock screen; a folded card shows its own after Expand. */
  const onCard = (label) => {
    const press = (t) => { let all = []; try { all = nodes(); } catch { return false; } const b = all.find((x) => t.test(x.text) || t.test(x.desc)); if (b) { sh(`input tap ${b.x} ${b.y}`); sleep(1500); } return !!b; };
    let hit = press(label);
    for (let i = 0; i < 4 && !hit && press(/^expand$/i); i++) hit = press(label);
    return hit;
  };
  const isLocked = () => /isKeyguardShowing=true|mDreamingLockscreen=true/.test(sh('dumpsys window'));
  // 8. reminders and alarms: put off on its card it is still on the list, and an alarm that comes after one of Aven's own is not said to have failed
  step('a reminder comes on the locked phone, put off there with "In an hour" it is on the list at its new time, and an alarm later than it is told as set', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    const said = [coachSays('remind me to drink tea in 3 minutes', /^Reminder: drink tea/)];
    sleep(3000);
    sh('input keyevent KEYCODE_HOME');
    const up = () => sh('dumpsys notification --noredact').split('NotificationRecord(').some((x) => x.includes(`pkg=${PKG} `) && /android\.title=\w+ \(drink tea\)/i.test(x));
    sh('input keyevent KEYCODE_SLEEP');
    let came = false;
    for (const until = Date.now() + 300_000; !(came = up()) && Date.now() < until;) sleep(3000);
    sh('input keyevent KEYCODE_WAKEUP');
    sleep(2000);
    picture('8-reminder-locked');
    const locked = isLocked(), off = onCard(/^in an hour$/i);
    picture('8-in-an-hour');
    const at = sh('date +%H:%M');
    sh('wm dismiss-keyguard');
    sleep(1500);
    toTabs('Home');
    tap('Talk to the Coach');
    const hour = String((Number(at.slice(0, 2)) + 1) % 24).padStart(2, '0');
    said.push(coachSays('what reminders do I have', new RegExp(`Drink tea: today at ${hour}:`)));
    // no clock on this phone to set one in: then "didn't happen" is the truth
    const clock = /deskclock|\.clock/i.test(sh('cmd package query-activities --brief -a android.intent.action.SET_ALARM'));
    if (clock) said.push(coachSays('wake me at 7 in the morning', /^Alarm in the phone.s clock: tomorrow at 07:00|didn.t happen/));
    // asked for once more it is set once more, and another one beside it is told
    if (clock && !/didn.t happen/.test(said.at(-1))) said.push(coachSays('set another alarm for 8 in the morning', /The one for 07:00 rings too|didn.t happen/), coachSays('wake me at 7 in the morning', /The one for 08:00 rings too|didn.t happen/));
    picture('8-alarm');
    return { ok: came && locked && off && !said.some((x) => /didn.t happen/.test(x)), detail: { came, locked, off, at, clock, said } };
  });
  // 9. the phone's calendar, with one made up here: read, added to, changed, undone and taken out, and looked up in the calendar itself each time
  step('a made-up calendar: what is in it is said, and what Aven adds, moves, undoes and deletes is what stands there', () => {
    const cal = 'content://com.android.calendar', as = 'caller_is_syncadapter=true&account_name=made-up&account_type=LOCAL';
    sh(`content insert --uri '${cal}/calendars?${as}' --bind account_name:s:made-up --bind account_type:s:LOCAL --bind name:s:made-up --bind calendar_displayName:s:Made-up --bind ownerAccount:s:made-up --bind calendar_access_level:i:700 --bind visible:i:1 --bind sync_events:i:1 --bind calendar_color:i:255`);
    const id = sh(`content query --uri '${cal}/calendars' --projection _id:account_name`).match(/_id=(\d+), account_name=made-up/)?.[1];
    if (!id) throw new Error(`no made-up calendar: ${sh(`content query --uri '${cal}/calendars' --projection _id:account_name`).slice(0, 300)}`);
    const day = new Date(Date.parse(`${sh('date +%F')}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10), ms = (t) => Date.parse(`${day}T${t}:00+01:00`);
    sh(`content insert --uri '${cal}/events' --bind calendar_id:i:${id} --bind title:s:Dentist --bind dtstart:l:${ms('16:00')} --bind dtend:l:${ms('16:45')} --bind eventTimezone:s:Europe/Copenhagen`);
    const there = () => (sh(`content query --uri '${cal}/events' --projection title:dtstart:dtend:deleted`).match(/title=.*/g) ?? []).filter((x) => /deleted=0/.test(x) && /title=Wrestling/i.test(x))
      .map((x) => [x.match(/dtstart=(\d+)/)?.[1], x.match(/dtend=(\d+)/)?.[1]].map((n) => new Date(Number(n) + 3_600_000).toISOString().slice(0, 16)).join(' '));
    const is = (...times) => { let now; for (let i = 0; i < 10; i++) { now = there(); if (JSON.stringify(now) === JSON.stringify(times)) return true; sleep(1000); } return `it holds ${JSON.stringify(now)}, not ${JSON.stringify(times)}`; };
    toTabs('Home');
    tap('Talk to the Coach');
    tap(/^Ask your Coach/);
    type('what have I got tomorrow');
    tap('Send', { by: sendLow });
    // Android asks once, and the answer waits for it
    const asked = !!find('Allow', 20);
    if (asked) { picture('9-android-asks'); tap('Allow'); }
    const dentist = !!find(/16:00.*Dentist/, 25);
    const seen = [];
    const go = (line, answer, ...times) => { const said = coachSays(line, answer); seen.push([line, said.slice(0, 80), is(...times)]); };
    go('put wrestling in my calendar tomorrow from 18:30 to 20:00', /^In your calendar: Wrestling/, `${day}T18:30 ${day}T20:00`);
    picture('9-in-the-calendar');
    go('move it to 19:00', /^Wrestling: .*19:00/, `${day}T19:00 ${day}T20:30`);
    go('undo that', /^undid: Wrestling/i, `${day}T18:30 ${day}T20:00`);
    go('delete it', /^Out of your calendar: Wrestling/);
    go('undo that', /^undid: Out of your calendar/i, `${day}T18:30 ${day}T20:00`);
    picture('9-calendar-undone');
    return { ok: asked && dentist && seen.every((x) => x[2] === true), detail: { asked, dentist, seen } };
  });
  pages();
  // 9b. the Coach writes Home (docs/adaptive.md): the switch as he turns it, and a line with Claude's answer made up here, so
  // nothing is asked or paid. The new Home is the one whose words can be tapped; it is turned off again.
  step('the Coach writes Home: its page in Settings, its line on the new Home, why it says it, a no and taking it back', () => {
    // GitHub's build has none of the new Home's pictures: after 25 seconds it gives way to a still one with the same words, and those can be
    // tapped. Home is never pressed while it stands there: that pulls the widgets out over the words.
    const home = () => { toTabs('Home'); sleep(45_000); }; // from a page of Settings
    const settings = () => { tap('You and settings'); tap(/^Settings/, { scroll: true, by: pickTop }); }, writes = /^The Coach writes Home/, turn = /^Write what Home says/;
    toTabs('Home');
    settings();
    tap(/^Try the new Home/, { scroll: true, by: pickTop });
    tap(writes, { scroll: true, by: pickTop });
    const clean = !!find(turn, 40) && !find('Last thought', 1);
    picture('9b-coach-home-off');
    tap(turn);
    const key = !!find(/^It needs your Claude key/, 10);
    picture('9b-coach-home-on');
    const line = 'Push is done and you weigh {weight}. Rest well.', page = { from: '05:00', to: '04:00', until: '', line, brief: 'Every set you planned is in. Legs come next, so an early night pays off more than one more snack does.', more: '', number: '', button: '', top: '', about: 'your training', why: 'You finished Push today, and your newest weigh-in is {weight}.' };
    writeFileSync(join(RUN, 'home.json'), JSON.stringify({ pages: [page], quiet: false, notebook: ['Trains Push on Thursdays and likes it short.'] }));
    push(join(RUN, 'home.json'), 'home.json');
    const wrote = ask('home', 'home.json'), said = /^Push is done and you weigh \d[\d.]* kg\. Rest well\.$/;
    if (!wrote.pages?.length) return { ok: false, detail: { wrote } }; // the app's own check refused the answer: nothing will stand on Home
    home();
    const there = !!find(said, 20);
    picture('9b-the-line');
    tap(said);
    const why = !!find('Your Coach', 15) && !!find(/Why it says this: You finished Push today/, 5), all = ['Talk about it', 'Not this again', 'Nothing more about your training', 'That’s wrong'].filter((w) => !find(w, 3));
    picture('9b-why-it-says-this');
    tap('Not this again');
    picture('9b-not-this-again');
    const gone = !find(said, 2);
    // the no stands in Settings with what the thought cost, and is taken back there (Undo in the note is for the OnePlus: too short for this slow machine)
    settings();
    tap(writes, { scroll: true, by: pickTop });
    // (the page is still sliding in when it is first asked, and one look can take this machine ten seconds: 30 Dec, seen in the picture and not found)
    const cost = !!find(/\$0\.0[1-9] of \$2\.20/, 40), after = cost ? undefined : words();
    picture('9b-coach-home-after');
    tap(/^Push is done and you weigh .*Not this again$/, { scroll: true, by: pickTop });
    tap('Take it back');
    home();
    const back = !!find(said, 20);
    settings();
    tap(writes, { scroll: true, by: pickTop });
    tap(turn); // off
    const off = !!find(/^Write what Home says, Off$/, 10);
    sh('input keyevent KEYCODE_BACK');
    sleep(1200);
    tap(/^Try the new Home/, { scroll: true, by: pickTop });
    toTabs('Home');
    const quiet = !find(said, 5);
    return { ok: clean && key && wrote.ok && there && why && !all.length && gone && back && cost && off && quiet, detail: { clean, key, wrote, there, why, missing: all, gone, back, cost, after, off, quiet, seen: words().slice(0, 15) } };
  });
  // 10. the number pad open, the phone locked, the last set done and the workout finished without unlocking, and then a new one
  step('locked with the number pad open: Done and then Finish on the card end the workout, and the next one starts clean', () => {
    toTabs('Train');
    tap(/^Push$/, { scroll: true });
    if (!find('Log set', 8)) tap('Start', { scroll: true });
    for (let i = 0; i < 12; i++) { const n = count(); if (!n || n[0] >= n[1] - 1) break; logSet(); }
    const before = count();
    tap(/^Change the numbers/, { sec: 60 }); // the big numbers, or the line under the clock when the rest is over
    sleep(2000);
    const pad = !!find('Delete', 8);
    picture('10-number-pad');
    sleep(8000); // the card takes no second Done sooner
    const lock = () => { sh('input keyevent KEYCODE_SLEEP'); sleep(1500); sh('input keyevent KEYCODE_WAKEUP'); sleep(1500); };
    lock();
    const done = onCard(/^done$/i);
    sleep(4000);
    lock();
    picture('10-finish-on-the-lock-screen');
    const locked = isLocked(), finish = onCard(/^finish$/i);
    sleep(2000);
    picture('10-saved');
    sh('wm dismiss-keyguard');
    sleep(1500);
    toTabs('Train');
    const over = dayFile('after-lock-finish').records.filter((r) => r.kind === 'session' && !r.deleted && (r.state === 'active' || r.state === 'paused')).length === 0;
    tap('Empty workout', { scroll: true });
    const fresh = !!find('Add exercise', 20) || !!find(/Add your first exercise|Add an exercise/, 5), padGone = !pick(nodes(), 'Delete');
    picture('10-new-workout');
    return { ok: pad && done && locked && finish && over && fresh && padGone, detail: { before, pad, done, locked, finish, over, fresh, padGone, shows: words().slice(0, 20) } };
  });
  bad.push(...crashes());
  check('thursday: no crash and no freeze the whole day', !bad.length && !!appPid(), bad);
}
/** The ruler's marks on the amount page (src/native/screens/food/Dial.tsx GAP), in dp. */
const RULER_GAP = Number(readFileSync(new URL('../../src/native/screens/food/Dial.tsx', import.meta.url), 'utf8').match(/const GAP = (\d+)/)[1]);

/** The plain pages (docs/native-app.md, "Plain pages"): each opens on its own name and draws what it is for, with a picture. */
function pages() {
  const open = (name, tab, way, title, sees, /** further down than the screen shows */ below = []) => step(`the page "${name}" opens`, () => {
    toTabs(tab);
    for (const w of way) typeof w === 'function' ? w() : tap(w, { scroll: true, by: pickTop });
    const has = [title, ...sees].map((w) => [String(w), !!find(w, 12)]);
    picture(`page-${name.toLowerCase().replaceAll(' ', '-')}`);
    const back = !!pick(nodes(), 'Back');
    for (const w of below) has.push([String(w), !!scrollTo(w)]);
    const missing = has.filter(([, there]) => !there).map(([w]) => w);
    return { ok: !missing.length && back, detail: missing.length ? { missing, seen: words().slice(0, 40) } : has.length };
  });
  const you = 'You and settings';
  open('Your log', 'Home', [you, /^Your log/], 'Your log', ['Log something', /^Today, 3 Dec/, 'Workouts', 'Push'], ['250 ml']); // the day's foods stand above its water
  open('Goals', 'Home', [you, /^Goals/], 'Goals', ['A new goal']);
  open('Weekly review', 'Home', [you, /^Weekly review/], 'Weekly review', ['Training', 'Workouts', 'Lifted']);
  open('Strength', 'Home', [you, /^Strength/], 'Strength', [/bench press/i]);
  open('One lift', 'Home', [you, /^Strength/, /bench press/i], /bench press/i, ['Next time', 'Your best', 'Heaviest']);
  open('Settings', 'Home', [you, /^Settings/], 'Settings', ['kg', /^Not set|\d/]);
  open('Send a report', 'Home', [you, /^Send a report/], 'Send a report', []);
  open('Your week', 'Train', [/^Your week/], 'Your week', ['This week', /^Today, 3 Dec/, 'Push', 'Done']);
  open('Change your routines', 'Train', [/^Change your routines/], 'Routines', ['Push', 'New routine']);
  open('One routine', 'Train', [/^Change your routines/, /^Push/], 'Push', [/bench press/i, /rest 20 s/]);
  // the routine has the same name: the workout is the one under "Recent"
  const underRecent = (all, w) => { const from = all.find((x) => /^recent$/i.test(x.text)); return from && pick(all.filter((x) => x.y > from.y), w); };
  open('An old workout', 'Train', [() => tap(/^Legs$/, { scroll: true, by: underRecent })], 'Legs', ['Set 1', /^\d+ sets( ·|\n)/]);
  open('Sleep and recovery', 'Health', [/^Sleep and recovery/], 'Sleep and recovery', ['Last night', 'Last 7 days', /nights measured/]);
}

// ---- watch: the numbers from Health Connect, in and out ---------------------------------------------------------------
// docs/native-app.md, "The watch on GitHub's phone". A pretend watch app (tools/native-app/fake-watch/) puts made-up numbers into
// the phone's real Health Connect; Aven is connected on its own page and must hold exactly those, once.
const FAKE = 'dev.aven2.fakewatch';
function fake(what) {
  sh('logcat -c');
  sh(`am start -W -n ${FAKE}/.Main --es do ${what}`);
  for (let i = 0; i < 30; i++) {
    sleep(1000);
    const said = adb('logcat', '-d', '-s', 'fakewatch:I').split('\n').map((l) => l.split(/fakewatch\s*: /)[1]?.trim()).filter(Boolean);
    if (said.some((l) => new RegExp(`^${what} (done|failed)`).test(l))) return said;
  }
  throw new Error(`the pretend watch did not answer to ${what}`);
}
/** Android's own pages that ask for health numbers: everything on, Allow, until they are gone. Gives back what each showed. */
function allowAll(name) {
  const pages = [], turned = new Set(); // a switch tapped twice is off again
  for (let i = 0; i < 8; i++) {
    sleep(2500);
    const front = sh('dumpsys activity activities | grep -m1 -i topResumedActivity');
    if (!/health/i.test(front) || front.includes(FAKE) || front.includes(PKG)) { if (i > 1 || pages.length) break; continue; }
    let all = nodes();
    pages.push(all.map((x) => x.text).filter(Boolean).slice(0, 14));
    picture(`allow-${name}-${pages.length}`);
    const ready = () => all.some((x) => x.text === 'Allow' && !x.off);
    for (const w of ['Get started', 'Allow all', /past data/i, /background/i]) {
      // Allow can be pressed after the first switch: the other one is still off then
      const hit = (typeof w !== 'string' || !ready()) && !turned.has(w) && all.find((x) => hits(w, x.text));
      if (hit) { if (typeof w !== 'string') turned.add(w); sh(`input tap ${hit.x} ${hit.y}`); sleep(1500); all = nodes(); }
    }
    const yes = all.find((x) => x.text === 'Allow');
    if (yes) sh(`input tap ${yes.x} ${yes.y}`);
  }
  return pages;
}
const granted = (pkg) => [...sh(`dumpsys package ${pkg}`).matchAll(/android\.permission\.health\.(\w+): granted=true/g)].map((m) => m[1]);

function watch() {
  if (!phoneApk || !existsSync(phoneApk)) throw new Error('Give the pretend watch as the fourth argument (tools/native-app/fake-watch/build.mjs).');
  phoneReady();
  [screenW, screenH] = (sh('wm size').match(/(\d+)x(\d+)/) ?? [0, 1080, 2400]).slice(1).map(Number);
  adb('logcat', '-b', 'all', '-c');
  setClock(`${THURSDAY}T17:00:00+01:00`);
  adb('uninstall', FAKE);
  cleanInstall();
  if (!/Success/.test(adb('install', phoneApk))) throw new Error('the pretend watch could not be installed');
  const before = new Date(Date.parse(THURSDAY) - 86_400_000).toISOString().slice(0, 10), old = new Date(Date.parse(THURSDAY) - 100 * 86_400_000).toISOString().slice(0, 10);
  const bad = []; // each question to the pretend watch empties the log
  const told = (what) => { bad.push(...crashes()); return fake(what); };

  step('the pretend watch may write, and puts its numbers into Health Connect', () => {
    sh(`am start -W -n ${FAKE}/.Main --es do ask`);
    const pages = allowAll('fake');
    const said = told('write');
    return { ok: said.includes('write done'), detail: { pages, may: granted(FAKE).length, said } };
  });
  step('one tap on Connect and Android\'s own question connect Aven', () => {
    toTabs('Health');
    tap(/^Watch/, { scroll: true });
    picture('1-before');
    tap('Connect');
    const pages = allowAll('aven');
    const may = granted(PKG);
    const all = find('All here', 180); // two years, a month at a time, on a slow machine
    picture('2-connected');
    return { ok: !!all && may.length === 18, detail: { questions: pages.length, pages, may } };
  });
  // a no above is still worth the rest of the day: the same permissions, given from outside
  if (granted(PKG).length < 18) {
    const asks = [...sh(`dumpsys package ${PKG}`).matchAll(/android\.permission\.health\.\w+/g)].map((m) => m[0]);
    for (const p of new Set(asks)) sh(`pm grant ${PKG} ${p}`);
    try { openApp(); if (find('Connect', 5)) tap('Connect'); else tap('Read everything again', { scroll: true }); find('All here', 180); } catch { /* the next steps say what is missing */ }
  }
  let first = dayFile('synced');
  step('the night is there with its stages, its times and the heart through it, and the one from 100 days ago too', () => {
    const nights = live(first, 'sleep'), n = nights.find((x) => x.day === THURSDAY), o = nights.find((x) => x.day === old);
    const detail = { nights: nights.map((x) => [x.day, x.minutes]), heart: n?.heart?.filter((x) => x !== null).length, n: n && { start: sh(`date -d @${Math.round(n.start / 1000)} +%H:%M`), min: n.minutes, deep: n.deepMin, rem: n.remMin, light: n.lightMin, awake: n.awakeMin, avgHr: n.avgHr, stages: n.stageList?.length, heart: n.heart?.length } };
    return { ok: nights.length === 3 && !!o && n?.minutes === 460 && n.deepMin === 90 && n.remMin === 90 && n.lightMin === 280 && n.awakeMin === 20 && n.stageList?.length === 5 && n.heart?.length === 96 && n.heart.filter((x) => x !== null).length === 48 && n.avgHr >= 54 && n.avgHr <= 56 && n.source === 'watch', detail };
  });
  step('steps, resting heart rate, the run and the weigh-in are there; the gym session the watch saw is not a second workout', () => {
    const days = Object.fromEntries(live(first, 'healthDay').map((d) => [d.day, [d.steps, d.restHr]]));
    const acts = live(first, 'activity').map((a) => [a.day, a.type, a.durationSec, a.distanceM, a.kcal, a.avgHr, a.maxHr]), kg = live(first, 'bodyweight').map((w) => [w.day, w.kg]);
    return { ok: days[THURSDAY]?.[0] === 5000 && days[THURSDAY]?.[1] === 54 && days[before]?.[0] === 7000 && acts.length === 1 && acts[0][1] === 'run' && acts[0][2] === 1800 && JSON.stringify(kg) === JSON.stringify([[before, 82.3]]), detail: { days, acts, kg } };
  });
  const toWatch = () => { toTabs('Health'); tap(/^Watch/, { scroll: true }); };
  const syncAgain = () => { tap('Sync now', { scroll: true }); find('Sync now', 60); sleep(1000); };
  step('synced again, nothing is there twice', () => {
    toWatch();
    syncAgain();
    const again = dayFile('synced-again');
    // the hourly note can fall between the two readings: one more time of day with the same count on today's record is no double
    const had = new Map(live(first, 'healthDay').map((d) => [d.id, d]));
    const noted = (d) => { const was = had.get(d.id), n = was?.stepsAt?.length ?? 0; return n > 0 && d.steps === was.steps && d.stepsAt?.length === n + 1 && JSON.stringify(d.stepsAt.slice(0, n)) === JSON.stringify(was.stepsAt) && d.stepsAt[n][1] === d.steps; };
    const same = (d) => ({ ...d, stepsAt: had.get(d.id).stepsAt, updatedAt: had.get(d.id).updatedAt, rev: had.get(d.id).rev, stamp: had.get(d.id).stamp });
    const c = compare(first, { ...again, records: again.records.map((r) => (r.kind === 'healthDay' && noted(r) ? same(r) : r)) });
    first = again;
    return { ok: c.same, detail: c };
  });
  step('a weigh-in and a meal logged in Aven are in Health Connect, once', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    for (const [t, answer] of [['I weigh 81.9 kg', /^(?!I weigh).*81\.9/i], ['60 g oats', /logged 60 g Oats/i]]) { tap(/^Ask your Coach/); type(t); tap('Send', { by: sendLow }); if (!find(answer, 25)) throw new Error(`no answer to "${t}"`); }
    toWatch();
    tap(/^Send my weight and food/, { scroll: true });
    sleep(4000);
    syncAgain();
    picture('3-sending');
    const said = told('read').filter((l) => l.includes(PKG));
    return { ok: said.length === 2 && said.some((l) => /^weight \S+ 81\.9$/.test(l)) && said.some((l) => /^food \S+ \d\d+ kcal/.test(l)), detail: said };
  });
  step('what Aven sent does not come back, not even copied by another app', () => {
    told('echo');
    toWatch();
    syncAgain();
    const kg = live(dayFile('after-the-copy'), 'bodyweight').map((w) => [w.day, w.kg]).sort();
    return { ok: JSON.stringify(kg) === JSON.stringify([[before, 82.3], [THURSDAY, 81.9]]), detail: kg };
  });
  step('a night deleted on the watch goes, the others stay', () => {
    told('forget');
    toWatch();
    syncAgain();
    const nights = live(dayFile('after-the-delete'), 'sleep').map((x) => x.day).sort();
    return { ok: nights.join() === [old, before].join(), detail: nights };
  });
  step('the hourly note of the day\'s steps is asked for', () => {
    const jobs = sh('dumpsys jobscheduler').split('\n').filter((l) => l.includes(PKG) && l.includes('WatchNotes')).map((l) => l.trim().slice(0, 120));
    return { ok: jobs.length > 0, detail: jobs.slice(0, 3) };
  });
  // nothing to do with the watch: here because no later step counts the food
  step('a line to the Coach that ends in "and" waits for the rest, and its chicken is weighed raw instead in one tap', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    tap(/^Ask your Coach/);
    type('150 g chicken breast and');
    tap('Send', { by: sendLow });
    const waits = !!find(/^And…\?/, 10) && !pick(nodes(), /^logged 150 g/i);
    picture('4-more-comes');
    sh('input keyevent KEYCODE_MOVE_END');
    sh(`input keyevent ${'KEYCODE_DEL '.repeat(4)}`);
    sleep(1000);
    tap('Send', { by: sendLow });
    const cooked = find(/^logged 150 g chicken/i, 25)?.text;
    tap('Weighed raw');
    const back = !!find('Weighed cooked', 15), raw = pick(nodes(), /^logged 150 g chicken/i)?.text;
    picture('4-weighed-raw');
    return { ok: waits && back && !!cooked && !!raw && raw !== cooked, detail: { waits, cooked, raw } };
  });
  // each change its own Undo, and one of them undone: the Coach closed the app at every opening after that (OnePlus, 27 Dec)
  step('two things in one line have an Undo each, and the Coach still opens with one of them undone', () => {
    toTabs('Home');
    tap('Talk to the Coach');
    tap(/^Ask your Coach/);
    type('200 g skyr and 500 ml water');
    tap('Send', { by: sendLow });
    find(/^logged 500 ml water/i, 25);
    const each = new Set(nodes().filter((n) => n.desc === 'Undo').map((n) => n.y)).size;
    // the newest one: an older one can lie under the top bar, where a tap does nothing
    tap('Undo', { by: pickTop });
    const undone = !!find('Undone', 15);
    picture('4-one-of-two-undone');
    sh(`am force-stop ${PKG}`);
    openApp();
    find('Talk to the Coach', 90);
    tap('Talk to the Coach');
    const again = !!find('Undone', 25), stays = !!pick(nodes(), 'Undo');
    picture('4-opened-with-one-undone');
    return { ok: each >= 2 && undone && again && stays && !crashes().length, detail: { each, undone, again, stays } };
  });
  step('the mic is by the message field and listens (this phone hears nothing, so only the pictures count)', () => {
    if (!find('Speak', 5)) return { ok: true, detail: 'this test phone has no speech recognition' };
    tap('Speak');
    if (find(/while using the app/i, 10)) tap(/while using the app/i);
    picture('4-mic-listens');
    const seen = words().slice(-12);
    sleep(8000);
    picture('4-mic-after');
    return { ok: true, detail: { seen, after: words().slice(-12) } };
  });
  bad.push(...crashes());
  check('watch: no crash and no freeze', !bad.length && !!appPid(), bad);
  adb('uninstall', FAKE);
}

// ---- friends: the Coach's first talk, as somebody new has it --------------------------------------------------------
// docs/coach/IN-APP.md, "The first talk". No key and no data. After every answer the next question has to stand on the
// screen, above the keyboard, with a picture to look at: tidy tests of the logic never showed what a friend sees.
const keyboardUp = () => /mInputShown=true/.test(sh('dumpsys input_method'));
/** Two buttons say Send in the first talk: the wide one under the answers to tap, and the round one at the right end of the field. */
const sendTop = (all) => all.filter((x) => x.desc === 'Send').sort((a, b) => a.x - b.x)[0];
const sendLow = (all) => all.filter((x) => x.desc === 'Send').sort((a, b) => b.x - a.x)[0];

function friends() {
  phoneReady();
  [screenW, screenH] = (sh('wm size').match(/(\d+)x(\d+)/) ?? [0, 1080, 2400]).slice(1).map(Number);
  adb('logcat', '-b', 'all', '-c');
  setClock(`${THURSDAY}T17:00:00+01:00`);
  const bad = [];
  let who = '', shots = 0;
  const shot = (what) => picture(`${who}-${String(++shots).padStart(2, '0')}-${what.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`);
  const begin = (name, o) => { who = name; shots = 0; cleanInstall(apk, o); find('Talk to the Coach', 90); sleep(3000); shot('home'); };
  /** What stands there now: the next question in sight, no form for a key, and the keyboard away when there is something to tap. */
  const sees = (next, { taps = true, sec = 40 } = {}) => {
    let hit = null;
    for (const until = Date.now() + sec * 1000; !hit && Date.now() < until;) { hit = nodes().filter((x) => hits(next, x.text)).at(-1) ?? null; if (!hit) sleep(400); }
    sleep(1200); // it has come to rest
    shot(String(next).slice(1, 40));
    if (!hit) throw new Error(`"${next}" never came. It shows: ${words().slice(0, 40).join(' | ')}`);
    const all = nodes(), at = all.filter((x) => hits(next, x.text)).at(-1), up = keyboardUp();
    // the ways out stand last: one of them behind the message field is a tap that opens the keyboard instead (3c63da02, and the OnePlus)
    const field = all.filter((x) => x.field).at(-1), last = all.filter((x) => /^(?:Skip this one|Just start|Spring den over|Bare gå i gang)/.test(x.desc || x.text)).sort((a, b) => a.y - b.y).at(-1);
    const wrong = [...(taps && field && last && last.y > field.y - 80 ? [`"${last.desc || last.text}" is behind the message field (at ${last.y}, the field at ${field.y})`] : []), ...(!at || at.y < 250 || at.y > screenH * (up ? 0.6 : 0.88) ? [`the question is out of sight (at ${at?.y} of ${screenH}, keyboard ${up ? 'up' : 'away'})`] : []),
      ...(taps && up ? ['the keyboard hides the answers to tap'] : []), ...(all.some((x) => /Claude key|sk-ant/i.test(`${x.text} ${x.desc}`)) ? ['a form for a key'] : [])];
    if (wrong.length) throw new Error(wrong.join('; '));
    return at.text;
  };
  const writes = (t) => { const f = nodes().filter((x) => x.field).at(-1); if (!f) throw new Error('no field to write in'); sh(`input tap ${f.x} ${f.y}`); sleep(1200); type(t); tap('Send', { by: sendLow }); };
  const says = (t, next, o) => { writes(t); return sees(next, o); };
  const taps = (t, next, o) => { for (const x of [t].flat()) tap(x); if (Array.isArray(t)) tap('Send', { by: sendTop }); return sees(next, o); };
  /** One friend's answers in order: a word to tap, [several], or { type }. The first fault doesn't end the talk. */
  const talk = (name, rows) => { for (const [answer, next, o] of rows) step(`${who}, ${name}: ${JSON.stringify(answer?.type ?? answer)}`, () => { if (!answer) return sees(next, o); return answer.type ? says(answer.type, next, o) : taps(answer, next, o); }); };

  begin('jonas', { ask: true });
  step('jonas, from Home: "Talk" leads to the first question and nothing else', () => { if (find('Talk', 15)) tap('Talk'); else tap('Talk to the Coach'); return sees(/What are you after\?$/); });
  talk('the way to his week', [
    [{ type: 'I want to get stronger and lose a bit of fat' }, /What should I call you\?$/, { taps: false }],
    [{ type: 'just call me jonas' }, /^Hi Jonas\. What do you do now/],
    [['I play a sport'], /^Which sport, and on which days/, { taps: false }],
    [{ type: 'Wrestling monday and wednesday 18.30' }, /Which other days can you train\?$/],
    [['Tuesday', 'Friday'], /How long can a workout take\?$/],
    [{ type: 'wrestling is 18.30 to 20, otherwise an hour' }, /60 minutes\. Where will you train\?$/],
    ['In a gym', /How long have you lifted weights\?$/],
    ['One to three years', /Does anything hurt/],
    [{ type: 'My shoulder is sore and my knee is not great' }, /^Here is your first week/],
  ]);
  step('jonas: the week has his days, says why, and has one button', () => {
    const top = words(), head = nodes().find((x) => /^Here is your first week/.test(x.text)), monday = nodes().find((x) => x.text === 'Monday');
    if (!head || head.y < 250 || !monday || monday.y < head.y) throw new Error(`the week doesn't open at its top (its first line at ${head?.y}, Monday at ${monday?.y})`);
    scrollTo('Put it in'); sleep(800); shot('week-and-its-button');
    const all = [...new Set([...top, ...words()])], has = (re) => all.some((x) => re.test(x));
    return { ok: has(/^Monday$/) && has(/^Wrestling/) && has(/^For your shoulder and your knee/) && !has(/^Apply/) && nodes().filter((x) => x.desc === 'Put it in').length === 1, detail: all.slice(0, 40) };
  });
  talk('what makes it his', [
    ['Put it in', /^Your week is set\..*What time do you usually train/],
  ]);
  step('jonas says no to notifications: Android asks before the answer, and the answer promises nothing', () => {
    writes('17.30');
    if (!find(/^Don.t allow$/, 20)) throw new Error(`Android never asked. It shows: ${words().slice(0, 20).join(' | ')}`);
    shot('android-asks'); tap(/^Don.t allow$/);
    const said = sees(/what got in the way\?$/);
    return { ok: /doesn.t let Aven send notifications/.test(said) && !/The phone reminds you/.test(said), detail: said };
  });
  talk('what makes it his, the rest', [
    ['No time', /keep track of what you eat\?$/],
    ['Yes, everything', /What are your days like\?$/],
    [{ type: 'I study and sleep badly before exams' }, /your food has to fit that\..*what are your weight, height, age and sex\?/, { taps: false }],
    [{ type: '82 kg, 181, 22, male' }, /How should I talk to you\?$/],
    ['Straight, no wrapping', /Is anything coming up/],
    [{ type: 'yes, I have a match on 16 January' }, /That was the last question, Jonas/],
  ]);
  step('jonas: the end shows what it all became, and leads Home', () => {
    const top = words(); scrollTo('Open Home'); sleep(800); shot('end-and-its-button');
    const all = [...new Set([...top, ...words()])], has = (re) => all.some((x) => re.test(x));
    tap('Open Home'); sleep(2500); shot('home-after');
    return { ok: has(/^Goal$/) && has(/kcal and \d+ g protein a day/) && has(/^Your shoulder and your knee$/) && has(/^17:30, once you let Aven send notifications$/) && has(/^A match on 16 January$/) && !has(/^Getting to know you$/) && has(/^First up: Full body/), detail: all.slice(0, 50) };
  });
  bad.push(...crashes());

  begin('sofie');
  tap('Talk to the Coach');
  talk('in Danish, half the way', [
    [null, /What are you after\?$/],
    [{ type: 'tabe 5 kilo' }, /Hvad skal jeg kalde dig\?$/, { taps: false }],
    [{ type: 'sofie, og jeg er 31' }, /^Hej Sofie\. Hvad træner du nu/],
    [{ type: 'jeg spiller badminton' }, /^Badminton, godt\./],
    [['Mandag', 'Torsdag'], /Hvilke andre dage kan du træne\?$/],
    [{ type: 'to gange om ugen' }, /Hvor lang tid må en træning tage\?$/],
  ]);
  step('sofie leaves half way, and Home leads back to the question that stands open', () => {
    tap('Close', { by: pickTop }); sleep(2500); shot('home-half-way');
    const there = !!find('Go on where you stopped', 10) || words().some((x) => /where you stopped/.test(x));
    if (find('Talk', 5)) tap('Talk'); else tap('Talk to the Coach');
    sees(/Hvor lang tid må en træning tage\?$/);
    return { ok: there, detail: there || words().slice(0, 30) };
  });
  talk('in Danish, the rest of it', [
    ['Cirka en halv time', /Hvor vil du træne\?$/],
    ['Hjemme med vægte', /Hvor længe har du styrketrænet\?$/],
    ['Aldrig', /Gør noget ondt/],
    [['Min ryg'], /^Her er din første uge/],
    ['Læg den ind', /^Så er din uge på plads\./],
    ['Ingen påmindelse', /hvad kom så i vejen\?$/],
    ['Det blev kedeligt', /hvad du spiser\?$/],
    ['Kun protein', /Hvordan ser dine dage ud\?$/],
    ['Spring den over', /Hvad vejer du\?/, { taps: false }],
    [{ type: '68' }, /Hvordan skal jeg tale til dig\?$/],
    ['Venligt og tålmodigt', /Sker der noget/],
    ['Der sker ikke noget', /^Det var det hele, Sofie/],
  ]);
  bad.push(...crashes());

  begin('mik');
  tap('Talk to the Coach');
  talk('in a hurry, after a long story', [
    [null, /What are you after\?$/],
    [{ type: 'I am 90 kg and want to lose 10 kg before summer, I stopped playing football because of my knee and now I sit at a desk all day' }, /What should I call you\?$/, { taps: false }],
    [{ type: 'Mikkel, but everyone calls me mik' }, /^Hi Mik\. What do you do now/],
    [{ type: 'what is a superset' }, /What do you do now/],
    ['Just start, the rest later', /Where will you train\?$/],
    ['In a gym', /Here is your first week/],
    ['Put it in', /^You.re set\. First up:/],
  ]);
  step('mik: the week he took is there', () => {
    tap('Open Home'); sleep(2500); shot('home-after');
    tap('Train', { by: pickTop }); sleep(2500); shot('train-after');
    return { ok: words().some((x) => /Full body/.test(x)), detail: words().slice(0, 40) };
  });
  bad.push(...crashes());

  // somebody who has used Aven before, on a new phone
  const NAME = 'aven-backup-2026-11-30.json';
  begin('back');
  adb('push', join(DATA, 'made-up-old-aven.json'), `/sdcard/Download/${NAME}`);
  sh('content call --uri content://media --method scan_volume --arg external_primary');
  step('back: their old data is one tap from the hello, and the Coach goes on from there', () => {
    tap('Talk to the Coach'); sees(/What are you after\?$/);
    tap('I’ve used Aven before'); sleep(1500); shot('used-before');
    tap('Choose the file');
    if (!find(NAME, 12)) { tap(/Show roots/); tap('Downloads'); }
    tap(NAME);
    const go = find('Bring it in', 60); sleep(1500); shot('what-comes-in');
    const at = nodes().find((x) => x.desc === 'Bring it in');
    if (!go || !at || at.y < 300 || at.y > screenH * 0.88) throw new Error(`"Bring it in" is out of sight (at ${at?.y} of ${screenH})`);
    tap('Bring it in');
    // the last card says it is in, with what it holds, and leads Home: no key to ask for, and nothing left to choose
    const said = sees(/^Your Aven data is in/, { taps: false, sec: 90 });
    tap('Open Home'); sleep(2500); shot('home-with-his-data');
    return { ok: !!pick(nodes(), 'Talk to the Coach') && !pick(nodes(), 'Bring it in'), detail: said };
  });
  bad.push(...crashes());
  check('friends: no crash and no freeze', !bad.length && !!appPid(), bad);
}

const gates = { e9a, e9c, e8a, e8c, start, thursday, watch, friends };
if (!gates[gate]) { console.error(`No gate ${gate}.`); process.exit(1); }
try { gates[gate](); } catch (err) { check(`${gate}: ran to the end`, false, String(err)); if (['thursday', 'watch', 'friends'].includes(gate) && !gone) phoneThere(); }
if (!gone && ['start', 'thursday', 'watch', 'friends'].includes(gate)) writeFileSync(join(RUN, 'log.txt'), adb('logcat', '-d', '-t', '5000')); // no phone of his here: an emptied emulator
writeFileSync(join(RUN, 'results.json'), JSON.stringify({ serial, gate, apk, at: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} checks passed. Files: ${RUN}`);
process.exit(gone ? 3 : results.every((r) => r.ok) ? 0 : 1); // 3: the emulator died, which says nothing about the app
