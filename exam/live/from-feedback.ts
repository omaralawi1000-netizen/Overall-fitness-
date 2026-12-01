/**
 * Thumbs-downs from the phone → held-out exam cases (docs/coach/IN-APP.md, "From a thumbs-down to a test case").
 *
 *   node exam/live/from-feedback.ts <aven2-coach-feedback-….json> [more files]
 *
 * Writes one case per thumbs-down to reference/live-cases/ (gitignored: these are real conversations and real data, and the
 * repo is public). A case keeps the whole turn as the model saw it, so it replays on any brain. Its `mustHave` list starts
 * empty: a person writes it from the note ("too vague", "ignored my knee") before the case counts in a run.
 * Running it again on a newer export only adds what is new.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toCase, type FeedbackFile } from '../../src/coach/feedback.ts';

const out = join(import.meta.dirname, '../../reference/live-cases');
mkdirSync(out, { recursive: true });
let added = 0, known = 0, ups = 0;
for (const path of process.argv.slice(2)) {
  const f = JSON.parse(readFileSync(path, 'utf8')) as FeedbackFile;
  if (f.app !== 'aven2' || f.what !== 'coach-feedback') throw new Error(`${path} is not a Coach feedback file`);
  for (const r of f.ratings) {
    if (r.thumb === 'up') { ups++; continue; }
    const c = toCase(r);
    const file = join(out, `${c.id}.json`);
    if (existsSync(file)) { known++; continue; }
    writeFileSync(file, JSON.stringify(c, null, 1) + '\n');
    added++;
  }
}
console.log(`${added} new case(s) in reference/live-cases/, ${known} already there, ${ups} thumbs-up (not cases).`);
