import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { call, callBatch, estimate, Ledger, PRICES } from '../../exam/providers';

PRICES['gemini-test-guard'] = { in: 0, out: 1000, cacheRead: 0, search: 0, until: '9999-12-31' };
const model = 'gemini-test-guard', body = { contents: [], generationConfig: { maxOutputTokens: 750, thinkingConfig: { thinkingBudget: 0 } } };
const dir = () => mkdtempSync(join(tmpdir(), 'aven-ledger-test-'));

describe('durable exam reservations', () => {
  it('only dispatches one of two simultaneous 75-cent calls on the same one-dollar ledger in separate Node processes', async () => {
    const file = join(dir(), 'ledger.jsonl');
    const script = `
      import { call, Ledger, PRICES } from '${new URL('../../exam/providers.ts', import.meta.url).href}';
      const model=${JSON.stringify(model)}, body=${JSON.stringify(body)};
      PRICES[model]=${JSON.stringify(PRICES[model])};
      const ledger=new Ledger(process.argv[1],1);
      console.log('ready'); process.stdin.once('data',async()=>{
        let dispatched=false;
        try {
          await call(model,body,{ledger,purpose:'parallel',fetchFn:async()=>{
            dispatched=true; await new Promise(r=>setTimeout(r,150));
            return {status:200,json:async()=>({candidates:[{content:{parts:[{text:'ok'}]}}],usageMetadata:{candidatesTokenCount:750}})};
          }});
          console.log('saved');
        } catch(e) { console.log((dispatched?'sent ':'')+e.constructor.name); }
        process.stdin.destroy();
      });`;
    const launch = () => {
      const proc = spawn(process.execPath, ['--experimental-transform-types', '--input-type=module', '-e', script, file]);
      let output = '', errors = '';
      proc.stdout.on('data', chunk => { output += chunk; }); proc.stderr.on('data', chunk => { errors += chunk; });
      const ready = new Promise<void>((resolve, reject) => {
        proc.stdout.on('data', () => { if (output.includes('ready')) resolve(); });
        proc.on('exit', () => { if (!output.includes('ready')) reject(new Error(errors)); });
      });
      const done = new Promise<string>((resolve, reject) => {
        proc.on('error', reject); proc.on('exit', code => code ? reject(new Error(errors)) : resolve(output.trim().split('\n').at(-1)!));
      });
      return { proc, ready, done };
    };
    const children = [launch(), launch()];
    try {
      await Promise.all(children.map(c => c.ready));
      for (const c of children) c.proc.stdin.end('go');
      expect((await Promise.all(children.map(c => c.done))).sort()).toEqual(['SpendCapError', 'saved']);
      expect(new Ledger(file, 1).spent).toBeCloseTo(0.75);
    } finally { for (const c of children) c.proc.kill(); }
  }, 20_000);

  it('a broken Gemini HTTP 200 counts its possible cost and surfaces a retryable transport error', async () => {
    const ledger = new Ledger(join(dir(), 'ledger.jsonl'), 2);
    const broken = (async () => ({ status: 200, json: async () => { throw new SyntaxError('unexpected end'); } })) as unknown as typeof fetch;
    await expect(call(model, body, { ledger, purpose: 'truncated', fetchFn: broken })).rejects.toMatchObject({ status: -1 });
    expect(ledger.spent).toBeCloseTo(estimate(model, body, 750));
  });

  it('a pending batch refuses another ledger before polling, and releases only the original reservation', async () => {
    const jobDir = dir(), file = join(dir(), 'ledger.jsonl'), owner = new Ledger(file, 1), other = new Ledger(join(dir(), 'other.jsonl'), 1);
    const items = [{ id: 'one', body }];
    let posts = 0, gets = 0, stop = true;
    const fetchFn = (async (_url, init) => {
      if (init?.method === 'POST') { posts++; return { status: 200, json: async () => ({ name: 'batches/test', state: 'RUNNING' }) }; }
      gets++;
      return stop ? { status: 400, json: async () => ({ error: { message: 'simulated interruption' } }) }
        : { status: 200, json: async () => ({ done: true, response: { inlinedResponses: [{ response: { candidates: [], usageMetadata: { candidatesTokenCount: 100 } } }] } }) };
    }) as typeof fetch;
    const opts = { jobDir, purpose: 'judge', fetchFn, sleep: async () => {}, pollMs: 0 };
    await expect(callBatch(model, items, { ...opts, ledger: owner })).rejects.toMatchObject({ status: 400 });
    const handle = join(jobDir, readdirSync(jobDir)[0]); expect(readFileSync(handle, 'utf8')).toContain('batches/test');
    stop = false;
    await expect(callBatch(model, items, { ...opts, ledger: other })).rejects.toThrow(/ledger/i);
    expect(other.spent).toBe(0); expect(gets).toBe(1); expect(owner.spent).toBeCloseTo(0.375);
    await callBatch(model, items, { ...opts, ledger: new Ledger(file, 1) });
    expect(posts).toBe(1); expect(owner.spent).toBeCloseTo(0.05); expect(readdirSync(jobDir)).toEqual([]);
  });
});
