/**
 * What the shared engine expects from a browser, given to the phone app where Hermes (React Native's JavaScript)
 * lacks it. Each one is filled in only if missing, so a newer Hermes that has it keeps its own.
 * Loaded first, from index.ts.
 */
import * as Crypto from 'expo-crypto';

const g = globalThis as unknown as Record<string, unknown> & { crypto?: Record<string, unknown> };
g.crypto ??= {};
const c = g.crypto;
// ids (engine/util.ts newId)
c.getRandomValues ??= <T extends Uint8Array>(a: T) => Crypto.getRandomValues(a);
// backup checksums (engine/util.ts sha256)
c.subtle ??= {
  digest: (alg: string, data: BufferSource) => {
    if (alg !== 'SHA-256') throw new Error(`Aven 2 only needs SHA-256, not ${alg}`);
    return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
  },
};
// copies of records (engine/plan.ts). Everything the engine keeps is plain JSON data, so a JSON copy is exact.
g.structuredClone ??= <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
