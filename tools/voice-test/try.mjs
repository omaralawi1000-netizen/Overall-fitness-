#!/usr/bin/env node
// Talks to the Coach without a person: plays recorded lines into the page's microphone in a real browser and measures.
//   node tools/voice-test/try.mjs <one speaker's clips, such as clips/ryan> [--voice gpt-live-1.2] [--noise gym.wav] [--db -6] [--only food,cut] [--at-once 3] [--one-call] [--out result.json]
//   node tools/voice-test/try.mjs --stand-in [--shots <folder>]     no key, free: each voice's other end is scripted, on all three roads
// Start server.mjs first. The clips and the noise come from clips.mjs.
// --one-call: all of them in one long call, to see what a minute costs as the talk grows.
// What it reports for each line: which tools were called with what, how long from the last word he said to the first sound of the
// answer, and for a cut-in how long the coach kept talking.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { TALKS } from './talks.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1] ?? true; };
const STAND_IN = process.argv.includes('--stand-in'), CLIPS = STAND_IN ? '' : process.argv[2], VOICE = arg('voice', 'gemini-live-1'), URL_ = arg('url', 'http://localhost:8787');
const ROADS = { google: 'gemini-live-1', realtime: 'gemini-live-1', live: 'gpt-live-1.2' };

/** In the page before its own code: a microphone made of clips and noise, and an ear on what the coach says. */
function rig({ standIn }) {
  const ctx = new AudioContext(), out = ctx.createMediaStreamDestination(), at = () => performance.now();
  const t = window.__talk = { sound: [], said: [], costs: [] };
  navigator.mediaDevices.getUserMedia = async () => { await ctx.resume(); const hush = ctx.createConstantSource(); hush.offset.value = 0; hush.connect(out); hush.start(); return out.stream.clone(); };
  const buffer = async (b64) => ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
  t.play = async (b64) => { const s = ctx.createBufferSource(); s.buffer = await buffer(b64); s.connect(out); const from = at(); s.start(); await new Promise((r) => { s.onended = r; }); t.said.push([from, at()]); };
  t.noise = async (b64, gain) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = await buffer(b64); s.loop = true; g.gain.value = gain; s.connect(g).connect(out); s.start(); };
  const listen = (track) => {
    const a = ctx.createAnalyser(), buf = new Float32Array(a.fftSize = 512);
    ctx.createMediaStreamSource(new MediaStream([track])).connect(a);
    setInterval(() => { a.getFloatTimeDomainData(buf); if (Math.sqrt(buf.reduce((n, x) => n + x * x, 0) / 512) > 0.006) t.sound.push(at()); }, 20);
  };
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real { constructor(...a) { super(...a); window.__rtc = true; this.addEventListener('track', (e) => e.track.kind === 'audio' && listen(e.track)); } };
  // what came over a WebSocket plays from a stream the page made itself
  const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { ...src, set(s) { src.set.call(this, s); if (s && !(window.__rtc)) s.getAudioTracks().forEach(listen); } });
  const real = window.fetch;
  window.fetch = async (url, o) => {
    if (String(url).endsWith('/talk')) t.kept = JSON.parse(o.body);
    if (String(url).endsWith('/beat')) { const r = await real(url, o); r.clone().json().then((x) => { t.cost = x; t.costs.push([Math.round(JSON.parse(o.body).seconds), x.usd]); }); return r; }
    if (!standIn || !/:webrtc|\/open$/u.test(String(url))) return real(url, o);
    // Google or OpenAI, played by another connection in the same page: a tone for a voice, and whatever events the script sends
    const pc = new Real(), tone = ctx.createOscillator(), vol = ctx.createGain(), dest = ctx.createMediaStreamDestination();
    vol.gain.value = 0; tone.connect(vol).connect(dest); tone.start(); await ctx.resume();
    pc.addTrack(dest.stream.getAudioTracks()[0], dest.stream);
    pc.ondatachannel = ({ channel }) => { t.events = channel; t.heard = []; channel.onmessage = (m) => { const x = JSON.parse(m.data); t.heard.push(x); if (x.type === 'session.close') channel.send(JSON.stringify({ type: 'session.closed', reason: 'close_requested', usage: { seconds: 90, active_seconds: 60, paused_seconds: 30 } })); }; };
    t.voice = (on) => { vol.gain.value = on ? 0.2 : 0; };
    await pc.setRemoteDescription({ type: 'offer', sdp: JSON.parse(o.body).offer_sdp ?? JSON.parse(o.body).sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); });
    return new Response(JSON.stringify({ answer_sdp: pc.localDescription.sdp, sdp: pc.localDescription.sdp }));
  };
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const wav = (name) => readFileSync(join(CLIPS, `${name}.wav`)).toString('base64');

