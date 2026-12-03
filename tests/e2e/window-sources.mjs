async function feedbackQuota(coach, check) {
  const card = coach.locator('.msg.co').filter({ has: coach.locator('[data-undo]') }).last();
  const up = card.locator('[data-thumb=up]'), down = card.locator('[data-thumb=down]');
  await up.click();
  const undoId = await card.locator('[data-undo]').getAttribute('data-undo');
  const before = await coach.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreFeedback = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      if (key === 'a2:coach.feedback') throw new DOMException('Fixture quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    return localStorage.getItem('a2:coach.feedback');
  });
  await down.click();
  await coach.getByText('The rating could not be saved.', { exact: true }).first().waitFor({ state: 'attached' });
  check('a denied thumb leaves the saved rating, selection and action Undo intact',
    await up.getAttribute('aria-pressed') === 'true' && await down.getAttribute('aria-pressed') === 'false'
    && await coach.evaluate(() => localStorage.getItem('a2:coach.feedback')) === before
    && await card.locator('[data-undo]').getAttribute('data-undo') === undoId);
  await coach.evaluate(() => window.restoreFeedback()); await down.click();
  const stored = await coach.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.feedback')));
  check('retrying the thumb saves the changed rating exactly once', stored.length === 1 && stored[0].thumb === 'down'
    && await down.getAttribute('aria-pressed') === 'true');
}

async function weightQuota(page, check) {
  const openWeight = async () => {
    await page.getByRole('button', { name: 'Health', exact: true }).click();
    await page.locator('#pager').evaluate(pager => { pager.scrollLeft = pager.clientWidth; });
    await page.locator('#wLog').click();
  };
  await page.bringToFront(); await openWeight();
  await page.locator('#wtV').fill('80.4'); await page.locator('#wtSave').click();
  await page.waitForFunction(() => __saver.engine.all('bodyweight').some(r => r.kg === 80.4));
  await page.reload(); await page.waitForFunction(() => window.__ready && window.__saver && !document.querySelector('#splash nav'));
  await openWeight();
  const before = await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.restoreWeight = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function(value, ...args) {
      if (this.name === 'records' && value?.kind === 'bodyweight') throw new DOMException('Fixture quota', 'QuotaExceededError');
      return put.call(this, value, ...args);
    };
    return { weight: __saver.engine.all('bodyweight')[0], actions: __saver.engine.actions().filter(a => a.type === 'weight.log').map(a => a.id) };
  });
  await page.locator('#wtV').fill('81.6'); await page.locator('#wtSave').click();
  await page.waitForFunction(() => !!document.getElementById('wtN')?.textContent && !document.getElementById('wtSave').disabled);
  const failed = await page.evaluate(async id => {
    const stored = await __saver.engine.storedChange(id);
    return { kg: stored.records[0].kg, rev: stored.records[0].rev, undone: !!stored.action.undoneBy,
      actions: __saver.engine.actions().filter(a => a.type === 'weight.log').map(a => a.id) };
  }, before.actions[0]);
  check('a denied weigh-in shows the error, retains the entered correction and preserves the previous reading and Undo',
    (await page.locator('#wtN').textContent()).startsWith('Not saved.') && await page.locator('#wtV').inputValue() === '81.6'
    && await page.locator('#toastU').isHidden() && failed.kg === 80.4 && failed.rev === before.weight.rev
    && !failed.undone && JSON.stringify(failed.actions) === JSON.stringify(before.actions));
  await page.evaluate(() => window.restoreWeight()); await page.locator('#wtSave').click();
  await page.waitForFunction(() => __saver.engine.all('bodyweight')[0]?.kg === 81.6);
  const undo = page.locator('#toast.on #toastU'); await undo.focus(); await undo.press('Enter');
  await page.waitForFunction(() => __saver.engine.all('bodyweight')[0]?.kg === 80.4);
  check('retrying the weigh-in saves once and its Undo restores the original reading', await page.evaluate(() =>
    __saver.engine.all('bodyweight').length === 1 && __saver.engine.actions().filter(a => a.type === 'weight.log').length === 2));
}

