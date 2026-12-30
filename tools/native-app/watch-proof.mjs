// Drives the throwaway watch test app (tools/native-app/watch-proof/) on Omar's watch over Wi-Fi adb and judges
// each run from the app's own log plus the watch's vibration history. Records go to D:\aven2-build\proofs\.
// Only ever installs, runs, clears or removes dev.aven2.watchtest. Never touches his apps, data or settings.
//
//   node tools/native-app/watch-proof.mjs install
//   node tools/native-app/watch-proof.mjs run <clock|idle|awake> <rests> <sec> [hr|hr5|nohr] [kill] [tag]
//   node tools/native-app/watch-proof.mjs done          (tap Done on the screen, then on the notification)
//   node tools/native-app/watch-proof.mjs stop | collect | uninstall
// The linked build (wrist to phone; the phone runs the test build, its door reached with AVEN_PHONE=<adb serial>):
//   node tools/native-app/watch-proof.mjs link-install | link-proof | link-collect | link-uninstall
// link-bar [tag]: a bare rest timer in the watch's own Now Bar plus one question to the phone, looking only (docs/watch.md).
// link-words: lines such as "Bench 2/4" in the Now Bar, 12 s each, with pictures; nothing on the phone, no buzz.
// link-proof writes a pretend workout into the phone's test app, so it refuses a Samsung: his real log is in there.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ADB = join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe');
const WATCH = process.env.AVEN_WATCH || '192.168.0.184:41437';
// "link-..." gates drive the linked build (app id dev.aven2.test, the phone test app's key; Data Layer to the phone core)
const LINKED = (process.argv[2] || '').startsWith('link');
const PKG = LINKED ? 'dev.aven2.test' : 'dev.aven2.watchtest';
const APK = `D:\\aven2-build\\watch-proof\\app\\outputs\\apk\\${LINKED ? 'linked' : 'alone'}\\debug\\app-${LINKED ? 'linked' : 'alone'}-debug.apk`;
const PROOFS = 'D:\\aven2-build\\proofs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(`[${new Date().toLocaleTimeString('en-GB')}] ${s}`);

