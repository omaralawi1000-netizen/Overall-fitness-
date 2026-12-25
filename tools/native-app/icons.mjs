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
const bar = (body) => `<g fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
const ICONS = {
  check: line('M5 12.5 10 17l9-10'),
  thumb: line('M7 11v9H4v-9h3Zm0 0 4-7c1.4 0 2.3 1.1 2 2.4L12.4 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7'),
  send: line('M12 19V5M5.5 11.5 12 5l6.5 6.5'),
  close: line('M6 9.5 12 15.5l6-6'),
  dots: [5, 12, 19].map((x) => `<circle cx="${x}" cy="12" r="1.8" fill="#000"/>`).join(''),
  // a photo for the Coach
  camera: line('M4.5 8.2h2.7l1.5-2.4h6.6l1.5 2.4h2.7A1.5 1.5 0 0 1 21 9.7v7.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5V9.7a1.5 1.5 0 0 1 1.5-1.5ZM12 16.3a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z'),
  // one thing said to the Coach
  mic: line('M12 14.8a3.2 3.2 0 0 0 3.2-3.2V6.7a3.2 3.2 0 0 0-6.4 0v4.9a3.2 3.2 0 0 0 3.2 3.2ZM5.8 11.6a6.2 6.2 0 0 0 12.4 0M12 17.8v2.9'),
  // the app shell (ui/TabBar, ui/Screen)
  back: line('M15 5 8 12l7 7'),
  plus: line('M12 5v14M5 12h14'),
  // the bar and the top right: the home page draws the same bar (src/native/home/page/, TABS and index.html), so these are
  // its drawings. Change both
  home: bar('<path d="M4 10.7 12 4l8 6.7V19a1.2 1.2 0 0 1-1.2 1.2H14.5v-5.4h-5v5.4H5.2A1.2 1.2 0 0 1 4 19z"/>'),
  train: bar('<path d="M3 10v4M6.3 7.2v9.6M17.7 7.2v9.6M21 10v4M6.3 12h11.4"/>'),
  food: bar('<path d="M3.8 11.5h16.4a8.2 8.2 0 0 1-16.4 0zM8.3 8c0-1.6 1.5-1.6 1.5-3.2M12.6 8c0-1.6 1.5-1.6 1.5-3.2M8 20.3h8"/>'),
  health: bar('<path d="M12 20S4 15.3 4 9.7A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8 2.3C20 15.3 12 20 12 20z"/>'),
  you: bar('<circle cx="12" cy="12" r="9.4"/><circle cx="12" cy="9.8" r="3.1"/><path d="M5.9 18.9c1.2-2.4 3.4-3.7 6.1-3.7s4.9 1.3 6.1 3.7"/>'),
  coach: bar('<path d="M12 3.6c4.9 0 8.7 3.4 8.7 7.7s-3.8 7.7-8.7 7.7c-.9 0-1.8-.1-2.6-.3L5.2 20.6l.8-3.7c-1.7-1.4-2.7-3.4-2.7-5.6 0-4.3 3.8-7.7 8.7-7.7z"/><circle cx="12" cy="11.3" r="1.5" fill="#000" stroke="none"/>'),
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
