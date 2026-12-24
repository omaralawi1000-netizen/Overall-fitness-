import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import { coachChat, type Kept } from '../../src/coach/chat';
import { claudeAsk } from '../../src/coach/claude-web';
import type { CoachRequest } from '../../src/coach/coach';
import type { ModelReply } from '../../src/coach/coach';
import { photoText, saidWith, takenEarlier } from '../../src/coach/photo';
import type { Ask } from '../../src/coach/send';
import type { FoodLog } from '../../src/engine/model';

const TZ = 'Europe/Copenhagen', NOW = Date.parse('2026-12-21T12:40:00+01:00');
const kept = (): Kept => { const map = new Map<string, string>(); return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }; };
const log = (food: string, amount: number, kcal: number, protein: number) => ({ how: 'do', name: 'log_food', food, amount, unit: 'g', kcal, protein, carbs: 10, fat: 5 }) as never;
let n = 0;
async function talk(answers: (Partial<ModelReply> | { error: string })[], store = kept()) {
  const e = await Engine.open({ idb: new IDBFactory(), name: `a2.photo${n++}`, now: () => NOW, tz: () => TZ }), asked: CoachRequest[] = [];
  const ask: Ask = async (_m, req) => { asked.push(req); const a = answers.shift()!; return 'error' in a ? { error: String(a.error), usd: 0, ms: 1 } : { reply: { say: 'ok', actions: [], ...a } as ModelReply, usd: 0, ms: 1 }; };
  const photos: Record<string, string> = { 'file:///plate.jpg': 'UExBVEU=', 'file:///dinner.jpg': 'RElOTkVS' };
  const chat = coachChat({ engine: () => e, kept: store, ask, lang: () => 'en', tz: () => TZ, now: () => NOW, readPhoto: async (w) => (photos[w] ? { data: photos[w], type: 'image/jpeg', ...(w === DINNER ? { taken: '2026-12-20 19:10' } : {}) } : undefined) });
  const tell = async (text: string, photo?: string) => { chat.mine(text, photo); return chat.answer(text); };
  return { e, chat, asked, photos, tell, foods: () => e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted).map((f) => `${f.name} ${f.portion.amount}`) };
}
const PLATE = 'file:///plate.jpg', DINNER = 'file:///dinner.jpg';