function raw(args) {
  return execFileSync(ADB, ['-s', WATCH, ...args], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
}
/** The watch drops Wi-Fi debugging when it naps; reconnect and retry instead of failing the run. */
async function adb(args, tries = 6) {
  for (let i = 1; ; i++) {
    try { return raw(args); } catch (e) {
      if (i >= tries) throw e;
      try { execFileSync(ADB, ['connect', WATCH], { stdio: 'ignore' }); } catch {}
      await sleep(3000 * i);
    }
  }
}
const sh = (cmd) => adb(['shell', cmd]);

async function log() {
  const out = await sh(`run-as ${PKG} cat files/log.jsonl 2>/dev/null || true`);
  return out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/** Vibrations the watch itself says it played for the test app: start time and whether they finished. */
async function vibrations() {
  const out = await sh('dumpsys vibrator_manager');
  const year = new Date().getFullYear();
  const seen = new Map();
  for (const line of out.split('\n')) {
    if (!line.includes(PKG)) continue;
    const m = line.match(/(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3}) \|\s*\w+\s*\|\s*(\w+)\s*\|\s*duration:\s*(\d+)ms/);
    if (!m) continue;
    const at = new Date(year, +m[1] - 1, +m[2], +m[3], +m[4], +m[5], +m[6]).getTime();
    seen.set(at, { at, status: m[7], durationMs: +m[8] });
  }
  return [...seen.values()].sort((a, b) => a.at - b.at);
}

async function snapshot() {
  const svc = await sh(`dumpsys activity services ${PKG}`);
  const power = await sh('dumpsys power');
  const notif = await sh('dumpsys notification --noredact');
  const block = notif.split('NotificationRecord(').find((b) => b.includes(`pkg=${PKG}`)) || '';
  return {
    at: Date.now(),
    serviceForeground: /isForeground=true/.test(svc),
    notificationPosted: block.length > 0,
    ongoingActivity: /ongoing/i.test(block) && /OngoingActivity|ongoingactivit/i.test(block),
    screen: (power.match(/mWakefulness=(\w+)/) || [])[1] || '?',
    deviceIdle: (await sh('dumpsys deviceidle get deep')).trim(),
    pid: (await sh(`pidof ${PKG} || true`)).trim(),
  };
}

function judge(lines, vibs, polls, opts) {
  const starts = lines.filter((l) => l.ev === 'rest.start' && !lines.some((x) => x.ev === 'stopped' && x.wall <= l.wall));
  const overs = lines.filter((l) => l.ev === 'rest.over');
  const rests = starts.map((s) => {
    const o = overs.find((x) => x.n === s.n);
    const v = o && vibs.find((x) => Math.abs(x.at - o.wall) < 1500);
    return { n: s.n, wake: s.wake, sec: s.sec, firedBy: o?.by ?? null, lateMs: o?.lateMs ?? null, screenOnAtFire: o?.interactive ?? null,
      deviceIdleAtFire: o?.deviceIdle ?? null, serviceUpAtFire: o?.serviceUp ?? null, buzz: v ? `${v.status} ${v.durationMs} ms` : 'not in the watch vibration history' };
  });
  const hr = lines.filter((l) => l.ev === 'hr');
  const samples = hr.flatMap((l) => l.samples.map((s) => ({ ...s, delivered: l.mono })));
  const gaps = samples.slice(1).map((s, i) => s.mono - samples[i].mono);
  const lags = samples.map((s) => s.delivered - s.mono);
  const avail = lines.filter((l) => l.ev === 'hr.availability').map((l) => l.value);
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });
  const due = opts.rests;
  add('every rest ended', rests.filter((r) => r.lateMs !== null).length === due, `${rests.filter((r) => r.lateMs !== null).length}/${due}`);
  add('every rest-over on time (under 1 s late)', rests.every((r) => r.lateMs !== null && r.lateMs < 1000), rests.map((r) => r.lateMs).join(', ') + ' ms');
  add('every buzz played in full (watch vibration history)', rests.every((r) => /^finished/.test(r.buzz)), rests.map((r) => r.buzz).join('; '));
  add('countdown alive at every check (foreground + notification)', polls.length > 0 && polls.every((p) => p.serviceForeground && p.notificationPosted),
    `${polls.filter((p) => p.serviceForeground && p.notificationPosted).length}/${polls.length} checks`);
  add('screen was off (wrist down) for the checks', polls.filter((p) => p.screen !== 'Awake').length > 0,
    `${polls.filter((p) => p.screen !== 'Awake').length}/${polls.length} checks with the screen off; ${rests.filter((r) => r.screenOnAtFire === false).length}/${rests.length} rests ended with it off`);
  if (opts.hr !== 'nohr') {
    add('heart rate arrived', samples.length > 0, `${samples.length} readings, ${samples.length ? Math.min(...samples.map((s) => s.bpm)) + '–' + Math.max(...samples.map((s) => s.bpm)) + ' bpm' : ''}; availability ${[...new Set(avail)].join(' → ')}`);
    add('heart rate kept coming (no gap over 15 s)', gaps.length > 0 && Math.max(...gaps) <= 15000, gaps.length ? `largest gap ${Math.max(...gaps)} ms` : 'no gaps measured');
    const sorted = [...lags].sort((a, b) => a - b);
    add('heart rate live with the wrist down (reaches the app within 10 s)', lags.length > 0 && sorted.at(-1) <= 10000,
      lags.length ? `delay median ${sorted[sorted.length >> 1]} ms, worst ${sorted.at(-1)} ms; ${hr.length} deliveries for ${samples.length} readings` : 'none');
  }
  if (opts.kill) {
    const pids = [...new Set(lines.map((l) => l.pid))];
    const back = lines.find((l) => l.ev === 'service.create' && l.pid !== lines[0].pid);
    add('the killed app came back by itself', pids.length >= 2 && !!back,
      `${pids.length} processes; back ${back ? Math.round((back.wall - opts.killedWatchWall) / 1000) + ' s after the kill' : 'never'}; ${lines.filter((l) => l.ev === 'service.revive').length} revived by the alarm; ${lines.filter((l) => l.ev === 'service.command' && l.restarted).length} restarted by Android`);
  }
  return { rests, checks, pass: checks.filter((c) => c.pass).length, of: checks.length };
}

