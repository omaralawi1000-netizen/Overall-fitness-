// The first talk (docs/coach/IN-APP.md), played by very different made-up people: an AI plays the person, the real Coach
// answers in an empty app, then they come back on the next two days. Not scored: read it. The end of each talk says what was
// asked, what is saved now, about how many minutes it took and what it cost.
// It costs money: only after Omar has said yes to that run (25 Dec).
//   AVEN_ANTHROPIC_KEY=… CAP_USD=5 OUT=first.txt npx vitest run --config exam/vitest.config.ts exam/brains/first-talk.test.ts   (CASES=short,talker: only those)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { cardText, type Msg } from '../../src/coach/chat';
import { costOf } from '../../src/coach/claude-web';
import { QUESTIONS, type Topic } from '../../src/coach/first-questions';
import type { NewRecord } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { weekPlan } from '../../src/engine/week';
import { CHAT_WORDS } from '../../src/coach/words';
import { appOf, at } from './made-up';

const DAY = '2026-12-16', PLAYER = 'claude-sonnet-5-5';
const PEOPLE: { id: string; lang: 'en' | 'da'; who: string }[] = [
  { id: 'short', lang: 'en', who: 'Mikkel, 24, 88 kg, 180 cm, man. Never been to a gym, wants to lose the belly. Football on Tuesdays at 19. Can train Monday and Thursday, in a gym. Hates typing: never more than three words, taps whenever he can. Goes along with everything.' },
  { id: 'talker', lang: 'da', who: 'Sofie, 31, 67 kg, 170 cm, kvinde, projektleder med to børn. Dikterer lange, snakkende beskeder på fire til seks sætninger, der svarer på flere ting på én gang og springer rundt. Trænede for tre år siden, stoppede da hun fik barn nummer to og ikke havde tid. Vil være stærk og have energi. Kan mandag og fredag morgen kl. 6.30 i 45 minutter i et center, måske onsdag. Får ondt i lænden af dødløft. Spiser ikke svinekød.' },
  { id: 'start', lang: 'en', who: 'Jonas, 19, 74 kg, man. Impatient: answers the first question or two, then says he just wants to start. Lifted for a year, wants to get bigger. On the days after he answers one question if there is one, shortly.' },
  { id: 'program', lang: 'en', who: 'Emil, 27, 82 kg, 186 cm, man, lifts for four years. Follows his own program and wants to keep it exactly. When asked, he pastes it: "Push monday: bench press 4x6, overhead press 3x8, lateral raise 3x15. Pull wednesday: barbell row 4x8, lat pulldown 3x10, curl 3x12. Legs friday: squat 4x6, romanian deadlift 3x8, leg curl 3x12". Benches 100 kg for 6, squats 130 for 6. Vegetarian. Counts everything he eats. Wants 120 kg bench by June.' },
  { id: 'sport', lang: 'da', who: 'Amalie, 17, kvinde, 62 kg, 172 cm. Spiller håndbold tirsdag og torsdag kl. 17.30 og kamp om søndagen. Vil springe højere. Har kun et par håndvægte derhjemme, aldrig styrketrænet rigtigt. Det ene knæ driller efter kamp. Skriver kort og med stavefejl. Har eksamen de første to uger af januar.' },
  { id: 'nofood', lang: 'da', who: 'Birgitte, 52, sygeplejerske med skiftende vagter. Vil bare have det bedre og sove bedre. Vil IKKE tælle mad eller sige sin vægt, og siger det klart. Går ture. Kan træne hjemme uden noget, 20 til 30 minutter, to gange om ugen, dagene skifter. Vil tales venligt til. Lidt usikker på telefoner.' },
  { id: 'detours', lang: 'en', who: 'Ali, 22, 79 kg, 178 cm, man, student. Answers, but keeps going off track: tells he just had a kebab, asks whether creatine is worth it, asks what a superset is, changes his mind about the days (first Monday, Wednesday, Friday, a little later "actually not Wednesday"). Trained on and off for two years, stops every time exams come. Wants muscle. Skips the question about how to be coached.' },
  { id: 'runner', lang: 'en', who: 'Freja, 29, 64 kg, 168 cm, woman. Runs Tuesday, Thursday and a long run on Sunday, half marathon on 10 May 2027. Does not want a gym plan at first, open to one short strength day at home on Saturdays. Has a Garmin watch. Only wants to know whether she gets enough protein. Wants it straight, no pep talk.' },
];

