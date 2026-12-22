import { describe, expect, it, vi } from 'vitest';
import { apply, check, savedReceipt } from '../../src/coach/actions';
import { finishTurn, readReply, type ModelReply } from '../../src/coach/coach';
import { more, newTalk, send } from '../../src/coach/send';
import { buildFacts } from '../../src/coach/facts';
import { records } from '../../exam/v2/people';
import { fresh, TZ } from '../engine/helpers';

async function setup() {
  const f = await fresh();
  const data = records({ id: 'athlete', lang: 'en', targets: { protein: 150, kcal: 2400 }, plan: { weekly: { 2: 'Pull', 4: 'Pull', 6: 'Legs' } } });
  await f.e.commit({ type: 'seed', label: 'seed', ops: data.map(record => ({ op: 'create', record })) });
  return f;
}
type Fixture = Awaited<ReturnType<typeof fresh>>;
const options = (f: Fixture) => ({ now: f.c.now(), tz: TZ, lang: 'en' as const });
const target = (key: 'kcal' | 'protein', value: number) => ({ how: 'do', name: 'set_target', key, value } as const);
async function run(f: Fixture, text: string, actions: ModelReply['actions'], talk = newTalk(), say = 'Okay.') {
  const response = await send(f.e, talk, text, { ...options(f), ask: async () => ({ reply: { say, actions }, usd: 0, ms: 0 }) });
  if (!response.ok) throw Error(response.error);
  return response.answer;
}
const parse = (say: string, actions: unknown[]) => {
  const r = readReply({ say, actions }); if ('error' in r) throw Error(r.error); return r.reply;
};
describe('writes match the request and its original state', () => {
  it('reads the saved target, rejects incorrect values, and changes only the named target', async () => {
    const f = await setup();
    const read = await run(f, "What's my protein target set to?", [target('protein', 180)]);
    expect(read.shown.text).toBe('Your protein target is 150 g.');
    for (const [text, action] of [
      ['Set protein to 180 g.', target('protein', 155)], ['Set protein to 185 g.', target('kcal', 1400)],
      ["Set my protein to 180, not 150.", target('protein', 150)],
    ] as const) expect((await run(f, text, [action])).shown.did).toHaveLength(0);
    const ok = await run(f, 'Set protein to 185 g.', [target('protein',185)], newTalk(), 'I set your protein to 200 g.');
    expect(ok.shown.text).toContain('185 g'); expect(ok.shown.text).not.toContain('200');
    expect(f.e.all('settings')[0].targets).toEqual({ protein: 185, kcal: 2400 });
  });
  it.each([
    ['en', 'Set my protein target to 185 g.', 'Your protein target is now', 'Your protein target is'],
    ['da', 'Sæt mit proteinmål til 185 g.', 'Dit proteinmål er nu', 'Dit proteinmål er'],
  ] as const)('grounds %s passive target changes in the verified action and current facts', async (lang, request, changed, statement) => {
    const f = await setup();
    const render = (personText:string, say:string, actions:ModelReply['actions']) => finishTurn(f.e,{say,actions},{
      ...options(f),lang,personText,untrusted:false,sheet:buildFacts(f.e.allRecords(),options(f)),
    });
    const readOnly = await render(lang === 'da' ? 'Hvordan går det?' : 'How am I doing?', statement + ' 150 g.',[]);
    expect(readOnly.text).toBe(statement + ' 150 g.');
    const imaginary = await render(request, changed + ' 185 g.', []);
    expect(imaginary.text).not.toContain('185'); expect(imaginary.text).toContain('150 g'); expect(imaginary.did).toEqual([]);
    const wrong = await render(request, changed + ' 220 g.', [target('protein',185)]);
    expect(wrong.text).not.toContain('220'); expect(wrong.text.match(/185 g/g)).toHaveLength(1);
    expect(wrong.did).toHaveLength(1); expect(f.e.all('settings')[0].targets.protein).toBe(185);
    const wrongUnit = await render('How am I doing?', statement + ' 185 kcal.',[]);
    expect(wrongUnit.text).not.toContain('185 kcal'); expect(wrongUnit.text).toContain('185 g');
  });
  it('keeps concurrent target writes, receipts and independent Undo across tabs', async () => {
    const a = await setup(), b = await fresh({ idb: a.idb, name: a.name, c: a.c });
    const [protein, kcal] = await Promise.all([run(a, 'Set protein to 175 g.', [target('protein', 175)]), run(b, 'Set calories to 2600.', [target('kcal',2600)])]);
    await a.e.reload();
    expect(a.e.all('settings')[0].targets).toEqual({ protein: 175, kcal: 2600 });
    for (const x of [protein,kcal]) expect(await savedReceipt(a.e, x.shown.did[0].actionId)).toHaveProperty('did');
    expect((await a.e.undo(protein.shown.did[0].actionId)).status).toBe('saved');
    expect(a.e.all('settings')[0].targets).toEqual({ protein: 150, kcal: 2600 });
  });
  it('retains independently set first targets when two tabs start with no settings', async () => {
    const a = await fresh(), b = await fresh({idb:a.idb,name:a.name,c:a.c});
    const [protein,kcal] = await Promise.all([run(a,'Set protein to 160 g.',[target('protein',160)]),run(b,'Set calories to 2100.',[target('kcal',2100)])]);
    await a.e.reload();
    expect(a.e.all('settings')[0].targets).toEqual({protein:160,kcal:2100});
    for (const x of [protein,kcal]) expect(await savedReceipt(a.e,x.shown.did[0].actionId)).toHaveProperty('did');
    expect((await a.e.undo(protein.shown.did[0].actionId)).status).toBe('saved');
    expect(a.e.all('settings')[0].targets).toEqual({kcal:2100});
  });
  it('reads the measured water clause without using an unrelated number in the question', async () => {
    const f = await setup();
    const text = 'Log 500 ml water and tell me if 750 ml is okay later.';
    await run(f,text,[{how:'do',name:'log_water',ml:750}]); expect(f.e.all('water')).toHaveLength(0);
    await run(f,text,[{how:'do',name:'log_water',ml:500}]); expect(f.e.all('water')[0].ml).toBe(500);
  });
  it('binds amounts and foods, keeps yesterday and preserves an offer applied the next day', async () => {
    const f = await setup();
    const food = { how: 'do', name:'log_food', food:'eggs', amount:2, unit:'piece', kcal:140, protein:12 } as const;
    for (const bad of [{ ...food, amount: 3 }, { ...food, food:'pears' }]) expect((await run(f, 'I ate 2 eggs yesterday, straight from the pan.', [bad])).shown.did).toHaveLength(0);
    expect((await run(f, 'I ate 2 eggs yesterday, straight from the pan.', [food])).shown.did).toHaveLength(1);
    const answer = await run(f, 'Could a banana work before training?', [{ ...food, how:'offer', food:'banana', amount:1 }]);
    const offer = answer.shown.offers[0]; f.c.tick(86400e3);
    const c = check(offer.proposal,'command',{...options(f),records:f.e.allRecords()}); if (!c.ok) throw Error(c.reason);
    expect(await apply(f.e,c,offer.id,options(f),offer)).toHaveProperty('did');
    expect(f.e.all('food').map(x => [x.name,x.day]).sort()).toEqual([['banana','2026-11-02'],['eggs','2026-11-01']]);
  });
  it('halves only the uniquely named logged lunch and scales its saved nutrients', async () => {
    const f = await fresh();
    const food = (id: string, name: string, amount: number) => ({
      id, kind: 'food' as const, day: '2026-11-02', meal: 'lunch', name, estimated: false, dataSource: 'reference' as const,
      portion: { amount, unit: 'g' as const }, grams: amount, nutrients: { kcal: 300, protein: 12 },
    });
    await f.e.commit({ type:'seed', label:'lunch', ops:[{op:'create',record:food('yog0','yoghurt',120)}, {op:'create',record:food('oats','oats',200)}] });
    const text = 'Fix my lunch yoghurt. I ate half what I logged.';
    const correct = (id:string,amount:number) => parse('Fixed your lunch yoghurt from 120 g to 60 g.',[{how:'do',name:'fix_food',foodId:id,amount}]);
    for (const wrong of [correct('oats',100), correct('yog0',90)]) {
      const shown = (await run(f,text,wrong.actions,newTalk(),wrong.say)).shown;
      expect(shown.did).toHaveLength(0); expect(shown.text).not.toContain('Fixed your lunch yoghurt');
    }
    const reply = correct('yog0',60);
    for (const uncertain of ['Fix my lunch yoghurt. Maybe I ate half what I logged.', 'Fix my lunch yoghurt. Should I halve it?', 'Fix my lunch yoghurt. I ate half what I logged yesterday.']) {
      const response = await run(f,uncertain,reply.actions,newTalk(),reply.say);
      expect(response.shown.did).toHaveLength(0);
      expect(f.e.get<'food'>('yog0')!.portion.amount).toBe(120);
    }
    const shown = (await run(f,text,reply.actions,newTalk(),reply.say)).shown;
    expect(shown.did).toHaveLength(1);
    expect(f.e.get<'food'>('yog0')).toMatchObject({ portion:{amount:60,unit:'g'},grams:60,nutrients:{kcal:150,protein:6} });
    expect(f.e.get<'food'>('oats')!.grams).toBe(200);
    await f.e.undo(shown.did[0].actionId);
    await f.e.commit({type:'seed',label:'second lunch',ops:[{op:'create',record:food('yog1','yoghurt',180)}]});
    const unclear = (await run(f,text,reply.actions,newTalk(),reply.say)).shown;
    expect(unclear.did).toEqual([]); expect(unclear.offers).toEqual([]); expect(unclear.text).toMatch(/which.*entry/i);
    expect(f.e.all('food').map(r => r.grams).sort()).toEqual([120,180,200]);
  });
  it('logs the specified share of a named recipe and declines different foods or portions', async () => {
    const f = await fresh(), text = 'Log one of four portions from my stew: 400 g canned lentils, 400 g tomatoes, 200 g carrots.';
    const log = (food: string, amount: number) => parse('Logged one quarter of your lentil, tomato and carrot stew.', [{how:'do',name:'log_food',food,amount,unit:'portion',kcal:145,protein:9}]);
    const good = 'Homemade lentil, tomato and carrot stew';
    for (const bad of [log('Beef and lentil stew',1),log('Lentil soup',1),log(good,4)]) {
      const shown = (await run(f,text,bad.actions,newTalk(),bad.say)).shown;
      expect(shown.did).toEqual([]); expect(shown.text).not.toMatch(/^Logged/);
    }
    const guess = log('homemade stew', 1);
    const unsure = await run(f,'Log one bowl of my homemade stew. No idea of recipe or size.', guess.actions, newTalk(), guess.say);
    expect(unsure.shown.did).toEqual([]); expect(unsure.shown.offers).toEqual([]); expect(unsure.shown.text).toMatch(/how (?:large|much)/i);
    const reply = log(good,1);
    const answer = await run(f,text,reply.actions,newTalk(),reply.say);
    expect(answer.shown.did).toHaveLength(1);
    expect(f.e.all('food')).toHaveLength(1);
    expect(f.e.all('food')[0]).toMatchObject({name:'stew',portion:{amount:1,unit:'portion',label:'1 of 4 portions'},estimated:true,nutrients:{kcal:145,protein:9}});
    expect(answer.shown.did[0].label).toContain('1 of 4 portions');
    const foodId = f.e.all('food')[0].id;
    const revised = await run(f,'Actually, 2 portions of stew.',[{how:'do',name:'fix_food',foodId,amount:2}]);
    expect(revised.shown.did).toHaveLength(1);
    expect(f.e.get<'food'>(foodId)!.portion).toMatchObject({amount:2, unit:'portion', label:'2 of 4 portions'});
  });
  it('retains the household count from the requested portion after parsing a real provider response', async () => {
    const f = await setup(); const t = newTalk();
    await run(f,'I ate pasta yesterday.',[],t,'How much pasta did you have?');
    const reply = parse('Logged your pasta.', [{ how:'do', name:'log_food', food:'pasta', amount:150, unit:'g', kcal:235, protein:9 }]);
    await run(f,'Two handfuls.',reply.actions,t,reply.say);
    expect(f.e.all('food')[0]).toMatchObject({ name:'pasta', day:'2026-11-01', portion:{amount:2,unit:'portion',countWord:'handful'}, estimated:true });
  });
  it('rejects a six-week or permanent change while supporting a requested bounded pause', async () => {
    const f = await setup();
    const skip = { how:'do',name:'skip_sessions', from:'2026-11-02', to:'2026-12-10' } as const;
    for (const text of ['Skip just this Thursday’s Pull. Keep the rest of my plan.', 'Skip every Thursday from now on.']) {
      const shown = (await run(f,text,[skip])).shown;
      expect(shown.did).toEqual([]); expect(shown.offers).toEqual([]);
    }
    const ok = await run(f,"Please pause next week's sessions.",[{...skip,from:'2026-11-09',to:'2026-11-15'}]);
    expect(ok.shown.did).toHaveLength(1); expect(f.e.all('plan')[0].cleared).toEqual(['2026-11-10','2026-11-12','2026-11-14']);
  });
  it('two days joined by "and" skip those two days, never the session between them', async () => {
    const f = await setup();
    const plan = f.e.all('plan')[0];
    const pull = f.e.all('routine').find(r => r.name === 'Pull')!;
    await f.e.commit({ type:'seed',label:'schedule',ops:[{op:'update',id:plan.id,set:{weekly:{2:pull.id,3:pull.id,4:pull.id}}}] });
    const skip = parse('Skipped.', [{ how:'do', name:'skip_sessions', from:'2026-11-03', to:'2026-11-05', routine:'Pull' }]).actions;
    for (const text of ['Skip Pull on Tuesday and Thursday.', 'Spring Pull over tirsdag og torsdag.', 'Skip Pull Tuesday/Thursday to make room for recovery.', 'Aflys mine to Pull-pas tirsdag/torsdag.', 'Skip Pull Tuesday to Thursday, except the middle session.', 'Skip Pull from Tuesday through to Thursday, only 2 sessions.', 'Skip Pull from Tuesday to Thursday. Keep the middle session.', 'Skip only the next Pull session from Tuesday through Thursday.', 'Skip Pull from Tuesday through Thursday. Keep Wednesday.', 'Skip Pull from Tuesday through Thursday. Cancel the skip.', 'Aflys mine to Pull-pas fra tirsdag til torsdag.', 'Skip Pull this week. Tuesday and Thursday only.']) {
      expect((await run(f,text,skip)).shown.did, text).toHaveLength(0);
      expect(f.e.all('plan')[0].cleared ?? []).toEqual([]);
    }
    expect((await run(f,'Aflys Pull fra tirsdag til og med torsdag.',skip)).shown.did).toHaveLength(1);
    expect(f.e.all('plan')[0].cleared).toEqual(['2026-11-03','2026-11-04','2026-11-05']);
    await f.e.commit({ type:'seed',label:'again',ops:[{op:'update',id:plan.id,set:{overrides:[],cleared:[]}}] });
    expect((await run(f,'Skip Pull Tuesday to Thursday, please.',skip)).shown.did).toHaveLength(1);
    await f.e.commit({ type:'seed',label:'again',ops:[{op:'update',id:plan.id,set:{overrides:[],cleared:[]}}] });
    expect((await run(f,'Skip Pull from Tuesday through to Thursday.',skip)).shown.did).toHaveLength(1);
    await f.e.commit({ type:'seed',label:'again',ops:[{op:'update',id:plan.id,set:{overrides:[],cleared:[]}}] });
    expect((await run(f,'Could you skip Pull from Tuesday through Thursday?',skip)).shown.did).toHaveLength(1);
    await f.e.commit({ type:'seed',label:'reset',ops:[{op:'update',id:plan.id,set:{weekly:{2:pull.id,4:pull.id},overrides:[],cleared:[]}}] });
    expect((await run(f,'Skip Pull on Tuesday and Thursday.',skip)).shown.did).toHaveLength(1);
  });
  it('moves Thursday to its following Saturday and resolves a destination relative to the request date', async () => {
    const f = await setup();
    f.c.set(Date.parse('2026-11-06T12:00:00+01:00'));
    const plan = f.e.all('plan')[0];
    const pull = f.e.all('routine').find(r => r.name === 'Pull')!;
    await f.e.commit({ type:'seed',label:'schedule',ops:[{op:'update',id:plan.id,set:{weekly:{4:pull.id}}}] });
    const text = "I'm travelling. Move this Thursday's Pull to Saturday.";
    const move = (from:string,to:string) => parse('Moved it.', [{how:'do', name:'move_session', from, to}]).actions;
    expect((await run(f,text,move('2026-11-12','2026-11-07'))).shown.did).toHaveLength(0);
    expect((await run(f,text,move('2026-11-12','2026-11-14'))).shown.did).toHaveLength(1);
    await f.e.commit({ type:'seed',label:'change to Saturday',ops:[{op:'update',id:plan.id,set:{weekly:{6:pull.id},overrides:[],cleared:[]}}] });
    const relative = "Move tomorrow's Pull seven days from now.";
    expect((await run(f,relative,move('2026-11-07','2026-11-14'))).shown.did).toHaveLength(0);
    expect((await run(f,relative,move('2026-11-07','2026-11-13'))).shown.did).toHaveLength(1);
  });
  it('preserves the routine that was named before the provider returned', async () => {
    const f = await setup();
    const result = await send(f.e,newTalk(),'Could you move Thursday’s Pull to Friday, I’m busy.',{ ...options(f), ask: async() => {
      const plan = f.e.all('plan')[0]; const legs = f.e.all('routine').find(r => r.name === 'Legs')!;
      await f.e.commit({ type:'edit', label:'edit', ops:[{op:'update',id:plan.id,set:{ weekly:{...plan.weekly,4:legs.id} }}] });
      return { reply:{say:'I moved Pull to Friday.',actions:[{how:'do',name:'move_session',from:'2026-11-05',to:'2026-11-06'}]},usd:0,ms:0 };
    } });
    expect(result.ok && result.answer.shown.did).toEqual([]); expect(f.e.all('plan')[0].overrides).toEqual([]);
  });
  it('verifies a moved override even when the underlying day has the same routine', async () => {
    const f = await setup();
    const move = async (from:string,to:string,id:string) => {
      const c = check({name:'move_session',from,to},'command',{...options(f), records:f.e.allRecords()}); if (!c.ok) throw Error(c.reason);
      return apply(f.e,c,id,options(f));
    };
    expect(await move('2026-11-03','2026-11-05','one')).toHaveProperty('did');
    expect(await move('2026-11-05','2026-11-06','two')).toHaveProperty('did');
  });
  it('More declines a stale receipt and removes unsupported new changes', async () => {
    const f = await setup(), t = newTalk(), a = await run(f,'Set protein to 175 g.',[target('protein',175)],t);
    const ask = vi.fn(async () => ({reply:{say:"I've also raised your calories to 2900.",actions:[]},usd:0,ms:0}));
    const opts = { lang:'en' as const,current:{engine:f.e,now:f.c.now(),tz:TZ},ask };
    expect((await more(t,a,opts)).reply?.say).not.toContain('2900');
    const fact = 'Your protein target is 175 g. You can spread it across your meals.';
    const detail = await more(t,a,{...opts,ask:async () => ({reply:{say:fact, actions:[]},usd:0,ms:0})});
    expect(detail.reply?.say).toBe(fact);
    await f.e.undo(a.shown.did[0].actionId); ask.mockClear();
    expect((await more(t,a,opts)).error).toMatch(/undone/); expect(ask).not.toHaveBeenCalled();
  });
});
