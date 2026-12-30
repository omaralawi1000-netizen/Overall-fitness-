// The one repeatable, signed Android build of Aven 2 (Stage 0, docs/native-app.md "Signed builds").
// Double-click build-signed.bat, or: node tools/native-app/build-signed.mjs [options]
//
//   --profile <name>   which key and app id: "sample" (the public sample key and dev.aven2.app, the same as the
//                      build on Omar's phone today) or a profile file <name>.properties in the key folder
//                      (default "test", a throwaway private key under its own app id)
//   --install <serial> install on that emulator afterwards (emulators only: phone installs stay with run.bat)
//   --commit <ref>     build this commit (default HEAD); the source always comes from git, never the working tree
//   --abi <abi>        arm64-v8a (the phone, default) or x86_64 (default with --install)
//   --version-code <n> the build's version number (default the config's); a full install needs it to go up
//   --and-newer        afterwards also build the same commit with the next version number (<name>-newer.apk), for the
//                      rehearsal that installs a newer version over a running app. A minute more, not a second build.
//   --proof            emulator rehearsals only: the backup proof runner (src/native/data/proofRunner.ts) in a
//                      build of another profile; the test profile has it already. Never for his phone.
//   --as-built         rehearsal builds only: build the commit with exactly its locked packages and skip Expo's
//                      version check, which compares them with Expo's list as it is today (the build on his
//                      phone, and E8c's builds, which must match the build the rehearsals ran on)
//   --plain-sky        build without the pictures of Home's places (GitHub has none). Without this the build stops when
//                      they are missing: such an app went on the OnePlus, and its Home was black at every start (28 Dec)
//   --make-test-key   create the throwaway "test" profile (key and passwords) if it does not exist, then stop
//
// Folders: the build in AVEN_BUILD_DIR (default D:\aven2-build\signed), keys in AVEN_KEY_DIR
// (default %USERPROFILE%\.aven2-keys). Neither is ever inside the repository. Passwords are never printed.
// It also runs on Linux (GitHub's machines, docs/native-app.md "The build on GitHub"): the same steps, with the build
// in ~/aven2-build/signed and Gradle's own folder unless the variables say otherwise.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const BUILD = process.env.AVEN_BUILD_DIR || (WIN ? 'D:\\aven2-build\\signed' : join(homedir(), 'aven2-build', 'signed'));
const KEYS = process.env.AVEN_KEY_DIR || join(homedir(), '.aven2-keys');
const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const BUILD_TOOLS = join(SDK, 'build-tools', '37.0.0');
const ADB = join(SDK, 'platform-tools', WIN ? 'adb.exe' : 'adb');
const GRADLE_HOME = process.env.GRADLE_USER_HOME || (WIN ? 'D:\\aven2-build\\gradle-home' : join(homedir(), '.gradle'));
const AAPT2 = join(BUILD_TOOLS, WIN ? 'aapt2.exe' : 'aapt2');
// What the app shares with the rest of the repo, in the same folder layout (the same list as run.bat).
const SOURCES = ['src/native', 'src/motion', 'src/engine', 'src/coach', 'src/food', 'src/home', 'src/progress', 'src/health', 'src/contracts'];
// The public key in the React Native template that Expo's prebuild signs release builds with today.
const SAMPLE = { appId: 'dev.aven2.app', storeFile: null };

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(name);

const say = (s) => console.log(s);
const fail = (s) => {
  console.error(`\nSTOPPED: ${s}\n`);
  process.exit(1);
};
const run = (cmd, argv, o = {}) => {
  const r = spawnSync(cmd, argv, { stdio: o.capture ? 'pipe' : 'inherit', encoding: 'utf8', shell: o.shell ?? false, cwd: o.cwd, env: { ...process.env, ...o.env } });
  if (r.status !== 0 && !o.allowFail) fail(`${o.what || cmd} failed (exit ${r.status}).${o.capture ? `\n${r.stdout}\n${r.stderr}` : ''}`);
  return r;
};
const out = (cmd, argv, o = {}) => run(cmd, argv, { ...o, capture: true }).stdout.trim();
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readProps = (file) => Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('='))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));

