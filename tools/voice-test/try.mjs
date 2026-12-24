#!/usr/bin/env node
// Talks to the Coach without a person: plays recorded lines into the page's microphone in a real browser and measures.
//   node tools/voice-test/try.mjs <one speaker's clips, such as clips/ryan> [--voice gemini-live-duplex-1] [--noise gym.wav] [--db -6] [--only food,cut] [--at-once 3] [--out result.json]
//   node tools/voice-test/try.mjs --stand-in [--shots <folder>]     no key, no Google, free: a scripted Google inside the page
// Start server.mjs first. The clips and the noise come from clips.mjs.
// What it reports for each line: which tools were called with what, how long from the last word he said to the first sound of the
// answer, and for a cut-in how long the coach kept talking.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { TALKS } from './talks.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1] ?? true; };
const STAND_IN = process.argv.includes('--stand-in'), CLIPS = STAND_IN ? '' : process.argv[2], VOICE = arg('voice', 'gemini-live-1'), URL_ = arg('url', 'http://localhost:8787');

/** In the page before its own code: a microphone made of clips and noise, and an ear on what the coach says. */
function rig({ standIn }) {
  const ctx = new AudioContext(), out = ctx.createMediaStreamDestination(), at = () => performance.now();
  const t = window.__talk = { sound: [], said: [], tools: [] };
  navigator.mediaDevices.getUserMedia = async () => { await ctx.resume(); const hush = ctx.createConstantSource(); hush.offset.value = 0; hush.connect(out); hush.start(); return out.stream; };
  const buffer = async (b64) => ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
  t.play = async (b64) => { const s = ctx.createBufferSource(); s.buffer = await buffer(b64); s.connect(out); const from = at(); s.start(); await new Promise((r) => { s.onended = r; }); t.said.push([from, at()]); };
  t.noise = async (b64, gain) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = await buffer(b64); s.loop = true; g.gain.value = gain; s.connect(g).connect(out); s.start(); };
  const listen = (track) => {
    const a = ctx.createAnalyser(), buf = new Float32Array(a.fftSize = 512);
    ctx.createMediaStreamSource(new MediaStream([track])).connect(a);
    setInterval(() => { a.getFloatTimeDomainData(buf); if (Math.sqrt(buf.reduce((n, x) => n + x * x, 0) / 512) > 0.006) t.sound.push(at()); }, 20);
  };
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real { constructor(...a) { super(...a); this.addEventListener('track', (e) => e.track.kind === 'audio' && listen(e.track)); } };
  const real = window.fetch;
  window.fetch = async (url, o) => {
    if (String(url).endsWith('/talk')) t.kept = JSON.parse(o.body);
    if (String(url).endsWith('/beat')) { const r = await real(url, o); r.clone().json().then((x) => { t.cost = x; }); return r; }
    if (!standIn || !String(url).includes(':webrtc')) return real(url, o);
    // Google, played by another connection in the same page: a tone for a voice, and whatever events the script sends
    const pc = new Real(), tone = ctx.createOscillator(), vol = ctx.createGain(), dest = ctx.createMediaStreamDestination();
    vol.gain.value = 0; tone.connect(vol).connect(dest); tone.start(); await ctx.resume();
    pc.addTrack(dest.stream.getAudioTracks()[0], dest.stream);
    pc.ondatachannel = ({ channel }) => { t.events = channel; t.heard = []; channel.onmessage = (m) => t.heard.push(JSON.parse(m.data)); };
    t.voice = (on) => { vol.gain.value = on ? 0.2 : 0; };
    await pc.setRemoteDescription({ type: 'offer', sdp: JSON.parse(o.body).offer_sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); });
    return new Response(JSON.stringify({ answer_sdp: pc.localDescription.sdp }));
  };
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const wav = (name) => readFileSync(join(CLIPS, `${name}.wav`)).toString('base64');

async function open(browser) {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, permissions: ['microphone'] })).newPage();
  page.on('pageerror', (x) => console.log('PAGE ERROR', x.message)); page.on('console', (m) => m.type() === 'error' && console.log('page:', m.text()));
  await page.addInitScript(rig, { standIn: STAND_IN });
  await page.goto(URL_); await page.waitForSelector('#today div');
  return page;
}

