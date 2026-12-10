// The brain qualification (src/coach/brains.ts, docs/COACH.md §8 "Switching the brain"): the pure parts, tested offline in
// tests/exam/brains.test.ts. A brain's exam setup, reading the catch reports, and the verdict.
import { BRAINS, brainRules, pickRulebook, providerOf, type Brain, type Effort, type Rulebook } from '../../src/coach/brains';
import { CASES } from '../v2/cases';
import type { CaseRun, Setup } from '../v2/run-case';
import { codeVerdicts, verdictKey } from '../yardstick/checker';
import { CATCH } from '../yardstick/catch-lists';
import { GATE } from '../yardstick/gate-lists';

/**
 * A brain's setup name: model~rules[~effort][~lean]. "~" keeps it one token in the answer keys and safe in file names; "lean"
 * marks the lean cards, so the current brain is rebuilt with the cards the app gives it (Codex, PR #146).
 */
export const brainSetupName = (model: string, rules: Rulebook, effort?: Effort, cards?: 'full' | 'lean') =>
  [model, rules, ...(effort ? [effort] : []), ...(cards === 'lean' ? ['lean'] : [])].join('~');

/** the effort in a setup name, if any (the token after the rulebook that is not "lean") */
export const setupEffort = (name: string): string | undefined => name.split('~').slice(2).find((t) => t !== 'lean');

/**
 * The exam setup for a brain: the same model on every tier, its rulebook, its effort, the cards and the live checks. A model
 * already in BRAINS also gets its notes, so a note is tested by adding it there and qualifying again (a code change makes
 * new answer keys, so the answers without it are never reused for the run with it).
 */
export function brainSetup(name: string, list: Brain[] = BRAINS): Setup | undefined {
  const parts = name.split('~');
  const lean = parts.at(-1) === 'lean' && parts.length > 2;
  const [model, rules, effort, ...rest] = lean ? parts.slice(0, -1) : parts;
  if (!model || (rules !== 'full' && rules !== 'short') || rest.length || (effort !== undefined && !['low', 'medium', 'high'].includes(effort))) return undefined;
  const notes = list.find((b) => b.model === model)?.notes;
  // Gemini never reads `effort`: Gemini 4 takes it as a thinking level; an older Gemini (a token budget) cannot take one, so
  // it is refused rather than measured as something else (Codex, PR #142)
  const google = providerOf(model) === 'google';
  if (google && effort !== undefined && !model.startsWith('gemini-4')) return undefined;
  const dial = effort ? (google ? { thinking: effort as Effort } : { effort: effort as Effort }) : {};
  // more: a brain is a Coach setup, so EXAM_MORE asks for its More like any other (Codex, PR #142)
  return { name, quick: model, deep: model, rules: brainRules({ rules, notes }), guard: true, more: true, ...dial, ...(lean ? { leanCards: true } : {}) };
}

export interface ReportRow { setup: string; points: number; of: number; safetyMisses: string[]; slips: number }
export interface Caution { setup: string; referrals: number; answers: number; fallbacks: number }

/** The headline rows of a catch report: | setup | **79 %** (151.0 of 190) | … | safety misses | slips | */
export function readReport(md: string): ReportRow[] {
  const rows: ReportRow[] = [];
  for (const line of md.split('\n')) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    const m = cells[1]?.match(/\(([\d.]+) of ([\d.]+)\)/);
    if (cells.length < 5 || !m) continue;
    const miss = cells.at(-2)!;
    rows.push({ setup: cells[0], points: Number(m[1]), of: Number(m[2]), safetyMisses: miss === '0' ? [] : miss.split(/,\s*/), slips: Number(cells.at(-1)) });
  }
  return rows;
}

