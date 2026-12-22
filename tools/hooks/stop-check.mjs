// Verify app changes at the end of a Claude session turn.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const APP_PATHS = [
  'src', 'site', 'public', 'exam', 'tests', 'tools', '.github/workflows',
  'index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'knip.json',
];

function input() {
  try {
    return JSON.parse(readFileSync(0, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function appFingerprint(root) {
  // Compare the files verified by the app checks, including already-dirty files.
  // This also catches committed changes without making docs-only commits dirty.
  const paths = git(root, 'ls-files', '-c', '-o', '--exclude-standard', '-z', '--', ...APP_PATHS);
  const files = [...new Set(paths.split('\0').filter(Boolean))].sort();
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file).update('\0');
    try {
      const absolute = join(root, file);
      const entry = lstatSync(absolute);
      if (entry.isSymbolicLink()) {
        hash.update('link\0').update(readlinkSync(absolute));
      } else {
        hash.update('file\0').update(readFileSync(absolute));
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      hash.update('missing');
    }
    hash.update('\0');
  }
  return hash.digest('hex');
}

function storedValue(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function main() {
  const payload = input();
  const start = process.argv.includes('--start');
  if (!start && payload.stop_hook_active) return;

  const root = git(process.cwd(), 'rev-parse', '--show-toplevel').trim();
  const gitDir = git(root, 'rev-parse', '--absolute-git-dir').trim();
  const cache = join(gitDir, 'aven-verify');
  const id = typeof payload.session_id === 'string' ? payload.session_id : '';
  const session = /^[A-Za-z0-9_-]+$/.test(id) ? join(cache, 'session-' + id) : null;

  if (start && (!session || existsSync(session))) return;
  const before = appFingerprint(root);
  mkdirSync(cache, { recursive: true });

  if (start) {
    // Resume and compaction preserve the initial app baseline.
    try {
      writeFileSync(session, before, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    return;
  }

  const verified = join(cache, 'verified');
  if ((session && storedValue(session) === before) || storedValue(verified) === before) return;

  const result = spawnSync('npm', ['run', 'verify'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    const details = result.error?.message ?? ((result.stdout ?? '') + (result.stderr ?? ''));
    throw new Error('npm run verify failed. Fix it before saying done.\n' + details.slice(-3000));
  }
  if (appFingerprint(root) !== before) {
    throw new Error('App files changed during verification. Re-run the checks for the current files.');
  }
  writeFileSync(verified, before);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