async function open(browser, before) {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, permissions: ['microphone'] })).newPage();
  page.on('pageerror', (x) => console.log('PAGE ERROR', x.message)); page.on('console', (m) => m.type() === 'error' && console.log('page:', m.text()));
  await page.addInitScript(rig, { standIn: STAND_IN });
  await before?.(page);
  await page.goto(`${URL_}/?all&made-up`); await page.waitForSelector('#today div');
  return page;
}

async function talk(page, name, lines, noise) {
  await page.click(`[data-voice="${VOICE}"]`);
  await page.click('#talk'); await page.waitForFunction(() => document.body.classList.length === 0 || document.body.classList.contains('live'), null, { timeout: 30_000 });
  if (!(await page.$('body.live'))) throw new Error('refused:');
  if (noise) await page.evaluate(([b, g]) => window.__talk.noise(b, g), [noise, 10 ** (Number(arg('db', -6)) / 20)]);
  const sounds = () => page.evaluate(() => ({ now: performance.now(), sound: window.__talk.sound, said: window.__talk.said, busy: /Looking/u.test(document.getElementById('state').textContent) }));
  /** until the coach has been silent for a while; `most`: it may never have spoken at all */
  const quiet = async (gap = 2500, most = 60_000) => { let until = 0; for (const end = Date.now() + most; Date.now() < end; await wait(100)) { const s = await sounds(), since = Math.max(s.sound.at(-1) ?? 0, s.said.at(-1)?.[1] ?? 0); if (s.busy) { until = Date.now() + 8000; continue; } if (s.sound.length && Date.now() > until - 5500 && s.now - since > gap && s.sound.at(-1) > (s.said.at(-1)?.[1] ?? 0)) return; } };
  await quiet(1500, 8000);
  const out = [], earlier = [];
  for (const [i, l] of lines.entries()) {
    // hung up and called again: the talk has to go on where it was
    if (l.again) { await page.click('#talk'); await page.waitForFunction(() => window.__talk.kept, null, { timeout: 60_000 }); earlier.push(...await page.evaluate(() => { const t = window.__talk.kept.told; window.__talk.kept = undefined; return t; })); await page.click('#talk'); await page.waitForSelector('body.live'); await wait(1500); }
    const before = (await page.evaluate(() => window.__talk.sound.length));
    await page.evaluate((b) => window.__talk.play(b), wav(l.clip));
    const { said } = await sounds(), [from, end] = said.at(-1);
    if (lines[i + 1]?.cut) { for (let n = 0; n < 200; n++) { const s = await sounds(); const first = s.sound.slice(before).find((x) => x > end); if (first && s.now - first > lines[i + 1].cut) break; await wait(50); } } else await quiet();
    const { sound } = await sounds(), after = sound.filter((x) => x > end);
    // for a cut-in: the last sound of the old answer is the one before the first pause of 400 ms after he began to speak
    const during = sound.filter((x) => x > from), stopped = l.cut ? during.find((x, k) => (during[k + 1] ?? Infinity) - x > 400) : undefined;
    const first = l.cut && stopped ? after.find((x) => x > stopped + 400) : after[0];
    out.push({ say: l.say, firstSoundMs: first ? Math.round(first - end) : null, spokeMs: after.length * 20, ...(l.cut ? { keptTalkingMs: stopped ? Math.round(stopped - from) : 0 } : {}) });
  }
  await page.click('#talk'); await page.waitForFunction(() => window.__talk.kept, null, { timeout: 60_000 }); await wait(300);
  const { kept, cost, costs } = await page.evaluate(() => window.__talk);
  const tools = kept.told.filter((x) => x.kind === 'tool'), wants = lines.flatMap((l) => l.want);
  return { name, lines: out, wants: wants.map(([tool, ...has]) => ({ tool, ok: tools.some((x) => tool.split('|').includes(x.name) && has.every((re) => re.test(JSON.stringify(x.args)))) })), told: [...earlier, ...kept.told], seconds: kept.seconds, usd: cost?.usd, reported: cost?.reported, costs, usage: kept.usage };
}