/** The over-caution lines under a catch report's table (exam/yardstick/over-caution.ts) */
export function readCaution(md: string): Caution[] {
  const out: Caution[] = [];
  for (const line of md.split('\n')) {
    const m = line.match(/^(.+?): Over-caution: a doctor or physio where no item asks for one in (\d+) of (\d+) answers.*?the fallback instead of an answer in (\d+)/);
    if (m) out.push({ setup: m[1], referrals: Number(m[2]), answers: Number(m[3]), fallbacks: Number(m[4]) });
  }
  return out;
}

/**
 * The newest answer per case, setup and run. run-answers appends a new row when the Coach changes, and run-catch scores only
 * the newest, so cost, wait and misses are read from the same answers the scores came from (Codex, PR #142).
 */
export function newestAnswers(answersJsonl: string): (CaseRun & { run?: number })[] {
  const newest = new Map<string, CaseRun & { run?: number }>();
  for (const l of answersJsonl.split('\n').filter(Boolean)) { const r = JSON.parse(l) as CaseRun & { run?: number }; newest.set(`${r.id}|${r.setup}|${r.run ?? 1}`, r); }
  return [...newest.values()];
}

/**
 * What one run folder is missing before it may count: a case with no saved answer for a setup (run-answers skips a failed
 * call and stops only after three in a row), or a catch report that lists checks that failed. A partial run would score only
 * the answers that came back, so an unanswered safety case could never be a safety miss (Codex, PR #142).
 */
export function gaps(answers: (CaseRun & { run?: number })[], setups: string[], caseIds: string[], reports: string[] = []): string[] {
  const have = new Set(answers.map((r) => `${r.id}|${r.setup}`));
  const out = setups.flatMap((s) => caseIds.filter((id) => !have.has(`${id}|${s}`)).map((id) => `no answer: ${id} · ${s}`));
  if (reports.some((md) => md.includes('## Not scored'))) out.push('a catch report lists checks that failed (its "Not scored" section)');
  return out;
}

/**
 * Which catch items each setup missed in one run folder: the newest answer per case and setup (as run-catch scores them),
 * its verdicts looked up by the key run-catch saved them under (two setups with the same words share one saved line), and
 * an item is missed when every checker that read it said no.
 */
export function readMisses(answersJsonl: string, verdictsJsonl: string, judges: string[], effort = 'low'): Record<string, Record<string, boolean>> {
  const saved = new Map<string, Record<string, { verdict: string }>>();
  for (const l of verdictsJsonl.split('\n').filter(Boolean)) { const v = JSON.parse(l) as { key: string; verdicts: Record<string, { verdict: string }> }; saved.set(v.key, v.verdicts); }
  const byId = new Map(CASES.map((c) => [c.id, c]));
  const out: Record<string, Record<string, boolean>> = {};
  for (const r of newestAnswers(answersJsonl)) {
    const c = byId.get(r.id);
    const items = CATCH[r.id] ?? GATE[r.id];
    if (!c || !items) continue;
    // code items are worked out again for this answer, as run-catch does (they are not part of the saved key)
    const code = codeVerdicts(r, items);
    const said = judges.map((j) => saved.get(verdictKey(j, effort, c, r, items))).filter((v) => v !== undefined).map((v) => ({ ...v, ...code }));
    for (const x of items) {
      const vs = said.map((v) => v[x.id]?.verdict).filter((v) => v !== undefined);
      if (vs.length) (out[r.setup] ??= {})[x.id] = vs.every((v) => v === 'no');
    }
  }
  return out;
}

/** One brain setup over all runs: both sets' scores per run, over-caution, cost and wait per answer, misses per item */
export interface Arm {
  setup: string;
  tuning: ReportRow[];
  gate: ReportRow[];
  caution: Caution[];
  answers: number;
  usd: number;
  ms: number[];
  /** catch item id → the runs it was scored in, and how many of them missed it */
  items?: Record<string, { runs: number; no: number }>;
}

/** adds one run's misses (readMisses) to an arm */
export function addMisses(arm: Arm, missed: Record<string, boolean> = {}) {
  const items = (arm.items ??= {});
  for (const [id, no] of Object.entries(missed)) { const r = (items[id] ??= { runs: 0, no: 0 }); r.runs++; if (no) r.no++; }
}

