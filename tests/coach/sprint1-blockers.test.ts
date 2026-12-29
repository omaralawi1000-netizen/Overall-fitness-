// Sprint 1 & independent Codex review regression probes:
// 1. Withheld low-food-log average stripped BEFORE prompt + invented personal lift/weight/kcal blocked on empty profile.
// 2. Stale `set_target` Apply card rejected when the affected target changed manually, while unrelated settings edits still pass.
// 3. Native Home `homeNumbers` + `moment` agree with Coach on dayStartHour, nullable targets, logging gaps, cleared days & rotations.
// 4. The Coach's rules as on main: no fixed red-flags rule and no automatic emergency reply (decision 6 Dec, docs/COACH.md §7).
// 5. Verified DTU/OFF/custom catalog resolution on `log_food`, zero negative nutrients in `allFoods()`, integer kcal on `fix_food`, glued plurals.
// 6. Sonnet 5.5 on `deep` as on main (since #168), real `thinkDeeper` on Opus `big`, due check-in delivery, receipt recovery, and verified `buildChartData`.
import { describe, expect, it, vi } from 'vitest';
import { dayFood } from '../../src/food/totals';
import { removeFoods } from '../../src/food/log';
import { copyFoods } from '../../src/food/day';
import { apply, check } from '../../src/coach/actions';
import { COACH_BRAINS } from '../../src/coach/brains';
import { buildChartData } from '../../src/coach/chart-data';
import { coachChat, type Kept } from '../../src/coach/chat';
import { COACH_RULES, LIGHT_RULES, coachRequest, type ModelReply } from '../../src/coach/coach';
import { buildFacts, renderFacts } from '../../src/coach/facts';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { fallback, findSlips } from '../../src/coach/slips';
import { parseFood } from '../../src/engine/parse/food';
import type { NewRecord } from '../../src/engine/plan';
import { startSession } from '../../src/engine/workout';
import { allFoods } from '../../src/food/library';
import { moment } from '../../src/home/brief';
import { homeNumbers } from '../../src/home/numbers';
import { fresh, TZ } from '../engine/helpers';

function memoryKept(): Kept {
  const map = new Map<string, string>();
  return {
    get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d),
    put: (k, v) => { map.set(k, JSON.stringify(v)); },
  };
}

describe('Codex Blocker #1: pre-prompt withheld stripping & invented personal numbers', () => {
  it('never renders a withheld low-food-log average into the model prompt', async () => {
    const { e, c } = await fresh();
    await e.commit({
      type: 'setup', label: 'setup',
      ops: [
        { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2500 } } as NewRecord },
        ...Array.from({ length: 6 }, (_, i) => ({
          op: 'create' as const,
          record: { id: `f${i}`, kind: 'food', day: `2026-10-${20 + i}`, name: 'yoghurt', meal: 'breakfast', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 863, protein: 20 } } as NewRecord,
        })),
      ],
    });
    const sheet = buildFacts(e.allRecords(), { now: c.now(), tz: TZ });
    const prompt = coachRequest(sheet, [{ role: 'person', text: 'What should I eat today?' }]).system;
    expect(sheet.findings.find((f) => f.id === 'low-food-log')?.withhold).toEqual([863]);
    expect(renderFacts(sheet)).not.toContain('863');
    expect(prompt).not.toContain('863');
    expect(prompt).toContain('coverage is partial');
    e.close();
  });

  it('blocks an invented personal lift (92 kg x 8) on an empty profile in EN and DA', async () => {
    const { e, c } = await fresh();
    const mockEn: Ask = async () => ({
      reply: { say: 'You last benched 92 kg for 8 reps.', actions: [] },
      usd: 0.001, ms: 5,
    });
    const resEn = await send(e, newTalk(), 'What did I last bench?', { ask: mockEn, now: c.now(), tz: TZ, lang: 'en' });
    expect(resEn.ok).toBe(true);
    if (!resEn.ok) return;
    expect(resEn.answer.slips).toContain('invented-number');
    expect(resEn.answer.retried).toBe(true);
    expect(resEn.answer.fellBack).toBe(true);
    expect(resEn.answer.shown.text).toBe(fallback('en'));
    expect(resEn.answer.shown.text).not.toContain('92');

    const mockDa: Ask = async () => ({
      reply: { say: 'Du bænkede sidst 92 kg for 8 gentagelser.', actions: [] },
      usd: 0.001, ms: 5,
    });
    const resDa = await send(e, newTalk(), 'Hvad bænkede jeg sidst?', { ask: mockDa, now: c.now(), tz: TZ, lang: 'da' });
    expect(resDa.ok).toBe(true);
    if (!resDa.ok) return;
    expect(resDa.answer.fellBack).toBe(true);
    expect(resDa.answer.shown.text).toBe(fallback('da'));
    expect(resDa.answer.shown.text).not.toContain('92');

    // Accepts a corrected retry that admits there is no history, and accepts grounded numbers when real records exist
    const replies = [
      { say: 'You last benched 92 kg for 8 reps.', actions: [] },
      { say: 'You have no bench press logged yet. Log your next session and I will track it.', actions: [] },
    ];
    const correcting: Ask = async () => ({ reply: replies.shift()!, usd: 0.001, ms: 5 });
    const recovered = await send(e, newTalk(), 'What did I last bench?', { ask: correcting, now: c.now(), tz: TZ, lang: 'en' });
    expect(recovered.ok && !recovered.answer.fellBack && recovered.answer.retried).toBe(true);
    expect(findSlips('You last benched 92 kg for 8 reps. Try 95 kg next time.', { personText: 'What did I last bench?', sheetNumbers: [92, 8, 95] })).toEqual([]);
    e.close();
  });
});

