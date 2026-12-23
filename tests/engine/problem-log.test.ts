import { readFileSync } from 'node:fs';
import { describe as group, expect, it } from 'vitest';
import {
  buildReport, cleanEntry, cleanFrame, describe, MAX_CHARS, MAX_ENTRIES, problemLog, QUIET_MS, readEntries, type ProblemStore,
} from '../../src/engine/problemLog';

function memory(files = new Map<string, string>()): ProblemStore & { files: Map<string, string>; writes: number } {
  const s = {
    files, writes: 0,
    list: () => [...files.keys()],
    read: (f: string) => files.get(f) ?? null,
    write: (f: string, t: string) => { s.writes++; files.set(f, t); },
    remove: (f: string) => { files.delete(f); },
  };
  return s;
}
const clock = (start = 1_800_000_000_000) => { let t = start; return Object.assign(() => t, { pass: (ms: number) => { t += ms; } }); };
const hermes = (message: string, fn = 'saveSet', col = 100) => {
  const e = new TypeError(message);
  e.stack = `TypeError: ${message}\n    at ${fn} (address at index.android.bundle:1:${col})\n    at anonymous (address at index.android.bundle:1:2)\n    at apply (native)`;
  return e;
};
const SECRET = 'sk-ant-api03-SECRETSECRET';
const PRIVATE = `I weigh 82.4 kg and my knee hurts ${SECRET}`;
const all = (s: ReturnType<typeof memory>) => [...s.files.values()].join('\n') + (buildReport(s, {}, 1_800_000_000_000)?.text ?? '');

group('nothing he typed, logged or keeps secret gets in', () => {
  it('drops the message, wherever it sits', () => {
    const s = memory();
    const log = problemLog(s, clock());
    log.note('error', 'anywhere', hermes(PRIVATE));
    // a message with lines that look like code, and one in a thrown string, a cause and odd fields
    log.note('error', 'saving', hermes(`bad input\n    at ${SECRET} (address at index.android.bundle:1:5)\n    at knee (a.js:1:1)`, 'other'));
    log.note('promise', 'anywhere', PRIVATE);
    log.note('error', 'database', Object.assign(new Error('x', { cause: new Error(PRIVATE) }), { name: PRIVATE, code: SECRET, extra: PRIVATE }));
    const out = all(s);
    for (const bad of ['82.4', 'knee', 'SECRET', 'sk-ant', 'weigh']) expect(out).not.toContain(bad);
    expect(out).toContain('saveSet (index.android.bundle:1:100)');
  });
  it('keeps nothing from a stack whose message was changed after it was made', () => {
    const e = hermes(`note:\n    at ${SECRET} (x:1:1)`);
    e.message = 'something else';
    expect(describe(e).frames).toEqual([]);
    const file = hermes(`note:\n    at ${SECRET} (x.js:1:1)`);
    file.message = '';
    expect(describe(file).frames).toEqual([]);
  });
  it('cleans a stored entry again, so a tampered file cannot speak', () => {
    const s = memory(new Map([['js-00000000.json', JSON.stringify({
      t: 1, last: 2, n: 1, kind: 'error', where: 'anywhere', name: PRIVATE, what: PRIVATE, code: SECRET, note: PRIVATE, frames: [PRIVATE, `x (${PRIVATE}:1:1)`],
    })]]));
    expect(buildReport(s, {}, 3)?.text).not.toContain('SECRET');
    expect(buildReport(s, { model: '<b>\n', android: '16' }, 3)?.text).not.toContain('<');
    expect(cleanEntry(JSON.stringify({ t: 1, last: 2, n: 1, kind: PRIVATE, where: 'anywhere', frames: [] }))).toBeNull();
  });
  it('labels the kinds of failure it knows', () => {
    expect(describe(new Error('database or disk is full (code 13)')).what).toBe('storage full');
    expect(describe(Object.assign(new Error('x'), { code: 'SQLITE_BUSY' }))).toMatchObject({ code: 'SQLITE_BUSY', what: 'database busy' });
    expect(describe(new TypeError("Cannot read property 'kg' of undefined")).what).toBe('used a missing value');
    expect(describe(null)).toEqual({ name: 'Error', frames: [] });
  });
  it('reads the stack shapes of Hermes, V8 and Java', () => {
    expect(cleanFrame('    at anonymous (http://192.168.1.2:8081/index.bundle?platform=android&dev=true:12:3)')).toBe('anonymous (index.bundle:12:3)');
    expect(cleanFrame('    at /home/x/problemLog.ts:4:5')).toBe('(problemLog.ts:4:5)');
    expect(cleanFrame('dev.aven2.core.Core.handle (Core.kt:72)')).toBe('dev.aven2.core.Core.handle (Core.kt:72)');
    expect(cleanFrame('android.os.MessageQueue.nativePollOnce (Native Method)')).toBe('android.os.MessageQueue.nativePollOnce (Native Method)');
    expect(describe(hermes('boom')).frames.length).toBe(3);
  });
});