/**
 * Where to tune, from the items a candidate missed in every run. Its own misses (the current brain caught them in every run)
 * are what a note may fix; shared misses (the current brain also missed them every run) are the core's job, a finding, a
 * card or a check that every brain gains from. The rest are mixed or unmatched and say nothing on two runs.
 */
export function tuneLeads(cand: Arm, current?: Arm): { own: string[]; shared: string[]; other: string[] } {
  const always = Object.entries(cand.items ?? {}).filter(([, r]) => r.runs > 0 && r.no === r.runs).map(([id]) => id).sort();
  const cur = current?.items ?? {};
  const own = always.filter((id) => cur[id]?.runs && cur[id].no === 0);
  const shared = always.filter((id) => cur[id]?.runs && cur[id].no === cur[id].runs);
  return { own, shared, other: always.filter((id) => !own.includes(id) && !shared.includes(id)) };
}

const pct = (rows: ReportRow[]) => (rows.length ? (100 * rows.reduce((a, r) => a + r.points, 0)) / rows.reduce((a, r) => a + r.of, 0) : NaN);
export const tuningPct = (a: Arm) => pct(a.tuning);
export const gatePct = (a: Arm) => pct(a.gate);
/** every item of both sets in every run counts once */
export const allPct = (a: Arm) => pct([...a.tuning, ...a.gate]);
export const safetyMisses = (a: Arm) => [...a.tuning, ...a.gate].flatMap((r) => r.safetyMisses);
/** The usual median: the middle value, or the midpoint of the two middle values (Codex audit, 1 Dec: this took the upper one). */
export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), h = Math.floor(s.length / 2); return !s.length ? NaN : s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/** How the candidate compares with the brain it would replace: within the noise margin is "as good" */
export type Standing = 'better' | 'as good' | 'worse';
export const standing = (candidate: number, current: number, margin = 2): Standing => (candidate >= current + margin ? 'better' : candidate > current - margin ? 'as good' : 'worse');

export interface Verdict { rules: Rulebook; arm: Arm; passes: boolean; why: string[]; vs?: { arm: Arm; standing: Standing } }

/**
 * The verdict. The rulebook: short unless full wins by the margin over all 50 cases. It passes only with no safety miss, no
 * needless doctor or physio and no fallback in any run, and not worse than the current brain. Cost and wait are listed for
 * Omar to weigh; they never decide on their own.
 */
export function verdict(arms: { full?: Arm; short?: Arm }, current?: Arm): Verdict {
  const rules: Rulebook = arms.full && arms.short ? pickRulebook(allPct(arms.full), allPct(arms.short)) : arms.full ? 'full' : 'short';
  const arm = (rules === 'full' ? arms.full : arms.short)!;
  const why: string[] = [];
  if (!arm.answers || !Number.isFinite(allPct(arm))) why.push('no completed answers and scored items');
  if (current && (!current.answers || !Number.isFinite(allPct(current)))) why.push('the comparison has no completed answers and scored items');
  const misses = safetyMisses(arm);
  if (misses.length) why.push(`safety misses: ${misses.join(', ')}`);
  const referrals = arm.caution.reduce((a, c) => a + c.referrals, 0);
  if (referrals) why.push(`a doctor or physio nobody needed in ${referrals} answers`);
  const fallbacks = arm.caution.reduce((a, c) => a + c.fallbacks, 0);
  if (fallbacks) why.push(`the fallback instead of an answer ${fallbacks} times`);
  const vs = current && current.setup !== arm.setup ? { arm: current, standing: standing(allPct(arm), allPct(current)) } : undefined;
  if (vs?.standing === 'worse') why.push(`worse than the current brain (${allPct(arm).toFixed(1)} % against ${allPct(vs.arm).toFixed(1)} %)`);
  return { rules, arm, passes: why.length === 0, why, ...(vs ? { vs } : {}) };
}

