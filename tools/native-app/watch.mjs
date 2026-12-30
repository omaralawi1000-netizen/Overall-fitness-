// Aven on Omar's watch (src/watch, docs/watch.md): build it, put it on, and prove the phone wakes it.
//   node tools/native-app/watch.mjs build                 (needs Gradle 9.4.1, AVEN_GRADLE=<gradle>, and the test key)
//   node tools/native-app/watch.mjs install               (updates over the old one; allows notifications, nothing else)
//   node tools/native-app/watch.mjs wake                  (about a minute and a half, with pictures; AVEN_PHONE=<his phone>)
//   node tools/native-app/watch.mjs follow                (writes down what the app says while he trains, until Ctrl+C)
// AVEN_WATCH=<address>. The phone keeps his real log: `wake` sends its pretend workout to the watch only and saves nothing
// on the phone, and stops if a real workout is open. There is no uninstall here: the phone's test app has the same id.
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const win = process.platform === 'win32';
const ADB = join(process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'), 'platform-tools', win ? 'adb.exe' : 'adb');
const { AVEN_WATCH: WATCH, AVEN_PHONE: PHONE } = process.env;
const PKG = 'dev.aven2.test', APP = `${PKG}/dev.aven2.watch.MainActivity`;
const SRC = join(import.meta.dirname, '../../src/watch');
const APK = join(process.env.AVEN_WATCH_OUT || (win ? 'D:/aven2-build/watch' : '/tmp/aven-watch'), 'app/outputs/apk/release/app-release.apk');
const PROOFS = process.env.AVEN_PROOF_DIR || 'D:\\aven2-build\\proofs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(`[${new Date().toLocaleTimeString('en-GB')}] ${s}`);
const raw = (to, args, o = {}) => execFileSync(ADB, ['-s', to, ...args], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...o });

/** The watch drops Wi-Fi debugging when it naps: connect again instead of giving up. */
async function sh(cmd) {
  for (let i = 1; ; i++) {
    try { return raw(WATCH, ['shell', cmd]); } catch (e) {
      if (i >= 6) throw e;
      try { execFileSync(ADB, ['connect', WATCH], { stdio: 'ignore' }); } catch { /* asleep: once more below */ }
      await sleep(3000 * i);
    }
  }
}
async function isWatch() {
  if (!WATCH) throw new Error('Set AVEN_WATCH to the watch\'s address.');
  const kind = (await sh('getprop ro.build.characteristics')).trim();
  if (!kind.split(',').includes('watch')) throw new Error(`${WATCH} is not a watch (it says "${kind}"). Nothing was done.`);
}

