/**
 * Someone with a backup who talked with the Coach first (25 Dec): what the first talk made makes way for what they come
 * back with, their own from after it does not, and one Undo takes it all back.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CHAT_KEYS, coachChat, type Kept, type Msg } from '../../src/coach/chat';
import { past, talkBack, talkIn, type TalkKeys } from '../../src/coach/history';
import { newTalk, type Talk } from '../../src/coach/send';
import { exportBackup } from '../../src/engine/backup';
import { bringIn, putBackIn, readBackupFile } from '../../src/engine/backupFile';
import type { Engine } from '../../src/engine/engine';
import { onlyTalk } from '../../src/engine/mergeOld';
import type { AnyRecord, Plan } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { changeSetting } from '../../src/engine/settings';
import { setWeek, weekPlan, type Edit, type Refused } from '../../src/engine/week';
import { clock, fresh, TZ, water } from './helpers';
import { oldBackupText } from './fixtures/oldBackup';

const TODAY = '2026-12-17', open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
const at = (day: string) => clock(Date.parse(`${day}T18:00:00+01:00`));
const store = () => { const map = new Map<string, string>(), kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }; return { map, kept }; };
const live = (e: Engine) => e.allRecords().filter((r) => !r.deleted);
const names = (e: Engine) => live(e).flatMap((r) => (r.kind === 'routine' ? [r.name] : [])).sort();
const goals = (e: Engine) => live(e).flatMap((r) => (r.kind === 'memory' && r.topic === 'goal' ? [r.text] : []));
const settings = (e: Engine) => e.all('settings')[0];
const week = (e: Engine) => weekPlan(e.allRecords(), '2026-12-21', '2026-12-21', 7).map((d) => d.items.map((i) => i.routine?.name ?? i.sport).join('+') || '-').join(' ');
/** the data itself, without what every write counts up */
const plain = (e: Engine) => live(e).map(({ rev: _r, updatedAt: _u, createdAt: _c, stamp: _s, ...r }) => ('weightSteps' in r && !Object.keys(r.weightSteps ?? {}).length ? { ...r, weightSteps: undefined } : r)).sort((a, b) => (a.id < b.id ? -1 : 1));

/** A phone where the whole first talk was had: a week, calories, protein, a reminder, a goal and notes. */
async function talked() {
  const c = at(TODAY), { e } = await fresh({ c }), { kept, map } = store(); open.push(e);
  const chat = coachChat({ engine: () => e, kept, ask: async () => ({ error: 'no', usd: 0, ms: 0 }), lang: () => 'en', tz: () => TZ, now: c.now, hasKey: () => false });
  await chat.checkInOnOpen();
  const say = async (t: string) => { c.tick(20_000); chat.mine(t); await chat.answer(t); };
  for (const t of ['Lose fat', 'Mikkel', 'Football tuesday at 19', 'Monday, Thursday', 'About 45 minutes', 'In a gym', 'Never', 'My knee']) await say(t);
  await chat.apply([...chat.msgs].reverse().find((m) => m.a?.offer)!.id);
  for (const t of ['18:00', 'No time', 'Yes, everything', 'No two days are the same', '88 kg, 180 cm, 24, male']) await say(t);
  c.tick(60_000);
  expect(week(e)).toBe('Full body B football - Full body A - - -');
  expect(settings(e)).toMatchObject({ name: 'Mikkel', targets: { kcal: 2350, protein: 175 } });
  return { e, c, kept, map, chat };
}
const put = async (e: Engine, a: Edit | Refused) => { if (!('ops' in a)) throw new Error(JSON.stringify(a)); expect((await e.commit({ type: 'week.change', label: 'x', source: 'tap', ops: a.ops })).status).toBe('saved'); };

/** The phone they had before: its own week, goals, name and a workout, last changed in November. */
async function had(o: { week?: boolean; goals?: boolean } = {}) {
  const c = at('2026-11-20'), { e } = await fresh({ c }); open.push(e);
  const item = { id: 'i1', exerciseId: 'back-squat', warmupSets: 0, workingSets: 3, repMin: 5, repMax: 5, restSec: 180 };
  await e.commit({ type: 'x', label: 'x', ops: [
    { op: 'create', record: { id: 'legs', kind: 'routine', name: 'Legs', items: [item] } as unknown as NewRecord },
    { op: 'create', record: { id: 'w1', kind: 'session', day: '2026-11-20', name: 'Legs', routineId: 'legs', state: 'finished', startedAt: c.now(), endedAt: c.now() + 1000, pausedMs: 0, events: [] } as unknown as NewRecord },
    { op: 'create', record: { id: 'g1', kind: 'memory', topic: 'goal', scope: 'standing', text: 'Squat 140 kg', day: '2026-11-20', validFrom: '2026-11-20', lastSeen: c.now(), confidence: 'said', evidence: [] } as unknown as NewRecord },
  ] as Op[] });
  if (o.week !== false) await put(e, setWeek(e.allRecords(), { today: '2026-11-20', weekly: { 3: 'legs' } }));
  if (o.goals !== false) for (const [k, v] of [['kcal', 2800], ['protein', 160], ['name', 'Mikkel B']] as const) expect((await changeSetting(e, k, v)).ok).toBe(true);
  return e;
}
const file = async (e: Engine, coach?: Record<string, string>) => JSON.stringify(await exportBackup(e, new Date('2026-11-20T18:00:00Z'), coach ? () => ({ coach }) : undefined));
const bring = async (e: Engine, text: string) => {
  const plan = await readBackupFile(e, text, { ...e.moment(), firstTalk: true });
  if (!plan.ok) throw new Error(plan.lines.join(' '));
  const r = await bringIn(e, plan);
  return { plan, r, lines: plan.lines.join('\n') };
};

