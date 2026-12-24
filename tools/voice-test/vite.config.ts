import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// The voice test's page, built into dist/voice-test/ for server.mjs beside this file. Not part of `npm run build`, so it is never published.
export default defineConfig({
  root: resolve(import.meta.dirname, 'page'),
  base: './',
  build: { outDir: resolve(import.meta.dirname, '../../dist/voice-test'), emptyOutDir: true, target: 'chrome120' },
});
