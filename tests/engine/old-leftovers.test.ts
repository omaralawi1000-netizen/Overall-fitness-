/** What old Aven's file held and the import left behind, some of it without a word (24 Dec). Made-up data only (Jonas). */
import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import type { DayNote, FoodLog } from '../../src/engine/model';
import { dayView, markComplete } from '../../src/food/day';
import { fresh, TZ } from './helpers';
import { bring, DAY2, old } from './fixtures/bring';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh(); open.push(f.e); return f; }
const notes = (e: Engine) => e.all('dayNote') as DayNote[];

describe('what he wrote on a day in old Aven', () => {
  const written = (d: { notes: unknown[] }) => { d.notes = [{ date: '2026-10-30', training: 'Slept badly', nutrition: 'Hungry all evening' }, { date: '2026-10-31', nutrition: 'Ate out' }, { date: '2026-10-29', training: '  ' }]; };
  it('comes along, one note a day, and an emptied one is nothing', async () => {
    const { e } = await eng();
    const { said } = await bring(e, old(written));
    expect(notes(e).map((n) => [n.day, n.note]).sort()).toEqual([['2026-10-30', 'Træning: Slept badly\nMad: Hungry all evening'], ['2026-10-31', 'Mad: Ate out']]);
    expect(said).toContain('2 day notes');
    expect(said).not.toMatch(/Not brought over: \d+ × daily notes/);
  });
  it('a later file changes only what he changed there, and the same file again does nothing', async () => {
    const { e, c } = await eng();
    await bring(e, old(written));
    c.tick(86_400_000);
    expect((await bring(e, old(written), DAY2)).plan).toMatchObject({ writes: 0 });
    await bring(e, old((d) => { written(d); d.notes[1].nutrition = 'Ate out, pizza'; }), '2026-11-02T10:00:00.000Z');
    expect(notes(e).map((n) => n.note).sort()).toEqual(['Mad: Ate out, pizza', 'Træning: Slept badly\nMad: Hungry all evening']);
  });
  it('"that\'s everything today" still switches on and off on a day that has both', async () => {
    const { e } = await eng(), w = { at: e.moment().now, tz: TZ }, complete = () => dayView(e.allRecords(), '2026-10-30').status === 'complete';
    await e.commit(markComplete(e.allRecords(), '2026-10-30', true, w)!);
    await bring(e, old(written));
    expect(notes(e).filter((n) => n.day === '2026-10-30')).toHaveLength(2);
    expect(complete()).toBe(true);
    expect(markComplete(e.allRecords(), '2026-10-30', true, w)).toBeNull();
    await e.commit(markComplete(e.allRecords(), '2026-10-30', false, w)!);
    expect(complete()).toBe(false);
    await e.commit(markComplete(e.allRecords(), '2026-10-30', true, w)!);
    expect(complete()).toBe(true);
  });
});

describe('a meal of his own in old Aven', () => {
  it('keeps its name, not its number inside old Aven', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.settings.meals = [{ id: 'breakfast', name: '' }, { id: 'meal_k3j9', name: 'Pre-workout' }]; d.entries[0].mealId = 'meal_k3j9'; d.entries[2].mealId = 'gone_1'; }));
    expect((e.get('old:food:e1') as FoodLog).meal).toBe('Pre-workout');
    expect((e.get('old:food:e3') as FoodLog).meal).toBe('snacks'); // a meal he deleted there has no name left
  });
});

describe('what has no place says so', () => {
  it('names favourites, the watch\'s body numbers and the workouts he deleted', async () => {
    const { e } = await eng();
    const { said } = await bring(e, old((d) => { d.favourites = ['ref:skyr', 'my-skyr']; d.health[0].bodyWaterKg = 48; d.health[1].skinDelta = 0.2; d.hcGone = ['hc-1']; }));
    expect(said).toMatch(/Not brought over: 2 × favourite foods/);
    expect(said).toMatch(/Not brought over: 2 × days with body water, bone or temperature/);
    expect(said).toMatch(/Not brought over: 1 × watch workouts you deleted/);
  });
});