// ---- the throwaway test key -------------------------------------------------------------------------------
if (flag('--make-test-key')) {
  const props = join(KEYS, 'test.properties');
  if (existsSync(props)) { say(`The test key already exists: ${props}`); process.exit(0); }
  mkdirSync(KEYS, { recursive: true });
  const pw = randomBytes(18).toString('base64url');
  const store = join(KEYS, 'test.jks');
  run('keytool', ['-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-alias', 'aven2-test', '-keyalg', 'RSA', '-keysize', '4096',
    '-validity', '10000', '-dname', 'CN=Aven 2 throwaway test key', '-storepass', pw, '-keypass', pw], { what: 'keytool', capture: true });
  writeFileSync(props, [
    '# Throwaway key for emulator proofs only. Never install a build signed with it on Omar\'s phone.',
    'appId=dev.aven2.test',
    `storeFile=${store.replaceAll('\\', '/')}`,
    `storePassword=${pw}`,
    'keyAlias=aven2-test',
    `keyPassword=${pw}`,
    '',
  ].join('\n'));
  say(`Made the throwaway test key: ${store} (passwords in ${props}, not printed).`);
  process.exit(0);
}

// ---- 1. tools, checked against Expo SDK 58's supported list (docs/native-app.md "Pinned versions") ---------
const nodeV = process.versions.node.split('.').map(Number);
const nodeOk = (nodeV[0] === 22 && nodeV[1] >= 13) || (nodeV[0] === 24 && nodeV[1] >= 3) || (nodeV[0] >= 26 && nodeV[0] % 2 === 0);
if (!nodeOk) fail(`Node ${process.versions.node} is not one Expo SDK 58 supports (22.13+, 24.3+, or an even 26+).`);
const javaV = spawnSync('java', ['-version'], { encoding: 'utf8' }).stderr || '';
if (!/version "17\./.test(javaV)) fail(`React Native 0.88 wants JDK 17; found: ${javaV.split('\n')[0] || 'no java'}.`);
for (const p of [join(SDK, 'platforms', 'android-37.0'), BUILD_TOOLS]) if (!existsSync(p)) fail(`Missing in the Android SDK: ${p}`);

// ---- 2. profile: which key and app id ---------------------------------------------------------------------
const profileName = opt('--profile', 'test');
let profile;
if (profileName === 'sample') profile = { ...SAMPLE };
else {
  const file = join(KEYS, `${profileName}.properties`);
  if (!existsSync(file)) fail(`No key profile "${profileName}" (${file}). For the throwaway one: build-signed.bat --make-test-key`);
  profile = readProps(file);
  for (const k of ['appId', 'storeFile', 'storePassword', 'keyAlias', 'keyPassword']) if (!profile[k]) fail(`${file} has no ${k}.`);
  if (profile.appId === SAMPLE.appId) fail('A private key never signs dev.aven2.app: that id belongs to the build on Omar\'s phone (sample key).');
}
// The workout core's adb door (crash points, direct requests) goes only into throwaway test builds, never into a build
// for his phone: on by default for the test profile, off for every other.
const testDoor = profileName === 'test' && !flag('--no-door');
const proof = testDoor || flag('--proof');
const versionCode = opt('--version-code', null);
if (versionCode !== null && !/^[1-9]\d{0,8}$/.test(versionCode)) fail(`--version-code takes a whole number, not ${versionCode}.`);
const install = opt('--install', null);
if (install && !/^emulator-\d+$/.test(install)) fail('--install takes an emulator serial (emulator-NNNN). Phone installs stay with run.bat.');
const abi = opt('--abi', install ? 'x86_64' : 'arm64-v8a');
if (!['arm64-v8a', 'x86_64'].includes(abi)) fail(`Unknown --abi ${abi}.`);

const pictures = createRequire(import.meta.url)('../../src/native/plugins/homePictures.js')();
if (pictures.missing && !flag('--plain-sky')) fail(`Home's pictures: ${pictures.missing}. Unpack home-pictures.zip (shared folder, aven2/home-app-pictures-2026-12-23), point AVEN_PLACES_DIR at that folder and build again. Only a rehearsal that never shows Home may go without: --plain-sky.`);

// ---- 3. the exact commit's source, from git ---------------------------------------------------------------
const commit = out('git', ['rev-parse', `${opt('--commit', 'HEAD')}^{commit}`], { cwd: REPO, what: 'git rev-parse' });
// an older commit may not have every folder yet (src/contracts came with the native core)
const sources = SOURCES.filter((p) => out('git', ['ls-tree', '--name-only', commit, p], { cwd: REPO }));
const hasCore = !!out('git', ['ls-tree', '--name-only', commit, 'src/native/modules/aven-core'], { cwd: REPO });
const dirty = out('git', ['status', '--porcelain', '--', ...sources], { cwd: REPO });
say(`Building commit ${commit} (profile ${profileName}, ${abi}) in ${BUILD}`);
if (dirty) say('  Note: uncommitted changes under src/ are NOT in this build; it builds the commit only.');
const nm = join(BUILD, 'src', 'native', 'node_modules');
const fresh = join(BUILD, 'source');
mkdirSync(BUILD, { recursive: true });
rmSync(fresh, { recursive: true, force: true });
mkdirSync(fresh);
run('git', ['archive', '--format=tar', '-o', join(fresh, 'source.tar'), commit, ...sources], { cwd: REPO, what: 'git archive' });
run('tar', ['-xf', 'source.tar'], { cwd: fresh, what: 'tar' }); // relative: GNU tar reads "D:" as a host
rmSync(join(fresh, 'source.tar'));
// Mirror the commit over the build's source, keeping only the installed packages and the generated Android project
// (both rebuilt below when needed). robocopy exits 0-7 when it worked, 8 and up on failure.
// The generated project is excluded by its full path: excluding every folder named "android" also dropped the core
// module's own android folder (src/native/modules/aven-core/android).
if (WIN) {
  const mirror = spawnSync('robocopy', [join(fresh, 'src'), join(BUILD, 'src'), '/mir', '/xd', 'node_modules', join(BUILD, 'src', 'native', 'android'), join(BUILD, 'src', 'native', '.expo'), '/njh', '/njs', '/nfl', '/ndl', '/np'], { encoding: 'utf8' });
  if (mirror.status === null || mirror.status >= 8) fail(`Copying the source failed (robocopy ${mirror.status}).
${mirror.stdout}`);
} else {
  const kept = ['node_modules', 'android', '.expo'].map((d) => join(BUILD, 'src', 'native', d));
  const clear = (dir) => {
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir).map((n) => join(dir, n))) {
      if (f === join(BUILD, 'src', 'native')) clear(f);
      else if (!kept.includes(f)) rmSync(f, { recursive: true, force: true });
    }
  };
  clear(join(BUILD, 'src'));
  cpSync(join(fresh, 'src'), join(BUILD, 'src'), { recursive: true });
}
rmSync(fresh, { recursive: true, force: true });
const app = join(BUILD, 'src', 'native');
const lock = readFileSync(join(app, 'package-lock.json'));
const lockHash = sha256(lock);
const lockMark = join(BUILD, 'installed-lock.sha256');