async function talk(page, name, lines, noise) {
  if (VOICE !== 'gemini-live-1') await page.click(`#voices button:nth-child(2)`);
  await page.click('#talk'); await page.waitForFunction(() => document.body.classList.length === 0 || document.body.classList.contains('live'), null, { timeout: 30_000 });
  if (!(await page.$('body.live'))) throw new Error('refused:');
  if (noise) await page.evaluate(([b, g]) => window.__talk.noise(b, g), [noise, 10 ** (Number(arg('db', -6)) / 20)]);
  const sounds = () => page.evaluate(() => ({ now: performance.now(), sound: window.__talk.sound, said: window.__talk.said }));
  /** until the coach has been silent for a while; `most`: it may never have spoken at all */
  const quiet = async (gap = 2500, most = 25_000) => { for (const end = Date.now() + most; Date.now() < end; await wait(100)) { const s = await sounds(), since = Math.max(s.sound.at(-1) ?? 0, s.said.at(-1)?.[1] ?? 0); if (s.sound.length && s.now - since > gap && s.sound.at(-1) > (s.said.at(-1)?.[1] ?? 0)) return; } };
  await quiet(1500, 8000);
  const out = [];
  for (const [i, l] of lines.entries()) {
    const before = (await page.evaluate(() => window.__talk.sound.length));
    await page.evaluate((b) => window.__talk.play(b), wav(l.clip));
    const { said } = await sounds(), [from, end] = said.at(-1);
    if (lines[i + 1]?.cut) { for (let n = 0; n < 200; n++) { const s = await sounds(); const first = s.sound.slice(before).find((x) => x > end); if (first && s.now - first > lines[i + 1].cut) break; await wait(50); } } else await quiet();
    const { sound } = await sounds(), after = sound.filter((x) => x > end);
    // for a cut-in: the last sound of the old answer is the one before the first pause of 400 ms after he began to speak
    const during = sound.filter((x) => x > from), stopped = l.cut ? during.find((x, k) => (during[k + 1] ?? Infinity) - x > 400) : undefined;
    const first = l.cut && stopped ? after.find((x) => x > stopped + 400) : after[0];
    out.push({ say: l.say, firstSoundMs: first ? Math.round(first - end) : null, ...(l.cut ? { keptTalkingMs: stopped ? Math.round(stopped - from) : 0 } : {}) });
  }
  await page.click('#talk'); await page.waitForFunction(() => window.__talk.kept, null, { timeout: 5000 }); await wait(300);
  const { kept, cost } = await page.evaluate(() => ({ kept: window.__talk.kept, cost: window.__talk.cost }));
  const tools = kept.told.filter((x) => x.kind === 'tool'), wants = lines.flatMap((l) => l.want);
  return { name, lines: out, wants: wants.map(([tool, ...has]) => ({ tool, ok: tools.some((x) => x.name === tool && has.every((re) => re.test(JSON.stringify(x.args)))) })), told: kept.told, seconds: kept.seconds, usd: cost?.usd, reported: cost?.reported, usage: kept.usage };
}