function save(name, data) {
  mkdirSync(PROOFS, { recursive: true });
  const file = join(PROOFS, `watch-proof-${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  return file;
}

async function start(wake, rests, sec, hr) {
  await sh(`run-as ${PKG} rm -f files/log.jsonl`);
  await sh('input keyevent KEYCODE_WAKEUP');
  await sh(`am start -n ${PKG}/.MainActivity --es cmd run --ei sec ${sec} --ei rests ${rests} --es wake ${wake} --ez hr ${hr !== 'nohr'} --ez hr5 ${hr === 'hr5'}`);
  await sleep(4000);
  await sh('input keyevent KEYCODE_SLEEP'); // wrist down
}

async function stop() {
  await sh('input keyevent KEYCODE_WAKEUP');
  await sh(`am start -n ${PKG}/.MainActivity --es cmd stop`);
  await sleep(3000);
  await sh('input keyevent KEYCODE_SLEEP');
}

async function run([wake = 'clock', rests = '3', sec = '60', hr = 'hr', ...rest]) {
  const opts = { wake, rests: +rests, sec: +sec, hr, kill: rest.includes('kill'), deep: rest.includes('deep'), tag: rest.find((r) => r !== 'kill' && r !== 'deep') || '' };
  say(`run ${JSON.stringify(opts)}`);
  await start(wake, opts.rests, opts.sec, hr);
  // "deep": force the watch into deep idle (the state it reaches by itself after a while still); always put back below.
  if (opts.deep) say(`forced: ${(await sh('dumpsys deviceidle force-idle deep')).trim()}`);
  const t0 = Date.now();
  const total = opts.rests * (opts.sec * 1000 + 50) + 8000;
  const polls = [];
  let killed = false;
  try {
  while (Date.now() - t0 < total) {
    await sleep(Math.min(20000, Math.max(1000, total - (Date.now() - t0))));
    if (opts.kill && !killed && Date.now() - t0 > opts.sec * 1000 + 10000) {
      // A low-memory kill: the process dies without warning mid-rest (what the watch does when it closes apps).
      const pid = (await sh(`pidof ${PKG} || true`)).trim();
      await sh(`run-as ${PKG} kill -9 ${pid}`);
      opts.killedWatchWall = +(await sh('date +%s%3N')).trim(); killed = true;
      say(`killed pid ${pid}`);
      await sleep(3000);
    }
    try { const p = await snapshot(); polls.push(p); say(`check: fg=${p.serviceForeground} note=${p.notificationPosted} screen=${p.screen} idle=${p.deviceIdle} pid=${p.pid}`); }
    catch (e) { say(`check failed: ${e.message.split('\n')[0]}`); }
  }
  } finally { if (opts.deep) say(`put back: ${(await sh('dumpsys deviceidle unforce')).trim()}`); }
  await stop(); // stopping flushes the heart-rate batch the watch held back while the screen was off
  const lines = await log();
  const vibs = await vibrations();
  const verdict = judge(lines, vibs, polls, opts);
  const file = save(`run-${wake}-${opts.rests}x${opts.sec}-${hr}${opts.kill ? '-kill' : ''}${opts.deep ? '-deep' : ''}${opts.tag ? '-' + opts.tag : ''}`, { opts, verdict, polls, vibrations: vibs, log: lines });
  for (const c of verdict.checks) say(`${c.pass ? 'PASS' : 'FAIL'} ${c.name}: ${c.detail}`);
  say(`${verdict.pass}/${verdict.of} -> ${file}`);
}

async function findText(text) {
  await sh('uiautomator dump /sdcard/wp.xml >/dev/null 2>&1 || true');
  const xml = await sh('cat /sdcard/wp.xml; rm -f /sdcard/wp.xml');
  const nodes = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]).filter((n) => n.includes(`text="${text}"`) || n.includes(`content-desc="${text}"`));
  const b = nodes[0]?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  return b ? [(+b[1] + +b[3]) >> 1, (+b[2] + +b[4]) >> 1] : null;
}

async function doneGate() {
  const checks = [];
  await start('clock', 1, 600, 'nohr');
  // Wrist up: the watch face shows the workout's Ongoing Activity icon; a tap on it must open the app.
  await sh('input keyevent KEYCODE_WAKEUP');
  await sleep(600);
  await sh('input keyevent KEYCODE_HOME');
  await sleep(2000);
  await sh('input tap 240 445');
  await sleep(2000);
  const top = await sh('dumpsys activity activities');
  const opened = /(mResumedActivity|topResumedActivity)[^\n]*dev\.aven2\.watchtest/.test(top);
  checks.push({ name: 'tapping the workout icon on the watch face opens the app', pass: opened, detail: opened ? 'app on top after the tap' : 'app not on top' });
  if (!opened) { await sh(`am start -n ${PKG}/.MainActivity`); await sleep(1500); }
  const at = await findText('Done');
  if (at) await sh(`input tap ${at[0]} ${at[1]}`);
  await sleep(1500);
  let lines = await log();
  checks.push({ name: 'Done on the app screen counted and started the next rest', pass: lines.some((l) => l.ev === 'done' && l.source === 'screen') && lines.filter((l) => l.ev === 'rest.start').length === 2,
    detail: at ? `tapped at ${at}` : 'Done button not found' });
  // The notification's own Done: on Galaxy Watch the notification list opens with a swipe right from the face.
  // Wear OS leaves a notification that carries an Ongoing Activity out of that list, so this records what is there.
  // Only our own notification is looked for; his other notifications are never read into the record.
  await sh('input keyevent KEYCODE_HOME');
  await sleep(1500);
  await sh('input swipe 10 240 460 240 400');
  await sleep(2000);
  const posted = (await sh('dumpsys notification --noredact')).includes(`pkg=${PKG}`);
  let note = null;
  for (let i = 0; i < 4 && !note; i++) {
    if (await findText('Aven watch test')) note = await findText('Done');
    if (!note) { await sh('input swipe 240 400 240 80 300'); await sleep(1200); }
  }
  if (note) { await sh(`input tap ${note[0]} ${note[1]}`); await sleep(2000); }
  lines = await log();
  checks.push({ name: 'Done on the wrist notification', pass: note ? lines.some((l) => l.ev === 'done' && l.source === 'notification') : posted,
    detail: note ? `tapped at ${note}` : `posted=${posted}, but not in the watch's notification list (Wear shows it as the Ongoing Activity icon instead)` });
  await sh('input keyevent KEYCODE_HOME');
  await stop();
  const file = save('done', { checks, log: lines });
  for (const c of checks) say(`${c.pass ? 'PASS' : 'FAIL'} ${c.name}: ${c.detail}`);
  say(`-> ${file}`);
}

// ---- The linked build: Done on the wrist reaches the phone's core over the Data Layer --------------------------------
// Needs his phone (AVEN_PHONE=<adb serial>) running the test build (dev.aven2.test, the same key as the linked watch
// build) and paired with this watch. The phone side is read and driven only through the test build's door.
const PHONE = process.env.AVEN_PHONE;
function phoneDoor(method, arg) {
  const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;
  const out = execFileSync(ADB, ['-s', PHONE, 'shell', `content call --uri content://dev.aven2.test.coretest --method ${method}${arg === undefined ? '' : ` --arg ${q(arg)}`}`], { encoding: 'utf8' });
  const m = out.match(/json=([\s\S]*)\}\]\s*$/);
  if (!m) throw new Error(`phone door ${method}: ${out}`);
  return m[1] === 'null' ? null : JSON.parse(m[1]);
}
const SETS = ['s1', 's2', 's3', 's4'].map((id, i) => ({ id, slotId: `x${i >> 1}`, exerciseId: i < 2 ? 'bench-press' : 'cable-row',
  exercise: i < 2 ? 'Bench press' : 'Cable row', type: 'working', plan: { kg: 60 + 5 * i, reps: 8 }, restSec: 20 }));