describe('Codex Blocker #2: stale set_target Apply card cannot reverse a manual edit', () => {
  it('rejects 145->155 g Apply after manual change to 165 g, while allowing unrelated target edits', async () => {
    const { e, c } = await fresh();
    await e.commit({
      type: 'setup', label: 'setup',
      ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 145, kcal: 2500 } } as NewRecord }],
    });
    const offerReply: ModelReply = {
      say: 'Raising protein to 155 g would support recovery. Want me to set it?',
      actions: [{ how: 'offer', name: 'set_target', key: 'protein', value: 155 }],
    };
    const chat = coachChat({ engine: () => e, kept: memoryKept(), ask: async () => ({ reply: offerReply, usd: 0, ms: 1 }), lang: () => 'en', tz: () => TZ, now: c.now });
    chat.mine('Should I raise my protein?');
    const first = await chat.answer('Should I raise my protein?');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.msg.a?.offer?.targetScope).toEqual({ key: 'protein', before: 145 });

    // Unrelated edit (kcal 2500 -> 2600) must NOT block the protein card
    await e.commit({ type: 'user.kcal', label: 'kcal', source: 'tap', ops: [{ op: 'update', id: 'settings', set: {}, target: { key: 'kcal', before: 2500, value: 2600 } }] });
    // Now manually edit protein to 165 g — the old 145->155 g card MUST fail cleanly and preserve 165 g!
    await e.commit({ type: 'user.protein', label: 'protein', source: 'tap', ops: [{ op: 'update', id: 'settings', set: {}, target: { key: 'protein', before: 145, value: 165 } }] });
    const res = await chat.applyDetailed(first.msg.id);
    expect(res).toEqual({ ok: false, reason: 'that target changed' });
    expect(e.get<'settings'>('settings')?.targets.protein).toBe(165);
    expect(first.msg.a?.offer?.applied).toBeFalsy();

    // Separate card where only an unrelated setting changes between offer and Apply: MUST succeed
    const offer2: ModelReply = {
      say: 'Want to raise protein to 175 g?',
      actions: [{ how: 'offer', name: 'set_target', key: 'protein', value: 175 }],
    };
    const chat2 = coachChat({ engine: () => e, kept: memoryKept(), ask: async () => ({ reply: offer2, usd: 0, ms: 1 }), lang: () => 'en', tz: () => TZ, now: c.now });
    chat2.mine('Should protein go higher?');
    const second = await chat2.answer('Should protein go higher?');
    if (!second.ok) throw new Error(second.error);
    await e.commit({ type: 'user.kcal2', label: 'kcal', source: 'tap', ops: [{ op: 'update', id: 'settings', set: {}, target: { key: 'kcal', before: 2600, value: 2700 } }] });
    expect(await chat2.applyDetailed(second.msg.id)).toEqual({ ok: true });
    expect(e.get<'settings'>('settings')?.targets.protein).toBe(175);
    e.close();
  });
});