// Real shared IndexedDB and localStorage with a deterministic Coach provider.
export async function windowSourceChecks(browser, base, check) {
  const ctx = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/Copenhagen',
    viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  const pageAtNoon = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', err => errors.push(err.message));
    await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'));
    return page;
  };
  const load = async page => {
    await page.goto(base + '?nosw&nostage');
    await page.waitForFunction(() => window.__ready && window.__saver && !__saver.engine.busy());
  };
  try {
    await ctx.route('https://api.anthropic.com/**', route => {
      const request = route.request().postDataJSON().messages.at(-1).content;
      const action = request.includes('protein target') ? { name: 'set_target', key: 'protein', value: 210 }
        : request.includes('sandwich') ? { name: 'log_food', food: 'turkey sandwich', amount: 1, unit: 'piece', protein: 30, kcal: 300 }
          : { name: 'move_session', from: '2026-12-03', to: '2026-12-02' };
      return route.fulfill({ json: { stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 10 },
        content: [{ type: 'text', text: JSON.stringify({ say: 'Done.', show: 'none', sources: [], actions: [{ how: 'do', ...action }] }) }] } });
    });
    const main = await pageAtNoon(); await load(main);
    check('a fresh account can distinguish the starter template from a personal schedule',
      (await main.locator('#phone > #sToday #cPlan .serif').textContent()).toLowerCase().includes('template'));
    await main.evaluate(async () => {
      localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-0123456789abcdefghijkl'));
      localStorage.setItem('a2:coach.aven', JSON.stringify('no'));
      const engine = __saver.engine;
      const exercise = { id: 'plank-slot', exerciseId: 'plank', warmupSets: 1, workingSets: 2, repMin: 0, repMax: 0, restSec: 60, targetDurationSec: 45 };
      const schedule = { mode: 'weekly', weekly: { 4: 'test_pull' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} };
      const old = engine.all('plan')[0];
      const result = await engine.commit({ type: 'fixture', label: 'Thursday Pull', ops: [
        { op: 'create', record: { id: 'test_pull', kind: 'routine', name: 'Pull', items: [exercise] } },
        old ? { op: 'update', id: old.id, set: schedule } : { op: 'create', record: { id: 'test-plan', kind: 'plan', ...schedule } },
      ] });
      if (result.status !== 'saved') throw Error(result.status);
    });
    const coach = await pageAtNoon(); await coach.goto(base + 'coach.html');
    const ask = async text => {
      const previous = await coach.locator('.did').count();
      await coach.locator('#say').fill(text); await coach.locator('#go').click();
      await coach.waitForFunction(n => document.querySelectorAll('.did').length > n, previous);
    };
    await coach.emulateMedia({ reducedMotion: 'no-preference' });
    await coach.evaluate(() => {
      window.sheetOpened = new Promise(resolve => document.querySelector('#sheet').addEventListener('transitionrun', event => resolve(event.propertyName), { once: true }));
    });
    await coach.locator('#menuB').click();
    check('Settings enters with its configured transform transition', await coach.evaluate(() => window.sheetOpened) === 'transform');
    check('Coach Settings focuses its close button', await coach.locator('#sheetClose').evaluate(el => el === document.activeElement));
    await coach.keyboard.press('Shift+Tab');
    check('keyboard focus stays inside Settings', await coach.locator('#sheet').evaluate(el => el.contains(document.activeElement)));
    await coach.locator('#fileI').focus();
    check('the file picker gives its visible Choose pill a focus ring', await coach.locator('#fileI').evaluate(el =>
      parseFloat(getComputedStyle(el.closest('label').querySelector('.pill')).outlineWidth) >= 1));
    await coach.emulateMedia({ reducedMotion: 'reduce' });
    await coach.keyboard.press('Escape');
    check('closing Settings in reduced motion immediately releases its background',
      await coach.evaluate(() => document.getElementById('scrim').hidden && !document.getElementById('bar').inert));
    check('Escape closes Settings and returns focus to its opener', await coach.locator('#menuB').evaluate(el => el === document.activeElement));
    await ask('Set my protein target to 210 g.');
    await ask('Log one turkey sandwich.');
    await feedbackQuota(coach, check);
    const waitProtein = n => main.waitForFunction(target => document.querySelector('#cfN')?.textContent.startsWith(target + ' '), n);
    await waitProtein(180); await load(main); await waitProtein(180);
    await coach.locator('[data-undo]').last().click(); await waitProtein(210);
    check('Coach targets, food and Undo reach the open Window and survive a reload', true);
    await ask('Move my Pull from Thursday to today.');
    await main.waitForFunction(() => document.querySelector('#cPlan .serif')?.textContent === 'Pull');
    await main.bringToFront();
    await main.evaluate(() => __aven.show('train'));
    check('Train shows the moved routine and its timed exercise', await main.locator('#sTrain h1').textContent() === 'Pull'
      && (await main.locator('#sTrain .exc').textContent()).includes('45 s'));
    await main.locator('#trMove').click(); await main.locator('#mvIn [data-date="0"]').click();
    await main.waitForFunction(() => __saver.engine.all('plan')[0].overrides.some(o => o.date === '2026-12-03'));
    const undoMove = main.locator('#toast.on #toastU');
    await undoMove.waitFor({ state: 'visible' }); await undoMove.focus(); await undoMove.press('Enter');
    await main.waitForFunction(() => __saver.engine.all('plan')[0].overrides.some(o => o.date === '2026-12-02'));
    check('moving a workout in Train and undoing it updates the same schedule', await main.locator('#sTrain h1').textContent() === 'Pull');
    await main.locator('#trStart').click();
    await main.waitForFunction(() => __saver.engine.all('session').some(s => s.name === 'Pull' && s.routineId === 'test_pull'));
    await main.locator('#logB').click();
    await main.waitForFunction(() => __saver.engine.all('set').some(s => s.type === 'warmup' && s.done?.durationSec === 45));
    check('logging a timed warmup saves seconds and no reps or kg', await main.evaluate(() => {
      const set = __saver.engine.all('set').find(s => s.done); return set.done?.kg == null && set.done?.reps == null;
    }));
    await main.evaluate(() => __aven.minimise()); await main.evaluate(() => __aven.show('fuel'));
    const other = await pageAtNoon(); await load(other); await other.evaluate(() => __aven.show('fuel'));
    const accessibleMeal = main.getByRole('button', { name: /40 g.*Breakfast.*09:00/i });
    check('Fuel meal names include their visible amount, meal name and time', await accessibleMeal.count() === 1);
    check('inactive Undo is hidden and disabled', await other.locator('#toastU').isHidden() && await other.locator('#toastU').isDisabled());
    await main.evaluate(() => {
      window.foodTravel = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(frames, opts) {
        if (Array.isArray(frames) && frames.some(frame => String(frame.transform).includes('translate(calc(-50%'))) window.foodTravel.push(frames);
        return animate.call(this, frames, opts);
      };
    });
    const meal = '[data-mc="breakfast"]';
    await Promise.all([main.locator(meal).click(), other.locator(meal).click()]);
    await main.waitForFunction(() => __saver.foods().length === 1 && !__saver.engine.busy());
    await other.waitForFunction(() => !__aven.openMeals().includes('breakfast') && !__saver.engine.busy());
    check('reduced motion updates the meal total in place', await main.evaluate(() => window.foodTravel.length === 0));
    await load(main); await waitProtein(170);
    check('simultaneous scheduled meal taps produce one durable food and one charge', await main.evaluate(() => __saver.engine.all('food').length === 1));
    await weightQuota(other, check);
    check('cross-screen journeys have no page exceptions', errors.length === 0, errors);
  } finally { await ctx.close(); }
}

export async function offlineWorkoutGraphics(browser, base, check) {
  const ctx = await browser.newContext();
  try {
    const install = await ctx.newPage(); await install.goto(base + 'coach.html');
    await install.evaluate(async () => { await navigator.serviceWorker.ready; });
    await install.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    const page = await ctx.newPage(); await page.goto(base);
    await page.waitForFunction(() => window.__ready && window.__saver);
    await page.evaluate(() => __aven.show('train'));
    const result = await page.evaluate(async () => {
      const image = new Image(); image.src = 'thumbs/bench.webp'; await image.decode();
      const hero = new Image(); hero.src = 'hero/bench.webp'; await hero.decode();
      const cache = await caches.open((await caches.keys()).find(k => k.startsWith('a2-app-')));
      const stage = (await cache.keys()).find(r => /\/assets\/stage-[^/]+\.js$/.test(new URL(r.url).pathname));
      return { photo: image.naturalWidth, hero: hero.naturalWidth, stage: !!stage && typeof (await import(stage.url)).createStage === 'function' };
    });
    check('first Coach install makes workout thumbnails, instructions images and stage available offline',
      result.photo > 0 && result.hero > 0 && result.stage, result);
  } finally { await ctx.close(); }
}