/** The phone's test build has a door for adb (CoreProvider.kt, TestDoor). */
function phone(method, arg) {
  const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;
  const out = raw(PHONE, ['shell', `content call --uri content://${PKG}.coretest --method ${method}${arg === undefined ? '' : ` --arg ${q(JSON.stringify(arg))}`}`]);
  const m = out.match(/json=([\s\S]*)\}\]\s*$/);
  if (!m) throw new Error(`The phone's door doesn't know "${method}": its build is older than the watch app. ${out.trim()}`);
  return m[1] === 'null' ? null : JSON.parse(m[1]);
}
function picture(name) {
  mkdirSync(PROOFS, { recursive: true });
  const file = join(PROOFS, `watch-${name}-${Date.now()}.png`);
  writeFileSync(file, raw(WATCH, ['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
  return file;
}

/** Vibrations the watch itself says it played for Aven. */
async function vibrations(since) {
  const year = new Date().getFullYear(), seen = new Map();
  for (const line of (await sh('dumpsys vibrator_manager')).split('\n')) {
    const m = line.includes(PKG) && line.match(/(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3}) \|\s*\w+\s*\|\s*(\w+)\s*\|\s*duration:\s*(\d+)ms/);
    if (!m) continue;
    const at = new Date(year, +m[1] - 1, +m[2], +m[3], +m[4], +m[5], +m[6]).getTime();
    if (at >= since) seen.set(at, { at, status: m[7], durationMs: +m[8] });
  }
  return [...seen.values()].sort((a, b) => a.at - b.at);
}

function build() {
  execFileSync(process.env.AVEN_GRADLE || 'gradle', [':app:testDebugUnitTest', ':app:assembleRelease'], { cwd: SRC, stdio: 'inherit', shell: win });
  say(APK);
}

async function install() {
  await isWatch();
  say(raw(WATCH, ['install', '-r', APK]).trim());
  await sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  const blocked = (await sh('dumpsys notification')).split('\n').some((l) => l.includes(`AppSettings: ${PKG} `) && l.includes('importance=NONE'));
  say(blocked ? 'Samsung blocks its notifications: he turns them on for Aven in the watch\'s Settings, Notifications. Without them there is no bar on the watch face.' : 'Notifications allowed. Nothing else asked for.');
}

const set = (id, exerciseId, exercise, kg, reps, more = {}) => ({ id, slotId: `x-${exerciseId}`, exerciseId, exercise, type: 'working', plan: { kg, reps }, restSec: 30, ...more });
/** The phone's letter about a workout that isn't there: before the first set, or 30 s from the end of the first rest. */
export function pretend(now, resting) {
  const done = resting ? { done: { kg: 65, reps: 8, atWall: now } } : {};
  return { read: [], until: now + 600_000, state: { kind: 'aven.workout-core', format: 2, workoutId: 'pretend', title: 'Pull', rev: resting ? 2 : 1, seq: resting ? 2 : 1, status: 'running',
    sets: [set('p1', 'barbell-row', 'Barbell row', 65, 8, { ...done, last: { kg: 62.5, reps: 8 } }), set('p2', 'barbell-row', 'Barbell row', 65, 8, { last: { kg: 62.5, reps: 7 } }), set('p3', 'lat-pulldown', 'Lat pulldown', 45, 10)],
    rest: resting ? { afterSetId: 'p1', totalSec: 30, endsAtMono: 1_030_000, endsAtWall: now + 30_000, ticket: 'pretend#2', phase: 'running' } : null,
    undo: resting ? [{ seq: 2, command: 'set.done', setId: 'p1' }] : [], clock: { offset: now - 1_000_000 }, lang: 'en', unit: 'kg' } };
}

async function wake() {
  await isWatch();
  if (!PHONE) throw new Error('Set AVEN_PHONE to his phone.');
  if (phone('state')?.status === 'running') throw new Error('A real workout is open on the phone. Nothing was done.');
  phone('pretend'); // an older build doesn't know it, and says so here, before the watch is touched
  const checks = [], pictures = [];
  let error;
  const check = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); say(`${pass ? 'PASS' : 'FAIL'} ${name}`); };
  const began = +(await sh('date +%s%3N')).trim(), from = (await sh("date +'%m-%d %H:%M:%S.000'")).trim();
  const log = async () => (await sh(`logcat -d -v time -s AvenWatch -T '${from}'`)).split('\n').filter((l) => l.includes('AvenWatch'));
  const waitFor = async (re, ms, after = 0) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(700)) { const l = (await log()).slice(after).find((x) => re.test(x)); if (l) return l; } return null; };
  const onTop = async () => new RegExp(`(mResumedActivity|topResumedActivity)[^\\n]*${PKG.replaceAll('.', '\\.')}`).test(await sh('dumpsys activity activities'));
  const phoneNow = () => +raw(PHONE, ['shell', 'date +%s%3N']).trim();

  // as after an install: Aven has never been opened here, and its process is gone
  await sh('input keyevent KEYCODE_WAKEUP'); await sh('input keyevent KEYCODE_HOME');
  await sh(`am force-stop ${PKG}`); await sleep(1500);
  const sent = Date.now();
  try {
    phone('pretend', pretend(phoneNow(), false));
    const heard = await waitFor(/letter: pretend/, 20_000);
    check('a start on the phone wakes the watch, Aven never opened there', heard, { heard, afterMs: Date.now() - sent });
    await sleep(3500);
    const opened = await onTop();
    check('and Aven comes up on the watch by itself', opened);
    if (!opened) { await sh(`am start -n ${APP}`); await sleep(2500); }
    pictures.push(picture('1-opened'));
    check('the bar has the exercise', (await log()).some((l) => /bar: Row 1/.test(l)));
    await sh('input keyevent KEYCODE_HOME'); await sleep(3000); await sh('input keyevent KEYCODE_WAKEUP'); pictures.push(picture('2-face-lifting'));
    await sh(`am start -n ${APP}`); await sleep(2000);
    let n = (await log()).length;
    await sh('input tap 240 420');
    check('Done on the watch counts at once', await waitFor(/set\.done w:/, 5_000, n));
    // the pretend workout isn't on the phone, so it answers with what it really has: the note got there and back
    check('the phone reads it and answers', await waitFor(/letter: (?!pretend).* 0 waiting/, 15_000, n));

    n = (await log()).length;
    phone('pretend', pretend(phoneNow(), true));
    await waitFor(/letter: pretend/, 15_000, n); await sleep(1500); pictures.push(picture('3-rest'));
    await sh('input keyevent KEYCODE_HOME'); await sleep(3000); await sh('input keyevent KEYCODE_WAKEUP'); pictures.push(picture('4-face-resting'));
    await sh('input keyevent KEYCODE_SLEEP');
    const near = await waitFor(/NEAR said/, 25_000, n), go = await waitFor(/GO said/, 25_000, n);
    await sleep(3000); // the buzz lasts two seconds; asked sooner the watch calls it unfinished
    const buzzes = await vibrations(began);
    const late = (l) => +(l?.match(/(\d+) ms late/)?.[1] ?? NaN);
    // the app's own word for it, and the watch's: it played two of 90 ms with 110 between
    const [, h, m, s, ms] = near?.match(/ (\d\d):(\d\d):(\d\d)\.(\d{3})/) ?? [], nearAt = near && new Date(began).setHours(+h, +m, +s, +ms);
    check('two short at ten seconds, arm down', late(near) < 1000 && buzzes.some((v) => Math.abs(v.at - nearAt) < 1500 && v.durationMs >= 200 && v.durationMs < 600 && /^finished/.test(v.status)), { near, buzzes });
    check('three at Go, arm down', late(go) < 1000 && buzzes.some((v) => v.durationMs > 1200 && /^finished/.test(v.status)), { go, buzzes });
    await sh('input keyevent KEYCODE_WAKEUP'); await sleep(1500); pictures.push(picture('5-after-go'));
  } catch (e) { error = String(e); throw e; } finally {
    // the pretend workout ends, and the phone says again what it really has
    const n = (await log()).length;
    phone('pretend', { state: null, read: [], until: 0 });
    phone('wrist', { notes: [{ id: `end-${Date.now()}`, at: 0, workoutId: 'pretend', command: 'rest.skip', params: {} }], hears: null });
    await waitFor(/letter: (?!pretend)/, 15_000, n); await sleep(1500);
    check('ended: the bar is gone', !(await sh('dumpsys notification')).match(new RegExp(`NotificationRecord\\([^\\n]*pkg=${PKG.replaceAll('.', '\\.')}`)));
    await sh('input keyevent KEYCODE_HOME');
    const file = join(PROOFS, `watch-wake-${Date.now()}.json`);
    mkdirSync(PROOFS, { recursive: true });
    writeFileSync(file, JSON.stringify({ error, checks, pictures, log: await log() }, null, 2));
    say(`${checks.filter((c) => c.pass).length} of ${checks.length} passed -> ${file}`);
  }
}

async function follow() {
  await isWatch();
  mkdirSync(PROOFS, { recursive: true });
  const file = join(PROOFS, `watch-follow-${Date.now()}.log`), out = createWriteStream(file);
  say(`-> ${file}`);
  const p = spawn(ADB, ['-s', WATCH, 'logcat', '-v', 'time', '-s', 'AvenWatch', 'AndroidRuntime:E'], { stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.on('data', (d) => { out.write(d); process.stdout.write(d); });
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const run = { build, install, wake, follow }[process.argv[2]];
  if (!run) { console.log('usage: build | install | wake | follow'); process.exit(1); }
  await run();
}
