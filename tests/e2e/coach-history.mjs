import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function coachHistory(browser, url, useLocks = true) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const clean = await browser.newContext({ serviceWorkers: 'block' });
  try {
    if (!useLocks) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'locks', { value: undefined }); });
    await ctx.addInitScript(() => {
      localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-0123456789abcdefghijkl'));
      localStorage.setItem('a2:lang', 'en');
    });
    const first = await ctx.newPage(), second = await ctx.newPage();
    await Promise.all([first.goto(url), second.goto(url)]);
    const post = async (p, value) => { await p.fill('#say', value); await p.click('#go'); };
    await Promise.all([post(first, 'Log 250 ml water.'), post(second, 'Log 500 ml water.')]);
    await Promise.all([first.locator('.did').filter({ hasText: '250 ml' }).waitFor(), second.locator('.did').filter({ hasText: '500 ml' }).waitFor()]);
    await first.reload();
    await first.waitForFunction(() => document.querySelectorAll('[data-undo]').length === 2);
    assert.deepEqual((await first.locator('.did').allTextContents()).sort(), ['logged 250 ml water', 'logged 500 ml water']);
    const undoWater = (page, amount) => page.locator('.msg.co').filter({ has: page.locator('.did').filter({ hasText: amount }) }).locator('[data-undo]').first();
    const id = await undoWater(first, '250 ml').getAttribute('data-undo');
    const debug = await ctx.newPage();
    const debugUrl = new URL('/engine/index.html', url).href;
    await debug.goto(debugUrl);
    const download = debug.waitForEvent('download');
    await debug.click('#export');
    const backup = await readFile(await (await download).path());
    const artifact = JSON.parse(backup.toString());
    assert(artifact.actions.some(a => a.id === id));
    const dest = await clean.newPage(); await dest.goto(debugUrl);
    await dest.setInputFiles('#restoreFile', { name: 'transfer.json', mimeType: 'application/json', buffer: backup });
    await dest.click('[data-r="merge"]');
    await dest.locator('#fail').filter({ hasText: 'Restored (merge)' }).waitFor();
    await dest.goto(url);
    const undo = dest.locator('[data-undo="' + id + '"]');
    await undo.waitFor(); await undo.click();
    await dest.waitForFunction(() => document.querySelectorAll('.did.undone').length === 1);
    const amounts = await dest.evaluate(async () => {
      const open = indexedDB.open('a2.data');
      const db = await new Promise(resolve => {open.onsuccess = () => resolve(open.result);});
      const query = db.transaction('records').objectStore('records').getAll();
      const records = await new Promise(resolve => {query.onsuccess = () => resolve(query.result);});
      db.close(); return records.filter(r=>r.kind === 'water' && !r.deleted).map(r=>r.ml);
    });
    assert.deepEqual(amounts, [500]);

    let called;
    const pending = new Promise(resolve => { called = resolve; });
    await ctx.route('https://api.anthropic.com/**', (route) => { called(route); });
    await post(second, 'Do you remember Orchard Green?');
    const route = await pending;
    await first.click('#menuB'); await first.click('#newB');
    await first.waitForFunction(() => !document.querySelector('[data-undo]'));
    await route.abort().catch(() => undefined);
    await second.reload();
    await second.waitForSelector('[data-start]');
    assert.equal(await second.locator('[data-undo]').count(), 0);
    assert(!(await second.locator('body').innerText()).includes('Orchard Green'));

    await second.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'a2:coach.msgs') throw new DOMException('Full', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    await post(second, 'Log 750 ml water.');
    await second.locator('#chatStorageNotice').waitFor();
    await second.locator('.did').filter({ hasText: '750 ml' }).waitFor();
    assert(!(await second.evaluate(() => localStorage.getItem('a2:coach.msgs') ?? '')).includes('750'));
    assert.equal(await second.locator('[data-undo]').count(), 1);
    const quotaReceipt = await second.locator('[data-undo]').getAttribute('data-undo');
    await second.reload();
    await post(second, 'Retry my 750 ml water log');
    await second.locator('[data-undo="' + quotaReceipt + '"]').waitFor();
  } finally { await clean.close(); await ctx.close(); }
}
