import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { heldoutCases } from '../../exam/v2/heldout';

it('refuses changed held-out bytes before the private case module is evaluated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aven-case-seal-'));
  try {
    const fixture = 'export const HELDOUT = [];';
    writeFileSync(join(dir, 'HELDOUT.sha256'), createHash('sha256').update(fixture).digest('hex') + '  cases-heldout-v3.ts\n');
    writeFileSync(join(dir, 'cases-heldout.ts'), "throw new Error('module should never run');");
    await expect(heldoutCases(dir)).rejects.toThrow('differs from the sealed SHA-256');
    writeFileSync(join(dir, 'cases-heldout.ts'), fixture);
    expect(await heldoutCases(dir)).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
