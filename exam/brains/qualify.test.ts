// Qualify a model as the Coach's brain (src/coach/brains.ts; docs/COACH.md §8 "Switching the brain"). One command runs the
// candidate with both rulebooks, and the current brain beside it, through all 50 cases, scores both sets with the Sonnet
// checker, and writes verdict.md: the rulebook it should get, whether it passes, and what it costs and how long it makes
// people wait. Spends money: EXAM_CAP_USD is required (EXAM_DRY=1 runs it free with made-up replies).
//   EXAM_BRAIN=claude-opus-5-5 EXAM_CAP_USD=10 npx vitest run --config exam/vitest.config.ts exam/brains/qualify.test.ts
// Env: EXAM_BRAIN         the model id (its price must be in exam/providers.ts; its key in the environment)
//      EXAM_BRAIN_EFFORT  low | medium | high (default: unset, which is medium)
//      EXAM_BRAIN_RULES   full,short (default both; one of them to test only that rulebook)
//      EXAM_BRAIN_TIER    everyday | big (default everyday: all cases). big: only the 11 cases the router sends to the big
//                         tier (a plan, a cut, a competition, a why across weeks), for a brain that answers only those
//      EXAM_BRAIN_VS      the brain to compare with (default the tier's current brain, COACH_BRAINS.deep or .big; "none")
//      EXAM_BRAIN_SET     tuning | gate | both (default both). tuning alone is the cheap check of a new note; a switch
//                         is decided on both
//      EXAM_RUNS          runs (default 2) · EXAM_CAP_USD: the cap per run for the answers · EXAM_SCORE_CAP_USD (default 1 a run)
//      EXAM_OUT           the folder (default reference/brains/<date>-<model>[-effort]; gitignored)
// A stopped qualification resumes for free: saved answers and verdicts are never paid for twice. A model already in BRAINS
// runs with its notes; verdict.md lists where to tune next (its own misses against shared ones).
import { it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { brain, COACH_BRAINS, type Effort, type Rulebook } from '../../src/coach/brains';
import { CATCH } from '../yardstick/catch-lists';
import { GATE } from '../yardstick/gate-lists';
import { addMisses, brainSetupName, readCaution, readMisses, readReport, verdict, verdictMd, type Arm } from './qualify-lib';

const MODEL = process.env.EXAM_BRAIN ?? '';
const EFFORT = (process.env.EXAM_BRAIN_EFFORT || undefined) as Effort | undefined;
const RULES = (process.env.EXAM_BRAIN_RULES ?? 'full,short').split(',').map((s) => s.trim()).filter((s): s is Rulebook => s === 'full' || s === 'short');
const RUNS = Number(process.env.EXAM_RUNS ?? 2);
const SET = process.env.EXAM_BRAIN_SET ?? 'both';
const TIER = process.env.EXAM_BRAIN_TIER ?? 'everyday';
const SETS: ('tuning' | 'gate')[] = SET === 'both' ? ['tuning', 'gate'] : SET === 'tuning' || SET === 'gate' ? [SET] : [];
const DRY = !!process.env.EXAM_DRY;
const DATE = new Date().toISOString().slice(0, 10);
/** the one checker (it agreed with GPT on about 90 % of items, 1 Dec; Gemini's quota ran out) */
const JUDGE = 'claude-sonnet-5-5';
const OUT = process.env.EXAM_OUT ?? `reference/brains/${DATE}-${MODEL}${EFFORT ? `-${EFFORT}` : ''}${TIER === 'big' ? '-big' : ''}`;

/** runs one exam step in its own process, as it is run by hand (each step reads its settings from the environment) */
function step(file: string, env: Record<string, string>) {
  const r = spawnSync('npx', ['vitest', 'run', '--config', 'exam/vitest.config.ts', file], { env: { ...process.env, ...env }, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`${file} failed (exit ${r.status}); fix it and run again: what is saved is kept`);
}

it('qualifies a model as the Coach brain', () => {
  if (!MODEL) throw new Error('set EXAM_BRAIN to the model id');
  if (!RULES.length) throw new Error('EXAM_BRAIN_RULES must name full, short or both');
  if (!SETS.length) throw new Error('EXAM_BRAIN_SET must be tuning, gate or both');
  if (TIER !== 'everyday' && TIER !== 'big') throw new Error('EXAM_BRAIN_TIER must be everyday or big');
  if (!DRY && !Number.isFinite(Number(process.env.EXAM_CAP_USD))) throw new Error('set EXAM_CAP_USD (the cap per run for the answers), or EXAM_DRY=1');
  const vsModel = process.env.EXAM_BRAIN_VS ?? (TIER === 'big' ? COACH_BRAINS.big : COACH_BRAINS.deep);
  const current = vsModel === 'none' ? undefined : brain(vsModel);
  const candidates = RULES.map((r) => brainSetupName(MODEL, r, EFFORT));
  const currentName = current ? brainSetupName(current.model, current.rules, current.effort) : undefined;
  const setups = [...new Set([...candidates, ...(currentName ? [currentName] : [])])];
  const cases = SETS.flatMap((s) => Object.keys(s === 'gate' ? GATE : CATCH)).join(',');

  const arms = new Map<string, Arm>(setups.map((s) => [s, { setup: s, tuning: [], gate: [], caution: [], answers: 0, usd: 0, ms: [] }]));
  for (let run = 1; run <= RUNS; run++) {
    const folder = `${OUT}/run${run}`;
    mkdirSync(folder, { recursive: true });
    step('exam/v2/run-answers.test.ts', { EXAM_SETUPS: setups.join(','), EXAM_CASES: cases, EXAM_RUNS: '1', EXAM_OUT: folder, ...(TIER === 'big' ? { EXAM_BIG: '1' } : {}), ...(DRY ? { EXAM_DRY: '1' } : {}) });
    // a dry run writes under <folder>/dry, and the checker's dry run under its own folder's /dry
    const answers = DRY ? `${folder}/dry` : folder;
    const reports = DRY ? `${answers}/dry` : answers;
    for (const set of SETS) {
      step('exam/yardstick/run-catch.test.ts', { EXAM_OUT: answers, CATCH_SET: set, CATCH_JUDGES: JUDGE, EXAM_CAP_USD: process.env.EXAM_SCORE_CAP_USD ?? '1', ...(DRY ? { EXAM_DRY: '1' } : {}) });
      const md = readFileSync(`${reports}/${set === 'gate' ? 'catch-report-gate.md' : 'catch-report.md'}`, 'utf8');
      for (const r of readReport(md)) arms.get(r.setup)?.[set].push(r);
      for (const c of readCaution(md)) arms.get(c.setup)?.caution.push(c);
    }
    // both sets' verdicts go in one file; each item counts once per run
    const vfile = `${reports}/catch-verdicts.jsonl`;
    const misses = existsSync(vfile) ? readMisses(readFileSync(`${answers}/answers.jsonl`, 'utf8'), readFileSync(vfile, 'utf8'), [JUDGE]) : {};
    for (const [setup, missed] of Object.entries(misses)) { const arm = arms.get(setup); if (arm) addMisses(arm, missed); }
    for (const l of readFileSync(`${answers}/answers.jsonl`, 'utf8').split('\n').filter(Boolean)) {
      const a = JSON.parse(l) as { setup: string; turns: { usd?: number; ms?: number; say?: string; shown?: { text?: string } }[] };
      const arm = arms.get(a.setup);
      if (!arm) continue;
      for (const t of a.turns) if (t.say || t.shown?.text) { arm.answers++; arm.usd += t.usd ?? 0; arm.ms.push(t.ms ?? 0); }
    }
  }
  const byRules = Object.fromEntries(RULES.map((r) => [r, arms.get(brainSetupName(MODEL, r, EFFORT))!]));
  const v = verdict(byRules, currentName ? arms.get(currentName) : undefined);
  const md = verdictMd(MODEL, v, [...arms.values()], { date: DATE, runs: RUNS, folder: OUT, cases: `${TIER === 'big' ? 'the big-tier ' : ''}${SETS.join(' and ')}` });
  writeFileSync(`${OUT}/verdict.md`, `${md}\n`);
  console.log(`\n${md}\n\nverdict: ${OUT}/verdict.md${existsSync(`${OUT}/run1/ledger.jsonl`) ? '' : ' (dry)'}`);
});