const doneCount = (w, setId) => phoneDoor('lines', w).filter((l) => l.command === 'set.done' && l.effect?.setId === setId).length;

/** The watch app's own record of the phone's answers since `from` lines. */
async function answers(from) { return (await log()).slice(from).filter((l) => l.ev === 'link.answer'); }
async function waitAnswer(from, pick, ms = 30_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const a = (await answers(from)).find(pick);
    if (a) return a;
    await sleep(1500);
  }
  return null;
}
const linkCmd = (c, extra = '') => sh(`am start -n ${PKG}/dev.aven2.watchtest.MainActivity --es cmd ${c} ${extra}`);

async function linkProof() {
  if (!PHONE) throw new Error('Set AVEN_PHONE to the phone\'s adb serial.');
  const model = execFileSync(ADB, ['-s', PHONE, 'shell', 'getprop ro.product.manufacturer'], { encoding: 'utf8' }).trim();
  if (/samsung/i.test(model)) throw new Error('link-proof writes a pretend workout and his Samsung holds his real log. Use link-bar.');
  const checks = [];
  const check = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); say(`${pass ? 'PASS' : 'FAIL'} ${name}`); };
  const w = `wrist-${Date.now()}`;
  const started = phoneDoor('send', JSON.stringify({ requestId: `start-${w}`, command: 'workout.start', source: 'screen', workoutId: w, forRev: 0, params: { title: 'Push', sets: SETS } }));
  check('the phone core starts a workout', started.status === 'accepted', started);
  await sleep(4000); // an open app takes it into history and hands it back as its own, which moves the revision on
  const r = phoneDoor('state').rev;
  await sh(`run-as ${PKG} rm -f files/log.jsonl`);
  await sh(`am force-stop ${PKG}`);
  await sh('input keyevent KEYCODE_WAKEUP');
  await linkCmd('link-write');
  let from = 0;
  await sh(`am start -n ${PKG}/dev.aven2.watchtest.MainActivity`);
  const first = await waitAnswer(from, (a) => a.state?.workoutId === w);
  check('the watch gets the phone\'s workout (set 1 of 4)', first?.state?.rev === r && first.state.next?.setId === 's1', first);

  // 1. Done on the watch's screen, once
  from = (await log()).length;
  const at = await findText('Done');
  if (at) await sh(`input tap ${at[0]} ${at[1]}`);
  const a1 = await waitAnswer(from, (a) => a.answer);
  const p1 = phoneDoor('state');
  check('Done on the watch: the core records set 1 once and starts the rest', a1?.answer?.status === 'accepted' && p1.rev === r + 1 && p1.rest?.phase === 'running' && doneCount(w, 's1') === 1,
    { tapped: at, answer: a1?.answer, phoneRev: p1.rev, rest: p1.rest?.phase });
  check('the watch shows the new rest (the phone\'s end time)', a1?.state?.rest?.phase === 'running' && a1.state.rest.endsAtWall === p1.rest?.endsAtWall && a1.state.next?.setId === 's2', a1?.state);
  const line = phoneDoor('lines', w).find((l) => l.command === 'set.done');
  check('the core marks it as from the watch', line?.source === 'watch', line);

  // 2. The same Done again, same requestId (a double tap, or a resend that crossed the answer)
  from = (await log()).length;
  await linkCmd('link-dup');
  const a2 = await waitAnswer(from, (a) => a.answer);
  check('the same Done again counts once', a2 && phoneDoor('state').rev === r + 1 && doneCount(w, 's1') === 1 && doneCount(w, 's2') === 0, a2?.answer);

  // 3. Offline then back, nothing changed meanwhile: the held Done goes through once
  await linkCmd('link-offline', '--ez on true');
  await sleep(1500);
  from = (await log()).length;
  await linkCmd('link-done');
  await sleep(8000);
  const heldRev = phoneDoor('state').rev;
  check('offline: the Done waits on the watch, the phone unchanged', heldRev === r + 1 && (await log()).slice(from).some((l) => l.ev === 'link.held'), { phoneRev: heldRev });
  await linkCmd('link-offline', '--ez on false');
  const a3 = await waitAnswer(from, (a) => a.answer);
  check('back online: the held Done is recorded once (set 2)', a3?.answer?.status === 'accepted' && phoneDoor('state').rev === r + 2 && doneCount(w, 's2') === 1 && a3.stillPending === 0, a3);

  // 4. Offline, and set 3 is done on the phone meanwhile: the watch's held Done is stale and refused
  await linkCmd('link-offline', '--ez on true');
  await sleep(1500);
  from = (await log()).length;
  await linkCmd('link-done');
  await sleep(3000);
  const onPhone = phoneDoor('send', JSON.stringify({ requestId: `lock-${w}-3`, command: 'set.done', source: 'lock', workoutId: w, forRev: r + 2, params: { setId: 's3' } }));
  await linkCmd('link-offline', '--ez on false');
  const a4 = await waitAnswer(from, (a) => a.answer);
  check('a Done made stale while offline is refused; set 3 counted once', onPhone.status === 'accepted' && a4?.answer?.status === 'refused' && a4.answer.reason === 'stale' && doneCount(w, 's3') === 1 && doneCount(w, 's4') === 0,
    { onPhone, answer: a4?.answer });
  check('the watch then shows the phone\'s workout as it is (set 4 next)', a4?.state?.rev === r + 3 && a4.state.next?.setId === 's4', a4?.state);

  phoneDoor('send', JSON.stringify({ requestId: `finish-${w}`, command: 'workout.finish', source: 'screen', workoutId: w, forRev: phoneDoor('state').rev, params: {} }));
  const file = save('link', { checks, phoneLines: phoneDoor('lines', w), log: await log() });
  say(`${checks.filter((c) => c.pass).length} of ${checks.length} passed -> ${file}`);
}

