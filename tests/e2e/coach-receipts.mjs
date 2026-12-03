// Exercise the real chat page and IndexedDB. Only the provider and the moment the transcript stops saving are controlled.
import assert from 'node:assert/strict';

export async function coachReceiptRecovery(browser, url) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(() => {
      localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-0123456789abcdefghijkl'));
      localStorage.setItem('a2:lang', 'en');
    });
    let calls = 0, interruptNetwork = true;
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      calls++;
      if (interruptNetwork) return route.abort();
      const last = route.request().postDataJSON().messages.at(-1).content;
      const offer = /offer me a drink/iu.test(last);
      const meal = /sandwich/iu.test(last);
      const action = meal ? { how: 'do', name: 'log_food', food: 'tuna sandwich', amount: 180, unit: 'g', kcal: 300, protein: 12 }
        : { how: offer ? 'offer' : 'do', name: 'log_water', ml: /250/u.test(last) ? 250 : 300 };
      const say = offer ? 'Log this drink?' : meal ? 'Logged the sandwich.' : 'Logged your water.';
      const answer = { say, actions: [action], show: 'none', sources: [] };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ stop_reason: 'end_turn', usage: { input_tokens: 80, output_tokens: 30 }, content: [{ type: 'text', text: JSON.stringify(answer) }] }) });
    });
    let page;
    const reopen = async () => {
      await page?.close();
      page = await ctx.newPage();
      await page.goto(url);
      await page.waitForSelector('.msg.co');
    };
    const send = async (text) => { await page.fill('#say', text); await page.click('#go'); };
    const liveCount = (kind) => page.evaluate(async (k) => {
      const open = indexedDB.open('a2.data');
      const db = await new Promise((resolve) => { open.onsuccess = () => resolve(open.result); });
      const read = db.transaction('records').objectStore('records').getAll();
      const records = await new Promise((resolve) => { read.onsuccess = () => resolve(read.result); });
      db.close();
      return records.filter((r) => r.kind === k && !r.deleted).length;
    }, kind);
    const interruptTranscript = () => page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'a2:coach.msgs' && JSON.parse(value).at(-1)?.a?.did?.length) return;
        return write.call(this, key, value);
      };
    });
    await reopen();
    await send('Log my 180 g tuna sandwich for lunch.');
    await page.waitForSelector('[data-retry]');
    assert.equal(await liveCount('food'), 0);
    await reopen();
    await page.waitForSelector('[data-retry]');
    interruptNetwork = false;
    await interruptTranscript();
    await page.click('[data-retry]');
    await page.waitForSelector('[data-undo]');
    const mealId = await page.locator('[data-undo]').getAttribute('data-undo');
    assert.equal(await liveCount('food'), 1);
    // The next thing the athlete does is start a workout on the ordinary app page.
    const workout = await ctx.newPage();
    await workout.goto(new URL('index.html?nosw', url).href);
    await workout.waitForFunction(() => window.__saver && window.__aven);
    await workout.evaluate(() => window.__aven.startWorkout());
    await workout.waitForFunction(() => window.__aven.W?.sessionId && !window.__saver.engine.busy());
    const sessionId = await workout.evaluate(() => window.__aven.W.sessionId);
    await reopen();
    await page.locator(`[data-undo="${mealId}"]`).waitFor();
    assert.equal(await liveCount('food'), 1);

    // Keep the user message, allow the engine and provider history to commit, interrupt only the final visible reply write.
    await interruptTranscript();
    await send('Log 250 ml water');
    const waterButton = page.locator('.msg.co').filter({ hasText: '250 ml' }).locator('[data-undo]').last();
    await waterButton.waitFor();
    const waterId = await waterButton.getAttribute('data-undo');
    assert.equal(await liveCount('water'), 1);
    const beforeRecovery = calls;
    await reopen();
    await page.locator(`[data-undo="${waterId}"]`).waitFor();
    assert.equal(calls, beforeRecovery);
    assert.equal(await page.locator('[data-retry]').count(), 0);
    assert.equal(await liveCount('water'), 1);
    await send('Retry my 250 ml water log');
    await page.waitForFunction((id) => document.activeElement?.dataset.undo === id, waterId);
    await send('Prøv min registrering af 0,25 l vand igen.');
    await page.waitForFunction((id) => document.activeElement?.dataset.undo === id, waterId);
    assert.equal(await liveCount('water'), 1);
    await send('Retry my 500 ml water log');
    await page.locator('#toast').filter({ hasText: 'verify the original' }).waitFor();
    assert.equal(await liveCount('water'), 1);
    assert.equal(calls, beforeRecovery);
    await page.locator(`[data-undo="${waterId}"]`).click();
    await page.waitForFunction((id) => !document.querySelector(`[data-undo="${id}"]`), waterId);
    assert.equal(await liveCount('water'), 0);
    assert.equal(await liveCount('food'), 1);
    // A genuinely new, identical measurement still writes a separate entry.
    await send('Log 250 ml water');
    const newWater = page.locator('.msg.co').last().locator('[data-undo]');
    await newWater.waitFor();
    const newWaterId = await newWater.getAttribute('data-undo');
    assert.notEqual(newWaterId, waterId);
    await newWater.click();
    await page.waitForFunction((id) => !document.querySelector(`[data-undo="${id}"]`), newWaterId);
    assert.equal(await liveCount('water'), 0);

    // A yes in words uses the same durable identity as tapping the original Apply button.
    await send('Offer me a drink.');
    await page.waitForSelector('[data-apply]');
    const offerId = await page.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.msgs')).at(-1).a.offer.id);
    await interruptTranscript();
    await send('Yes please');
    await page.locator(`[data-undo="${offerId}"]`).waitFor();
    await reopen();
    await page.locator(`[data-undo="${offerId}"]`).waitFor();
    assert.equal(await page.locator('[data-apply]').count(), 0);
    assert.equal(await liveCount('water'), 1);
    await page.locator(`[data-undo="${offerId}"]`).click();
    await page.waitForFunction((id) => !document.querySelector(`[data-undo="${id}"]`), offerId);
    assert.equal(await liveCount('water'), 0);
    assert.equal(await liveCount('food'), 1);
    assert.equal(await workout.evaluate(() => window.__aven.W.sessionId), sessionId);
    await page.locator(`[data-undo="${mealId}"]`).click();
    await page.waitForFunction((id) => !document.querySelector(`[data-undo="${id}"]`), mealId);
    assert.equal(await liveCount('food'), 0);
    assert.equal(await workout.evaluate((id) => window.__saver.engine.get(id).state, sessionId), 'active');

    // Two open copies of the interrupted chat may both retry the same request.
    interruptNetwork = true;
    await send('Log my 180 g tuna sandwich for lunch.');
    await page.waitForSelector('[data-retry]');
    const other = await ctx.newPage();
    await other.goto(url);
    await other.waitForSelector('[data-retry]');
    interruptNetwork = false;
    await Promise.all([page.click('[data-retry]'), other.click('[data-retry]')]);
    const receipts = await Promise.all([page, other].map(async (tab) => {
      const undo = tab.locator('.msg.co').last().locator('[data-undo]');
      await undo.waitFor();
      return undo.getAttribute('data-undo');
    }));
    assert.equal(receipts[0], receipts[1]);
    assert.equal(await liveCount('food'), 1);

    // Suspend the original local request while it is checking the action journal, before any water can be written.
    await page.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function(key) {
        if (this.name === 'actions' && String(key).includes('.action.')) {
          window.interruptedWater = true;
          return new EventTarget();
        }
        return get.call(this, key);
      };
    });
    await send('Log 375 ml water');
    await page.waitForFunction(() => window.interruptedWater);
    const interruptedId = await page.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.msgs')).at(-1).id);
    await reopen();
    await page.waitForSelector('[data-retry]');
    assert.equal(await liveCount('water'), 0);
    await send('Retry my 375 ml water log');
    const retryWaterId = interruptedId + '.action.0';
    await page.locator(`[data-undo="${retryWaterId}"]`).waitFor();
    assert.equal(await liveCount('water'), 1);
    await send('Retry my 375 ml water log');
    await page.waitForFunction((id) => document.activeElement?.dataset.undo === id, retryWaterId);
    assert.equal(await liveCount('water'), 1);
  } finally { await ctx.close(); }
}
