// Stage 0, checkpoint 2: the backup rehearsals on an emulator (MASTER-PLAN.md section 9: E9a; E9c and E8a build on it).
//   node tools/native-app/data-proof.mjs emulator-5590 e9a <test-build.apk>
// Needs an emulator with root (adb root) and a test build (it has the proof runner, src/native/data/proofRunner.ts).
// Emulators only: it uninstalls and reinstalls the test app. Inputs: D:\aven2-build\proofs\data\ (made by
// tests/engine/proof-data.test.ts with AVEN_WRITE_PROOF_DATA=1). Results go to D:\aven2-build\proofs\.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', 'adb.exe');
const PKG = 'dev.aven2.test';
const [serial, gate = 'e9a', apk] = process.argv.slice(2);
if (!/^emulator-\d+$/.test(serial || '')) { console.error('Give an emulator serial (emulator-NNNN): this uninstalls the test app.'); process.exit(1); }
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
const PROOF = `/data/data/${PKG}/files/proof`;

/** Put a file into the app's own proof folder, owned and labelled as the app's (root on the emulator). */
function push(local, name) {
  adb('push', local, `/data/local/tmp/${name}`);
  const uid = sh(`stat -c %u /data/data/${PKG}`);
  sh(`mkdir -p ${PROOF} && cp /data/local/tmp/${name} ${PROOF}/${name} && chown -R ${uid}:${uid} ${PROOF} && restorecon -R ${PROOF} && rm /data/local/tmp/${name}`);
}
function pull(name, local) {
  const r = spawnSync(ADB, ['-s', serial, 'exec-out', `cat ${PROOF}/${name}`], { maxBuffer: 256 << 20 });
  writeFileSync(local, r.stdout);
  return local;
}
let n = 0;
/** Ask the app for one step and wait for its answer. The app looks for a request when it comes to the front. */
function ask(action, file) {
  const id = `q${Date.now()}-${n++}`;
  const tmp = join(RUN, 'request.json');
  writeFileSync(tmp, JSON.stringify({ id, action, file }));
  sh(`rm -f ${PROOF}/result.json`);
  push(tmp, 'request.json');
  sh('input keyevent KEYCODE_HOME');
  sleep(800);
  sh(`am start -W -n ${PKG}/dev.aven2.app.MainActivity`);
  for (let i = 0; i < 120; i++) {
    sleep(1000);
    const t = sh(`cat ${PROOF}/result.json 2>/dev/null`);
    if (t.startsWith('{')) { const r = JSON.parse(t); if (r.id === id) return r; }
  }
  throw new Error(`no answer to ${action} ${file}`);
}
function cleanInstall() {
  if (!apk || !existsSync(apk)) throw new Error('Give the test build\'s .apk as the third argument.');
  adb('uninstall', PKG);
  const r = adb('install', apk);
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

const gates = { e9a };
if (!gates[gate]) { console.error(`No gate ${gate}.`); process.exit(1); }
try { gates[gate](); } catch (err) { check(`${gate}: ran to the end`, false, String(err)); }
writeFileSync(join(RUN, 'results.json'), JSON.stringify({ serial, gate, apk, at: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} checks passed. Files: ${RUN}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