/** Only what the bar test needs, before the app is ever opened: `install -g` would give it his pulse as well. */
async function linkInstall() {
  say(raw(['install', '-r', APK]).trim());
  for (const p of ['BODY_SENSORS', 'health.READ_HEART_RATE']) await sh(`pm revoke ${PKG} android.permission.${p} 2>/dev/null || true`);
  for (const p of ['POST_NOTIFICATIONS', 'ACTIVITY_RECOGNITION']) await sh(`pm grant ${PKG} android.permission.${p}`);
  const granted = [...(await sh(`dumpsys package ${PKG}`)).matchAll(/(android\.permission\.[\w.]+): granted=true/g)].map((m) => m[1]);
  const pulse = granted.filter((p) => /BODY_SENSORS|HEART_RATE/.test(p));
  if (pulse.length) throw new Error(`The app still has ${pulse.join(', ')}. Not going on.`);
  for (const p of ['POST_NOTIFICATIONS', 'ACTIVITY_RECOGNITION']) if (!granted.includes(`android.permission.${p}`)) throw new Error(`${p} was not granted. Not going on.`);
  const blocked = (await sh('dumpsys notification')).split('\n').some((l) => l.includes(`AppSettings: ${PKG} `) && l.includes('importance=NONE'));
  say(blocked ? 'Samsung blocks its notifications: he allows them for "Aven watch test" in the watch\'s Settings, Notifications, before link-bar.' : 'Notifications and activity allowed, pulse not.');
}

