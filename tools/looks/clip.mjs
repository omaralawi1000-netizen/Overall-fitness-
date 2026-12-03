// Clips of each look's moments (tick, rest, next set, Apply/Undo, trim) for the motion judge.
// usage: node tools/looks/clip.mjs <v> <dark|light> [rate] [outdir]   rate 0.5 = half speed (animations only).
// Serve site/ first: python3 -m http.server 8765 --bind 127.0.0.1 (from site/).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { renameSync } from 'node:fs';
const [v = '1', scheme = 'dark', rate = '1', out = '/tmp/claude-0/looks/clips'] = process.argv.slice(2);
const r = Number(rate), wait = (ms) => p.waitForTimeout(ms / r);
const b = await chromium.launch({ args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: 1, colorScheme: scheme, hasTouch: true, isMobile: true, recordVideo: { dir: out, size: { width: 384, height: 832 } } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
if (r !== 1) { const c = await ctx.newCDPSession(p); await c.send('Animation.enable'); await c.send('Animation.setPlaybackRate', { playbackRate: r }); }
const performed = () => p.locator('.done-rows > li, .chips > *').evaluateAll((rows) =>
  rows.map((row) => {
    const copy = row.cloneNode(true);
    copy.querySelectorAll('button').forEach((button) => button.remove());
    return copy.textContent.trim();
  }));
const tap = (sel) => p.locator(sel).filter({ visible: true }).first().tap({ timeout: 3000 });
await p.goto(`http://127.0.0.1:8765/looks/?v=${v}`);
await wait(1500);
await tap('[data-act="trim-apply"]'); await wait(1400);            // Today: Apply the trim
await tap('[data-act="trim-undo"]'); await wait(1400);
await tap('[data-act="slab"], [data-act="go"]'); await wait(1400);  // open the workout
await tap('[data-act="bump-apply"]'); await wait(1200);           // Apply the Coach's 82.5
await tap('[data-act="bump-undo"]'); await wait(1200);
await tap('[data-act="bump-apply"]'); await wait(1000);
const beforeThird = await performed();
await tap('[data-act="slab"], [data-act="go"]'); await wait(2600); // tick set 3 (a record), rest runs
const afterThird = await performed();
assert.notDeepEqual(afterThird, beforeThird, 'Set 3 did not change the displayed performed sets.');
await tap('[data-act="slab"], [data-act="go"]'); await wait(1600); // tick set 4 during the rest: one tap
assert.notDeepEqual(await performed(), afterThird, 'Set 4 did not change the displayed performed sets.');
await tap('[data-act="untick"]'); await wait(1600); // undo it
assert.deepEqual(await performed(), afterThird, 'Undo did not restore the rows shown after set 3.');
const video = p.video();
await ctx.close(); await b.close();
if (errs.length) throw new Error(errs.join('\n'));
const path = await video.path();
const name = `${out}/v${v}-${scheme}-x${rate}.webm`;
renameSync(path, name);
console.log(name);
