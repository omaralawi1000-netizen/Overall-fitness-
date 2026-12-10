import assert from 'node:assert/strict';

/** Read a legacy Window log by opening Coach first. Both open screens must then see each save and its Undo. */
export async function sharedWeightHistory(browser, url) {
  const ctx = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/Copenhagen', viewport: { width: 430, height: 932 } });
  try {
    await ctx.addInitScript(() => {
      if (localStorage.getItem('seeded-weight')) return;
      localStorage.setItem('seeded-weight', '1');
      localStorage.setItem('a2:weights', JSON.stringify([{ d: '2026-12-01', kg: 80.2 }, { d: '2026-12-02', kg: 80.4 }]));
      localStorage.setItem('a2:lang', 'en');
      localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-0123456789abcdefghijkl'));
      localStorage.setItem('a2:coach.aven', JSON.stringify('no'));
    });
    const coach = await ctx.newPage();
    await coach.clock.setFixedTime(new Date('2026-12-02T10:00:00Z'));
    const requests = [];
    await ctx.route('https://api.anthropic.com/**', async route => {
      requests.push(JSON.stringify(route.request().postDataJSON().system));
      const answer = { say: 'Your latest scale reading is available.', actions: [], show: 'none', sources: [] };
      return route.fulfill({ json: { stop_reason: 'end_turn', usage: { input_tokens: 40, output_tokens: 15 }, content: [{ type: 'text', text: JSON.stringify(answer) }] } });
    });
    await coach.goto(url);
    await coach.waitForSelector('[data-start]');
    const send = async text => { await coach.fill('#say', text); await coach.click('#go'); };
    const checkFacts = async (text, kg) => {
      const request = coach.waitForResponse(r => r.url().startsWith('https://api.anthropic.com/'));
      await send(text);
      await request;
      await coach.waitForFunction(() => !document.querySelector('#go').disabled);
      assert.ok(requests.at(-1)?.includes('weight.latest: ' + kg + ' kg'));
    };
    await checkFacts('What was my last recorded scale reading?', 80.4);
    assert.equal(await coach.evaluate(() => localStorage.getItem('a2:weights')), null);
    const win = await ctx.newPage();
    await win.clock.setFixedTime(new Date('2026-12-02T10:01:00Z'));
    await win.goto(new URL('index.html?nosw&nostage', url).href);
    await win.waitForFunction(() => window.__ready && window.__saver);
    await win.evaluate(() => window.__aven.show('health'));
    const checkWindow = kg => win.waitForFunction(value => document.querySelectorAll('#pager .hpan .num')[1]?.textContent?.includes(value), kg);
    await checkWindow('80.4');
    await send('Log 80.6 kg bodyweight.');
    const receipt = coach.locator('.did').filter({ hasText: '80.6 kg' });
    await receipt.waitFor();
    await checkWindow('80.6');
    await win.evaluate(() => document.getElementById('wLog').click());
    await win.fill('#wtV', '80.8');
    await win.click('#wtSave');
    await checkWindow('80.8');
    await coach.clock.setFixedTime(new Date('2026-12-02T10:02:00Z'));
    await checkFacts('Which is my most recent scale reading now?', 80.8);
    await win.locator('#toastU').click();
    await checkWindow('80.6');
    await coach.locator('[data-undo]').click();
    await checkWindow('80.4');
    assert.deepEqual(await win.evaluate(() => window.__saver.engine.all('bodyweight').map(w => w.kg).sort()), [80.2, 80.4]);
    await checkFacts('What is my most recent recorded weight now?', 80.4);
  } finally { await ctx.close(); }
}