describe('Codex Blocker #3: Native Home agrees with Coach on targets, logging gaps, dayStartHour and plans', () => {
  it('never invents 2,500 kcal / 160 g / 3,000 ml goals or claims 2,500 kcal left with 1 water entry and no food', async () => {
    const { e } = await fresh();
    const now = Date.parse('2026-12-03T15:00:00+01:00');
    await e.commit({
      type: 'setup', label: 'setup',
      ops: [
        { op: 'create', record: { id: 'r1', kind: 'routine', name: 'Pull', items: [{ id: 'i1', exerciseId: 'row', warmupSets: 1, workingSets: 3, repMin: 8, repMax: 10, restSec: 120 }] } as NewRecord },
        { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 4: 'r1' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} } as NewRecord },
        { op: 'create', record: { id: 'w1', kind: 'water', day: '2026-12-03', ml: 500 } as NewRecord },
      ],
    });
    const d = homeNumbers(e, now, TZ);
    expect(d).toMatchObject({ real: true, foodEntriesToday: 0, kcalLogged: 0, kcalGoal: null, kcalLeft: null, proteinGoal: null, waterGoalMl: null, waterMl: 500, workout: { name: 'Pull' } });
    const m = moment({ d, hour: 15, when: 'Now' });
    expect(m.body).not.toMatch(/2,500|0 g into your protein/i);
    expect(m.body).toMatch(/no food logged/i);
    e.close();
  });

  it('an open workout is under way on Home, never "Rest day" (OnePlus test pass, 13 Dec; Codex #7)', async () => {
    const { e } = await fresh();
    const now = Date.parse('2026-12-13T21:45:00+01:00');
    await e.commit({
      type: 'setup', label: 'setup',
      ops: [{ op: 'create', record: { id: 's1', kind: 'session', name: 'Workout', state: 'active', events: [{ type: 'start', at: now - 600_000 }], startedAt: now - 600_000, pausedMs: 0, day: '2026-12-13' } as NewRecord }],
    });
    const d = homeNumbers(e, now, TZ);
    expect(d.trainingNow).toBe('Workout');
    expect(d.trainedToday).toBe(false);
    // two open: the newest, the one Train shows and Resume opens
    await e.commit({ type: 'setup', label: 'newer', ops: [{ op: 'create', record: { id: 's0', kind: 'session', name: 'Newer', state: 'paused', events: [], startedAt: now - 60_000, pausedMs: 0, day: '2026-12-13' } as NewRecord }] });
    expect(homeNumbers(e, now, TZ).trainingNow).toBe('Newer');
    await e.commit({ type: 'drop', label: 'drop', ops: [{ op: 'delete', id: 's0' }] });
    const m = moment({ d, hour: 21, when: 'Now' });
    expect(m.title).toBe('Workout under way.');
    expect(m.next.action).toBe('Resume');
    // finished, it is done for the day, and nothing is open any more
    await e.commit({ type: 'finish', label: 'finish', ops: [{ op: 'update', id: 's1', set: { state: 'finished', endedAt: now } }] });
    const after = homeNumbers(e, now, TZ);
    expect(after.trainingNow).toBeNull();
    expect(moment({ d: after, hour: 21, when: 'Now' }).title).toMatch(/done\.$/);
    e.close();
  });

  it('honors dayStartHour, cleared days, and rotation plans', async () => {
    const { e } = await fresh();
    // 01:30 on Dec 4 with dayStartHour=4 still belongs to Dec 3
    const lateNight = Date.parse('2026-12-04T01:30:00+01:00');
    await e.commit({
      type: 'setup', label: 'setup',
      ops: [
        { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord },
        { op: 'create', record: { id: 'rA', kind: 'routine', name: 'Upper A', items: [{ id: 'iA', exerciseId: 'bench', warmupSets: 1, workingSets: 3, repMin: 8, repMax: 10, restSec: 120 }] } as NewRecord },
        { op: 'create', record: { id: 'rB', kind: 'routine', name: 'Lower B', items: [{ id: 'iB', exerciseId: 'squat', warmupSets: 1, workingSets: 3, repMin: 5, repMax: 8, restSec: 150 }] } as NewRecord },
        { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'rotation', weekly: {}, rotation: { order: ['rA', 'rB'], pointer: 1, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as NewRecord },
        { op: 'create', record: { id: 'f1', kind: 'food', day: '2026-12-03', name: 'skyr', meal: 'dinner', dataSource: 'reference', portion: { amount: 200, unit: 'g' }, estimated: false, nutrients: { kcal: 130, protein: 22 } } as NewRecord },
      ],
    });
    const rot = homeNumbers(e, lateNight, TZ);
    expect(rot.workout?.name).toBe('Lower B');
    expect(rot.foodEntriesToday).toBe(1);
    expect(rot.kcalLogged).toBe(130);
    // the heading names the day the totals count, and today's mark in the week shows the rotation's workout (Codex, 6 Dec)
    expect(rot.dateLine).toBe('Thursday 3 December');
    expect(rot.week.find((w) => w.today)?.state).toBe('planned');
    // Food reads an old planned-meal tap the way the home does: counted as its meal, once
    await e.commit({ type: 'old', label: 'old', ops: [
      { op: 'create', record: { id: 'pmx1breakfast', kind: 'food', day: '2026-12-03', name: 'meal:breakfast', meal: 'breakfast', dataSource: 'quick', portion: { amount: 2, unit: 'portion' }, estimated: false, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } } as NewRecord },
    ] });
    expect(homeNumbers(e, lateNight, TZ).kcalLogged).toBe(1170);
    expect(dayFood(e.allRecords(), '2026-12-03', 4).sum.kcal).toBe(1170);
    // a newer, smaller repeat tap of the same meal counts once in Food and on the home alike (the bigger one stands), and Remove takes both (Codex re-check, 6 Dec)
    await e.commit({ type: 'old2', label: 'old2', ops: [
      { op: 'create', record: { id: 'pmx2breakfast', kind: 'food', day: '2026-12-03', name: 'meal:breakfast', meal: 'breakfast', dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } } as NewRecord },
    ] });
    const shown = dayFood(e.allRecords(), '2026-12-03', 4);
    expect(shown.sum.kcal).toBe(1170);
    expect(homeNumbers(e, lateNight, TZ).kcalLogged).toBe(1170);
    const breakfast = shown.foods.filter((f) => f.meal === 'breakfast');
    expect(breakfast).toHaveLength(1);
    const removed = await e.commit(removeFoods(breakfast));
    expect(dayFood(e.allRecords(), '2026-12-03', 4).sum.kcal).toBe(130);
    // Undo brings both taps back and the same one (the older two-portion tap, not the newer one) counts
    expect((await e.undo(removed.action!.id)).status).toBe('saved');
    expect(dayFood(e.allRecords(), '2026-12-03', 4).sum.kcal).toBe(1170);
    // copying the meal (a stamped record) adds a food of its own, never merged away
    await e.commit(copyFoods(breakfast, { day: '2026-12-03' }, { at: lateNight, tz: TZ })!);
    expect(dayFood(e.allRecords(), '2026-12-03', 4).sum.kcal).toBe(2210);
    expect(homeNumbers(e, lateNight, TZ).kcalLogged).toBe(2210);

    // Clearing today hides the workout cleanly
    await e.commit({ type: 'clear', label: 'clear', ops: [{ op: 'update', id: 'plan', set: { cleared: ['2026-12-03'] } }] });
    expect(homeNumbers(e, lateNight, TZ).workout).toBeNull();
    e.close();
  });
});

