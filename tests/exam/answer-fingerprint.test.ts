import { it, expect } from 'vitest';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { requiredAnswers } from '../../exam/v2/expected-answers';

it('a failed replacement cannot score or qualify an older answer, even when it arrives last', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aven-answer-version-'));
  const mock = join(dir, 'provider.mjs'), calls = join(dir, 'calls');
  writeFileSync(mock, `
    import { appendFileSync } from 'node:fs';
    globalThis.fetch = async url => {
      if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) throw Error('Unexpected request');
      appendFileSync(process.env.TEST_CALL_FILE, 'call\\n');
      if (process.env.TEST_FAIL_CALL === '1') return new Response('synthetic bad request', { status: 400 });
      return Response.json({ candidates: [{ content: { parts: [{ text: '{"say":"A synthetic answer.","actions":[]}' }] } }],
        usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 10 } });
    };
  `);
  const exam = (file: string, extra: Record<string, string> = {}) => {
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH, HOME: process.env.HOME, TEMP: process.env.TEMP, TMP: process.env.TMP, SystemRoot: process.env.SystemRoot,
      EXAM_OUT: dir, EXAM_CAP_USD: '10', EXAM_SETUPS: 'flash', EXAM_CASES: 'p03-want-to-quit', EXAM_RUNS: '1',
      CATCH_SETUPS: 'flash', CATCH_JUDGES: 'gemini-3-flash-preview', GEMINI_API_KEY: 'synthetic-only',
      TEST_CALL_FILE: calls, NODE_OPTIONS: '--import=' + pathToFileURL(mock).href, ...extra,
    };
    const r = spawnSync(process.execPath, [resolve('node_modules/vitest/vitest.mjs'), 'run', '--config', 'exam/vitest.config.ts', file],
      { env, encoding: 'utf8', timeout: 35_000 });
    return { status: r.status, output: r.stdout + r.stderr };
  };
  const generate = 'exam/v2/run-answers.test.ts', check = 'exam/yardstick/run-catch.test.ts';
  try {
    const first = exam(generate);
    expect(first.status, first.output).toBe(0);
    const old = readFileSync(join(dir, 'answers.jsonl'), 'utf8').trim();
    const previousKey = JSON.parse(old).key;
    const failure = exam(generate, { EXAM_MORE: '1', TEST_FAIL_CALL: '1' });
    expect(failure.status, failure.output).toBe(1);
    expect(failure.output).toContain('Current answers missing');
    const blocked = exam(check, { EXAM_DRY: '1' });
    expect(blocked.status, blocked.output).toBe(1);
    expect(blocked.output).toContain('Missing current answer fingerprints');
    expect(existsSync(join(dir, 'dry/catch-verdicts.jsonl'))).toBe(false);
    expect(() => requiredAnswers(dir, () => true)).toThrow('Missing current answer');
    const recovered = exam(generate, { EXAM_MORE: '1' });
    expect(recovered.status, recovered.output).toBe(0);
    appendFileSync(join(dir, 'answers.jsonl'), old + '\n');
    const current = requiredAnswers(dir, () => true);
    expect(current).toHaveLength(1);
    expect(current[0].key).not.toBe(previousKey);
    const scored = exam(check, { EXAM_DRY: '1' });
    expect(scored.status, scored.output).toBe(0);
    const verdicts = readFileSync(join(dir, 'dry/catch-verdicts.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    expect(verdicts.map(v => v.row)).toEqual([current[0].key]);
    const used = readFileSync(calls, 'utf8');
    const resumed = exam(generate, { EXAM_MORE: '1', TEST_FAIL_CALL: '1' });
    expect(resumed.status, resumed.output).toBe(0);
    expect(readFileSync(calls, 'utf8')).toBe(used);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 90_000);
