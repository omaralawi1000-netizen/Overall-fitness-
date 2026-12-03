import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ledger } from '../../exam/providers';
import { runCase } from '../../exam/v2/run-case';
import { CASES } from '../../exam/v2/cases';
import { COACH_BRAINS } from '../../src/coach/brains';

describe('the deployed Coach exam setup', () => {
  it('uses the real on-device route and evidence even when a model would return a different answer', async () => {
    const dry = vi.fn(() => { throw Error('A local measurement should never require a provider'); });
    const c = { ...CASES[0], turns: [{ text:'Log 500 ml water' }], code:{done:['log_water']} };
    const r = await runCase(c, {name:'app', mode:'app', ...COACH_BRAINS}, {purpose:'test',dry,more:true,ledger:new Ledger(join(mkdtempSync(join(tmpdir(),'aven-exam-')),'log.jsonl'),1)});
    expect(dry).not.toHaveBeenCalled(); expect(r.turns[0].model).toBe('on-device');
    expect(r.turns[0].shown?.did[0].proposal).toEqual({name:'log_water',ml:500,day:c.now.slice(0,10)});
    expect(r.turns[0].more).toBeUndefined();
  });
});
