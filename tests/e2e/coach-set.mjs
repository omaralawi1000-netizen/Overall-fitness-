import assert from 'node:assert/strict';

/** Dictate using the device keyboard in Window, continue in Coach without an API key, then verify both tabs. */
export async function windowSetLog(browser, url) {
  const ctx = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/Copenhagen', viewport: { width: 430, height: 932 } });
  try {
    await ctx.addInitScript(() => localStorage.setItem('a2:coach.aven', JSON.stringify('no')));
    const win = await ctx.newPage();
    await win.clock.setFixedTime(new Date('2026-12-02T12:05:00Z'));
    const windowUrl = new URL('index.html?nosw&nostage', url).href;
    await win.goto(windowUrl);
    await win.waitForFunction(() => window.__ready && window.__saver);
    await win.click('#cta'); await win.waitForFunction(() => __saver.id && !__saver.engine.busy());
    const setId = await win.evaluate(() => __aven.W.ex[__aven.W.e].setIds[__aven.W.s]);
    const monitor = await ctx.newPage();
    await monitor.clock.setFixedTime(new Date('2026-12-02T12:05:00Z'));
    await monitor.goto(windowUrl);
    await monitor.waitForFunction(() => window.__ready && window.__aven?.W);
    await win.click('#minB'); await win.click('#askB'); await win.fill('#askI', '80 kg 7 reps'); await win.click('#askGo');
    await win.waitForSelector('.msg [data-undo]');
    const done = () => monitor.evaluate(id => __saver.engine.get(id).done, setId);
    await monitor.waitForFunction(id => __saver.engine.get(id).done?.reps === 7 && __aven.W.done[0][0]?.[1] === 7, setId);
    const first = await done();
    assert.equal(first.kg, 80);
    const send = async text => { await win.fill('#say', text); await win.click('#go'); };
    await send('Ret: otte gentagelser med 82,5 kilo');
    await monitor.waitForFunction(id => __saver.engine.get(id).done?.kg === 82.5, setId);
    assert.deepEqual(await done(), { ...first, kg: 82.5, reps: 8 });
    await send('Fortryd');
    await monitor.waitForFunction(id => __saver.engine.get(id).done?.kg === 80, setId);
    assert.deepEqual(await done(), first);
    await win.locator('.msg [data-undo]').first().click();
    await monitor.waitForFunction(id => !__saver.engine.get(id).done, setId);
    assert.equal(await monitor.evaluate(() => __saver.engine.all('set').filter(s => s.done).length), 0);

    // Keep the set the athlete saw when they began dictating. The live cursor moves underneath the composer.
    const target = await monitor.evaluate(() => ({ id: __aven.W.ex[__aven.W.e].setIds[__aven.W.s], ordinal: __aven.W.s + 1 }));
    await monitor.click('#askB'); await monitor.fill('#askI', '80 kg 7 reps');
    await send(`Bench press set ${target.ordinal}: 85 kg 8 reps`);
    await monitor.waitForFunction(id => __saver.engine.get(id).done?.kg === 85 && __aven.W.ex[__aven.W.e].setIds[__aven.W.s] !== id, target.id);
    await monitor.click('#askGo');
    await monitor.waitForFunction(() => /Which set|Hvilket sæt/.test(document.querySelector('.msg:last-child')?.textContent ?? ''));
    await win.goto(windowUrl); await win.waitForFunction(() => window.__ready && window.__saver);
    assert.deepEqual(await win.evaluate(() => __saver.engine.all('set').filter(s => s.done).map(s => [s.id, s.done.kg])), [[target.id, 85]]);
  } finally { await ctx.close(); }
}
