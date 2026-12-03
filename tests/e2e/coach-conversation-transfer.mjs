import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function conversationTransfer(browser, url) {
  const src = await browser.newContext({ serviceWorkers: 'block' }), dest = await browser.newContext({ serviceWorkers: 'block' });
  try {
    let forgetId;
    const calls = new Map();
    for (const ctx of [src, dest]) {
      calls.set(ctx, []);
      await ctx.addInitScript(() => {
        localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-private-0123456789abcdefgh'));
        localStorage.setItem('a2:lang', 'en');
      });
      await ctx.route('https://api.anthropic.com/**', route => {
        const req = route.request().postDataJSON(); calls.get(ctx).push(req);
        const text = req.messages.at(-1).content;
        const actions = text.includes('Remember I train at Amber Atrium') ? [{ how: 'do', name: 'remember', topic: 'life', text: 'Trains at Amber Atrium' }]
          : text.includes('Forget my Amber Atrium note') ? [{ how: 'do', name: 'forget', memoryId: forgetId }] : [];
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ stop_reason: 'end_turn', usage: { input_tokens: 40, output_tokens: 8 },
          content: [{ type: 'text', text: JSON.stringify({ say: 'A short walk can help.', actions, show: 'none', sources: [] }) }] }) });
      });
    }
    const a = await src.newPage(), b = await dest.newPage();
    await Promise.all([a.goto(url), b.goto(url)]);
    const post = async (p, value) => {
      const received = p.waitForResponse(r => r.url().includes('api.anthropic.com'));
      await p.fill('#say', value); await p.click('#go'); await received;
      await p.waitForFunction(() => !document.querySelector('.wait') && !document.querySelector('#go').disabled);
    };
    await post(a, 'I train at Amber Atrium. How should I warm up?');
    await post(a, 'Do not save this. I will visit Indigo Studio. What stretches are gentle?');
    await post(a, "I'm borrowing a friend's phone. What can I do at Violet Lodge?");
    await post(a, "I'm the owner again. Any salad ideas?");
    await a.click('#menuB');
    const dl = a.waitForEvent('download'); await a.click('#exportChat');
    const buffer = await readFile(await (await dl).path());
    const file = JSON.parse(buffer.toString());
    assert.equal(file.format, 'aven-coach-conversation'); assert(file.messages.some(r => r.text.includes('Amber Atrium')));
    assert(!/Indigo Studio|Violet Lodge|sk-ant|actionId|feedback|facts/u.test(buffer.toString()));
    assert(file.messages.every(r => Object.keys(r).sort().join() === 'at,id,speaker,text'));

    await post(b, 'I walk at Cedar Club. How can I pace it?');
    await b.click('#menuB');
    const before = calls.get(dest).length;
    const importFile = () => b.setInputFiles('#chatFile', { name: 'conversation.json', mimeType: 'application/json', buffer });
    await importFile(); await b.locator('#chatArchive').waitFor();
    await b.click('#archiveTitle'); await b.locator('#archiveLines p').filter({ hasText: 'Amber Atrium' }).waitFor();
    await importFile(); await b.waitForFunction(n => document.querySelectorAll('#archiveLines p').length === n, file.messages.length);
    assert.equal(await b.locator('#archiveLines button').count(), 0);
    assert.equal(calls.get(dest).length, before);
    await b.click('#sheetClose'); await post(b, 'What else can I try?');
    const actual = JSON.stringify(calls.get(dest).at(-1));
    assert(actual.includes('Cedar Club')); assert(!actual.includes('Amber Atrium'));
    await post(b, 'Remember I train at Amber Atrium.');
    forgetId = await b.evaluate(async () => {
      const open = indexedDB.open('a2.data');
      const db = await new Promise(resolve => {open.onsuccess = () => resolve(open.result);});
      const q = db.transaction('records').objectStore('records').getAll();
      const rows = await new Promise(resolve => {q.onsuccess = () => resolve(q.result);});
      db.close(); return rows.find(r => r.kind === 'memory' && !r.deleted).id;
    });
    await post(b, 'Forget my Amber Atrium note.');
    await b.waitForFunction(() => !localStorage.getItem('a2:coach.archive'));
    await b.click('#menuB'); await importFile();
    await b.locator('#toast').filter({ hasText: 'consent history differs' }).waitFor();
    assert.equal(await b.locator('#chatArchive').isVisible(), false);
    await b.evaluate(() => {
      const withheld = "Don't save this in chat history. I have an appointment at Indigo Studio.";
      const talk = { convo: [{ role: 'person', text: withheld }, { role: 'coach', text: 'A gentle walk.' }], pending: [], lastDid: [], history: [], untrusted: false };
      const a = { said: withheld, earlier: [], facts: '', did: [], slips: [], retried: false, fellBack: false, tier: 'quick', model: 'old', usd: 0, ms: 1 };
      localStorage.setItem('a2:coach.talk', JSON.stringify(talk));
      localStorage.setItem('a2:coach.msgs', JSON.stringify([{ id: 'm.old', role: 'me', at: 1, text: withheld }, { id: 'c.old', role: 'co', at: 2, text: 'A gentle walk.', a }, { id: 'm.keep', role: 'me', at: 3, text: 'I like carrots.' }]));
      localStorage.setItem('a2:coach.feedback', JSON.stringify([{ id: 'c.old', said: withheld, earlier: [] }]));
    });
    await b.reload();
    await b.waitForFunction(() => !['a2:coach.talk','a2:coach.msgs','a2:coach.feedback'].some(key => localStorage.getItem(key)?.includes('Indigo Studio')));
    assert((await b.locator('body').innerText()).includes('I like carrots.'));
    await post(b, 'How should I warm up today?');
    assert(!JSON.stringify(calls.get(dest).at(-1)).includes('Indigo Studio'));
  } finally { await src.close(); await dest.close(); }
}
