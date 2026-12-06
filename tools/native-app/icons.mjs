// Draws the phone app's icons as PNGs (src/native/assets/icons/*@4x.png): the Coach's, from the same line drawings the web
// Coach page uses, and the app shell's (tab bar, back, add). Pictures, not a drawing view: a picture costs nothing in a scrolling list and blurs like
// everything else under the glass. Black on clear; the app colours them (tintColor).
// Run once after changing a drawing (needs Playwright): node tools/native-app/icons.mjs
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
  // the app shell (ui/TabBar, ui/Screen)
  back: line('M15 5 8 12l7 7'),
  plus: line('M12 5v14M5 12h14'),
  home: line('M4 11 12 4.5l8 6.5v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5V11Z'),
  train: line('M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11'),
  food: line('M7 3v7.5M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 10.5V21M17 21V3c-2.2 1.6-3.4 4.4-3.4 7.6 0 1.4.9 2.4 3.4 2.4'),
  you: `<circle cx="12" cy="8" r="3.6" fill="none" stroke="#000" stroke-width="1.8"/>` + line('M5 20.2c1.2-3.6 3.9-5.6 7-5.6s5.8 2 7 5.6'),
  coach: line('M11 3.5c.7 4.4 2.6 6.3 7 7-4.4.7-6.3 2.6-7 7-.7-4.4-2.6-6.3-7-7 4.4-.7 6.3-2.6 7-7Z') + line('M18.5 15.5c.3 1.6 1 2.3 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z'),
};

const browser = await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
// 4x: Android's xxxhdpi, the nearest step at or above the S26 Ultra's 3.75
const page = await browser.newPage({ viewport: { width: 24, height: 24 }, deviceScaleFactor: 4 });
for (const [name, body] of Object.entries(ICONS)) {
  await page.setContent(`<html><body style="margin:0;background:transparent"><svg width="24" height="24" viewBox="0 0 24 24" style="display:block">${body}</svg></body></html>`);
  await page.screenshot({ path: join(out, `${name}@4x.png`), omitBackground: true });
  console.log(name);
}
await browser.close();
