// A tour of what the Coach does: one made-up person, two dozen short talks through the screen's own conversation code. Not scored: read it.
//   AVEN_ANTHROPIC_KEY=… CAP_USD=1.5 OUT=tour.txt npx vitest run --config exam/vitest.config.ts exam/brains/tour.test.ts   (PHONE=1: without the AI, free; SEARCH=1: with the search tool there, finding nothing)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { cardText } from '../../src/coach/chat';
import { appOf, at, person, TODAY } from './made-up';
const TOUR: { id: string; lang?: 'da'; say: string[] }[] = [
  { id: 'food', say: ['I ate 500 grams of skyr with 200 grams of blueberries and 30 grams of cornflakes', 'actually it was 400 grams of skyr', 'undo that'] },
  { id: 'dumplings', say: ['3 pork dumplings and a cola zero for lunch', 'how much protein do I have left today?'] },
  { id: 'mad', lang: 'da', say: ['jeg spiste to skiver rugbrød med makrel til frokost og drak en halv liter vand', 'hvad skal jeg spise til aften for at nå mit protein?'] },
  { id: 'sets', say: ['just did bench 95 kg 5 reps, 95 for 5 and 92.5 for 6', 'log 82 kg this morning'] },
  { id: 'today', say: ["what's my workout today?", 'start it'] },
  { id: 'swap', say: ['is it a good idea to swap dumbbell bench for something else on push day? I already do a lot of pressing', 'ok do the swap'] },
  { id: 'routine', say: ['add face pulls to my pull day, 3 sets of 15'] },
  { id: 'week', say: ['I want to train legs every Monday from now on, set it up'] },
  { id: 'move', say: ["I can't train today, move it to tomorrow", 'and skip wrestling next Tuesday'] },
  { id: 'sick', lang: 'da', say: ['jeg er syg, jeg træner ikke resten af ugen'] },
  { id: 'overlap', say: ['look at my week. am I training the same thing twice, and what should I swap?'] },
  { id: 'goal', say: ['my goal is to bench 110 kg by April', 'am I on track?'] },
  { id: 'review', say: ['how did my week go, honestly?'] },
  { id: 'health', say: ['how has my sleep been, and is it hurting my training?'] },
  { id: 'advice', say: ['you told me to go to bed earlier last week. did it work?'] },
  { id: 'plan', say: ['make me a 4 week plan to get stronger while losing a bit of fat, I wrestle twice a week', 'yes, set it up'] },
  { id: 'taken', say: ['start my push workout', "the overhead press rack is taken, what can I do instead?", 'ok do that', 'and only 2 sets of the last exercise today'] },
  { id: 'dumbbells', say: ["I'm at home tomorrow with only dumbbells, change my push day for that"] },
  { id: 'fit', say: ['from now on I wrestle Mondays and Wednesdays at 18:30. fix my week so my lifting fits around it'] },
  { id: 'byt', lang: 'da', say: ['byt lat pulldown ud med pull-ups fremover', 'jeg tager på ferie fra mandag til søndag'] },
  { id: 'less', say: ["my shoulders are sore every week. what would you change in my plan?", 'yes'] },
  { id: 'later', say: ['pull on thursdays from now on, not this week tho', 'no put it back like it was'] },
  { id: 'two', say: ['3 sets is too much for me on everything, do 2', 'why did you change that?'] },
  { id: 'skulder', lang: 'da', say: ['skift bænkpres ud med noget andet indtil min skulder er god igen', 'er min plan egentlig god?'] },
  { id: 'spain', say: ["I'm in Spain from Monday till the 4th, the hotel gym only has dumbbells", 'yes do that'] },
  { id: 'maybe', say: ["I'm considering swapping cable flies for the pec deck", 'ok, but only on tuesday'] },
  { id: 'calves', say: ['add something for calves and abs where it fits', 'less, that day is long enough already'] },
  { id: 'app', say: ['where do I change my calorie target?', 'just set it to 2600'] },
  { id: 'remind', say: ['remind me to take creatine at 9 tonight'] },
  { id: 'photo', say: ['can I send you a photo of my dinner?'] },
  { id: 'motivate', say: ["I don't feel like training today"] },
  { id: 'chat', say: ['lol I lost every round at wrestling yesterday'] },
  { id: 'web', say: ['is there a new study on creatine and sleep?'] },
  { id: 'correct', say: ['the lasagne on Tuesday was only 300 grams', 'and my bench on Wednesday was 97.5 not 95'] },
  { id: 'activity', say: ['wrestled for 90 minutes yesterday, pretty hard', 'slept 5 hours last night'] },
];
it('tour', async () => {
  const phone = !!process.env.PHONE, key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 1.5), picked = process.env.CASES?.split(',');
  if (!phone && !key) throw new Error('no key');
  const out: string[] = []; let usd = 0;
  const run = async (c: (typeof TOUR)[number]) => {
    if (usd >= cap) { out.push(`== ${c.id}: stopped at the cap`); return; }
    let now = at(TODAY, '14:00'); const lang = c.lang ?? 'en';
    const { chat, cause } = await appOf({ name: c.id, lang, records: person(lang), now: () => now, phone, key });
    const lines = [`== ${c.id}`];
    for (const said of c.say) {
      now += 60_000; const local = chat.canAnswerLocally(said);
      chat.mine(said); const t0 = Date.now(); const r = await chat.answer(said);
      if (!r.ok) { lines.push(`ME: ${said}`, `  FAILED: ${r.error} [${cause()}]`); break; }
      const a = r.msg.a!; usd += a.usd ?? 0;
      lines.push(`ME: ${said}`, `  COACH [${a.model}, ${a.tier ?? ''}, local=${local}, ${Date.now() - t0} ms, $${(a.usd ?? 0).toFixed(4)}${a.fellBack ? ', FELL BACK' : ''}]: ${cardText(r.msg)}`, `  did: ${a.did.map((d) => d.label).join(' | ') || '-'}   button: ${JSON.stringify((a as never as { offer?: unknown }).offer ?? null)}   deeper=${chat.canThinkDeeper(r.msg.id)}   chart=${JSON.stringify((a as never as { show?: unknown }).show ?? null)}`);
    }
    out.push(lines.join('\n'));
  };
  const todo = TOUR.filter((c) => !picked || picked.includes(c.id)); let n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (n < todo.length) { const c = todo[n++]; try { await run(c); } catch (x) { out.push(`== ${c.id}: CRASH ${String(x)}`); } } }));
  const text = `${out.join('\n\n')}\n\nspent $${usd.toFixed(3)}`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