// ---- 4. packages exactly as locked, then Expo's own version check -----------------------------------------
if (!existsSync(nm) || !existsSync(lockMark) || readFileSync(lockMark, 'utf8') !== lockHash) {
  say('Installing the packages exactly as the lock file says (npm ci)...');
  rmSync(lockMark, { force: true });
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: app, shell: true, what: 'npm ci' });
  writeFileSync(lockMark, lockHash);
}
if (flag('--as-built')) say('Expo\'s version check skipped (--as-built: this commit is rebuilt as it was).');
else {
  say('Checking every package against Expo SDK 58 (expo install --check)...');
  run('npx', ['expo', 'install', '--check'], { cwd: app, shell: true, what: 'Expo\'s version check' });
}
say('Checking the types...');
run('npx', ['tsc', '--noEmit'], { cwd: app, shell: true, what: 'Type check' });

// ---- 5. the Android project, generated fresh from the config every time ----------------------------------
say('Making the Android project from scratch (expo prebuild --clean)...');
run('npx', ['expo', 'prebuild', '-p', 'android', '--clean', '--no-install'], { cwd: app, shell: true, what: 'Prebuild' });
const android = join(app, 'android');
const sdkF = SDK.replaceAll('\\', '/');
let local = `sdk.dir=${sdkF}\n`;
if (existsSync(join(SDK, 'cmake', '3.31.6'))) local += `cmake.dir=${sdkF}/cmake/3.31.6\n`;
writeFileSync(join(android, 'local.properties'), local);
if (profile.storeFile) {
  const gradleFile = join(android, 'app', 'build.gradle');
  const g = readFileSync(gradleFile, 'utf8');
  if (!g.includes(`applicationId '${SAMPLE.appId}'`)) fail('build.gradle no longer has the expected applicationId line; check the template.');
  writeFileSync(gradleFile, g.replace(`applicationId '${SAMPLE.appId}'`, `applicationId '${profile.appId}'`));
  // its own name too, so on his phone it never reads as his real app in recent apps or Active apps
  const stringsFile = join(android, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  const s = readFileSync(stringsFile, 'utf8');
  if (!/<string name="app_name">[^<]*<\/string>/.test(s)) fail('strings.xml has no app_name; check the template.');
  writeFileSync(stringsFile, s.replace(/<string name="app_name">[^<]*<\/string>/, `<string name="app_name">Aven 2 test</string>`));
  // AGP's injected signing: overrides the template's sample key for this build only, from this build folder.
  appendFileSync(join(android, 'gradle.properties'), [
    '', '# Added by build-signed.mjs for this build only',
    `android.injected.signing.store.file=${profile.storeFile}`,
    `android.injected.signing.store.password=${profile.storePassword}`,
    `android.injected.signing.key.alias=${profile.keyAlias}`,
    `android.injected.signing.key.password=${profile.keyPassword}`, '',
  ].join('\n'));
}

if (versionCode) {
  const gradleFile = join(android, 'app', 'build.gradle');
  const g = readFileSync(gradleFile, 'utf8');
  if (!/versionCode \d+/.test(g)) fail('build.gradle no longer has a versionCode line; check the template.');
  writeFileSync(gradleFile, g.replace(/versionCode \d+/, `versionCode ${versionCode}`));
}
if (testDoor) appendFileSync(join(android, 'gradle.properties'), '\n# Test build: the workout core\'s adb door (src/native/modules/aven-core)\navenCoreTestDoor=true\n');

// ---- 6. build -----------------------------------------------------------------------------------------------
say(`Building the release app and running the workout core's rule tests (Gradle)${testDoor ? ', with the test door' : ''}...`);
// Four workers: with every core busy, Skia's C++ ran the PC out of memory beside the emulators (6 Dec).
// No daemon: a daemon left running holds files in node_modules open, and other threads share the Gradle cache.
const gradle = (...tasks) => run(join(android, WIN ? 'gradlew.bat' : 'gradlew'), [...(WIN ? [] : ['--init-script', join(REPO, 'tools', 'native-app', 'mirror.init.gradle')]), '--console=plain', '-q', '--no-daemon', '--max-workers=4', `-PreactNativeArchitectures=${abi}`, ...tasks],
  { cwd: android, shell: WIN, what: 'Gradle build', env: { GRADLE_USER_HOME: GRADLE_HOME, EXPO_PUBLIC_AVEN_PROOF: proof ? '1' : '0', EXPO_PUBLIC_AVEN_PLAIN_SKY: pictures.missing ? '1' : '0' } });
gradle(':app:assembleRelease', ...(hasCore ? [':aven-core:testDebugUnitTest'] : []));
const builtApk = join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(builtApk)) fail('Gradle finished but there is no app-release.apk.');

