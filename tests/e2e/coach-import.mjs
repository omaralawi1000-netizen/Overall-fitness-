// Exercise file-only consent and a named device refresh through the same page used by athletes.
import assert from 'node:assert/strict';

export async function coachImportSources(browser, url) {
  const account = (name, note, steps = 740) => ({
    settings: { name, goals: { protein: 140 } }, steps: [{ date: '2026-11-02', count: steps }],
    memory: [{ id: 'm-' + name, text: note, kind: 'schedule', at: Date.now() }],
  });
  const a = account('Alex', 'I train at Falcon Rink.');
  const b = account('Robin', 'I train at Opal Park.');
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(seed => {
      if (!localStorage.getItem('aven.v1')) localStorage.setItem('aven.v1', JSON.stringify(seed));
      localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-dummy-only-for-local-ui-000000000'));
      localStorage.setItem('a2:lang', 'en');
    }, b);
    let request = '';
    await ctx.route('https://api.anthropic.com/**', route => {
      request = route.request().postData();
      return route.fulfill({ json: { stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 },
        content: [{ type: 'text', text: JSON.stringify({ say: 'Try a walk.', actions: [], sources: [], show: 'none' }) }] } });
    });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.click('#menuB');
    await page.locator('#fileI').setInputFiles({ name: 'alex.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'aven', v: 1, data: a })) });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('a2:coach.aven')) === 'file');
    await page.reload();
    await page.locator('#log .msg').first().waitFor();
    await page.fill('#say', 'What should I do today?');
    await page.click('#go');
    await page.waitForFunction(() => !document.querySelector('#go').disabled);
    assert.ok(request.includes('Falcon Rink'));
    assert.ok(!request.includes('Opal Park'));

    await page.click('#menuB');
    await page.click('#impB');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.aven'))), 'file');
    await page.evaluate(source => localStorage.setItem('aven.v1', JSON.stringify(source)), a);
    await page.click('#impB');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('a2:coach.aven')) === 'device:alex');
    await page.evaluate(source => localStorage.setItem('aven.v1', JSON.stringify(source)),
      { ...a, steps: [{ date: '2026-11-02', count: 8340 }], settings: { name: 'Alex', goals: { protein: 175 } }, memory: [] });
    await page.reload();
    await page.waitForFunction(async () => {
      const conn = indexedDB.open('a2.data');
      const db = await new Promise(resolve => { conn.onsuccess = () => resolve(conn.result); });
      const read = db.transaction('records').objectStore('records').getAll();
      const rows = await new Promise(resolve => { read.onsuccess = () => resolve(read.result); });
      db.close();
      return rows.some(r => r.kind === 'healthDay' && r.steps === 8340) && rows.some(r => r.kind === 'settings' && r.targets.protein === 175) &&
        rows.some(r => r.kind === 'memory' && r.deleted) && !rows.some(r => r.kind === 'memory' && !r.deleted);
    });
    await page.click('#menuB');
    await page.click('#pauseImport');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.aven'))), 'manual');
    await page.evaluate(async source => {
      localStorage.setItem('aven.v1', JSON.stringify(source));
      const conn = indexedDB.open('a2.data');
      const db = await new Promise(resolve => { conn.onsuccess = () => resolve(conn.result); });
      const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put(99, 'schema');
      await new Promise(resolve => { tx.oncomplete = resolve; }); db.close();
    }, { ...a, water: [{ id: 'readonly', date: '2026-11-02', at: Date.now(), ml: 200 }] });
    await page.click('#impB');
    await page.getByText('This data was saved by a newer Aven 2. Update the app first.', { exact: true }).last().waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.aven'))), 'manual');
  } finally { await ctx.close(); }
}
