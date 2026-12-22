// Stage 0, checkpoint 2: the backup rehearsals on an emulator (MASTER-PLAN.md section 9: E9a, E9c, E8a).
//   node tools/native-app/data-proof.mjs emulator-5590 e9a|e9c <test-build.apk>
//   node tools/native-app/data-proof.mjs emulator-5590 e8a <test-build.apk> <phone-build.apk> <export-only-update.apk>
//   node tools/native-app/data-proof.mjs emulator-5590 e8c <A.apk> <B.apk> <C.apk>   (today, additive change, recovery build)
//   node tools/native-app/data-proof.mjs emulator-5590 start <test-build.apk>         (the start-up test GitHub runs)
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
  throw new Error(`no answer to ${action} ${file}`);
}
function cleanInstall(file = apk) {
  if (!file || !existsSync(file)) throw new Error(`No build at ${file}.`);
  adb('uninstall', PKG);
  const r = adb('install', file);
  if (!/Success/.test(r)) throw new Error(`install: ${r}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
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
  check('E9c: the start and set 1 went into history on open', /"through":2/.test(rec), rec.slice(rec.indexOf('{')).slice(0, 300));
  push(join(RUN, 'request.json'), 'hold-recording'); // any file: while it is there, a test build leaves lines unrecorded
  door(req('set.done', { setId: sets[1].id }, 2));
  const out1 = ask('out', 'full-1.json');
  const f1 = read(pull('full-1.json', join(RUN, 'full-1.json')));
  check('E9c: the file carries the Coach store, all four keys', out1.ok && sameCoach(f1.extras?.coach, f1.extras?.coach).keys.length === 4, out1.coachKeys);
  check('E9c: the file carries the held line, with history at line 2', f1.extras?.journal?.lines?.length >= 1 && f1.extras?.journal?.after?.[w] === 2, { lines: f1.extras?.journal?.lines?.length, after: f1.extras?.journal?.after });
  check('E9c: every kind of record is in the file', ['session', 'slot', 'set', 'exercise', 'activity', 'routine', 'plan', 'food', 'dayNote', 'water', 'bodyweight', 'measurement', 'sleep', 'healthDay', 'memory', 'coachItem', 'settings', 'foodItem'].every((k) => f1.counts[k] > 0), f1.counts);
  // a clean install takes it in
  cleanInstall();
  push(join(RUN, 'full-1.json'), 'full-1.json');
  const back = ask('in', 'full-1.json');
  check('E9c: the file comes in on a clean install; the Coach conversation comes back', back.ok && /came back/.test(back.note ?? ''), back);
  check('E9c: the held line is replayed into history, after where history stood', back.journal?.[w]?.through === 3, back.journal);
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

const gates = { e9a, e9c, e8a, e8c, start };
if (!gates[gate]) { console.error(`No gate ${gate}.`); process.exit(1); }
try { gates[gate](); } catch (err) { check(`${gate}: ran to the end`, false, String(err)); }
if (gate === 'start') writeFileSync(join(RUN, 'log.txt'), adb('logcat', '-d', '-t', '5000')); // no phone of his here: an emptied emulator
writeFileSync(join(RUN, 'results.json'), JSON.stringify({ serial, gate, apk, at: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} checks passed. Files: ${RUN}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