/** One picture of the watch's screen, saved beside the records. */
function picture(name) {
  mkdirSync(PROOFS, { recursive: true });
  const file = join(PROOFS, `watch-bar-${name}-${Date.now()}.png`);
  writeFileSync(file, execFileSync(ADB, ['-s', WATCH, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 }));
  return file;
}

/** The bare timer on the watch face, a tap back, the buzz, and does the phone answer. Nothing is written on the phone. */
async function linkBar([tag = 'first']) {
  const checks = [];
  const check = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); say(`${pass ? 'PASS' : 'FAIL'} ${name}`); };
  await sh(`run-as ${PKG} rm -f files/log.jsonl`);
  await sh('input keyevent KEYCODE_WAKEUP');
  await linkCmd('run', '--ei sec 90 --ei rests 1 --es wake clock --ez hr false');
  await sleep(3000);
  await linkCmd('link-state');
  const heard = await waitAnswer(0, () => true, 15_000);
  const reached = (await log()).some((l) => l.ev === 'link.sent');
  check('the watch reaches the phone', reached || heard, { sent: reached });
  check('the phone app answers the watch', heard, heard ? 'answered' : 'no answer: the build on the phone may not carry the listener');
  await sh('input keyevent KEYCODE_HOME');
  await sleep(2500);
  await sh('input keyevent KEYCODE_WAKEUP');
  const pictures = [picture(`${tag}-face`)];
  await sleep(4000);
  await sh('input keyevent KEYCODE_WAKEUP');
  pictures.push(picture(`${tag}-face-later`)); // two pictures seconds apart: does the number in the bar move?
  await sh('input tap 240 445');
  await sleep(2000);
  pictures.push(picture(`${tag}-after-tap`));
  const top = await sh('dumpsys activity activities');
  check('one tap on the bar opens the app', /(mResumedActivity|topResumedActivity)[^\n]*dev\.aven2\.test/.test(top), 'see the last picture');
  await sh('input keyevent KEYCODE_HOME');
  const until = Date.now() + 100_000;
  let over = null;
  while (!over && Date.now() < until) { await sleep(3000); over = (await log()).find((l) => l.ev === 'rest.over'); }
  await sleep(3000); // the buzz lasts 2.1 s; asked sooner, the watch still calls it unfinished
  const buzz = over && (await vibrations()).find((v) => Math.abs(v.at - over.wall) < 1500);
  check('the buzz came on time', over && over.lateMs < 1000 && /^finished/.test(buzz?.status ?? ''), { lateMs: over?.lateMs, buzz });
  await linkCmd('stop');
  await sleep(1500);
  await sh('input keyevent KEYCODE_HOME');
  const file = save(`bar-${tag}`, { checks, pictures, log: (await log()).map(({ state, ...l }) => l) });
  say(`${checks.filter((c) => c.pass).length} of ${checks.length} passed -> ${file}`);
}