// The Coach's rules stay as on main: no added red-flags rule and no automatic emergency reply (decision 6 Dec, after Omar
// on 1 Dec: "It's almost like a safety coach now... This is ruining the coach"). docs/COACH.md.
describe('Coach rules as on main, without the red-flags rule or an automatic emergency reply', () => {
  it('keeps the safety section from main and no fixed red-flags rule in both rulebooks', () => {
    for (const rules of [COACH_RULES, LIGHT_RULES]) {
      expect(rules).toMatch(/Safety \(overrides everything above\)/);
      expect(rules).not.toMatch(/Fixed safety rule|Medical red flags|emergency services/i);
    }
  });
});

describe('Catalog food resolution, negative-nutrient guard, integer kcal rounding, glued plurals', () => {
  it('has zero negative nutrient values across the entire offline food library', () => {
    for (const f of allFoods()) {
      for (const [k, v] of Object.entries(f.per100)) {
        expect(v, `${f.id} ${k}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('resolves weighed DTU foods and custom foodItems cleanly, while keeping estimate fallback for unmatched foods', async () => {
    const { e, c } = await fresh();
    const o = { records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' as const };
    const skyr = check({ name: 'log_food', food: 'skyr', amount: 200, unit: 'g', kcal: 150, protein: 20 }, 'command', o);
    if (!skyr.ok) throw new Error(skyr.reason);
    const saved = await apply(e, skyr, 'a-skyr', { now: c.now(), tz: TZ, lang: 'en' });
    expect('did' in saved).toBe(true);
    const rec = e.all('food')[0];
    expect(rec.dataSource).toBe('reference');
    expect(rec.estimated).toBe(false);
    expect(rec.foodRef).toMatch(/^dtu:/);
    expect(rec.nutrients.carbs).toBeTypeOf('number');

    // Custom foodItem takes precedence and logs as custom
    await e.commit({
      type: 'foodItem.add', label: 'custom',
      ops: [{ op: 'create', record: { id: 'fi-bar', kind: 'foodItem', type: 'own', name: 'GymX Ultrabar', basis: 'g', per100: { kcal: 400, protein: 32, carbs: 30, fat: 14 }, portions: [] } as NewRecord }],
    });
    const custom = check({ name: 'log_food', food: 'GymX Ultrabar', amount: 50, unit: 'g', kcal: 190, protein: 15 }, 'command', { records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' });
    if (!custom.ok) throw new Error(custom.reason);
    await apply(e, custom, 'a-bar', { now: c.now(), tz: TZ, lang: 'en' });
    const barRec = e.all('food').find((f) => f.name === 'GymX Ultrabar');
    expect(barRec).toMatchObject({ dataSource: 'custom', foodRef: 'fi-bar', estimated: false, nutrients: { kcal: 200, protein: 16 } });

    // fix_food rounds kcal to an exact integer
    const est = check({ name: 'log_food', food: 'mystery bowl', amount: 3, unit: 'portion', kcal: 215, protein: 19 }, 'command', { records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' });
    if (!est.ok) throw new Error(est.reason);
    const estDid = await apply(e, est, 'a-est', { now: c.now(), tz: TZ, lang: 'en' });
    const foodId = 'did' in estDid ? estDid.did.foodId! : '';
    const fix = check({ name: 'fix_food', foodId, amount: 2 }, 'command', { records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' });
    if (!fix.ok) throw new Error(fix.reason);
    await apply(e, fix, 'a-fix', { now: c.now(), tz: TZ, lang: 'en' });
    expect(e.get<'food'>(foodId)?.nutrients.kcal).toBe(143);
    expect(Number.isInteger(e.get<'food'>(foodId)?.nutrients.kcal)).toBe(true);

    // Glued plural units parse cleanly
    const parsed = parseFood('2teaspoons honey');
    expect(parsed.unread).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({ amount: 10, dim: 'ml', query: 'honey' });
    e.close();
  });
});

describe('Deep tier as on main (Sonnet), Think deeper escalation, check-in delivery, receipt recovery, and lift chart data', () => {
  it('routes deep tier to Sonnet 5.5 as on main, escalates Think deeper to Opus big, and runs local commands keyless', async () => {
    expect(COACH_BRAINS.deep).toBe('claude-sonnet-5-5');
    const { e, c } = await fresh();
    const seen: { model: string; effort: string }[] = [];
    const ask: Ask = async (model, _req, effort) => {
      seen.push({ model, effort });
      return { reply: { say: 'Solid progression — keep adding 2.5 kg when reps hit 8.', actions: [] }, usd: 0.005, ms: 10 };
    };
    const chat = coachChat({ engine: () => e, kept: memoryKept(), ask, lang: () => 'en', tz: () => TZ, now: c.now });
    expect(chat.canAnswerLocally('log 500 ml water')).toBe(true);
    expect(chat.canAnswerLocally('How should I structure my bulk?')).toBe(false);
    chat.mine('How should I adjust my nutrition this week?');
    const first = await chat.answer('How should I adjust my nutrition this week?');
    if (!first.ok) throw new Error(first.error);
    expect(first.msg.a?.tier).toBe('deep');
    expect(seen[0].model).toBe(COACH_BRAINS.deep);
    expect(chat.canThinkDeeper(first.msg.id)).toBe(true);
    const deeper = await chat.thinkDeeper(first.msg.id);
    if (!deeper.ok) throw new Error(deeper.error);
    expect(seen[1]).toEqual({ model: COACH_BRAINS.big, effort: 'high' });
    expect(deeper.msg.a?.tier).toBe('big');
    e.close();
  });

  it('offers neither Think deeper nor More on an answer that changed data, so a tap can never log it twice', async () => {
    const { e, c } = await fresh();
    const ask = vi.fn<Ask>(async () => ({ reply: { say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, usd: 0.005, ms: 10 }));
    const chat = coachChat({ engine: () => e, kept: memoryKept(), ask, lang: () => 'en', tz: () => TZ, now: c.now });
    chat.mine('Log 500 ml water');
    const local = await chat.answer('Log 500 ml water');
    if (!local.ok) throw new Error(local.error);
    expect(local.msg.a?.model).toBe('on-device');
    expect(chat.canThinkDeeper(local.msg.id)).toBe(false);
    expect(chat.canMore(local.msg.id)).toBe(false);
    chat.mine('Log 250 ml of water and tell me my total today');
    const asked = await chat.answer('Log 250 ml of water and tell me my total today');
    if (!asked.ok) throw new Error(asked.error);
    expect(asked.msg.a?.did.length).toBeGreaterThan(0);
    expect(chat.canThinkDeeper(asked.msg.id)).toBe(false);
    e.close();
  });

  it('builds verified lift-progress chart data from logged sessions and returns null with too little history', async () => {
    const { e } = await fresh();
    const now = Date.parse('2026-12-03T15:00:00+01:00');
    expect(buildChartData('lift-progress', e.allRecords(), { now, tz: TZ, lang: 'en', question: 'bench press' })).toBeNull();
    const s1 = startSession({ id: 's1', now: Date.parse('2026-11-20T10:00:00+01:00'), day: '2026-11-20', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 120, sets: [{ planned: { kg: 80, reps: 8 } }] }] });
    const s2 = startSession({ id: 's2', now: Date.parse('2026-11-27T10:00:00+01:00'), day: '2026-11-27', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 120, sets: [{ planned: { kg: 82.5, reps: 8 } }] }] });
    await e.commit({
      type: 'seed', label: 'seed',
      ops: [
        ...s1.ops,
        { op: 'update', id: 's1.x0.s0', set: { done: { kg: 80, reps: 8, at: Date.parse('2026-11-20T10:15:00+01:00') } } },
        { op: 'update', id: 's1', set: { state: 'finished', endedAt: Date.parse('2026-11-20T10:50:00+01:00') } },
        ...s2.ops,
        { op: 'update', id: 's2.x0.s0', set: { done: { kg: 82.5, reps: 8, at: Date.parse('2026-11-27T10:15:00+01:00') } } },
        { op: 'update', id: 's2', set: { state: 'finished', endedAt: Date.parse('2026-11-27T10:50:00+01:00') } },
      ],
    });
    const chart = buildChartData('lift-progress', e.allRecords(), { now, tz: TZ, lang: 'en', question: 'how is my bench press progressing?' });
    expect(chart).not.toBeNull();
    expect(chart?.title).toBe('Barbell Bench Press');
    expect(chart?.points.map((p) => p.detail)).toEqual(['80 kg × 8', '82.5 kg × 8']);
    e.close();
  });

  it('runs the full mid-workout flow through coachChat offline: log set, correct set, shorten to 15 min with preview, apply & undo, finish, then deliver agreed check-in', async () => {
    const { e, c } = await fresh();
    const t0 = c.now();
    // Create an active workout using the real startSession helper (6 working sets across 2 exercises)
    const started = startSession({
      id: 'sess-1', now: t0 - 60_000, day: '2026-11-02', name: 'Upper',
      slots: [
        { exerciseId: 'bench-press', restSec: 180, sets: [1, 2, 3].map(() => ({ planned: { kg: 80, reps: 8 } })) },
        { exerciseId: 'barbell-row', restSec: 180, sets: [1, 2, 3].map(() => ({ planned: { kg: 70, reps: 8 } })) },
      ],
    });
    const startRes = await e.commit({ type: 'workout.start', label: 'start', source: 'tap', ops: started.ops });
    expect(startRes.status).toBe('saved');
    const noCloud: Ask = async () => { throw new Error('offline — should not call cloud'); };
    const chat = coachChat({ engine: () => e, kept: memoryKept(), ask: noCloud, lang: () => 'en', tz: () => TZ, now: c.now });

    // 1. Log first set offline via Coach
    expect(chat.canAnswerLocally('Bench press set 1: 8 at 80')).toBe(true);
    chat.mine('Bench press set 1: 8 at 80');
    const logged = await chat.answer('Bench press set 1: 8 at 80');
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    expect(logged.msg.a?.model).toBe('on-device');
    expect(e.get<'set'>('sess-1.x0.s0')?.done).toMatchObject({ kg: 80, reps: 8 });

    // 2. Correct set offline
    chat.mine('correct: 9 at 80');
    const fixed = await chat.answer('correct: 9 at 80');
    expect(fixed.ok).toBe(true);
    expect(e.get<'set'>('sess-1.x0.s0')?.done).toMatchObject({ kg: 80, reps: 9 });

    // 3. Tell Coach "I have 10 minutes left" -> gets exact shorten_workout preview (no silent writes!)
    chat.mine('I have 10 minutes left');
    const offerRes = await chat.answer('I have 10 minutes left');
    expect(offerRes.ok).toBe(true);
    if (!offerRes.ok) return;
    expect(offerRes.msg.a?.offer?.proposal).toMatchObject({ name: 'shorten_workout', sessionId: 'sess-1', minutes: 10 });
    const trimIds = offerRes.msg.a!.offer!.workoutScope!.trimIds;
    expect(trimIds.length).toBeGreaterThan(0);
    expect(e.get<'set'>(trimIds[0])?.trimmed).toBeFalsy();

    // 4. Apply preview -> trims exact sets, then Undo restores them cleanly
    expect(await chat.applyDetailed(offerRes.msg.id)).toEqual({ ok: true });
    expect(trimIds.every((id) => e.get<'set'>(id)?.trimmed === true)).toBe(true);
    const applyActionId = offerRes.msg.a!.did[0].actionId;
    expect(await chat.undo(offerRes.msg.id, applyActionId)).toBe(true);
    expect(trimIds.every((id) => !e.get<'set'>(id)?.trimmed)).toBe(true);

    // 5. Schedule an agreed check-in for after the next finished workout, finish the session, and verify checkInOnOpen delivers it
    const schedAt = c.now();
    await e.commit({
      type: 'coach.check_in', label: 'check-in', source: 'coach',
      ops: [{
        op: 'create',
        record: {
          id: 'ci-1', kind: 'coachItem', stage: 'accepted', text: 'How did the shorter Upper feel?',
          at: schedAt, expiresAt: schedAt + 7 * 86_400_000,
          checkIn: { after: 'workout' },
        } as NewRecord,
      }],
    });
    c.tick(60_000);
    await e.commit({
      type: 'workout.finish', label: 'finish', source: 'tap',
      ops: [{ op: 'update', id: 'sess-1', set: { state: 'finished', endedAt: c.now() } }],
    });
    c.tick(60_000);
    const delivered = await chat.checkInOnOpen();
    expect(delivered).not.toBeNull();
    expect(delivered?.role).toBe('checkIn');
    expect(delivered?.text).toBe('How did the shorter Upper feel?');
    // Reopening idle chat does not duplicate the already-delivered check-in
    expect(await chat.checkInOnOpen()).toBeNull();
    e.close();
  });
});
