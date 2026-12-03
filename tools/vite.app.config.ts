import { defineConfig, normalizePath } from 'vite';
import { resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

// The real app (Window): built into dist/app/. The engine's debug page keeps its own config (vite.config.ts).
// base './' keeps every URL relative, so the app works at /app/ on Pages and at the root in dev.
const appRoot = normalizePath(resolve(import.meta.dirname, '../src/app'));
export default defineConfig({
  root: appRoot,
  base: './',
  plugins: [{
    name: 'workout-offline-assets',
    generateBundle(_, bundle) {
      const publicRoot = resolve(appRoot, 'public');
      const graphics = ['thumbs', 'hero', 'fonts'].flatMap(dir => readdirSync(resolve(publicRoot, dir))
        .filter(file => /\.(webp|woff2)$/.test(file)).map(file => dir + '/' + file));
      const assets = [...Object.keys(bundle).filter(file => /\.(js|css)$/.test(file)),
        'mask.png', 'photo.jpg', ...graphics].sort();
      const contents = JSON.stringify(assets), hash = createHash('sha256').update(contents);
      for (const asset of assets) if (!bundle[asset]) hash.update(readFileSync(resolve(publicRoot, asset)));
      const revision = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'offline-assets.json', source: contents });
      const worker = readFileSync(resolve(publicRoot, 'sw.js'), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker.replace('a2-app-development', 'a2-app-' + revision) });
    },
  }],
  build: { outDir: resolve(import.meta.dirname, '../dist/app'), emptyOutDir: true, target: 'chrome120',
    // two pages: the app itself and the Coach (docs/coach/IN-APP.md)
    rollupOptions: { input: { main: `${appRoot}/index.html`, coach: `${appRoot}/coach.html` } } },
});