// ---- 7. verify what was built: signature, id, version, backup settings --------------------------------------
const certs = out(join(BUILD_TOOLS, WIN ? 'apksigner.bat' : 'apksigner'), ['verify', '--verbose', '--print-certs', builtApk], { shell: WIN, what: 'apksigner verify' });
// apksigner names the signer by scheme ("V2 Signer: certificate ...") or as "Signer #1"; one signer is expected.
if (!/Number of signers: 1$/m.test(certs)) fail(`Expected exactly one signer:
${certs}`);
const certSha = (certs.match(/certificate SHA-256 digest: ([0-9a-f]{64})/) || [])[1];
const certDn = (certs.match(/certificate DN: (.+)/) || [])[1];
const schemes = [...certs.matchAll(/Verified using (v[\d.]+) scheme \(.*?\): true/g)].map((m) => m[1]);
if (!certSha) fail(`apksigner did not report a certificate:\n${certs}`);
let expected;
if (profile.storeFile) {
  const der = execFileSync('keytool', ['-exportcert', '-keystore', WIN ? profile.storeFile.replaceAll('/', '\\') : profile.storeFile, '-alias', profile.keyAlias, '-storepass', profile.storePassword]);
  expected = sha256(der);
} else {
  expected = sha256(execFileSync('keytool', ['-exportcert', '-keystore', join(android, 'app', 'debug.keystore'), '-alias', 'androiddebugkey', '-storepass', 'android']));
}
if (certSha !== expected) fail(`Signed with the wrong key: ${certSha}, expected ${expected}.`);
const badging = out(AAPT2, ['dump', 'badging', builtApk], { what: 'aapt2 badging' });
const pkg = badging.match(/package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/) || [];
if (pkg[1] !== profile.appId) fail(`The app id is ${pkg[1]}, expected ${profile.appId}.`);
const sdkLevels = { min: (badging.match(/minSdkVersion:'(\d+)'/) || [])[1], target: (badging.match(/targetSdkVersion:'(\d+)'/) || [])[1] };
const manifest = out(AAPT2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', builtApk], { what: 'aapt2 xmltree' });
const attr = (name) => { const m = manifest.match(new RegExp(`android:${name}\\(0x[0-9a-f]+\\)=(\\S+)`)); return m ? m[1] : null; };
const backup = { allowBackup: attr('allowBackup'), fullBackupContent: attr('fullBackupContent'), dataExtractionRules: attr('dataExtractionRules') };

// ---- 8. record ----------------------------------------------------------------------------------------------
const rn = (p) => { try { return JSON.parse(readFileSync(join(app, 'node_modules', p, 'package.json'), 'utf8')).version; } catch { return null; } };
const toml = readFileSync(join(app, 'node_modules', 'react-native', 'gradle', 'libs.versions.toml'), 'utf8');
const tv = (k) => (toml.match(new RegExp(`^${k} = "([^"]+)"`, 'm')) || [])[1];
const wrapper = readFileSync(join(android, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8').match(/gradle-([\d.]+)-bin/);
const apkBytes = readFileSync(builtApk);
const record = {
  builtAt: new Date().toISOString(),
  commit, profile: profileName, testDoor, proof, appId: pkg[1], versionCode: pkg[2], versionName: pkg[3], abi,
  sdk: { ...sdkLevels, compile: tv('compileSdk'), buildTools: tv('buildTools'), ndk: tv('ndkVersion') },
  certificate: { sha256: certSha, dn: certDn, schemes },
  backup,
  apkSha256: sha256(apkBytes),
  lockSha256: lockHash,
  tools: { node: process.versions.node, java: javaV.split('\n')[0], gradle: wrapper && wrapper[1], agp: tv('agp'), kotlin: tv('kotlin') },
  packages: Object.fromEntries(['expo', 'react-native', 'react', 'react-native-reanimated', 'react-native-worklets', 'react-native-gesture-handler',
    '@shopify/react-native-skia', 'expo-blur', 'expo-sqlite', 'react-native-webview'].map((p) => [p, rn(p)])),
};
const outDir = join(BUILD, 'out');
mkdirSync(outDir, { recursive: true });
const name = `aven2-${profileName}-${commit.slice(0, 7)}${versionCode ? `-v${versionCode}` : ''}${proof && !testDoor ? '-proof' : ''}-${abi}`;
copyFileSync(builtApk, join(outDir, `${name}.apk`));
writeFileSync(join(outDir, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`);
say(`\nBuilt and verified: ${join(outDir, `${name}.apk`)}`);
say(`  app id ${record.appId}, version ${record.versionName} (${record.versionCode}), target SDK ${sdkLevels.target}`);
say(`  certificate SHA-256 ${certSha} (${schemes.join(', ')})`);
say(`  backup: ${JSON.stringify(backup)}`);
say(`  record: ${join(outDir, `${name}.json`)}`);
if (flag('--and-newer')) {
  const gradleFile = join(android, 'app', 'build.gradle');
  writeFileSync(gradleFile, readFileSync(gradleFile, 'utf8').replace(/versionCode \d+/, `versionCode ${Number(record.versionCode) + 1}`));
  gradle(':app:assembleRelease');
  copyFileSync(builtApk, join(outDir, `${name}-newer.apk`));
  say(`The same with version number ${Number(record.versionCode) + 1}: ${join(outDir, `${name}-newer.apk`)}`);
}

// ---- 9. install on an emulator ------------------------------------------------------------------------------
if (install) {
  const state = spawnSync(ADB, ['-s', install, 'get-state'], { encoding: 'utf8' }).stdout.trim();
  if (state !== 'device') fail(`Emulator ${install} is not running.`);
  say(`Installing on ${install}...`);
  run(ADB, ['-s', install, 'install', '-r', join(outDir, `${name}.apk`)], { what: 'adb install' });
  run(ADB, ['-s', install, 'shell', 'am', 'start', '-W', '-n', `${record.appId}/${SAMPLE.appId}.MainActivity`], { what: 'starting the app' });
  say(`Installed and opened on ${install}.`);
}