describe('a photo sent to the Coach', () => {
  it('a plate without a word is logged at once, amounts and all, and one Undo each takes it back', async () => {
    const t = await talk([{ say: 'Chicken and rice: about 180 g rice, 150 g chicken.', actions: [log('Rice, boiled', 180, 234, 4), log('Chicken breast, fried', 150, 248, 46)] }]);
    const r = await t.tell(photoText('', 'en'), PLATE); if (!r.ok) throw new Error(r.error);
    expect(t.foods().map((f) => f.replace(/^.* /u, ''))).toEqual(['180', '150']);
    expect(r.msg.text).toContain('about 180 g rice'); expect(r.msg.a!.did).toHaveLength(2);
    for (const d of r.msg.a!.did) await t.chat.undo(r.msg.id, d.actionId);
    expect(t.foods()).toEqual([]);
  });
  it('the picture goes with the message, before its words, and never into what is kept', async () => {
    const store = kept(), t = await talk([{}], store);
    await t.tell(photoText('what machine is this', 'en'), PLATE);
    expect(t.asked[0].turns.at(-1)).toMatchObject({ role: 'user', photo: { data: 'UExBVEU=', type: 'image/jpeg' } }); expect(t.asked[0].turns.at(-1)!.text).toContain('(a photo) what machine is this');
    expect(t.asked[0].system).toContain('PHOTO: they sent the picture with this message');
    expect(JSON.stringify(store.get('msgs', null as never) ?? t.chat.msgs)).not.toContain('UExBVEU='); expect(t.chat.msgs[0].photo).toBe(PLATE);
  });
  it('it stays in front of the Coach for two more messages, as one already answered', async () => {
    const t = await talk([{}, {}, {}, {}]);
    await t.tell(photoText('', 'en'), PLATE); for (const q of ['what is that on the left, exactly', 'and is it any good for me', 'why do you think so']) await t.tell(q);
    expect(t.asked.map((r) => !!r.turns.at(-1)!.photo)).toEqual([true, true, true, false]);
    expect(t.asked[1].system).toContain('already answered'); expect(t.asked[3].system).not.toContain('PHOTO:');
  });
  it('a photo of theirs is not for a guest, and a guest\'s not for them', async () => {
    const t = await talk([{}, {}, {}, {}, {}]), seen = () => t.asked.map((r) => r.turns.at(-1)!.photo?.data);
    await t.tell(photoText('', 'en'), PLATE); await t.tell('I am a guest. What is in the picture?'); await t.tell(photoText('and this one', 'en'), DINNER); await t.tell('is it any good for me');
    expect(seen()).toEqual(['UExBVEU=', undefined, 'RElOTkVS', 'RElOTkVS']);
    await t.tell('I\'m the owner again. What was on my plate?');
    expect(seen().at(-1)).not.toBe('RElOTkVS');
  });
  it('sending again after a failed answer sends the photo again', async () => {
    const t = await talk([{ error: 'No connection.' }, {}]);
    expect((await t.tell(photoText('', 'en'), PLATE)).ok).toBe(false);
    await t.chat.answer(photoText('', 'en'), undefined);
    expect(t.asked[1].turns.at(-1)!.photo).toBeDefined(); expect(t.asked[1].system).toContain('they sent the picture with this message');
  });
  it("yesterday's dinner, chosen from the phone today, lands on yesterday's dinner", async () => {
    const t = await talk([{ say: 'Logged on yesterday.', actions: [{ ...(log('Lasagne', 350, 520, 28) as object), day: '2026-12-20', meal: 'dinner' } as never] }]);
    await t.tell(photoText('', 'en'), DINNER);
    expect(t.asked[0].system).toContain('It was taken Sunday 2026-12-20, 19:10'); expect(t.asked[0].turns.at(-1)!.photo).toBeDefined();
    expect(t.e.allRecords().filter((r): r is FoodLog => r.kind === 'food').map((f) => [f.day, f.meal])).toEqual([['2026-12-20', 'dinner']]);
  });
  it('a photo from just now, from the future or from last month says no time', () => {
    const at = '2026-12-21 12:40'; expect(['2026-12-21 12:30', '2026-12-21 14:00', '2026-11-20 12:00', '2026-12-21 08:05'].map((x) => takenEarlier(x, at))).toEqual([false, false, false, true]);
  });
  it('a photo that is gone from the phone: the words alone', async () => {
    const t = await talk([{}]); delete t.photos[PLATE]; const r = await t.tell(photoText('is this enough protein', 'en'), PLATE);
    expect(r.ok).toBe(true); expect(t.asked[0].turns.at(-1)!.photo).toBeUndefined();
  });
  it('what the phone can log itself is still read with the picture when one came with it', async () => {
    const t = await talk([{ actions: [log('Skyr naturel', 500, 315, 55)] }]); await t.tell(photoText('500 grams of skyr', 'en'), PLATE); expect(t.asked).toHaveLength(1);
  });
  it('words around it', () => { expect(photoText(' lunch ', 'da')).toBe('(et foto) lunch'); expect(saidWith('(a photo) lunch')).toBe('lunch'); expect(saidWith('(a photo)')).toBe(''); expect(saidWith('lunch')).toBe('lunch'); });
  it('Claude gets it as a picture', async () => {
    let body: { messages: { content: unknown }[] } | undefined;
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { body = JSON.parse(String(init!.body)); return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"say":"A plate.","actions":[]}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'content-type': 'application/json' } }); } });
    await ask('claude-sonnet-5-5', { system: 's', turns: [{ role: 'user', text: '(a photo)', photo: { data: 'UExBVEU=', type: 'image/jpeg' } }], schema: {} as never }, 'high');
    expect(body!.messages[0].content).toEqual([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'UExBVEU=' } }, { type: 'text', text: '(a photo)' }]);
  });
});
