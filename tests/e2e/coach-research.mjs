import assert from 'node:assert/strict';

/** A stalled request, a phone-keyboard follow-up, and a real source link on the production page. */
export async function researchAndInterrupt(browser, base) {
  const ctx = await browser.newContext({ locale: 'en-GB' });
  let release, arrived;
  const stalled = new Promise((resolve) => { release = resolve; });
  const called = new Promise((resolve) => { arrived = resolve; });
  const url = 'https://federation.example/official-rules';
  const json = (reply) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }] });
  await ctx.addInitScript(() => {
    localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-fixture'));
    localStorage.setItem('a2:coach.aven', JSON.stringify('no'));
  });
  const page = await ctx.newPage();
  const searchRequests = [];
  try {
    await page.route('https://api.anthropic.com/**', async (route) => {
      const body = route.request().postDataJSON();
      if (body.tools) {
        searchRequests.push(body);
        return route.fulfill({ json: { stop_reason: 'end_turn', content: [
          { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url, title: 'Official rulebook' }] },
          { type: 'text', text: 'The current rule took effect in January.', citations: [{ type: 'web_search_result_location', url }] },
        ] } });
      }
      if (/official rules/.test(body.messages.at(-1).content)) return route.fulfill({ json: json({ say: '', actions: [], webQuery: 'official federation rules' }) });
      arrived();
      await stalled;
      await route.fulfill({ json: json({ say: 'A stale plan arrived.', actions: [] }) }).catch(() => {});
    });
    await page.goto(base);
    await page.locator('[data-start]').first().waitFor();
    await page.fill('#say', 'Plan my training week.');
    await page.click('#go');
    await called;
    await page.fill('#say', 'My chest hurts right now and I feel like I’m going to faint.');
    await page.click('#go', { timeout: 5000 });
    await page.getByText(/call your local emergency number now/i).first().waitFor();
    release();
    await page.fill('#say', 'Please search for the official rules.');
    await page.click('#go');
    const source = page.getByRole('link', { name: 'Official rulebook' });
    await source.waitFor();
    const box = await source.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, 'source links have a 44px touch target');
    await page.keyboard.press('Tab'); await source.focus();
    assert.ok(await source.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 1), 'source links have visible keyboard focus');
    assert.equal(await source.getAttribute('href'), url);
    assert.equal(searchRequests.length, 1);
    assert.doesNotMatch(JSON.stringify(searchRequests), /chest|faint|training week|FACTS/iu);
    assert.equal(await page.getByText('A stale plan arrived.').count(), 0);
    await page.reload();
    await source.waitFor();
  } finally { release(); await ctx.close(); }
}
