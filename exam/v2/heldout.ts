import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ExamCase } from './cases';

/** Check the sealed bytes before importing the private module. The manifest names the archival copy. */
export async function heldoutCases(dir = import.meta.dirname): Promise<ExamCase[]> {
  const file = dir + '/cases-heldout.ts';
  const expected = readFileSync(dir + '/HELDOUT.sha256', 'utf8').trim().split(/\s+/)[0];
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== expected) throw new Error('Held-out case file differs from the sealed SHA-256. Restore the original copy before running the exam.');
  return (await import(/* @vite-ignore */ file)).HELDOUT;
}
