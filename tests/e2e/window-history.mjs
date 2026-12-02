// The everyday Window with an empty database, then with dated records from that same week.
export async function windowHistoryChecks(browser, base, check) {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, timezoneId: 'Europe/Copenhagen' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.clock.setFixedTime(new Date('2026-11-04T22:15:00+01:00'));
    const open = async () => {
      await page.goto(base + '?nosw');
      await page.waitForFunction(() => window.__ready && window.__saver);
    };
    await open();
    const week = page.locator('#phone > #sToday #cWeek');
    await page.evaluate(() => __aven.show('health'));
    const cards = page.locator('#sHealth .hpan');
    await cards.first().waitFor();
    check('an empty Window shows no measured sleep, pulse, readiness score or completed workouts',
      await cards.nth(0).locator('.num').innerText() === '—' && await cards.nth(2).locator('.num').innerText() === '—'
      && await page.locator('#phone > #sToday #rkN').textContent() === '' && (await week.textContent()).includes('Workouts logged: 0'));
    await page.evaluate(() => __aven.show('coach'));
    await page.locator('#lead .say').waitFor();
    check('the nighttime Coach recognizes an empty sleep log', await page.locator('#lead .say').textContent() === 'No recent sleep recorded.');

    await page.evaluate(async () => {
      const morning = Date.parse('2026-11-04T08:30:00+01:00'), yesterday = Date.parse('2026-11-03T19:00:00+01:00');
      const result = await __saver.engine.commit({ type: 'test.records', label: 'Recorded health and training', ops: [
        { op: 'create', record: { id: 'health-wed', kind: 'healthDay', day: '2026-11-04', at: morning, sleepMin: 390, restHr: 57, hrv: 48 } },
        { op: 'create', record: { id: 'actual-training', kind: 'activity', day: '2026-11-03', at: yesterday, name: 'Wrestling practice', minutes: 45, type: 'wrestling', durationSec: 2700 } },
      ] });
      if (result.status !== 'saved') throw new Error('Sample health records did not save.');
    });
    await open();
    await page.evaluate(() => __aven.show('health'));
    await cards.first().waitFor();
    check('saved sleep and pulse display with their date and no readiness inference',
      (await cards.nth(0).textContent()).includes('6.5 h') && (await cards.nth(0).textContent()).includes('2026-11-04')
      && (await cards.nth(2).textContent()).includes('57bpm') && (await cards.nth(2).textContent()).includes('2026-11-04'));
    await page.evaluate(() => __aven.show('train'));
    const active = page.locator('#sTrain .wk .dn');
    check('a recorded activity appears on its actual weekday across Today and Train',
      (await week.textContent()).includes('Workouts logged: 1') && (await week.locator('.day').nth(1).textContent()).includes('Wrestling')
      && await active.count() === 1 && (await active.textContent()).includes('Wrestling') && (await page.locator('#sTrain .wk .now').textContent()) === 'W');
    await page.evaluate(() => __aven.show('coach'));
    await page.locator('#lead .say').waitFor();
    check('the nighttime Coach cites the recorded sleep date and amount', (await page.locator('#lead .say').textContent()).includes('6.5 h of sleep recorded for 2026-11-04.'));
    check('Window history journeys complete without page errors', errors.length === 0, errors);
  } finally { await ctx.close(); }
}