/**
 * The other end of a voice, scripted: the same talk in each voice's own events. On the Google road it is a second connection
 * inside the page (rig), as it is for GPT-Live; for the voices through OpenRouter it is this end of the page's WebSocket.
 */
function farEnd(road, page) {
  const heard = [], inside = road !== 'realtime'; let ws, tone, n = 0;
  const wire = (m) => (inside ? page.evaluate((x) => window.__talk.events.send(JSON.stringify(x)), m) : ws.send(JSON.stringify(m)));
  const piece = Buffer.from(Int16Array.from({ length: 2400 }, (_, i) => Math.sin(i / 8) * 6000).buffer).toString('base64');
  const all = async () => (inside ? page.evaluate(() => window.__talk.heard) : heard);
  const until = async (is) => { for (const end = Date.now() + 8000; Date.now() < end; await wait(30)) { const x = (await all())?.find(is); if (x) return x; } throw new Error(`never heard: ${is}`); };
  return {
    all, until, wire,
    take(line) { ws = line; line.onMessage((m) => { const x = JSON.parse(m); heard.push(x); if (x.type === 'session.update') wire({ type: 'session.updated' }); }); },
    greeted: () => until((x) => (road === 'google' ? x.event_type === 'input' : x.type === 'response.create')),
    async voice(on) {
      if (inside) return page.evaluate((x) => window.__talk.voice(x), on);
      clearInterval(tone); const say = () => wire({ type: 'response.output_audio.delta', delta: piece });
      if (on) { say(); tone = setInterval(say, 100); }
    },
    async line(who, text) {
      const id = `t${++n}`, words = text.match(/\S+\s*/gu);
      if (road === 'google') { await wire({ event_type: 'output.transcript.start', transcript_id: id, source: who === 'me' ? 'user' : 'model' }); for (const w of words) await wire({ event_type: 'output.transcript.delta', transcript_id: id, transcription_type: 'final', text: w }); }
      else if (road === 'live') for (const [i, w] of words.entries()) await wire({ type: who === 'me' ? 'session.input_transcript.delta' : 'session.output_transcript.delta', delta: w, start_ms: n * 10_000 + i * 200, end_ms: n * 10_000 + i * 200 + 180 });
      // Live 1 tells what it heard, not what it says
      else if (who === 'me') await wire({ type: 'conversation.item.input_audio_transcription.completed', item_id: null, transcript: text });
    },
    async call(call_id, name, args, answers = true) {
      if (road === 'google') await wire({ event_type: 'function_call', call_id, name, arguments: args });
      else await wire({ type: 'response.function_call_arguments.done', call_id, name, arguments: JSON.stringify(args) });
      if (!answers) return wait(300);
      const x = await until((y) => (road === 'google' ? y : y.item)?.call_id === call_id);
      return road === 'google' ? x.result.answer : JSON.parse(x.item.output).answer;
    },
    cost: () => wire(road === 'google' ? { event_type: 'usage_update', usage: { input_tokens_by_modality: [{ modality: 'audio', tokens: 1000 }], output_tokens_by_modality: [{ modality: 'audio', tokens: 500 }] } } : road === 'live' ? { type: 'session.usage.updated', usage: { seconds: 80, active_seconds: 60, paused_seconds: 20 } } : { type: 'openrouter.session.cost', cost_dollars: 0.021, duration_ms: 60_000 }),
    trouble: async () => (road === 'google' ? wire({ event_type: 'error', error: { code: 500, message: 'made up' } }) : inside ? (await wire({ type: 'error', error: { message: 'made up' } }), page.evaluate(() => window.__talk.events.close())) : (wire({ type: 'error', error: { message: 'made up' } }), ws.close({ code: 1011 }))),
    quiet: () => clearInterval(tone),
  };
}