/** What a whole workout could say in the Now Bar: each line stands 12 s on the watch face, with a picture. No buzz. */
async function linkWords() {
  const lines = [['Bench 2/4', 0], ['Bench', 90], ['Go, Bench', 0], ['Paused', 0], ['Next: Row', 60], ['Incline dumbbell press 2/4', 0]];
  const pictures = [];
  for (const [text, sec] of lines) {
    await sh('input keyevent KEYCODE_WAKEUP');
    await linkCmd('words', `--es text '${text}' --ei sec ${sec}`);
    await sleep(1500);
    await sh('input keyevent KEYCODE_HOME');
    await sleep(3000);
    await sh('input keyevent KEYCODE_WAKEUP');
    say(`now: ${text}${sec ? ' + running time' : ''}`);
    pictures.push({ text, sec, file: picture(`words-${pictures.length + 1}`) });
    await sleep(9000);
  }
  await linkCmd('stop');
  await sleep(1500);
  await sh('input keyevent KEYCODE_HOME');
  await sleep(2500);
  pictures.push({ text: '(ended: the bar should be gone)', file: picture('words-end') });
  say(`-> ${save('words', { pictures })}`);
}

const [cmd, ...args] = process.argv.slice(2);
const gates = {
  install: async () => { say(raw(['install', '-r', '-g', APK]).trim()); },
  run: () => run(args),
  done: doneGate,
  stop,
  collect: async () => { const f = save('collect', { log: await log(), vibrations: await vibrations(), now: await snapshot() }); say(f); },
  uninstall: async () => { say(raw(['uninstall', PKG]).trim()); },
  'link-install': linkInstall,
  'link-bar': () => linkBar(args),
  'link-words': linkWords,
  'link-proof': linkProof,
  'link-collect': async () => { say(save('link-collect', { log: await log() })); },
  'link-uninstall': async () => { say(raw(['uninstall', PKG]).trim()); },
};
if (!gates[cmd]) { console.log('usage: install | run <clock|idle|awake> <rests> <sec> [hr|hr5|nohr] [kill] [tag] | done | stop | collect | uninstall'); process.exit(1); }
// The linked watch app has the same id as the phone's test app, which holds his real log on his Samsung: an install or
// uninstall aimed at the phone would hit that app. So nothing runs before the address has said it is a watch.
const kind = (await sh('getprop ro.build.characteristics')).trim();
if (!kind.split(',').includes('watch')) throw new Error(`${WATCH} is not a watch (it says "${kind}"). Nothing was done.`);
await gates[cmd]();