/** The page against a scripted Google: the parts that don't need a voice. */
async function standIn(browser) {
  const page = await open(browser), shots = arg('shots', ''), shot = (n) => shots && page.screenshot({ path: join(shots, `${n}.png`) });
  const send = (m) => page.evaluate((x) => window.__talk.events.send(JSON.stringify(x)), m), results = [];
  const ok = (what, is) => { results.push(is); console.log(is ? 'ok  ' : 'FAIL', what); };
  const line = async (id, source, text) => { await send({ event_type: 'output.transcript.start', transcript_id: id, source }); for (const w of text.match(/\S+\s*/gu)) await send({ event_type: 'output.transcript.delta', transcript_id: id, transcription_type: 'final', text: w }); };
  const call = async (call_id, name, args) => { await send({ event_type: 'function_call', call_id, name, arguments: args }); const h = await page.waitForFunction((id) => window.__talk.heard.find((x) => x.call_id === id), call_id); return (await h.jsonValue()).result.answer; };
  await shot('1-open');
  await page.click('#talk'); await page.waitForSelector('body.live');
  ok('says hello first', await page.waitForFunction(() => window.__talk.heard?.some((x) => x.event_type === 'input')).then(() => true));
  await page.evaluate(() => window.__talk.voice(true)); await page.waitForFunction(() => /Coach is talking/u.test(document.getElementById('state').textContent)); ok('shows who talks', true);
  await line('a', 'model', 'Hey. How can I help?'); await page.evaluate(() => window.__talk.voice(false));
  await line('b', 'user', 'I ate five hundred grams of skyr and thirty grams of cornflakes.');
  const answer = await call('1', 'log_food', { foods: [{ food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 }, { food: 'Cornflakes', amount: 30, unit: 'g', kcal: 113, protein: 2 }], meal: 'clock', day: '' });
  ok('logs food and answers', /SAVED[\s\S]*SAVED/u.test(answer)); await line('c', 'model', 'Got it. Sixty eight grams of protein to go.');
  await call('1', 'log_food', { foods: [] }).catch(() => {}); ok('the same call twice is done once', (await page.locator('.change').count()) === 2);
  await shot('2-food');
  await page.locator('.change button').last().click(); await page.waitForSelector('.change.undone'); ok('Undo on the screen', true);
  ok('hears about the Undo', /they undid/u.test(await call('2', 'change_plan', { change: 'swap', routine: 'Push', exercise: 'incline dumbbell press', to: '', when: 'every time', told: 'no' })));
  await line('d', 'model', 'Your incline press has been stuck for six weeks. Want to swap it for the barbell version?'); await wait(400); await shot('3-offer');
  await page.click('.change.offer button'); await page.waitForFunction(() => !document.querySelector('.offer')); ok('a tap says yes', true);
  ok('a broken call does not end the talk', /NOT SAVED/u.test(await call('3', 'log_sets', { exercise: 'zzzz', sets: 1, reps: 5, kg: 50, day: '' })));
  await send({ event_type: 'usage_update', usage: { input_tokens_by_modality: [{ modality: 'audio', tokens: 1000 }], output_tokens_by_modality: [{ modality: 'audio', tokens: 500 }] } });
  await page.waitForFunction(() => /cent/u.test(document.getElementById('state').textContent), null, { timeout: 12_000 }).then(() => ok('shows what it costs', true), () => ok('shows what it costs', false));
  await shot('4-later'); await page.click('#talk');
  await page.waitForFunction(() => /about|under/u.test(document.getElementById('state').textContent)); ok(`ends: ${await page.textContent('#state')}`, await page.evaluate(() => window.__talk.kept.told.length > 6)); await shot('5-ended');
  await page.click('#talk'); await page.waitForSelector('body.live'); await send({ event_type: 'error', error: { code: 500, message: 'made up' } }); await page.waitForFunction(() => /made up/u.test(document.getElementById('state').textContent)); ok('an error is said and the button works again', !(await page.getAttribute('body', 'class')));
  return results.every(Boolean);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
try {
  if (STAND_IN) process.exitCode = (await standIn(browser)) ? 0 : 1;
  else {
    const only = String(arg('only', '')).split(',').filter(Boolean), noise = arg('noise') && readFileSync(arg('noise')).toString('base64'), all = [];
    const todo = Object.entries(TALKS).filter(([name]) => !only.length || only.includes(name));
    const one = async ([name, lines]) => {
      const page = await open(browser), r = await talk(page, name, lines, noise).catch(async (x) => ({ name, failed: String(x.message ?? x), state: await page.textContent('#state').catch(() => '') }));
      await page.context().close(); all.push(r);
      console.log([`== ${name} ${r.failed ? `FAILED ${r.failed} ${r.state}` : `${r.seconds} s, $${r.usd?.toFixed(4)} (reported $${r.reported?.toFixed(4)})`}`,
        ...(r.lines ?? []).map((l) => `   "${l.say}" first sound ${l.firstSoundMs} ms${l.keptTalkingMs === undefined ? '' : `, kept talking ${l.keptTalkingMs} ms`}`),
        ...(r.wants ?? []).map((w) => `   ${w.ok ? 'ok  ' : 'MISS'} ${w.tool}`),
        ...(r.told ?? []).map((t) => `     ${t.at} ${t.kind} ${t.kind === 'tool' ? `${t.name} ${JSON.stringify(t.args)} -> ${t.answer.slice(0, 160).replaceAll('\n', ' / ')}` : t.text ?? ''}`)].join('\n'));
      if (arg('out')) writeFileSync(arg('out'), JSON.stringify(all, null, 1));
    };
    await Promise.all(Array.from({ length: Number(arg('at-once', 3)) }, async () => { while (todo.length) await one(todo.shift()); }));
    if (all.some((r) => r.failed)) process.exitCode = 1;
  }
} finally { await browser.close(); }