it('first talk', async () => {
  const key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 5), picked = process.env.CASES?.split(',');
  if (!key) throw new Error('no key');
  const people = PEOPLE.filter((p) => !picked || picked.includes(p.id)), out = new Map<string, string>(); let usd = 0;
  /** what the person does next: words, taps as [a, b], [add] for the button, [leave] */
  const play = async (who: string, lang: string, day: string, seen: string[]): Promise<string> => {
    const system = `You play a person who has just installed a training app and talks with its coach on a phone. ${who}\nToday is ${day}. Stay in character: say only what this person would say now, in ${lang === 'da' ? 'Danish' : 'English'}, no better written than they write. You tell only what you are asked or what this person would blurt out. Reply with the message alone, or with buttons you tap, exactly as written, in square brackets: [Monday, Thursday]. [Add it] taps the button under a plan. [leave] when the coach has nothing more to ask, or this person would put the phone away.`;
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: PLAYER, max_tokens: 2000, system, messages: [{ role: 'user', content: `The talk so far:\n\n${seen.join('\n\n')}\n\nWhat do you do?` }] }) });
    if (!r.ok) throw new Error(`player ${r.status} ${(await r.text()).slice(0, 200)}`);
    const j = await r.json() as { content: { type: string; text?: string }[]; usage: { input_tokens: number; output_tokens: number } };
    usd += costOf(PLAYER, j.usage);
    return j.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  };
  const talk = async (p: (typeof PEOPLE)[number]) => {
    let now = at(DAY, '18:00'), spent = 0, turns = 0, secs = 0; const lines = [`== ${p.id}: ${p.who}`], seen: string[] = [], asked: Topic[] = [], waits: number[] = [];
    const settings = { id: 'settings', kind: 'settings', language: p.lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as unknown as NewRecord;
    const { e, chat, cause, trail } = await appOf({ name: `first.${p.id}`, lang: p.lang, records: [settings], now: () => now, phone: false, key });
    const w = CHAT_WORDS[p.lang];
    const show = (m: Msg, how = '') => {
      const a = m.a, q = chat.picks(m.id), buttons = [...(a?.offer && !a.offer.applied ? ['Add it'] : []), ...(q?.picks ?? []), ...(q ? [w.skipIt] : []), ...(q?.start ? [w.justStart] : [])];
      if (a?.ask && a.ask in QUESTIONS) asked.push(a.ask as Topic);
      lines.push(`COACH${how}${a?.ask ? ` {${a.ask}}` : ''}: ${cardText(m)}`, ...(a?.did.length ? [`   did: ${a.did.map((d) => d.label).join(' | ')}`] : []), ...(a?.offer ? [`   button: ${a.offer.label}`] : []), ...(a?.open ? [`   opens: ${a.open}`] : []));
      seen.push(`COACH: ${cardText(m)}${a?.did.length ? `\n(it did: ${a.did.map((d) => d.label).join(', ')})` : ''}${buttons.length ? `\n(buttons${q?.many ? ', more than one can be tapped' : ''}: ${buttons.map((b) => `[${b}]`).join(' ')})` : ''}`);
      secs += cardText(m).split(/\s+/).length / 4;
    };
    for (const n of [0, 1, 2]) {
      const day = addDays(DAY, n); if (n) { now = at(day, '17:00'); lines.push(`-- ${n === 1 ? 'the next day' : 'the day after'}`); seen.push(`(It is ${day} now, you open the app again.)`); }
      const first = await chat.checkInOnOpen(); if (first) show(first, ' (by itself)');
      for (let i = 0; i < (n ? 2 : 32); i++) {
        if (usd >= cap) { lines.push('STOPPED AT THE CAP'); return void out.set(p.id, lines.join('\n')); }
        const said = await play(p.who, p.lang, day, seen); lines.push(`ME: ${said}`); seen.push(`YOU: ${said}`);
        if (/^\[leave\]/iu.test(said)) break;
        if (/^\[add it\]/iu.test(said)) {
          const m = [...chat.msgs].reverse().find((x) => x.a?.offer && !x.a.offer.applied), last = chat.msgs.at(-1); secs += 2;
          const done = !!m && await chat.apply(m.id); lines.push(`   (taps the button: ${done ? 'done' : 'nothing happened'})`); seen.push(`(${done ? 'It is in.' : 'Nothing happened.'})`);
          if (chat.msgs.at(-1) !== last) show(chat.msgs.at(-1)!, ' (by itself)');
          continue;
        }
        const tap = /^\[(.+)\]$/su.exec(said)?.[1], text = tap ?? said; secs += tap ? 3 : 2 + text.split(/\s+/).length / 1.8; now += 20_000;
        chat.mine(text); const t0 = Date.now(), r = await chat.answer(text), took = (Date.now() - t0) / 1000, way = trail(); turns++; secs += took; waits.push(took);
        if (!r.ok) { lines.push(`   FAILED: ${r.error} [${r.cause?.slice(0, 300) ?? cause()}]`); seen.push(`(${r.error})`); continue; }
        const a = r.msg.a!; usd += a.usd; spent += a.usd;
        show(r.msg, ` [${a.tier}, ${took.toFixed(1)} s${a.retried ? ', ASKED TWICE' : ''}${a.slips.length ? `, slips: ${a.slips.join(' ')}` : ''}]`);
        if (took > 12 || a.retried || process.env.TRAIL) lines.push(...way.map((x) => `   · ${x}`));
      }
      if (!n) lines.push(`   (day one: ${turns} answers, about ${(secs / 60).toFixed(1)} minutes, $${spent.toFixed(3)}, asked ${asked.join(' ')})`);
    }
    const rs = e.allRecords().filter((r) => !r.deleted), s = e.get<'settings'>('settings')!, twice = [...new Set(asked.filter((t, i) => asked.indexOf(t) !== i))];
    lines.push('SAVED', `   name ${s.name ?? '-'}, targets ${JSON.stringify(s.targets)}, body ${JSON.stringify(s.body ?? {})}, reminder ${s.trainAt ?? '-'}, speaks first ${s.coachFirst ?? 'on'}, quiet ${rs.flatMap((r) => (r.kind === 'coachItem' && r.quietTopic ? [r.quietTopic] : [])).join(' ') || '-'}`,
      `   week: ${weekPlan(rs, addDays(DAY, 5), addDays(DAY, 5), 7).map((d) => `${d.day.slice(8)} ${d.items.map((i) => i.routine?.name ?? i.sport).join(' + ') || '-'}`).join(', ')}`,
      ...rs.flatMap((r) => (r.kind === 'routine' && !r.oneOff ? [`   ${r.name}: ${r.items.map((i) => `${i.exerciseId} ${i.workingSets ?? '?'}x${i.repMin ?? '?'}-${i.repMax ?? '?'}`).join(', ')}`] : [])),
      ...rs.flatMap((r) => (r.kind === 'memory' ? [`   ${r.topic}: ${r.text}${r.validFrom || r.validUntil ? ` (${r.validFrom ?? ''} to ${r.validUntil ?? ''})` : ''}`] : [])),
      `   asked in all: ${asked.length}${twice.length ? `, TWICE: ${twice.join(' ')}` : ''}; never asked: ${(Object.keys(QUESTIONS) as Topic[]).filter((t) => !asked.includes(t)).join(' ') || '-'}; slowest ${Math.max(0, ...waits).toFixed(1)} s, usual ${[...waits].sort((a, b) => a - b)[Math.floor(waits.length / 2)]?.toFixed(1)} s; $${spent.toFixed(3)}`);
    out.set(p.id, lines.join('\n'));
  };
  await Promise.all(people.map((p) => talk(p).catch((x) => out.set(p.id, `== ${p.id}: CRASH ${String((x as Error)?.stack ?? x).slice(0, 600)}`))));
  const text = `${people.map((p) => out.get(p.id)).join('\n\n')}\n\n$${usd.toFixed(3)} in all`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