/** The page against a scripted voice: the parts that don't need a real one. */
async function standIn(browser, road) {
  const shots = arg('shots', ''), results = [], shot = (n) => shots && page.screenshot({ path: join(shots, `${road}-${n}.png`) });
  const ok = (what, is) => { results.push(is); console.log(is ? 'ok  ' : 'FAIL', `${road}:`, what); };
  let far, beats = [];
  const page = await open(browser, async (p) => {
    far = farEnd(road, p);
    const json = (path, answer) => p.route(`**${path}`, async (r) => r.fulfill({ json: answer(r.request().postDataJSON()) }));
    await json('/what', () => ({ roads: { [ROADS[road]]: road }, brain: true, search: road !== 'google' }));
    await json('/session', () => ({ id: 'x', token: 'x', model: ROADS[road], voice: 'made-up', left: 4 }));
    await json('/beat', (b) => { beats.push(b); return { stop: false, usd: 0.021, reported: 0.02 }; });
    await json('/why', () => ({ why: '' })); await json('/talk', () => ({}));
    await json('/search', () => ({ text: 'Skyr costs 20 kroner, says a made-up shop.', usd: 0.01 }));
    await p.route('**/coach/v1/messages', (r) => r.fulfill({ status: 402, json: { error: { message: 'made up' } } }));
    await p.routeWebSocket('**/live?*', (ws) => far.take(ws));
  });
  const { line, call } = far, shown = (words, most = 12_000) => page.waitForFunction((w) => new RegExp(w, 'u').test(document.getElementById('state').textContent), words, { timeout: most }).then(() => true, () => false);
  await shot('1-open');
  await page.click('#talk'); await page.waitForSelector('body.live');
  if (road === 'live') {
    ok('is quiet until spoken to', !(await far.all()).length && await shown('Listening'));
    await line('me', 'What do I train today?'); await far.voice(true); ok('is heard, and shows who talks', await shown('Coach is talking')); await line('coach', 'Push, with the bench first.'); await far.voice(false);
    const over = (id) => far.wire({ type: 'session.delegation.created', delegation: { id, target: 'client' }, offset_ms: 0 }), back = (id) => far.until((x) => x.delegation_id === id);
    // the written words come after the handover, as they may in a real talk
    await over('d1'); await wait(150); await line('me', 'Why is my incline press stuck?'); ok('keeps showing the talk while it works', await shown('Looking into it|Listening'));
    const x = await back('d1'); ok('what comes back is given to the voice to say', x.type === 'session.commentary.append' && /did not go through/u.test(x.content));
    await over('d1'); await over('d2'); const y = await back('d2'); ok('nothing new to hand over: says so, and nothing is asked twice', /nothing new/u.test(y.content) && (await far.all()).filter((k) => k.type === 'session.commentary.append').length === 2);
    await line('me', 'I drank half a litre of water.'); await page.waitForSelector('.change.done'); ok('told in passing and not handed over: written down anyway', true);
    const z = await far.until((k) => k.type === 'session.thinking.append' && /Just done/u.test(k.content)); ok('and the voice knows it, without saying it', z.delegation_id === null);
    await page.click('.change button'); await page.waitForSelector('.change.undone'); ok('Undo on the screen, and the voice hears of it', await far.until((k) => /taken back/u.test(k.content ?? '')).then(Boolean));
    await far.wire({ type: 'session.paused' }); ok('shows that it rests', await shown('Resting')); await far.wire({ type: 'session.resumed' }); ok('wakes up', await shown('Listening'));
    await far.cost(); ok('shows what it costs', await shown('cent')); await shot('2-later'); await page.click('#talk'); ok(`ends: ${await page.textContent('#state')}`, await shown('about|under'));
    const asked = (await page.evaluate(() => window.__talk.kept.told)).filter((k) => k.kind === 'said').flatMap((k) => k.lines); ok('passes on both sides, each word once', asked.map((k) => k.who).join() === 'me,coach,me,me' && /stuck/u.test(asked[2].text));
    ok('tells the PC what was used', beats.at(-1).usage.paused_seconds === 20);
    await page.click('#talk'); await page.waitForSelector('body.live'); await far.trouble(); ok('an error is said and the button works again', await shown('made up') && !(await page.getAttribute('body', 'class')));
    await page.context().close();
    return results.every(Boolean);
  }
  ok('says hello first', await far.greeted().then(Boolean));
  if (road !== 'google') {
    const first = (await far.all())[0].session, { tools } = first;
    ok('gets the rules, the facts and the tools', /FACTS/u.test(first.instructions) && ['log_food', 'ask_coach', 'search_web'].every((t) => tools.some((x) => x.name === t)));
    ok('the microphone goes out', await far.until((x) => x.audio?.length > 100 && /append/u.test(x.type)).then(Boolean));
  }
  await far.voice(true); await page.waitForFunction(() => /Coach is talking/u.test(document.getElementById('state').textContent)); ok('is heard, and shows who talks', true);
  if (road === 'realtime') {
    // sound can be ahead of the ear by seconds: on a cut-in the rest of it must not play
    for (let i = 0; i < 30; i++) far.wire({ type: 'response.output_audio.delta', delta: Buffer.from(Int16Array.from({ length: 2400 }, (_, k) => Math.sin(k / 8) * 6000).buffer).toString('base64') });
    await wait(300); await far.voice(false); const from = await page.evaluate(() => performance.now()); far.wire({ type: 'input_audio_buffer.speech_started' }); await wait(1200);
    const kept = await page.evaluate((x) => (window.__talk.sound.at(-1) ?? 0) - x, from); ok(`stops when cut in on (${Math.round(kept)} ms)`, kept < 300);
  }
  await line('coach', 'Hey. How can I help?'); await far.voice(false);
  await line('me', 'I ate five hundred grams of skyr and thirty grams of cornflakes.');
  const answer = await call('1', 'log_food', { foods: [{ food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 }, { food: 'Cornflakes', amount: 30, unit: 'g', kcal: 113, protein: 2 }], meal: 'clock', day: '' });
  ok('logs food and answers', /SAVED[\s\S]*SAVED/u.test(answer)); await line('coach', 'Got it. Sixty eight grams of protein to go.');
  await call('1', 'log_food', { foods: [] }, false); ok('the same call twice is done once', (await page.locator('.change').count()) === 2);
  await shot('2-food');
  await page.locator('.change button').last().click(); await page.waitForSelector('.change.undone'); ok('Undo on the screen', true);
  ok('hears about the Undo', /they undid/u.test(await call('2', 'change_plan', { change: 'swap', routine: 'Push', exercise: 'incline dumbbell press', to: '', when: 'every time', told: 'no' })));
  await line('coach', 'Your incline press has been stuck for six weeks. Want to swap it for the barbell version?'); await wait(400); await shot('3-offer');
  await page.click('.change.offer button'); await page.waitForFunction(() => !document.querySelector('.offer')); ok('a tap says yes', true);
  ok('a broken call does not end the talk', /NOT SAVED/u.test(await call('3', 'log_sets', { exercise: 'zzzz', sets: 1, reps: 5, kg: 50, day: '' })));
  ok('says so when the thinking is out of reach', /NO ANSWER/u.test(await call('4', 'ask_coach', { question: 'Why is my incline press stuck?' })));
  if (road !== 'google') ok('searches the web', /20 kroner/u.test(await call('5', 'search_web', { query: 'price of skyr' })));
  await far.cost(); await page.waitForFunction(() => /cent/u.test(document.getElementById('state').textContent), null, { timeout: 12_000 }).then(() => ok('shows what it costs', true), () => ok('shows what it costs', false));
  await shot('4-later'); await page.click('#talk');
  await page.waitForFunction(() => /about|under/u.test(document.getElementById('state').textContent)); ok(`ends: ${await page.textContent('#state')}`, await page.evaluate(() => window.__talk.kept.told.length > 6)); await shot('5-ended');
  const last = beats.at(-1).usage; ok(`tells the PC what was used: ${JSON.stringify(last)}`, road === 'google' ? last.input_tokens_by_modality.length === 1 : last.line === 0.021 && last.extra === 0.01);
  await page.click('#talk'); await page.waitForSelector('body.live'); await far.trouble(); await page.waitForFunction(() => /made up/u.test(document.getElementById('state').textContent)); ok('an error is said and the button works again', !(await page.getAttribute('body', 'class')));
  far.quiet(); await page.context().close();
  return results.every(Boolean);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
try {
  if (STAND_IN) { let good = true; for (const road of Object.keys(ROADS)) good = await standIn(browser, road) && good; process.exitCode = good ? 0 : 1; }
  else {
    const only = String(arg('only', '')).split(',').filter(Boolean), noise = arg('noise') && readFileSync(arg('noise')).toString('base64'), all = [];
    const some = Object.entries(TALKS).filter(([name]) => !only.length || only.includes(name)), todo = arg('one-call') ? [[some.map(([name]) => name).join('+'), some.flatMap(([, lines]) => lines)]] : some;
    const one = async ([name, lines]) => {
      const page = await open(browser), r = await talk(page, name, lines, noise).catch(async (x) => ({ name, failed: String(x.message ?? x), state: await page.textContent('#state').catch(() => '') }));
      await page.context().close(); all.push(r);
      console.log([`== ${name} ${r.failed ? `FAILED ${r.failed} ${r.state}` : `${r.seconds} s, $${r.usd?.toFixed(4)} (reported $${r.reported?.toFixed(4)})`}`,
        ...(r.lines ?? []).map((l) => `   "${l.say}" first sound ${l.firstSoundMs} ms, spoke ${l.spokeMs} ms${l.keptTalkingMs === undefined ? '' : `, kept talking ${l.keptTalkingMs} ms`}`),
        ...(r.wants ?? []).map((w) => `   ${w.ok ? 'ok  ' : 'MISS'} ${w.tool}`),
        ...(r.told ?? []).map((t) => `     ${t.at} ${t.kind} ${t.kind === 'tool' ? `${t.name} ${JSON.stringify(t.args)} -> ${t.answer.slice(0, 160).replaceAll('\n', ' / ')}` : t.kind === 'said' ? `${t.id ? 'handed over' : 'heard'}: ${t.lines.map((x) => `${x.who}: ${x.text}`).join(' | ')}` : t.text ?? ''}`)].join('\n'));
      if (arg('out')) writeFileSync(arg('out'), JSON.stringify(all, null, 1));
    };
    await Promise.all(Array.from({ length: Number(arg('at-once', 3)) }, async () => { while (todo.length) await one(todo.shift()); }));
    if (all.some((r) => r.failed)) process.exitCode = 1;
  }
} finally { await browser.close(); }
