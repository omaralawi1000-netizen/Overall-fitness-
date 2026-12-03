// Draws the phone Coach's icons as PNGs (src/native/assets/icons/*@4x.png), from the same line drawings the web Coach page
// uses, so both look alike. Pictures, not a drawing view: a picture costs nothing in a scrolling list and blurs like
// everything else under the glass. Black on clear; the app colours them (tintColor).
// Run once after changing a drawing (needs Playwright): node tools/native-app/coach-icons.mjs
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const pw = await import('playwright').catch(() => import(process.env.PLAYWRIGHT ?? 'playwright-core'));
const out = join(import.meta.dirname, '../../src/native/assets/icons');
await mkdir(out, { recursive: true });

const line = (d) => `<path d="${d}" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICONS = {
  check: line('M5 12.5 10 17l9-10'),
  thumb: line('M7 11v9H4v-9h3Zm0 0 4-7c1.4 0 2.3 1.1 2 2.4L12.4 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7'),
  send: line('M12 19V5M5.5 11.5 12 5l6.5 6.5'),
  close: line('M6 9.5 12 15.5l6-6'),
  dots: [5, 12, 19].map((x) => `<circle cx="${x}" cy="12" r="1.8" fill="#000"/>`).join(''),
};

const browser = await pw.chromium.launch();
// 4x: Android's xxxhdpi, the nearest step at or above the S26 Ultra's 3.75
const page = await browser.newPage({ viewport: { width: 24, height: 24 }, deviceScaleFactor: 4 });
for (const [name, body] of Object.entries(ICONS)) {
  await page.setContent(`<html><body style="margin:0;background:transparent"><svg width="24" height="24" viewBox="0 0 24 24" style="display:block">${body}</svg></body></html>`);
  await page.screenshot({ path: join(out, `${name}@4x.png`), omitBackground: true });
  console.log(name);
}
await browser.close();
