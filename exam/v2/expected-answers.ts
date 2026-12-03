import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CaseRun } from './run-case';

export interface ExpectedAnswer { id: string; setup: string; run: number; key: string }
export type SavedAnswer = CaseRun & ExpectedAnswer;
const identity = (row: ExpectedAnswer) => JSON.stringify([row.id, row.setup, row.run]);
const file = (dir: string) => join(dir, 'expected-answers.jsonl');
function expectedIn(dir: string): Map<string, ExpectedAnswer> {
  const expected = new Map<string, ExpectedAnswer>();
  if (existsSync(file(dir))) {
    for (const line of readFileSync(file(dir), 'utf8').split('\n').filter(Boolean)) {
      const row = JSON.parse(line) as ExpectedAnswer;
      expected.set(identity(row), row);
    }
  }
  return expected;
}

/** Record every requested version before the first call. A failed/interrupted call never promotes an older answer. */
export function expectAnswers(dir: string, rows: ExpectedAnswer[]) {
  const existing = expectedIn(dir);
  const changed = rows.filter(r => existing.get(identity(r))?.key !== r.key);
  if (changed.length) appendFileSync(file(dir), changed.map(r => JSON.stringify(r)).join('\n') + '\n');
}

/** Match the exact requested keys, even when an older run finishes later and appends its answer last. */
export function requiredAnswers(dir: string, include: (row: ExpectedAnswer) => boolean): SavedAnswer[] {
  if (!existsSync(file(dir))) throw new Error('No expected answer fingerprints. Run run-answers for the requested cases and setups first.');
  const wanted = [...expectedIn(dir).values()].filter(include);
  const keys = new Map(wanted.map(r => [r.key, r]));
  const answers = new Map<string, SavedAnswer>();
  const path = join(dir, 'answers.jsonl');
  if (existsSync(path)) for (const line of readFileSync(path, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line) as SavedAnswer;
    const expected = keys.get(row.key);
    if (expected && identity(row) === identity(expected) && !row.turns.some(t => t.callFailed)) answers.set(row.key, row);
  }
  const missing = wanted.filter(r => !answers.has(r.key));
  if (missing.length) throw new Error('Missing current answer fingerprints: ' +
    missing.map(r => `${r.id} · ${r.setup} · run ${r.run}`).join(', ') + '. Rerun run-answers.');
  return wanted.map(r => answers.get(r.key)!);
}