describe('a backup brought in after the first talk', () => {
  it('its week, goals and calories win, what the talk made for them goes, the rest stays, and one Undo takes it all back', async () => {
    const { e } = await talked(), before = plain(e);
    const { r, lines } = await bring(e, await file(await had()));
    expect(r.status).toBe('saved');
    expect(week(e)).toBe('- - Legs - - - -');
    expect(names(e)).toEqual(['Legs']);
    expect(settings(e)).toMatchObject({ name: 'Mikkel B', trainAt: '18:00', targets: { kcal: 2800, protein: 160 } });
    expect(goals(e)).toEqual(['Squat 140 kg']);
    // nor does the Coach come back to targets that are not theirs any more
    expect(live(e).filter((x) => x.kind === 'coachItem')).toEqual([]);
    // true either way: what hurts, and today's weight
    expect(live(e).some((x) => x.kind === 'memory' && x.text.includes('My knee'))).toBe(true);
    expect(live(e).filter((x) => x.kind === 'bodyweight')).toHaveLength(1);
    expect(lines).toMatch(/Your week: the one in the backup comes in/);
    expect(lines).toMatch(/The Coach made these here, and they go for what the backup has: .*Full body A.*Full body B/);
    expect(lines).toMatch(/^Your settings: kcal target 2800 kcal \(was 2350\), protein target 160 g \(was 175\), name Mikkel B \(was Mikkel\)\.$/m);
    expect(lines).not.toMatch(/Deleted in the backup|Kept yours/);
    // what it says before the tap is what goes, the Coach's own notes too, and each is named; no arrow, no switch the app doesn't have
    expect(lines).toMatch(/^Adds 3, changes 2 and takes away 4\.$/m);
    expect(lines).toMatch(/Full body B, the Coach’s next look at your calories\.$/m);
    expect(lines).not.toMatch(/→|Language/);
    const here = plain(e), undo = await e.undo(r.action!.id);
    expect(undo.status).toBe('saved');
    expect(plain(e)).toEqual(before);
    // put back: as it was right after the file came in, not one record more (OnePlus, 27 Dec: 1,474 for 1,473)
    expect((await putBackIn(e, undo.action!.id)).r.status).toBe('saved');
    expect(plain(e)).toEqual(here);
    expect(before.length + 3 - 4).toBe(here.length);
  });

  it('the same file twice changes nothing more; the wrong file, Undo and then the right one works the same', async () => {
    const { e } = await talked(), right = await file(await had()), wrong = await file(await had({ goals: false }));
    const first = await bring(e, wrong);
    await e.undo(first.r.action!.id);
    await bring(e, right);
    expect(names(e)).toEqual(['Legs']);
    expect(settings(e).targets).toMatchObject({ kcal: 2800, protein: 160 });
    const once = plain(e);
    expect((await bring(e, right)).plan.writes).toBe(0);
    expect(plain(e)).toEqual(once);
  });

  it('a file without a week or goals of its own leaves the ones from the talk', async () => {
    const { e } = await talked();
    await bring(e, await file(await had({ week: false, goals: false })));
    expect(week(e)).toBe('Full body B football - Full body A - - -');
    expect(names(e)).toEqual(['Full body A', 'Full body B', 'Legs']);
    expect(settings(e)).toMatchObject({ name: 'Mikkel', targets: { kcal: 2350, protein: 175 } });
  });

  it('what they changed by hand after the talk is theirs', async () => {
    const { e, c } = await talked();
    await put(e, setWeek(e.allRecords(), { today: TODAY, weekly: { 5: live(e).find((r) => r.kind === 'routine')!.id } }));
    c.tick(1000);
    expect((await changeSetting(e, 'kcal', 2500)).ok).toBe(true);
    const { lines } = await bring(e, await file(await had()));
    expect(week(e)).toMatch(/^Full body B football - Full body A Full body/);
    expect(settings(e).targets).toMatchObject({ kcal: 2500, protein: 160 });
    expect(names(e)).toEqual(['Full body A', 'Full body B', 'Legs']);
    expect(lines).toMatch(/Kept yours: your week/);
  });

  it('a phone in use is not one that has only talked: a food, a workout or a glass of water of their own', async () => {
    const { e } = await talked();
    expect(onlyTalk(e.allRecords(), await e.allActions())).toMatchObject({ week: true });
    await e.commit({ type: 'water.add', label: 'x', source: 'tap', ops: [water('mine', 250, TODAY)] });
    expect(onlyTalk(e.allRecords(), await e.allActions())).toBeUndefined();
    await bring(e, await file(await had()));
    expect(week(e)).toBe('Full body B football - Full body A - - -');
    expect(settings(e).targets).toMatchObject({ kcal: 2350, protein: 175 });
  });

  it('an old Aven file wins the same way, with one Undo', async () => {
    const { e } = await talked(), before = plain(e), plain0 = await fresh({ c: at(TODAY) }); open.push(plain0.e);
    await bring(plain0.e, oldBackupText());
    const { r, lines } = await bring(e, oldBackupText());
    const bare = (p: AnyRecord) => { const { mode, weekly, activities, rotation, overrides, cleared } = p as Plan; return { mode, weekly, activities, rotation, overrides, cleared }; };
    expect(bare(e.get('plan')!)).toEqual(bare(plain0.e.get('plan')!));
    expect(names(e)).toEqual(names(plain0.e));
    expect(settings(e).targets).toMatchObject(settings(plain0.e).targets);
    expect(lines).toMatch(/The Coach made these here, and they go for what comes in: .*Full body A/);
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(plain(e)).toEqual(before);
  });
});