group('only what is really from this app', () => {
  it('takes no frame from a message that was cut short, and no invented error name', () => {
    const e = new Error('save failed');
    e.stack = 'Error: save failed\n    at save (weight-82kg.js:1:1)';
    e.name = 'Weight82kgError';
    expect(describe(e)).toMatchObject({ name: 'Error', frames: [] });
  });
  it('does not let a huge stack through', () => {
    const e = new Error('x');
    e.stack = `Error: x\n${'    at f (address at index.android.bundle:1:1)\n'.repeat(100_000)}`;
    expect(describe(e).frames.length).toBe(20);
    e.stack = `Error: x${' '.repeat(100_000)}`;
    expect(describe(e).frames).toEqual([]);
  });
  it('removes nothing when a file cannot be read while tidying', () => {
    const s = memory(), now = clock();
    const log = problemLog(s, now);
    for (let i = 0; i < MAX_ENTRIES; i++) { now.pass(1000); log.note('error', 'anywhere', hermes('x', `f${i}`)); }
    const read = s.read;
    s.read = (f) => { if (s.files.size > MAX_ENTRIES) throw new Error('busy'); return read(f); };
    now.pass(1000);
    log.note('error', 'anywhere', hermes('x', 'last'));
    expect(s.files.size).toBe(MAX_ENTRIES + 1);
  });
});

group('bounded', () => {
  it('counts a repeat up in one file, without writing on every frame', () => {
    const s = memory(), now = clock();
    const log = problemLog(s, now);
    for (let i = 0; i < 500; i++) log.note('error', 'anywhere', hermes('x'));
    expect(s.files.size).toBe(1);
    expect(s.writes).toBe(1);
    log.flush();
    expect(readEntries(s)[0].entry.n).toBe(500);
    now.pass(QUIET_MS);
    log.note('error', 'anywhere', hermes('x'));
    expect(readEntries(s)[0].entry).toMatchObject({ n: 501, last: now() });
  });
  it('a crash is written at once, even straight after the same one', () => {
    const s = memory();
    const log = problemLog(s, clock());
    log.note('crash', 'anywhere', hermes('x'), true);
    log.note('crash', 'anywhere', hermes('x'), true);
    expect(readEntries(s)[0].entry.n).toBe(2);
  });
  it('keeps the newest only, and each entry small', () => {
    const s = memory(), now = clock();
    const log = problemLog(s, now);
    for (let i = 0; i < MAX_ENTRIES + 15; i++) { now.pass(1000); log.note('error', 'anywhere', hermes('x', `f${i}`)); }
    expect(s.files.size).toBe(MAX_ENTRIES);
    expect(all(s)).toContain(`f${MAX_ENTRIES + 14} `);
    expect(all(s)).not.toContain('f0 ');
    const deep = new Error('x');
    deep.stack = `Error: x\n${Array.from({ length: 200 }, (_, i) => `    at ${'n'.repeat(120)} (index.android.bundle:1:${i})`).join('\n')}`;
    log.note('error', 'anywhere', deep);
    for (const text of s.files.values()) expect(text.length).toBeLessThanOrEqual(MAX_CHARS);
  });
});

group('never breaks the app', () => {
  it('swallows a store that throws, and odd things thrown', () => {
    const boom = () => { throw new Error('disk'); };
    const log = problemLog({ list: boom, read: boom, write: boom, remove: boom }, clock());
    expect(() => { log.note('error', 'anywhere', hermes('x')); log.note('error', 'anywhere', hermes('x')); log.flush(); log.clear(); }).not.toThrow();
    expect(buildReport({ list: boom, read: boom, write: boom, remove: boom }, {}, 1)).toBeNull();
    const hostile = new Proxy({}, { get: () => { throw new Error('no'); } });
    expect(describe(hostile)).toEqual({ name: 'Error', frames: [] });
    expect(() => problemLog(memory(), () => { throw new Error('clock'); }).note('error', 'anywhere', 1)).not.toThrow();
  });
  it('does not log from inside itself', () => {
    let calls = 0;
    const s = memory();
    const log = problemLog({ ...s, write: () => { calls++; log.note('error', 'anywhere', new Error('again')); } }, clock());
    log.note('error', 'anywhere', hermes('x'));
    expect(calls).toBe(1);
  });
  it('skips a broken file and still reports the rest', () => {
    const s = memory(new Map([['js-bad.json', '{half']]));
    problemLog(s, clock()).note('error', 'anywhere', hermes('x'));
    expect(buildReport(s, {}, 1)?.count).toBe(1);
  });
});

group('the report', () => {
  it('is nothing when there is nothing', () => expect(buildReport(memory(), {}, 1)).toBeNull());
  it('reads in plain words, with what Android wrote beside what the app wrote', () => {
    // the same entry ProblemRulesTest builds in Kotlin, so the two sides can't drift apart
    const android = readFileSync(new URL('../../src/native/modules/aven-core/android/src/test/resources/problem-entry.json', import.meta.url), 'utf8');
    const s = memory(new Map([['a-00000001.json', android]]));
    const now = clock(1_800_000_100_000);
    problemLog(s, now).note('error', 'database', new Error('database or disk is full'));
    const r = buildReport(s, { app: '0.1.0', android: '16', model: 'SM-S948B', updated: 1_800_000_000_000 }, now())!;
    expect(r.count).toBe(2);
    expect(r.text).toContain('1. Something failed, while opening your data');
    expect(r.text).toContain('Error · storage full');
    expect(r.text).toContain('2. The app crashed, while the live workout');
    expect(r.text).toContain('java.lang.IllegalStateException');
    expect(r.text).toContain('at dev.aven2.core.Core.handle (Core.kt:72)');
    expect(r.text).toContain('app 0.1.0 (updated ');
    expect(r.text).toContain('SM-S948B');
  });
});
