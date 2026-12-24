// Builds the pretend watch (Main.java) for the emulator, with Android's own tools and a key made here and thrown away.
//   node tools/native-app/fake-watch/build.mjs <out.apk>
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SDK = process.env.ANDROID_HOME, out = resolve(process.argv[2]), here = import.meta.dirname;
const newest = (dir) => join(SDK, dir, readdirSync(join(SDK, dir)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1));
const tool = (name) => join(newest('build-tools'), name), jar = join(newest('platforms'), 'android.jar');
const tmp = mkdtempSync(join(tmpdir(), 'fake-watch-'));
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: tmp, stdio: 'inherit' });
run(tool('aapt2'), 'link', '-I', jar, '--manifest', join(here, 'AndroidManifest.xml'), '-o', 'raw.apk');
run('javac', '-nowarn', '--release', '17', '-cp', jar, '-d', 'classes', join(here, 'Main.java'));
const classes = readdirSync(join(tmp, 'classes'), { recursive: true }).filter((f) => f.endsWith('.class')).map((f) => join('classes', f));
run(tool('d8'), '--min-api', '34', '--lib', jar, '--output', '.', ...classes);
run('zip', '-q', 'raw.apk', 'classes.dex');
run(tool('zipalign'), '-f', '4', 'raw.apk', 'aligned.apk');
run('keytool', '-genkeypair', '-keystore', 'key.jks', '-storepass', 'throwaway', '-alias', 'k', '-keyalg', 'RSA', '-dname', 'CN=fake', '-validity', '30');
run(tool('apksigner'), 'sign', '--ks', 'key.jks', '--ks-pass', 'pass:throwaway', '--out', 'signed.apk', 'aligned.apk');
cpSync(join(tmp, 'signed.apk'), out);
rmSync(tmp, { recursive: true });