describe('the Coach\'s conversation from a file', () => {
  const none = { [CHAT_KEYS.talk]: newTalk(), [CHAT_KEYS.msgs]: [], [CHAT_KEYS.noticed]: { told: {}, cold: {} } };
  const keys: TalkKeys = { all: Object.values(CHAT_KEYS), msgs: CHAT_KEYS.msgs, talk: CHAT_KEYS.talk, none };
  const theirs = { [CHAT_KEYS.msgs]: JSON.stringify([{ id: 'n1', role: 'me', text: 'How was my week?', at: 1 }]), [CHAT_KEYS.talk]: JSON.stringify(newTalk()), [CHAT_KEYS.spend]: JSON.stringify({ m: '2026-11', usd: 0.4, n: 3 }) };
  const texts = (k: Kept) => k.get<Msg[]>(CHAT_KEYS.msgs, []).map((m) => m.text);

  it('comes in for the first talk, which goes to the old chats and is not asked again; Undo brings it back', async () => {
    const { kept } = await talked(), was = texts(kept), talk = kept.get<Talk>(CHAT_KEYS.talk, newTalk());
    const now = Date.parse(`${TODAY}T19:00:00+01:00`);
    expect(talkIn(kept, theirs, keys, { first: true, by: 'r1', at: now })).toBe('in');
    expect(texts(kept)).toEqual(['How was my week?']);
    expect(kept.get<Talk>(CHAT_KEYS.talk, newTalk()).met).toMatchObject({ done: true });
    expect(past(kept).map((m) => m.text)).toEqual(expect.arrayContaining(['Lose fat']));
    expect(talkBack(kept, 'another', CHAT_KEYS.msgs, 'before', now)).toBe(false);
    const inTalk = kept.get<Talk>(CHAT_KEYS.talk, newTalk());
    expect(talkBack(kept, 'r1', CHAT_KEYS.msgs, 'file', now)).toBe(false);
    expect(talkBack(kept, 'r1', CHAT_KEYS.msgs, 'before', now + 1)).toBe(true);
    expect(texts(kept)).toEqual(was);
    expect(kept.get<Talk>(CHAT_KEYS.talk, newTalk())).toEqual(talk);
    // the file put back in, and taken back once more: its talk goes along each time
    expect(talkBack(kept, 'r1', CHAT_KEYS.msgs, 'before', now + 2)).toBe(false);
    expect(talkBack(kept, 'r1', CHAT_KEYS.msgs, 'file', now + 2)).toBe(true);
    expect([texts(kept), kept.get<Talk>(CHAT_KEYS.talk, newTalk())]).toEqual([['How was my week?'], inTalk]);
    expect(talkBack(kept, 'r1', CHAT_KEYS.msgs, 'before', now + 3)).toBe(true);
    expect(texts(kept)).toEqual(was);
  });

  it('never over a talk of their own; and what they wrote in it since keeps it in, Undo or not', () => {
    const { kept } = store();
    kept.put(CHAT_KEYS.msgs, [{ id: 'x', role: 'me', text: 'Mine', at: 5 }]);
    expect(talkIn(kept, theirs, keys, { first: false, by: 'r1', at: 10 })).toBe('mineKept');
    expect(texts(kept)).toEqual(['Mine']);
    const empty = store().kept;
    expect(talkIn(empty, theirs, keys, { first: true, by: 'r1', at: 10 })).toBe('in');
    empty.put(CHAT_KEYS.msgs, [...empty.get<Msg[]>(CHAT_KEYS.msgs, []), { id: 'y', role: 'me', text: 'And today?', at: 20 }]);
    expect(talkBack(empty, 'r1', CHAT_KEYS.msgs, 'before', 30)).toBe(false);
    expect(texts(empty)).toEqual(['How was my week?', 'And today?']);
  });
});
