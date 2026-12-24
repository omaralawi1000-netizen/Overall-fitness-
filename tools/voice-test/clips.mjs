#!/usr/bin/env node
// Makes the recorded speech for try.mjs, free and on this PC: every line of talks.mjs said by a speech program (Piper), and three
// kinds of noise to play under it. Needs ffmpeg and Piper (python -m venv v; v/bin/pip install piper-tts), and downloads the voices once.
//   node tools/voice-test/clips.mjs <piper program> <folder to fill>
// Speakers: ryan (American), alan (British), dane (a Danish voice reading English, the closest to a Danish accent).
// Noise: people.wav (three people talking), music.wav (a beat), gym.wav (both, with plates and an air vent).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TALKS } from './talks.mjs';

const [, , PIPER, OUT] = process.argv;
if (!OUT) { console.log('node clips.mjs <piper program> <folder>'); process.exit(1); }
const VOICES = { ryan: 'en/en_US/ryan/medium/en_US-ryan-medium', alan: 'en/en_GB/alan/medium/en_GB-alan-medium', dane: 'da/da_DK/talesyntese/medium/da_DK-talesyntese-medium', amy: 'en/en_US/amy/medium/en_US-amy-medium' };
const file = (v) => join(OUT, 'voices', `${VOICES[v].split('/').pop()}.onnx`);
mkdirSync(join(OUT, 'voices'), { recursive: true });
for (const v of Object.keys(VOICES)) for (const end of ['', '.json']) if (!existsSync(file(v) + end)) {
  const r = await fetch(`https://huggingface.co/rhasspy/piper-voices/resolve/main/${VOICES[v]}.onnx${end}`);
  if (!r.ok) throw new Error(`${v}: ${r.status}`);
  writeFileSync(file(v) + end, Buffer.from(await r.arrayBuffer()));
}
const say = (v, text, to, pace = 1) => execFileSync(PIPER, ['-m', file(v), '-f', to, '--length-scale', String(pace)], { input: text, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, PYTHONUTF8: '1' } });
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);

const lines = new Map(Object.values(TALKS).flat().map((l) => [l.clip, l.say]));
for (const v of ['ryan', 'alan', 'dane']) {
  mkdirSync(join(OUT, v), { recursive: true });
  for (const [clip, text] of lines) {
    const raw = join(OUT, 'raw.wav'), to = join(OUT, v, `${clip}.wav`);
    if (existsSync(to)) continue;
    say(clip === 'danish' ? 'dane' : v, text, raw);
    // no silence at either end, so "the last word" is really the end of the file; one loudness for all
    ffmpeg('-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-20:TP=-2', '-ar', '48000', '-ac', '1', to);
  }
}
const CHAT = [
  ['amy', 'So I told him, no, you had three sets left, and he just walked off. Can you believe that? Then he comes back ten minutes later and asks if I am done with the bench. I said I ate chicken at noon and I am not moving. Did you log your run yesterday? I did eight kilometres and my legs are gone.'],
  ['alan', 'Two more, come on, push. Good. Rack it. Right, add ten kilos and we go again. You need to eat more, mate, honestly. What did you have for lunch? A sandwich is not lunch. Take a protein shake after this and rest two minutes.'],
  ['ryan', 'Yeah the game was crazy last night, they scored twice at the end. Are you coming on Friday? Bring your brother. No, the other one. Hey, is anybody using this machine? Start the timer for me. Okay, cool, I will take the cable one then.'],
];
CHAT.forEach(([v, text], i) => say(v, text, join(OUT, `chat${i}.wav`), 0.95));
const S = 30, chat = CHAT.flatMap((_, i) => ['-stream_loop', '-1', '-i', join(OUT, `chat${i}.wav`)]);
const talk = `[0]atrim=0:${S},volume=1[a];[1]adelay=1700,atrim=0:${S},volume=.8[b];[2]adelay=600,atrim=0:${S},volume=.7[c];[a][b][c]amix=3:normalize=0,aecho=.8:.6:40|90:.3|.2,lowpass=5000`;
const end = ['-t', String(S), '-ar', '48000', '-ac', '1'];
ffmpeg(...chat, '-filter_complex', `${talk},loudnorm=I=-20[o]`, '-map', '[o]', ...end, join(OUT, 'people.wav'));
// 124 beats a minute: a kick, a hi-hat between and a bass line of four notes
const beat = "0.9*sin(2*PI*(50+90*exp(-30*mod(t,0.4839)))*mod(t,0.4839))*exp(-7*mod(t,0.4839))+0.18*(random(0)*2-1)*exp(-45*mod(t+0.242,0.4839))+0.35*sin(2*PI*(55+11*mod(floor(t/1.9355),4))*t)+0.12*sin(2*PI*(440+88*mod(floor(t/0.9677),3))*t)";
ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${beat}':s=48000:d=${S}`, '-af', 'loudnorm=I=-20', ...end, join(OUT, 'music.wav'));
const clank = "(sin(2*PI*1830*t)+.7*sin(2*PI*2710*t)+.5*sin(2*PI*4120*t))*exp(-9*mod(t,3.7))*.5+(random(0)*2-1)*.05";
ffmpeg('-i', join(OUT, 'people.wav'), '-i', join(OUT, 'music.wav'), '-f', 'lavfi', '-i', `aevalsrc='${clank}':s=48000:d=${S}`, '-filter_complex', '[0]volume=.7[a];[1]volume=.8[b];[2]volume=.6[c];[a][b][c]amix=3:normalize=0,loudnorm=I=-20[o]', '-map', '[o]', ...end, join(OUT, 'gym.wav'));
console.log(`${lines.size} lines by 3 speakers, 3 kinds of noise, in ${OUT}`);