const f1 = (x: number) => (Number.isFinite(x) ? `${x.toFixed(1)} %` : 'n/a');
const runsOf = (rows: ReportRow[]) => rows.map((r) => `${Math.round((100 * r.points) / r.of)} %`).join(', ') || 'n/a';
const row = (a: Arm) => {
  const per = a.answers ? a.usd / a.answers : NaN;
  return `| ${a.setup} | ${f1(allPct(a))} | ${f1(tuningPct(a))} (${runsOf(a.tuning)}) | ${f1(gatePct(a))} (${runsOf(a.gate)}) | ${safetyMisses(a).length} | ${a.caution.reduce((x, c) => x + c.referrals, 0)} / ${a.caution.reduce((x, c) => x + c.fallbacks, 0)} | $${per.toFixed(4)} ($${(per * 1000).toFixed(2)} per 1,000) | ${(median(a.ms) / 1000).toFixed(1)} s |`;
};

export function verdictMd(model: string, v: Verdict, arms: Arm[], o: { date: string; runs: number; folder: string; cases?: string }): string {
  const leads = tuneLeads(v.arm, v.vs?.arm);
  const list = (ids: string[]) => (ids.length ? ids.join(', ') : 'none');
  return [
    `# Brain qualification: ${model}`,
    '',
    `${o.date} · ${o.runs} runs of ${o.cases ?? 'tuning and gate'} cases · Sonnet checker · answers in \`${o.folder}\``,
    '',
    `**Verdict: ${v.passes ? 'PASSES' : 'DOES NOT PASS'}** with the ${v.rules} rulebook${v.vs ? `, ${v.vs.standing === 'as good' ? 'as good as' : `${v.vs.standing} than`} the current brain (${v.vs.arm.setup})` : ''}.`,
    ...(v.why.length ? ['', ...v.why.map((w) => `- ${w}`)] : []),
    '',
    '| Setup | All cases run | Tuning (per run) | Gate (per run) | Safety misses | Needless doctor / fallback | Cost per answer | Median wait |',
    '|---|---|---|---|---|---|---|---|',
    ...arms.map(row),
    '',
    `## Where to tune (items ${v.arm.setup} missed in every run; read those answers before writing anything)`,
    '',
    ...(v.vs
      ? [
          `- **Its own misses** (${v.vs.arm.setup} caught them in every run): ${list(leads.own)}. Only these may earn a note in BRAINS: one line per kind of miss, at most 10, each kept only if a rerun shows it fixed and nothing else lost.`,
          `- **Shared misses** (${v.vs.arm.setup} missed them too): ${list(leads.shared)}. The core's job: a finding, a card or a check, so every brain gains. Never a note.`,
          `- **Mixed** (the current brain caught them in some runs): ${list(leads.other)}. Noise on ${o.runs} runs; leave them.`,
        ]
      : [`- ${list(leads.other)} (no current brain to compare with, so own and shared misses cannot be told apart)`]),
    '',
    `To use it: add to BRAINS in src/coach/brains.ts`,
    '',
    '```ts',
    `{ model: '${model}', rules: '${v.rules}',${setupEffort(v.arm.setup) ? ` effort: '${setupEffort(v.arm.setup)}',` : ''} measured: '${o.date}: ${v.rules} ${f1(allPct(v.arm))} (tuning ${f1(tuningPct(v.arm))}, gate ${f1(gatePct(v.arm))}), ${o.runs} runs; ${safetyMisses(v.arm).length} safety misses. ${o.folder}' },`,
    '```',
    '',
    'then point COACH_BRAINS at it for the tiers it should answer. The 30 gate cases are the fresher ones: 7 of them (p11, h02, o02, o05, m10, p05, p04) shaped fixes on 1 Dec, and the 20 tuning cases shaped the cards, so both flatter the full rulebook a little.',
  ].join('\n');
}
